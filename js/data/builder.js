// Разделы конструктора, данные Разведчика и Химеры. Всё выдумано, подписи — builderTexts в story.js.

import { getNode } from './nodes.js';

export const SECTIONS = [
  { id: 'rootkit', title: 'Руткит' },
  { id: 'rat', title: 'RAT' },
  { id: 'trojan', title: 'Троян' },
  { id: 'chimera', title: 'Химера' },
  { id: 'stealer', title: 'Стиллер', soon: true }, // неактивен
];

// ---------- Цель ----------

// Всё, что можно, — из конфига доксер-станции: поменяется там, поменяется и тут
const station = getNode('station').config;
const VULNS = station.vulns.split('\n').map((line) => line.replace(/^—\s*/, ''));

// Что верно. Порта, который сработает, в конфиге не видно — его находит разведчик
export const TARGET = {
  hostname: station.hostname,
  ip: station.ip,
  os: station.os.replace(/\s*\(.*/, ''),         // «Windows 11 Pro 23H2 (обновлялась…)»
  arch: station.arch,
  user: station.user.replace(/\s*\(.*/, ''),     // «sensei (администратор)»
  port: 2211,
  antivirus: station.antivirus.replace(/:.*/, ''), // «Защитник Windows: спит»
  vuln: VULNS[0],                                 // подходит любая
};

export const TARGET_PORTS = [22, 80, 443, 445, 3389, 2211];

// Поля цели в Химере. Есть options — список, нет — ввод
export const TARGET_FIELDS = [
  { id: 'hostname' },
  { id: 'ip' },
  { id: 'os', options: ['Windows 10', 'Windows 11 Home', TARGET.os, 'Ubuntu 22.04', 'macOS'] },
  { id: 'arch', options: ['x86', TARGET.arch, 'ARM64'] },
  { id: 'user' },
  { id: 'port', options: TARGET_PORTS },
  { id: 'antivirus', options: ['Kaspersky', 'ESET', TARGET.antivirus, 'Avast', 'нет'] },
  { id: 'vuln', options: VULNS },
];

// Регистр, лишние пробелы и запятые вместо точек — не ошибка
const clean = (value) => String(value ?? '').replace(/\s/g, '').replaceAll(',', '.').toLowerCase();

export const isEmpty = (value) => !clean(value);

export function isRight(id, value) {
  if (id === 'vuln') return VULNS.includes(value);
  return clean(value) === clean(TARGET[id]) || (id === 'user' && clean(value) === clean(station.user));
}

// ---------- Разведчик ----------

// Строки лога по этапам: доставка, внедрение, сбор данных. {port} подставляется
export const SCOUT_LOG = [
  ['сборка scout.pkg … ok', 'маршрут через sensei-gateway', 'стучимся в порт {port}', 'посылка у двери'],
  ['порт {port} открывает', 'притворяемся обновлением', 'обживаем уголок памяти', 'якорь закреплён'],
  ['читаем железо', 'считаем порты', 'подглядываем в антивирус', 'список программ … ok', 'пакуем конфиг'],
];

// Что в логе, когда порт неверный (после первого этапа)
export const SCOUT_MISS_LOG = ['порт {port}: кто там?', 'порт {port}: дверь захлопнулась'];

// ---------- Химера ----------

// Функции; log — строка, пока модуль «собирается»
export const CHIMERA_PARTS = [
  { id: 'remote', title: 'скрытый удалённый доступ', log: 'чёрный ход … прорублен' },
  { id: 'admin', title: 'повышение прав до администратора', log: 'корона админа … примерена' },
  { id: 'antivirus', title: 'отключение антивируса', log: 'колыбельная антивирусу … ok' },
  { id: 'autostart', title: 'автозапуск после перезагрузки', log: 'будильник на запуск … ok' },
  { id: 'process', title: 'скрытие процесса', log: 'плащ-невидимка … надет' },
  { id: 'firewall', title: 'обход файрвола', log: 'файрвол: «проходите»' },
  { id: 'files', title: 'доступ к файлам', log: 'ключи от всех папок … ok' },
  { id: 'keyboard', title: 'перехват клавиатуры', log: 'подслушиваем клавиши … ok' },
  { id: 'camera', title: 'доступ к камере и микрофону', log: 'улыбочку … ok' },
];

// Что в логе на маскировке и упаковке. {name} и {mask} подставляются
export const CHIMERA_MASK_LOG = ['примеряем костюм «{mask}»', 'иконка как родная … ok'];
export const CHIMERA_PACK_LOG = ['склеиваем три головы в одну', 'сборка «{name}» … ok'];

export const MASKS = [
  'Sims 3', 'Sims 4', 'Minecraft', 'Клуб Винкс', 'GTA V', 'Dota 2', 'Genshin Impact', 'Fortnite',
];

// Верная маскировка — игра, которая есть в конфиге станции
export const isInstalled = (game) => station.apps.split(', ').includes(game);

// Если прыгнули на шаг после сборки, а своей сборки ещё нет
export const CHIMERA_SAMPLE = { name: 'Химера', mask: 'Sims 4' };

// ---------- Взлом станции ----------

// Строки лога по этапам: доставка, обход защиты, повышение прав, маскировка, закрепление
export const EXPLOIT_LOG = [
  ['«{name}» выходит на маршрут', 'посылка у двери', 'порт 2211 открывает'],
  ['антивирус спит, не будим', 'файрвол выключен с 2023 года', 'проходим на цыпочках'],
  ['стучимся в администраторы', 'пароль по умолчанию … серьёзно?', 'права администратора … ok'],
  ['убираем оригинальный {mask}', 'встаём на его место', 'сохранёнки не трогаем'],
  ['автозапуск … ok', 'прячем процесс', 'якорь закреплён'],
];
