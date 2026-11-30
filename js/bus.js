// Шина событий. Модули сообщают о действиях через emit, движок слушает через on.

const listeners = new Map();

// on('*', (name, data) => …) слушает все события. Возвращает функцию отписки.
export function on(name, fn) {
  if (!listeners.has(name)) listeners.set(name, new Set());
  listeners.get(name).add(fn);
  return () => listeners.get(name).delete(fn);
}

export function once(name) {
  return new Promise((resolve) => {
    const off = on(name, (data) => {
      off();
      resolve(data);
    });
  });
}

export function emit(name, data) {
  // Копии — на случай, если слушатель отписывается прямо во время вызова
  for (const fn of [...(listeners.get(name) ?? [])]) fn(data);
  for (const fn of [...(listeners.get('*') ?? [])]) fn(name, data);
}
