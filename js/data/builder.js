// Разделы конструктора, данные Разведчика и Химеры. Всё выдумано, подписи — builderTexts в story.js.

import { getNode } from './nodes.js';

export const SECTIONS = [
  { id: 'rootkit', title: 'Руткит' },
  { id: 'rat', title: 'RAT' },
  { id: 'trojan', title: 'Троян' },
  { id: 'chimera', title: 'Химера' },
  { id: 'brute', title: 'Брутфорс' },              // глава 2; до неё закрыт (state.builder.brute)
  { id: 'stealer', title: 'Стиллер', soon: true }, // неактивен
];

// ---------- Цель ----------

// Всё, что можно, — из конфига доксер-станции: поменяется там, поменяется и тут
const station = getNode('station').config;
const VULNS = station.vulns.split('\n').map((line) => line.replace(/^—\s*/, ''));

// Уязвимость-приманка: проходит проверку как верная, но взлом с ней обрывается ловушкой сеснея (map.js).
// После этого в Химере она помечена «✗ ханипот» и недоступна
export const HONEYPOT = VULNS.find((vuln) => vuln.includes('wifi.txt'));
export const isHoneypot = (vuln) => vuln === HONEYPOT;

// Что верно. Порта, который сработает, в конфиге не видно — его находит разведчик
export const TARGET = {
  hostname: station.hostname,
  ip: station.ip,
  os: station.os.replace(/\s*\(.*/, ''),         // «Windows 11 Pro 23H2 (обновлялась…)»
  arch: station.arch,
  user: station.user.replace(/\s*\(.*/, ''),     // «sesnei (администратор)»
  port: 2211,
  antivirus: station.antivirus.replace(/:.*/, ''), // «Защитник Windows: спит»
  vuln: VULNS[0],                                 // подходит любая (HONEYPOT — тоже, но это ловушка)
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
  ['сборка scout.pkg … ok', 'маршрут через sesnei-gateway', 'стучимся в порт {port}', 'посылка у двери'],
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

// Если прыгнули на шаг после сборки, а своей сборки ещё нет. Уязвимости нет — берётся TARGET.vuln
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

// ---------- Брутфорс (глава 2) ----------
// Бутафория: никакого подбора нет, «пароли» — заготовленные строки для мелькания на экране.

export const BRUTE_TARGETS = [{ id: 'locked', host: 'DOXER-STATION' }]; // имя папки — смаз

// Порядок — тот же, в котором Сэнди советует следующий словарь. size — сколько паролей (у полного перебора — нет)
export const BRUTE_DICTS = [
  {
    id: 'rockyou',
    title: 'rockyou.txt',
    size: 14_344_391,
    count: '14 344 391 пароль',
    note: 'самые популярные пароли в мире',
  },
  {
    id: 'sesnei',
    title: 'словарь сеснея',
    size: 48_000,
    count: '~48 000',
    note: 'собран Сэнди из данных цели: имена, даты, клички, игры',
  },
  {
    id: 'all',
    title: 'все комбинации',
    size: null,
    count: 'полный перебор',
    note: 'длина 1–16, все символы',
  },
];

export const getDict = (id) => BRUTE_DICTS.find((dict) => dict.id === id);

export const BRUTE_THREADS = { min: 1, max: 64, step: 1, value: 8 };

// Если прыгнули на шаг, где форма уже заполнена
export const BRUTE_SAMPLE = { target: 'locked', dict: 'rockyou', threads: 16 };

// Что мелькает на экране. Всё выдумано: шуточные «пароли», не настоящий список
export const BRUTE_ROCKYOU_WORDS = [
  'kartoshka1', 'pelmen777', 'myshka_00', 'tapochki', 'kompot2', 'banan4ik', 'oblako9', 'pirog_pirog',
  'zubik42', 'shokolad', 'kolbaska', 'vareniki8', 'lisichka', 'chaynik_1', 'pomidorka', 'ogurez99',
  'kotleta', 'blinchik5', 'morkovka', 'sushki_3', 'pryanik', 'kisel_00', 'babochka7', 'gruzdik',
];

// Словарь сеснея: Сэнди собрала из его данных. TODO(автор): можно дополнить своими
export const BRUTE_SESNEI_WORDS = [
  'sesnei2005', 'bulbik22', 'minecraft123', 'sims4ever', '22112005', 'bulbik2211', 'sesnei_bulbik', 'winx4ever',
  'doxer2005', 'sesnei!', 'bulbik<3', '2211sesnei', 'minecraft2005', 'sims3forever', 'bulbik_love', 'sesnei1234',
  '22.11.2005', 'doxerstation', 'sesnei22', 'bulbik2005', 'steam_sesnei', 'winxclub', 'sesneiloh', 'BULBIK',
];

// Полный перебор: из этих символов
export const BRUTE_CHARSET = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!@#$%^&*_-+=?';

// Лог по этапам: словарь, перебор, проверка. {dict}, {count}, {threads}, {rate} подставляются
export const BRUTE_LOG = {
  start: ['цель: зашифрованная папка', 'словарь «{dict}» … {count}', 'потоков: {threads} · {rate} паролей/сек'],
  end: ['словарь исчерпан', 'совпадений: 0'],
  allStart: ['цель: зашифрованная папка', 'режим: полный перебор, длина 1–16', 'потоков: {threads} · {rate} паролей/сек'],
  allStop: ['остановлено', 'проверено: капля в море'],
};
