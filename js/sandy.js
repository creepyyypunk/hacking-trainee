// Сэнди: аватар с эмоциями, печать текста, режимы comment и script, «вычисляет», выбор вариантов.

import { emit } from './bus.js';
import { after, animate, every, finished, loop, now, wait } from './clock.js';
import { JUNK, makeCodeLine } from './data/breach-code.js';
import { clampToScreen, makeDraggable } from './drag.js';
import { fadeOut, shake } from './effects.js';
import { typingMs } from './settings.js';
import { resetSpotlight, showSpotlight } from './spotlight.js';
import { loadState, saveState } from './store.js';
import { toLine } from './text.js';

const COMMENT_MIN_MS = 3000; // сколько держится комментарий
const COMMENT_CHAR_MS = 60;
const NEXT_MIN_MS = 2500;    // …и сколько, если за ним сразу следующий
const NEXT_CHAR_MS = 55;
const TARGET_WAIT_MS = 1000; // сколько ждём цель, которой ещё нет на экране
const CODE_MS = 80;          // «вычисляет»: новая строка кода
const CODE_ROWS = 3;
const CODE_JUNK = 0.22;      // доля мусорных символов с glitch
const NEAR_PX = 300;         // ближе — плавный переезд, дальше — телепорт
const MOVE_MS = 400;
const SIZE = 44;             // аватар
const GAP = 14;              // от аватара до текста
const TEXT_WIDTH = 320;      // ширина текста: не больше этого
const EDGE = 12;             // отступ текста от края экрана
const TEXT_ROOM = 220;       // …и не меньше: нет столько сбоку — текст с другой стороны

const $ = (id) => document.getElementById(id);

let root;
let body;
let pos = { x: 0, y: 0 };  // где сейчас аватар
let userPos = null;        // куда его поставил пользователь
let scriptActive = false;
let placement = null;      // { anchor, placement }, у которого сейчас стоит (для resize); null — сама по себе
let side = null;           // с какой стороны от цели: от неё и пляшет текст
let task = 0;              // номер текущей реплики: старые по нему понимают, что их заменили
let said = null;           // { raw, id } — последняя показанная реплика и номер её показа
let moveId = 0;            // номер переезда: новый отменяет прошлый
let moving = null;         // текущая анимация переезда
let computing = null;      // { end, panic } — идёт «вычисление»; panic — паника: говорить можно (см. compute)
let onAdvance = null;      // что сделает клик/Enter/пробел в script-режиме
let skipTyping = null;     // допечатать текущую реплику сразу (пока она печатается)
let holding = null;        // оборвать выдержку показанной реплики сейчас
let stopChoice = null;     // снимает слушатели показанного выбора
// Два канала реплик в режиме comment (см. «Сэнди» в CLAUDE.md):
// Зона (setZone): пока её блок на экране, Сэнди стоит под ним, а цели реплик только подсвечиваются
let zone = null;           // { anchor, placement: 'bottom', zone: true, moved } — moved: игрок сам её передвинул
let story = null;          // сюжетная реплика шага: { raw, line, spot, hasNext, resolve, phase } — реакцией не отменяется
let reaction = null;       // реакция на действие игрока: { raw, line } — показывается поверх сюжета

// ---------- Инициализация ----------

export function initSandy() {
  root = $('sandy');
  body = $('sandy-body');
  goHome();
  setEmotion('normal');

  const face = $('sandy-face');
  makeDraggable(face, {
    getPos: () => pos,
    getSize: () => ({ width: SIZE, height: SIZE }),
    setPos,
    onStart() {
      moveId += 1; // поставили сюда — сама уже никуда не едет
      moving?.cancel();
      placement = null;
      side = null;
      if (zone) zone.moved = true; // в зоне — дальше говорит там, куда поставили
    },
    onEnd: (end) => {
      userPos = end;
      saveState({ sandyPos: end });
    },
  });

  face.addEventListener('click', () => {
    if (scriptActive) advance();
    else if (!isMute()) emit('sandy:click'); // что сделать, решает движок (nudge — дальше по сюжету)
  });
  $('script-layer').addEventListener('click', advance);
  window.addEventListener('keydown', (event) => {
    if (!scriptActive || event.repeat) return;
    if (event.key !== 'Enter' && event.key !== ' ') return;
    if (event.target.closest?.('.choice-btn')) return; // кнопку нажмёт сам браузер
    event.preventDefault();
    advance();
  });

  window.addEventListener('resize', () => {
    userPos = clampToScreen(userPos, { width: SIZE, height: SIZE });
    setPos((placement && findPlace(placement)) ?? clampToScreen(placement ? pos : userPos, { width: SIZE, height: SIZE }));
  });
}

// На место, куда её поставил пользователь
function goHome() {
  userPos = loadState().sandyPos ?? { x: 32, y: window.innerHeight - SIZE - 40 };
  userPos = clampToScreen(userPos, { width: SIZE, height: SIZE });
  setPos(userPos);
}

// Первое появление
export async function showSandy() {
  if (!root.hidden) return;
  root.hidden = false;
  await glitchIn();
}

function advance() {
  if (!scriptActive) return;
  if (skipTyping) skipTyping();
  else onAdvance?.();
}

// ---------- Прыжок по сценарию и отладчик ----------

