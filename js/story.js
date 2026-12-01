// СЦЕНАРИЙ: шаги и комментарии. Контент отдельно от движка (engine.js).
// Автор в репликах — «сесней», это не опечатка.
//
// Шаг: { id, mode: 'script'|'free', setup, lines, spotlight, choice, waitFor, onEnter, onDone }
//   setup(state) — ОБЯЗАТЕЛЬНО: каким всё должно быть к началу шага, «как будто всё до него пройдено»
//   (прыжок отладчика и ?step= опираются только на него, см. «Отладчик» в CLAUDE.md)
//   intro — шаг до появления Сэнди; aside — вне прохода по порядку («welcome back»)
//   jumpOnly — промежуточное состояние для отладчика: при обычном проходе пропускается
// Реплика: { text, emotion, anchor, placement, spotlight }
//   emotion — normal, happy, shock, sly, angry
//   anchor  — 'center' или селектор элемента; без anchor Сэнди остаётся на месте

import { CHIMERA_PARTS, CHIMERA_SAMPLE, TARGET } from './data/builder.js';
import { loadState } from './store.js';

// Реплика про вкладку: подсветить её и встать под ней
const atTab = (id, emotion, text) => ({
  text, emotion, spotlight: `#tab-${id}`, anchor: `#tab-${id}`, placement: 'bottom',
});

// Комментарий при входе в шаг: ничего не блокирует, шаг не ждёт, пока он погаснет
const say = (emotion, text) => ({ comment }) => comment({ emotion, text });

// ---------- Состояния для setup ----------
// state: {
//   screen: 'login'|'desktop'|'remote',
//   sandy: true — Сэнди на экране,
//   tabs: { locked: 'all'|[id…], open: id|null },   нет поля — не трогать
//   map: { layer, go, scan, cracked, select, station, exploit, build, attack },   смысл полей — modules/map.js
//   builder: { section, scout, fields, tried, chimera, build, pulse },            смысл — modules/builder-core.js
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
  Object.assign(state.map, {
    go: null, scan: 'off', cracked: false, station: 'blocked', exploit: false, build: null, attack: 'off', ...map,
  });
};

// Сеть сеснея, карточка станции открыта
const atStation = (station, map) => onMap({
  layer: 'sensei', scan: 'done', cracked: true, select: 'station', station, ...map,
});

// Конструктор открыт; на карте позади — сеть сеснея
const inBuilder = (builder, station = 'recon', map = {}) => (state) => {
  atStation(station, map)(state);
  state.tabs.open = 'builder';
  Object.assign(state.builder, { pulse: null, ...builder });
};

// Разведчик открыт; misses — неверные порты, которые уже пробовали
const inScout = (misses) => inBuilder({
  section: 'scout',
  scout: 'ready',
  tried: misses,
  fields: misses.length ? { ...TARGET, port: misses.at(-1) } : {},
});

// Разведчик отработал
const SCOUT_DONE = { section: 'scout', scout: 'done', fields: TARGET };

// Конфиг станции раскрыт, карта открыта
const scouted = (builder) => (state) => {
  atStation('revealed')(state);
  Object.assign(state.builder, SCOUT_DONE, { pulse: null, ...builder });
};

// Сборка игрока { name, mask }: сохраняется, когда Химера собрана верно
const myBuild = () => loadState().chimera ?? CHIMERA_SAMPLE;

// Химера открыта; filled — форма целиком заполнена
const chimera = (status, filled) => ({
  ...SCOUT_DONE,
  section: 'chimera',
  chimera: status,
  build: filled ? { ...myBuild(), ...TARGET, parts: CHIMERA_PARTS.map(({ id }) => id) } : {},
});
const inChimera = (status, filled) => (state) => inBuilder(chimera(status, filled), 'revealed')(state);

// Химера собрана, карта открыта, сборка — в списке эксплойтов
const armed = (station, map) => (state) => {
  atStation(station, { build: myBuild(), ...map })(state);
  Object.assign(state.builder, chimera('done', true), { pulse: null });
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
]);

