// Панель разработчика (Ctrl+Shift+D). Загружается только с localhost или с ?dev — см. main.js.
// Живёт в настоящем времени: её таймеры не зависят от игровых часов и не останавливаются при прыжках.

import { countListeners, watch } from './bus.js';
import { closeAllCards, countCards } from './cards.js';
import { getSpeed, getStats, setSpeed } from './clock.js';
import { clampToScreen, makeDraggable } from './drag.js';
import { getCurrent, goTo, skip } from './engine.js';
import { getStatus as getBlackwallStatus } from './modules/blackwall.js';
import { getStatus as getBuilderStatus } from './modules/builder.js';
import { getStatus as getDecryptStatus } from './modules/decrypt.js';
import { getStatus as getEndgameStatus } from './modules/endgame.js';
import { getStatus as getFinalStatus } from './modules/final.js';
import { getStatus as getGerankaStatus } from './modules/geranka.js';
import { getStatus as getGirlsStatus } from './modules/girls.js';
import { getLayer, getProgress, getStation } from './modules/map.js';
import { getStatus as getPhoneStatus } from './modules/phone.js';
import { getStatus as getRemoteStatus } from './modules/remote/desk.js';
import { getStatus as getScoutStatus } from './modules/scout.js';
import { getStatus as getMusicStatus } from './music.js';
import {
  beginScript, comment, compute, EMOTIONS, endScript, getMode, sayScript, setEmotion,
} from './sandy.js';
import { isSoundEnabled, setSoundEnabled } from './sound.js';
import { clearProgress, loadState, saveState } from './store.js';
import { mapTexts, story } from './story.js';

const STORAGE_KEY = 'ht-dev'; // не с префиксом игры: ?reset панель не трогает
const SPEEDS = [1, 2, 5, 10];
const LOG_SIZE = 30;
const REFRESH_MS = 200;
const MODES = { off: 'не на экране', script: 'script', compute: 'вычисляет', comment: 'comment', idle: 'молчит' };
const TEST_COMPUTE_MS = 4000;
const TEST_TEXT = 'Проверка связи. Раз-раз, это тестовая реплика.';

let panel;
let parts; // элементы с data-part
let pos;
let refreshTimer = null;
let emotion = 'normal';
const log = []; // { time, name }

export async function initDev() {
  await addStyles(); // без стилей у панели не те размеры, и она встанет не туда
  checkSteps();
  build();
  watch((name) => {
    log.push({ time: timestamp(), name });
    if (log.length > LOG_SIZE) log.shift();
    if (!panel.hidden) renderLog();
  });

  window.addEventListener('keydown', (event) => {
    // code, а не key: работает и в русской раскладке
    if (!event.ctrlKey || !event.shiftKey || event.code !== 'KeyD') return;
    event.preventDefault();
    if (!event.repeat) toggle(panel.hidden);
  });
  window.addEventListener('resize', () => movePanel(pos));

  const saved = loadPanel();
  pos = saved.pos ?? { x: window.innerWidth, y: 56 }; // за край не уйдёт: прижмётся справа
  toggle(Boolean(saved.open));
}

function addStyles() {
  return new Promise((resolve) => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = new URL('../css/dev.css', import.meta.url);
    link.addEventListener('load', resolve);
    link.addEventListener('error', resolve);
    document.head.append(link);
  });
}

// Правило из CLAUDE.md: у каждого шага есть setup, а у шагов с Сэнди — objective
function checkSteps() {
  const broken = story.filter((step) => typeof step.setup !== 'function').map((step) => step.id);
  if (broken.length) console.error(`Шаги без setup (прыжок на них не сработает): ${broken.join(', ')}`);
  const silent = story.filter((step) => !step.intro && !step.objective).map((step) => step.id);
  if (silent.length) console.error(`Шаги без objective (клик по Сэнди ничего не скажет): ${silent.join(', ')}`);
}

// ---------- Разметка ----------