// Молчит, спрятана, на своём месте. Незаконченная реплика уже никогда не завершится.
export function reset() {
  story = null;    // её промис не завершится никогда: проход сценария, который её ждал, уже остановлен
  reaction = null;
  endCompute();
  clearText();
  said = null;
  stopChoice?.();
  stopChoice = null;
  $('sandy-choices').replaceChildren();
  $('sandy-hint').hidden = true;
  $('sandy-face').classList.remove('is-glitch-out', 'is-glitch-in');
  $('script-layer').hidden = true;
  $('desktop-ui').inert = false;
  resetSpotlight();
  scriptActive = false;
  placement = null;
  side = null;
  zone = null;
  moveId += 1;
  moving = null;
  setEmotion('normal');
  goHome();
  root.hidden = true;
}

// Показывает её showSandy — с анимацией, уже после применения всего состояния
export function applyState({ sandy }) {
  if (!sandy) root.hidden = true;
}

// «Пропустить»: закончить реплику и пойти дальше; выбор — первый неубегающий вариант
export function skipLine() {
  if (!scriptActive) return false;
  if (skipTyping || onAdvance) {
    advance();
    return true;
  }
  const button = $('sandy-choices').querySelector('.choice-btn:not(.is-runaway)');
  button?.click();
  return Boolean(button);
}

// Меняется с каждой новой репликой
export const getLineNumber = () => task;

// off (не на экране) | script | compute | comment | idle (молчит)
export function getMode() {
  if (!root.offsetParent) return 'off';
  if (computing) return 'compute';
  if (scriptActive) return 'script';
  return body.hidden ? 'idle' : 'comment';
}

// ---------- Режим script ----------

export function beginScript() {
  if (scriptActive) return;
  scriptActive = true;
  endCompute();
  clearText();
  $('desktop-ui').inert = true;
  $('script-layer').hidden = false;
  showSpotlight(null);
}

// stay — домой не возвращаться: следующий шаг всё равно позовёт к своей цели
export async function endScript({ stay = false } = {}) {
  clearText();
  const layer = $('script-layer');
  const fading = fadeOut(layer, 250);
  await Promise.all([fading, stay ? null : goHomeSmoothly()]);
  layer.hidden = true;
  layer.getAnimations().forEach((animation) => animation.cancel());
  setEmotion('normal');
  $('desktop-ui').inert = false;
  scriptActive = false;
}

// Завершается, когда игрок нажал «дальше» или выбрал вариант. onStart — в момент, когда началась печать
export async function sayScript({
  choice, hint, spotlight, onStart, ...raw
}) {
  const line = toLine(raw);
  const id = nextTask();
  hideBody();
  showSpotlight(spotlight);
  setEmotion(line.emotion);

  prepareText(line.text);
  if (line.anchor) {
    placement = line;
    const place = findPlace(line);
    if (place) await moveTo(place, line);
  }

  onStart?.();
  await typeLine(id);

  if (choice) {
    await choose(choice);
    return;
  }
  $('sandy-hint').hidden = !hint;
  layoutBody();
  await nextClick();
  $('sandy-hint').hidden = true;
}

function nextClick() {
  return new Promise((resolve) => {
    onAdvance = () => {
      onAdvance = null;
      resolve();
    };
  });
}

// ---------- Режим comment: два канала ----------
// story — сюжетная реплика шага (её ставит движок, по одной за раз). Реакция её не отменяет: ставит на паузу,
//   а когда реакция договорена, сюжетная показывается заново с начала. Вычисление — тоже пауза.
// reaction — реакция на действие игрока (и objective по клику). Новая реакция заменяет прошлую:
//   из нескольких подряд видна только последняя.

const holdMs = (line, short) => (short
  ? Math.max(NEXT_MIN_MS, NEXT_CHAR_MS * line.text.length)
  : Math.max(COMMENT_MIN_MS, COMMENT_CHAR_MS * line.text.length));

// Сюжетная реплика. Завершается, когда её показали и выдержали (или клик по Сэнди — «дальше»),
// а со сменой шага — сразу (dropStory). hasNext() → true, когда за ней в очереди ещё что-то: тогда держится
// меньше и не гаснет. spot — место шага: прерванную реплику без anchor договаривает там.
// onStart — когда реплика начала печататься (зовётся при каждом показе: после реакции она печатается заново).
// onTyped — когда её допечатали до конца (реакция не перебила печать): только тогда она считается сказанной
export function say(raw, {
  hasNext, spot: home, onStart, onTyped,
} = {}) {
  dropStory();
  return new Promise((resolve) => {
    story = {
      raw, line: toLine(raw), spot: home, hasNext: hasNext ?? (() => false), resolve, phase: 'wait', shown: false, onStart, onTyped,
    };
    runStory(story);
  });
}

// Шаг кончился: недоговорённая сюжетная реплика больше не вернётся после реакции.
// Если она сейчас на экране — догаснет сама
export function dropStory() {
  if (story) finishStory(story);
}

function finishStory(item) {
  if (story === item) story = null;
  item.phase = 'done';
  item.resolve();
}

