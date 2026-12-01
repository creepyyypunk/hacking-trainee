// Большая чужая сеть слоя gme: появляется после скана (map-gme-scan). Поля узлов — как в nodes.js,
// плюс parent — к кому подключён: из него получаются связи. Порядок — от центра к краям: так они и вылетают.
// Места подобраны, чтобы подписи не налезали друг на друга, на справку, Сэнди и кнопку скана.

const node = (id, parent, type, icon, name, [x, y], config) => ({
  id, parent, type, icon, name, x, y, config, found: true, small: true,
});

const HUB = 'gme-hub';

export const GME_NETWORK = [
  // ---------- 1-й уровень: узлы, за которыми прячутся остальные ----------
  node('gme-yard', HUB, 'transit', 'switch', 'коммутатор двора', [0.559, 0.797], {
    hostname: 'sw-dvor-5', ip: '100.72.80.1', mac: '00:24:••:••:••:80', kind: 'коммутатор',
    os: 'прошивка 2.0, пыль 4 мм', ports: '24, из них 3 выбиты ногой', status: 'гудит басом',
  }),
  node('gme-dorm', HUB, 'transit', 'router', 'роутер общаги', [0.724, 0.207], {
    hostname: 'obshaga-3', ip: '100.72.90.1', mac: 'B0:BE:••:••:••:90', kind: 'роутер',
    os: 'прошивка «не трогай, работает»', ports: '80, 443', status: '212 клиентов, 1 антенна',
  }),
  node('gme-office', HUB, 'transit', 'server', 'офисный шлюз', [0.251, 0.243], {
    hostname: 'office-gw', ip: '100.72.100.1', mac: '00:50:••:••:••:A0', kind: 'шлюз',
    os: 'админ в отпуске', ports: '22, 443, 3389 (зря)', status: 'работает до 18:00',
  }),
  node('gme-cafe', HUB, 'transit', 'router', 'вай-фай кафе', [0.885, 0.653], {
    hostname: 'free-coffee-wifi', ip: '100.72.110.1', mac: 'C0:4A:••:••:••:B1', kind: 'роутер',
    os: 'прошивка 1.3', ports: '80, 443', status: 'пароль на чеке, чек выброшен',
  }),
  node('gme-tower', HUB, 'transit', 'antenna', 'вышка связи', [0.172, 0.794], {
    hostname: 'bts-gme-12', ip: '100.72.120.1', mac: '00:E0:••:••:••:C2', kind: 'базовая станция',
    os: 'CellOS 8', ports: '2152, 36412', status: 'на вышке гнездо, аист против',
  }),

  // ---------- 2-й уровень ----------
  node('gme-door', 'gme-yard', 'endpoint', 'speaker', 'домофон', [0.432, 0.912], {
    hostname: 'domofon-2', ip: '100.72.80.14', mac: '38:AF:••:••:••:14', kind: 'домофон',
    os: 'прошивка 0.9', ports: '5060', status: 'открывает всем, кто скажет «почта»',
  }),
  node('gme-gate', 'gme-yard', 'endpoint', 'gate', 'шлагбаум', [0.492, 0.913], {
    hostname: 'shlagbaum', ip: '100.72.80.20', mac: '38:AF:••:••:••:20', kind: 'шлагбаум',
    os: 'прошивка 1.1', ports: '4001', status: 'поднят с прошлой весны',
  }),
  node('gme-wifi', 'gme-yard', 'transit', 'router', 'вай-фай соседа', [0.681, 0.907], {
    hostname: 'ne-podkluchatsya', ip: '100.72.81.1', mac: '14:CC:••:••:••:81', kind: 'роутер',
    os: 'прошивка 3.0', ports: '80, 443', status: 'пароль 12345678, и это секрет',
  }),
  node('gme-freshman', 'gme-dorm', 'endpoint', 'laptop', 'ноут первокура', [0.668, 0.06], {
    hostname: 'kursach-zavtra', ip: '100.72.90.33', mac: 'A8:5E:••:••:••:33', kind: 'ноутбук',
    os: 'Windows, не активирована', ports: '443, 6881', status: 'курсовая: 0 из 30 страниц',
  }),
  node('gme-console', 'gme-dorm', 'endpoint', 'gamepad', 'приставка на 14 чел.', [0.786, 0.33], {
    hostname: 'komnata-314', ip: '100.72.90.41', mac: '00:D9:••:••:••:41', kind: 'игровая приставка',
    os: 'два геймпада, один кусает', ports: '3478', status: 'очередь до четверга',
  }),
  node('gme-warden', 'gme-dorm', 'endpoint', 'smartphone', 'телефон комендантши', [0.774, 0.064], {
    hostname: 'valentina-petrovna', ip: '100.72.90.2', mac: 'D8:55:••:••:••:02', kind: 'смартфон',
    os: 'кнопочный, но с душой', ports: 'слышит всё', status: 'идёт по коридору',
  }),
  node('gme-repeater', 'gme-dorm', 'transit', 'antenna', 'репитер на скотче', [0.874, 0.104], {
    hostname: 'repeater-3-etazh', ip: '100.72.91.1', mac: 'EC:08:••:••:••:91', kind: 'репитер',
    os: 'прошивка 1.0, скотч 2.0', ports: '80', status: 'держится, но не сигнал',
  }),
  node('gme-1c', 'gme-office', 'endpoint', 'server', 'сервер 1С', [0.254, 0.061], {
    hostname: 'buh-1c', ip: '100.72.100.10', mac: '00:50:••:••:••:10', kind: 'сервер',
    os: 'Windows Server 2008', ports: '1541, 1560', status: 'считает, просит не дышать',
  }),
  node('gme-buh', 'gme-office', 'endpoint', 'laptop', 'ноут бухгалтера', [0.164, 0.218], {
    hostname: 'galina-nb', ip: '100.72.100.24', mac: '54:E1:••:••:••:24', kind: 'ноутбук',
    os: 'Windows, пасьянс открыт', ports: '445', status: 'отчёт «итог_точно_финал(7)»',
  }),
  node('gme-coffee', 'gme-office', 'endpoint', 'kettle', 'кофемашина', [0.315, 0.103], {
    hostname: 'coffee-boss', ip: '100.72.100.77', mac: '50:EC:••:••:••:77', kind: 'кофемашина',
    os: 'BeanOS 5', ports: '8080', status: 'требует очистки с января',
  }),
  node('gme-desk', 'gme-office', 'transit', 'switch', 'хаб под столом', [0.116, 0.354], {
    hostname: 'hub-noname', ip: '100.72.101.1', mac: '00:00:••:••:••:65', kind: 'хаб',
    os: 'прошивки нет и не было', ports: '8, ногой задевают пятый', status: 'никто не знает, зачем он',
  }),
  node('gme-till', 'gme-cafe', 'endpoint', 'till', 'касса', [0.969, 0.704], {
    hostname: 'kassa-1', ip: '100.72.110.5', mac: '00:1F:••:••:••:05', kind: 'касса',
    os: 'CashOS 2.2', ports: '9100', status: 'чековая лента на исходе',
  }),
  node('gme-jazz', 'gme-cafe', 'endpoint', 'speaker', 'колонка с джазом', [0.945, 0.824], {
    hostname: 'jazz-24-7', ip: '100.72.110.8', mac: '64:DB:••:••:••:08', kind: 'колонка',
    os: 'VoiceOS 9', ports: '1961', status: 'один плейлист, третий год',
  }),
  node('gme-barista', 'gme-cafe', 'endpoint', 'smartphone', 'телефон бариста', [0.949, 0.521], {
    hostname: 'raf-na-kokosovom', ip: '100.72.110.19', mac: 'F4:60:••:••:••:19', kind: 'смартфон',
    os: 'Android 14', ports: 'закрыты', status: 'пишет имена на стаканах с ошибками',
  }),
  node('gme-freelancer', 'gme-cafe', 'endpoint', 'laptop', 'ноут фрилансера', [0.85, 0.821], {
    hostname: 'freedom-nb', ip: '100.72.110.40', mac: '3C:22:••:••:••:40', kind: 'ноутбук',
    os: 'macOS, наклейки 80%', ports: '443', status: 'один капучино на шесть часов',
  }),
  node('gme-taxi', 'gme-tower', 'endpoint', 'smartphone', 'телефон таксиста', [0.104, 0.678], {
    hostname: 'shashechki', ip: '100.72.120.17', mac: '70:BB:••:••:••:17', kind: 'смартфон',
    os: 'Android, три навигатора', ports: '443', status: '«буду через две минуты»',
  }),
  node('gme-truck', 'gme-tower', 'endpoint', 'tablet', 'навигатор самосвала', [0.082, 0.793], {
    hostname: 'kamaz-nav', ip: '100.72.120.52', mac: '84:C0:••:••:••:52', kind: 'навигатор',
    os: 'карты 2014 года', ports: '2947', status: 'через 200 метров разворот. снова',
  }),
  node('gme-fisher', 'gme-tower', 'endpoint', 'smartphone', 'телефон рыбака', [0.258, 0.791], {
    hostname: 'ne-klyuet', ip: '100.72.120.66', mac: 'D8:55:••:••:••:66', kind: 'смартфон',
    os: 'пахнет карасём', ports: 'закрыты', status: 'вне зоны. ему там хорошо',
  }),

  // ---------- 3-й уровень ----------
  node('gme-neighbor', 'gme-wifi', 'endpoint', 'smartphone', 'телефон соседа', [0.769, 0.91], {
    hostname: 'sosed', ip: '100.72.81.12', mac: 'A4:83:••:••:••:12', kind: 'смартфон',
    os: 'iOS, память забита', ports: '62078', status: 'пишет в чат дома капсом',
  }),
  node('gme-lamp', 'gme-wifi', 'endpoint', 'bulb', 'умная лампочка', [0.732, 0.754], {
    hostname: 'lampa', ip: '100.72.81.30', mac: '7C:B9:••:••:••:30', kind: 'лампочка',
    os: 'LightOS 1.4', ports: '55443', status: 'самая яркая в этой сети',
  }),
  node('gme-cat', 'gme-wifi', 'endpoint', 'bowl', 'кормушка кота', [0.595, 0.913], {
    hostname: 'barsik-food', ip: '100.72.81.44', mac: '68:57:••:••:••:44', kind: 'кормушка',
    os: 'MeowOS 3', ports: '9000', status: 'пять обедов за утро, кот что-то знает',
  }),
  node('gme-lectures', 'gme-repeater', 'endpoint', 'tablet', 'планшет с лекциями', [0.94, 0.229], {
    hostname: 'konspekt', ip: '100.72.91.7', mac: '84:C0:••:••:••:07', kind: 'планшет',
    os: 'Android, трещина наискосок', ports: '443', status: 'лекции не открывали ни разу',
  }),
  node('gme-toaster', 'gme-repeater', 'endpoint', 'toaster', 'умный тостер', [0.956, 0.061], {
    hostname: 'toster-kontraband', ip: '100.72.91.13', mac: '50:EC:••:••:••:13', kind: 'тостер',
    os: 'BreadOS 2', ports: '1200 Вт', status: 'спрятан от комендантши',
  }),
  node('gme-watch', 'gme-desk', 'endpoint', 'watch', 'часы директора', [0.054, 0.217], {
    hostname: 'boss-watch', ip: '100.72.101.3', mac: '18:B4:••:••:••:03', kind: 'смарт-часы',
    os: 'FitOS 4', ports: '443', status: 'пульс 140: увидел отчёт',
  }),
  node('gme-fax', 'gme-desk', 'endpoint', 'printer', 'факс', [0.03, 0.337], {
    hostname: 'fax-1998', ip: '100.72.101.8', mac: '00:80:••:••:••:08', kind: 'факс',
    os: 'старше тебя, малышка', ports: 'телефонная розетка', status: 'ждёт факса. любого',
  }),
  node('gme-printer2', 'gme-desk', 'endpoint', 'printer', 'принтер №2', [0.039, 0.479], {
    hostname: 'printer-buh-2', ip: '100.72.101.9', mac: '9C:93:••:••:••:09', kind: 'принтер',
    os: 'прошивка 9.9, характер хуже', ports: '631, 9100', status: 'завидует принтеру №1',
  }),
];
