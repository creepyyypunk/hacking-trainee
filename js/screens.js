// Экраны: вход, главный и подключение к удалённому рабочему столу.

import { clampCards } from './cards.js';

const SCREENS = ['login', 'desktop', 'remote'];

export const getScreen = (name) => document.getElementById(`screen-${name}`);

export function showScreen(name) {
  for (const other of SCREENS) getScreen(other).hidden = other !== name;
  if (name === 'desktop') clampCards();
}

export function reset() {
  for (const name of SCREENS) getScreen(name).hidden = true;
}

export function applyState({ screen }) {
  if (screen) showScreen(screen);
}
