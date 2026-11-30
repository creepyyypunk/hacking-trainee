// СЦЕНАРИЙ: шаги и комментарии. Контент отдельно от движка (engine.js).
// Автор в репликах — «сесней», это не опечатка.
//
// Шаг: { id, mode: 'script'|'free', setup, lines, spotlight, choice, waitFor, onEnter, onDone }
//   setup(state) — ОБЯЗАТЕЛЬНО: каким всё должно быть к началу шага, «как будто всё до него пройдено»
//   (прыжок отладчика и ?step= опираются только на него, см. «Отладчик» в CLAUDE.md)
//   intro — шаг до появления Сэнди; aside — вне прохода по порядку («welcome back»)
// Реплика: { text, emotion, anchor, placement, spotlight }
//   emotion — normal, happy, shock, sly, angry
//   anchor  — 'center' или селектор элемента; без anchor Сэнди остаётся на месте

// Реплика про вкладку: подсветить её и встать под ней
const atTab = (id, emotion, text) => ({
  text, emotion, spotlight: `#tab-${id}`, anchor: `#tab-${id}`, placement: 'bottom',
});

// Комментарий при входе в шаг: ничего не блокирует, шаг не ждёт, пока он погаснет
const say = (emotion, text) => ({ comment }) => comment({ emotion, text });

// ---------- Состояния для setup ----------
// state: {
//   screen: 'login'|'desktop',
//   sandy: true — Сэнди на экране,
//   tabs: { locked: 'all'|[id…], open: id|null },   нет поля — не трогать
//   map: { layer, go, scan, cracked, select },      смысл полей — modules/map.js
//   cards: [{ id, x, y }],                          откреплённые карточки; нет поля — не трогать
//   hintsShown: 0,                                  показать заново «клик — дальше» (только при прыжке)
// }

const atLogin = (state) => {
  state.screen = 'login';
  state.sandy = false;
  state.tabs.open = null;
};

const firstLogin = (state) => {
  atLogin(state);
  state.hintsShown = 0;
};

const onDesktop = (locked, sandy = true) => (state) => {
  state.screen = 'desktop';
  state.sandy = sandy;
  state.tabs.locked = locked;
};

// Первые реплики Сэнди: подсказка «клик — дальше» ещё не показана
const meetSandy = (sandy) => (state) => {
  onDesktop('all', sandy)(state);
  state.tabs.open = null;
  state.hintsShown = 0;
};

// Сетевая карта открыта, вкладки уже разблокированы (кроме Гераньки).
// select по умолчанию не задан: открытую игроком карточку при обычном проходе не трогаем
const onMap = (map) => (state) => {
  onDesktop(['geranka'])(state);
  state.tabs.open = 'map';
  Object.assign(state.map, { go: null, scan: 'off', cracked: false, ...map });
};

// ---------- Шаги ----------

const chapter = (title, steps) => steps.map((step) => ({ ...step, chapter: title }));
const play = (name) => ({ emit }) => emit(name);

const intro = chapter('Вход', [
  {
    id: 'login',
    mode: 'free',
    intro: true,
    setup: firstLogin,
    onEnter: play('intro:play:login'),
    waitFor: 'intro:done:login',
  },
  {
    id: 'boot',
    mode: 'free',
    intro: true,
    setup: firstLogin,
    onEnter: play('intro:play:boot'),
    waitFor: 'intro:done:boot',
  },
  {
    id: 'welcome',
    mode: 'free',
    intro: true,
    setup: meetSandy(false),
    onEnter: play('intro:play:welcome'),
    waitFor: 'intro:done:welcome',
  },
  // Повторное открытие игры: после него — сохранённый шаг
  {
    id: 'welcome-back',
    mode: 'free',
    intro: true,
    aside: true,
    setup: atLogin,
    onEnter: play('intro:play:back'),
    waitFor: 'intro:done:back',
  },
]);

