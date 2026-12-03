// Общий микшер: один AudioContext, мастер и две шины — эффекты (sound.js) и музыка (music.js).
// Громкость и выключатель у каждой шины свои (settings.js). Вкладка браузера скрыта — музыка плавно приглушается.
// До первого действия игрока Chrome звук не пустит: контекста нет, getAudio() вернёт null, а whenAudible(fn)
// дождётся первого клика или клавиши.

import { getSettings, onSettings } from './settings.js';

const SFX_BASE = 0.3;     // эффекты на 100% громкости (тихие и мягкие — как и задумано)
const HIDDEN_DUCK = 0.15; // скрытая вкладка: музыка звучит во столько раз тише
const RAMP = 0.08;        // смена громкости из настроек, с
const DUCK_RAMP = 0.8;    // приглушение на скрытой вкладке и обратно, с
const GESTURES = ['pointerdown', 'keydown', 'click', 'touchend'];

let ctx = null;
let sfx = null;
let music = null;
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
    sfx = ctx.createGain();
    sfx.gain.value = sfxLevel();
    sfx.connect(master);
    music = ctx.createGain();
    music.gain.value = musicLevel();
    music.connect(master);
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
