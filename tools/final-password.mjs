// Финальный пароль главы 4 (плашка «СИСТЕМНЫЙ ДОСТУП»): печатает две строки для js/data/secrets.js.
//   node tools/final-password.mjs "новый-пароль"
// FINAL_PASSWORD_HASH — SHA-256 от пароля в нижнем регистре (с ним сравнивается ввод игрока),
// FINAL_PASSWORD_CODES — коды символов, перемешанные XOR: из них modules/final.js собирает пароль только для
// HTML-комментария DevTools-квеста. Открытым текстом пароль в исходниках не лежит.
// Схема перемешивания должна совпадать с decodePassword в modules/final.js.

import { createHash } from 'node:crypto';

const SALT = 0x6b;
const STEP = 31;

const password = (process.argv[2] ?? '').trim().toLowerCase();
if (!password) {
  console.error('Укажи пароль: node tools/final-password.mjs "новый-пароль"');
  process.exit(1);
}

const hash = createHash('sha256').update(password, 'utf8').digest('hex');
const codes = [...password].map((ch, i) => ch.codePointAt(0) ^ ((SALT + i * STEP) & 0xff));

console.log('// Замени эти две строки в js/data/secrets.js:');
console.log(`export const FINAL_PASSWORD_HASH = '${hash}';`);
console.log(`export const FINAL_PASSWORD_CODES = [${codes.join(', ')}];`);
