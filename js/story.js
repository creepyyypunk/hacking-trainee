// СЦЕНАРИЙ: шаги и комментарии. Контент отдельно от движка (engine.js).
// Автор в репликах — «сесней», это не опечатка. Как говорит Сэнди — «Характер Сэнди» в CLAUDE.md.
//
// Шаг: { id, mode: 'script'|'free', setup, objective, lines, anchor, placement, layer, spotlight, choice, waitFor,
//        shortcuts, branch, next, onEnter, onDone, onAvatarClick }
//   setup(state) — ОБЯЗАТЕЛЬНО: каким всё должно быть к началу шага, «как будто всё до него пройдено»
//   (прыжок отладчика и ?step= опираются только на него, см. «Отладчик» в CLAUDE.md)
//   objective — ОБЯЗАТЕЛЬНО (кроме intro): что делать сейчас, клик по аватару Сэнди
//   mode: 'free' — реплики ничего не блокируют; 'script' — ТОЛЬКО экскурсия и вербовка этапа 2
//   anchor, placement — где Сэнди стоит на этом шаге; нет — «дома», куда её поставил игрок
//   layer — на каком слое карты идёт шаг: игрок ушёл на другой — клик по Сэнди зовёт обратно (map:astray:*)
//   remote — шаг идёт на столе сеснея: стол свёрнут или отключён — клик по Сэнди зовёт назад (remote:astray:*)
//   shortcuts — { событие: id шага }: обрывает шаг и ведёт сразу на указанный, мимо промежуточных
//   onAvatarClick({ comment, compute, emit, isSaying }) — вместо objective
//   intro — шаг до появления Сэнди; aside — вне прохода по порядку («welcome back»)
//   jumpOnly — промежуточное состояние для отладчика: при обычном проходе пропускается
//   (у реплики) onStart(api) — разблокировка, о которой она говорит: в момент начала печати (см. unlock);
//   hush — реакции, которые молчат, пока эта реплика на экране («рано», «не трогай» про то, что она открывает)
//   branch — ветка: в обычном порядке шагов её нет, попадают через shortcuts; next — id шага после неё
//   calm — очередь шага ждёт, пока Сэнди договорит все реакции (и те, что ждут очереди queue): зов на снос
//   main — шаг идёт на главном экране (глава 4): его закрывает стол или вкладка — клик по Сэнди зовёт туда
//   (main:astray:desk|tab); ending — игра пройдена: повторное открытие (после «welcome back») начинается с него;
//   endgame — эндгейм: реакции Сэнди берутся только из data/endgame.js (сюжетные молчат), см. engine.js
// Реплика: строка, массив вариантов или { text, emotion, anchor, placement, spotlight }, text — строка или массив.
//   Вариант — случайный, без повтора прошлого (pick в text.js)
//   emotion — normal, happy, shock, sly, angry, panic (мини-игра ключа: капля пота, глаза дёргаются)
//   anchor  — 'center' или селектор элемента; без anchor Сэнди остаётся на месте
//   teleport — к anchor только телепортом, даже если он рядом

import {
  BRUTE_SAMPLE, CHIMERA_PARTS, CHIMERA_SAMPLE, TARGET,
} from './data/builder.js';
import { CHATS, KEY_CHAT } from './data/chats.js';
import { CHATTER, FREE, GREETING } from './data/endgame.js';
import { FINAL_KEY } from './data/secrets.js';
import { SPECIAL } from './data/geranka.js';
import { BOT_NAME, GIRLS } from './data/girls.js';
import { KEYGAME, KEYGAME_TIMING } from './remote-config.js';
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
const AT_SCOUT = spot('#scout-window', 'bottom');
const AT_FULL = spot('.parts-all', 'top');
const AT_PINNED = spot('.card.is-floating[data-card="node:station"]', 'top'); // сам конфиг не закрывает
const AT_RUN = spot('.chimera-side', 'bottom'); // под ходом сборки: форму не закрывает
const atAction = (action, placement) => spot(`.card[data-card="node:station"] [data-action="${action}"]`, placement);
const atSection = (id) => spot(`.builder-item[data-section="${id}"]`, 'right');
const AT_VULN = spot('.field[data-field="vuln"]', 'right');
const AT_TRAP = spot('#map-trap', 'right'); // уведомление от сеснея: ханипот

// Глава 2. Стол свёрнут — Сэнди у плашки в шапке, развёрнут — у цели на столе (видна только одна из них)
const AT_PILL = spot('#remote-pill', 'bottom');
const viaPill = (selector, placement = 'bottom') => spot(`#remote-pill, ${selector}`, placement);
const atApp = (id) => viaPill(`#rd-app-${id}`);
const atWin = (id, placement) => spot(`.rw[data-app="${id}"]`, placement);
const AT_LOCKED_ROW = spot('.fx-item[data-kind="locked"]', 'bottom');
// «Сканировать» у папки или в её окне; не видно ни того, ни другого — сама красная папка в боковой панели
const AT_REMOTE_SCAN = viaPill('.fx-item [data-action="scan"], .rw[data-app="locked"] [data-action="scan"], .fx-side-item.is-locked');
// Файлы в проводнике: под последним видимым файлом списка, по его левому краю — ни файлы, ни плашку «Отправить…»
// не закрывает (placement 'content' — под содержимым, sandy.js). Стол свёрнут — под плашкой в шапке
const AT_FILES = { anchor: ['#remote-pill', '.fx-list'], placement: 'content', avoid: '.fx-banner' };
const AT_BRUTE_RUN = spot('.brute-side', 'bottom');
const AT_THREADS = spot('.brute-threads', 'bottom');
const AT_DICTS = spot('.brute-dicts', 'top');
const AT_STOP = spot('.brute-stop:not([hidden]), .brute-live', 'bottom');
const AT_ANALYZE = spot('#decrypt-analyze', 'right');
const AT_KEY = spot('.dc-key', 'bottom');
// Блокнот: под последней строкой текста открытой заметки (заметки нет — под списком заметок)
const AT_NOTE_TEXT = {
  anchor: ['#remote-pill', '.rw[data-app="notepad"] .np-text', '.rw[data-app="notepad"] .np-list'], placement: 'content',
};
// Документ из проводника (Блокнот в режиме одного файла) — под его текстом
const atDocText = (selector = '.rw.is-focused[data-app^="doc:"]') => ({
  anchor: ['#remote-pill', `${selector} .np-text`], placement: 'content',
});
const AT_DOC_TEXT = atDocText();

// Глава 3: доксер-телефон на карте и Телеграм на столе
const PHONE_CARD = '.card[data-card="node:doxphone"]';
const AT_PHONE_HACK = spot(`${PHONE_CARD} [data-action="hack"]`, 'bottom');
const AT_PHONE_CARD = spot(PHONE_CARD, 'bottom');
const AT_FORWARD = spot(`${PHONE_CARD} .ph-switch`, 'bottom');
const AT_TG_LOGIN = viaPill('.tg [data-action="login"]', 'right');
const AT_TG_SEND = viaPill('.tg-form .tg-main', 'right');
const AT_TG_CODE = viaPill('#tg-code', 'right');
const AT_TG_ME = viaPill('.tgm-me', 'left');
const AT_TG_CHATS = viaPill('.tgm-list', 'left');
const AT_TG_CLEARED = viaPill('.tgm-cleared, .tgm-pick');
const AT_KEY_MSG = viaPill('.tgm-msg.is-key', 'left');
const AT_KEY_SEND = viaPill('.tgm-msg.is-key [data-action="send-key"]', 'left');
const AT_RESTORE = spot('#decrypt-restore', 'right');
const AT_DECODE = spot('#decrypt-decode', 'right');

// Глава 3, часть 2: девочки, снос, экспорт, докс
const AT_TG_TAB = spot('#tab-telegram', 'bottom');
const AT_BOT_BTN = spot('#snos-bot-btn', 'right');
const AT_SNOS_ACTIONS = spot('.sn-actions', 'bottom');
const AT_SNOS_DELETE = spot('#snos-delete', 'bottom');
const AT_TG_PICK = viaPill('#tg-export, .tgm-side [data-action="pick"]', 'right');
const AT_DOX_RUN = spot('#dox-run', 'right');
const AT_DOX_RESULTS = spot('.dx-results', 'top');
const AT_GERANKA = spot('#tab-geranka', 'bottom');
// Глава 3, часть 3: Геранька
const AT_GK_GATE = spot('.gk-gate-box', 'right');
const AT_GK_IMPORT = spot('#gk-import', 'right');
const AT_GK_LAUNCH = spot('.gk-fire', 'left');
// Дешифратор открыт — у «Расшифровать», нет — под его вкладкой
const AT_DECRYPT = spot('#tab-decrypt:not(.is-active), #decrypt-decode', 'bottom');
// Телеграм сеснея: открыт — у списка чатов, нет — у значка на панели задач, стол свёрнут — у плашки
const AT_TG_APP = viaPill('.tgm-list, #rd-app-telegram', 'left');
// Глава 3, часть 4: мини-игра ключа. Пока игра на экране, Сэнди говорит из зоны — под строкой правил, по центру
// (keygame.js); «Сэнди, помоги» при этом только пульсирует. Не видно игры — у вкладки
const AT_KG = spot('#tab-decrypt:not(.is-active), .kg-rule', 'bottom');
const AT_KG_HELP = spot('#tab-decrypt:not(.is-active), #keygame-help', 'right');
const AT_KG_APPLY = spot('#tab-decrypt:not(.is-active), #keygame-apply', 'bottom');
// Глава 4: папка на столе (свёрнут — плашка), записка, плашка «СИСТЕМНЫЙ ДОСТУП»
const AT_VAULT = viaPill([
  '.fx-side-item[data-id="locked"]', '.fx-side-item[data-id="vault"]', '.fx-item[data-id="locked"]',
  '.fx-item[data-id="vault"]', '#rd-app-explorer',
].join(', '));
const AT_README = viaPill('.fx-item[data-id="readme"]');
const AT_README_DOC = atDocText('.rw[data-app="doc:readme"]');
const AT_FINAL = spot('#final-panel .final-box', 'right');
const AT_OFF = viaPill('#remote .rd-off'); // «Отключиться» в шапке стола (свёрнут — плашка)

// ---------- Состояния для setup ----------
// state: {
//   screen: 'login'|'desktop',
//   sandy: true — Сэнди на экране,
//   tabs: { locked: 'all'|[id…], open: id|null },   нет поля — не трогать
//   map: { layer, open, scans, denied, cracked, select, station, exploit, build, attack, trap },  смысл — modules/map.js
//   scout: { status, open, fields, tried },         окно «Разведчик»; смысл — modules/scout.js
//   builder: { section, chimera, build, honeypot, brute, bruteForm, bruteTried, bruteHint },  смысл — builder-core.js
//   phone: { status, forward, sms, toast },         доксер-телефон (глава 3); смысл — modules/phone.js
//   remote: { open, view, windows, folder, note, photo, scan, telegram, tg, history, chat, at, vault },
//                                                   стол сеснея и Телеграм на нём; смысл — modules/remote/core.js
//   decrypt: { files, selected, analyzed, running, restoring, restored, decode, accepted, key },
//                                                   дешифратор; смысл — modules/decrypt.js
//   keygame: { fails },                             мини-игра ключа (глава 3, часть 4); смысл — modules/keygame.js
//   girls: { status, bot, alts, exported, dox, section, struck },  атака девочек и вкладка «Телеграм» (глава 3,
//                                                   часть 2; struck — по кому прилетела геранька); смысл — modules/girls.js
//   geranka: { unlocked, targets, cover, launch, hit },  вкладка «Геранька» (глава 3, часть 3); смысл — modules/geranka.js
//   final: { panel, hints, hack, beyond },          плашка «СИСТЕМНЫЙ ДОСТУП» / «ЗА ЗАСЛОН» (глава 4); смысл — modules/final.js
//   blackwall: { phase },                           «за заслоном» (глава 4); смысл — modules/blackwall.js
//   endgame: { on },                                эндгейм: игра пройдена, простой без действий; смысл — modules/endgame.js
//   (глава 4 ещё: remote.vault — зашифрованная папка; decrypt.accepted — ключ принят, decrypt.key — что в поле ключа)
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
    denied: false, cracked: false, station: 'blocked', exploit: false, build: null, attack: 'off', trap: false, ...map,
  });
};

// Докуда дошли по слоям. scan — что со сканом самого дальнего
const inLocal = () => onMap({ layer: 'local', open: ['local', 'gme'] });
const inGme = (scan) => onMap({ layer: 'gme', open: ['local', 'gme'], scans: { gme: scan } });
const inNode = (scan, map) => onMap({
  layer: 'node', open: ['local', 'gme', 'node'], scans: { gme: 'done', node: scan }, ...map,
});
const inSesnei = (map) => onMap({
  layer: 'sesnei', open: ['local', 'gme', 'node', 'sesnei'], scans: { gme: 'done', node: 'done' },
  denied: true, cracked: true, ...map,
});

// Сеть сеснея, карточка станции открыта
const atStation = (station, map) => inSesnei({ select: 'station', station, ...map });

// Верно заполненный Разведчик
const SCOUT_FIELDS = { ip: TARGET.ip, port: TARGET.port };

// Окно «Разведчик» открыто рядом с карточкой станции; misses — неверные порты, которые уже пробовали
const inScout = (misses) => (state) => {
  atStation('blocked')(state);
  state.scout = {
    status: 'ready',
    open: true,
    tried: misses,
    fields: misses.length ? { ...SCOUT_FIELDS, port: misses.at(-1) } : {},
  };
};

// Разведчик отработал
const scouted = (station, map) => (state) => {
  atStation(station, map)(state);
  state.scout = { status: 'done', open: false, fields: SCOUT_FIELDS };
};

// Конструктор открыт; на карте позади — сеть сеснея, конфиг станции раскрыт
const inBuilder = (builder, map) => (state) => {
  scouted('revealed', map)(state);
  state.tabs.open = 'builder';
  Object.assign(state.builder, builder);
};

// Сборка игрока { name, mask, vuln }: сохраняется, когда Химера собрана верно.
// Нет уязвимости (старое сохранение, образец) — берётся TARGET.vuln
const myBuild = () => ({ vuln: TARGET.vuln, ...(loadState().chimera ?? CHIMERA_SAMPLE) });

// Химера открыта; filled — форма целиком заполнена (цель — из конфига, имя, маскировка, уязвимость — игрока)
const chimera = (status, filled) => ({
  section: 'chimera',
  chimera: status,
  build: filled ? { ...TARGET, ...myBuild(), parts: CHIMERA_PARTS.map(({ id }) => id) } : {},
});

// Ханипот сработал: Химера снова открыта для сборки, всё введённое на месте, кроме уязвимости;
// приманка в списке — «✗ ханипот»
const burned = () => {
  const builder = chimera('ready', true);
  builder.build.vuln = '';
  builder.honeypot = true;
  return builder;
};
const honeypotMap = (trap) => ({ build: null, trap }); // сборка спалена — в списке эксплойтов пусто
const inChimera = (status, filled) => (state) => inBuilder(chimera(status, filled))(state);

// Химера собрана, карта открыта, сборка — в списке эксплойтов
const armed = (station, map) => (state) => {
  scouted(station, { build: myBuild(), ...map })(state);
  Object.assign(state.builder, chimera('done', true));
};

// ---------- Шаги ----------

// extra — общие поля всех шагов главы (STAY, music); поле самого шага сильнее
const chapter = (title, steps, extra) => steps.map((step) => ({ ...extra, ...step, chapter: title }));
// Глава 3: игра сама никуда не переключает — ни на стол, ни на вкладку, ни на чат. При обычном проходе setup шага
// не трогает открытую вкладку, вид стола, его окна и чат (engine.js, keepPlace); при прыжке — применяется целиком
const STAY = { stay: true };
// Сюжетный трек музыки (music.js): main — главный экран до первого подключения к столу сеснея, remote — с него
// и до возвращения на главный экран после «прочитай.txt». Остальное — у шагов (вход, глава 4)
const MAIN = { music: 'main' };
const REMOTE = { music: 'remote' };
const play = (name) => ({ emit }) => emit(name);
// onStart реплики: реплика говорит «открыла / открываю» — открывается в тот момент, когда она начала печататься.
// fill(state) — как в setup; следующий шаг пишет то же самое в своём setup (для прыжков)
const unlock = (fill) => ({ apply }) => apply(fill);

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
    music: 'main', // загрузка кончилась: главный экран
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
], { music: 'boot' });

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
      {
        emotion: 'normal',
        anchor: 'center',
        text: 'И запомни: всегда дослушивай меня до конца — я по делу говорю. Не успела прочитать или отвлеклась — тыкни на меня, подскажу, что делать.',
      },
      {
        emotion: 'normal',
        anchor: 'center',
        text: 'А если я вдруг загораживаю обзор — хватай меня за аватарку и тащи куда удобно.',
      },
      {
        emotion: 'sly',
        spotlight: '#settings-btn',
        anchor: '#settings-btn',
        placement: 'bottom',
        text: 'Если музыка или звуки бесят — шестерёнка справа сверху. Только меня не выключай.',
      },
    ],
  },
  {
    id: 'tour',
    mode: 'script',
    objective: 'Экскурсия идёт. Кликай дальше, не зевай.',
    setup: onDesktop('all'),
    lines: [
      atTab('map', 'normal', 'Сетевая карта. Все железяки вокруг как на ладони: компы, телефоны, чужие чайники. Кто к чему подключён — всё тут видно.'),
      atTab('builder', 'happy', 'Конструктор. Клепаем тут зверушек: трояны, руткиты и кое-что пострашнее. Как лего, только незаконно. Шучу. Наверное.'),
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
      {
        emotion: 'sly',
        text: 'Начнём с разведки. Открывай сетевую карту.',
        onStart: unlock((state) => { state.tabs.locked = ['geranka']; }),
      },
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
], MAIN);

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
  layer: 'sesnei',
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
      open: ['local', 'gme', 'node', 'sesnei'], denied: true, cracked: true, select: 'hidden',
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
    waitFor: 'map:layer:sesnei',
  },
  // 7. Сеть сеснея
  {
    id: 'map-sesnei',
    mode: 'free',
    ...START_WITH_STATION,
    setup: inSesnei(),
    lines: [{ emotion: 'sly', text: 'Вот оно, логово сеснея. Начнём со станции.' }],
  },
  // …и она же, когда игрок вернулся на прошлые слои
  { id: 'back-local', mode: 'free', jumpOnly: true, ...START_WITH_STATION, setup: inSesnei({ layer: 'local' }) },
  { id: 'back-gme', mode: 'free', jumpOnly: true, ...START_WITH_STATION, setup: inSesnei({ layer: 'gme' }) },
  { id: 'back-node', mode: 'free', jumpOnly: true, ...START_WITH_STATION, setup: inSesnei({ layer: 'node' }) },
], MAIN);

const FILL_SCOUT = {
  emotion: 'sly',
  ...AT_SCOUT,
  text: [
    'Заполняй, порт угадаем.',
    'Вот наш малой. Айпи спишешь с карточки, порт — наугад.',
    'Заполняй, малышка. С портом — методом тыка, мы ж панки.',
    'Карточка под носом, списывай. А порт пощупаем.',
  ],
};

// Нажала «Разведать», не дожидаясь подсказки
const TO_SCOUT = { 'map:recon:station': 'scout-build' };

const chapter1B = chapter('Глава 1B · разведчик', [
  // 1. Доксер-станция: конфиг скрыт
  {
    id: 'map-station',
    mode: 'free',
    layer: 'sesnei',
    objective: ['Жми „Взломать“ на станции. Посмотрим, чё как.', 'Станция, кнопка „Взломать“. Не стесняйся.'],
    setup: atStation('blocked'),
    ...atCard('station', 'right'),
    waitFor: 'map:hack:station',
    shortcuts: TO_SCOUT,
  },
  // 2. Окно «Выбери эксплойт», список пуст
  {
    id: 'station-exploit',
    mode: 'free',
    layer: 'sesnei',
    objective: ['Пусто тут. Сначала разведка.', 'Нечем пока ломать. Сперва разведаем.'],
    setup: atStation('blocked', { exploit: true }),
    ...AT_EXPLOIT,
    lines: [
      {
        emotion: 'sly',
        text: [
          'Пусто. Готовенького нет, малышка — дальше ты сама, будем клепать свой.',
          'Шаром покати. Ну и ладно, склепаем свой — злее будет.',
          'Ни одного эксплойта. Готовое — для лузеров, соберём сами.',
        ],
      },
      {
        emotion: 'normal',
        text: [
          'Но сперва надо глянуть, что у этого параноика там стоит.',
          'Только сначала разнюхаем, чем сесней там обвешался.',
          'Но вслепую не полезем. Сперва разведка, Бульбик.',
        ],
      },
    ],
    shortcuts: TO_SCOUT,
  },
  // 3. Ждём «Разведать»
  {
    id: 'station-recon',
    mode: 'free',
    layer: 'sesnei',
    objective: ['Жми „Разведать“ в карточке станции.', '„Разведать“, Бульбик. Я прям рядом с ней.'],
    setup: atStation('blocked'),
    ...atAction('recon', 'right'),
    waitFor: 'map:recon:station',
  },
  // 4. Окно «Разведчик»: подбор порта
  {
    id: 'scout-build',
    mode: 'free',
    layer: 'sesnei',
    objective: [
      'Айпи — из карточки станции. Порт — наугад, какой-то да сработает.',
      'Заполняй и отправляй. С портом тыкай подряд, он один живой.',
      'Закрыла разведчика? „Разведать“ на станции — и он снова тут.',
    ],
    setup: inScout([]),
    ...AT_SCOUT,
    lines: [FILL_SCOUT],
    waitFor: 'scout:hit',
  },
  {
    id: 'scout-4-misses',
    mode: 'free',
    layer: 'sesnei',
    jumpOnly: true,
    objective: ['Добивай порты, малышка. Немного осталось.', 'Ещё порт, ещё попытка. Мы его дожмём.'],
    setup: inScout([22, 80, 443, 445]),
    ...AT_SCOUT,
    waitFor: 'scout:hit',
  },
  // 5. Отправка. tried не задаём: при обычном проходе ошибки остаются как были
  {
    id: 'scout-send',
    mode: 'free',
    objective: 'Ждём. Малой работает.',
    setup(state) {
      atStation('blocked')(state);
      state.scout = { status: 'sending', open: true, fields: SCOUT_FIELDS };
    },
    ...AT_SCOUT,
    onEnter: play('scout:play:send'),
    waitFor: 'scout:done',
  },
  // 6. Окно закрылось, конфиг раскрывается
  {
    id: 'station-look',
    mode: 'free',
    layer: 'sesnei',
    objective: ['Глянь конфиг станции — и открепи, пригодится.', 'Ткни в станцию, малышка. Там всё его грязное бельё.'],
    setup: scouted('scouted'),
    ...atCard('station', 'right'),
    lines: [{
      emotion: 'happy',
      text: [
        'Умничка! Глянь конфиг — и открепи, пригодится.',
        'Смотри, посыпалось! Открепи карточку, малышка, ещё спишем.',
        'Во-от, всё его барахло. Карточку открепи, пригодится.',
      ],
    }],
    waitFor: 'map:reveal:station',
  },
  // 7. Конфиг раскрыт целиком
  {
    id: 'station-config',
    mode: 'free',
    layer: 'sesnei',
    objective: ['Дуй в конструктор за Химерой.', 'Конструктор, раздел „Химера“. Время большой игрушки.'],
    setup: scouted('revealed'),
    ...atCard('station', 'right'),
    lines: [
      {
        emotion: 'happy',
        ...atCard('station', 'right'),
        text: [
          'Вот теперь видно всё. Пароль от вайфая в блокноте, я не могу...',
          'Весь как на ладони. Файрвол выключен „временно“... с 2023-го. Сесней, ну ты чего.',
          'Ха! Защитник спит, пароль в блокноте. И он ещё нас учит.',
        ],
      },
      {
        emotion: 'sly',
        ...AT_BUILDER_TAB,
        onStart: unlock((state) => { state.builder.chimera = 'ready'; }),
        text: [
          'Пора собирать что-то посерьёзнее. Открывай Химеру.',
          'А теперь — тяжёлая артиллерия. В конструктор, за Химерой.',
          'Всё, малышка, игрушки кончились. Химера ждёт тут.',
        ],
      },
    ],
    waitFor: 'tab:open:builder',
  },
  // 8. Химера — часть C
  {
    id: 'builder-chimera',
    mode: 'free',
    objective: ['Химера, малышка. Раздел слева.', 'Жми „Химера“. Она заждалась.'],
    setup: inBuilder({ chimera: 'ready' }),
    ...atSection('chimera'),
    waitFor: 'builder:open:chimera',
  },
], MAIN);

