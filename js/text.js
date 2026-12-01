// Подстановка в тексты: «{name} готов» + { name: 'Мяу' } → «Мяу готов».
// Чего в данных нет, то остаётся как написано.

export function fillText(text, data) {
  return text.replace(/\{(\w+)\}/g, (match, key) => data?.[key] ?? match);
}
