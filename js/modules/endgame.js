// Эндгейм (глава 4, после письма): игра пройдена, мастертул весь открыт. Модуль следит за простоем:
// 60 с без действий игрока — событие endgame:idle (на него Сэнди говорит случайную реплику, data/endgame.js).
// Реакции эндгейма вместо сюжетных подставляет движок (флаг endgame у шага), здесь только простой.
// state.endgame: { on } — эндгейм идёт. Тайминги — ENDGAME_TIMING в final-config.js.

import { emit } from '../bus.js';
import { every, now } from '../clock.js';
import { ENDGAME_TIMING as T } from '../final-config.js';
import { getMode } from '../sandy.js';
import { isOpen as isBeyond } from './blackwall.js';

const defaults = () => ({
  on: false, // эндгейм идёт
});
const state = defaults();

const ACTIVITY = ['pointerdown', 'keydown', 'wheel'];
let last = 0;        // когда игрок что-то делал (игровое время)
let stopCheck = null;

const touch = () => { last = now(); };

export const getStatus = () => (state.on ? `да · тишина ${Math.round((now() - last) / 1000)} с` : 'нет');

export function reset() {
  Object.assign(state, defaults());
  stop();
}

// endgame — правка состояния: on есть — применить, нет — не трогать
export function applyState({ endgame }) {
  if (!endgame || !('on' in endgame) || endgame.on === state.on) return;
  state.on = endgame.on;
  if (state.on) start();
  else stop();
}

function start() {
  ACTIVITY.forEach((name) => window.addEventListener(name, touch, { capture: true, passive: true }));
  touch();
  stopCheck = every(T.check, check);
}

function stop() {
  ACTIVITY.forEach((name) => window.removeEventListener(name, touch, { capture: true }));
  stopCheck?.(); // после прыжка таймер уже остановил clock.stopAll — это не страшно
  stopCheck = null;
}

// Молчит давно, а Сэнди на экране и тоже молчит (не за заслоном, не говорит, не вычисляет)
function check() {
  if (now() - last < T.idle) return;
  if (isBeyond() || getMode() !== 'idle') return;
  touch();
  emit('endgame:idle');
}
