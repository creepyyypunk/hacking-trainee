// Конструктор: разделы и данные Разведчика. Всё выдумано, подписи — builderTexts в story.js.

export const SECTIONS = [
  { id: 'scout', title: 'Разведчик' },
  { id: 'chimera', title: 'Химера' },
  { id: 'rootkit', title: 'Руткит' },
  { id: 'rat', title: 'RAT' },
  { id: 'trojan', title: 'Троян' },
  { id: 'stealer', title: 'Стиллер', soon: true }, // неактивен
];

export const SCOUT_OS = ['Windows 7', 'Windows 10', 'Windows 11', 'Linux', 'macOS', 'Android'];
export const SCOUT_PORTS = [22, 80, 443, 445, 3389, 2211];

// Что верно. IP — как у доксер-станции в nodes.js
export const SCOUT_ANSWER = { os: 'Windows 11', ip: '192.168.1.42', port: 2211 };

// Строки лога по этапам: доставка, внедрение, сбор данных. {port} подставляется
export const SCOUT_LOG = [
  ['сборка scout.pkg … ok', 'маршрут через sensei-gateway', 'стучимся в порт {port}', 'посылка у двери'],
  ['порт {port} открывает', 'притворяемся обновлением', 'обживаем уголок памяти', 'якорь закреплён'],
  ['читаем железо', 'считаем порты', 'подглядываем в антивирус', 'список программ … ok', 'пакуем конфиг'],
];

// Что в логе, когда порт неверный (после первого этапа)
export const SCOUT_MISS_LOG = ['порт {port}: кто там?', 'порт {port}: дверь захлопнулась'];
