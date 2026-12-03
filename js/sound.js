// Звуковые эффекты: тихие и мягкие, синтез через Web Audio API. Идут через шину эффектов общего микшера (audio.js):
// громкость и выключатель — в настройках (settings.js). Музыка — отдельно, music.js.
// Любой звук можно заменить файлом assets/sounds/<имя>.mp3 (type, key, dot, node, confirm, error, notify, tick, tickHigh,
// launch, boom): если файл есть — играет он, если нет — синтез из SYNTH.
// Глитчи (GLITCHES) — только файлы: startGlitch() играет их на время сцены и плавно гасит.
// Важные короткие эффекты (DUCKING, или play(имя, { duck: true })) приглушают музыку на время звука (audio.js).

import {
  duckShort, getAudio, holdDuck, resetDuck, sfxBus,
} from './audio.js';
import { getSettings, setSetting } from './settings.js';

const SOUNDS_DIR = new URL('../assets/sounds/', import.meta.url);
// Какие файлы реально лежат в assets/sounds/ — только их и запрашиваем (на хостинге каждый 404 — красная строка
// в консоли). Положила <эффект>.mp3, чтобы заменить синтез, — допиши его имя сюда
const FILES = ['hop_glitch', 'hack_glitch'];

// Громкость звука относительно синтеза в SYNTH (и файла как есть). Печать и клавиши остаются тихими
const LOUD = 1.9;
const GAIN = { type: 1 };
const GLITCH_GAIN = 1.3;
const GLITCH_FADE = 0.6; // затухание глитча по концу сцены, с

// Глитч-звуки сцен: мега-проброс (hop) и короткие взломы Сэнди — щит, доксер-телефон, ханипот (hack)
const GLITCHES = ['hop_glitch', 'hack_glitch'];

// Какие эффекты приглушают музыку сами (остальные — только с { duck: true })
const DUCKING = new Set(['dot', 'node', 'confirm', 'error', 'notify', 'tick', 'tickHigh', 'launch', 'boom']);

// Длина синтезированных звуков, с — сколько держать приглушение музыки
const LENGTH = {
  type: 0.03, key: 0.03, dot: 0.2, node: 0.09, confirm: 1.05, error: 0.22, notify: 0.53,
  tick: 0.06, tickHigh: 0.09, launch: 1.3, boom: 1.3,
};

// ---------- Синтез ----------
// Каждая функция получает контекст, выход и время старта.

const SYNTH = {
  // Печать (клавиши на входе, Сэнди за заслоном): едва слышный приглушённый щелчок
  type(audio, out, t) {
    noise(audio, out, t, { length: 0.03, volume: 0.22, cutoff: 750 });
  },

  // Клик интерфейса и строки логов: тот же щелчок (громче — через GAIN)
  key(audio, out, t) {
    noise(audio, out, t, { length: 0.03, volume: 0.22, cutoff: 750 });
  },

  // Точка: глухой «тук». Не ниже ~130 Гц — иначе динамики ноутбука его не сыграют
  dot(audio, out, t) {
    tone(audio, out, t, { freq: 210, freqTo: 130, length: 0.2, volume: 0.45 });
    noise(audio, out, t, { length: 0.04, volume: 0.18, cutoff: 400 });
  },

  // Появился узел на карте: короткий мягкий «блип» — слышен поверх музыки и в сплошной волне узлов
  node(audio, out, t) {
    tone(audio, out, t, { freq: 980, freqTo: 760, type: 'triangle', length: 0.09, volume: 0.16, attack: 0.004 });
    noise(audio, out, t, { length: 0.025, volume: 0.1, cutoff: 1800 });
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

FILES.forEach(loadFile);

// ---------- Воспроизведение ----------

// Выход звука со своей громкостью
function output(audio, volume) {
  const gain = audio.createGain();
  gain.gain.value = volume;
  gain.connect(sfxBus());
  return gain;
}

// До первого действия пользователя Chrome звук не пустит: такие звуки пропускаем,
// иначе они накопятся и сыграют все разом.
// duck — приглушить музыку на время звука (по умолчанию — как в DUCKING)
export function play(name, { duck = DUCKING.has(name) } = {}) {
  if (!getSettings().sfx.on) return;
  const audio = getAudio();
  if (!audio) return;
  const out = output(audio, GAIN[name] ?? LOUD);
  let length = LENGTH[name];

  if (buffers[name]) {
    const source = audio.createBufferSource();
    source.buffer = buffers[name];
    source.connect(out);
    source.start();
    length = buffers[name].duration;
  } else {
    SYNTH[name](audio, out, audio.currentTime);
  }
  if (duck) duckShort(length);
}

// ---------- Глитчи ----------

const glitching = new Set(); // идущие глитчи: функции остановки

// Глитч-звук сцены (name — из GLITCHES). Музыка на это время приглушена. Возвращает stop(): плавно гасит звук
// (GLITCH_FADE) и возвращает музыку; кончился сам — музыка возвращается сама. Нет файла или звук выключен — тишина
export function startGlitch(name) {
  const audio = getAudio();
  if (!audio || !getSettings().sfx.on || !buffers[name]) return () => {};
  const gain = output(audio, GLITCH_GAIN);
  const source = audio.createBufferSource();
  source.buffer = buffers[name];
  source.connect(gain);
  const release = holdDuck();
  let playing = true;
  const stop = (fade = GLITCH_FADE) => {
    if (!playing) return;
    playing = false;
    glitching.delete(stop);
    release();
    const now = audio.currentTime;
    gain.gain.setValueAtTime(GLITCH_GAIN, now);
    gain.gain.linearRampToValueAtTime(0, now + fade);
    source.stop(now + fade + 0.05);
  };
  source.onended = () => {
    playing = false;
    glitching.delete(stop);
    release();
  };
  glitching.add(stop);
  source.start();
  return () => stop();
}

// Прыжок отладчиком: сцены оборваны — глитчи гаснут быстро, приглушение музыки снимается
export function reset() {
  glitching.forEach((stop) => stop(0.15));
  resetDuck();
}

// ---------- Выключатель (отладчик; в игре — панель настроек) ----------

export const isSoundEnabled = () => getSettings().sfx.on;

export function setSoundEnabled(value) {
  setSetting('sfx.on', Boolean(value));
}