const BUILD_SCOUT = { emotion: 'normal', text: 'Собери разведчика в конструкторе.' };
const atExploit = (emotion, text) => ({
  text, emotion, spotlight: '#map-exploit', anchor: '#map-exploit', placement: 'bottom',
});

const chapter1B = chapter('Глава 1B · разведчик', [
  // 1. Доксер-станция: конфиг скрыт
  {
    id: 'map-station',
    mode: 'free',
    setup: atStation('blocked'),
    waitFor: 'map:hack:station',
  },
  // 2. Окно «Выбери эксплойт», список пуст
  {
    id: 'station-exploit',
    mode: 'script',
    setup: atStation('blocked', { exploit: true }),
    lines: [
      atExploit('sly', 'Готового нет. Дальше ты сама — будем писать свой.'),
      atExploit('normal', 'Но сначала надо понять, что у него там стоит.'),
    ],
  },
  // 3. В карточке появилась «Разведать»
  {
    id: 'station-recon',
    mode: 'free',
    setup: atStation('recon'),
    waitFor: 'map:recon:station',
  },
  // 4. Дорога в конструктор
  {
    id: 'builder-open',
    mode: 'free',
    setup: atStation('recon'),
    onEnter: ({ comment, pulseTab }) => {
      pulseTab('builder');
      comment(BUILD_SCOUT);
    },
    waitFor: 'tab:open:builder',
  },
  // 5. Конструктор открыт, раздел ещё не выбран
  {
    id: 'builder-scout',
    mode: 'free',
    setup: inBuilder({ section: null, scout: 'locked' }),
    waitFor: 'builder:open:scout',
  },
  // 6. Разведчик: подбор порта
  {
    id: 'scout-build',
    mode: 'free',
    setup: inScout([]),
    waitFor: 'builder:scout:hit',
  },
  {
    id: 'scout-4-misses',
    mode: 'free',
    jumpOnly: true,
    setup: inScout([22, 80, 443, 445]),
    waitFor: 'builder:scout:hit',
  },
  // 7. Отправка. tried не задаём: при обычном проходе ошибки остаются как были
  {
    id: 'scout-send',
    mode: 'free',
    setup: inBuilder({ section: 'scout', scout: 'sending', fields: TARGET }),
    onEnter: play('builder:play:scout'),
    waitFor: 'builder:scout:done',
  },
  // 8. Данные добыты, на карте раскрывается конфиг
  {
    id: 'station-look',
    mode: 'free',
    setup: inBuilder(SCOUT_DONE, 'scouted'),
    onEnter: ({ comment, pulseTab }) => {
      pulseTab('map');
      comment({ emotion: 'happy', text: 'Готово. Глянь конфиг на карте — и открепи, пригодится.' });
    },
    waitFor: 'map:reveal:station',
  },
  // 9. Конфиг раскрыт целиком
  {
    id: 'station-config',
    mode: 'script',
    setup: scouted(),
    lines: [
      { emotion: 'happy', spotlight: '[data-card="node:station"]', text: 'Вот теперь видно всё. Пора собирать что-то посерьёзнее. Открывай Химеру.' },
    ],
  },
  // 10. Химера — часть C
  {
    id: 'builder-chimera',
    mode: 'free',
    setup: scouted({ pulse: 'chimera', chimera: 'ready' }),
    onEnter: ({ pulseTab }) => pulseTab('builder'),
    waitFor: 'builder:open:chimera',
  },
]);