const tour = chapter('Этап 2 · экскурсия', [
  {
    id: 'hello',
    mode: 'script',
    setup: meetSandy(true),
    lines: [
      { emotion: 'normal', anchor: 'center', text: 'Йоу! Так вот ты какая, Бульбик. Я Сэнди — ассистент, напарница и, если что, адвокат.' },
      { emotion: 'sly', anchor: 'center', text: 'Сесней велел провести тебе экскурсию. Скукотища, но ладно. Погнали, быстро.' },
    ],
  },
  {
    id: 'tour',
    mode: 'script',
    setup: onDesktop('all'),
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
    setup: onDesktop('all'),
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
    setup: onDesktop('all'),
    lines: [
      { emotion: 'happy', anchor: 'center', text: 'Вот это я понимаю! Знала, что ты своя.' },
      { emotion: 'sly', text: 'Начнём с разведки. Открывай сетевую карту.' },
    ],
  },
  {
    id: 'recon',
    mode: 'free',
    setup: onDesktop(['geranka']),
    onEnter: ({ pulseTab }) => pulseTab('map'),
    waitFor: 'tab:open:map',
  },
]);

const chapter1A = chapter('Глава 1A · сетевая карта', [
  // 1. Сеть игрока
  {
    id: 'map-local',
    mode: 'free',
    setup: onMap({ layer: 'local', go: 'internet' }),
    onEnter: say('normal', 'Это твоя сеть. Нам нужен выход наружу — жми на интернет.'),
    waitFor: 'map:go:internet',
  },
  // 2. Её локальный узел
  {
    id: 'map-gme',
    mode: 'script',
    setup: onMap({ layer: 'gme' }),
    lines: [
      { emotion: 'sly', anchor: 'center', text: 'Тут сеснея искать замучаешься. Я возьму на себя.' },
    ],
  },
  // 3. Мега-проброс
  {
    id: 'map-breach',
    mode: 'free',
    setup: onMap({ layer: 'gme' }),
    onEnter: play('map:play:breach'),
    waitFor: 'map:breach:done',
  },
  // 4. Узел, за которым прячется сеть сеснея
  {
    id: 'map-node',
    mode: 'script',
    setup: onMap({ layer: 'node', scan: 'ready' }),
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
    setup: onMap({ layer: 'node', scan: 'running' }),
    onEnter: play('map:play:scan'),
    waitFor: 'map:scan:done',
  },
  // 6. Скрытый узел: отказ → взлом → вход
  {
    id: 'map-hidden',
    mode: 'free',
    setup: onMap({ layer: 'node', scan: 'done' }),
    onEnter: say('sly', 'Это точно он.'),
    waitFor: 'map:denied:hidden',
  },
  {
    id: 'map-denied',
    mode: 'script',
    setup: onMap({ layer: 'node', scan: 'done', select: 'hidden' }),
    lines: [
      { emotion: 'angry', spotlight: '[data-card="node:hidden"]', text: 'Да заколебал, подожди.' },
    ],
  },
  {
    id: 'map-crack',
    mode: 'free',
    setup: onMap({ layer: 'node', scan: 'done', select: 'hidden' }),
    onEnter: play('map:play:crack'),
    waitFor: 'map:crack:done',
  },
  {
    id: 'map-enter',
    mode: 'free',
    setup: onMap({ layer: 'node', scan: 'done', cracked: true, go: 'hidden', select: 'hidden' }),
    onEnter: say('happy', 'Защита упала. Заходи.'),
    waitFor: 'map:go:hidden',
  },
  // 7. Сеть сеснея
  {
    id: 'map-sensei',
    mode: 'free',
    setup: onMap({ layer: 'sensei', scan: 'done', cracked: true }),
    onEnter: say('sly', 'Вот он, голубчик. Начнём со станции.'),
    waitFor: 'map:open:station',
  },
  // 8. Доксер-станция. Часть B пошлёт station:hacked, пока шаг просто ждёт
  {
    id: 'map-station',
    mode: 'free',
    setup: onMap({ layer: 'sensei', scan: 'done', cracked: true, select: 'station' }),
    waitFor: 'station:hacked',
  },
]);

export const story = [...intro, ...tour, ...chapter1A];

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