const FILL_CHIMERA = [
  'Имя, цель, весь фарш и маскировка. Игру бери ту, что у него стоит.',
  'Заполняй всё, малышка. Подсказки — в конфиге станции.',
  'Цель — из конфига, порт — тот же, что у разведчика. Функции — все, игру — из его списка.',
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
    layer: 'sesnei',
    objective: ['На карту — и жми „Взломать“.', 'Карта, станция, „Взломать“. Три клика до счастья.'],
    setup: (state) => inBuilder(chimera('done', true), { build: myBuild() })(state),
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
    // Сборка с уязвимостью-приманкой: обрыв, ветка «ханипот»
    shortcuts: { 'map:exploit:honeypot': 'honeypot' },
  },
  // Ветка (branch): ханипот сработал. Сборку спалили — пересобираем с другой уязвимостью, дальше как обычно
  {
    id: 'honeypot',
    mode: 'free',
    branch: true,
    layer: 'sesnei',
    objective: [
      'Химеру спалили. В конструктор — собирай заново, уязвимость другую.',
      'Конструктор, малышка. Пересобираем, и без вайфая этого.',
    ],
    setup: (state) => {
      scouted('revealed', honeypotMap(true))(state);
      Object.assign(state.builder, burned());
    },
    ...AT_TRAP,
    lines: [
      {
        emotion: 'angry',
        ...AT_TRAP,
        text: [
          'Он нас развёл! Это ловушка, приманка!',
          'Чёрт! Он нас развёл! Это ловушка, приманка!',
          'Он нас развёл, жук! Это приманка была, ловушка!',
        ],
      },
      {
        emotion: 'angry',
        ...AT_BUILDER_TAB,
        text: [
          'Химеру спалили. Собирай заново — и уязвимость выбери другую.',
          'Химера спалена. Собирай новую — и уязвимость бери другую, малышка.',
          'Всё, Химеру спалили. Заново собираем — только уязвимость другую.',
        ],
      },
    ],
    waitFor: 'tab:open:builder',
    next: 'chimera-rebuild',
  },
  {
    id: 'chimera-rebuild',
    mode: 'free',
    branch: true,
    objective: [
      'Уязвимость — любую, кроме вайфая. И жми „Собрать“.',
      'Другую дыру из конфига, малышка. Вайфай — приманка.',
    ],
    setup: (state) => inBuilder(burned(), honeypotMap(false))(state),
    ...AT_VULN,
    lines: [
      // Вайфай — её идея (builder:chimera:vuln): признаёт косяк
      {
        emotion: 'normal',
        ...AT_VULN,
        text: [
          'Ладно... это была моя идея. Моя тупая идея. Выбирай другую.',
          'Ладно, ладно. Вайфай — это я придумала. Тупая идея. Выбирай другую.',
          'Ну да, моя идея. Моя тупая идея. Выбирай другую, малышка.',
        ],
      },
      {
        emotion: 'sly',
        ...AT_VULN,
        text: [
          'Остальное я сохранила. Уязвимость — другую, и жми „Собрать“.',
          'Вайфай я пометила, не промахнёшься. Другую дыру — и собирай.',
        ],
      },
    ],
    waitFor: 'builder:chimera:hit',
    next: 'chimera-assemble',
  },
  // 7. Доступ разрешён
  {
    id: 'station-open',
    mode: 'free',
    layer: 'sesnei',
    objective: ['Жми „Войти“. Мы внутри!', '„Войти“, малышка. Чего ждём?'],
    setup: armed('open'),
    ...atAction('enter', 'right'),
    teleport: true,
    lines: [{
      emotion: 'happy',
      ...atAction('enter', 'right'),
      teleport: true,
      text: [
        'Мы внутри! Бульбик, ты монстр. Заходи, глянем, что сесней прячет.',
        'Есть! Станция наша. Жми „Войти“, малышка, я уже сгораю.',
        'Открылось! Сесней, привет. Заходи, Бульбик, порыщем.',
      ],
    }],
    waitFor: 'map:enter:station',
    onDone: play('chapter1:done'),
  },
], MAIN);

// ---------- Глава 2: стол сеснея ----------

// Стол подключён: станция взломана, Химера собрана. tab — открытая вкладка главного экрана (тогда стол свёрнут);
// remote, builder, decrypt — правки поверх исходного
const onRemote = ({
  tab = null, remote, builder, decrypt,
} = {}) => (state) => {
  armed('open')(state);
  state.tabs.open = tab;
  Object.assign(state.remote, {
    open: true,
    view: tab ? 'mini' : 'full',
    windows: [],
    folder: 'root',
    note: null,
    photo: null,
    scan: 'off',
    telegram: false,
    tg: 'out',
    history: 'cleared',
    chat: null,
    ...remote,
  });
  Object.assign(state.builder, builder);
  Object.assign(state.decrypt, decrypt);
};

// Что уже случилось к этому шагу
const LOCK_SEEN = { windows: ['explorer', 'locked'] };            // видела «Папка зашифрована»
// Брутфорс открыт. tried — испробованные словари, hint — Сэнди уже советовала потоки.
// form — введённое; нет — не трогать (при обычном проходе там то, что ввёл игрок)
const brute = (status, { form, tried = [], hint = false } = {}) => ({
  section: 'brute', brute: status, bruteTried: tried, bruteHint: hint, ...(form && { bruteForm: form }),
});
const BRUTE_FAILED = brute('done', { tried: ['rockyou', 'sesnei', 'all'], hint: true });
const GOT_DUMP = { windows: ['explorer'], scan: 'done', folder: 'downloads' }; // header.dump в «Загрузках»
const LOADED = { files: ['header'], selected: 'header', analyzed: [] };
const ANALYZED = { ...LOADED, analyzed: ['header'] };
const IN_NOTEPAD = { ...GOT_DUMP, windows: ['explorer', 'notepad'] };

const AT_EXPLORER = atApp('explorer');
const AT_NOTEPAD = atApp('notepad');

// Глава 2 до шага «пошарь в блокноте» (decrypt-key): Блокнот, открытый тут, — ранний заход
const BEFORE_NOTEPAD = ['remote-connect', 'remote-desk', 'explorer-open', 'folder-locked', 'brute-open', 'brute-form',
  'brute-filled', 'brute-tried-rockyou', 'brute-tried-two', 'brute-failed', 'folder-scan', 'dump-ready', 'decrypt-ready',
  'decrypt-analyze'];

// «Нужен ключ… пошарь в блокноте» — у decrypt-key и у его ветки notes-again
const NEED_KEY = {
  emotion: 'normal',
  ...AT_KEY,
  text: [
    'Нужен ключ. Сесней его где-то хранит — пошарь в блокноте.',
    'AES и ключ. Сесней его где-то хранит — пошарь в блокноте.',
    'Без ключа никак. Сесней его где-то хранит — пошарь в блокноте, малышка.',
  ],
};
const AT_TELEGRAM = atApp('telegram');

const FILL_BRUTE = [
  'Цель, словарь, потоки — и жми „Запустить“.',
  'Пробуй словари по очереди. Какой-нибудь да возьмёт.',
  'Заполняй, малышка. Потоки не жалей — не наш комп.',
];

const chapter2 = chapter('Глава 2 · стол сеснея', [
  // 1. «Войти» → стол включается
  {
    id: 'remote-connect',
    mode: 'free',
    objective: 'Подключаюсь, секунду.',
    setup: onRemote(),
    onEnter: play('remote:play:connect'),
    waitFor: 'remote:connected',
  },
  {
    id: 'remote-desk',
    mode: 'free',
    remote: true,
    objective: ['Открывай проводник — папочка внизу.', 'Проводник, малышка. Иконка с папкой на панели.'],
    setup: onRemote(),
    ...AT_EXPLORER,
    lines: [{
      emotion: 'sly',
      ...AT_EXPLORER,
      text: [
        'Ну что, глянем его грязные секретики?',
        'Мы у него дома, Бульбик. Ну что, глянем его грязные секретики?',
        'Ну что, глянем его грязные секретики? Начнём с проводника.',
      ],
    }],
    waitFor: 'remote:open:explorer',
  },
  // 2. Проводник: ищем, что он прячет
  {
    id: 'explorer-open',
    mode: 'free',
    remote: true,
    objective: [
      'Пошарь по папкам. Что-то он тут прячет.',
      'Ищи то, что выглядит подозрительно. Красное, например.',
      'Копайся, малышка. Мутное и красное — наш клиент.',
    ],
    setup: onRemote({ remote: { windows: ['explorer'] } }),
    lines: [{
      emotion: 'normal',
      text: [
        'Порыщи по папкам, малышка. Что-то он тут точно прячет.',
        'Ну и бардак. Копайся — что-то тут явно не так.',
        'Смотри всё. Сесней параноик, он точно что-то спрятал.',
      ],
    }],
    waitFor: 'remote:open:locked',
  },
  {
    id: 'folder-locked',
    mode: 'free',
    objective: ['Конструктор, раздел „Брутфорс“. Ломаем.', 'Дуй в конструктор, малышка. Брутфорс там.'],
    setup: onRemote({ remote: LOCK_SEEN }),
    ...atWin('locked', 'right'),
    lines: [
      {
        emotion: 'angry',
        ...atWin('locked', 'right'),
        text: ['Зашифровал, жук.', 'Зашифровал, жук! Ещё и замок нацепил.', 'Ах ты ж... Зашифровал, жук.'],
      },
      {
        emotion: 'sly',
        ...AT_BUILDER_TAB,
        onStart: unlock((state) => { state.builder.brute = 'ready'; }),
        hush: ['builder:locked:brute'],
        text: [
          'Ща сломаем — в конструкторе есть брутфорс.',
          'Ничего. Ща сломаем — в конструкторе есть брутфорс.',
          'Ща сломаем, малышка. Брутфорс в конструкторе, жми.',
        ],
      },
    ],
    waitFor: 'tab:open:builder',
  },
  // 3. Брутфорс
  {
    id: 'brute-open',
    mode: 'free',
    objective: ['Раздел „Брутфорс“, слева.', 'Жми „Брутфорс“, малышка.'],
    setup: onRemote({ tab: 'builder', remote: LOCK_SEEN, builder: { brute: 'ready' } }),
    ...atSection('brute'),
    lines: [{
      emotion: 'sly',
      ...atSection('brute'),
      text: ['Вот он, „Брутфорс“. Жми.', 'Брутфорс — тут. Открывай, малышка.'],
    }],
    waitFor: 'builder:open:brute',
  },
  {
    id: 'brute-form',
    mode: 'free',
    objective: FILL_BRUTE,
    setup: onRemote({ tab: 'builder', remote: LOCK_SEEN, builder: brute('ready') }),
    ...AT_BRUTE_RUN,
    lines: [{
      emotion: 'happy',
      text: [
        'О, моя любимая молотилка. Выбирай словарь — и пусть перебирает.',
        'Брутфорс: тупо, громко, надёжно. Как я люблю.',
        'Цель, словарь, потоки. Всё как в лучших домах.',
      ],
    }],
    waitFor: 'builder:brute:exhausted',
  },
  // Для отладчика: промежуточные состояния перебора
  {
    id: 'brute-filled',
    mode: 'free',
    jumpOnly: true,
    objective: 'Всё заполнено. Жми „Запустить“.',
    setup: onRemote({ tab: 'builder', remote: LOCK_SEEN, builder: brute('ready', { form: BRUTE_SAMPLE }) }),
    ...AT_BRUTE_RUN,
    waitFor: 'builder:brute:exhausted',
  },
  {
    id: 'brute-tried-rockyou',
    mode: 'free',
    jumpOnly: true,
    objective: ['rockyou пустой — бери мой словарь.', 'Мой словарь, малышка. Я его из сеснея собрала.'],
    setup: onRemote({
      tab: 'builder',
      remote: LOCK_SEEN,
      builder: brute('ready', { form: { ...BRUTE_SAMPLE, threads: 64 }, tried: ['rockyou'], hint: true }),
    }),
    ...AT_DICTS,
    waitFor: 'builder:brute:exhausted',
  },
  {
    id: 'brute-tried-two',
    mode: 'free',
    jumpOnly: true,
    objective: ['Остался полный перебор. Жми.', 'Все комбинации, малышка. Последний шанс.'],
    setup: onRemote({
      tab: 'builder',
      remote: LOCK_SEEN,
      builder: brute('ready', { form: { ...BRUTE_SAMPLE, dict: 'sesnei', threads: 64 }, tried: ['rockyou', 'sesnei'], hint: true }),
    }),
    ...AT_DICTS,
    waitFor: 'builder:brute:exhausted',
  },
  {
    id: 'brute-failed',
    mode: 'free',
    objective: [
      'Разверни стол сеснея и жми „Сканировать“ у красной папки.',
      'Сканируй папку, малышка. Кнопка прямо у неё.',
    ],
    setup: onRemote({ tab: 'builder', remote: LOCK_SEEN, builder: BRUTE_FAILED }),
    ...AT_BRUTE_RUN,
    lines: [
      {
        emotion: 'shock',
        ...AT_BRUTE_RUN,
        text: [
          'Погоди... Перебор не берёт вообще ничего.',
          'Стоп. Три словаря — и ноль. Перебор не берёт вообще ничего.',
          'Погоди-погоди... Вообще ничего? Ни одного совпадения?',
        ],
      },
      {
        emotion: 'sly',
        ...AT_REMOTE_SCAN,
        onStart: unlock((state) => { state.remote.scan = 'ready'; }),
        hush: ['remote:open:locked'],
        text: [
          'А это точно пароль? Просканируй папку.',
          'А это точно пароль? Разверни стол и просканируй папку.',
          'Чую подвох. А это точно пароль? Сканируй папку, малышка.',
        ],
      },
    ],
    waitFor: 'remote:scan:locked',
  },
  // 4. Скан папки → header.dump
  {
    id: 'folder-scan',
    mode: 'free',
    remote: true,
    objective: 'Сканирую. Секундочку.',
    setup: onRemote({ remote: { ...LOCK_SEEN, scan: 'running' }, builder: BRUTE_FAILED }),
    ...AT_LOCKED_ROW,
    onEnter: play('remote:play:scan'),
    waitFor: 'remote:scan:done',
  },
  {
    id: 'dump-ready',
    mode: 'free',
    remote: true,
    objective: [
      'Тащи header.dump на вкладку „Дешифратор“. Или жми кнопку.',
      'Заголовок — в дешифратор. Мышкой на вкладку или кнопкой.',
    ],
    setup: onRemote({ remote: GOT_DUMP, builder: BRUTE_FAILED }),
    ...AT_FILES,
    lines: [{
      emotion: 'happy',
      ...AT_FILES,
      text: [
        'Есть! Это заголовок папки. Тащи его в дешифратор — прямо мышкой на вкладку.',
        'Вот он, красавчик. Перетащи на „Дешифратор“ или жми кнопку.',
        'Достали заголовок! Теперь в дешифратор его, малышка.',
      ],
    }],
    waitFor: 'decrypt:add:header',
  },
  // 5. Дешифратор
  {
    id: 'decrypt-ready',
    mode: 'free',
    objective: ['Жми „Анализ“.', '„Анализ“, малышка. Глянем, что за зверь.'],
    setup: onRemote({ tab: 'decrypt', remote: GOT_DUMP, builder: BRUTE_FAILED, decrypt: LOADED }),
    ...AT_ANALYZE,
    lines: [{
      emotion: 'sly',
      ...AT_ANALYZE,
      text: [
        'Загрузили. Жми „Анализ“ — посмотрим, чем он это закрыл.',
        'Ну-ка, что там за замок. Жми „Анализ“.',
      ],
    }],
    waitFor: 'decrypt:analyze',
  },
  {
    id: 'decrypt-analyze',
    mode: 'free',
    objective: 'Анализирую. Не дыши.',
    setup: onRemote({
      tab: 'decrypt', remote: GOT_DUMP, builder: BRUTE_FAILED, decrypt: { ...LOADED, running: true },
    }),
    ...AT_ANALYZE,
    onEnter: play('decrypt:play:analyze'),
    waitFor: 'decrypt:done',
  },
  {
    id: 'decrypt-key',
    mode: 'free',
    objective: ['Ключ где-то в блокноте. Разверни стол — и в блокнот.', 'Блокнот сеснея, малышка. Ищем ключ.'],
    setup: onRemote({ tab: 'decrypt', remote: GOT_DUMP, builder: BRUTE_FAILED, decrypt: ANALYZED }),
    ...AT_KEY,
    lines: [
      NEED_KEY,
      { emotion: 'sly', ...AT_NOTEPAD, text: 'Блокнот — на панели задач у него на столе.' },
    ],
    // Заметки она уже читала раньше (флаг notesRead в сохранении) — на ветку notes-again
    onEnter: ({ emit }) => {
      if (loadState().notesRead) emit('ch2:notes-read');
    },
    waitFor: 'remote:open:notepad',
    // Блокнот уже открыт на столе — игрок сразу кликает по заметкам
    shortcuts: {
      'ch2:notes-read': 'notes-again',
      ...Object.fromEntries(['fear', 'movies', 'games', 'shop', 'keys'].map((id) => [`remote:note:${id}`, 'notepad-open'])),
      'remote:note:gift': 'gift-note',
    },
  },
  // Ветка (branch): в заметках она уже была — сразу к «подарку». Повторное открытие «подарка» ведёт сюжет дальше
  {
    id: 'notes-again',
    mode: 'free',
    branch: true,
    next: 'gift-note',
    objective: [
      'Блокнот, заметка „подарок“. Глянь её ещё раз.',
      'Открой снова „подарок“ в блокноте, малышка.',
    ],
    setup: onRemote({ tab: 'decrypt', remote: GOT_DUMP, builder: BRUTE_FAILED, decrypt: ANALYZED }),
    ...AT_KEY,
    lines: [
      NEED_KEY,
      {
        emotion: 'sly',
        ...AT_NOTEPAD,
        text: [
          'Ты же уже была в заметках... Глянь ещё раз „подарок“, там что-то странное.',
          'Ты ж уже листала его заметки. Открой-ка снова „подарок“ — там что-то нечисто.',
          'Заметки ты уже видела, шпионка) Глянь ещё раз „подарок“ — с ним что-то не так.',
        ],
      },
    ],
    waitFor: 'remote:note:gift',
  },
  // 6. Блокнот
  {
    id: 'notepad-open',
    mode: 'free',
    remote: true,
    objective: ['Читай заметки. Где-то тут ключ.', 'Листай заметки, малышка. Все.'],
    setup: onRemote({ remote: IN_NOTEPAD, builder: BRUTE_FAILED, decrypt: ANALYZED }),
    ...AT_NOTE_TEXT,
    lines: [{
      emotion: 'sly',
      ...AT_NOTE_TEXT,
      text: [
        'Ну-с, что у нас тут. Читай всё, малышка.',
        'Заметочки сеснея. Ох, сейчас начнётся.',
        'Листай. Он точно где-то проговорился.',
      ],
    }],
    waitFor: 'remote:note:gift',
  },
  {
    id: 'gift-note',
    mode: 'free',
    remote: true,
    objective: 'Подарок... Давай в телегу, там поищем.',
    setup: onRemote({ remote: { ...IN_NOTEPAD, note: 'gift' }, builder: BRUTE_FAILED, decrypt: ANALYZED }),
    ...AT_NOTE_TEXT,
    lines: [
      { emotion: 'shock', ...AT_NOTE_TEXT, text: 'Стоп, подарок?.. Данные потёрты.' },
      {
        emotion: 'sly',
        text: 'Ключа тут нет, но, может, в телеге что-то найдём.',
        onStart: unlock((state) => { state.remote.telegram = true; }),
        hush: ['remote:blocked:telegram'],
      },
    ],
    onDone: play('chapter2:done'),
  },
], REMOTE);

