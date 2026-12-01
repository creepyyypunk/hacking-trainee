// СЦЕНАРИЙ: шаги и комментарии. Контент отдельно от движка (engine.js).
// Автор в репликах — «сесней», это не опечатка. Как говорит Сэнди — «Характер Сэнди» в CLAUDE.md.
//
// Шаг: { id, mode: 'script'|'free', setup, objective, lines, anchor, placement, layer, spotlight, choice, waitFor,
//        onEnter, onDone, onAvatarClick }
//   setup(state) — ОБЯЗАТЕЛЬНО: каким всё должно быть к началу шага, «как будто всё до него пройдено»
//   (прыжок отладчика и ?step= опираются только на него, см. «Отладчик» в CLAUDE.md)
//   objective — ОБЯЗАТЕЛЬНО (кроме intro): что делать сейчас, клик по аватару Сэнди
//   mode: 'free' — реплики ничего не блокируют; 'script' — ТОЛЬКО экскурсия и вербовка этапа 2
//   anchor, placement — где Сэнди стоит на этом шаге; нет — «дома», куда её поставил игрок
//   layer — на каком слое карты идёт шаг: игрок ушёл на другой — клик по Сэнди зовёт обратно (map:astray:*)
//   onAvatarClick({ comment, compute, emit, isSaying }) — вместо objective
//   intro — шаг до появления Сэнди; aside — вне прохода по порядку («welcome back»)
//   jumpOnly — промежуточное состояние для отладчика: при обычном проходе пропускается
// Реплика: строка, массив вариантов или { text, emotion, anchor, placement, spotlight }, text — строка или массив.
//   Вариант — случайный, без повтора прошлого (pick в text.js)
//   emotion — normal, happy, shock, sly, angry
//   anchor  — 'center' или селектор элемента; без anchor Сэнди остаётся на месте

import { CHIMERA_PARTS, CHIMERA_SAMPLE, TARGET } from './data/builder.js';
import { loadState } from './store.js';

// Реплика экскурсии про вкладку: подсветить её и встать под ней
const atTab = (id, emotion, text) => ({
  text, emotion, spotlight: `#tab-${id}`, anchor: `#tab-${id}`, placement: 'bottom',
});

// ---------- Места, где стоит Сэнди ----------

const spot = (anchor, placement) => ({ anchor, placement });

const AT_MAP_TAB = spot('#tab-map', 'bottom');
const AT_BUILDER_TAB = spot('#tab-builder', 'bottom');
const AT_SCAN = spot('#map-scan', 'top');
const AT_EXPLOIT = spot('#map-exploit', 'bottom');
const atNode = (id, placement) => spot(`.map-node[data-id="${id}"]`, placement);
const atCard = (id, placement) => spot(`.card[data-card="node:${id}"]`, placement);
const atSection = (id) => spot(`.builder-item[data-section="${id}"]`, 'right');

// ---------- Состояния для setup ----------
// state: {
//   screen: 'login'|'desktop'|'remote',
//   sandy: true — Сэнди на экране,
//   tabs: { locked: 'all'|[id…], open: id|null },   нет поля — не трогать
//   map: { layer, open, scans, denied, cracked, select, station, exploit, build, attack },   смысл полей — modules/map.js
//   builder: { section, scout, fields, tried, chimera, build },                   смысл — modules/builder-core.js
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
// scans — просканированные слои; в своей сети кнопка доступна всегда, хоть искать там и нечего.
// select по умолчанию не задан: открытую игроком карточку при обычном проходе не трогаем
const onMap = ({ scans, ...map }) => (state) => {
  onDesktop(['geranka'])(state);
  state.tabs.open = 'map';
  Object.assign(state.map, {
    scans: { local: 'ready', ...scans },
    denied: false, cracked: false, station: 'blocked', exploit: false, build: null, attack: 'off', ...map,
  });
};

// Докуда дошли по слоям. scan — что со сканом самого дальнего
const inLocal = () => onMap({ layer: 'local', open: ['local', 'gme'] });
const inGme = (scan) => onMap({ layer: 'gme', open: ['local', 'gme'], scans: { gme: scan } });
const inNode = (scan, map) => onMap({
  layer: 'node', open: ['local', 'gme', 'node'], scans: { gme: 'done', node: scan }, ...map,
});
const inSensei = (map) => onMap({
  layer: 'sensei', open: ['local', 'gme', 'node', 'sensei'], scans: { gme: 'done', node: 'done' },
  denied: true, cracked: true, ...map,
});