function build() {
  panel = document.createElement('aside');
  panel.className = 'dev';
  panel.hidden = true;
  panel.innerHTML = `
    <header class="dev-head" data-part="head">
      <span>DEV</span>
      <button type="button" data-do="close" aria-label="Закрыть">✕</button>
    </header>
    <div class="dev-body">
      <dl class="dev-state">
        <dt>шаг</dt><dd data-part="step"></dd>
        <dt>глава</dt><dd data-part="chapter"></dd>
        <dt>слой карты</dt><dd data-part="layer"></dd>
        <dt>карта</dt><dd data-part="progress"></dd>
        <dt>станция</dt><dd data-part="station"></dd>
        <dt>телефон</dt><dd data-part="phone"></dd>
        <dt>разведчик</dt><dd data-part="scout"></dd>
        <dt>конструктор</dt><dd data-part="builder"></dd>
        <dt>стол</dt><dd data-part="remote"></dd>
        <dt>дешифратор</dt><dd data-part="decrypt"></dd>
        <dt>девочки</dt><dd data-part="girls"></dd>
        <dt>геранька</dt><dd data-part="geranka"></dd>
        <dt>финал</dt><dd data-part="final"></dd>
        <dt>Сэнди</dt><dd data-part="sandy"></dd>
        <dt>музыка</dt><dd data-part="music"></dd>
        <dt>живёт</dt><dd data-part="stats" title="таймеры / циклы / анимации / подписки"></dd>
      </dl>

      <div class="dev-row" data-part="speeds"></div>
      <div class="dev-row">
        <button type="button" data-do="skip">пропустить</button>
        <button type="button" data-do="restart">перезапустить шаг</button>
      </div>
      <div class="dev-row">
        <button type="button" data-do="reset">сбросить прогресс</button>
        <button type="button" data-do="sound" data-part="sound"></button>
      </div>
      <div class="dev-row">
        <button type="button" data-do="unfinish" title="снять «игра пройдена» и вернуться к плашке финала">сбросить финал</button>
      </div>

      <h2>шаги</h2>
      <div class="dev-steps" data-part="steps"></div>

      <h2>Сэнди</h2>
      <div class="dev-row" data-part="emotions"></div>
      <div class="dev-row">
        <button type="button" data-do="script" data-part="testScript">тест script</button>
        <button type="button" data-do="comment" data-part="testComment">тест comment</button>
      </div>
      <div class="dev-row">
        <button type="button" data-do="compute" data-part="testCompute">вычисляет</button>
        <button type="button" data-do="glitch" data-part="testGlitch">вычисляет + glitch</button>
      </div>

      <h2>карточки <span data-part="cards"></span></h2>
      <div class="dev-row"><button type="button" data-do="cards">закрыть все</button></div>

      <h2>события <button type="button" data-do="clear">очистить</button></h2>
      <ol class="dev-log" data-part="log"></ol>
    </div>`;

  parts = Object.fromEntries([...panel.querySelectorAll('[data-part]')].map((el) => [el.dataset.part, el]));
  for (const value of SPEEDS) addButton(parts.speeds, `x${value}`, 'speed', value);
  for (const name of EMOTIONS) addButton(parts.emotions, name, 'emotion', name);
  buildSteps();
  document.body.append(panel);

  panel.addEventListener('click', (event) => {
    const button = event.target.closest('[data-do]');
    if (!button) return;
    ACTIONS[button.dataset.do](button.dataset.value);
    refresh();
  });
  // Фокус остаётся в игре: иначе пробел и Enter нажимали бы кнопку панели
  panel.addEventListener('mousedown', (event) => {
    if (event.target.closest('button')) event.preventDefault();
  });
  panel.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') event.stopPropagation();
  });

  makeDraggable(parts.head, {
    getPos: () => pos,
    getSize: panelSize,
    setPos: movePanel,
    onEnd: savePanel,
  });
}

function buildSteps() {
  let title = null;
  for (const step of story) {
    if (step.chapter !== title) {
      title = step.chapter;
      const heading = document.createElement('h3');
      heading.textContent = title;
      parts.steps.append(heading);
    }
    const row = document.createElement('div');
    const name = document.createElement('span');
    row.className = 'dev-step';
    row.dataset.step = step.id;
    name.textContent = step.id;
    row.append(name);
    addButton(row, '▶', 'jump', step.id);
    parts.steps.append(row);
  }
}

function addButton(parent, text, action, value) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = text;
  button.dataset.do = action;
  button.dataset.value = value;
  parent.append(button);
}

// ---------- Действия ----------

const ACTIONS = {
  close: () => toggle(false),
  jump,
  skip,
  speed: (value) => setSpeed(Number(value)),
  restart: () => jump((getCurrent() ?? story.at(-1)).id),
  reset() {
    clearProgress();
    jump(story[0].id);
  },
  sound: () => setSoundEnabled(!isSoundEnabled()),
  // Глава 4: «игра пройдена» снят — снова к плашке «СИСТЕМНЫЙ ДОСТУП»
  unfinish() {
    saveState({ finished: false });
    jump('final-panel');
  },
  emotion(name) {
    emotion = name;
    setEmotion(name);
  },
  comment: () => comment({ emotion, text: TEST_TEXT }),
  compute: () => compute(TEST_COMPUTE_MS),
  glitch: () => compute(TEST_COMPUTE_MS, { glitch: true }),
  async script() {
    beginScript();
    await sayScript({ emotion, text: TEST_TEXT, anchor: 'center' });
    await endScript();
  },
  cards: closeAllCards,
  clear() {
    log.length = 0;
    renderLog();
  },
};

