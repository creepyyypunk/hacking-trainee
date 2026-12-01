// Строки «кода» для проброса и для Сэнди, когда она «вычисляет». Бутафория: ничего не значат и ничего не делают.
// {hex} — случайный hex, {n} — случайное число, {junk} — мусорные символы.

const CODE_LINES = [
  'route[{n}] ^= 0x{hex};',
  'if (!gate.open()) goto retry_{n};',
  'mask = {junk} >> {n};',
  'while (signal[{n}] != {junk})',
  '  hop.next = wall.slice({n}, {n});',
  'tunnel::push(0x{hex}, {n});',
  '{junk}{junk} 0x{hex} {junk}',
  'trace = null; // {junk}',
  '[{n}] 0x{hex}{hex} {junk} ok',
  'echo.silence({n}); {junk}',
  'assert(shadow == 0x{hex});',
  'peer {n}.{n} {junk} lost',
  'lock {hex}:{hex}:{hex} {junk}',
  '  return bend({junk}, 0x{hex});',
  '>> {junk}{junk}{junk}',
];

export const JUNK = '▓▒░█▚▞▛▜╳╱╲┼╬#$%&@§¤¬≠≡±Ξ∆Ψ01';

const random = (max) => Math.floor(Math.random() * (max + 1));
const hex = () => random(0xffff).toString(16).padStart(4, '0');
const junk = () => Array.from({ length: 2 + random(5) }, () => JUNK[random(JUNK.length - 1)]).join('');

const CLEAN_LINES = CODE_LINES.filter((line) => !line.includes('{junk}'));
const pickLine = (lines) => lines[random(lines.length - 1)];

// Случайная строка с подставленными значениями; clean — без мусорных символов
export const makeCodeLine = (clean = false) => pickLine(clean ? CLEAN_LINES : CODE_LINES)
  .replaceAll('{hex}', hex)
  .replaceAll('{n}', () => random(255))
  .replaceAll('{junk}', junk);