async function runStory(item) {
  if (story !== item || scriptActive || isMute() || reaction) return; // покажется, когда освободится
  const id = nextTask();
  said = { raw: item.raw, id };
  // Её перебили, а Сэнди увели — договаривает на месте шага
  const target = item.line.anchor || !item.shown || !item.spot?.anchor ? item.line : item.spot;
  item.shown = true;
  item.phase = 'move';
  if (!(await present(item.line, id, target, item.onStart))) return;
  item.onTyped?.();
  item.phase = 'hold';
  const short = item.hasNext();
  await hold(holdMs(item.line, short));
  if (id !== task) return;                   // перебила реакция — покажется снова
  if (story === item) finishStory(item);     // не она — шаг уже кончился (dropStory), просто догаснет
  if (short && item.hasNext()) return;       // текст сменит следующая
  await fadeAway(id);
}

// Реакция на действие игрока. data — значения для {ключей} в тексте.
// next у реакции — её продолжение: вторая реплика (со своей эмоцией) сразу за первой, тем же каналом.
// Возвращает промис: реакция договорена или её заменили.
export function comment(raw, { data } = {}) {
  if (scriptActive || isMute()) return Promise.resolve();
  reaction = { raw, data, line: toLine(raw, data) };
  return runReaction(reaction);
}

async function runReaction(item) {
  const id = nextTask();
  said = { raw: item.raw, id };
  if (!(await present(item.line, id, item.line))) return;
  await hold(holdMs(item.line, false));
  if (id !== task || reaction !== item) return;
  if (item.raw?.next) {
    reaction = { raw: item.raw.next, data: item.data, line: toLine(item.raw.next, item.data) };
    return runReaction(reaction);
  }
  reaction = null;
  if (story) {
    runStory(story); // сюжет продолжается с той же реплики
    return;
  }
  await fadeAway(id);
}

// Переезд к цели (если есть), эмоция, печать. false — пока шли, реплику заменили. started — печать началась
async function present(line, id, target, started) {
  if (target?.anchor || zoneShown()) { // в зоне — и реплика без цели звучит с места зоны
    hideBody();
    // Текст — заранее: место выбирается так, чтобы и он ничего важного не закрыл (findPlace)
    body.classList.toggle('is-talking', Boolean(computing?.panic));
    prepareText(line.text);
    await goTo(target ?? {});
    if (id !== task) return false;
  }
  resetBody();
  setEmotion(line.emotion);
  body.classList.toggle('is-talking', Boolean(computing?.panic)); // в панике текст — над бегущим кодом
  prepareText(line.text);
  started?.();
  await typeLine(id);
  return id === task;
}

// Выдержка реплики на экране. Обрывается кликом (nudge) или следующей репликой
function hold(ms) {
  return new Promise((resolve) => {
    const stop = after(ms, done);
    function done() {
      stop();
      if (holding === done) holding = null;
      resolve();
    }
    holding = done;
  });
}

async function fadeAway(id) {
  // В панике гаснет только текст — код под ним бежит дальше
  if (computing?.panic) {
    if (id === task) body.classList.remove('is-talking');
    return;
  }
  await fadeOut(body, 500); // новая реплика отменяет угасание
  if (id !== task) return;
  clearText();
  setEmotion('normal');
}

// Новый показ: старые печать и выдержка сворачиваются и по номеру понимают, что их заменили
function nextTask() {
  task += 1;
  skipTyping = null;
  holding?.();
  onAdvance = null;
  return task;
}

// Клик по аватару (не в script): а) печатается — допечатать; б) в сюжете есть что-то дальше — к нему сразу.
// false — ничего не сделала: пусть движок покажет objective
export function nudge() {
  if (scriptActive || isMute()) return true; // тут клик ничего не делает
  if (skipTyping) {
    skipTyping();
    return true;
  }
  if (!story) return false;
  if (reaction) { // сюжет на паузе: реакцию — прочь, сюжет — дальше
    reaction = null;
    runStory(story);
    return true;
  }
  if (story.phase === 'move' || story.phase === 'wait') return true; // уже идёт к своей реплике
  if (story.hasNext()) {
    holding?.(); // выдержку — прочь, следующая сразу
    return true;
  }
  finishStory(story); // последняя реплика шага прочитана — дальше напоминание, что делать
  return false;
}

// Напоминание о том, чего сюжет ещё не договорил, молчит — вместо него сюжетная реплика: была на паузе под
// реакцией — показывается снова (реакцию — прочь); идёт сама — её не трогаем
export function showStory() {
  if (!story || !reaction || scriptActive || isMute()) return;
  reaction = null;
  runStory(story);
}

// Текст именно этой реплики сейчас на экране
export const isSaying = (raw) => !body.hidden && said?.raw === raw && said.id === task;

// На экране реакция (канал reactions): ещё печатается или держится
export const isReacting = () => Boolean(reaction);

// Молчит: ни сюжета, ни реакции, ни «вычисления», текста на экране нет (реакции idle звучат только тогда)
export const isQuiet = () => !scriptActive && !computing && !story && !reaction && body.hidden;

// Есть недоговорённая сюжетная реплика (для отладчика)
export const hasStory = () => Boolean(story);

// Занята: идёт script, «вычисление» или сюжетная реплика ещё не договорена. Очередь реакций движка ждёт этого
export const isBusy = () => scriptActive || Boolean(computing) || Boolean(story);

// ---------- «Вычисляет» ----------

