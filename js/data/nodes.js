// Слои сетевой карты и конфиги узлов. Всё выдумано: адреса — из зарезервированных диапазонов.
//
// Слой: { nodes, links, burst, veil }
//   burst — найденные сканом узлы разлетаются из центра волной (burst — id центра)
//   veil  — пока слой не просканирован, конфиги его узлов скрыты
// Узел: { id, type, icon, name, x, y, config }
//   id     — уникален среди всех слоёв (по нему называются события map:open:<id> и т.п.)
//   type   — 'transit' (конфиг и «Перейти») или 'endpoint' (конфиг и «Взломать»)
//   icon   — имя из modules/icons.js
//   x, y   — место в окне, доли 0…1. Левый верхний угол занят справкой, левый нижний — Сэнди,
//            правый нижний — кнопкой «Просканировать сеть»
//   config — строки карточки по порядку; подписи строк — mapTexts.fields в story.js
//   to     — на какой слой ведёт «Перейти» (у transit)
//   uplink — путь назад: подпись — название прошлого слоя
//   after  — узел виден, только когда открыт этот слой
//   small  — мелкий, без IP под подписью
//   open   — какие строки видны до разведки (остальные — под плашкой «данные скрыты»); нет поля — видны все
//   partial — { строка: значение с █ }: так строка выглядит, пока узел не взломан (доксер-телефон)
// Узел с found: true появляется только после сканирования, с hidden: true — закрыт щитом.

import { PLAYER_IP } from '../config.js';
import { GME_NETWORK } from './gme-network.js';

