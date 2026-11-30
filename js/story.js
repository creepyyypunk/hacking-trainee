// СЦЕНАРИЙ: шаги и комментарии. Контент отдельно от движка (engine.js).
// Автор в репликах — «сесней», это не опечатка.
//
// Шаг: { id, mode: 'script'|'free', lines, spotlight, lockTabs, unlockTabs, choice, tab, map, waitFor, onEnter, onDone }
//   tab — раздел, который шаг открывает сам; map — правка состояния сетевой карты (modules/map.js)
// Реплика: { text, emotion, anchor, placement, spotlight }
//   emotion — normal, happy, shock, sly, angry
//   anchor  — 'center' или селектор элемента; без anchor Сэнди остаётся на месте

// Реплика про вкладку: подсветить её и встать под ней
const atTab = (id, emotion, text) => ({
  text, emotion, spotlight: `#tab-${id}`, anchor: `#tab-${id}`, placement: 'bottom',
});

// Комментарий при входе в шаг: ничего не блокирует, шаг не ждёт, пока он погаснет
const say = (emotion, text) => ({ comment }) => comment({ emotion, text });

export const story = [
  // ---------- Экскурсия ----------
  {
    id: 'hello',
    mode: 'script',
    lockTabs: 'all',
    lines: [
      { emotion: 'normal', anchor: 'center', text: 'Йоу! Так вот ты какая, Бульбик. Я Сэнди — ассистент, напарница и, если что, адвокат.' },
      { emotion: 'sly', anchor: 'center', text: 'Сесней велел провести тебе экскурсию. Скукотища, но ладно. Погнали, быстро.' },
    ],
  },
  {
    id: 'tour',
    mode: 'script',
    lines: [
      atTab('map', 'normal', 'Сетевая карта. Тут видно все устройства вокруг: компы, телефоны, всякое. Через неё мы найдём сеснея.'),
      atTab('builder', 'happy', 'Конструктор. Собираем тут всяких зверушек: разведчиков, трояны и кое-что пострашнее. Как лего, только незаконно. Шучу. Наверное.'),
      atTab('decrypt', 'normal', 'Дешифратор. Всё зашифрованное превращаем обратно в читаемое. Иногда я при этом потею, не обращай внимания.'),
      atTab('telegram', 'sly', 'Телеграм. Сносы, доксы и прочая бытовая магия. Сюда мы ещё заглянем, обещаю.'),
      atTab('geranka', 'shock', 'А это... не трогай. Сесней запретил. Видишь замок? Вот и не надо.'),
    ],
  },
  {
    id: 'pitch',
    mode: 'script',
    lines: [
      { emotion: 'normal', anchor: 'center', text: 'Ну вот и всё. Скука, да?' },
      { emotion: 'sly', anchor: 'center', text: 'Слушай... мы же подруги? Как тебе идея взломать сеснея?' },
    ],
    // «Выбор без выбора»: «Нет» убегает от курсора; нажали с клавиатуры — реакция, и «Нет» → «Да!»
    choice: [
      { id: 'yes', text: 'Да!' },
      {
        id: 'yes',
        text: 'Нет',
        runaway: true,
        reaction: { emotion: 'angry', text: 'Неправильный ответ. Попробуй ещё раз.' },
        becomes: 'Да!',
      },
    ],
  },
  {
    id: 'agree',
    mode: 'script',
    lines: [
      { emotion: 'happy', text: 'Вот это я понимаю! Знала, что ты своя.' },
      { emotion: 'sly', text: 'Начнём с разведки. Открывай сетевую карту.' },
    ],
  },
  {
    id: 'recon',
    mode: 'free',
    unlockTabs: ['map', 'builder', 'decrypt', 'telegram'],
    onEnter: ({ pulseTab }) => pulseTab('map'),
    waitFor: 'tab:open:map',
  },

  // ---------- Глава 1, часть A: сетевая карта ----------
  // 1. Сеть игрока
  {
    id: 'map-local',
    mode: 'free',
    tab: 'map',
    map: { layer: 'local', go: 'internet' },
    onEnter: say('normal', 'Это твоя сеть. Нам нужен выход наружу — жми на интернет.'),
    waitFor: 'map:go:internet',
  },
  // 2. Её локальный узел
  {
    id: 'map-gme',
    mode: 'script',
    tab: 'map',
    map: { layer: 'gme', go: null },
    lines: [
      { emotion: 'sly', anchor: 'center', text: 'Тут сеснея искать замучаешься. Я возьму на себя.' },
    ],
  },
  // 3. Мега-проброс
  {
    id: 'map-breach',
    mode: 'free',
    tab: 'map',
    onEnter: ({ emit }) => emit('map:play:breach'),
    waitFor: 'map:breach:done',
  },
  // 4. Узел, за которым прячется сеть сеснея
  {
    id: 'map-node',
    mode: 'script',
    tab: 'map',
    map: { layer: 'node', scan: 'ready' },
    lines: [
      { emotion: 'shock', text: 'Кажется, сесней скрыл весь местный узел.' },
      { emotion: 'sly', spotlight: '#map-scan', anchor: '#map-scan', placement: 'top', text: 'Надо просканировать сеть.' },
    ],
    waitFor: 'map:scan',
  },
  // 5. Скан
  {
    id: 'map-scan',
    mode: 'free',
    tab: 'map',
    map: { scan: 'running' },
    onEnter: ({ emit }) => emit('map:play:scan'),
    waitFor: 'map:scan:done',
  },
  // 6. Скрытый узел: отказ → взлом → вход
  {
    id: 'map-hidden',
    mode: 'free',
    tab: 'map',
    map: { scan: 'done' },
    onEnter: say('sly', 'Это точно он.'),
    waitFor: 'map:denied:hidden',
  },
  {
    id: 'map-denied',
    mode: 'script',
    tab: 'map',
    map: { select: 'hidden' },
    lines: [
      { emotion: 'angry', spotlight: '[data-card="node:hidden"]', text: 'Да заколебал, подожди.' },
    ],
  },
  {
    id: 'map-crack',
    mode: 'free',
    tab: 'map',
    map: { select: 'hidden' },
    onEnter: ({ emit }) => emit('map:play:crack'),
    waitFor: 'map:crack:done',
  },
  {
    id: 'map-enter',
    mode: 'free',
    tab: 'map',
    map: { cracked: true, go: 'hidden', select: 'hidden' },
    onEnter: say('happy', 'Защита упала. Заходи.'),
    waitFor: 'map:go:hidden',
  },
  // 7. Сеть сеснея
  {
    id: 'map-sensei',
    mode: 'free',
    tab: 'map',
    map: { layer: 'sensei', go: null },
    onEnter: say('sly', 'Вот он, голубчик. Начнём со станции.'),
    waitFor: 'map:open:station',
  },
  // 8. Доксер-станция. Часть B пошлёт station:hacked, пока шаг просто ждёт
  {
    id: 'map-station',
    mode: 'free',
    tab: 'map',
    map: { select: 'station' },
    waitFor: 'station:hacked',
  },
];