// Сеть сеснея, карточка станции открыта
const atStation = (station, map) => inSensei({ select: 'station', station, ...map });

// Мультитул открыт; на карте позади — сеть сеснея
const inBuilder = (builder, station = 'recon', map = {}) => (state) => {
  atStation(station, map)(state);
  state.tabs.open = 'builder';
  Object.assign(state.builder, builder);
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
  Object.assign(state.builder, chimera('done', true));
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

// Единственная глава с режимом script
const tour = chapter('Этап 2 · экскурсия', [
  {
    id: 'hello',
    mode: 'script',
    objective: 'Слушай меня, малышка. Кликай — я продолжу.',
    setup: meetSandy(true),
    lines: [
      { emotion: 'normal', anchor: 'center', text: 'Йоу! Так вот ты какая, Бульбик. Я Сэнди — напарница, ассистент и, если запалят, адвокат.' },
      { emotion: 'sly', anchor: 'center', text: 'Сесней велел провести тебе экскурсию. Скукотища, но для тебя — так и быть. Погнали, быстро.' },
    ],
  },
  {
    id: 'tour',
    mode: 'script',
    objective: 'Экскурсия идёт. Кликай дальше, не зевай.',
    setup: onDesktop('all'),
    lines: [
      atTab('map', 'normal', 'Сетевая карта. Все железяки вокруг как на ладони: компы, телефоны, чужие чайники. Тут мы и нароем сеснея.'),
      atTab('builder', 'happy', 'Мультитул. Клепаем тут зверушек: разведчиков, трояны и кое-что пострашнее. Как лего, только незаконно. Шучу. Наверное.'),
      atTab('decrypt', 'normal', 'Дешифратор. Всякую зашифрованную муть превращаем обратно в человечье. Я при этом иногда потею — не смотри.'),
      atTab('telegram', 'sly', 'Телеграм. Сносы, доксы и прочая бытовая магия. Сюда мы ещё завалимся, обещаю.'),
      atTab('geranka', 'shock', 'А это... не трогай. Сесней запретил. Замок видишь? Вот и лапки убрала. Я серьёзно.'),
    ],
  },
  {
    id: 'pitch',
    mode: 'script',
    objective: 'Ну так что, ломаем сеснея? Жми, жми.',
    setup: onDesktop('all'),
    lines: [
      { emotion: 'normal', anchor: 'center', text: 'Ну вот и всё. Скукота, да?' },
      { emotion: 'sly', anchor: 'center', text: 'Слушай, малышка... мы же подруги? Как тебе идея взломать сеснея?' },
    ],
    // «Выбор без выбора»: «Нет» убегает от курсора; нажали с клавиатуры — реакция, и «Нет» → «Да!»
    choice: [
      { id: 'yes', text: 'Да!' },
      {
        id: 'yes',
        text: 'Нет',
        runaway: true,
        reaction: {
          emotion: 'angry',
          text: [
            'Неправильный ответ. Попробуй ещё раз.',
            'Чего-о? Не слышу. Давай-ка ещё разок.',
            'Ха. Нет такой кнопки, Бульбик. Показалось.',
          ],
        },
        becomes: 'Да!',
      },
    ],
  },
  {
    id: 'agree',
    mode: 'script',
    objective: 'Открывай сетевую карту, погнали.',
    setup: onDesktop('all'),
    lines: [
      { emotion: 'happy', anchor: 'center', text: 'Вот это я понимаю! Сразу поняла, что ты своя.' },
      { emotion: 'sly', text: 'Начнём с разведки. Открывай сетевую карту.' },
    ],
  },
  {
    id: 'recon',
    mode: 'free',
    objective: ['Сетевая карта. Вот эта вкладка, малышка.', 'Карту открывай, карту. Я прям под ней стою.'],
    setup: onDesktop(['geranka']),
    ...AT_MAP_TAB,
    waitFor: 'tab:open:map',
  },
]);

// Готова к пробросу? Пока этот текст на экране, клик по Сэнди запускает его
const READY = {
  emotion: 'sly',
  text: [
    'Тут его искать замучаешься, возьму на себя. Только нас может слегка тряхнуть — нажми на меня, если готова)',
    'Ну и муравейник. Тут до пенсии искать, давай я сама. Чуток потрясёт — тыкни в меня, как будешь готова)',
    'Не, руками мы тут состаримся. Пробьюсь сама, только держись крепче. Готова — жми на меня)',
  ],
};

const START_WITH_STATION = {
  layer: 'sensei',
  objective: ['Тыкай в доксер-станцию.', 'Станция, малышка. Телефон потом.'],
  ...atNode('station', 'bottom'),
  waitFor: 'map:open:station',
};

const chapter1A = chapter('Глава 1A · сетевая карта', [
  // 1. Сеть игрока
  {
    id: 'map-local',
    mode: 'free',
    layer: 'local',
    objective: ['Жми на интернет — нам наружу.', 'Вон тот глобус, малышка. Жми и переходи.'],
    setup: inLocal(),
    ...atNode('internet', 'bottom'),
    lines: [{
      emotion: 'normal',
      ...atNode('internet', 'bottom'),
      text: 'Это твоя сеть, малышка. Уютно, но тесно. Жми на интернет — нам наружу.',
    }],
    waitFor: 'map:layer:gme',
  },
  // 2. Её локальный узел: скан → большая чужая сеть → готова к пробросу?
  {
    id: 'map-gme',
    mode: 'free',
    layer: 'gme',
    objective: ['Жми „Просканировать“, поищем сеснея.', 'Кнопка справа снизу, малышка. Сканируй.'],
    setup: inGme('ready'),
    ...AT_SCAN,
    lines: [{
      emotion: 'normal',
      text: [
        'Давай искать сеснея — жми „Просканировать“.',
        'Ну-с, где этот жук? Жми „Просканировать“, глянем.',
        'Вышли в люди. Жми „Просканировать“, малышка, — поищем сеснея.',
      ],
    }],
    waitFor: 'map:scan:gme',
  },
  {
    id: 'map-gme-scan',
    mode: 'free',
    layer: 'gme',
    objective: 'Тихо, считаю железки.',
    setup: inGme('running'),
    onEnter: play('map:play:scan'),
    waitFor: 'map:scan:done',
  },
  {
    id: 'map-gme-ready',
    mode: 'free',
    layer: 'gme',
    objective: READY,
    setup: inGme('done'),
    lines: [READY],
    onAvatarClick({ comment, emit, isSaying }) {
      if (isSaying(READY)) emit('map:breach:go');
      else comment(READY);
    },
    waitFor: 'map:breach:go',
  },
  // 3. Мега-проброс
  {
    id: 'map-breach',
    mode: 'free',
    objective: 'Не дыши. Пробиваюсь.',
    setup: inGme('done'),
    onEnter: play('map:play:breach'),
    waitFor: 'map:breach:done',
  },
  // 4. Узел, за которым прячется сеть сеснея
  {
    id: 'map-node',
    mode: 'free',
    layer: 'node',
    objective: ['Сканируй сеть, он где-то тут.', 'Кнопка „Просканировать“, Бульбик. Вперёд.'],
    setup: inNode('ready'),
    lines: [
      { emotion: 'shock', text: 'Да ладно. Сесней спрятал весь местный узел? Ну ты и параноик.' },
      { emotion: 'sly', ...AT_SCAN, text: 'Ничего, от нас не спрячешься. Сканируй, малышка.' },
    ],
    waitFor: 'map:scan:node',
  },
  // 5. Скан
  {
    id: 'map-scan',
    mode: 'free',
    layer: 'node',
    objective: 'Тихо, ищу.',
    setup: inNode('running'),
    ...AT_SCAN,
    onEnter: play('map:play:scan'),
    waitFor: 'map:scan:done',
  },
  // 6. Скрытый узел: отказ → ещё клик → взлом → вход
  {
    id: 'map-hidden',
    mode: 'free',
    layer: 'node',
    objective: ['Жми на неизвестную сеть. Это он, зуб даю.', 'Красную видишь? Туда.'],
    setup: inNode('done'),
    ...atNode('hidden', 'top'),
    lines: [{
      emotion: 'sly',
      ...atNode('hidden', 'top'),
      text: [
        'О-о, замазался весь. Это точно он.',
        'Это точно он. Кто ж ещё так шифруется у всех на виду.',
        'Красный, мутный и бесит. Это точно он, малышка.',
      ],
    }],
    waitFor: 'map:denied:hidden',
  },
  {
    id: 'map-denied',
    mode: 'free',
    layer: 'node',
    objective: [
      'Ткни в него ещё разок — и я вскрываю.',
      'Ещё один клик по этой красной гадости, малышка. Дальше я сама.',
      'Жми на него снова. Я уже рукава закатала.',
    ],
    setup: inNode('done', { denied: true, select: 'hidden' }),
    ...atCard('hidden', 'top'),
    lines: [
      {
        emotion: 'angry',
        ...atCard('hidden', 'top'),
        text: [
          'Запрещён?! Да заколебал, подожди.',
          'Чего-о? Мне — запрещён? Да заколебал, подожди у меня.',
          'Опять твои замочки, сесней? Да заколебал, подожди, щас.',
        ],
      },
      { emotion: 'sly', text: 'Ткни в него ещё разок, малышка. Пусть только попробует.' },
    ],
    waitFor: 'map:insist:hidden',
  },
  {
    id: 'map-crack',
    mode: 'free',
    layer: 'node',
    objective: 'Ломаю. Не отвлекай, красотка.',
    setup: inNode('done', { denied: true, select: 'hidden' }),
    ...atCard('hidden', 'top'),
    onEnter: play('map:play:crack'),
    waitFor: 'map:crack:done',
  },
  {
    id: 'map-enter',
    mode: 'free',
    layer: 'node',
    objective: ['Жми „Перейти“. Дверь я вынесла.', 'Заходи давай, пока не очухался.'],
    setup: inNode('done', {
      open: ['local', 'gme', 'node', 'sensei'], denied: true, cracked: true, select: 'hidden',
    }),
    ...atCard('hidden', 'top'),
    lines: [{
      emotion: 'happy',
      text: [
        'Щит рассыпался, и поделом. Заходи, Бульбик.',
        'Щит в крошку, путь свободен. Заходи, малышка.',
        'Всё, рассыпался твой щит, сесней. Жми „Перейти“, Бульбик.',
      ],
    }],
    waitFor: 'map:layer:sensei',
  },
  // 7. Сеть сеснея
  {
    id: 'map-sensei',
    mode: 'free',
    ...START_WITH_STATION,
    setup: inSensei(),
    lines: [{ emotion: 'sly', text: 'Вот он, голубчик. Начнём со станции.' }],
  },
  // …и она же, когда игрок вернулся на прошлые слои
  { id: 'back-local', mode: 'free', jumpOnly: true, ...START_WITH_STATION, setup: inSensei({ layer: 'local' }) },
  { id: 'back-gme', mode: 'free', jumpOnly: true, ...START_WITH_STATION, setup: inSensei({ layer: 'gme' }) },
  { id: 'back-node', mode: 'free', jumpOnly: true, ...START_WITH_STATION, setup: inSensei({ layer: 'node' }) },
]);

const BUILD_SCOUT = {
  emotion: 'normal',
  text: [
    'Собери разведчика в мультитуле.',
    'Дуй в мультитул, малышка. Нам нужен разведчик.',
    'Мультитул, раздел „Разведчик“. Пошпионим чуток.',
  ],
};

const chapter1B = chapter('Глава 1B · разведчик', [
  // 1. Доксер-станция: конфиг скрыт
  {
    id: 'map-station',
    mode: 'free',
    layer: 'sensei',
    objective: ['Жми „Взломать“ на станции. Посмотрим, чё как.', 'Станция, кнопка „Взломать“. Не стесняйся.'],
    setup: atStation('blocked'),
    ...atCard('station', 'right'),
    waitFor: 'map:hack:station',
  },
  // 2. Окно «Выбери эксплойт», список пуст
  {
    id: 'station-exploit',
    mode: 'free',
    layer: 'sensei',
    objective: 'Пусто тут. Сначала разведка.',
    setup: atStation('blocked', { exploit: true }),
    ...AT_EXPLOIT,
    lines: [
      { emotion: 'sly', text: 'Пусто. Готовенького нет, малышка — дальше ты сама, будем клепать свой.' },
      { emotion: 'normal', text: 'Но сперва надо глянуть, что у этого параноика там стоит.' },
    ],
  },
  // 3. В карточке появилась «Разведать»
  {
    id: 'station-recon',
    mode: 'free',
    layer: 'sensei',
    objective: ['Жми „Разведать“ в карточке станции.', '„Разведать“, Бульбик. Новая кнопочка, видишь?'],
    setup: atStation('recon'),
    ...spot('.card[data-card="node:station"] .node-action.is-go', 'right'),
    waitFor: 'map:recon:station',
  },
  // 4. Дорога в мультитул
  {
    id: 'builder-open',
    mode: 'free',
    objective: ['Открывай мультитул, соберём разведчика.', 'Мультитул, малышка. Я прям под ним.'],
    setup: atStation('recon'),
    ...AT_BUILDER_TAB,
    lines: [BUILD_SCOUT],
    waitFor: 'tab:open:builder',
  },
  // 5. Мультитул открыт, раздел ещё не выбран
  {
    id: 'builder-scout',
    mode: 'free',
    objective: ['Раздел „Разведчик“. Вот этот.', 'Жми „Разведчик“, я на него и показываю.'],
    setup: inBuilder({ section: null, scout: 'locked' }),
    ...atSection('scout'),
    waitFor: 'builder:open:scout',
  },
  // 6. Разведчик: подбор порта
  {
    id: 'scout-build',
    mode: 'free',
    objective: [
      'ОС и айпи — из карточки станции. Порт — наугад, какой-то да сработает.',
      'Заполняй и отправляй. С портом тыкай подряд, он один живой.',
    ],
    setup: inScout([]),
    waitFor: 'builder:scout:hit',
  },
  {
    id: 'scout-4-misses',
    mode: 'free',
    jumpOnly: true,
    objective: ['Добивай порты, малышка. Немного осталось.', 'Ещё порт, ещё попытка. Мы его дожмём.'],
    setup: inScout([22, 80, 443, 445]),
    waitFor: 'builder:scout:hit',
  },
  // 7. Отправка. tried не задаём: при обычном проходе ошибки остаются как были
  {
    id: 'scout-send',
    mode: 'free',
    objective: 'Ждём. Малой работает.',
    setup: inBuilder({ section: 'scout', scout: 'sending', fields: TARGET }),
    onEnter: play('builder:play:scout'),
    waitFor: 'builder:scout:done',
  },
  // 8. Данные добыты, на карте раскрывается конфиг
  {
    id: 'station-look',
    mode: 'free',
    layer: 'sensei',
    objective: ['Глянь конфиг станции на карте. И открепи — пригодится.', 'На карту, малышка. Там всё его грязное бельё.'],
    setup: inBuilder(SCOUT_DONE, 'scouted'),
    ...AT_MAP_TAB,
    lines: [{ emotion: 'happy', text: 'Умничка! Глянь конфиг на карте — и открепи, пригодится.' }],
    waitFor: 'map:reveal:station',
  },
  // 9. Конфиг раскрыт целиком
  {
    id: 'station-config',
    mode: 'free',
    layer: 'sensei',
    objective: ['Дуй в мультитул за Химерой.', 'Мультитул, раздел „Химера“. Время большой игрушки.'],
    setup(state) {
      atStation('revealed')(state);
      Object.assign(state.builder, { ...SCOUT_DONE, chimera: 'ready' });
    },
    ...atCard('station', 'right'),
    lines: [
      { emotion: 'happy', text: 'Вот теперь видно всё. Пароль от вайфая в блокноте, я не могу...' },
      { emotion: 'sly', ...AT_BUILDER_TAB, text: 'Пора собирать что-то посерьёзнее. Открывай Химеру.' },
    ],
    waitFor: 'tab:open:builder',
  },
  // 10. Химера — часть C
  {
    id: 'builder-chimera',
    mode: 'free',
    objective: ['Химера, малышка. Раздел слева.', 'Жми „Химера“. Она заждалась.'],
    setup: inBuilder({ ...SCOUT_DONE, chimera: 'ready' }, 'revealed'),
    ...atSection('chimera'),
    waitFor: 'builder:open:chimera',
  },
]);

const FILL_CHIMERA = [
  'Имя, цель, весь фарш и маскировка. Игру бери ту, что у него стоит.',
  'Заполняй всё, малышка. Подсказки — в конфиге станции.',
  'Порт тот же, что у разведчика. Функции — все. Игру — из его списка.',
];

const chapter1C = chapter('Глава 1C · Химера', [
  // 1. Химера открыта: форма
  {
    id: 'chimera-build',
    mode: 'free',
    objective: FILL_CHIMERA,
    setup: inChimera('ready', false),
    waitFor: 'builder:chimera:hit',
  },
  {
    id: 'chimera-filled',
    mode: 'free',
    jumpOnly: true,
    objective: 'Красота. Жми „Собрать“.',
    setup: inChimera('ready', true),
    waitFor: 'builder:chimera:hit',
  },
  // 2. Сборка
  {
    id: 'chimera-assemble',
    mode: 'free',
    objective: 'Собирается наша прелесть. Не дыши на неё.',
    setup: inChimera('building', true),
    onEnter: play('builder:play:chimera'),
    waitFor: 'builder:chimera:done',
  },
  // 3. Химера собрана, дорога на карту
  {
    id: 'chimera-ready',
    mode: 'free',
    layer: 'sensei',
    objective: ['На карту — и жми „Взломать“.', 'Карта, станция, „Взломать“. Три клика до счастья.'],
    setup: (state) => inBuilder(chimera('done', true), 'revealed', { build: myBuild() })(state),
    ...AT_MAP_TAB,
    lines: [{ emotion: 'sly', text: 'Ух, какая злюка вышла. Теперь на карту — и жми „Взломать“.' }],
    waitFor: 'map:hack:station',
  },
  // 4. Окно «Выбери эксплойт»: в списке сборка игрока
  {
    id: 'exploit-open',
    mode: 'free',
    objective: ['Выбирай свою зверушку.', 'Вот она, твоя. Жми на неё.'],
    setup: armed('revealed', { exploit: true }),
    ...AT_EXPLOIT,
    waitFor: 'map:exploit:pick',
  },
  // 5. Эксплойт выбран
  {
    id: 'exploit-picked',
    mode: 'free',
    objective: ['Жми „Отправить“. С любовью, от нас.', '„Отправить“, малышка. Ну же!'],
    setup: armed('revealed', { exploit: true, attack: 'picked' }),
    ...AT_EXPLOIT,
    waitFor: 'map:exploit:send',
  },
  // 6. Взлом
  {
    id: 'exploit-send',
    mode: 'free',
    objective: 'Ломаем, ломаем. Держи кулачки.',
    setup: armed('revealed', { exploit: true, attack: 'sending' }),
    ...AT_EXPLOIT,
    onEnter: play('map:play:exploit'),
    waitFor: 'map:exploit:done',
  },
  // 7. Доступ разрешён
  {
    id: 'station-open',
    mode: 'free',
    layer: 'sensei',
    objective: ['Жми „Войти“. Мы внутри!', '„Войти“, малышка. Чего ждём?'],
    setup: armed('open'),
    ...atCard('station', 'right'),
    lines: [{ emotion: 'happy', text: 'Мы внутри! Бульбик, ты монстр. Заходи, глянем, что сесней прячет.' }],
    waitFor: 'map:enter:station',
    onDone: play('chapter1:done'),
  },
]);

const chapter2 = chapter('Глава 2 · заглушка', [
  // TODO: глава 2 — удалённый рабочий стол
  {
    id: 'remote-connect',
    mode: 'free',
    objective: 'Подключаемся, секунду.',
    setup(state) {
      armed('open')(state);
      state.screen = 'remote';
      state.sandy = false;
      state.tabs.open = null;
    },
  },
]);

export const story = [...intro, ...tour, ...chapter1A, ...chapter1B, ...chapter1C, ...chapter2];

// Шаги, на которых в мультитуле нужен только Разведчик / только Химера
const SCOUT_STEPS = ['builder-open', 'builder-scout', 'scout-build', 'scout-4-misses'];
const CHIMERA_STEPS = ['station-config', 'builder-chimera', 'chimera-build', 'chimera-filled'];

// Открыли не тот раздел мультитула
const NOT_NOW = {
  step: ['station-recon', ...SCOUT_STEPS],
  emotion: 'normal',
  text: [
    'Нам сейчас не это. Сначала разведка.',
    'Куда полезла? Разведчик, малышка, разведчик.',
    'Красивое, да. Но потом. Сперва разведка.',
    'Рано для тяжёлой артиллерии. Глянь Разведчика.',
  ],
};
const TOO_WEAK = {
  step: CHIMERA_STEPS,
  emotion: 'sly',
  text: [
    'Слабовато. Нужно что-то помощнее — глянь Химеру.',
    'Этим только бабушкин тостер ломать. Химеру бери.',
    'Мелко плаваешь, малышка. Нам нужна Химера.',
    'Сесней от такого даже не чихнёт. Химера — вот это да.',
  ],
};

// Реакции на события в режиме comment. Значение — реплика или массив (берётся случайная).
// step — реакция только на этом шаге; без step — всегда.
export const comments = {
  'tab:blocked:geranka': {
    emotion: 'angry',
    text: [
      'Я же сказала — не трогай.',
      'Руки! Прочь! От гераньки!',
      'Бульбик, замок видишь? Он не для красоты.',
      'Ещё раз тыкнешь — обижусь. Минут на пять.',
      'Не-а. Сесней мне голову открутит, и тебе заодно.',
    ],
  },
  'tab:early:*': {
    step: 'recon',
    emotion: 'normal',
    text: [
      'Рано. Сначала разведка.',
      'Не туда, малышка. Карта, нам нужна карта.',
      'Любопытная какая. Потом наиграешься, давай на карту.',
      'Стоп-стоп. Сперва карта, всё остальное — десерт.',
    ],
  },

  // Клик по Сэнди не на том слое карты. {layer} — где идёт шаг
  'map:astray:*': {
    emotion: 'normal',
    text: [
      'Куда это ты утопала? Нам в „{layer}“.',
      'Погуляла — и хватит. Возвращайся в „{layer}“, малышка.',
      'Не тот слой. Жми по переходам, нам в „{layer}“.',
      'Заблудилась, Бульбик? „{layer}“, вот куда нам.',
    ],
  },

  // Скан в своей сети
  'map:scan:local': {
    emotion: 'normal',
    text: [
      'Тут сканировать нечего, это ж твоя сеть.',
      'Себя решила отсканировать? Твоя сеть, малышка, я тут всех знаю.',
      'Нечего тут искать. Мама, яблоко да покалека — все свои.',
      'Сеснея в твоём роутере нет, я проверяла. Нам наружу.',
    ],
  },

  // «Взломать» не ту цель
  'map:hack:laptop': {
    emotion: 'normal',
    text: [
      'Это твой ноут, Бульбик. Он и так твой.',
      'Поздравляю, ты взломала сама себя. Гений.',
      'Свой-то зачем? Я в нём, между прочим, живу.',
    ],
  },
  'map:hack:apple': {
    emotion: 'sly',
    text: [
      'Зачем тебе взламывать свой телефон?',
      'Это твоё яблочко, малышка. Пароль ты вроде помнишь.',
      'Свой телефон? Лучше на зарядку его поставь, 11 процентов.',
    ],
  },
  'map:hack:mom-phone': {
    emotion: 'shock',
    text: [
      'Ты что, на маму руку поднимаешь? Не отвлекайся, сесней ждёт.',
      'Маму?! Бульбик, мы панки, но не настолько.',
      'Не-не-не. Мама святое. Ломаем сеснея.',
      'Мама потом сама тебя взломает. Тапком. Пошли отсюда.',
    ],
  },
  'map:hack:pokaleka': {
    emotion: 'normal',
    text: [
      'Его и так жизнь потрепала, оставь.',
      'Не добивай, он на честном слове держится.',
      'Бедолагу-то за что? Ломаем сеснея, а не калек.',
    ],
  },
  'map:hack:doxphone': {
    emotion: 'sly',
    text: [
      'Малышка, давай сначала разберёмся со станцией)',
      'Телефончик на сладкое. Сперва станция.',
      'Аппетит у тебя, уважаю. Но сначала станция.',
    ],
  },
  'map:hack:station': [],
  // Любое чужое устройство
  'map:hack:*': [
    { emotion: 'normal', text: 'Не трать время, пока сесней не заметил, что мы тут исполняем.' },
    { emotion: 'normal', text: 'Это не он. Не светись, нам ещё сеснея ломать.' },
    { emotion: 'normal', text: 'Чужие нам не нужны, у нас конкретная жертва.' },
    { emotion: 'angry', text: 'Бульбик, фокус! Чем дольше тут торчим, тем быстрее сесней спалит.' },
    { emotion: 'sly', text: 'Не, этот скучный. Ищи сеснея.' },
    { emotion: 'sly', text: 'Мимо, малышка. Сесней себя замазал, ищи красную кашу.' },
  ],

  // «Разведать» ещё раз (в первый раз то же говорит шаг builder-open)
  'map:recon:station': { step: SCOUT_STEPS, ...BUILD_SCOUT },

  // Мультитул, этап разведки
  'builder:open:scout': [],
  'builder:open:rootkit': [NOT_NOW, TOO_WEAK],
  'builder:open:rat': [NOT_NOW, TOO_WEAK],
  'builder:open:trojan': [NOT_NOW, TOO_WEAK],
  'builder:open:*': NOT_NOW,

  // Разведчик: неверный порт, по числу ошибок
  'builder:scout:miss:1': {
    emotion: 'normal',
    text: [
      'Мимо. Разведчик не прижился, пробуй другой.',
      'Не-а, дверь закрыта. Ничего, малышка, давай следующий.',
      'Отшили малого. Бывает, тыкай дальше.',
    ],
  },
  'builder:scout:miss:2': {
    emotion: 'sly',
    text: [
      'Опять мимо. Сесней не так прост.',
      'И тут облом. Ну и кто так порты прячет, а?',
      'Снова нет. Хитрит, зараза.',
    ],
  },
  'builder:scout:miss:3': {
    emotion: 'normal',
    text: [
      'Бульбик, мы так до утра будем...',
      'Третий мимо. Ставлю чайник, это надолго.',
      'Да сколько ж их у него... Не сдавайся, малышка.',
    ],
  },
  'builder:scout:miss:4': {
    emotion: 'angry',
    text: [
      'Ещё один промах — и я сама полезу.',
      'Всё, сесней, ты меня разозлил. Держите меня четверо.',
      'Так. Ещё мимо — и я вырву ему роутер с корнем.',
    ],
  },
  'builder:scout:miss:5': {
    emotion: 'sly',
    text: [
      'Всё, не мучайся: 2211. Нестандартный порт, хитрый жук.',
      'Ладно, подсмотрела: 2211. Ну ты и жук, сесней.',
      'Жми 2211, малышка. Других-то и не осталось, хи.',
    ],
  },
  // …и верный: с первой попытки / не с первой
  'builder:scout:inside:first': {
    emotion: 'shock',
    text: [
      'С первого раза?! Сесней бы гордился.',
      'Чего-о? С первой попытки? Ты точно человек?',
      'Вот так сразу?! Малышка, ты ведьма.',
    ],
  },
  'builder:scout:inside:later': {
    emotion: 'happy',
    text: [
      'Есть! Разведчик внутри.',
      'Пролез! Умничка, малышка, так держать.',
      'Во-от, дожали! Малой внутри.',
    ],
  },

  // Химера. {name} — название, которое ввёл игрок
  'builder:chimera:name': {
    emotion: 'happy',
    text: [
      '„{name}“? Сесней будет в ужасе. Мне нравится.',
      '„{name}“... Ха! Я бы такое на майку набила.',
      '„{name}“. Звучит как проблема для сеснея. Беру.',
      'Ну привет, „{name}“. Кусь его за меня.',
    ],
  },
  'builder:chimera:uncheck': {
    emotion: 'angry',
    text: [
      'Ты что, апупела? Мы ему щас по полной покажем, выбирай всё.',
      'А ну верни! Экономить на сеснее? Никогда.',
      'Не-не-не, галочку на место. Берём всё, малышка.',
      'Жалеешь его? Он бы нас не пожалел. Всё включаем.',
    ],
  },
  'builder:chimera:mask:miss': {
    emotion: 'normal',
    text: [
      'Этого у сеснея нет. Смотри в конфиг.',
      'Не играет он в такое. Глянь, что у него установлено.',
      'Мимо, малышка. В конфиге есть список — там его любимки.',
      'Спалимся на раз. Бери то, что у него стоит.',
    ],
  },
};

// Ошибки входа. Ступени по номеру неудачной попытки: 1–2, 3–4, 5 и дальше. {value} — что ввели
export const loginTexts = {
  name: [
    [
      'Какая ещё {value}, меняй',
      '{value}? Не знаю таких, меняй',
      '{value}... Не, не похожа. Меняй',
    ],
    [
      'Бульбик, это уже не смешно',
      'Бульбик, ну хорош, я же вижу, что это ты',
      'Бульбик, кончай придуриваться',
    ],
    [
      'Подсказка: так тебя называет только один человек',
      'Вспомни, как тебя зовёт один очень вредный человек',
      'Ну же: то самое имя. Его знает только один человек',
    ],
  ],
  pass: [
    [
      'Так... Не дури)',
      'Не-а. Не верю)',
      'Мимо. Соберись, малышка)',
    ],
    [
      'Ты что, забыла свой день рождения?',
      'Эй, тортик, свечки... ну? Когда?',
      'Серьёзно? Свой собственный день рождения?',
    ],
    [
      'Формат: дд.мм.гггг. Ну же, ты знаешь эту дату',
      'День, месяц, год — дд.мм.гггг. Ты справишься',
      'дд.мм.гггг, малышка. Просто твоя дата',
    ],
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
  uplink: 'uplink',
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
  hiddenName: 'неизвестная сеть',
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

// Подписи мультитула. Разделы, порты и строки лога — в data/builder.js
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