export const LAYERS = {
  // ---------- 1. Сеть игрока ----------
  local: {
    nodes: [
      {
        id: 'laptop', type: 'endpoint', icon: 'laptop', name: 'ноутбук', x: 0.2, y: 0.5,
        config: {
          hostname: 'bulbik-laptop', ip: PLAYER_IP, mac: '3C:7A:••:••:••:1F', kind: 'ноутбук, главный пульт',
          os: 'TraineeOS 1.0', ports: '443 открыт, 1337 открыт гордо', status: 'ты здесь',
        },
      },
      {
        id: 'router', type: 'transit', icon: 'router', name: 'роутер', x: 0.42, y: 0.48,
        config: {
          hostname: 'router.home', ip: '192.168.0.1', mac: 'B0:4E:••:••:••:C3', kind: 'роутер',
          os: 'прошивка 2.4.11 (обновить забыли)', ports: '53, 80, 443', status: 'моргает, значит живой',
        },
      },
      {
        id: 'mom-phone', type: 'endpoint', icon: 'smartphone', name: 'телефон мамочки', x: 0.54, y: 0.19,
        config: {
          hostname: 'mamochka', ip: '192.168.0.12', mac: 'D8:55:••:••:••:07', kind: 'смартфон',
          os: 'Android, шрифт 200%', ports: 'все закрыты, мама бдит', status: 'онлайн, 64 открытки в очереди',
        },
      },
      {
        id: 'apple', type: 'endpoint', icon: 'smartphone', name: 'яблоко', x: 0.36, y: 0.8,
        config: {
          hostname: 'yabloko', ip: '192.168.0.15', mac: 'A4:83:••:••:••:19', kind: 'смартфон',
          os: 'iOS, обновление «ночью»', ports: '62078 открыт', status: 'онлайн, заряд 11%',
        },
      },
      {
        id: 'pokaleka', type: 'endpoint', icon: 'smartphone', name: 'покалека', x: 0.57, y: 0.81,
        config: {
          hostname: 'pokaleka', ip: '192.168.0.16', mac: '70:BB:••:••:••:E0', kind: 'смартфон (местами)',
          os: 'что-то ещё грузится', ports: '443 открыт, остальные отвалились', status: 'держится на честном слове',
        },
      },
      {
        id: 'internet', to: 'gme', type: 'transit', icon: 'globe', name: 'мировой интернет', x: 0.78, y: 0.46,
        config: {
          hostname: 'uplink.world', ip: '100.64.0.1', mac: '00:00:••:••:••:01', kind: 'внешний шлюз',
          os: 'держится на изоленте с 1983 года', ports: 'все 65535', status: 'открыт, 80% трафика — котики',
        },
      },
      // Прямой ход к сеснею: появляется, когда его сеть уже открыта
      {
        id: 'shortcut', to: 'sesnei', after: 'sesnei', type: 'transit', icon: 'route', name: 'mow-local-node', x: 0.84, y: 0.17,
        config: {
          hostname: 'mow-local-node', ip: '100.104.0.1', mac: '00:1B:••:••:••:E9', kind: 'прорубленный ход',
          os: 'NodeOS 5.0', ports: 'все, что Сэнди выбила', status: 'прямиком к сеснею, он не в курсе',
        },
      },
    ],
    links: [
      ['laptop', 'router'], ['router', 'mom-phone'], ['router', 'apple'],
      ['router', 'pokaleka'], ['router', 'internet'], ['internet', 'shortcut'],
    ],
  },

  // ---------- 2. Её локальный узел ----------
  gme: {
    burst: 'gme-hub',
    nodes: [
      {
        id: 'gme-hub', type: 'transit', icon: 'server', name: 'gme-local-node', x: 0.5, y: 0.5,
        config: {
          hostname: 'gme-local-node', ip: '100.72.0.1', mac: '00:1B:••:••:••:72', kind: 'локальный узел связи',
          os: 'NodeOS 4.2', ports: '179, 443, 8443', status: 'гудит, но держится',
        },
      },
      {
        id: 'gme-tv', type: 'endpoint', icon: 'tv', name: 'телевизор соседей', x: 0.629, y: 0.436,
        config: {
          hostname: 'smart-tv-87', ip: '100.72.14.31', mac: '64:1C:••:••:••:5A', kind: 'смарт-ТВ',
          os: 'TVOS 6, реклама включена', ports: '8008, 9080', status: 'третий час идёт сериал',
        },
      },
      {
        id: 'gme-camera', type: 'endpoint', icon: 'camera', name: 'камера подъезда', x: 0.404, y: 0.67,
        config: {
          hostname: 'cam-podezd-2', ip: '100.72.20.8', mac: 'E0:50:••:••:••:B4', kind: 'ip-камера',
          os: 'прошивка 1.0.0 (с завода)', ports: '554, 8000', status: 'следит за голубем',
        },
      },
      {
        id: 'gme-printer', type: 'endpoint', icon: 'printer', name: 'принтер', x: 0.558, y: 0.268,
        config: {
          hostname: 'printer-buh', ip: '100.72.33.90', mac: '9C:93:••:••:••:11', kind: 'принтер',
          os: 'прошивка 9.9, характер скверный', ports: '631, 9100', status: 'замятие бумаги, которой нет',
        },
      },
      {
        id: 'gme-kettle', type: 'endpoint', icon: 'kettle', name: 'умный чайник', x: 0.474, y: 0.243,
        config: {
          hostname: 'kettle-pro-max', ip: '100.72.41.7', mac: '50:EC:••:••:••:9D', kind: 'чайник с вай-фаем',
          os: 'TeaOS 3.1', ports: '418 (я чайник)', status: 'кипит от возмущения',
        },
      },
      {
        id: 'gme-tablet', type: 'endpoint', icon: 'tablet', name: 'детский планшет', x: 0.612, y: 0.619,
        config: {
          hostname: 'tablet-detskiy', ip: '100.72.52.64', mac: '84:C0:••:••:••:3E', kind: 'планшет',
          os: 'Android, экран липкий', ports: '443 открыт', status: 'одна и та же песенка, повтор 214',
        },
      },
      {
        id: 'gme-pc', type: 'endpoint', icon: 'desktop', name: 'игровой комп', x: 0.374, y: 0.484,
        config: {
          hostname: 'nagibator-pc', ip: '100.72.60.13', mac: '2C:F0:••:••:••:66', kind: 'компьютер',
          os: 'Windows, 41 вкладка', ports: '27015, 443', status: 'проигрывает и винит пинг',
        },
      },
      {
        id: 'gme-uplink', to: 'local', uplink: true, type: 'transit', icon: 'uplink', x: 0.393, y: 0.248,
        config: {
          hostname: 'uplink.home', ip: '100.72.0.2', mac: '00:1B:••:••:••:02', kind: 'обратный канал',
          os: 'NodeOS 4.2', ports: '179', status: 'дорога домой, тапки на месте',
        },
      },
      // Вперёд: появляется после мега-проброса
      {
        id: 'gme-route', to: 'node', after: 'node', type: 'transit', icon: 'route', name: 'local node', x: 0.517, y: 0.075,
        config: {
          hostname: 'mow-local-node', ip: '100.104.0.1', mac: '00:1B:••:••:••:E9', kind: 'пробитый канал',
          os: 'NodeOS 5.0', ports: 'те, что остались целы', status: 'ещё дымится',
        },
      },
      ...GME_NETWORK,
    ],
    links: [
      ['gme-hub', 'gme-uplink'], ['gme-hub', 'gme-route'],
      ...GME_NETWORK.map(({ id, parent }) => [parent, id]),
      ['gme-hub', 'gme-tv'], ['gme-hub', 'gme-camera'], ['gme-hub', 'gme-printer'],
      ['gme-hub', 'gme-kettle'], ['gme-hub', 'gme-tablet'], ['gme-hub', 'gme-pc'],
    ],
  },

  // ---------- 4–6. Узел, к которому подключена сеть сеснея ----------
  node: {
    veil: true,
    nodes: [
      {
        id: 'node-hub', type: 'transit', icon: 'server', name: 'local node', x: 0.5, y: 0.5,
        config: {
          hostname: 'mow-local-node', ip: '100.104.0.1', mac: '00:1B:••:••:••:E9', kind: 'локальный узел связи',
          os: 'NodeOS 5.0', ports: '179, 443, остальные спрятаны', status: 'прятал устройства, да не спрятал',
        },
      },
      {
        id: 'node-uplink', to: 'gme', uplink: true, type: 'transit', icon: 'uplink', x: 0.2, y: 0.61,
        config: {
          hostname: 'uplink.gme', ip: '100.104.0.2', mac: '00:1B:••:••:••:02', kind: 'обратный канал',
          os: 'NodeOS 5.0', ports: '179', status: 'шесть узлов назад, и ты дома',
        },
      },
      {
        id: 'node-tv', found: true, type: 'endpoint', icon: 'tv', name: 'телик на кухне', x: 0.34, y: 0.23,
        config: {
          hostname: 'kitchen-tv', ip: '100.104.18.40', mac: '78:BD:••:••:••:2A', kind: 'смарт-ТВ',
          os: 'TVOS 7', ports: '8008, 9080', status: 'новости без звука',
        },
      },
      {
        id: 'node-phone', found: true, type: 'endpoint', icon: 'smartphone', name: 'чей-то телефон', x: 0.48, y: 0.15,
        config: {
          hostname: 'phone-dimon', ip: '100.104.22.5', mac: 'F4:60:••:••:••:D1', kind: 'смартфон',
          os: 'Android 13', ports: 'закрыты', status: 'заряд 2%, паника',
        },
      },
      {
        id: 'node-watch', found: true, type: 'endpoint', icon: 'watch', name: 'часы бегуна', x: 0.62, y: 0.18,
        config: {
          hostname: 'fit-watch-4', ip: '100.104.31.77', mac: '18:B4:••:••:••:70', kind: 'смарт-часы',
          os: 'FitOS 2', ports: '443 открыт', status: '37 шагов за сегодня',
        },
      },
      {
        id: 'node-camera', found: true, type: 'endpoint', icon: 'camera', name: 'камера на парковке', x: 0.74, y: 0.25,
        config: {
          hostname: 'cam-parking', ip: '100.104.35.12', mac: 'E0:50:••:••:••:8F', kind: 'ip-камера',
          os: 'прошивка 1.2', ports: '554', status: 'смотрит в сугроб',
        },
      },
      {
        id: 'node-speaker', found: true, type: 'endpoint', icon: 'speaker', name: 'умная колонка', x: 0.84, y: 0.41,
        config: {
          hostname: 'kolonka', ip: '100.104.44.9', mac: '64:DB:••:••:••:C5', kind: 'колонка',
          os: 'VoiceOS 11', ports: '1961, 443', status: 'подслушивает, но не осуждает',
        },
      },
      {
        id: 'node-printer', found: true, type: 'endpoint', icon: 'printer', name: 'принтер в офисе', x: 0.6, y: 0.83,
        config: {
          hostname: 'office-printer-3', ip: '100.104.50.21', mac: '9C:93:••:••:••:B7', kind: 'принтер',
          os: 'прошивка 4.0', ports: '631, 9100', status: 'жёлтый кончился — не печатает чёрным',
        },
      },
      {
        id: 'node-vacuum', found: true, type: 'endpoint', icon: 'vacuum', name: 'робот-пылесос', x: 0.46, y: 0.85,
        config: {
          hostname: 'vacuum-gosha', ip: '100.104.58.3', mac: '04:CF:••:••:••:52', kind: 'пылесос',
          os: 'DustOS 1.8', ports: '8053', status: 'застрял под диваном, просит помощи',
        },
      },
      {
        id: 'node-laptop', found: true, type: 'endpoint', icon: 'laptop', name: 'ноут студента', x: 0.32, y: 0.75,
        config: {
          hostname: 'diplom-final-2', ip: '100.104.63.88', mac: 'A8:A1:••:••:••:0B', kind: 'ноутбук',
          os: 'Linux, третий за неделю', ports: '22, 8888', status: 'диплом — 4%',
        },
      },
      {
        id: 'node-console', found: true, type: 'endpoint', icon: 'gamepad', name: 'приставка', x: 0.2, y: 0.36,
        config: {
          hostname: 'console-5', ip: '100.104.71.30', mac: '00:D9:••:••:••:4C', kind: 'игровая приставка',
          os: 'обновляется, 118 ГБ', ports: '3478, 9295', status: 'осталось 2 часа (уже 5 часов)',
        },
      },
      {
        id: 'hidden', to: 'sesnei', found: true, hidden: true, type: 'transit', icon: 'unlocked', name: 'sesnei network', x: 0.74, y: 0.72,
        config: {
          hostname: 'sesnei-gateway', ip: '100.104.7.21', mac: 'DE:AD:••:••:••:EF', kind: 'шлюз частной сети',
          os: 'SesneyOS, сборка «не лезь»', ports: 'были закрыты', status: 'защита снята',
        },
      },
    ],
    links: [
      ['node-hub', 'node-uplink'],
      ['node-hub', 'node-tv'], ['node-hub', 'node-phone'], ['node-hub', 'node-watch'], ['node-hub', 'node-camera'],
      ['node-hub', 'node-speaker'], ['node-hub', 'node-printer'], ['node-hub', 'node-vacuum'],
      ['node-hub', 'node-laptop'], ['node-hub', 'node-console'], ['node-hub', 'hidden'],
    ],
  },

  // ---------- 7–8. Сеть сеснея ----------
  sesnei: {
    nodes: [
      {
        id: 'sesnei-hub', type: 'transit', icon: 'server', name: 'sesnei-hub', x: 0.5, y: 0.46,
        config: {
          hostname: 'sesnei-hub', ip: '192.168.1.1', mac: 'DE:AD:••:••:••:01', kind: 'домашний хаб',
          os: 'SesneyOS, патчи «на выходных»', ports: '53, 80, 443, 1337', status: 'думает, что его не видно',
        },
      },
      {
        id: 'station', type: 'endpoint', icon: 'desktop', name: 'доксер-станция', x: 0.29, y: 0.48,
        open: ['hostname', 'ip', 'status'],
        config: {
          hostname: 'DOXER-STATION',
          ip: '192.168.1.42',
          status: 'доступ заблокирован',
          user: 'sesnei (администратор)',
          os: 'Windows 11 Pro 23H2 (обновлялась 2 года назад)',
          // TODO(автор): железо поменять на реальное
          arch: 'x64',
          cpu: 'Intel Core i5-12400F',
          gpu: 'RTX 3060',
          ram: '16 ГБ',
          disk: 'SSD 512 ГБ · HDD 1 ТБ',
          mac: '3C:7C:3F:██:██:42',
          ports: '22 (ssh) · 80 (http) · 443 (https) · 445 (smb) · 3389 (rdp) · 2211 (?)',
          antivirus: 'Защитник Windows: спит',
          firewall: 'выключен „временно“ с 2023 года',
          apps: 'Telegram, Steam, Sims 3, Sims 4, Minecraft, Клуб Винкс, VS Code',
          vulns: [
            '— SMB без патчей',
            '— RDP с паролем по умолчанию',
            '— игры запускаются с правами администратора',
            '— пароль Wi‑Fi лежит в Документах (wifi.txt)', // приманка: ханипот (HONEYPOT в data/builder.js)
          ].join('\n'),
        },
      },
      // Глава 3: номер нужен для входа в Телеграм; взлом и перехват SMS — modules/phone.js
      {
        id: 'doxphone', type: 'endpoint', icon: 'smartphone', name: 'доксер-телефон', x: 0.78, y: 0.22,
        config: {
          hostname: 'doxer-phone', ip: '10.13.37.3', mac: 'DE:AD:••:••:••:03', kind: 'смартфон',
          // Номер выдуманный. TODO(автор): можно поменять — Телеграм сверяет ввод с ним
          phone: '+7 977 405-61-44',
          os: 'SesneyOS mobile', ports: 'закрыты', status: 'онлайн, без звука',
        },
        // До взлома телефона: █ — смаз
        partial: { phone: '+7 9██ ███-22-11' },
      },
      {
        id: 'sesnei-uplink', to: 'node', uplink: true, type: 'transit', icon: 'uplink', x: 0.79, y: 0.79,
        config: {
          hostname: 'uplink.mow', ip: '192.168.1.2', mac: 'DE:AD:••:••:••:02', kind: 'обратный канал',
          os: 'SesneyOS, сборка «не лезь»', ports: '179', status: 'дверь вынесена, можно выходить',
        },
      },
    ],
    links: [['sesnei-hub', 'station'], ['sesnei-hub', 'doxphone'], ['sesnei-hub', 'sesnei-uplink']],
  },
};

const byId = new Map();
for (const [layer, { nodes }] of Object.entries(LAYERS)) {
  for (const node of nodes) byId.set(node.id, { node, layer });
}

export const getNode = (id) => byId.get(id)?.node;
// На каком слое узел
export const layerOf = (id) => byId.get(id)?.layer;
