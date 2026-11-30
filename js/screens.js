// Экраны: вход и главный.

import { clampCards } from './cards.js';

const SCREENS = ['login', 'desktop'];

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