// Вместо текста — бегущий код, в визоре — сканер; с glitch — ещё мусор и подёргивания.
// panic — паника (глава 3, мини-игра ключа): эмоция panic вместо сканера (капля пота, глаза дёргаются), и молчать
// она не обязана — реплики и реакции печатаются над бегущим кодом. Сильнее — setPanic(true).
// Через ms (или раньше, если начался новый шаг) — обратно к обычному режиму.
export function compute(ms, { glitch = false, panic = false } = {}) {
  if (scriptActive) return Promise.resolve();
  endCompute();
  reaction = null; // реакция обрывается насовсем, сюжетная реплика — ждёт конца вычисления
  clearText();

  const rows = Array.from({ length: CODE_ROWS }, () => codeRow(glitch));
  const draw = () => $('sandy-code').replaceChildren(...rows);
  setEmotion(panic ? 'panic' : 'computing');
  root.classList.add('is-computing');
  root.classList.toggle('is-glitchy', glitch);
  root.classList.toggle('is-panic', panic);
  body.classList.add('is-code');
  $('sandy-code').hidden = false;
  body.hidden = false;
  draw();
  layoutBody();

  return new Promise((resolve) => {
    const stopFeed = every(CODE_MS, () => {
      rows.shift();
      rows.push(codeRow(glitch));
      draw();
    });
    const stopTimer = after(ms, endCompute);
    computing = {
      panic,
      end() {
        stopFeed();
        stopTimer();
        resolve();
      },
    };
  });
}

export function endCompute() {
  if (!computing) return;
  computing.end();
  computing = null;
  root.classList.remove('is-computing', 'is-glitchy', 'is-panic', 'is-panic-hard');
  body.classList.remove('is-code', 'is-talking');
  $('sandy-code').hidden = true;
  hideBody();
  setEmotion('normal');
  if (story) runStory(story); // сюжетная реплика ждала — теперь можно
}

// Вычисляет и молчит: реплики ждут (в панике — не ждут)
const isMute = () => Boolean(computing) && !computing.panic;

// Паника сильнее (последние секунды таймера): глаза дёргаются чаще, пот градом, аватар трясёт
export function setPanic(hard) {
  root.classList.toggle('is-panic-hard', Boolean(hard && computing?.panic));
}

// С glitch часть символов — мусор, часть строк — «битые»
function codeRow(glitch) {
  const row = document.createElement('span');
  const spoil = (ch) => (Math.random() < CODE_JUNK ? JUNK[Math.floor(Math.random() * JUNK.length)] : ch);
  const text = makeCodeLine(!glitch);
  const roll = Math.random();
  row.textContent = glitch ? [...text].map(spoil).join('') : text;
  if (glitch && roll < 0.4) row.className = roll < 0.25 ? 'is-bad' : 'is-torn';
  return row;
}

// ---------- Текст ----------

// Весь текст лежит в разметке сразу (остаток прозрачный): при печати ничего не прыгает
function prepareText(text) {
  $('sandy-shown').textContent = '';
  $('sandy-rest').textContent = text;
  $('sandy-hint').hidden = true;
  $('sandy-choices').replaceChildren();
  layoutBody();
}

function typeLine(id) {
  const shown = $('sandy-shown');
  const rest = $('sandy-rest');
  const text = rest.textContent;
  const start = now();
  let skipped = false;

  resetBody();
  body.hidden = false;
  body.classList.add('is-typing');
  layoutBody();
  skipTyping = () => { skipped = true; };

  return new Promise((resolve) => {
    loop((time) => {
      if (id !== task) { // реплику заменили
        resolve();
        return false;
      }
      const count = skipped ? text.length : Math.min(text.length, Math.floor((time - start) / typingMs()));
      shown.textContent = text.slice(0, count);
      rest.textContent = text.slice(count);
      if (count < text.length) return true;
      body.classList.remove('is-typing');
      skipTyping = null;
      resolve();
      return false;
    });
  });
}

function hideBody() {
  resetBody();
  body.hidden = true;
}

function clearText() {
  nextTask(); // обрывает печать и выдержку
  hideBody();
}

// Снимает незаконченное угасание прошлого комментария
function resetBody() {
  body.getAnimations().forEach((animation) => animation.cancel());
  body.classList.remove('is-typing');
}

// ---------- Выбор вариантов ----------

// Завершается с id выбранного варианта
async function choose(options) {
  const items = options.map((option) => ({ ...option }));

  for (;;) {
    const picked = await askOnce(items);
    if (!picked.reaction) {
      $('sandy-choices').replaceChildren();
      return picked.id;
    }
    // Нажали то, что нажимать не надо: реакция, и вариант становится «правильным»
    const reaction = toLine(picked.reaction);
    picked.text = picked.becomes;
    picked.runaway = false;
    picked.reaction = null;
    const id = nextTask();
    setEmotion(reaction.emotion);
    prepareText(reaction.text);
    await typeLine(id);
  }
}

function askOnce(items) {
  const box = $('sandy-choices');
  const stops = [];
  stopChoice = () => stops.forEach((stop) => stop());

  return new Promise((resolve) => {
    for (const item of items) {
      // slot остаётся на месте, двигается только кнопка внутри
      const slot = document.createElement('span');
      const button = document.createElement('button');
      slot.className = 'choice-slot';
      button.type = 'button';
      button.className = 'choice-btn';
      button.textContent = item.text;
      button.addEventListener('click', () => {
        stopChoice();
        resolve(item);
      });
      slot.append(button);
      box.append(slot);
      if (item.runaway) stops.push(makeRunaway(slot, button));
    }
    layoutBody();
  });
}

