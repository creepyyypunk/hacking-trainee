// Фоновая музыка: бесшовные циклы assets/music/<трек>.mp3 через шину музыки общего микшера (audio.js).
// Трек выбирается по слоям — сверху вниз, первый непустой:
//   blackwall — заслон (blackwall.js): «blackwall» до расшифровки письма, потом «letter»;
//   geranka   — открыта вкладка «Геранька» (слушаем tab:open / tab:close);
//   story     — сюжет: поле music у шага story.js, ставит движок в начале шага.
// Смена трека — кроссфейд (FADE, у заслона — свой). Загрузка ленивая: трек скачивается, когда понадобился,
// в памяти — не больше CACHE_SIZE декодированных. Вернулась к треку — он продолжается с того места, где замолчал.
// Нет файла или он битый — тишина. Время — часы AudioContext (не clock.js): скорость отладчика музыку не трогает.

import { getAudio, musicBus, whenAudible } from './audio.js';
import { on } from './bus.js';
import { getSettings, onSettings } from './settings.js';

const MUSIC_DIR = new URL('../assets/music/', import.meta.url);
// Какие файлы реально лежат в assets/music/. Остальные треки не запрашиваем вовсе: на хостинге каждый 404 —
// красная строка в консоли. Положила новый трек — допиши его сюда
const FILES = new Set(['main', 'remote', 'map', 'geranka', 'blackwall', 'letter']);
export const FADE = 1500;    // обычная смена трека, мс
const CACHE_SIZE = 3;        // сколько декодированных треков держать в памяти
const LAYERS = ['blackwall', 'geranka', 'story']; // сверху вниз

const layers = { blackwall: null, geranka: null, story: null };
const buffers = new Map();   // трек → AudioBuffer; порядок — от давно нужного к недавнему
const loading = new Map();   // трек → промис загрузки
const missing = new Set();   // файла нет (нет в FILES) или он битый
const offsets = new Map();   // трек → где замолчал, с
let wanted = null;           // какой трек должен играть сейчас (null — тишина)
let current = null;          // { track, source, gain, startedAt, offset, duration } — играет (не затухает)
let armed = false;           // ждём первого действия игрока
let holding = false;         // прыжок: слои меняются молча, пока движок не поставит трек шага

export function initMusic() {
  on('tab:open:geranka', () => setTrack('geranka', 'geranka'));
  on('tab:close:geranka', () => setTrack('geranka', null));
  let enabled = getSettings().music.on;
  onSettings(({ music }) => {
    if (music.on === enabled) return;
    enabled = music.on;
    sync();
  });
}

// layer — 'story' | 'geranka' | 'blackwall'; track — имя трека или null (слоя нет); fade — мс кроссфейда
export function setTrack(layer, track, fade = FADE) {
  layers[layer] = track ?? null;
  if (layer === 'story') holding = false;
  if (!holding) sync(fade);
}

// Прыжок отладчиком: слои заслона и гераньки снимаются, и до трека нового шага музыка не переключается
// (движок ставит его после applyState, когда вкладка и заслон уже на месте) — без лишних переходов посередине
export function reset() {
  layers.blackwall = null;
  layers.geranka = null;
  holding = true;
}

export const getStatus = () => {
  if (!wanted) return 'тишина';
  if (missing.has(wanted)) return `${wanted} (нет файла)`;
  return current?.track === wanted ? wanted : `${wanted} (загрузка)`;
};

const desired = () => (getSettings().music.on ? LAYERS.map((name) => layers[name]).find(Boolean) ?? null : null);

function sync(fade = FADE) {
  const track = desired();
  if (track === wanted) return;
  wanted = track;
  if (getAudio()) {
    start(track, fade);
  } else if (!armed) { // политика автоплея: до первого клика или клавиши звука нет
    armed = true;
    whenAudible(() => {
      armed = false;
      start(wanted, FADE);
    });
  }
}

async function start(track, fade) {
  if (current?.track === track) return;
  fadeOut(fade);
  if (!track || missing.has(track)) return;
  const buffer = await load(track);
  if (!buffer || wanted !== track || current) return; // пока грузили, захотели другое
  const audio = getAudio();
  const now = audio.currentTime;
  const gain = audio.createGain();
  gain.gain.setValueAtTime(0, now);
  gain.gain.linearRampToValueAtTime(1, now + fade / 1000);
  gain.connect(musicBus());
  const source = audio.createBufferSource();
  source.buffer = buffer;
  source.loop = true;
  source.connect(gain);
  const offset = (offsets.get(track) ?? 0) % buffer.duration;
  source.start(now, offset);
  current = {
    track, source, gain, startedAt: now, offset, duration: buffer.duration,
  };
}

// Играющий трек затухает и останавливается; место запоминается
function fadeOut(fade) {
  if (!current) return;
  const {
    track, source, gain, startedAt, offset, duration,
  } = current;
  current = null;
  const now = getAudio().currentTime;
  offsets.set(track, (offset + now - startedAt) % duration);
  gain.gain.cancelScheduledValues(now);
  gain.gain.setValueAtTime(gain.gain.value, now);
  gain.gain.linearRampToValueAtTime(0, now + fade / 1000);
  source.stop(now + fade / 1000 + 0.05);
}

// ---------- Загрузка ----------

function load(track) {
  if (buffers.has(track)) {
    const buffer = buffers.get(track);
    buffers.delete(track); // свежий — в конец очереди
    buffers.set(track, buffer);
    return Promise.resolve(buffer);
  }
  if (!loading.has(track)) loading.set(track, fetchTrack(track).finally(() => loading.delete(track)));
  return loading.get(track);
}

async function fetchTrack(track) {
  if (!FILES.has(track)) {
    missing.add(track);
    return null;
  }
  try {
    const response = await fetch(new URL(`${track}.mp3`, MUSIC_DIR));
    if (!response.ok) throw new Error(response.status);
    const buffer = await getAudio().decodeAudioData(await response.arrayBuffer());
    buffers.set(track, buffer);
    trim();
    return buffer;
  } catch {
    missing.add(track); // нет файла или он битый — у этого трека тишина
    return null;
  }
}

// Лишние декодированные треки — из памяти (кроме того, что нужен сейчас)
function trim() {
  for (const track of buffers.keys()) {
    if (buffers.size <= CACHE_SIZE) return;
    if (track !== wanted) buffers.delete(track);
  }
}