// Реакции на события в режиме comment. Значение — реплика или массив (берётся случайная).
// step — реакция только на этом шаге; без step — всегда.
export const comments = {
  'tab:blocked:geranka': { emotion: 'angry', text: 'Я же сказала — не трогай.' },
  'tab:early:*': { step: 'recon', emotion: 'normal', text: 'Рано. Сначала разведка.' },

  // «Взломать» не ту цель
  'map:hack:laptop': { emotion: 'normal', text: 'Это твой ноут, Бульбик. Он и так твой' },
  'map:hack:apple': { emotion: 'sly', text: 'Зачем тебе взламывать свой телефон?' },
  'map:hack:mom-phone': { emotion: 'shock', text: 'Ты что, на маму руку поднимаешь? Не отвлекайся, сесней ждёт' },
  'map:hack:pokaleka': { emotion: 'normal', text: 'Его и так жизнь потрепала, оставь' },
  'map:hack:doxphone': { emotion: 'sly', text: 'Малышка, давай сначала разберёмся со станцией)' },
  'map:hack:station': [], // часть B
  // Любое чужое устройство
  'map:hack:*': [
    { emotion: 'normal', text: 'Не трать время, пока сесней не заметил, что мы тут исполняем' },
    { emotion: 'normal', text: 'Это не он. Не светись, нам ещё сеснея ломать' },
    { emotion: 'normal', text: 'Нам чужие не нужны, у нас конкретная цель' },
    { emotion: 'angry', text: 'Бульбик, фокус. Чем дольше тут сидим, тем выше шанс, что сесней спалит' },
    { emotion: 'sly', text: 'Не, этот скучный. Ищи сеснея' },
    { emotion: 'sly', text: 'Мимо. У сеснея IP замазан, ищи решётки' },
  ],
};

// Подписи сетевой карты. Имена и конфиги узлов — в data/nodes.js
export const mapTexts = {
  layers: {
    local: 'local network',
    gme: 'gme-local-node',
    node: 'local node',
    sensei: 'sensei network',
  },
  // Как меняется заголовок слоя во время мега-проброса
  breachRoute: [
    'gme-local-node', 'gme-global-node', 'by-global-node', 'ru-global-node',
    'mow-global-node', 'mow-local-node', 'local node',
  ],
  scan: 'Просканировать сеть',
  scanning: 'Сканирую…',
  hack: 'Взломать',
  go: 'Перейти',
  denied: 'ДОСТУП ЗАПРЕЩЁН',
  hiddenName: 'скрыто',
  hiddenIp: '###.###.#.##',
  hiddenValue: '██████',
  // Строки карточки узла
  fields: {
    hostname: 'hostname',
    ip: 'ip',
    mac: 'mac',
    kind: 'тип',
    os: 'ос',
    ports: 'порты',
    status: 'статус',
  },
};