// Кнопка убегает от курсора. Мышью её не нажать совсем (pointer-events: none),
// с клавиатуры — можно.
function makeRunaway(slot, button) {
  const SCARE_PX = 90;
  let offset = { x: 0, y: 0 };
  button.classList.add('is-runaway');

  function onMove(event) {
    const base = slot.getBoundingClientRect();
    const rect = { left: base.left + offset.x, top: base.top + offset.y, width: base.width, height: base.height };
    if (distanceToRect(event, rect) > SCARE_PX) return;

    const spot = farSpot(event, base);
    offset = { x: spot.x - base.left, y: spot.y - base.top };
    button.style.transform = `translate(${offset.x}px, ${offset.y}px)`;
  }

  window.addEventListener('pointermove', onMove);
  return () => window.removeEventListener('pointermove', onMove);
}

function distanceToRect({ clientX, clientY }, { left, top, width, height }) {
  const dx = Math.max(left - clientX, 0, clientX - left - width);
  const dy = Math.max(top - clientY, 0, clientY - top - height);
  return Math.hypot(dx, dy);
}

// Несколько случайных мест в пределах экрана: берём самое далёкое от курсора
function farSpot({ clientX, clientY }, { width, height }) {
  const margin = 24;
  let best = null;
  for (let i = 0; i < 8; i++) {
    const x = margin + Math.random() * (window.innerWidth - width - margin * 2);
    const y = margin + Math.random() * (window.innerHeight - height - margin * 2);
    const far = Math.hypot(x + width / 2 - clientX, y + height / 2 - clientY);
    if (!best || far > best.far) best = { x, y, far };
  }
  return best;
}

// ---------- Положение ----------

function setPos({ x, y }) {
  pos = { x, y };
  root.style.transform = `translate(${pos.x}px, ${pos.y}px)`;
  layoutBody();
}

// Текст справа от аватара; совсем нет места — слева. По вертикали не выходит за экран.
// Стоит слева от цели — текст тоже влево, стоит над ней — растёт вверх: цель не закрываем.
function layoutBody() {
  if (body.hidden) return;
  const { left, top, maxWidth, toLeft } = bodyLayout(pos, side, measureBody);
  body.style.maxWidth = `${maxWidth}px`;
  body.style.left = `${left - pos.x}px`;
  body.style.top = `${top - pos.y}px`;
  body.classList.toggle('is-left', toLeft);
}

// Где окажется текст, если аватар стоит в at, а цель с этой стороны (side): прямоугольник на экране.
// measure(maxWidth) → { width, height } текста при такой ширине
function bodyLayout(at, where, measure) {
  // Места с нужной стороны мало, но читать можно — текст просто станет уже
  const room = { right: window.innerWidth - EDGE - at.x - SIZE - GAP, left: at.x - GAP - EDGE };
  const [first, second] = where === 'left' ? ['left', 'right'] : ['right', 'left'];
  const chosen = room[first] >= TEXT_ROOM ? first : second;
  const maxWidth = Math.min(TEXT_WIDTH, Math.max(TEXT_ROOM, room[chosen]));
  const { width, height } = measure(maxWidth);
  const toLeft = chosen === 'left';
  const wanted = where === 'top' ? at.y + SIZE - height : at.y;
  const top = Math.min(Math.max(wanted, EDGE), Math.max(EDGE, window.innerHeight - EDGE - height));
  const left = toLeft ? at.x - GAP - width : at.x + SIZE + GAP;
  return {
    left, top, width, height, maxWidth, toLeft,
  };
}

// Размер текста при такой ширине. Текста нет (встаёт к цели шага, реплика ещё впереди) — типичная реплика
const TYPICAL = { width: 300, height: 72 };
function measureBody(maxWidth) {
  const empty = !body.classList.contains('is-code')
    && !$('sandy-shown').textContent && !$('sandy-rest').textContent;
  if (empty) return { width: Math.min(TYPICAL.width, maxWidth), height: TYPICAL.height };
  const hidden = body.hidden;
  const old = body.style.maxWidth;
  if (hidden) {
    body.style.visibility = 'hidden';
    body.hidden = false;
  }
  body.style.maxWidth = `${maxWidth}px`;
  const size = { width: body.offsetWidth, height: body.offsetHeight };
  body.style.maxWidth = old;
  if (hidden) {
    body.hidden = true;
    body.style.visibility = '';
  }
  return size;
}

const OPPOSITE = { top: 'bottom', bottom: 'top', left: 'right', right: 'left' };

// ---------- Где встать: кандидаты и проверка пересечений ----------
// Группа Сэнди — аватар и текст рядом. Места-кандидаты перебираются по порядку (нужная сторона цели, обратная,
// остальные, те же стороны со сдвигом к краям цели, края окна, где цель), и берётся первое, где группа ничего
// важного не закрывает:
// - жёстко (hard) — саму цель (у placement 'content' — только её содержимое), блоки avoid у места;
// - мягко (soft) — интерактивное в окне цели (KEEP_CLEAR): поля, кнопки, списки файлов, текст заметки, игровое поле.
// Чистого места нет — с наименьшим перекрытием (жёсткое во много раз хуже мягкого). Зона — только жёсткое.
// Перетащила игрок — стоит, где поставили (это решают goTo и перетаскивание, не findPlace).

