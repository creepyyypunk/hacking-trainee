// Строки «кода» для проброса. Бутафория: ничего не значат и ничего не делают.
// {hex} — случайный hex, {n} — случайное число, {junk} — мусорные символы.

export const CODE_LINES = [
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
