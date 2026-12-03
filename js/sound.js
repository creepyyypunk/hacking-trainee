// Звуки: тихие и мягкие, синтез через Web Audio API.
// Любой звук можно заменить файлом assets/sounds/<имя>.mp3 (key, dot, confirm, error, notify, tick, tickHigh, launch, boom):
// если файл есть — играет он, если нет — синтез из SYNTH.

const STORAGE_KEY = 'hacking-trainee:sound';
const SOUNDS_DIR = new URL('../assets/sounds/', import.meta.url);
const MASTER_VOLUME = 0.3; // общая громкость, 0…1

// ---------- Синтез ----------
// Каждая функция получает контекст, выход и время старта.

const SYNTH = {
  // Клавиша: едва слышный приглушённый щелчок
  key(audio, out, t) {
    noise(audio, out, t, { length: 0.03, volume: 0.22, cutoff: 750 });
  },

  // Точка: глухой «тук». Не ниже ~130 Гц — иначе динамики ноутбука его не сыграют
  dot(audio, out, t) {
    tone(audio, out, t, { freq: 210, freqTo: 130, length: 0.2, volume: 0.45 });
    noise(audio, out, t, { length: 0.04, volume: 0.18, cutoff: 400 });
  },

  // Галочка: две мягкие ноты вверх, с долгим затуханием
  confirm(audio, out, t) {
    tone(audio, out, t, { freq: 392, length: 0.5, volume: 0.24, attack: 0.015 });
    tone(audio, out, t + 0.15, { freq: 523.25, length: 0.9, volume: 0.24, attack: 0.015 });
  },

  // Ошибка: низкий и короткий
  error(audio, out, t) {
    tone(audio, out, t, { freq: 175, freqTo: 140, type: 'triangle', length: 0.22, volume: 0.45, attack: 0.01 });
  },

  // Уведомление мессенджера: короткий мягкий «дзынь» из двух нот вниз
  notify(audio, out, t) {
    tone(audio, out, t, { freq: 880, length: 0.28, volume: 0.16, attack: 0.01 });
    tone(audio, out, t + 0.08, { freq: 659.25, length: 0.45, volume: 0.16, attack: 0.01 });
  },

  // Геранька: сухой щелчок отсчёта
  tick(audio, out, t) {
    tone(audio, out, t, { freq: 1250, freqTo: 900, type: 'triangle', length: 0.06, volume: 0.2, attack: 0.002 });
    noise(audio, out, t, { length: 0.02, volume: 0.15, cutoff: 2400 });
  },

  // Последние секунды отсчёта: тот же щелчок, выше и чуть громче
  tickHigh(audio, out, t) {
    tone(audio, out, t, { freq: 1760, freqTo: 1320, type: 'triangle', length: 0.09, volume: 0.26, attack: 0.002 });
    noise(audio, out, t, { length: 0.025, volume: 0.18, cutoff: 3200 });
  },

  // Пуск: мягкий нарастающий шум
  launch(audio, out, t) {
    sweep(audio, out, t, { length: 1.3, volume: 0.32, from: 260, to: 1900 });
    tone(audio, out, t, { freq: 140, freqTo: 220, length: 1.1, volume: 0.18, attack: 0.3 });
  },

  // Попадание: глухой гул. Основа низкая, обертоны — чтобы его сыграли и динамики ноутбука
  boom(audio, out, t) {
    tone(audio, out, t, { freq: 150, freqTo: 55, length: 1.3, volume: 0.55, attack: 0.012 });
    tone(audio, out, t, { freq: 310, freqTo: 120, type: 'triangle', length: 0.7, volume: 0.22, attack: 0.008 });
    noise(audio, out, t, { length: 1, volume: 0.5, cutoff: 280 });
  },
};