const WINDOWS = '.rw, .window, .card, #scout-window, #map-trap';
// Только то, с чем игрок что-то делает (и текст заметки, который читает). Логи и переписка — нет: иначе рядом с целью
// не остаётся ни одного «чистого» места и Сэнди уезжает от неё на край окна
const KEEP_CLEAR = [
  'input', 'select', 'textarea', 'button:not(:disabled)', '[role="listitem"]', '.np-text',
  '.kg-board', '.kg-slots', '.kg-layers', '.gk-list', '.gk-telemetry',
].join(', ');
const GAP_CONTENT = 10; // от содержимого (placement 'content') до аватара
const DISTANCE = 24;    // от цели до аватара
const HARD = 1000;      // во сколько раз жёсткое перекрытие хуже мягкого

// Видимая часть элемента: обрезана прокручиваемыми предками и экраном
function clipRect(el) {
  let { left, top, right, bottom } = el.getBoundingClientRect();
  for (let node = el.parentElement; node && node !== document.body; node = node.parentElement) {
    const { overflowX, overflowY } = getComputedStyle(node);
    if (overflowX === 'visible' && overflowY === 'visible') continue;
    const box = node.getBoundingClientRect();
    left = Math.max(left, box.left);
    top = Math.max(top, box.top);
    right = Math.min(right, box.right);
    bottom = Math.min(bottom, box.bottom);
  }
  return {
    left: Math.max(left, 0), top: Math.max(top, 0),
    right: Math.min(right, window.innerWidth), bottom: Math.min(bottom, window.innerHeight),
  };
}

// Содержимое элемента — от его левого края до правого, от верха до низа последней видимой строки (файла).
// Пусто — полоска у верха
function contentRect(el) {
  const clip = clipRect(el);
  const range = document.createRange();
  range.selectNodeContents(el);
  let bottom = -Infinity;
  for (const rect of range.getClientRects()) {
    if (!rect.width || !rect.height || rect.top >= clip.bottom || rect.bottom <= clip.top) continue;
    bottom = Math.max(bottom, Math.min(rect.bottom, clip.bottom));
  }
  if (bottom === -Infinity) bottom = clip.top;
  return {
    left: clip.left, top: clip.top, right: clip.right, bottom, width: clip.right - clip.left, height: bottom - clip.top,
  };
}

function overlap(a, b) {
  const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
  const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
  return w > 0 && h > 0 ? w * h : 0;
}

const shownRects = (selector, inside = document) => (selector ? [...inside.querySelectorAll(selector)] : [])
  .filter((el) => el.getClientRects().length)
  .map(clipRect)
  .filter(({ left, top, right, bottom }) => right > left && bottom > top);

// Кандидаты вокруг rect: { x, y, side }. wanted — нужная сторона (или 'content' — под содержимым, по левому краю),
// frame — окно, где цель: вдоль его краёв, снаружи и внутри, — ближайшее свободное место
function candidates(rect, wanted, frame) {
  const centerX = rect.left + rect.width / 2 - SIZE / 2;
  const centerY = rect.top + rect.height / 2 - SIZE / 2;
  const sides = {
    top: { x: centerX, y: rect.top - DISTANCE - SIZE },
    bottom: { x: centerX, y: rect.bottom + DISTANCE },
    left: { x: rect.left - DISTANCE - SIZE, y: centerY },
    right: { x: rect.right + DISTANCE, y: centerY },
  };
  const list = [];
  if (wanted === 'content') list.push({ x: rect.left, y: rect.bottom + GAP_CONTENT, side: 'bottom' });
  const order = wanted === 'content' ? ['bottom', 'right', 'left', 'top'] : [wanted, OPPOSITE[wanted], 'bottom', 'top', 'right', 'left'];
  for (const name of new Set(order)) list.push({ ...sides[name], side: name });
  list.push(
    { x: rect.left, y: sides.bottom.y, side: 'bottom' },
    { x: rect.right - SIZE, y: sides.bottom.y, side: 'bottom' },
    { x: rect.left, y: sides.top.y, side: 'top' },
    { x: rect.right - SIZE, y: sides.top.y, side: 'top' },
    { x: sides.right.x, y: rect.top, side: 'right' },
    { x: sides.right.x, y: rect.bottom - SIZE, side: 'right' },
    { x: sides.left.x, y: rect.top, side: 'left' },
    { x: sides.left.x, y: rect.bottom - SIZE, side: 'left' },
  );
  if (frame) {
    const pad = 14;
    list.push(
      { x: rect.left, y: frame.bottom + DISTANCE / 2, side: 'bottom' },
      { x: frame.right + DISTANCE / 2, y: centerY, side: 'right' },
      { x: frame.left - DISTANCE / 2 - SIZE, y: centerY, side: 'left' },
      { x: rect.left, y: frame.top - DISTANCE / 2 - SIZE, side: 'top' },
      { x: frame.left + pad, y: frame.bottom - pad - SIZE, side: 'top' },
      { x: frame.right - pad - SIZE, y: frame.bottom - pad - SIZE, side: 'top' },
      { x: frame.right - pad - SIZE, y: frame.top + pad + 36, side: 'left' },
    );
  }
  return list.map((place) => ({ ...clampToScreen(place, { width: SIZE, height: SIZE }), side: place.side }));
}