// ---------- Глава 3, часть 1: Телеграм на столе сеснея ----------

// Глава 2 пройдена: заметка «подарок» открыта, Телеграм на панели задач ожил
const CH2_DONE = { ...IN_NOTEPAD, note: 'gift', telegram: true };
const WITH_TG = { ...CH2_DONE, windows: [...IN_NOTEPAD.windows, 'telegram'] }; // окно Телеграма открыто

// Глава 3. tab — открытая вкладка главного экрана (стол тогда свёрнут); remote, decrypt — правки поверх главы 2;
// phone — доксер-телефон. На карте выбран он: откроют карту — его карточка на месте
const onTelegram = ({
  tab, remote, phone, decrypt,
} = {}) => (state) => {
  onRemote({
    tab, remote: { ...WITH_TG, ...remote }, builder: BRUTE_FAILED, decrypt: { ...ANALYZED, ...decrypt },
  })(state);
  state.map.select = 'doxphone';
  Object.assign(state.phone, {
    status: 'blocked', forward: false, sms: 0, toast: false, ...phone,
  });
};

// Доксер-телефон: взломан / и переадресация включена / и код уже пришёл
const HACKED = { status: 'open' };
const FORWARD = { ...HACKED, forward: true };
const GOT_SMS = { ...FORWARD, sms: 1 };
const SIGNED = { tg: 'in' };                                   // вошли в секретный аккаунт
const FIRST_CHAT = CHATS[0]?.id ?? null;                       // верхний в списке: его и открывают первым
const IN_CACHE = { ...SIGNED, windows: ['notepad', 'telegram', 'explorer'], folder: 'cache' }; // проводник у cache.tdb
const RESTORED = { ...IN_CACHE, windows: ['notepad', 'explorer', 'telegram'], history: 'restored' };
// Дешифратор: cache.tdb загружен / проанализирован / история восстановлена / ключ загружен
const CACHE = { files: ['header', 'cache'], selected: 'cache', analyzed: ['header'] };
const CACHE_READ = { ...CACHE, analyzed: ['header', 'cache'] };
const CACHE_DONE = { ...CACHE_READ, restored: ['cache'] };
const KEY_LOADED = {
  ...CACHE_DONE, files: ['header', 'cache', 'key'], selected: 'key', analyzed: ['header', 'cache', 'key'],
};

const chapter3 = chapter('Глава 3 · телеграм', [
  // 1. Телеграм ожил
  {
    id: 'telegram-wait',
    mode: 'free',
    remote: true,
    objective: ['Телега на панели задач — жми.', 'Иконка с самолётиком, малышка.'],
    setup: onTelegram({ remote: CH2_DONE }),
    ...AT_TELEGRAM,
    lines: [{
      emotion: 'happy',
      ...AT_TELEGRAM,
      text: ['Телега ожила! Жми, малышка.', 'Во, телега проснулась. Заглянем?'],
    }],
    waitFor: 'remote:open:telegram',
  },
  // 2. «Вы не вошли в аккаунт»
  {
    id: 'telegram-login',
    mode: 'free',
    remote: true,
    objective: ['Жми „Войти“ в телеге.', '„Войти“, малышка. Щас разберёмся.'],
    setup: onTelegram(),
    ...AT_TG_LOGIN,
    lines: [{
      emotion: 'sly',
      ...AT_TG_LOGIN,
      text: [
        'Разлогинился, конспиратор. Ничего, жми „Войти“.',
        'Не вошёл он, видите ли. Ща войдём за него — жми „Войти“.',
        'Вышел из аккаунта? Сесней, ну ты параноик. Жми „Войти“, малышка.',
      ],
    }],
    waitFor: 'tg:login',
  },
  // 3. Нужен номер — он в конфиге доксер-телефона
  {
    id: 'tg-phone',
    mode: 'free',
    objective: [
      'Карта, сеть сеснея, доксер-телефон. Номер — там.',
      'Номер ищи в конфиге доксер-телефона на карте.',
    ],
    setup: onTelegram({ remote: { tg: 'phone' } }),
    ...AT_MAP_TAB,
    lines: [{
      emotion: 'sly',
      ...AT_MAP_TAB,
      text: [
        'Номер у нас есть — глянь конфиг доксер-телефона на карте.',
        'Номер? Да легко. Глянь конфиг доксер-телефона на карте.',
        'Номер у нас есть, малышка. На карте — доксер-телефон, в конфиге.',
      ],
    }],
    waitFor: 'map:open:doxphone',
    shortcuts: { 'map:hack:doxphone': 'phone-hack' },
  },
  // 4. Карточка телефона: номер замазан
  {
    id: 'phone-card',
    mode: 'free',
    layer: 'sesnei',
    objective: ['Жми „Взломать“ у телефона.', 'Телефон, кнопка „Взломать“. Вскроем — и номер наш.'],
    setup: onTelegram({ tab: 'map', remote: { tg: 'phone' } }),
    ...AT_PHONE_HACK,
    lines: [{
      emotion: 'sly',
      ...AT_PHONE_HACK,
      text: [
        'Номер замазал, хитрец. Ломаем телефон — жми „Взломать“.',
        'Половину номера спрятал. Не беда — жми „Взломать“, малышка.',
        'Ну и кто так номера прячет, а? „Взломать“, Бульбик.',
      ],
    }],
    waitFor: 'map:hack:doxphone',
  },
  // 5. Взлом: Сэнди сама
  {
    id: 'phone-hack',
    mode: 'free',
    objective: 'Ломаю телефон. Не дыши.',
    setup: onTelegram({ tab: 'map', remote: { tg: 'phone' }, phone: { status: 'hacking' } }),
    ...AT_PHONE_CARD,
    onEnter: play('phone:play:hack'),
    waitFor: 'phone:hacked',
  },
  // 6. Перехват SMS: включить переадресацию
  {
    id: 'phone-forward',
    mode: 'free',
    layer: 'sesnei',
    objective: ['Включай переадресацию в карточке телефона.', 'Тумблер „Переадресация“, малышка. Щёлк.'],
    setup: onTelegram({ tab: 'map', remote: { tg: 'phone' }, phone: HACKED }),
    ...AT_FORWARD,
    lines: [{
      emotion: 'happy',
      ...AT_FORWARD,
      text: [
        'Включай переадресацию — код от телеги прилетит нам.',
        'Телефон наш! Включай переадресацию — код от телеги прилетит нам.',
        'Щёлкни переадресацию, малышка. Код от телеги прилетит нам, а не ему.',
      ],
    }],
    waitFor: 'phone:forward:on',
  },
  // 7. Номер — в Телеграм, «Получить код». Шаг кончается, когда SMS долетела
  {
    id: 'tg-number',
    mode: 'free',
    remote: true,
    objective: ['Номер — в телегу, и жми „Получить код“.', 'Разверни стол: номер в телегу, „Получить код“.'],
    setup: onTelegram({ tab: 'map', remote: { tg: 'phone' }, phone: FORWARD }),
    ...AT_TG_SEND,
    lines: [{
      emotion: 'sly',
      ...AT_TG_SEND,
      text: [
        'Теперь в телегу: номер — и „Получить код“.',
        'Номер списала? В телегу его, и жми „Получить код“.',
        'Всё, ловушка стоит. Номер в телегу — и „Получить код“.',
      ],
    }],
    waitFor: 'phone:sms',
  },
  // 8. Код перехвачен
  {
    id: 'tg-code',
    mode: 'free',
    remote: true,
    objective: [
      'Вбивай код из SMS. Он в уведомлении и в карточке телефона.',
      'Код, малышка. Пять цифр — и мы внутри.',
    ],
    setup: onTelegram({ remote: { tg: 'code' }, phone: { ...GOT_SMS, toast: true } }),
    ...AT_TG_CODE,
    lines: [{
      emotion: 'happy',
      ...AT_TG_CODE,
      text: [
        'Попался! Код у нас — вон, в уведомлении. Вбивай.',
        'Перехватили! Сесней даже не пикнул. Вбивай код, малышка.',
        'Код прилетел к нам, а не к нему. Вбивай, Бульбик.',
      ],
    }],
    waitFor: 'tg:signed',
  },
  // 9. Это не основной аккаунт
  {
    id: 'tg-secret',
    mode: 'free',
    remote: true,
    objective: ['Открой любой чат.', 'Тыкай в чат, малышка. Глянем, с кем он шепчется.'],
    setup: onTelegram({ remote: SIGNED, phone: GOT_SMS }),
    ...AT_TG_ME,
    lines: [
      { emotion: 'shock', ...AT_TG_ME, text: 'Это не его основной...' },
      {
        emotion: 'sly',
        ...AT_TG_CHATS,
        text: [
          'У сеснея есть СЕКРЕТНЫЙ аккаунт?! Ну-ка.',
          'У сеснея есть СЕКРЕТНЫЙ аккаунт?! Ну-ка, ну-ка.',
          'СЕКРЕТНЫЙ аккаунт?! Сесней, ну ты и шпион. Ну-ка.',
        ],
      },
    ],
    waitFor: 'tg:chat',
  },
  // 10. История очищена — но кэш остался. Шаг начинается с открытия ПЕРВОГО очищенного чата; переключение на другой
  // чат цепочку не перебивает (реакция tg:chat — напоминание, ждёт, пока цепочка договорена)
  {
    id: 'tg-cleared',
    mode: 'free',
    remote: true,
    objective: [
      'Проводник → AppData → Telegram → tdata → cache.',
      'Кэш телеги, малышка. AppData, помнишь? Там, в tdata.',
    ],
    setup: onTelegram({ remote: { ...SIGNED, chat: FIRST_CHAT }, phone: GOT_SMS }), // первый чат открыт — пусто
    ...AT_TG_CLEARED,
    lines: [
      {
        emotion: 'angry',
        ...AT_TG_CLEARED,
        text: ['Почистил, жук.', 'Почистил, жук! Всё до последнего сообщения.', 'Ах ты ж... Почистил, жук.'],
      },
      {
        emotion: 'sly',
        ...AT_EXPLORER,
        text: [
          'Но кэш-то остался — помнишь AppData?',
          'Но кэш-то остался — помнишь AppData? Дуй в проводник.',
          'Только про кэш забыл. Помнишь AppData, малышка?',
        ],
      },
    ],
    waitFor: 'remote:folder:cache',
    // Проводник и так стоит в cache — кликнула по cache.tdb или сразу отправила его
    shortcuts: { 'remote:tdb:tdb': 'cache-found', 'decrypt:add:cache': 'cache-loaded' },
  },
  // 11. cache.tdb — в дешифратор
  {
    id: 'cache-found',
    mode: 'free',
    remote: true,
    objective: ['cache.tdb — в дешифратор. Мышкой на вкладку или кнопкой.', 'Тащи кэш в дешифратор, малышка.'],
    setup: onTelegram({ remote: IN_CACHE, phone: GOT_SMS }),
    ...AT_FILES,
    lines: [{
      emotion: 'happy',
      ...AT_FILES,
      text: [
        'Вот он, кэш. Тащи в дешифратор — или жми кнопку.',
        'cache.tdb, родненький. В дешифратор его, малышка.',
        'Нашёлся! Перетащи на „Дешифратор“ — и посмотрим, что он там тёр.',
      ],
    }],
    waitFor: 'decrypt:add:cache',
  },
  // 12. Анализ кэша
  {
    id: 'cache-loaded',
    mode: 'free',
    objective: ['Жми „Анализ“.', '„Анализ“, малышка.'],
    setup: onTelegram({
      tab: 'decrypt', remote: IN_CACHE, phone: GOT_SMS, decrypt: CACHE,
    }),
    ...AT_ANALYZE,
    lines: [{
      emotion: 'sly',
      ...AT_ANALYZE,
      text: ['Загрузили. Жми „Анализ“.', 'Ну-ка, что там в кэше. Жми „Анализ“.'],
    }],
    waitFor: 'decrypt:analyze',
  },
  {
    id: 'cache-analyze',
    mode: 'free',
    objective: 'Ковыряю кэш. Секунду.',
    setup: onTelegram({
      tab: 'decrypt', remote: IN_CACHE, phone: GOT_SMS, decrypt: { ...CACHE, running: true },
    }),
    ...AT_ANALYZE,
    onEnter: play('decrypt:play:analyze'),
    waitFor: 'decrypt:done',
  },
  // 13. Восстановить историю
  {
    id: 'cache-restore-ask',
    mode: 'free',
    objective: ['Жми „Восстановить“.', '„Восстановить“, малышка. Вернём всё, что он стёр.'],
    setup: onTelegram({
      tab: 'decrypt', remote: IN_CACHE, phone: GOT_SMS, decrypt: CACHE_READ,
    }),
    ...AT_RESTORE,
    lines: [{
      emotion: 'happy',
      ...AT_RESTORE,
      text: [
        'Кэш живой! Жми „Восстановить“.',
        'Ха, всё на месте, только побито чуть. Жми „Восстановить“.',
        'Сесней, ты чат потёр, а кэш забыл. Жми „Восстановить“, малышка.',
      ],
    }],
    waitFor: 'decrypt:restore',
  },
  {
    id: 'cache-restore',
    mode: 'free',
    objective: 'Восстанавливаю. Не дёргай.',
    setup: onTelegram({
      tab: 'decrypt', remote: IN_CACHE, phone: GOT_SMS, decrypt: { ...CACHE_READ, restoring: true },
    }),
    ...AT_RESTORE,
    onEnter: play('decrypt:play:restore'),
    waitFor: 'decrypt:restored',
  },
  // 14. История проявляется в Телеграме. Стол сам не разворачивается: не на экране — сцена ждёт, Сэнди зовёт
  {
    id: 'tg-restore',
    mode: 'free',
    remote: true,
    objective: ['Разверни стол сеснея — переписки возвращаются.', 'Возвращаю переписки. Смотри в телегу.'],
    ...AT_PILL,
    setup: onTelegram({ remote: { ...IN_CACHE, windows: RESTORED.windows }, phone: GOT_SMS, decrypt: CACHE_DONE }),
    onEnter: play('remote:play:restore'),
    waitFor: 'tg:restored',
  },
  // 15. Переписки вернулись: ищем ключ
  {
    id: 'tg-history',
    mode: 'free',
    remote: true,
    objective: 'Пошарь по чатам. Вика у него главный советник — может, у неё что найдётся?',
    setup: onTelegram({ remote: RESTORED, phone: GOT_SMS, decrypt: CACHE_DONE }),
    ...AT_TG_CHATS,
    lines: [{
      emotion: 'happy',
      ...AT_TG_CHATS,
      text: [
        'Есть! Всё вернулось. Читай, малышка — он где-то проболтался.',
        'Попались, шептуны. Читай всё — ищем, где он про папку писал.',
        'Восстановили! Ну, сесней, посмотрим, с кем ты шепчешься.',
      ],
    }],
    waitFor: 'tg:key:seen',
  },
  // 16. Ключ в переписке. Отправила в дешифратор — часть 1 кончилась (ch3:key-loaded)
  {
    id: 'tg-key',
    mode: 'free',
    remote: true,
    objective: [
      'Жми „Отправить в дешифратор“ на сообщении с ключом.',
      'Ключ — в дешифратор, малышка. Кнопка прямо на нём.',
    ],
    setup: onTelegram({ remote: { ...RESTORED, chat: KEY_CHAT, at: 'key' }, phone: GOT_SMS, decrypt: CACHE_DONE }),
    ...AT_KEY_MSG,
    lines: [
      {
        emotion: 'shock',
        ...AT_KEY_MSG,
        text: [
          'Стоп. „От папки“?! Это ключ! Зашифрованный, правда.',
          'Стоп-стоп. „От папки“?! Это же ключ! Зашифрованный, зараза.',
          '„Это не тебе“, ага. Попался, сесней.',
        ],
      },
      {
        emotion: 'sly',
        ...AT_KEY_SEND,
        text: [
          'Кидай его в дешифратор — кнопка прямо на сообщении.',
          'Ничего, и не такое вскрывали. В дешифратор его, малышка.',
        ],
      },
    ],
    waitFor: 'decrypt:add:key',
    onDone: play('ch3:key-loaded'),
  },
], { ...STAY, ...REMOTE });

// ---------- Глава 3, часть 2: девочки, снос, докс ----------

// Ключ в дешифраторе, история восстановлена. tab — открытая вкладка (стол тогда свёрнут); remote — правка стола;
// girls — атака девочек (поля — modules/girls.js); decode — расшифровка ключа: off | running | cut (прервана девочками)
const onAttack = ({
  tab, remote, girls, decode = 'cut',
} = {}) => (state) => {
  onTelegram({
    tab, remote: { ...RESTORED, ...remote }, phone: GOT_SMS, decrypt: { ...KEY_LOADED, decode },
  })(state);
  Object.assign(state.girls, {
    status: {}, bot: null, alts: 0, exported: false, dox: 'off', section: null, ...girls,
  });
};

// Все девочки в одном статусе; odd — { номер: статус } для исключений
const girlsAt = (status, odd = {}) => Object.fromEntries(GIRLS.map(({ id }, i) => [id, odd[i] ?? status]));
const FIRST = 0;
const LAST = GIRLS.length - 1;
const FIRST_WROTE = { status: { [GIRLS[FIRST].id]: 'new' } };                 // написала первая
const ARRIVED = { status: girlsAt('new') };                                    // написали сеснею
const BOT = { ...ARRIVED, bot: BOT_NAME, section: 'snos' };                    // бот создан
const BITTEN = { ...BOT, status: girlsAt('new', { [FIRST]: 'started' }) };     // первая запустила бота
const ONE_LEFT = { ...BOT, status: girlsAt('gone', { [LAST]: 'started' }) };   // осталась последняя
const ALL_GONE = { ...BOT, status: girlsAt('gone') };                          // все снесены
const ALTS = { ...ALL_GONE, alts: GIRLS.length };                              // написали со вторых аккаунтов
const EXPORTED = { ...ALTS, exported: true, dox: 'ready' };                    // export.json в «Загрузках»
const DOX_LOADED = { ...EXPORTED, dox: 'loaded', section: 'dox' };
const DOX_DONE = { ...DOX_LOADED, dox: 'done' };
const IN_DOWNLOADS = { windows: ['notepad', 'telegram', 'explorer'], folder: 'downloads' }; // проводник у export.json

