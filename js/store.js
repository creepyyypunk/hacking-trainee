// Сохранение прогресса в localStorage.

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
export function handleReset() {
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
