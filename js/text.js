// Тексты: варианты реплик и подстановка данных.

// Случайный вариант, но не тот же, что в прошлый раз. Не массив — возвращается как есть.
// Память — по самому массиву; key нужен, если массив каждый раз собирается заново.
const picked = new Map();

export function pick(variants, key = variants) {
  if (!Array.isArray(variants)) return variants;
  const fresh = variants.length > 1 ? variants.filter((item) => item !== picked.get(key)) : variants;
  const item = fresh[Math.floor(Math.random() * fresh.length)];
  picked.set(key, item);
  return item;
}

// Реплика из story.js → { text, emotion… }. Она бывает строкой, массивом вариантов
// или объектом, у которого text — тоже строка или массив.
export function toLine(raw, data) {
  const line = pick(raw);
  const { text, ...rest } = typeof line === 'string' ? { text: line } : line;
  return { ...rest, text: fillText(pick(text), data) };
}

// «{name} готов» + { name: 'Мяу' } → «Мяу готов». Чего в данных нет, то остаётся как написано.
export function fillText(text, data) {
  return text.replace(/\{(\w+)\}/g, (match, key) => data?.[key] ?? match);
}