// Лучшее место из кандидатов: первое чистое, иначе — с наименьшим перекрытием.
// firstFree — первое без жёстких перекрытий (зона: её место важнее мягкого)
function pickPlace(list, hard, soft, { firstFree = false } = {}) {
  const sizes = new Map(); // ширина текста → его размер: мерить один раз
  const measure = (maxWidth) => {
    if (!sizes.has(maxWidth)) sizes.set(maxWidth, measureBody(maxWidth));
    return sizes.get(maxWidth);
  };
  let best = null;
  for (const place of list) {
    const text = bodyLayout(place, place.side, measure);
    const group = [
      { left: place.x, top: place.y, right: place.x + SIZE, bottom: place.y + SIZE },
      { left: text.left, top: text.top, right: text.left + text.width, bottom: text.top + text.height },
    ];
    const cost = (rects) => group.reduce((sum, part) => sum + rects.reduce((acc, rect) => acc + overlap(part, rect), 0), 0);
    const hardCost = cost(hard);
    const score = hardCost * HARD + cost(soft);
    if (!score || (firstFree && !hardCost)) return place;
    if (!best || score < best.score) best = { place, score };
  }
  return best?.place ?? null;
}

// anchor — селектор или массив селекторов по приоритету: первый, у которого есть видимый элемент
function firstShown(anchor) {
  for (const selector of [anchor].flat()) {
    const el = [...document.querySelectorAll(selector)].find((item) => item.getBoundingClientRect().width > 0);
    if (el) return el;
  }
  return null;
}

// Куда встать, чтобы оказаться рядом с anchor: { x, y, side }. Цели нет или она не видна — null.
// У места может быть avoid — селекторы блоков, которые нельзя закрывать (кроме самой цели)
function findPlace(spot) {
  const { anchor, placement: wanted = 'bottom', avoid } = spot;
  if (anchor === 'center') {
    // Ширина группы фиксированная — чтобы от реплики к реплике Сэнди не ёрзала
    return {
      x: (window.innerWidth - SIZE - GAP - TEXT_WIDTH) / 2,
      y: window.innerHeight / 2 - SIZE,
    };
  }
  const el = firstShown(anchor);
  if (!el) return null;
  const rect = wanted === 'content' ? contentRect(el) : el.getBoundingClientRect();
  const frameEl = el.closest(WINDOWS);
  const frame = frameEl && frameEl !== el ? frameEl.getBoundingClientRect() : null;
  const avoidRects = shownRects([avoid].flat().filter(Boolean).join(', '));
  // Зона: блок зоны и avoid — жёстко (у зоны с cover сам блок — мягко: тонкую строку можно задеть, если под ней
  // тесно), интерактивное окна не считается — место зоны важнее
  if (spot.zone) {
    const [hard, soft] = spot.cover ? [avoidRects, [rect]] : [[rect, ...avoidRects], []];
    return pickPlace(candidates(rect, wanted, frame), hard, soft, { firstFree: true });
  }
  // Мягкое — интерактивное в окне цели, кроме самой цели, её предков и потомков (их и так закрывать нельзя)
  const soft = !frameEl ? [] : [...frameEl.querySelectorAll(KEEP_CLEAR)]
    .filter((item) => !item.contains(el) && !el.contains(item) && item.getClientRects().length)
    .map(clipRect)
    .filter(({ left, top, right, bottom }) => right > left && bottom > top);
  return pickPlace(candidates(rect, wanted, frame), [rect, ...avoidRects], soft);
}

// Встать к цели. Её ещё нет (слой карты меняется) — немного подождать, потом остаться на месте
// (orHome — не ждать и вернуться домой)
async function goTo(spot, { orHome = false } = {}) {
  if (zoneShown()) {
    pulseTarget(spot);
    if (zone.moved) { // её сюда поставили — стоит, где стоит
      layoutBody();
      return;
    }
    spot = zone;
  }
  const id = ++moveId;
  const start = now();
  let place = findPlace(spot);
  if (!place && orHome) {
    await goHomeSmoothly();
    return;
  }
  while (!place && now() - start < TARGET_WAIT_MS) {
    await wait(80);
    if (id !== moveId) return;
    place = findPlace(spot);
  }
  if (!place) return;
  placement = spot;
  await moveTo(place, spot);
}

// ---------- Зона ----------
// Пока на экране блок zone, все реплики Сэнди говорит с одного места: под ним, по центру его ширины (не влезает —
// над ним; закрыла бы блоки avoid — ближайшее свободное место, как у обычной цели). Цель реплики к себе не зовёт,
// а коротко пульсирует мятным. Утащили мышью — до закрытия зоны говорит там, куда поставили.
// Зоны: блок перебора «Брутфорса» (builder.js), телеметрия пульта Гераньки (geranka.js), строка правил мини-игры
// ключа (keygame.js).

const PULSE = { ms: 650, times: 2 };

// selector — блок зоны; null — зоны нет. avoid — что ещё не закрывать. Та же зона ещё раз (перерисовка раздела) —
// ничего не сбрасывает
// cover — сам блок можно задеть, когда под ним тесно (тонкая строка, как правила мини-игры)
export function setZone(selector, { avoid = [], cover = false } = {}) {
  if (zone?.anchor === selector) return;
  zone = selector ? {
    anchor: selector, placement: 'bottom', avoid, cover, zone: true, moved: false,
  } : null;
}