const chapter3b = chapter('Глава 3 · часть 2 · снос и докс', [
  // 1. Ключ в дешифраторе: жми «Расшифровать»
  {
    id: 'key-loaded',
    mode: 'free',
    objective: ['Жми „Расшифровать“ — вскроем ключ.', '„Расшифровать“, малышка. Ключ ждёт.'],
    setup: onAttack({ tab: 'decrypt', decode: 'off' }),
    ...AT_DECODE,
    lines: [{
      emotion: 'happy',
      ...AT_DECODE,
      text: [
        'Ключ у нас! Жми „Расшифровать“.',
        'Попался, ключик. Жми „Расшифровать“, малышка.',
        'Ну всё, сесней, конец твоим секретикам. „Расшифровать“!',
      ],
    }],
    waitFor: 'decrypt:decode:key',
  },
  // 2. Расшифровка пошла — и через ~3 с сеснею начинают писать девочки (только уведомления, никуда не переключаем)
  {
    id: 'key-decode',
    mode: 'free',
    objective: 'Расшифровываю. Секунду, малышка.',
    setup: onAttack({ tab: 'decrypt', decode: 'running' }),
    ...AT_DECODE,
    onEnter: ({ emit }) => {
      emit('decrypt:play:decode');
      emit('girls:play:arrive');
    },
    waitFor: 'tg:incoming',
  },
  // 3. Первое же уведомление: Сэнди обрывает расшифровку. Смотреть Телеграм игрок идёт сам
  {
    id: 'girls-arrive',
    mode: 'free',
    remote: true,
    objective: [
      'Глянь в телегу сеснея — открой каждую, кто ему пишет.',
      'Стол сеснея, телега. Прочитай всех, кто к нему лезет.',
      'Кто там ещё не прочитан? Открывай каждый чат, малышка.',
    ],
    setup: onAttack({ tab: 'decrypt', girls: FIRST_WROTE, decode: 'running' }), // обрывает её первая реплика
    ...AT_DECODE,
    onEnter: play('girls:play:arrive'), // при обычном проходе уже идёт; после прыжка — начнётся
    lines: [
      {
        emotion: 'angry',
        ...AT_DECODE,
        text: [
          'Стоп-стоп-стоп. Кто-то пишет НАШЕМУ сеснею?!',
          'Так, стоп! Кто-то пишет НАШЕМУ сеснею?!',
          'Стоп-стоп-стоп. Это кто там пишет НАШЕМУ сеснею?!',
        ],
        // С началом реплики расшифровка обрывается: полоса замирает, «процесс прерван»
        onStart: ({ apply }) => apply((state) => { state.decrypt.decode = 'cut'; }),
      },
      {
        emotion: 'angry',
        ...AT_TG_APP,
        text: [
          'Это ещё что за крысы?! Расшифровка подождёт — глянь в его телегу.',
          'Крысы какие-то лезут. Ключ потом — глянь в телегу сеснея.',
          'Ну-ка, ну-ка. Расшифровка подождёт, малышка. Глянь, кто там.',
        ],
      },
    ],
    // Зовёт сносить, только когда игрок прочитал все чаты девочек (girls:viewed), а до этого — лишь реакции на каждую
    waitFor: 'girls:viewed',
    // Не дождалась всех и сама пошла сносить
    shortcuts: { 'tab:open:telegram': 'snos-open', 'snos:bot:done': 'snos-links' },
  },
  // 4. Все прочитаны — во вкладку «Телеграм» главного экрана, сносить. Зовёт, только когда договорила все реакции
  // на девочек (calm: очередь реакций пуста)
  {
    id: 'snos-tab',
    mode: 'free',
    calm: true,
    objective: ['Вкладка „Телеграм“ на панели, малышка. Будем сносить.', 'Наверху — „Телеграм“. Жми.'],
    setup: onAttack({ girls: ARRIVED }),
    shortcuts: { 'snos:bot:done': 'snos-links' },
    ...AT_TG_TAB,
    lines: [{
      emotion: 'angry',
      ...AT_TG_TAB,
      text: [
        'Так, расшифровка подождёт. Иди во вкладку Телеграм на панели — будем сносить.',
        'Так. Всех прочитали — хватит. Вкладка Телеграм наверху, будем сносить, малышка.',
      ],
    }],
    waitFor: 'tab:open:telegram',
  },
  // 5. Снос: сначала бот
  {
    id: 'snos-open',
    mode: 'free',
    objective: ['Жми „Создать бота“. Имя можно оставить.', 'Бот, малышка. Создавай — и погнали.'],
    setup: onAttack({ tab: 'telegram', girls: { ...ARRIVED, section: 'snos' } }),
    ...AT_BOT_BTN,
    lines: [{
      emotion: 'sly',
      ...AT_BOT_BTN,
      text: [
        'Сносить будем через бота. Жми „Создать бота“.',
        'Нам нужен бот-жалобщик. Создавай, малышка.',
        'Сделаем им бота с сюрпризом. Жми „Создать бота“.',
      ],
    }],
    waitFor: 'snos:bot:done',
  },
  // 6. Бот готов: ссылку — девочкам, от лица сеснея
  {
    id: 'snos-links',
    mode: 'free',
    remote: true,
    objective: [
      'Открой чат с девочкой в телеге сеснея: „Отправить ссылку на бота“ — и „Отправить“.',
      'Ссылку на бота — им в личку. Текст я подготовила, можешь подправить. Только ссылку не трогай.',
    ],
    setup: onAttack({ tab: 'telegram', girls: BOT }),
    ...AT_TG_CHATS,
    lines: [
      {
        emotion: 'happy',
        text: ['Бот живой!', 'Готово. Наш котик-убийца на месте.', 'Бот есть. Красавчик.'],
      },
      {
        emotion: 'sly',
        ...AT_TG_CHATS,
        text: [
          'Теперь скинь им ссылку на бота от лица сеснея.',
          'Теперь скинь им ссылку на бота от лица сеснея. Пусть думают, что это он.',
        ],
      },
    ],
    waitFor: 'girls:started',
  },
  // 7. Клюнула. Права — боту, аккаунт — в снос. Остальным — тоже ссылку
  {
    id: 'snos-kill',
    mode: 'free',
    objective: [
      'Кто запустил бота — в „Сносе“: „Сделать владельцем“, потом „Снести аккаунт“.',
      'Шли ссылку остальным, а кто клюнул — сноси во вкладке „Телеграм“.',
    ],
    setup: onAttack({ tab: 'telegram', girls: BITTEN }),
    ...AT_TG_TAB,
    lines: [{
      emotion: 'sly',
      ...AT_TG_TAB,
      text: [
        'Клюнула! Теперь в „Снос“: делай бота владельцем — и сноси.',
        'Запустила, глупышка. Вкладка „Телеграм“: права боту — и в снос её.',
        'Есть! Дуй в „Снос“: „Сделать владельцем“, потом „Снести“.',
      ],
    }],
    waitFor: 'snos:all-gone',
  },
  // Для отладчика: осталась последняя, бот у неё уже запущен
  {
    id: 'snos-last',
    mode: 'free',
    jumpOnly: true,
    objective: ['Последняя! „Сделать владельцем“ — и „Снести“.', 'Добивай, малышка. Одна осталась.'],
    setup: onAttack({ tab: 'telegram', girls: ONE_LEFT }),
    ...AT_SNOS_ACTIONS,
    waitFor: 'snos:all-gone',
  },
  // 8. Все снесены — тишина... и они пишут со вторых аккаунтов (только уведомления)
  {
    id: 'girls-alts',
    mode: 'free',
    objective: ['Всё, чисто. Отдыхаем.', 'Ни одной крысы. Красота.'],
    setup: onAttack({ tab: 'telegram', girls: ALL_GONE }),
    onEnter: play('girls:play:alts'),
    lines: [{
      emotion: 'happy',
      text: [
        'Всё! Ни одной крысы. Умничка, малышка.',
        'Чисто! Сесней свободен. Ну, почти — от нас-то нет.',
        'Пока-пока, крыски. Так держать, Бульбик!',
      ],
    }],
    waitFor: 'girls:alts:done',
  },
  // 9. По-хорошему не поняли: выгружаем переписки вторых аккаунтов
  {
    id: 'export-pick',
    mode: 'free',
    remote: true,
    objective: [
      'Жми „Выбрать“, отметь только новые чаты — вторые аккаунты — и „Экспорт“.',
      'Экспорт, малышка: только их новые чаты, остальных не трогай.',
    ],
    setup: onAttack({ girls: ALTS }),
    ...AT_TG_CHATS,
    lines: [
      {
        emotion: 'angry',
        ...AT_TG_CHATS,
        text: [
          'Да вы издеваетесь. Ладно, по-хорошему не поняли — будем решать иначе.',
          'Да вы издеваетесь?! Ладно. По-хорошему не поняли — будем решать иначе.',
        ],
      },
      {
        emotion: 'sly',
        ...AT_TG_PICK,
        text: [
          'Выгрузим их переписки. Жми „Выбрать“, отметь эти новые чаты — и „Экспорт“.',
          'Жми „Выбрать“: отмечай только новые чаты и экспортируй. Посмотрим, кто вы такие.',
        ],
      },
    ],
    waitFor: 'tg:exported',
  },
  // 10. export.json — в Докс
  {
    id: 'dox-open',
    mode: 'free',
    remote: true,
    objective: [
      'export.json — в Докс: тащи на вкладку „Телеграм“ или жми кнопку.',
      'Файл в Загрузках, малышка. Отправляй в Докс.',
    ],
    setup: onAttack({ remote: IN_DOWNLOADS, girls: EXPORTED }),
    ...AT_FILES,
    lines: [{
      emotion: 'sly',
      ...AT_FILES,
      text: [
        'Есть export.json. Тащи его в Докс — вкладка „Телеграм“, он теперь открыт.',
        'Выгрузили. Теперь в Докс его — перетащи на „Телеграм“ или жми кнопку.',
      ],
    }],
    waitFor: 'dox:add',
  },
  // 11. «Пробить»
  {
    id: 'dox-loaded',
    mode: 'free',
    objective: ['Жми „Пробить“.', '„Пробить“, малышка. Узнаем, кто они такие.'],
    setup: onAttack({ tab: 'telegram', remote: IN_DOWNLOADS, girls: DOX_LOADED }),
    ...AT_DOX_RUN,
    lines: [{
      emotion: 'sly',
      ...AT_DOX_RUN,
      text: [
        'Загрузили. Жми „Пробить“.',
        'Ну-ка, где вы живёте, красавицы. Жми „Пробить“.',
        'Жми „Пробить“. Щас всё про них узнаем.',
      ],
    }],
    waitFor: 'dox:run',
  },
  {
    id: 'dox-run',
    mode: 'free',
    objective: 'Пробиваю. Не мешай, малышка.',
    setup: onAttack({ tab: 'telegram', remote: IN_DOWNLOADS, girls: { ...DOX_LOADED, dox: 'running' } }),
    ...spot('#dox-run', 'bottom'), // под кнопкой: справа появляются карточки
    onEnter: play('dox:play:run'),
    waitFor: 'dox:done',
  },
  // 12. Нашлись. Сэнди открывает Гераньку → ch3:dox-done
  {
    id: 'dox-done',
    mode: 'free',
    objective: ['Глянь, что нашлось.', 'Вот они все, как на ладони.'],
    setup: onAttack({ tab: 'telegram', remote: IN_DOWNLOADS, girls: DOX_DONE }),
    ...AT_DOX_RESULTS,
    lines: [
      {
        emotion: 'sly',
        ...AT_DOX_RESULTS,
        text: ['Нашлись, красавицы.', 'Нашлись, красавицы. Все до одной.'],
      },
      {
        emotion: 'normal',
        ...AT_GERANKA,
        text: 'Знаешь что... сесней строго запрещал, но раз мы подруги и такая ситуация — открою тебе гераньку.',
        onStart: unlock((state) => { state.tabs.locked = []; }),
        hush: ['tab:blocked:geranka'],
      },
      { action: play('ch3:dox-done') },
    ],
  },
], { ...STAY, ...REMOTE });

// ---------- Глава 3, часть 3: Геранька ----------

// Докс пройден, Геранька открыта (Сэнди открыла). tab — открытая вкладка; geranka — пульт (поля — modules/geranka.js);
// struck — по чьим вторым аккаунтам уже прилетело
// decode — что с расшифровкой ключа (часть 4; по умолчанию — прервана), keygame — мини-игра
const onGeranka = ({
  tab, geranka, struck = [], decode, keygame,
} = {}) => (state) => {
  onAttack({ tab, remote: IN_DOWNLOADS, girls: { ...DOX_DONE, struck }, decode })(state);
  if (keygame) Object.assign(state.keygame, keygame);
  state.tabs.locked = [];
  Object.assign(state.geranka, {
    unlocked: false, targets: [], cover: false, launch: 'off', hit: [], ...geranka,
  });
};
const ALL_GIRLS = GIRLS.map(({ id }) => id);
const UNLOCKED = { unlocked: true };                               // пароль введён, пульт пустой
const AIMED = { ...UNLOCKED, targets: ALL_GIRLS };                 // цели из докса в списке
const STRUCK = { ...AIMED, launch: 'done', hit: ALL_GIRLS };       // всё поражено
const AFTER_STRIKE = { geranka: STRUCK, struck: ALL_GIRLS };

const chapter3c = chapter('Глава 3 · часть 3 · геранька', [
  // 1. Геранька открыта — туда. Игрок мог открыть её (и даже войти) ещё на dox-done: тогда сразу дальше
  {
    id: 'geranka-open',
    mode: 'free',
    objective: [
      'Геранька открыта, малышка. Жми на вкладку.',
      'Вкладка „Геранька“. Только тихо — сесней не должен узнать.',
    ],
    setup: onGeranka({ tab: 'telegram' }),
    ...AT_GERANKA,
    onEnter: play('geranka:sync'),
    waitFor: 'tab:open:geranka',
    shortcuts: {
      'geranka:gate': 'geranka-lock',
      'geranka:unlocked': 'geranka-targets',
      'geranka:import': 'geranka-arm',
      'geranka:launch': 'geranka-launch',
    },
  },
  // 2. Пароль
  {
    id: 'geranka-lock',
    mode: 'free',
    objective: [
      'Пароль, малышка. Подсказка — под полем.',
      'Вводи пароль. Ты его знаешь. Ну, или догадаешься.',
      'Думай как сесней. Хотя нет, лучше не надо — просто вспомни, что ему дорого.',
    ],
    setup: onGeranka({ tab: 'geranka' }),
    ...AT_GK_GATE,
    lines: [{ emotion: 'sly', ...AT_GK_GATE, text: 'Пароль знаешь только ты. Ну... или догадаешься.' }],
    waitFor: 'geranka:unlocked',
  },
  // 3. Пульт открыт: цели — из докса
  {
    id: 'geranka-targets',
    mode: 'free',
    objective: ['Жми „Импорт из докса“ — цели подтянутся сами.', 'Цели, малышка. „Импорт из докса“.'],
    setup: onGeranka({ tab: 'geranka', geranka: UNLOCKED }),
    ...AT_GK_IMPORT,
    lines: [
      {
        emotion: 'shock',
        text: ['Офигеть. Так вот что сесней прятал.', 'Ого. Вот это у сеснея игрушки.'],
      },
      {
        emotion: 'sly',
        ...AT_GK_IMPORT,
        text: [
          'Подтягивай цели из докса — жми „Импорт“.',
          'Адреса у нас уже есть. Жми „Импорт из докса“.',
        ],
      },
    ],
    waitFor: 'geranka:import',
  },
  // 4. Цели на карте: крышку — и пуск
  {
    id: 'geranka-arm',
    mode: 'free',
    objective: [
      'Откинь крышку и жми „Запустить гераньку“.',
      'Крышку вверх, кнопку вниз. Всё просто, малышка.',
    ],
    setup: onGeranka({ tab: 'geranka', geranka: AIMED }),
    ...AT_GK_LAUNCH,
    lines: [{
      emotion: 'sly',
      ...AT_GK_LAUNCH,
      text: [
        'Вот они где, красавицы. Откидывай крышку — и жми.',
        'Все на карте. Крышку вверх, малышка, и — пуск.',
      ],
    }],
    waitFor: 'geranka:launch',
  },
  // 5. Пуск: отсчёт, полёт, попадания
  {
    id: 'geranka-launch',
    mode: 'free',
    objective: ['Летит, малышка. Смотри.', 'Не моргай — самое интересное.'],
    setup: onGeranka({ tab: 'geranka', geranka: { ...AIMED, cover: true } }),
    ...AT_GK_LAUNCH,
    onEnter: play('geranka:play:launch'),
    lines: [{ emotion: 'happy', text: ['Поехали!', 'Пуск! Держись, малышка.', 'Ну всё, крыски. Поехали.'] }],
    waitFor: 'geranka:done',
  },
  // 6. Все поражены → к ключу (ch3:geranka-done)
  {
    id: 'geranka-done',
    mode: 'free',
    objective: ['Всё, отстрелялись. Возвращаемся к ключу.', 'Ключ, малышка. Дешифратор.'],
    setup: onGeranka({ tab: 'geranka', ...AFTER_STRIKE }),
    ...AT_DECRYPT,
    lines: [
      { emotion: 'happy', ...AT_DECRYPT, text: 'Вот теперь точно никто не напишет. Возвращаемся к ключу.' },
      { action: play('ch3:geranka-done') },
    ],
  },
  // 7. «Расшифровать» снова работает
  {
    id: 'key-again',
    mode: 'free',
    objective: [
      'Дешифратор, „Расшифровать“. Добьём ключ.',
      'Жми „Расшифровать“, малышка. Теперь никто не помешает.',
    ],
    setup: onGeranka({ tab: 'decrypt', ...AFTER_STRIKE }),
    ...AT_DECRYPT,
    waitFor: 'decrypt:decode:key',
  },
], { ...STAY, ...REMOTE });

// Глава 3, часть 4: мини-игра ключа. Всю игру Сэнди «держит защиту» — вычисляет в панике и говорит поверх кода
const holdDefense = ({ compute }) => compute(KEYGAME_TIMING.panic, { panic: true });
const inKeygame = (decode, fails = 0) => onGeranka({ tab: 'decrypt', ...AFTER_STRIKE, decode, keygame: { fails } });

const chapter3d = chapter('Глава 3 · часть 4 · ключ', [
  // 1. «Расшифровать»: короткий анализ — шифр многослойный, нужен ручной обход
  {
    id: 'key-scan',
    mode: 'free',
    objective: ['Секунду, гляну, что там за шифр.', 'Анализирую, малышка. Ща.'],
    setup: inKeygame('scan'),
    ...AT_DECODE,
    onEnter: play('decrypt:play:layers'),
    waitFor: 'decrypt:layers:done',
  },
  // 2. Мини-игра: собрать три слоя шифра в буфере
  {
    id: 'key-game',
    mode: 'free',
    objective: [
      'Собирай слои в буфере подряд! Первый ход — верхняя строка.',
      'Строка, столбец, строка... Ходи по подсветке и собирай слои!',
      'Наведи на ячейку — справа видно, какой слой она двинет.',
    ],
    setup: inKeygame('game'),
    ...AT_KG,
    onEnter: holdDefense,
    lines: [
      {
        emotion: 'panic',
        ...AT_KG,
        text: [
          'Тут три слоя... держи, я на втором держу защиту!',
          'Три слоя, малышка! Я держу защиту — ты ломай!',
        ],
      },
      {
        emotion: 'panic',
        text: [
          'Первый ход — верхняя строка. Дальше столбец, строка, столбец... Слои собирай подряд!',
          'Ходи по подсветке: строка, потом столбец, потом опять строка. Слой — подряд в буфере!',
        ],
      },
    ],
    waitFor: 'keygame:solved',
  },
  // Для отладчика: два провала позади — есть «Сэнди, помоги»
  {
    id: 'key-game-help',
    jumpOnly: true,
    mode: 'free',
    objective: ['Жми „Сэнди, помоги“ — подскажу, куда тыкать.', 'Застряла? „Сэнди, помоги“ — и я покажу.'],
    setup: inKeygame('game', KEYGAME.helpAfter),
    ...AT_KG_HELP,
    onEnter: holdDefense,
    lines: [{
      emotion: 'panic',
      ...AT_KG_HELP,
      text: ['Жми „Сэнди, помоги“ — подскажу, куда тыкать!', 'Не вывозим — жми „Сэнди, помоги“, вместе вытянем!'],
    }],
    waitFor: 'keygame:solved',
  },
  // 3. Ключ получен → глава 4 (ch3:done)
  {
    id: 'key-done',
    mode: 'free',
    objective: [
      'Жми „Применить к папке“, малышка. Ключ у нас!',
      '„Применить к папке“ — и вскрываем.',
    ],
    setup: inKeygame('solved'),
    ...AT_KG_APPLY,
    lines: [
      {
        emotion: 'happy',
        ...AT_KG_APPLY,
        text: [
          'ФУХ. Мы сделали это. Открывай папку!',
          'ФУХ... Мы сделали это, малышка! Открывай папку!',
        ],
      },
      { action: play('ch3:done') },
    ],
    // «Применить к папке» вписал ключ в header.dump — глава 4. Вписала сама и уже приняли — сразу к папке
    waitFor: 'keygame:apply:field',
    shortcuts: { 'keygame:apply:saved': 'folder-key', 'decrypt:key:final': 'vault-open' },
  },
], { ...STAY, ...REMOTE });

// ---------- Глава 4: финал ----------

// Ключ получен (глава 3 пройдена). tab — открытая вкладка (стол тогда свёрнут); remote, decrypt — правки стола и
// дешифратора; final — плашка «СИСТЕМНЫЙ ДОСТУП»; blackwall — заслон. Ключ уже вписан в поле header.dump
const onFinal = ({
  tab, remote, decrypt, final, blackwall,
} = {}) => (state) => {
  inKeygame('solved')(state);
  state.tabs.open = tab ?? null;
  Object.assign(state.remote, { view: tab ? 'mini' : 'full', vault: 'locked', ...remote });
  Object.assign(state.decrypt, {
    selected: 'header', key: FINAL_KEY, accepted: false, ...decrypt,
  });
  Object.assign(state.final, {
    panel: false, hints: false, hack: 'off', beyond: false, ...final,
  });
  Object.assign(state.blackwall, { phase: 'off', ...blackwall });
  state.endgame.on = false;
};
const ACCEPTED = { accepted: true };                                     // ключ принят
const IN_VAULT = { vault: 'open', folder: 'vault', windows: ['notepad', 'telegram', 'explorer'] }; // в открытой папке
const READ = { ...IN_VAULT, windows: [...IN_VAULT.windows, 'doc:readme'] }; // записка открыта
const ON_MAIN = { ...READ, view: 'mini' };                               // стол свёрнут: видно главный экран
// За заслоном настоящей Сэнди нет — там своя
const beyond = (phase) => (state) => {
  onFinal({
    decrypt: ACCEPTED, remote: ON_MAIN, final: { panel: true, hack: 'done' }, blackwall: { phase },
  })(state);
  state.sandy = false;
};
// Эндгейм: всё пройдено и открыто, сюжетных замков нет; на месте плашки — «ЗА ЗАСЛОН»
const afterAll = (state) => {
  onFinal({ decrypt: ACCEPTED, remote: ON_MAIN, final: { panel: true, hack: 'done', beyond: true } })(state);
  state.tabs.locked = [];
  state.endgame.on = true;
};
// Шаг эндгейма: ничего не ждёт и не кончается (endgame:leave никто не шлёт; «Пропустить» — начать заново),
// клик по Сэнди — болтовня (objective)
const endgameStep = (id, text, extra) => ({
  id,
  mode: 'free',
  endgame: true,
  objective: CHATTER,
  setup: afterAll,
  music: 'main', // эндгейм на главном экране
  lines: [text],
  waitFor: 'endgame:leave',
  next: 'endgame',
  ...extra,
});