const chapter1C = chapter('Глава 1C · Химера', [
  // 1. Химера открыта: форма
  {
    id: 'chimera-build',
    mode: 'free',
    setup: inChimera('ready', false),
    waitFor: 'builder:chimera:hit',
  },
  {
    id: 'chimera-filled',
    mode: 'free',
    jumpOnly: true,
    setup: inChimera('ready', true),
    waitFor: 'builder:chimera:hit',
  },
  // 2. Сборка
  {
    id: 'chimera-assemble',
    mode: 'free',
    setup: inChimera('building', true),
    onEnter: play('builder:play:chimera'),
    waitFor: 'builder:chimera:done',
  },
  // 3. Химера собрана, дорога на карту
  {
    id: 'chimera-ready',
    mode: 'free',
    setup: (state) => inBuilder(chimera('done', true), 'revealed', { build: myBuild() })(state),
    onEnter: ({ comment, pulseTab }) => {
      pulseTab('map');
      comment({ emotion: 'sly', text: 'Теперь на карту — и жми „Взломать“.' });
    },
    waitFor: 'map:hack:station',
  },
  // 4. Окно «Выбери эксплойт»: в списке сборка игрока
  {
    id: 'exploit-open',
    mode: 'free',
    setup: armed('revealed', { exploit: true }),
    waitFor: 'map:exploit:pick',
  },
  // 5. Эксплойт выбран
  {
    id: 'exploit-picked',
    mode: 'free',
    setup: armed('revealed', { exploit: true, attack: 'picked' }),
    waitFor: 'map:exploit:send',
  },
  // 6. Взлом
  {
    id: 'exploit-send',
    mode: 'free',
    setup: armed('revealed', { exploit: true, attack: 'sending' }),
    onEnter: play('map:play:exploit'),
    waitFor: 'map:exploit:done',
  },
  // 7. Доступ разрешён
  {
    id: 'station-open',
    mode: 'script',
    setup: armed('open'),
    lines: [
      { emotion: 'happy', spotlight: '[data-card="node:station"]', text: 'Мы внутри. Заходи, посмотрим, что сесней прячет.' },
    ],
    waitFor: 'map:enter:station',
    onDone: play('chapter1:done'),
  },
]);

const chapter2 = chapter('Глава 2 · заглушка', [
  // TODO: глава 2 — удалённый рабочий стол
  {
    id: 'remote-connect',
    mode: 'free',
    setup(state) {
      armed('open')(state);
      state.screen = 'remote';
      state.sandy = false;
      state.tabs.open = null;
    },
  },
]);

export const story = [...intro, ...tour, ...chapter1A, ...chapter1B, ...chapter1C, ...chapter2];

// Шаги, на которых в конструкторе нужен только Разведчик / только Химера
const SCOUT_STEPS = ['builder-open', 'builder-scout', 'scout-build', 'scout-4-misses'];
const CHIMERA_STEPS = ['builder-chimera', 'chimera-build', 'chimera-filled'];