// Шум через полосовой фильтр, частота ползёт вверх: «вжух»
function sweep(audio, out, t, { length, volume, from, to }) {
  const buffer = audio.createBuffer(1, Math.ceil(audio.sampleRate * length), audio.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

  const source = audio.createBufferSource();
  source.buffer = buffer;
  const filter = audio.createBiquadFilter();
  filter.type = 'bandpass';
  filter.Q.value = 1.2;
  filter.frequency.setValueAtTime(from, t);
  filter.frequency.exponentialRampToValueAtTime(to, t + length);

  source.connect(filter).connect(envelope(audio, out, t, { length, volume, attack: length * 0.55 }));
  source.start(t);
}

function tone(audio, out, t, { freq, freqTo = freq, type = 'sine', length, volume, attack = 0.005 }) {
  const osc = audio.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  osc.frequency.exponentialRampToValueAtTime(freqTo, t + length);

  osc.connect(envelope(audio, out, t, { length, volume, attack }));
  osc.start(t);
  osc.stop(t + length + 0.02);
}

// Короткий всплеск шума, пропущенный через lowpass
function noise(audio, out, t, { length, volume, cutoff }) {
  const buffer = audio.createBuffer(1, Math.ceil(audio.sampleRate * length), audio.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

  const source = audio.createBufferSource();
  source.buffer = buffer;
  const filter = audio.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = cutoff;

  source.connect(filter).connect(envelope(audio, out, t, { length, volume, attack: 0.002 }));
  source.start(t);
}

function envelope(audio, out, t, { length, volume, attack }) {
  const gain = audio.createGain();
  gain.gain.setValueAtTime(0, t);
  gain.gain.linearRampToValueAtTime(volume, t + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + length);
  gain.connect(out);
  return gain;
}

// ---------- Файлы ----------

const buffers = {}; // имя → загруженный звук

async function loadFile(name) {
  try {
    const response = await fetch(new URL(`${name}.mp3`, SOUNDS_DIR));
    if (!response.ok) return; // файла нет — останется синтез
    // Offline-контекст умеет декодировать до первого клика, обычный ещё заблокирован
    const decoder = new OfflineAudioContext(2, 1, 44100);
    buffers[name] = await decoder.decodeAudioData(await response.arrayBuffer());
  } catch {
    // файл битый или сеть недоступна — останется синтез
  }
}

Object.keys(SYNTH).forEach(loadFile);

// ---------- Воспроизведение ----------

let ctx = null;
let master = null;
let enabled = readEnabled();

export function play(name) {
  const audio = getContext();
  if (!audio) return;

  if (buffers[name]) {
    const source = audio.createBufferSource();
    source.buffer = buffers[name];
    source.connect(master);
    source.start();
  } else {
    SYNTH[name](audio, master, audio.currentTime);
  }
}

// Гул за заслоном (глава 4): тихий низкий фон на всю сцену. Не ниже ~110 Гц — иначе динамики ноутбука его
// не сыграют. Возвращает функцию «стихнуть» (fade — мс); звука нет — пустую функцию
export function startHum() {
  const audio = getContext();
  if (!audio) return () => {};
  const t = audio.currentTime;
  const out = audio.createGain();
  out.gain.setValueAtTime(0, t);
  out.gain.linearRampToValueAtTime(0.2, t + 2.5);
  const filter = audio.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 480;
  filter.connect(out).connect(master);

  // Две чуть расстроенные пилы — «биения», сверху мягкая квинта
  const voices = [[110, 'sawtooth', 0.22], [110.6, 'sawtooth', 0.22], [165, 'triangle', 0.3]].map(([freq, type, volume]) => {
    const osc = audio.createOscillator();
    osc.type = type;
    osc.frequency.value = freq;
    const gain = audio.createGain();
    gain.gain.value = volume;
    osc.connect(gain).connect(filter);
    osc.start(t);
    return osc;
  });
  // Медленное «дыхание» громкости
  const lfo = audio.createOscillator();
  lfo.frequency.value = 0.17;
  const depth = audio.createGain();
  depth.gain.value = 0.05;
  lfo.connect(depth).connect(out.gain);
  lfo.start(t);

  let stopped = false;
  return (fade = 1500) => {
    if (stopped) return;
    stopped = true;
    const now = audio.currentTime;
    const end = now + fade / 1000;
    out.gain.cancelScheduledValues(now);
    out.gain.setValueAtTime(out.gain.value, now);
    out.gain.linearRampToValueAtTime(0, end);
    [...voices, lfo].forEach((osc) => osc.stop(end + 0.1));
  };
}

// До первого действия пользователя Chrome звук не пустит: такие звуки пропускаем,
// иначе они накопятся и сыграют все разом
function getContext() {
  if (!enabled || !window.AudioContext) return null;
  if (!ctx) {
    if (!navigator.userActivation?.hasBeenActive) return null;
    ctx = new AudioContext();
    master = ctx.createGain();
    master.gain.value = MASTER_VOLUME;
    master.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}

// ---------- Общий выключатель ----------
// Кнопка для него появится на главном экране

function readEnabled() {
  try {
    return localStorage.getItem(STORAGE_KEY) !== 'off';
  } catch {
    return true;
  }
}

export function isSoundEnabled() {
  return enabled;
}

export function setSoundEnabled(value) {
  enabled = value;
  if (master) master.gain.value = enabled ? MASTER_VOLUME : 0;
  try {
    localStorage.setItem(STORAGE_KEY, enabled ? 'on' : 'off');
  } catch {
    // хранилище недоступно — настройка проживёт до перезагрузки
  }
}
