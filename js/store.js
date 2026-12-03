// Сохранение прогресса в localStorage.

import { isDev } from './config.js';

const STORAGE_PREFIX = 'hacking-trainee';
const SAVE_KEY = `${STORAGE_PREFIX}:save`;

export function loadState() {
  try {
    return JSON.parse(localStorage.getItem(SAVE_KEY)) ?? {};
  } catch {
    return {};
  }
}

export function saveState(patch) {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify({ ...loadState(), ...patch }));
  } catch {
    // хранилище недоступно — играем без сохранения
  }
}

// ---------- Старые сохранения ----------

// Сесней раньше писался латиницей как «sensei»: шаг map-sensei, узлы sensei-hub, sensei-uplink.
// Переименовываем только наши id (шаг и откреплённые карточки), ввод игрока не трогаем.
const OLD_NAME = 'sensei';
const isOld = (id) => String(id).includes(OLD_NAME);
const rename = (id) => String(id).replaceAll(OLD_NAME, 'sesnei');

export function migrateSave() {
  const { step, cards } = loadState();
  const patch = {};
  if (typeof step === 'string' && isOld(step)) patch.step = rename(step);
  if (Array.isArray(cards) && cards.some((card) => isOld(card.id))) {
    patch.cards = cards.map((card) => ({ ...card, id: rename(card.id) }));
  }
  if (Object.keys(patch).length) saveState(patch);
}

// Стирает прогресс, но не настройки (звук)
export function clearProgress() {
  try {
    localStorage.removeItem(SAVE_KEY);
  } catch {
    // стирать нечего
  }
}

// ?reset стирает прогресс и открывает страницу заново уже без параметра,
// чтобы F5 не сбрасывал снова. Возвращает true, если идёт перезагрузка.
// Только в режиме разработчика (localhost или ?dev): на проде ?reset без ?dev ничего не делает
export function handleReset() {
  const url = new URL(location.href);
  if (!url.searchParams.has('reset') || !isDev()) return false;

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