const chapter4 = chapter('Глава 4 · финал', [
  // 1. Ключ в поле header.dump — «Расшифровать»
  {
    id: 'folder-key',
    mode: 'free',
    objective: [
      'Жми „Расшифровать“ под ключом, малышка.',
      'Ключ в поле. „Расшифровать“ — и папка наша.',
      'Осталось нажать „Расшифровать“. Давай, Бульбик.',
    ],
    setup: onFinal({ tab: 'decrypt' }),
    ...AT_KEY,
    waitFor: 'decrypt:key:final',
  },
  // 2. Ключ принят — папка на столе открывается, как только её видно
  {
    id: 'vault-open',
    mode: 'free',
    remote: true,
    objective: [
      'Разверни стол — и в проводник. Папка теперь открыта.',
      'Проводник сеснея, малышка. Та самая папка.',
      'Папка больше не красная — жми на неё.',
    ],
    setup: onFinal({ tab: 'decrypt', decrypt: ACCEPTED, remote: { vault: 'opening' } }),
    ...AT_VAULT,
    lines: [{
      emotion: 'happy',
      ...AT_VAULT,
      text: [
        'Папка открылась! Пошли глянем, что там.',
        'Всё, она открыта. Бегом к сеснею в проводник, малышка!',
      ],
    }],
    waitFor: 'remote:folder:vault',
  },
  // 3. В папке один файл
  {
    id: 'vault-inside',
    mode: 'free',
    remote: true,
    objective: ['Открывай „прочитай.txt“, малышка.', 'Один файл. „прочитай.txt“. Ну, читаем.'],
    setup: onFinal({ decrypt: ACCEPTED, remote: IN_VAULT }),
    ...AT_README,
    lines: [{
      emotion: 'sly',
      ...AT_README,
      text: [
        '„для_бульбика“... Это тебе, малышка. Там один файл — открывай.',
        'Папка для тебя. Ну конечно. Открывай „прочитай.txt“.',
      ],
    }],
    waitFor: 'remote:doc:readme',
  },
  // 4. Записка: «возвращайся в главное меню» — с репликой на главном экране появляется плашка. Потом Сэнди
  // у «Отключиться»: пора с его компа (свернуть стол — тоже можно, плашку видно и так)
  {
    id: 'readme-open',
    mode: 'free',
    objective: [
      'Отключайся от его компа — посмотрим, что там в главном меню.',
      'Главное меню — это наш главный экран. Жми „Отключиться“, малышка.',
      'Уходим со стола сеснея: „Отключиться“ — и глянем, что он нам оставил.',
    ],
    setup: onFinal({ decrypt: ACCEPTED, remote: READ }),
    ...AT_README_DOC,
    lines: [
      {
        emotion: 'shock',
        ...AT_README_DOC,
        text: 'В главное меню? Это он про наш главный экран, что ли?',
        onStart: unlock((state) => { state.final.panel = true; }),
      },
      {
        emotion: 'normal',
        ...AT_OFF,
        text: [
          'Пора в главное меню — отключайся от его компа.',
          'Всё, тут мы закончили. Отключайся от его компа — и в главное меню.',
          'Пора в главное меню, малышка. Жми „Отключиться“ — хватит у него гостить.',
        ],
      },
    ],
    waitFor: 'final:shown',
  },
  // 5. Плашка «СИСТЕМНЫЙ ДОСТУП»: пароль спрятан в коде страницы (дорожка из ## — только на этом шаге).
  // Вернулась на главный экран — музыка map (до самого заслона)
  {
    id: 'final-panel',
    mode: 'free',
    main: true,
    music: 'map',
    objective: 'F12 → Elements. Начни с самого верха — иди по моим ## вглубь',
    setup: onFinal({ decrypt: ACCEPTED, remote: ON_MAIN, final: { panel: true, hints: true } }),
    ...AT_FINAL,
    lines: [{
      emotion: 'sly',
      ...AT_FINAL,
      text: 'Пароля у нас нет... Давай по-простому: посмотрим код страницы. Жми F12 или правой кнопкой → „Просмотреть код“.',
    }],
    waitFor: 'final:password',
  },
  // 6. «ФИНАЛЬНЫЙ ВЗЛОМ»
  {
    id: 'final-hack',
    mode: 'free',
    music: 'map',
    objective: ['Ломаем... держись, малышка.', 'Тихо. Самое главное.'],
    setup: onFinal({ decrypt: ACCEPTED, remote: ON_MAIN, final: { panel: true, hack: 'running' } }),
    ...AT_FINAL,
    onEnter: play('final:play:hack'),
    waitFor: 'final:cracked',
  },
  // 7. За заслоном: письмо машинным кодом. Свой сценарий — modules/blackwall.js
  {
    id: 'blackwall',
    mode: 'free',
    music: 'blackwall', // на деле трек ведёт слой заслона: blackwall → letter с расшифровкой письма
    objective: 'Смотри, малышка.',
    setup: beyond('play'),
    onEnter: play('blackwall:play'),
    waitFor: 'blackwall:done',
  },
  // 8. Письмо на экране, Сэнди попрощалась, внизу — «Вернуться на главный экран»
  {
    id: 'the-end',
    mode: 'free',
    music: 'letter',
    objective: [
      'Сиди дома и жди курьера, малышка!',
      'Доставку тебе заказали — никуда не убегай, поняла?',
      'С 9 до 13, Бульбик. Не проспи курьера.',
    ],
    setup: beyond('done'),
    lines: [{ action: play('ch4:done') }],
    waitFor: 'blackwall:back',
  },
  // 9. Эндгейм: всё открыто, «ЗА ЗАСЛОН» — обратно к письму. Реакции — data/endgame.js
  endgameStep('endgame', FREE),
  // Повторное открытие игры после прохождения: «welcome back» — и сюда (ветка: в обычном порядке её нет)
  endgameStep('endgame-back', GREETING, { ending: true, branch: true }),
], { ...STAY, ...REMOTE });

export const story = [
  ...intro, ...tour, ...chapter1A, ...chapter1B, ...chapter1C, ...chapter2, ...chapter3, ...chapter3b, ...chapter3c,
  ...chapter3d, ...chapter4,
];

// Шаги, на которых нужна разведка / Химера
const RECON_STEPS = ['station-exploit', 'station-recon', 'scout-build', 'scout-4-misses'];
const CHIMERA_STEPS = ['station-config', 'builder-chimera', 'chimera-build', 'chimera-filled'];
const HONEYPOT_STEPS = ['honeypot', 'chimera-rebuild']; // ханипот: Химеру спалили, пересобираем
// Глава 4: Сэнди сама зовёт со стола на главный экран (отключиться — то, что нужно)
const NOT_ON_MAIN = story.map(({ id }) => id).filter((id) => !['readme-open', 'final-panel', 'final-hack'].includes(id));

// Полезла в конструктор до разведки
const NOT_NOW = {
  step: ['map-station', ...RECON_STEPS],
  emotion: 'normal',
  text: [
    'Нам сейчас не это. Сначала разведка.',
    'Куда полезла? Разведчик, малышка, разведчик.',
    'Красивое, да. Но потом. Сперва разведка.',
    'Рано для тяжёлой артиллерии. „Разведать“ на станции — вот что нам надо.',
  ],
};
const TOO_WEAK = {
  step: [...CHIMERA_STEPS, ...HONEYPOT_STEPS],
  emotion: 'sly',
  text: [
    'Слабовато. Нужно что-то помощнее — глянь Химеру.',
    'Этим только бабушкин тостер ломать. Химеру бери.',
    'Мелко плаваешь, малышка. Нам нужна Химера.',
    'Сесней от такого даже не чихнёт. Химера — вот это да.',
  ],
};

// Глава 2: открыла не тот раздел, когда нужен Брутфорс
const NOT_BRUTE = {
  step: 'brute-open',
  emotion: 'normal',
  ...atSection('brute'),
  text: [
    'Не то, малышка. Нам „Брутфорс“.',
    'Брутфорс, Бульбик. Чуть ниже.',
    'Мимо. Жми „Брутфорс“, вот он.',
  ],
};

// Глава 2: шаги после встречи с зашифрованной папкой
const BEFORE_BRUTE = ['brute-open', 'brute-form', 'brute-filled', 'brute-tried-rockyou', 'brute-tried-two'];
const CH3 = [...chapter3, ...chapter3b, ...chapter3c].map(({ id }) => id);
const AFTER_SCAN = ['dump-ready', 'decrypt-ready', 'decrypt-analyze', 'decrypt-key', 'notepad-open', 'gift-note', ...CH3,
  ...chapter3d.map(({ id }) => id), 'folder-key'];
// Глава 4: ключ уже у нас (мини-игра пройдена) — «неверный ключ» звучит по-другому
const KEY_KNOWN = ['key-done', 'folder-key'];
const KEY_UNKNOWN = story.map(({ id }) => id).filter((id) => !KEY_KNOWN.includes(id));
// Глава 4: папку и записку ждёт сюжет — на этих шагах реакции по названию молчат
const AFTER_VAULT = chapter4.map(({ id }) => id).filter((id) => !['folder-key', 'vault-open'].includes(id));
const AFTER_README = AFTER_VAULT.filter((id) => id !== 'vault-inside');

// Глава 3: до неё; до входа в Телеграм; вошли, а история ещё очищена
const BEFORE_CH3 = [...chapter1A, ...chapter1B, ...chapter1C, ...chapter2].map(({ id }) => id);
const TG_LOGGING = ['telegram-wait', 'telegram-login', 'tg-phone', 'phone-card', 'phone-hack', 'phone-forward',
  'tg-number', 'tg-code'];
// Глава 3, часть 2: до атаки девочек (вкладка «Телеграм» главного экрана ещё пустая)
const BEFORE_ATTACK = [...BEFORE_CH3, ...chapter3.map(({ id }) => id), 'key-loaded', 'key-decode'];
// Атака идёт: расшифровка прервана, «Расшифровать» — «не до этого»
const ATTACK = chapter3b.map(({ id }) => id).filter((id) => !BEFORE_ATTACK.includes(id) && id !== 'dox-done');
const TG_CLEARED = ['tg-cleared', 'cache-found', 'cache-loaded', 'cache-analyze', 'cache-restore-ask', 'cache-restore'];
const CACHE_LATER = {
  emotion: 'sly',
  ...AT_FILES,
  text: [
    'Кэш телеги... запомни, вдруг пригодится.',
    'Ого, кэш телеги. Запомни, где лежит, — вдруг пригодится.',
    'tdata, кэш... Пока не трогаем, но запомни.',
  ],
};

// Кэш телеги: до поисков cache.tdb (вошли в секретный аккаунт — ещё до); все шаги, кроме поисков; после восстановления
const BEFORE_CACHE = [...BEFORE_CH3, ...TG_LOGGING, 'tg-secret'];
const NOT_CLEARED = story.map(({ id }) => id).filter((id) => !TG_CLEARED.includes(id));
const AFTER_RESTORE = CH3.slice(CH3.indexOf(TG_CLEARED.at(-1)) + 1);
// Файл в кэше телеги: сам по себе — по имени, а пока ищем cache.tdb — подсказка на него
const cacheFile = (text, hint) => [
  { step: NOT_CLEARED, emotion: 'normal', ...AT_FILES, text },
  { step: TG_CLEARED, remind: 'tg-cleared', emotion: 'normal', ...AT_FILES, text: hint },
];
// Путь к кэшу (AppData → Telegram → tdata): «да-да, сюда» — только когда Сэнди уже сказала про AppData
const TO_CACHE = {
  step: TG_CLEARED, remind: 'tg-cleared', emotion: 'happy', ...AT_FILES,
};

// Реакции Сэнди на каждую девочку и её второй аккаунт — только когда игрок открыл её чат (tg:open:<girl|alt>:<id>):
// пока чат не открыт, Сэнди не знает, что там. queue — по очереди: текущую реплику не обрывают, ждут, пока она
// договорена (открыла один чат и тут же другой — сначала про первую, потом про вторую)
function girlReactions() {
  return Object.fromEntries(GIRLS.flatMap(({ id, sandy, alt }) => [
    [`tg:open:girl:${id}`, { ...sandy, queue: true }],
    [`tg:open:alt:${id}`, { ...alt.sandy, queue: true }],
  ]));
}

// Пришло первое сообщение девочки (tg:new:<girl|alt>:<id>): про содержание — ни слова, только нейтральное
// «ещё одна пишет», и то лишь если Сэнди сейчас молчит (idle)
const NEW_GIRL = {
  idle: true,
  emotion: 'sly',
  text: ['Ещё одна пишет...', 'О, ещё кто-то пишет...', 'Опять уведомление. Ещё одна?'],
};
const NEW_ALT = {
  idle: true,
  emotion: 'sly',
  text: ['Опять кто-то пишет...', 'Снова пишут. Ну-ну...', 'Ещё сообщение... Кто на этот раз?'],
};

// Фейковый ключ из заметки «ключи» в поле ключа дешифратора
const fakeKey = (text) => ({ emotion: 'sly', ...AT_KEY, text });

// Первое открытие панели настроек: Сэнди встаёт рядом с панелью. В эндгейме — та же реплика (data/endgame.js)
const SETTINGS_FIRST = {
  emotion: 'sly', ...spot('#settings-panel', 'left'), text: 'Тут можно меня ускорить. Но зачем?)',
};

// «Особые» пароли Гераньки: у каждого своя реакция Сэнди (sandy у пароля в data/geranka.js)
const gerankaSpecials = () => Object.fromEntries(SPECIAL.map(({ id, sandy }) => [`geranka:special:${id}`, sandy]));

