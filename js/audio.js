// Общий микшер: один AudioContext, мастер и две шины — эффекты (sound.js) и музыка (music.js).
// Громкость и выключатель у каждой шины свои (settings.js). Вкладка браузера скрыта — музыка плавно приглушается.
// Эффекты: шина → мягкий лимитер (LIMITER) → мастер, чтобы громкие звуки разом не клиппили.
// Музыка: шина → узел приглушения (ducking) → мастер. Глитчи держат музыку на DUCK.glitch, важные короткие
// эффекты — на DUCK.short (подряд идущие продлевают приглушение, а не «качают» музыку).
// До первого действия игрока Chrome звук не пустит: контекста нет, getAudio() вернёт null, а whenAudible(fn)
// дождётся первого клика или клавиши.

import { getSettings, onSettings } from './settings.js';

const SFX_BASE = 0.3;     // шина эффектов на 100% ползунка; громкость каждого звука — в sound.js (LOUD, GAIN)
const HIDDEN_DUCK = 0.15; // скрытая вкладка: музыка звучит во столько раз тише
const RAMP = 0.08;        // смена громкости из настроек, с
const DUCK_RAMP = 0.8;    // приглушение на скрытой вкладке и обратно, с
const GESTURES = ['pointerdown', 'keydown', 'click', 'touchend'];

// Мягкий лимитер на шине эффектов
const LIMITER = { threshold: -6, knee: 3, ratio: 4, attack: 0.003, release: 0.15 };

// Приглушение музыки: level — доля громкости, attack/release — с, tail — сколько держать после конца звука, с
const DUCK = {
  glitch: { level: 0.3, attack: 0.3, release: 0.3 },
  short: { level: 0.55, attack: 0.08, release: 0.5, tail: 0.3 },
};

let ctx = null;
let sfx = null;
let music = null;
let duck = null;       // узел приглушения музыки
let glitches = 0;      // сколько глитчей сейчас держат музыку
let shortUntil = 0;    // до какого времени (часы AudioContext) держат короткие эффекты
const waiting = new Set(); // кто ждёт, когда звук станет можно

const sfxLevel = ({ sfx: s } = getSettings()) => (s.on ? SFX_BASE * s.volume : 0);
const musicLevel = ({ music: m } = getSettings()) => (m.on ? m.volume : 0) * (document.hidden ? HIDDEN_DUCK : 1);

// Контекст или null (звука нет в браузере или игрок ещё ничего не нажимал)
export function getAudio() {
  if (!window.AudioContext) return null;
  if (!ctx) {
    if (!navigator.userActivation?.hasBeenActive) return null;
    ctx = new AudioContext();
    const master = ctx.createGain();
    master.connect(ctx.destination);
    const limiter = ctx.createDynamicsCompressor();
    for (const [key, value] of Object.entries(LIMITER)) limiter[key].value = value;
    limiter.connect(master);
    sfx = ctx.createGain();
    sfx.gain.value = sfxLevel();
    sfx.connect(limiter);
    duck = ctx.createGain();
    duck.connect(master);
    music = ctx.createGain();
    music.gain.value = musicLevel();
    music.connect(duck);
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}

export const sfxBus = () => sfx;
export const musicBus = () => music;

// fn() — как только звук станет можно (сразу, если уже можно)
export function whenAudible(fn) {
  if (getAudio()) {
    fn();
    return;
  }
  waiting.add(fn);
}

function onGesture() {
  if (!waiting.size || !getAudio()) return;
  const all = [...waiting];
  waiting.clear();
  all.forEach((fn) => fn());
}
GESTURES.forEach((name) => window.addEventListener(name, onGesture, true));

// ---------- Приглушение музыки ----------

// Важный короткий эффект длиной seconds: музыка до DUCK.short.level на время звука + tail
export function duckShort(seconds) {
  if (!ctx) return;
  shortUntil = Math.max(shortUntil, ctx.currentTime + seconds + DUCK.short.tail);
  scheduleDuck();
}

// Глитч: музыка до DUCK.glitch.level, пока не вызовут возвращённую функцию (повторный вызов ничего не делает)
export function holdDuck() {
  if (!ctx) return () => {};
  glitches += 1;
  scheduleDuck();
  let held = true;
  return () => {
    if (!held) return;
    held = false;
    glitches -= 1;
    scheduleDuck(DUCK.glitch.release);
  };
}

// Прыжок отладчиком: приглушение снимается
export function resetDuck() {
  glitches = 0;
  shortUntil = 0;
  if (ctx) scheduleDuck(DUCK.short.release);
}

// Перестраивает огибающую узла приглушения от текущего значения. rise — за сколько возвращаться вверх
function scheduleDuck(rise = DUCK.short.release) {
  const now = ctx.currentTime;
  const { gain } = duck;
  const from = gain.value;
  gain.cancelScheduledValues(now);
  gain.setValueAtTime(from, now);
  if (glitches > 0) {
    gain.linearRampToValueAtTime(DUCK.glitch.level, now + DUCK.glitch.attack);
    return;
  }
  if (shortUntil > now) {
    const { level, attack, release } = DUCK.short;
    const reach = now + (from > level ? attack : rise); // вниз — быстро, вверх (после глитча) — плавно
    gain.linearRampToValueAtTime(level, reach);
    const end = Math.max(shortUntil, reach);
    gain.setValueAtTime(level, end);
    gain.linearRampToValueAtTime(1, end + release);
    return;
  }
  gain.linearRampToValueAtTime(1, now + rise);
}

// ---------- Громкость из настроек ----------

function ramp(node, value, seconds) {
  if (!node) return;
  const now = ctx.currentTime;
  node.gain.cancelScheduledValues(now);
  node.gain.setValueAtTime(node.gain.value, now);
  node.gain.linearRampToValueAtTime(value, now + seconds);
}

onSettings((settings) => {
  ramp(sfx, sfxLevel(settings), RAMP);
  ramp(music, musicLevel(settings), RAMP);
});

document.addEventListener('visibilitychange', () => ramp(music, musicLevel(), DUCK_RAMP));