// Открыли не тот раздел конструктора
const NOT_NOW = {
  step: ['station-recon', ...SCOUT_STEPS], emotion: 'normal', text: 'Нам сейчас не это. Сначала разведка.',
};
const TOO_WEAK = {
  step: CHIMERA_STEPS, emotion: 'sly', text: 'Слабовато. Нужно что-то помощнее — глянь Химеру.',
};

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
  'map:hack:station': [],
  // Любое чужое устройство
  'map:hack:*': [
    { emotion: 'normal', text: 'Не трать время, пока сесней не заметил, что мы тут исполняем' },
    { emotion: 'normal', text: 'Это не он. Не светись, нам ещё сеснея ломать' },
    { emotion: 'normal', text: 'Нам чужие не нужны, у нас конкретная цель' },
    { emotion: 'angry', text: 'Бульбик, фокус. Чем дольше тут сидим, тем выше шанс, что сесней спалит' },
    { emotion: 'sly', text: 'Не, этот скучный. Ищи сеснея' },
    { emotion: 'sly', text: 'Мимо. У сеснея IP замазан, ищи решётки' },
  ],

  // «Разведать» ещё раз (в первый раз то же говорит шаг builder-open)
  'map:recon:station': { step: SCOUT_STEPS, ...BUILD_SCOUT },

  // Конструктор, этап разведки
  'builder:open:scout': [],
  'builder:open:rootkit': [NOT_NOW, TOO_WEAK],
  'builder:open:rat': [NOT_NOW, TOO_WEAK],
  'builder:open:trojan': [NOT_NOW, TOO_WEAK],
  'builder:open:*': NOT_NOW,

  // Разведчик: неверный порт, по числу ошибок
  'builder:scout:miss:1': { emotion: 'normal', text: 'Мимо. Разведчик не прижился, пробуй другой.' },
  'builder:scout:miss:2': { emotion: 'sly', text: 'Опять мимо. Сесней не так прост.' },
  'builder:scout:miss:3': { emotion: 'normal', text: 'Бульбик, мы так до утра будем...' },
  'builder:scout:miss:4': { emotion: 'angry', text: 'Ещё один промах — и я сама полезу.' },
  'builder:scout:miss:5': { emotion: 'sly', text: 'Всё, не мучайся: 2211. Нестандартный порт, хитрый жук.' },
  // …и верный: с первой попытки / не с первой
  'builder:scout:inside:first': { emotion: 'shock', text: 'С первого раза?! Сесней бы гордился.' },
  'builder:scout:inside:later': { emotion: 'happy', text: 'Есть! Разведчик внутри.' },

  // Химера. {name} — название, которое ввёл игрок
  'builder:chimera:name': { emotion: 'happy', text: '„{name}“? Сесней будет в ужасе. Мне нравится.' },
  'builder:chimera:uncheck': { emotion: 'angry', text: 'Ты что, апупела? Мы ему щас по полной покажем, выбирай всё.' },
  'builder:chimera:mask:miss': { emotion: 'normal', text: 'Этого у сеснея нет. Смотри в конфиг.' },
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
  recon: 'Разведать',
  masked: 'данные скрыты',
  exploitTitle: 'Выбери эксплойт',
  exploitEmpty: 'нет доступных эксплойтов',
  exploitMask: 'маскировка: {mask}',
  exploitSend: 'Отправить',
  // Взлом станции
  exploitIdle: 'отправка…',
  exploitStages: ['доставка', 'обход защиты', 'повышение прав', 'маскировка под {mask}', 'закрепление'],
  exploitDone: 'станция наша',
  exploitDenied: 'доступ запрещён',
  granted: 'доступ разрешён',
  go: 'Перейти',
  enter: 'Войти',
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
    user: 'пользователь',
    arch: 'архитектура',
    cpu: 'процессор',
    gpu: 'видеокарта',
    ram: 'память',
    disk: 'диск',
    antivirus: 'антивирус',
    firewall: 'файрвол',
    apps: 'установлено',
    vulns: 'уязвимости',
  },
};

// Подписи конструктора. Разделы, порты и строки лога — в data/builder.js
export const builderTexts = {
  empty: 'ВЫБЕРИ, ЧТО СОБИРАЕМ',
  stub: 'раздел ещё не подключён',
  soon: 'coming soon',
  // Поля цели, общие у Разведчика и Химеры, и подсказки под ними
  target: {
    os: 'Целевая ОС',
    osNone: 'не выбрана',
    ip: 'IP цели',
    tried: 'уже пробовали',
    osEmpty: 'выбери ОС',
    osWrong: 'не та ОС, попробуй другую',
    ipEmpty: 'впиши IP станции',
    ipWrong: 'это не IP станции — сверься с её карточкой на карте',
  },
  scout: {
    port: 'Порт доставки',
    send: 'Собрать и отправить',
    portEmpty: 'выбери порт',
    portTried: 'этот порт уже пробовали',
    // Ход отправки
    idle: 'ожидает отправки',
    sending: 'отправка…',
    miss: 'разведчик не прижился',
    done: 'Разведка завершена',
    stages: ['доставка', 'внедрение', 'сбор данных'],
  },
  chimera: {
    subtitle: 'гибрид: руткит + RAT + троян',
    name: 'Название',
    port: 'Порт',
    parts: 'Функции',
    partsAll: 'Полный фарш',
    mask: 'Маскировка',
    maskNote: 'Удалит оригинальное приложение и встанет на его место. Сесней запустит игру и ничего не заметит.',
    send: 'Собрать',
    // Подсказки под полями
    nameEmpty: 'дай имя своей зверушке',
    portEmpty: 'выбери порт',
    portWrong: 'не тот порт — вспомни, куда прошёл разведчик',
    partsWrong: 'нужны все функции',
    maskEmpty: 'выбери игру',
    maskWrong: 'этой игры у цели нет — сверься с конфигом',
    // Ход сборки
    idle: 'ожидает сборки',
    sending: 'сборка…',
    done: '{name} готов',
    stages: ['модули', 'маскировка', 'упаковка'],
  },
};