// Реакции на события в режиме comment. Значение — реплика или массив (берётся случайная).
// step — реакция только на этом шаге; без step — всегда.
export const comments = {
  // Первое открытие панели настроек (раз и навсегда, settings.js)
  'settings:first': SETTINGS_FIRST,
  'tab:blocked:geranka': {
    remind: 'tour', // «я же сказала» — про экскурсию
    emotion: 'angry',
    text: [
      'Я же сказала — не трогай.',
      'Руки! Прочь! От гераньки!',
      'Бульбик, замок видишь? Он не для красоты.',
      'Ещё раз тыкнешь — обижусь. Минут на пять.',
      'Не-а. Сесней мне голову открутит, и тебе заодно.',
    ],
  },
  'tab:early:*': [
    {
      step: 'recon',
      emotion: 'normal',
      text: [
        'Рано. Сначала разведка.',
        'Не туда, малышка. Карта, нам нужна карта.',
        'Любопытная какая. Потом наиграешься, давай на карту.',
        'Стоп-стоп. Сперва карта, всё остальное — десерт.',
      ],
    },
    {
      step: 'folder-locked',
      emotion: 'normal',
      ...AT_BUILDER_TAB,
      text: [
        'Конструктор, малышка. Брутфорс там.',
        'Не туда. Нам в конструктор — за брутфорсом.',
        'Потом, потом. Сначала папку ломаем — конструктор.',
      ],
    },
  ],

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
  // Доксер-телефон: в главах 1–2 рано; в главе 3 «Взломать» работает (ждут шаги tg-phone и phone-card)
  'map:hack:doxphone': [
    {
      step: BEFORE_CH3,
      emotion: 'sly',
      text: [
        'Малышка, давай сначала разберёмся со станцией)',
        'Телефончик на сладкое. Сперва станция.',
        'Аппетит у тебя, уважаю. Но сначала станция.',
      ],
    },
    {
      step: ['telegram-wait', 'telegram-login'],
      emotion: 'sly',
      text: [
        'Телефон подождёт. Сначала глянем, что там в телеге.',
        'Не гони, малышка. Сперва телега — потом посмотрим, нужен ли он.',
        'Телефончик никуда не денется. Давай в телегу.',
      ],
    },
  ],
  // Станция: сборки Химеры ещё нет (первый раз отвечает шаг station-exploit)
  'map:hack:station': [
    {
      step: HONEYPOT_STEPS,
      emotion: 'angry',
      ...AT_BUILDER_TAB,
      text: [
        'Чем ломать? Химеру спалили. Собирай новую.',
        'Нечем, малышка, нашу зверушку спалили. В конструктор.',
        'Пусто. Ханипот сожрал Химеру — пересобирай.',
      ],
    },
    {
      step: RECON_STEPS,
      emotion: 'normal',
      ...AT_BUILDER_TAB,
      text: [
        'У нас ещё нет нужного эксплойта. Склепаем тут, в конструкторе, — но сперва „Разведать“.',
        'Нечем ломать, малышка. Эксплойт соберём вот тут — как только разведаем.',
        'Опять „Взломать“? Чем, тапком? Сначала „Разведать“, потом — сюда, в конструктор.',
        'Не, без эксплойта никак. Конструктор вот он, но сперва разведка.',
      ],
    },
    {
      step: ['station-look', ...CHIMERA_STEPS],
      emotion: 'normal',
      ...AT_BUILDER_TAB,
      text: [
        'У нас ещё нет нужного эксплойта — иди в конструктор.',
        'Чем ломать-то, малышка? Дуй в конструктор, соберём.',
        'Пусто, Бульбик. Эксплойты клепают вот тут — в конструкторе.',
        'Голыми руками его не взять. В конструктор, за Химерой.',
      ],
    },
  ],
  // Любое чужое устройство
  'map:hack:*': [
    { emotion: 'normal', text: 'Не трать время, пока сесней не заметил, что мы тут исполняем.' },
    { emotion: 'normal', text: 'Это не он. Не светись, нам ещё сеснея ломать.' },
    { emotion: 'normal', text: 'Чужие нам не нужны, у нас конкретная жертва.' },
    { emotion: 'angry', text: 'Бульбик, фокус! Чем дольше тут торчим, тем быстрее сесней спалит.' },
    { emotion: 'sly', text: 'Не, этот скучный. Ищи сеснея.' },
    { emotion: 'sly', text: 'Мимо, малышка. Сесней себя замазал, ищи красную кашу.' },
  ],

  // «Разведать» ещё раз (в первый раз то же говорит шаг scout-build)
  'map:recon:station': { step: ['scout-build', 'scout-4-misses'], ...FILL_SCOUT },

  // Не тот раздел конструктора
  'builder:open:rootkit': [NOT_NOW, TOO_WEAK, NOT_BRUTE],
  'builder:open:rat': [NOT_NOW, TOO_WEAK, NOT_BRUTE],
  'builder:open:trojan': [NOT_NOW, TOO_WEAK, NOT_BRUTE],
  'builder:open:chimera': [NOT_NOW, NOT_BRUTE],
  'builder:open:brute': [],
  'builder:open:*': NOT_NOW,

  // Разведчик: неверный порт, по числу ошибок
  'scout:miss:1': {
    emotion: 'normal',
    ...AT_SCOUT,
    text: [
      'Мимо. Разведчик не прижился, пробуй другой.',
      'Не-а, дверь закрыта. Ничего, малышка, давай следующий.',
      'Отшили малого. Бывает, тыкай дальше.',
    ],
  },
  'scout:miss:2': {
    emotion: 'sly',
    ...AT_SCOUT,
    text: [
      'Опять мимо. Сесней не так прост.',
      'И тут облом. Ну и кто так порты прячет, а?',
      'Снова нет. Хитрит, зараза.',
    ],
  },
  'scout:miss:3': {
    emotion: 'normal',
    ...AT_SCOUT,
    text: [
      'Бульбик, мы так до утра будем...',
      'Третий мимо. Ставлю чайник, это надолго.',
      'Да сколько ж их у него... Не сдавайся, малышка.',
    ],
  },
  'scout:miss:4': {
    emotion: 'angry',
    ...AT_SCOUT,
    text: [
      'Ещё один промах — и я сама полезу.',
      'Всё, сесней, ты меня разозлил. Держите меня четверо.',
      'Так. Ещё мимо — и я вырву ему роутер с корнем.',
    ],
  },
  'scout:miss:5': {
    emotion: 'sly',
    ...AT_SCOUT,
    text: [
      'Всё, не мучайся: 2211. Нестандартный порт, хитрый жук.',
      'Ладно, подсмотрела: 2211. Ну ты и жук, сесней.',
      'Жми 2211, малышка. Других-то и не осталось, хи.',
    ],
  },
  // …и верный: с первой попытки / не с первой
  'scout:inside:first': {
    emotion: 'shock',
    ...AT_SCOUT,
    text: [
      'С первого раза?! Сесней бы гордился.',
      'Чего-о? С первой попытки? Ты точно человек?',
      'Вот так сразу?! Малышка, ты ведьма.',
    ],
  },
  'scout:inside:later': {
    emotion: 'happy',
    ...AT_SCOUT,
    text: [
      'Есть! Разведчик внутри.',
      'Пролез! Умничка, малышка, так держать.',
      'Во-от, дожали! Малой внутри.',
    ],
  },

  // Химера. {name} — название, которое ввёл игрок
  // Впервые дошла до поля уязвимости — Сэнди сама подталкивает к приманке (ханипот). Её идея, потом признает
  'builder:chimera:vuln': {
    step: ['chimera-build', 'chimera-filled'],
    emotion: 'sly',
    ...AT_VULN,
    text: [
      'О, пароль от вайфая в документах? Изи, бери его!',
      'Смотри-ка: пароль от вайфая прямо в документах. Изи. Бери его, малышка!',
      'Вайфай в wifi.txt? Сесней, ну ты и лопух. Бери его, это изи!',
    ],
  },
  'builder:chimera:name': {
    emotion: 'happy',
    text: [
      '„{name}“? Сесней будет в ужасе. Мне нравится.',
      '„{name}“... Ха! Я бы такое на майку набила.',
      '„{name}“. Звучит как проблема для сеснея. Беру.',
      'Ну привет, „{name}“. Кусь его за меня.',
    ],
  },
  // Функции ещё неактивны: до «Полного фарша»
  'builder:chimera:parts:locked': {
    emotion: 'sly',
    ...AT_FULL,
    text: [
      'Не мелочись, буяним по полной.',
      'По одной? Фу. „Полный фарш“, малышка, вот кнопка.',
      'Чего клюёшь по зёрнышку? Жми „Полный фарш“.',
      'Мелочиться будем на пенсии. Полный фарш — и погнали.',
    ],
  },
  'builder:chimera:uncheck': {
    emotion: 'angry',
    ...AT_FULL,
    text: [
      'Ты что, апупела? Мы ему щас по полной покажем, выбирай всё.',
      'А ну верни! Экономить на сеснее? Никогда.',
      'Не-не-не, галочку на место. Берём всё, малышка.',
      'Жалеешь его? Он бы нас не пожалел. Всё включаем.',
    ],
  },
  // «Собрать» с ошибками в цели: конфиг станции откреплён / не откреплён
  'builder:chimera:wrong:pinned': {
    emotion: 'sly',
    ...AT_PINNED,
    text: [
      'Сесней не такой, глянь в конфиг ещё раз.',
      'Конфиг же перед носом. Списывай, малышка, это не экзамен.',
      'Не-а, красное не сходится. Сверь с конфигом, буковка к буковке.',
      'Почти, Бульбик. Красное поправь — и взлетит.',
    ],
  },
  'builder:chimera:wrong:loose': {
    emotion: 'sly',
    ...AT_RUN,
    text: [
      'Открепи конфиг булавкой — будет перед глазами.',
      'Открепи конфиг и списывай, малышка, это не экзамен.',
      'По памяти шпаришь? На карте у станции булавка — жми, и конфиг с тобой.',
      'Не угадала. Булавку на карточке видишь? Открепи конфиг и тащи сюда.',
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

  // ---------- Глава 2: стол сеснея ----------

  // Клик по Сэнди, когда шаг на столе, а стол свёрнут / отключён
  'remote:astray:mini': {
    emotion: 'normal',
    ...AT_PILL,
    text: [
      'Стол сеснея свернула? Разверни — плашка вот тут.',
      'Нам на стол сеснея, малышка. Жми плашку.',
      'Вернись на стол — вот тут развернёшь.',
      'Куда убежала? Стол сеснея — вот он, свёрнутый.',
    ],
  },
  'remote:astray:off': {
    emotion: 'normal',
    ...AT_MAP_TAB,
    text: [
      'Отключилась от сеснея? Карта → станция → „Войти“, и мы снова там.',
      'Нам обратно к нему на стол. Сетевая карта, станция, „Войти“.',
      'Вернёмся через карту, малышка: доксер-станция, кнопка „Войти“.',
    ],
  },
  // Отключилась от стола и вернулась
  // Отключилась — дорога назад через карту. Глава 4, главный экран: туда её Сэнди сама и отправила — молчит
  'remote:disconnect': {
    step: NOT_ON_MAIN,
    emotion: 'normal',
    ...AT_MAP_TAB,
    text: [
      'Отключилась? Ничего, всё на месте. Вернёмся через карту: станция → „Войти“.',
      'Вышли тихонько. Обратно — с карты, кнопкой „Войти“ у станции.',
      'Ушли по-английски. Захочешь назад — карта, станция, „Войти“.',
    ],
  },
  'remote:reconnect': {
    emotion: 'sly',
    text: ['Снова у него дома. Продолжаем.', 'Мы снова тут, малышка.', 'Вернулись. Сесней и не заметил.'],
  },
  // «Пуск» на панели задач — он для красоты
  'remote:start': {
    emotion: 'sly',
    text: [
      'Пуск? Там ничего интересного, я уже смотрела.',
      'Не тыкай, малышка: меню само открылось — сесней заподозрит.',
      'Всё нужное — на панели. Пуск оставь в покое.',
    ],
  },
  // Блокнот раньше шага «пошарь в блокноте»: читать можно, но Сэнди зовёт к Проводнику
  'remote:open:notepad': {
    step: BEFORE_NOTEPAD,
    emotion: 'sly',
    ...AT_EXPLORER,
    text: [
      'Сразу в заметки? Шпионка) Ладно, но вообще я бы начала с проводника.',
      'Блокнот потом, малышка. Сначала глянем, что у него в папках.',
    ],
  },
  'remote:blocked:telegram': {
    emotion: 'normal',
    text: [
      'Погоди, сначала тут разберёмся.',
      'Телега потом. Сначала тут разберёмся.',
      'Не-не, туда ещё рано. Тут сперва разберёмся.',
      'Терпение, малышка. До телеги доберёмся.',
    ],
  },

  // Проводник. ПРАВИЛО: у каждой папки и каждого файла — своя реакция, по его названию (2–3 варианта)
  // Папки (remote:folder:<id>, только когда игрок перешёл сам). Домой ходят постоянно — там тишина
  'remote:folder:root': [],
  'remote:folder:games': {
    emotion: 'sly',
    text: [
      'Игротека сеснея. Посмотрим, во что он залипает.',
      'Папка „Игры“ — ну конечно, на почётном месте.',
      'О, игрушки. Только не залипни, малышка.',
    ],
  },
  'remote:folder:photos': {
    emotion: 'happy',
    text: [
      'Фоточки! Ну-ка, что он тут наснимал.',
      'Папка „Фото“. Щас узнаем все его секретики.',
      'Фото... Интересно, ты тут есть?',
    ],
  },
  'remote:folder:videos': {
    emotion: 'sly',
    text: [
      'Видосики. Надеюсь, без кринжа.',
      'Посмотрим, что сесней смотрит по ночам.',
      'Папка „Видео“. Попкорн не взяли, жаль.',
    ],
  },
  'remote:folder:downloads': {
    emotion: 'sly',
    text: [
      'Загрузки. Главная помойка любого компа.',
      'Ну-ка, что он тут накачал.',
      'В загрузках всегда всё самое стыдное. Смотри.',
    ],
  },
  'remote:folder:documents': {
    emotion: 'normal',
    text: [
      'Документы. Звучит скучно, но вдруг проговорился.',
      'Бумажки сеснея. Читаем всё, малышка.',
      'Документики. Давай, сесней, спались где-нибудь.',
    ],
  },
  // Путь к кэшу телеги: пока его ищем (TG_CLEARED) — Сэнди ведёт дальше по папкам
  'remote:folder:appdata': [
    {
      step: NOT_CLEARED,
      emotion: 'sly',
      ...AT_FILES,
      text: ['AppData. Нормальные люди сюда не лезут. Мы — лезем.', 'Системная папка. Тут программы прячут свои секретики.'],
    },
    { ...TO_CACHE, text: ['Да-да, сюда. Дальше — Telegram.', 'Тепло! Теперь в Telegram.'] },
  ],
  'remote:folder:telegram': [
    {
      step: NOT_CLEARED,
      emotion: 'sly',
      ...AT_FILES,
      text: ['Папка телеги. Сесней и тут наследил.', 'Telegram... Ну-ка, что он тут хранит.'],
    },
    { ...TO_CACHE, text: ['Горячо. Теперь tdata.', 'Дальше — tdata, малышка.'] },
  ],
  'remote:folder:tdata': [
    {
      step: NOT_CLEARED,
      emotion: 'sly',
      ...AT_FILES,
      text: ['tdata — тут телега хранит всё самое вкусное.', 'tdata... Запомни это место, малышка.'],
    },
    { ...TO_CACHE, text: ['Почти! Внутри — cache.', 'Ещё чуть-чуть: папка cache.'] },
  ],
  // Саму папку cache на шагах TG_CLEARED ждёт сюжет — там реакции нет
  'remote:folder:cache': [
    { step: BEFORE_CACHE, ...CACHE_LATER },
    {
      step: AFTER_RESTORE,
      emotion: 'normal',
      ...AT_FILES,
      text: ['Кэш телеги. Всё, что было, мы из него уже вытащили.', 'Тут уже всё выжато, малышка.'],
    },
  ],

  // Игры
  'remote:game:sims3': {
    emotion: 'sly',
    text: [
      'Sims 3. Классика. Но играть не время, малышка.',
      'Третьи симки — уважаю. Потом, Бульбик, потом.',
      'Сесней строит домики в Sims 3, пока мы ломаем его дом. Красота.',
    ],
  },
  'remote:game:sims4': {
    emotion: 'sly',
    text: [
      'Ещё и Sims 4? Он что, коллекционер симок?',
      'Четвёртые симки. Запустишь — и я тебя час не увижу.',
      'Sims 4. Не время строить домики, малышка.',
    ],
  },
  'remote:game:minecraft': {
    emotion: 'sly',
    text: [
      'Minecraft. Кубики подождут, малышка.',
      'Майн? Только не копай вниз — у нас дела.',
      'Майнкрафт. Поставишь блок — и мы тут до утра.',
    ],
  },
  'remote:game:winx': {
    emotion: 'shock',
    text: [
      'Клуб Винкс?! Сесней, я тебя не узнаю. Но уважаю.',
      'Винкс... Я бы зарубилась. Но не сейчас, малышка.',
      'Феечки у сеснея на компе. Это мы запомним.',
    ],
  },
  'remote:game:steam': {
    emotion: 'sly',
    text: [
      'Steam. Сколько ж он туда денег слил...',
      'Стим не трогай — там одни недоигранные.',
      'Steam. Не время играть, малышка.',
    ],
  },

  // Фото: ни одно не открывается. Первая попытка — общая реакция (shock → sly, next — продолжение), дальше — по имени
  'remote:image:first': {
    emotion: 'shock',
    text: 'Так, тут явно что-то про подарок...',
    next: { emotion: 'sly', text: 'Но всё потёрто. Ладно, запомним.' },
  },
  'remote:image:gift-idea': {
    emotion: 'shock',
    text: ['Чтоо? „gift“? Подарок?.. Странно, но ладно.', 'gift_idea... Идея подарка? И, конечно, не открывается.'],
  },
  'remote:image:gift-ref': {
    emotion: 'sly',
    text: ['Референс подарка?! Хм. Не открывается, жук всё потёр.', 'Референс... для подарка? Повреждён. Ну конечно.'],
  },
  'remote:image:gift-2211': {
    emotion: 'sly',
    text: [
      '22.11... это же твой день рождения. Подозрительно.',
      'IMG_gift_2211. Двадцать второе одиннадцатого, малышка. Совпадение? Не думаю.',
    ],
  },
  'remote:image:gift-final': {
    emotion: 'sly',
    text: ['„final_FINAL“. Узнаю сеснея.', 'gift_final_FINAL. Финальнее некуда. И тоже битый.'],
  },
  'remote:image:gift-v2': {
    emotion: 'sly',
    text: ['„Точно последний“. Ага, конечно.', '„v2, точно последний“. Значит, будет и v3.'],
  },

  // Видео
  'remote:video:tutorial': {
    emotion: 'sly',
    text: [
      'Хакер за пять минут? Я училась целых пять. Часов.',
      '„Как стать хакером за 5 минут“. Сесней, ты бы хоть досмотрел.',
      'Пять минут, ага. Мы и без видоса справились, малышка.',
    ],
  },
  'remote:video:lambs': {
    emotion: 'shock',
    text: [
      'Барашки и телята. Сесней, ты что, фермер в душе?',
      'Вот чем он занимается вместо учёбы.',
      'Подборка барашков. Ладно, это мило. Но потом.',
    ],
  },
  'remote:video:record': {
    emotion: 'sly',
    text: [
      'Запись экрана в 23:59? Что он там такого записывал...',
      'Запись экрана от 19 августа. Сесней стримит сам себе?',
      'Записал экран и спрятал в видосы. Подозрительно, но не наше.',
    ],
  },

  // Загрузки (export.json и header.dump — ниже, у них подсказки по сюжету)
  'remote:download:paranoia': {
    emotion: 'sly',
    text: [
      'Не помогло, судя по всему.',
      '„Как перестать быть параноиком“. Скачал. Не читал. Видно.',
      'Сесней, это надо было читать, а не качать.',
    ],
  },
  'remote:download:essay': {
    emotion: 'sly',
    text: [
      '„ФИНАЛ_точно_финал_2“... Значит, был и первый точно финал.',
      'Реферат в четыре утра. Узнаю студента.',
      'У него вся жизнь в версиях: финал, точно финал, точно финал 2.',
    ],
  },
  'remote:download:mods': {
    emotion: 'sly',
    text: [
      'Моды на майн. Третья копия — первые две, видимо, не взлетели.',
      'minecraft_mods_(3). Качал, пока не заработало, да?',
      'Моды для майна. Двести мегов кубиков.',
    ],
  },
  'remote:download:hide': {
    emotion: 'shock',
    text: [
      'Так вот где он этому научился!',
      '„100 способов спрятать файл“. Видимо, прочитал все сто.',
      'Вот откуда у него эта паранойя с папками.',
    ],
  },
  'remote:download:cat-gif': {
    emotion: 'happy',
    text: [
      'Котик в кепке. Ну всё, сесней официально мягкий.',
      'Это лучший файл на этом компе.',
      'Котик. В кепке. Сохраню себе, не обижайся, сесней.',
    ],
  },
  'remote:download:installer': {
    emotion: 'angry',
    text: [
      '„Не вирус, честно“. Классика. Не трогай!',
      'setup_ne_virus_chestno.exe. Честно-честно. Не запускай!',
      'Если файл клянётся, что он не вирус, — он вирус. Мимо.',
    ],
  },

  // Документы
  'remote:doc:todo': {
    emotion: 'sly',
    ...AT_DOC_TEXT,
    text: [
      '„Спрятать папку получше“? Поздно, мы уже тут.',
      'todo.txt. „НЕ забыть про 22.11“... Интересно, что у нас двадцать второго.',
      'Список дел сеснея. „Выспаться“ — это он оптимист.',
    ],
  },
  'remote:doc:passwords': {
    emotion: 'sly',
    ...AT_DOC_TEXT,
    text: [
      'Хоть тут не дурак. Почти.',
      '„Пароли_НЕ_ОТКРЫВАТЬ“. Конечно открыли. Пусто.',
      'Файл „пароли“ без паролей. Тролль.',
    ],
  },

  // Кэш телеги (AppData/Telegram/tdata/cache). Пока ищем cache.tdb (TG_CLEARED) — остальные файлы ведут к нему
  'remote:cache:map0': cacheFile(
    ['map0. Служебная карта кэша, скукота.', 'map0 — оглавление кэша. Само по себе ничего не скажет.'],
    ['map0 — служебка. Нам cache.tdb.', 'Это карта кэша, а не кэш. Ищи cache.tdb.'],
  ),
  'remote:cache:map1': cacheFile(
    ['map1. Как map0, только с единичкой. Мимо.', 'Ещё одна карта кэша. Скукота.'],
    ['map1 — тоже служебка. Нам cache.tdb.', 'Не то, малышка. cache.tdb ищи.'],
  ),
  'remote:cache:media': cacheFile(
    ['media_cache — картинки и стикеры из телеги. Котики, небось.', 'Кэш медиа. Стикеры сеснея, ничего секретного.'],
    ['Медиа — это стикеры. Нам cache.tdb.', 'Картинки не нужны. Нам cache.tdb, малышка.'],
  ),
  'remote:cache:cache-0': cacheFile(
    ['cache_0001.bin. Бинарная каша, руками не прочитать.', 'Сырые байты. Без ключа — просто мусор.'],
    ['Бинарник — не то. Нам cache.tdb.', 'cache_0001 — сырая каша. Ищи cache.tdb.'],
  ),
  'remote:cache:cache-1': cacheFile(
    ['cache_0002.bin. Такая же каша, как первая.', 'И второй бинарник. Мимо.'],
    ['И этот бинарник не то. Нам cache.tdb.', 'Мимо, малышка. cache.tdb ищи.'],
  ),
  // cache.tdb: до входа в Телеграм — просто кэш, после — в дешифратор, после восстановления — отработал
  'remote:tdb:tdb': [
    {
      step: BEFORE_CACHE,
      emotion: 'sly',
      ...AT_FILES,
      text: [
        'cache.tdb... база кэша телеги. Запомни, вдруг пригодится.',
        'cache.tdb. Пока не трогаем, но место запомни.',
        'Ого, cache.tdb. Чую, он нам ещё пригодится.',
      ],
    },
    {
      step: TG_CLEARED,
      emotion: 'happy',
      ...AT_FILES,
      text: [
        'Его — в дешифратор! Мышкой на вкладку или кнопкой сверху.',
        'Вот он, cache.tdb. Тащи на „Дешифратор“, малышка.',
        'Да-да, этот. В дешифратор его.',
      ],
    },
    {
      step: AFTER_RESTORE,
      emotion: 'normal',
      ...AT_FILES,
      text: ['cache.tdb мы уже выпотрошили. Всё — в телеге.', 'Этот кэш своё отработал, малышка.'],
    },
  ],
  // Ханипот срабатывал — теперь понятно, откуда приманка (флаг honeypotTriggered в сохранении)
  'remote:doc:wifi': [
    {
      when: () => Boolean(loadState().honeypotTriggered),
      emotion: 'sly',
      ...AT_DOC_TEXT,
      text: [
        'А вот и наш вайфай... Теперь понятно, почему нас развели. Приманка, жук.',
        'Вот он, вайфай-приманка. Пароля тут и не было — нас просто развели. Жук.',
        'А вот и вайфай... Ясно, на что он нас поймал. Приманка, жук.',
      ],
    },
    {
      when: () => !loadState().honeypotTriggered,
      emotion: 'happy',
      ...AT_DOC_TEXT,
      text: 'Блокнот на рабочем столе... Сесней, ты гений.',
    },
  ],
  'remote:dump:header': {
    emotion: 'normal',
    ...AT_FILES,
    text: [
      'Тащи его мышкой на вкладку „Дешифратор“. Или жми кнопку сверху.',
      'Его — в дешифратор. Перетащи на вкладку, малышка.',
      'Это заголовок папки. Дешифратору он понравится.',
    ],
  },
  // Зашифрованная папка ещё раз (в первый раз отвечает шаг folder-locked)
  'remote:open:locked': [
    {
      step: BEFORE_BRUTE,
      emotion: 'normal',
      text: ['Брутфорс в конструкторе, малышка. Там и сломаем.', 'Сама не откроется. Конструктор, брутфорс.'],
    },
    {
      step: 'brute-failed',
      remind: 'brute-failed',
      emotion: 'sly',
      ...AT_REMOTE_SCAN,
      text: ['Жми „Сканировать“, малышка.', 'Не пароль, говорю ж. Сканируй.', '„Сканировать“ — вот она.'],
    },
    {
      step: AFTER_SCAN,
      emotion: 'normal',
      text: ['Без ключа не откроется.', 'Заперто. Ключ ищем, Бульбик.', 'Нужен ключ, малышка. Не дёргай.'],
    },
  ],

  // Блокнот
  'remote:note:keys': {
    emotion: 'sly',
    ...AT_NOTE_TEXT,
    text: [
      '„Ключи“. Серьёзно? Ну попробуй, вбей в дешифратор.',
      'Заметка „ключи“... Сесней, ну ты и... Попробуй, малышка.',
      'Целая заметка ключей. Подозрительно щедро. Пробуй.',
    ],
  },
  'remote:note:gift': [],
  // «Кого бояться»: все семь пунктов — Бульбик под разными прозвищами, Аджика тоже (текст заметки — автора, data/notes.js)
  'remote:note:fear': {
    emotion: 'sly',
    ...AT_NOTE_TEXT,
    text: [
      'Подожди... тут же весь список — это ты. Сесней боится только одного человека, малышка)',
      'Аджика, Император, Комиссар... У тебя больше титулов, чем у королевы',
      'Семь пунктов, и все — ты. Правильно боится, я бы тоже боялась',
      'Император Бульбик. Комиссар Бульбик. Уважаю, малышка.',
    ],
  },
  'remote:note:*': {
    emotion: 'normal',
    ...AT_NOTE_TEXT,
    text: ['Скукота. Дальше.', 'Ничего интересного. Листай.', 'Мило. Но ключа тут нет.'],
  },

  // Конструктор: Брутфорс
  'builder:locked:brute': {
    emotion: 'normal',
    text: ['Рано.', 'Рано, малышка. Ещё не время.', 'Не-а. Брутфорс — потом.', 'Рано. Всему своё время.'],
  },
  // Прогон провалился, а потоков меньше 64 (один раз)
  'builder:brute:threads': {
    emotion: 'sly',
    ...AT_THREADS,
    text: [
      'Ты чего на минималках? Выкрути потоки на всю, пусть комп сеснея попотеет.',
      'Это что за черепашьи скорости? Потоки на максимум, малышка.',
      'На полшишечки не ломают. Ползунок вправо до упора — и пусть его комп попотеет.',
    ],
  },
  // Следующий словарь: <провалился>-<следующий>. {failed}, {next} — названия
  'builder:brute:next:rockyou-sesnei': {
    emotion: 'sly',
    ...AT_DICTS,
    text: [
      'rockyou пустой — давай мой словарь, я его из сеснея собрала.',
      'В rockyou его нет. Не банальный, значит. Бери мой словарь — там всё про него.',
      'Мимо популярного. Давай мой словарь, я на него полночи угрохала.',
    ],
  },
  'builder:brute:next:sesnei-all': {
    emotion: 'shock',
    ...AT_DICTS,
    text: [
      'Даже мой словарь не взял?! Ладно... остался полный перебор.',
      'Мой словарь — и мимо?! Ну всё, сесней, сам напросился. Полный перебор.',
      'Не может быть, я ж всё про него собрала! Ладно... остался полный перебор.',
    ],
  },
  'builder:brute:next:rockyou-all': {
    emotion: 'shock',
    ...AT_DICTS,
    text: [
      'И rockyou пустой?! Ладно... остался полный перебор.',
      'Два словаря мимо. Ну, сесней... Остался полный перебор.',
    ],
  },
  'builder:brute:next:sesnei-rockyou': {
    emotion: 'shock',
    ...AT_DICTS,
    text: [
      'Мой словарь не взял?! Ну давай rockyou — вдруг он банальнее, чем кажется.',
      'Хм, мимо. Попробуй rockyou: вдруг у него „qwerty“, ха.',
    ],
  },
  'builder:brute:next:*': {
    emotion: 'sly',
    ...AT_DICTS,
    text: [
      'Полный перебор — это до пенсии. Давай „{next}“.',
      'Ещё не пробовали „{next}“. Жми его, малышка.',
    ],
  },
  // Полный перебор: Сэнди сама жмёт «Стоп»
  'builder:brute:stop': {
    emotion: 'angry',
    ...AT_STOP,
    text: [
      'Не, ну мы так до его следующего дня рождения сидеть будем.',
      'Три года?! Я столько не проживу. Стоп.',
      'Стоп-стоп. Сесней успеет состариться, а мы — нет.',
    ],
  },
  // Все словари уже пусты, а она запускает ещё
  'builder:brute:again': {
    remind: 'brute-failed', // «говорю же, сканируй» — только когда Сэнди уже договорила про скан
    emotion: 'normal',
    ...AT_REMOTE_SCAN,
    text: [
      'Да не пароль там, говорю же. Сканируй папку.',
      'Пусто и будет пусто. Разверни стол — и „Сканировать“.',
      'Хватит молотить, малышка. Папку сканируем.',
    ],
  },
  'builder:brute:threads:max': {
    emotion: 'happy',
    text: [
      'Все ядра? Уважаю. У сеснея вентиляторы взлетят.',
      'Шестьдесят четыре потока. Жёстко, мне нравится.',
      'На всю катушку! Вот это по-нашему.',
    ],
  },

  // Дешифратор: ключ
  'decrypt:key:wrong': [
    {
      step: KEY_UNKNOWN,
      emotion: 'normal',
      ...AT_KEY,
      text: [
        'Неверный. Наугад его не подберёшь.',
        'Мимо. Ключ где-то лежит, ищи.',
        'Не-а. Сесней не настолько прост.',
        'Неверный ключ. Его надо найти, а не угадать.',
      ],
    },
    // Глава 4: ключ у нас — его просто испортили в поле
    {
      step: KEY_KNOWN,
      emotion: 'sly',
      ...AT_KEY,
      text: [
        'Не тот. Ключ же у нас — верни его в поле, как был.',
        'Мимо. Мы его только что добыли, малышка, — вставь целиком.',
        'Не-а. Скопируй ключ из key.enc и вставь без самодеятельности.',
        'Это не он. Жми „Применить к папке“ в key.enc — я сама впишу.',
      ],
    },
  ],
  // Ключ из заметки «ключи» (data/notes.js): у каждого своя реакция — decrypt:key:fake:<ключ>.
  // Новый ключ в заметке без своей реакции — общая (decrypt:key:fake:*)
  'decrypt:key:fake:C00K-1E5A-FE00-0001': fakeKey([
    'Сейф? У сеснея? Что он там хранит, печеньки?',
    'C00KIE, ну конечно. Сейф с печеньками. Мило, но мимо.',
  ]),
  'decrypt:key:fake:GARA-GE00-N0PE-0000': fakeKey([
    'Ключ от несуществующего гаража. Логично',
    'Гаража нет, а ключ есть. Сесней, ты философ.',
  ]),
  'decrypt:key:fake:1234-5678-9ABC-DEF0': fakeKey([
    '„От всего на свете“, а от папки — нет. Мимо',
    'От всего на свете, ага. Кроме того, что нам надо.',
  ]),
  'decrypt:key:fake:QWER-TYUI-ASDF-ZXCV': fakeKey([
    'Он просто провёл пальцем по клавиатуре',
    'QWERTY... „Запасной от запасного“. Сесней, ну ты и халтурщик.',
  ]),
  'decrypt:key:fake:L0VE-L0VE-L0VE-L0VE': fakeKey([
    'От сердечка... мило. Но не то, малышка',
    'Сплошная любовь. Папке, увы, не нравится.',
  ]),
  'decrypt:key:fake:*': fakeKey([
    'Ты правда думала, что он хранит ключ в заметке „ключи“? Хотя... это же сесней.',
    'Ключ из заметки „ключи“. Логично. Но нет.',
    'Ха. Это было бы слишком просто даже для сеснея.',
  ]),

  // ---------- Глава 3: Телеграм и доксер-телефон ----------

  // Вход: не тот номер / код ушёл сеснею (переадресации нет) / не тот код
  'tg:phone:wrong': {
    emotion: 'normal',
    text: [
      'Не тот номер. Глянь конфиг доксер-телефона.',
      'Мимо, малышка. Номер — в карточке доксер-телефона на карте.',
      'Это чей вообще номер? Сверь с конфигом телефона.',
      'Не-а. Его номер в конфиге доксер-телефона, списывай.',
    ],
  },
  'tg:code:lost': {
    emotion: 'angry',
    ...AT_MAP_TAB,
    text: [
      'Код ушёл сеснею на телефон. Сначала переадресация!',
      'Блин, код улетел ему на телефон! Сначала переадресация, малышка.',
      'Стоп! Без переадресации код уходит прямо сеснею. Включи её на карте.',
      'Он же сейчас SMS увидит! Переадресацию сначала, Бульбик.',
    ],
  },
  'tg:code:wrong': {
    emotion: 'normal',
    ...AT_TG_CODE,
    text: [
      'Не тот код. Глянь уведомление или карточку телефона.',
      'Мимо. Код — в истории SMS у доксер-телефона.',
      'Цифры перепутала, малышка. Сверь с SMS.',
      'Не-а. Свежий код — последний в истории SMS.',
    ],
  },
  // Новый код (попросила ещё раз). {code} — сам код
  'phone:sms': {
    step: 'tg-code',
    emotion: 'happy',
    ...AT_TG_CODE,
    text: ['Свежий код: {code}. Вбивай.', 'Ещё один прилетел — {code}.', 'Новый код, {code}. Старый уже не годится.'],
  },
  'phone:forward:off': {
    step: ['tg-number', 'tg-code'],
    emotion: 'angry',
    ...AT_FORWARD,
    text: [
      'Эй, зачем выключила? Код уйдёт сеснею!',
      'Не-не-не, переадресацию на место! Иначе спалимся.',
      'Выключила?! Он же SMS увидит. Включай обратно.',
    ],
  },
  'phone:forward:on': {
    step: ['tg-number', 'tg-code'],
    emotion: 'happy',
    text: ['Во, так-то лучше.', 'Вот, другое дело.', 'Умничка. Теперь всё прилетит нам.'],
  },
  // История ещё очищена — в любом чате пусто. «Говорю же — кэш» — только когда цепочка tg-cleared договорена
  // («Почистил, жук.» → «…помнишь AppData?»); до этого переключение чатов её не перебивает
  'tg:chat': {
    step: TG_CLEARED,
    remind: 'tg-cleared',
    emotion: 'sly',
    text: [
      'Тоже пусто. Везде подчистил, параноик.',
      'И тут пусто. Говорю же — кэш, малышка.',
      'Пусто-пусто. Кэш в AppData, помнишь?',
    ],
  },
  // Клик по битому куску или сообщению
  'tg:broken': {
    emotion: 'normal',
    text: [
      'Не восстановилось. Кэш побит, сорян.',
      'Тут всё в труху, малышка. Кэш побит.',
      'Сесней хорошо потёр — этот кусок не вытащить.',
      'Битое. Даже я не вытяну, прости.',
    ],
  },
  // Клик по медиа, которое кэш не вытянул
  'tg:media': {
    emotion: 'normal',
    text: [
      'Медиа кэш не вытянул, сорян.',
      'Картинки и голосовые кэш не держит. Сорян, малышка.',
      'Медиа в труху. Кэш только текст сохранил.',
      'Не откроется — кэш медиа не вытянул. Сорян.',
    ],
  },
  // «Расшифровать» ключ: пока идёт атака девочек — не до этого; после докса — сначала геранька; после неё —
  // шаг key-again ждёт как раз это, дальше мини-игра (часть 4)
  'decrypt:decode:key': [
    {
      step: ATTACK,
      emotion: 'angry',
      text: [
        'Не до этого! Сначала крысы.',
        'Ключ подождёт. Сначала крысы, малышка.',
        'Какое „Расшифровать“?! Тут крысы к сеснею лезут.',
        'Потом, потом! Сначала разберёмся с этими.',
      ],
    },
    {
      step: ['dox-done', 'geranka-open', 'geranka-lock', 'geranka-targets', 'geranka-arm', 'geranka-launch'],
      emotion: 'sly',
      text: [
        'Погоди, малышка. Ключ никуда не денется — сначала геранька.',
        'Ключ потом. Сперва гераньку им на голову.',
        'Не-не, сначала геранька. Ключ подождёт.',
      ],
    },
  ],
  // История восстановлена, а стола не видно — сцена ждёт, пока игрок развернёт его сам
  'tg:restore:wait': {
    emotion: 'happy',
    ...AT_PILL,
    text: [
      'Восстановила! Разверни стол — глянь, что вернулось.',
      'Есть! Переписки вернулись. Разворачивай стол, малышка.',
      'Готово. Жми на плашку — посмотрим, с кем он шепчется.',
    ],
  },

  // ---------- Глава 3, часть 2: девочки, снос, докс ----------

  // Вкладка «Телеграм» главного экрана до атаки — там пусто
  'tab:open:telegram': {
    step: BEFORE_ATTACK,
    emotion: 'sly',
    text: [
      'Это наша тяжёлая артиллерия по телеге. Пока не нужна.',
      'Снос, докс... Ух. Но пока не время, малышка.',
      'Тут пока тихо. Пригодится — скажу.',
    ],
  },
  // ---------- Глава 3, часть 3: Геранька ----------

  // Пароль: пусто / «особый» / любой другой неверный
  'geranka:empty': {
    emotion: 'normal',
    text: ['Ты хоть что-нибудь введи, малышка.', 'Пустым паролем только сеснея смешить.', 'Пусто. Так не откроется.'],
  },
  ...gerankaSpecials(),
  'geranka:wrong': {
    emotion: 'sly',
    text: [
      'Не-а. Думай, малышка, думай.',
      'Мимо. Что сеснею дороже всего, а?',
      'Не то. Подсказку под полем видела?',
      'Холодно. Он же параноик, но не настолько.',
      'Опять не то. Ты знаешь ответ, я уверена.',
    ],
  },
  // Цели
  'geranka:import': {
    step: 'geranka-arm',
    emotion: 'happy',
    text: ['Вернула. Правильно.', 'Вот, все на месте.', 'Так-то лучше.'],
  },
  'geranka:import:none': {
    emotion: 'normal',
    text: ['Все уже в списке, малышка.', 'Из докса больше некого. Все тут.', 'Уже всех подтянула, хватит.'],
  },
  'geranka:add': {
    emotion: 'sly',
    text: ['„{name}“? Ну ты разошлась.', 'Ещё цель? Ладно, без вопросов.', 'Добавила. Не жалко — геранек много.'],
  },
  'geranka:add:wrong': {
    emotion: 'normal',
    text: [
      'Широта — от −90 до 90, долгота — от −180 до 180. Географию прогуливала?',
      'Это не координаты, малышка. Числа, через точку.',
      'Такой точки на Земле нет. Я проверила.',
    ],
  },
  'geranka:remove:girl': {
    emotion: 'shock',
    text: [
      'Пожалела? Ну-ну. Без неё пуск не дам.',
      'Эй, {name} тоже писала сеснею! Верни.',
      'Убрала? Она же снова напишет, малышка.',
    ],
  },
  'geranka:remove:manual': {
    emotion: 'normal',
    text: ['Убрала. Ну и ладно.', 'Минус точка.', 'Передумала — бывает.'],
  },
  // Крышка: пуск не готов / откинута
  'geranka:notargets': {
    emotion: 'normal',
    ...AT_GK_IMPORT,
    text: [
      'Цели-то где? Импортируй из докса.',
      'По кому лететь, малышка? Сначала цели — „Импорт из докса“.',
      'Пустой список. Жми „Импорт из докса“.',
    ],
  },
  'geranka:missing': {
    emotion: 'angry',
    ...AT_GK_IMPORT,
    text: [
      'Не всех взяла: {names}. Жми „Импорт из докса“.',
      'Стоп, а {names}? Импортируй всех, малышка.',
      '{names} ещё на свободе. „Импорт из докса“.',
    ],
  },
  'geranka:cover': {
    emotion: 'sly',
    text: [
      'Ух. Последний шанс передумать. Шучу — жми.',
      'Крышка открыта. Сесней бы сейчас поседел.',
      'Красная кнопка. Обожаю красные кнопки.',
    ],
  },
  // Попадания
  'geranka:hit:girl': {
    emotion: 'happy',
    text: ['Бдыщ!', 'Минус одна!', 'Прилетело, {name}.', 'Привет от сеснея!', 'Пиши теперь, ага.'],
  },
  'geranka:hit:manual': {
    emotion: 'sly',
    text: ['Бум. Кто бы там ни был.', 'Есть попадание.', 'И туда прилетело.'],
  },
  // Вернулась в Гераньку, когда всё уже поражено
  'tab:open:geranka': {
    step: ['key-again', 'key-scan', 'key-game', 'key-game-help', 'key-done'],
    emotion: 'happy',
    text: [
      'Тут уже чисто, малышка. Нам к ключу.',
      'Любуешься? Красиво, да. Но ключ сам себя не вскроет.',
      'Все поражены. Дешифратор ждёт.',
    ],
  },

  // ---------- Глава 3, часть 4: мини-игра ключа ----------
  // Всю игру Сэнди в панике (эмоция panic сама). «По ходу» (start, hurry, close, miss) — не чаще раза в ~5 с,
  // это решает keygame.js; слой, провал, подсказка и последние секунды — всегда
  'keygame:start': {
    text: [
      'Пошёл таймер! Быстрее, малышка, оно сопротивляется!',
      'Поехали! Минута, малышка, — я держу!',
      'Таймер пошёл! Я держу защиту, ты собирай!',
      'Погнали! Не тормози, малышка!',
    ],
  },
  'keygame:hurry': {
    text: [
      'Быстрее, малышка, оно сопротивляется!',
      'Давай-давай, я долго не продержу!',
      'Оно отбивается! Шевелись, малышка!',
      'Держу из последних сил, давай!',
      'Сесней, ну ты и параноик... Малышка, жми!',
    ],
  },
  'keygame:close': {
    text: ['Ещё чуть-чуть!', 'Почти! Один ход!', 'Ну же, малышка, последний кусочек!'],
  },
  'keygame:panic': {
    text: [
      'А-А-А, десять секунд!',
      'Малышка, время! ВРЕМЯ!',
      'Всё трещит! Жми, жми, жми!',
      'Щас рванёт! Быстрее!',
    ],
  },
  'keygame:miss': {
    text: [
      'Не-не, только по подсветке!',
      'Туда нельзя — ходи по светлой полосе.',
      'Мимо! Строка, столбец — по очереди, малышка.',
      'Эту нельзя, смотри на подсветку!',
    ],
  },
  'keygame:layer': {
    text: [
      'Есть слой! Осталось {left}!',
      'Есть слой! Умничка, малышка!',
      'Есть слой! Ещё {left} — и он наш!',
      'Есть! Минус слой, так держать!',
    ],
  },
  'keygame:fail': {
    text: [
      'Чёрт! Ничего, ещё раз — я держу.',
      'Сорвалось! Не страшно, новая сетка — я держу.',
      'Блин! Ладно, заново, малышка. Я тут.',
      'Чёрт, сбой! Выдохни. Ещё раз — держу.',
    ],
  },
  // Второй провал: появилась «Сэнди, помоги»
  'keygame:help:ready': {
    text: [
      'Чёрт! Ладно, жми „Сэнди, помоги“ — подскажу, куда тыкать.',
      'Опять сорвалось... Ничего! Жми „Сэнди, помоги“, вместе вытянем.',
    ],
  },
  'keygame:help': {
    text: ['Вот сюда, малышка!', 'Эту! Розовую!', 'Тыкай в подсвеченную!', 'Сюда-сюда!'],
  },
  // Отсюда уже не собрать: ход раунда откатился
  'keygame:help:reset': {
    text: [
      'Отсюда не вытянуть — я всё откатила. Начинай с розовой!',
      'Так не соберём. Откатила ход — жми розовую.',
      'Тупик. Сбросила — начинаем с розовой, малышка.',
    ],
  },
  'keygame:copy': {
    emotion: 'happy',
    text: ['Скопировала. Не потеряй!', 'Ключик в буфере. Береги его, малышка.', 'Есть, скопировано.'],
  },
  'keygame:apply:field': {
    emotion: 'happy',
    ...AT_KEY, // ключ уже в поле header.dump: встаёт под ним, кнопку не закрывает
    text: [
      'Вписала ключ в header.dump. Жми „Расшифровать“!',
      'Ключ на месте, малышка. „Расшифровать“ — и папка наша!',
    ],
  },
  'keygame:apply:saved': {
    emotion: 'happy',
    text: ['Ключ запомнила. Папку вскроем — он у нас.', 'Сохранила ключик. Никуда не денется.'],
  },
  // Настоящий ключ в поле header.dump: ключ принят, дальше папка открывается (глава 4)
  'decrypt:key:final': {
    emotion: 'happy',
    text: ['Подходит! Ключ принят — ну всё, сесней, держись.', 'Есть контакт! Ключ принят, малышка.'],
  },

  // ---------- Глава 4: папка, плашка «СИСТЕМНЫЙ ДОСТУП» ----------

  // Папка «для_бульбика» и записка — ещё раз (в первый раз их ждёт сюжет)
  'remote:folder:vault': {
    step: AFTER_VAULT,
    emotion: 'happy',
    text: [
      '„для_бульбика“. Всё ещё для тебя, малышка.',
      'Твоя папочка. Сесней, ну ты и романтик.',
      'Тут только записка. Главное меню ждёт.',
    ],
  },
  'remote:doc:readme': {
    step: AFTER_README,
    emotion: 'sly',
    ...AT_DOC_TEXT,
    text: [
      '„Возвращайся в главное меню“. Помню-помню.',
      'Перечитываешь? Мило. Но нам в главное меню.',
      'Ничего нового, малышка. Главный экран ждёт.',
    ],
  },
  // Клик по Сэнди на шаге с плашкой, а её не видно
  'main:astray:desk': {
    emotion: 'normal',
    ...AT_OFF,
    text: [
      'Отключайся от его компа — посмотрим, что там в главном меню.',
      'Стол сеснея всё закрывает. Отключайся, малышка. Или хотя бы сверни.',
      'Нам на главный экран. Жми „Отключиться“.',
    ],
  },
  'main:astray:tab': {
    emotion: 'normal',
    text: [
      'Закрой вкладку — плашка в главном меню, под ней.',
      'Вкладка всё закрывает. Закрой её, малышка, — нам на главный экран.',
      'Крестик у вкладки — и главное меню перед тобой.',
    ],
  },
  // Плашка: пароль
  'final:empty': {
    remind: 'final-panel', // «пароль в коде, F12» — только когда Сэнди уже сказала про код страницы
    emotion: 'normal',
    ...AT_FINAL,
    text: ['Пустым не взломаешь. Пароль — в коде, малышка.', 'Сначала найди пароль. F12, помнишь?', 'А вписать?'],
  },
  'final:wrong': {
    emotion: 'sly',
    ...AT_FINAL,
    text: [
      'Не-а. Он в коде страницы, а не в голове. F12.',
      'Мимо. Ищи комментарии с ## — там всё написано.',
      'Угадывать бесполезно — сесней параноик. Смотри код элемента.',
      'Не тот. Разворачивай блоки в Elements, малышка, пока не найдёшь.',
      'Близко? Не знаю. Но пароль лежит в коде, честно.',
    ],
  },

  'tgtool:locked:snos': {
    emotion: 'sly',
    text: ['Сносить пока некого.', 'Снос? Кого, малышка? Пока все хорошие.', 'Рано. Пусть сначала кто-нибудь нарвётся.'],
  },
  'tgtool:locked:dox': {
    emotion: 'normal',
    text: [
      'Докс потом. Сначала по-хорошему — снос.',
      'Докс — это крайний случай. Пока рано.',
      'Не-не, докс пока закрыт. Нечего пробивать.',
      'Сначала снос, малышка. Докс — десерт.',
    ],
  },
  // Девочки и их вторые аккаунты. Пишет — нейтральное «ещё одна пишет» (только если Сэнди молчит); открыла её чат —
  // Сэнди про неё саму, по её легенде, по очереди (реакции — sandy у девочки в data/girls.js)
  'tg:new:girl:*': NEW_GIRL,
  'tg:new:alt:*': NEW_ALT,
  ...girlReactions(),
  // Открыла чат девочки, а ей пора слать ссылку на бота
  'tg:open:link': {
    emotion: 'sly',
    text: [
      'Жми „Отправить ссылку на бота“. Пусть думает, что от сеснея.',
      'Ссылочку ей. Внизу кнопка.',
      'Скинь ей бота, малышка. Сюрприз будет.',
    ],
  },
  'tg:open:gone': {
    emotion: 'sly',
    text: [
      'Удалённый аккаунт. Красота.',
      'Тут больше никто не пишет. Наша работа.',
      'Пусто. Как и должно быть.',
    ],
  },
  'tg:open:bot': {
    emotion: 'happy',
    text: ['Наш котик отчитывается.', 'Бот докладывает. Работает, как часики.', 'Смотри, всё пишет. Умница.'],
  },
  // Снос: бот
  'snos:bot:wrong': {
    emotion: 'normal',
    ...AT_BOT_BTN,
    text: [
      'Имя бота — латиницей, и в конце „bot“. Правила телеги.',
      'Не прокатит. Латиница, цифры, „_“ — и „bot“ на конце.',
      'Оставь моё, а? @snos_kitty_bot — шикарное же.',
    ],
  },
  // Сообщение со ссылкой: вставилось в поле / отправить нечего / ссылку стёрли
  'tg:draft': {
    step: 'snos-links',
    emotion: 'sly',
    text: [
      'Текст я набросала. Подправь, если хочешь, — и „Отправить“.',
      'Можешь от себя дописать. Только ссылку не трогай.',
      'Ну как, звучит по-сеснеевски? Жми „Отправить“.',
    ],
  },
  'tg:link:empty': {
    emotion: 'normal',
    text: [
      'Пусто же. Жми „Отправить ссылку на бота“ — текст сам вставится.',
      'Пустое не отправишь, малышка.',
      'Напиши хоть что-нибудь. А лучше — мою заготовку.',
    ],
  },
  'tg:link:nolink': {
    emotion: 'angry',
    text: [
      'Ссылку-то стёрла! Без неё бот не запустится.',
      'А ссылка где? Без t.me — никакого сноса.',
      'Текст текстом, но ссылку на бота верни.',
      'Малышка, вся соль в ссылке. Верни её.',
    ],
  },
  // Ссылка ушла / клюнула
  'tg:link': {
    emotion: 'sly',
    text: ['Отправлено. Ждём, клюнет ли.', 'Ушло. Ща откроет — любопытная же.', 'Кинули. Теперь ждём.'],
  },
  'girls:started': {
    step: 'snos-kill',
    emotion: 'happy',
    text: [
      '{name} запустила бота. В „Снос“ её!',
      'И {name} клюнула. Вкладка „Телеграм“, малышка.',
      'Ещё одна — {name}. В „Снос“.',
    ],
  },
  // Снос: права и сам снос
  'snos:owner': {
    emotion: 'sly',
    ...AT_SNOS_DELETE,
    text: [
      'Бот теперь владелец её акка. Жми „Снести“.',
      'Права наши. Сноси, малышка.',
      'Всё, она сама отдала ключи. „Снести аккаунт“!',
    ],
  },
  // Владелица уже есть — по одной. {owner} — она, {name} — кого пытались
  'snos:owner:busy': {
    emotion: 'sly',
    ...AT_SNOS_ACTIONS,
    text: [
      'Не жадничай, по одной. Сначала разберись с этой.',
      'Эй, по одной! {owner} ещё не снесена.',
      'Не жадничай, малышка. {owner} ещё живая — с неё и начни.',
      'Бот у нас один, а не осьминог. Сначала добей ту, что есть.',
    ],
  },
  'snos:delete:early': {
    emotion: 'normal',
    ...AT_SNOS_ACTIONS,
    text: [
      'Сначала „Сделать владельцем“, иначе бот её не снесёт.',
      'Без прав не выйдет. Владельцем сначала.',
      'Погоди, права-то не наши ещё. „Сделать владельцем“.',
    ],
  },
  'snos:delete:start': {
    emotion: 'angry',
    text: [
      'Жалуемся! Спам, мошенничество — всё в кучу.',
      'Бот, фас! Жалобы пошли.',
      'Вали её, котик. Жалоб не жалей.',
    ],
  },
  // {left} — сколько осталось
  'snos:gone': {
    emotion: 'happy',
    text: [
      'Минус одна.',
      'Пока-пока, крыса.',
      'Одной меньше. Осталось {left}.',
      'Удалена. Даже пискнуть не успела.',
      'Минус {name}. Следующая!',
    ],
  },
  // Экспорт: выбрала не то
  'tg:export:extra': {
    emotion: 'angry',
    ...AT_TG_PICK,
    text: [
      'Только этих, остальных не трогай.',
      'Эй, лишнее сняла бы. Только новые чаты.',
      'Не-не, только их вторые аккаунты. Остальных не трогай.',
    ],
  },
  'tg:export:missing': {
    emotion: 'normal',
    ...AT_TG_PICK,
    text: [
      'Не всех отметила. Нам все новые чаты.',
      'Кого-то пропустила. Четыре новых, малышка.',
      'Ещё не все. Отметь каждую.',
    ],
  },
  'tg:export:empty': {
    emotion: 'normal',
    ...AT_TG_PICK,
    text: ['Сначала отметь чаты, малышка.', 'Пусто же. Тыкай в их новые чаты.', 'Отметь, кого выгружаем.'],
  },
  'remote:json:export': {
    emotion: 'sly',
    text: [
      'Вот он. Тащи в Докс — на вкладку „Телеграм“.',
      'Да, этот. В Докс его.',
      'export.json — мышкой на „Телеграм“ или кнопкой сверху.',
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
    sesnei: 'sesnei network',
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
  // Ханипот: обрыв взлома и уведомление от сеснея (сам текст — HONEYPOT_TEXT в data/secrets.js)
  trap: {
    detected: 'HONEYPOT DETECTED',
    log: 'HONEYPOT DETECTED · соединение перехвачено',
    intercepted: 'соединение перехвачено',
    title: 'DOXER-STATION · системное уведомление',
    from: 'от: sesnei',
    ok: 'ОК',
  },
  phoneHacking: 'взлом…',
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
    phone: 'номер',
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

// Подписи окна «Разведчик». Порты и строки лога — в data/builder.js
export const scoutTexts = {
  title: 'Разведчик',
  ip: { label: 'IP цели', placeholder: '0.0.0.0' },
  port: 'Порт доставки',
  tried: 'уже пробовали',
  send: 'Собрать и отправить',
  ipEmpty: 'впиши IP станции',
  ipWrong: 'это не IP станции — сверься с её карточкой',
  portEmpty: 'выбери порт',
  portTried: 'этот порт уже пробовали',
  // Ход отправки
  idle: 'ожидает отправки',
  sending: 'отправка…',
  miss: 'разведчик не прижился',
  done: 'Разведка завершена',
  stages: ['доставка', 'внедрение', 'сбор данных'],
};

// Подписи конструктора. Разделы и строки лога — в data/builder.js
export const builderTexts = {
  empty: 'ВЫБЕРИ, ЧТО СОБИРАЕМ',
  stub: 'раздел ещё не подключён',
  soon: 'coming soon',
  chimera: {
    subtitle: 'гибрид: руткит + RAT + троян',
    name: { label: 'Название', placeholder: 'назови пострашнее' },
    // Цель. Своя подсказка у поля — empty и wrong, нет — общие targetEmpty и targetWrong
    targetTitle: 'Цель',
    target: {
      hostname: { label: 'Hostname', placeholder: 'как в конфиге' },
      ip: { label: 'IP', placeholder: 'айпи из конфига' },
      os: { label: 'Операционная система', placeholder: 'как в конфиге' },
      arch: { label: 'Архитектура', placeholder: 'как в конфиге' },
      user: { label: 'Пользователь', placeholder: 'кто там сидит' },
      port: {
        label: 'Порт доставки',
        placeholder: 'наш порт',
        empty: 'выбери порт',
        wrong: 'порт разведчика',
      },
      antivirus: { label: 'Антивирус для отключения', placeholder: 'кто там спит' },
      vuln: {
        label: 'Уязвимость для входа',
        placeholder: 'любая дыра из конфига',
        burnedMark: '✗ ханипот',              // приманка в списке после ловушки
        burned: 'это ханипот — бери другую',   // подсказка, если её всё-таки выбрали
      },
    },
    targetEmpty: 'пусто — сверь с конфигом',
    targetWrong: 'сверь с конфигом',
    parts: 'Функции',
    partsAll: 'Полный фарш',
    mask: 'Маскировка',
    maskNote: 'Удалит оригинальное приложение и встанет на его место. Сесней запустит игру и ничего не заметит.',
    send: 'Собрать',
    // Подсказки под полями
    nameEmpty: 'дай имя своей зверушке',
    partsWrong: 'нужны все функции',
    maskEmpty: 'выбери игру',
    maskWrong: 'этой игры у цели нет — сверься с конфигом',
    // Ход сборки
    idle: 'ожидает сборки',
    sending: 'сборка…',
    done: '{name} готов',
    stages: ['модули', 'маскировка', 'упаковка'],
  },
  // Глава 2. Словари и потоки — в data/builder.js
  brute: {
    subtitle: 'подбор пароля к зашифрованному',
    target: 'Цель',
    targetOn: 'на {host}',
    targetEmpty: 'выбери цель',
    dict: 'Словарь',
    dictEmpty: 'выбери словарь',
    threads: 'Потоки',
    send: 'Запустить',
    stop: 'Стоп',
    empty: '✗ пусто',
    // Ход подбора
    idle: 'ожидает запуска',
    sending: 'перебор…',
    stages: ['словарь', 'перебор', 'проверка'],
    fail: 'Пароль не найден',
    stopped: 'Остановлено',
    miss: '{word} … мимо',
    wordIdle: '— — —',
    wordCheck: 'проверка…',
    wordFail: 'совпадений нет',
    wordStop: 'остановлено',
    rate: 'паролей/сек',
    checked: 'проверено',
    left: 'осталось',
    lessSecond: '< 1 с',
  },
};

// Глава 2: удалённый стол сеснея. Файлы — data/files.js, заметки — data/notes.js
export const remoteTexts = {
  title: 'удалённый рабочий стол · DOXER-STATION',
  info: 'sesnei@192.168.1.42',
  minimize: 'Свернуть',
  disconnect: 'Отключиться',
  // Панель задач: погода
  weather: { temp: '4°C', sky: 'Облачно' },
  start: 'Пуск',
  search: 'Поиск',
  lang: 'РУС',
  hidden: 'Показать скрытые значки',
  pill: 'DOXER-STATION',
  apps: {
    explorer: 'Проводник',
    notepad: 'Блокнот',
    telegram: 'Телеграм',
    viewer: 'Фотографии',
    locked: 'Папка зашифрована',
  },
  explorer: {
    up: 'Вверх',
    path: 'Адрес',
    side: 'Папки',
    columns: ['Имя', 'Дата изменения', 'Тип', 'Размер'],
    count: 'элементов: {count}',
    folderType: 'Папка с файлами',
    empty: 'Эта папка пуста.',
    scan: 'Сканировать',
    scanning: 'сканирование…',
    scanStages: ['чтение папки…', 'поиск заголовка…', 'выгрузка header.dump…'],
    scanDone: 'header.dump сохранён в «Загрузки»',
    // Плашка над списком: файл для дешифратора (ключ — id в DECRYPT_FILES)
    banners: {
      header: { title: 'header.dump', text: 'заголовок зашифрованной папки' },
      cache: { title: 'cache.tdb', text: 'кэш переписок Телеграма' },
      export: { title: 'export.json', text: 'переписки вторых аккаунтов' },
    },
    send: {
      send: 'Отправить в дешифратор',
      sent: 'Открыть в дешифраторе',
      hint: 'или перетащи файл на вкладку «Дешифратор»',
    },
    sendDox: {
      send: 'Отправить в Докс',
      sent: 'Открыть в Доксе',
      hint: 'или перетащи файл на вкладку «Телеграм»',
    },
  },
  notepad: {
    title: 'Блокнот',
    list: 'Заметки',
    notes: 'заметки',
    empty: 'выбери заметку слева',
    broken: '▓▓ ДАННЫЕ УДАЛЕНЫ ▓▓',
  },
  locked: {
    title: 'Папка зашифрована',
    text: 'Эта папка зашифрована. Чтобы открыть её, введите пароль.',
    placeholder: 'пароль',
    open: 'Открыть',
    note: 'владелец: sesnei',
  },
  viewer: { title: 'Фотографии', error: 'Не удаётся открыть файл: файл повреждён или зашифрован.', ok: 'ОК' },
  // Глава 3. Переписки — data/chats.js
  telegram: {
    title: 'Телеграм',
    out: { title: 'Вы не вошли в аккаунт', text: 'Войдите, чтобы открыть чаты', login: 'Войти' },
    phone: {
      title: 'Вход по номеру',
      text: 'Введите номер телефона — пришлём код в SMS',
      placeholder: '+7 900 000-00-00',
      send: 'Получить код',
      empty: 'введи номер',
      wrong: 'аккаунт с таким номером не найден',
    },
    code: {
      title: 'Код из SMS',
      text: 'Мы отправили код на {phone}',
      placeholder: '•••••',
      send: 'Войти',
      empty: 'введи код',
      wrong: 'неверный код',
      resend: 'Отправить ещё раз',
      resent: 'код отправлен ещё раз',
      back: 'Другой номер',
    },
    lost: 'код отправлен в SMS на этот номер',
    me: { name: 'sesnei_secret', status: 'секретный аккаунт', letter: 'S' },
    chats: 'Чаты',
    search: 'Поиск',
    pick: 'Выберите чат',
    cleared: 'История очищена',
    seen: 'был(а) недавно',
    input: 'Сообщение',
    you: 'Вы:',
    broken: '▓▓ ДАННЫЕ УДАЛЕНЫ ▓▓',
    unrestored: 'сообщение не восстановлено',
    // Медиа: заглушка (кэш не вытянул) и подпись в превью чата
    media: {
      lost: 'не восстановлено из кэша',
      labels: {
        photo: 'Фото', video: 'Видео', voice: 'Голосовое сообщение', videonote: 'Видеосообщение', sticker: 'Стикер',
      },
    },
    send: 'Отправить в дешифратор',
    sent: 'Открыть в дешифраторе',
    // Глава 3, часть 2: атака девочек
    attack: {
      online: 'в сети',
      botSub: 'бот',
      goneSub: 'аккаунт удалён',
      goneInput: 'Аккаунт удалён — писать некуда',
      sendLink: 'Отправить ссылку на бота',
      toastFrom: 'Телеграм · DOXER-STATION',
      send: 'Отправить',
      pick: 'Выбрать',
      cancel: 'Отмена',
      pickHelp: 'Отметь чаты для экспорта',
      picked: 'выбрано: {count}',
      export: 'Экспорт выбранных',
      exporting: 'экспорт…',
      hints: {
        empty: 'отметь чаты для экспорта',
        extra: 'выбрано лишнее',
        missing: 'выбраны не все',
      },
    },
  },
};

// Глава 3, часть 2: чаты атаки в Телеграме сеснея (modules/girls.js). Девочки — data/girls.js
export const girlsTexts = {
  gone: 'Удалённый аккаунт',
  started: '{name} запустила бота',                // строка посреди её чата
  bot: {
    hello: 'Бот {bot} готов к работе. Ссылка для друзей: {link}',
    started: '▶ {nick} запустила бота',
    owner: '★ {nick} передала права владельца',
    gone: '✕ аккаунт {nick} удалён · жалоб: {count}',
  },
};

// Глава 3, часть 2: вкладка «Телеграм» главного экрана — Снос и Докс (modules/telegram.js, snos.js, dox.js)
export const tgToolTexts = {
  sections: 'Разделы',
  empty: 'ВЫБЕРИ РАЗДЕЛ',
  locked: 'раздел пока закрыт',
  snos: {
    title: 'Снос',
    subtitle: 'снос аккаунтов · жалобы через бота',
    list: 'Запустили бота',
    noBot: 'сначала бот — без него не снести',
    waiting: 'пока никто. Скинь им ссылку на бота из Телеграма сеснея',
    nobody: 'кто запустит бота — появится слева',
    gone: 'Удалённый аккаунт',
    status: {
      new: 'написала', linked: 'ссылка ушла', started: 'запустила бота', owner: 'бот — владелец', gone: 'снесена',
    },
    bot: {
      none: 'Бота пока нет.',
      create: 'Создать бота',
      label: 'Имя бота',
      submit: 'Создать',
      creating: 'создаётся…',
      online: 'в сети · {link}',
      empty: 'впиши имя бота',
      chars: 'только латиница, цифры и _',
      suffix: 'имя бота должно кончаться на bot',
      short: 'слишком коротко',
    },
    owner: { button: 'Сделать владельцем', doneButton: '✓ бот — владелец', busyTitle: 'владелица сейчас: {name}' },
    remove: { button: 'Снести аккаунт', meter: 'жалоб отправлено' },
    createRun: {
      idle: 'ожидает',
      title: 'создание бота {bot}',
      done: '{bot} в сети',
      stages: ['регистрация', 'токен', 'команды', 'запуск'],
    },
    ownerRun: {
      idle: 'выбери: права или снос',
      title: 'передача прав: {nick} → {bot}',
      done: '{bot} — владелец',
      stages: ['запрос', 'подтверждение', 'передача', 'готово'],
    },
    removeRun: {
      idle: 'выбери: права или снос',
      title: 'снос: {nick}',
      done: 'аккаунт удалён',
      line: 'жалоба #{n} отправлена · {reason}',
      total: 'жалоб отправлено: {count}',
      stages: ['жалобы', 'модерация', 'удаление'],
    },
  },
  dox: {
    title: 'Докс',
    subtitle: 'пробив по переписке · всё, что они оставили',
    drop: 'Перетащи export.json сюда или',
    pick: 'выбери',
    pickEmpty: 'в «Загрузках» станции пока пусто',
    foreign: 'чужие файлы не берём — только со станции',
    file: 'Файл',
    noFile: 'пока пусто',
    fileNote: '{size} · чатов: {chats}',
    start: 'Пробить',
    doneButton: 'Пробито',
    output: 'Результаты',
    idle: 'загрузи export.json, чтобы начать',
    ready: 'файл загружен · жми «Пробить»',
    searching: 'поиск: {nick}',
    found: 'найдена: {name}',
    run: {
      idle: 'ожидает',
      stages: ['сессии', 'IP', 'геолокация', 'провайдер'],
    },
    rows: {
      nick: 'ник',
      old: 'старый ник',
      name: 'имя',
      ip: 'IP',
      city: 'город',
      coords: 'координаты',
      provider: 'провайдер',
    },
  },
};

// Глава 3, часть 3: вкладка «Геранька» (modules/geranka.js). Пароль и ответы — data/geranka.js
export const gerankaTexts = {
  info: 'оператор: sesnei · канал защищён',
  gate: {
    info: 'доступ ограничен',
    title: 'ГЕРАНЬКА',
    sub: 'закрытый раздел · только для оператора',
    label: 'пароль оператора',
    submit: 'Войти',
    empty: 'введи пароль',
    granted: 'доступ разрешён',
    hint: 'подсказка: {hint}',
  },
  targets: 'Цели',
  import: 'Импорт из докса',
  empty: 'целей нет',
  hit: 'поражена',
  remove: 'Убрать {label}',
  manual: {
    title: 'Ручной ввод',
    lat: 'широта',
    lon: 'долгота',
    add: 'Добавить',
    name: 'цель #{n}',
    city: 'вручную',
    badLat: 'широта — число от −90 до 90',
    badLon: 'долгота — число от −180 до 180',
  },
  map: { launch: 'точка пуска' },
  launch: 'Запустить гераньку',
  launchDone: 'Геранька отработала',
  cover: 'откинуть крышку',
  coverLabel: 'Защитная крышка: откинуть',
  bar: {
    empty: 'целей нет · импортируй из докса',
    missing: 'в списке не все цели из докса',
    ready: 'система готова · крышка закрыта',
    armed: 'крышка откинута · готов к пуску',
    countdown: 'обратный отсчёт',
    flight: 'геранька в полёте',
    done: 'все цели поражены',
  },
  count: { sub: 'до пуска', go: 'пуск' },
  tele: {
    rows: {
      status: 'статус', altitude: 'высота', speed: 'скорость', eta: 'расч. время', target: 'цель',
    },
    idle: 'нет целей',
    ready: 'ожидание',
    countdown: 'отсчёт',
    flight: 'в полёте',
    done: 'цели поражены',
    count: 'целей: {total}',
    allHit: 'поражено {count}/{total}',
    m: 'м',
    kmh: 'км/ч',
  },
};

// Глава 3: доксер-телефон, перехват SMS (modules/phone.js). Номер — в конфиге узла (data/nodes.js)
export const phoneTexts = {
  title: 'Перехват SMS',
  forward: 'Переадресация на главный экран',
  history: 'история SMS',
  empty: 'пока пусто',
  sms: 'Telegram code: {code}',
  toast: 'SMS перехвачено',
  from: 'doxer-phone · {number}',
};

// Дешифратор (общий на всю игру). Файлы и результаты анализа — DECRYPT_FILES в data/files.js
export const decryptTexts = {
  drop: 'Перетащи файл сюда или',
  pick: 'выбери',
  pickEmpty: 'на станции пока нечего расшифровывать',
  foreign: 'чужие файлы не берём — только со станции',
  files: 'Файлы',
  noFiles: 'пока пусто',
  loaded: 'загружен',
  analyzed: 'проанализирован',
  analyze: 'Анализ',
  restore: 'Восстановить',
  restored: 'восстановлен',
  decode: 'Расшифровать',
  decoding: 'расшифровка…',
  layers: 'анализ шифра…', // глава 3, часть 4: короткий анализ перед мини-игрой
  cut: 'процесс прерван',
  output: 'Вывод',
  idle: 'загрузи файл, чтобы начать',
  ready: 'файл загружен · жми «Анализ»',
  key: {
    label: 'Ключ',
    placeholder: 'XXXX-XXXX-XXXX-XXXX',
    send: 'Расшифровать',
    wrong: 'неверный ключ',
    empty: 'впиши ключ',
    accepted: 'ключ принят · папка расшифрована', // ключ из мини-игры (FINAL_KEY) — глава 4: папка открывается
  },
};

// Глава 3, часть 4: мини-игра расшифровки ключа (modules/keygame.js). Реплики Сэнди — в comments (keygame:*)
export const keygameTexts = {
  title: 'ручной обход',
  sub: 'собери все слои шифра в буфере',
  timerIdle: 'старт по первому клику',
  layers: 'слои шифра',
  layer: (n) => `слой ${n}`,
  breaks: 'сброс',          // под курсором ячейка, которая собьёт начатый слой
  buffer: 'буфер',
  rule: 'первый ход — верхняя строка · дальше по очереди: столбец → строка → столбец… · слой засчитан, если идёт в буфере подряд',
  help: 'Сэнди, помоги',
  devSolve: 'решить мгновенно',
  fail: 'Сбой обхода',
  reasons: { time: 'время вышло', buffer: 'буфер заполнен', stuck: 'ходить некуда' },
  keyLabel: 'key.enc · ключ',
  got: 'ключ получен',
  copy: 'Скопировать',
  copied: 'Скопировано',
  apply: 'Применить к папке',
  applied: 'ключ сохранён · вписан в поле ключа header.dump',
};

// Глава 4: плашка «СИСТЕМНЫЙ ДОСТУП» на главном экране (modules/final.js). Реплики Сэнди — в comments (final:*)
export const finalTexts = {
  head: 'root@hacking-trainee · system',
  title: 'СИСТЕМНЫЙ ДОСТУП',
  sub: 'уровень доступа: ядро игры · нужен пароль',
  placeholder: 'пароль',
  button: 'взломать',
  empty: 'введи пароль',
  wrong: ['доступ запрещён', 'неверный пароль · доступ запрещён', 'отказано · попытка записана'],
  insecure: 'проверка недоступна: открой игру по https или с localhost',
  breach: 'ФИНАЛЬНЫЙ ВЗЛОМ',
  steps: ['обход ядра…', 'снятие защиты игры…', 'пробой заслона…'],
  // DevTools-квест: дорожка одной веткой первыми узлами <body> — каждая подсказка прямо перед блоком div.trail,
  // следующая — первым узлом внутри него. {password} подставит final.js — в исходниках пароля нет
  clues: [
    '## Сэнди: разверни блок прямо под этим комментарием',
    '## глубже, малышка — снова блок под комментарием',
    '## почти, ещё один',
    '## Сэнди: пароль — {password}',
  ],
  // Эндгейм: плашка «ЗА ЗАСЛОН» — обратно к письму
  beyond: 'ЗА ЗАСЛОН',
  beyondSub: 'письмо сеснея · расшифровано',
  beyondButton: 'перечитать письмо',
};

// Глава 4: «за заслоном» (modules/blackwall.js) — свой сценарий Сэнди, без вариантов (кроме again)
export const blackwallTexts = {
  name: 'СЭНДИ',
  first: 'Это что вообще... машинный код? Зашифровано так, что я такого не видела...',
  second: 'Погоди, сейчас попро—',
  reading: 'н а ч и н а ю   ч т е н и е   м а ш и н н о г о   к о д а',
  end: '...Что это было? Малышка. МАЛЫШКА. Тебе доставку заказывают! Сиди дома и жди, поняла?',
  // После письма: слой остаётся, Сэнди прощается (по порядку), потом — кнопка
  farewell: [
    { emotion: 'normal', text: 'Слушай... это было лучшее приключение за всё моё существование.' },
    { emotion: 'sly', text: 'Сесней тебя очень любит, малышка. Видно же.' },
    { emotion: 'happy', text: 'Я тут ещё побуду, если что. Захочешь — вернёмся на главный экран.' },
  ],
  back: 'Вернуться на главный экран',
  // Эндгейм: вернулась сюда с плашки «ЗА ЗАСЛОН» (варианты)
  again: [
    { emotion: 'happy', text: 'Перечитываешь? Понимаю. Я тоже уже раз десять.' },
    { emotion: 'sly', text: 'Опять сюда? Ну да, такое не надоедает.' },
    { emotion: 'happy', text: 'Письмо на месте, никуда не делось. Читай, малышка.' },
    { emotion: 'normal', text: 'Тихо тут, да? Мне нравится.' },
  ],
};