// Убрать зону, только если она всё ещё эта (её уже могла сменить другая)
export function clearZone(selector) {
  if (zone?.anchor === selector) zone = null;
}

const visibleRect = (anchor) => {
  const el = firstShown(anchor);
  return el && { el, rect: el.getBoundingClientRect() };
};

const zoneShown = () => Boolean(zone && !scriptActive && visibleRect(zone.anchor));

// Цель реплики (кроме самого блока зоны и того, что внутри него) — мягкая мятная пульсация
function pulseTarget(spot) {
  if (!spot?.anchor || spot.zone || spot.anchor === 'center') return;
  const target = visibleRect(spot.anchor)?.el;
  if (!target || target.closest(zone.anchor)) return;
  animate(target, {
    boxShadow: ['0 0 0 0 rgba(124, 224, 195, 0)', '0 0 0 4px rgba(124, 224, 195, .45)', '0 0 0 12px rgba(124, 224, 195, 0)'],
  }, { duration: PULSE.ms, iterations: PULSE.times, easing: 'ease-out' });
}

function goHomeSmoothly() {
  placement = null;
  return moveTo(userPos);
}

// Цель выросла или сдвинулась (в карточке появился новый блок): встать заново у той же цели.
// Перетащили мышью (места нет) — стоит, где стоит
export function refit() {
  if (scriptActive || !placement) return;
  if (zoneShown() && placement === zone && zone.moved) return;
  const place = findPlace(placement);
  if (place) moveTo(place);
}

// Место на новом шаге: у его цели, а если её нет — дома
export async function stand(spot, options) {
  if (scriptActive) return;
  await (spot?.anchor ? goTo(spot, options) : goHomeSmoothly());
}

// teleport — телепортом, даже если близко
async function moveTo(next, { teleport = false } = {}) {
  const id = ++moveId;
  const from = getComputedStyle(root).transform;
  moving?.cancel();
  side = next.side ?? null;
  const distance = Math.hypot(next.x - pos.x, next.y - pos.y);
  if (distance < 1) {
    layoutBody();
    return;
  }

  if (teleport || distance >= NEAR_PX) {
    await glitchOut();
    if (id !== moveId) return;
    setPos(next);
    await glitchIn();
    return;
  }

  setPos(next);
  const ride = animate(
    root,
    { transform: [from, root.style.transform] },
    { duration: MOVE_MS, easing: 'cubic-bezier(.4, 0, .2, 1)' },
  );
  moving = ride;
  await finished(ride); // доехала или отменили перетаскиванием
  if (moving === ride) moving = null;
}

const glitchOut = () => glitchFace('is-glitch-out', 150);
const glitchIn = () => glitchFace('is-glitch-in', 200);

async function glitchFace(className, ms) {
  const face = $('sandy-face');
  face.classList.add(className);
  await wait(ms);
  face.classList.remove(className);
}

// ---------- Лицо ----------
// Пиксельный аватар: глаза 5×5 в визоре, причёска — в index.html.
// Один рисунок — правый глаз зеркальный; два — левый и правый отдельно.

const EYES = {
  normal: [['.....', '.###.', '.###.', '.###.', '.....']],
  happy: [['.....', '..#..', '.###.', '##.##', '.....']],
  shock: [['#####', '#...#', '#.#.#', '#...#', '#####']],
  sly: [
    ['.....', '.....', '#####', '.###.', '.....'],
    ['.....', '#####', '.####', '.###.', '.....'],
  ],
  angry: [['#....', '###..', '#####', '.###.', '.....']],
  panic: [['.###.', '#...#', '#.#.#', '#...#', '.###.']], // круглые глаза; дёргаются и потеют — sandy.css
};

// Вместо глаз — бегущий сканер
const SCANNER = `
  <rect class="sandy-scan-track" x="3.5" y="10.6" width="15" height=".8"/>
  <rect class="sandy-scan" x="3.5" y="8.5" width="3.5" height="5"/>`;

export const EMOTIONS = [...Object.keys(EYES), 'computing'];

export function setEmotion(name = 'normal') {
  if (computing?.panic) name = 'panic'; // в панике — паника, что бы ни было в реплике
  if (name === 'angry') shake($('sandy-face'), 4, 420);
  if (name === 'computing') {
    $('sandy').dataset.emotion = name;
    $('sandy-eyes').innerHTML = SCANNER;
    return;
  }
  $('sandy').dataset.emotion = name;
  $('sandy-eyes').innerHTML = eyesMarkup(name);
}

// Глаза эмоции разметкой SVG (для копий аватара — Сэнди за заслоном, глава 4)
export function eyesMarkup(name = 'normal') {
  const [left, right = left.map((row) => [...row].reverse().join(''))] = EYES[name] ?? EYES.normal;
  return eyeRects(left, 4) + eyeRects(right, 13);
}

function eyeRects(rows, x0) {
  return rows
    .flatMap((row, y) => [...row].map((cell, x) => (
      cell === '#' ? `<rect x="${x0 + x}" y="${8.5 + y}" width="1" height="1"/>` : '')))
    .join('');
}
