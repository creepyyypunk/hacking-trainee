// Шина событий. Модули сообщают о действиях через emit, движок слушает через on.

const listeners = new Map();
let watcher = null;

// on('*', (name, data) => …) слушает все события. Возвращает функцию отписки.
export function on(name, fn) {
  if (!listeners.has(name)) listeners.set(name, new Set());
  listeners.get(name).add(fn);
  return () => listeners.get(name).delete(fn);
}

export function emit(name, data) {
  watcher?.(name, data);
  // Копии — на случай, если слушатель отписывается прямо во время вызова
  for (const fn of [...(listeners.get(name) ?? [])]) fn(data);
  for (const fn of [...(listeners.get('*') ?? [])]) fn(name, data);
}

// Лог отладчика: видит событие раньше слушателей, поэтому порядок в нём настоящий
export function watch(fn) {
  watcher = fn;
}

// Сколько всего подписок (для отладчика)
export function countListeners() {
  return [...listeners.values()].reduce((sum, set) => sum + set.size, 0);
}