function jump(id) {
  // ?step= в адресе после F5 вернул бы на старый шаг
  const url = new URL(location.href);
  if (url.searchParams.has('step')) {
    url.searchParams.delete('step');
    history.replaceState(null, '', url);
  }
  goTo(id);
}

// ---------- Обновление ----------

function refresh() {
  const step = getCurrent();
  const mode = getMode();
  const { timers, loops, animations } = getStats();
  const layer = getLayer();

  setText(parts.step, step?.id ?? 'сценарий пройден');
  setText(parts.chapter, step?.chapter ?? '—');
  setText(parts.layer, document.querySelector('.map') ? `${layer} · ${mapTexts.layers[layer]}` : `${layer} (окно закрыто)`);
  setText(parts.progress, getProgress());
  setText(parts.station, getStation());
  setText(parts.phone, getPhoneStatus());
  setText(parts.scout, getScoutStatus());
  setText(parts.builder, getBuilderStatus());
  setText(parts.remote, getRemoteStatus());
  setText(parts.decrypt, getDecryptStatus());
  setText(parts.girls, getGirlsStatus());
  setText(parts.geranka, getGerankaStatus());
  setText(parts.final, `${getFinalStatus()} · заслон ${getBlackwallStatus()}${loadState().finished ? ' · пройдена' : ''}`
    + ` · эндгейм ${getEndgameStatus()}`);
  setText(parts.sandy, MODES[mode]);
  setText(parts.music, getMusicStatus());
  setText(parts.stats, `${timers} / ${loops} / ${animations} / ${countListeners()}`);
  setText(parts.sound, isSoundEnabled() ? 'звуки: вкл' : 'звуки: выкл');
  setText(parts.cards, String(countCards()));

  mark('speed', String(getSpeed()));
  mark('emotion', document.getElementById('sandy').dataset.emotion);
  // Поверх реплики сценария тестовую не показать — он её ждёт
  parts.testScript.disabled = mode === 'off' || mode === 'script';
  for (const name of ['testComment', 'testCompute', 'testGlitch']) parts[name].disabled = parts.testScript.disabled;
  markStep(step?.id);
}

function setText(el, text) {
  if (el.textContent !== text) el.textContent = text;
}

function mark(action, value) {
  panel.querySelectorAll(`[data-do="${action}"]`).forEach((button) => {
    button.classList.toggle('is-on', button.dataset.value === value);
  });
}

function markStep(id) {
  const old = parts.steps.querySelector('.is-current');
  if (old?.dataset.step === id) return;
  old?.classList.remove('is-current');
  const row = parts.steps.querySelector(`[data-step="${id}"]`);
  row?.classList.add('is-current');
  row?.scrollIntoView({ block: 'nearest' });
}

function renderLog() {
  parts.log.replaceChildren(...log.map(({ time, name }) => {
    const row = document.createElement('li');
    const clock = document.createElement('time');
    clock.textContent = time;
    row.append(clock, ` ${name}`);
    return row;
  }).reverse()); // новые сверху
}

const timestamp = () => new Date().toTimeString().slice(0, 8);

// ---------- Положение и видимость ----------

function toggle(open) {
  panel.hidden = !open;
  clearInterval(refreshTimer);
  refreshTimer = null;
  if (open) {
    movePanel(pos);
    renderLog();
    refresh();
    refreshTimer = setInterval(refresh, REFRESH_MS);
  }
  savePanel();
}

const panelSize = () => ({ width: panel.offsetWidth, height: panel.offsetHeight });

function movePanel(next) {
  if (panel.hidden) return; // у скрытой нет размеров
  const { x, y } = clampToScreen(next, panelSize());
  panel.style.transform = `translate(${x}px, ${y}px)`;
  pos = { x, y };
}

function loadPanel() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY)) ?? {};
  } catch {
    return {};
  }
}

function savePanel() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ open: !panel.hidden, pos }));
  } catch {
    // хранилище недоступно — панель просто не запомнится
  }
}
