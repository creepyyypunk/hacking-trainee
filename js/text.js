// Тексты: варианты реплик и подстановка данных.

// Случайный вариант, но не из недавних (см. ниже). Не массив — возвращается как есть.
// Память — по самому массиву; key нужен, если массив каждый раз собирается заново.
const picked = new Map();

export function pick(variants, key = variants) {
  if (!Array.isArray(variants)) return variants;
  // Без повтора недавних: из двух — не прошлый, из трёх и больше — не два последних
  const keep = Math.min(2, variants.length - 1);
  const recent = keep ? (picked.get(key) ?? []).slice(-keep) : [];
  const fresh = variants.filter((item) => !recent.includes(item));
  const item = (fresh.length ? fresh : variants)[Math.floor(Math.random() * (fresh.length || variants.length))];
  picked.set(key, [...recent, item]);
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
