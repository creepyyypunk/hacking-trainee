// Точка входа: роутинг экранов и сохранение прогресса.

import { runBoot, runWelcome, runWelcomeBack } from './boot.js';
import { crtOn } from './effects.js';
import { runLogin } from './login.js';

// ---------- Сохранение ----------

const STORAGE_PREFIX = 'hacking-trainee';
const SAVE_KEY = `${STORAGE_PREFIX}:save`;

function loadState() {
  try {
    return JSON.parse(localStorage.getItem(SAVE_KEY)) ?? {};
  } catch {
    return {};
  }
}

function saveState(patch) {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify({ ...loadState(), ...patch }));
  } catch {
    // хранилище недоступно — играем без сохранения
  }
}

// ?reset стирает прогресс и открывает страницу заново уже без параметра,
// чтобы F5 не сбрасывал снова. Возвращает true, если идёт перезагрузка.
function handleReset() {
  const url = new URL(location.href);
  if (!url.searchParams.has('reset')) return false;

  try {
    Object.keys(localStorage)
      .filter((key) => key.startsWith(STORAGE_PREFIX))
      .forEach((key) => localStorage.removeItem(key));
  } catch {
    // сбрасывать нечего
  }
  url.searchParams.delete('reset');
  location.replace(url);
  return true;
}

// ---------- Экраны ----------

const SCREENS = ['login', 'desktop'];
const getScreen = (name) => document.getElementById(`screen-${name}`);

function showScreen(name) {
  for (const other of SCREENS) getScreen(other).hidden = other !== name;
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

// ---------- Старт ----------

if (!handleReset()) {
  if (loadState().loginPassed) playWelcomeBack();
  else playIntro();
}
