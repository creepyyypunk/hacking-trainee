// Точка входа: роутинг экранов.

import { runBoot, runWelcome, runWelcomeBack } from './boot.js';
import { clampCards, initCards } from './cards.js';
import { initDesktop } from './desktop.js';
import { crtOn } from './effects.js';
import { prepareStory, startStory } from './engine.js';
import { runLogin } from './login.js';
import { initMap } from './modules/map.js';
import { initSandy } from './sandy.js';
import { handleReset, loadState, saveState } from './store.js';

const SCREENS = ['login', 'desktop'];
const getScreen = (name) => document.getElementById(`screen-${name}`);

function showScreen(name) {
  for (const other of SCREENS) getScreen(other).hidden = other !== name;
  if (name === 'desktop') clampCards();
}

// Первый вход: форма → загрузка → панель → приветствие
async function playIntro() {
  showScreen('login');
  await runLogin();
  saveState({ loginPassed: true });
  await runBoot();

  showScreen('desktop');
  await crtOn(getScreen('desktop'));
  await runWelcome();
}

// Повторное открытие: короткая версия
async function playWelcomeBack() {
  showScreen('login');
  await runWelcomeBack();

  showScreen('desktop');
  await crtOn(getScreen('desktop'), 700);
}

async function start() {
  initDesktop();
  initMap(); // до initCards: карточки узлов восстанавливаются вместе с остальными
  initCards();
  initSandy();
  const jumped = prepareStory(); // ?step=<id> — сразу на главный экран

  if (jumped) showScreen('desktop');
  else if (loadState().loginPassed) await playWelcomeBack();
  else await playIntro();

  startStory();
}

if (!handleReset()) start();
