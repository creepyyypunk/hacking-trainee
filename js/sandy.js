// Сэнди: аватар с эмоциями, печать текста, режимы script и comment, выбор вариантов.

import { animate, finished, loop, now, wait } from './clock.js';
import { clampToScreen, makeDraggable } from './drag.js';
import { fadeOut } from './effects.js';
import { resetSpotlight, showSpotlight } from './spotlight.js';
import { loadState, saveState } from './store.js';

const CHAR_MS = 30;          // печать: мс на символ
const COMMENT_MIN_MS = 3000; // сколько держится комментарий
const COMMENT_CHAR_MS = 60;
const NEAR_PX = 300;         // ближе — плавный переезд, дальше — телепорт
const MOVE_MS = 400;
const SIZE = 44;             // аватар
const GAP = 14;              // от аватара до текста
const TEXT_WIDTH = 320;      // как max-width у .sandy-body
const EDGE = 12;             // отступ текста от края экрана

const $ = (id) => document.getElementById(id);

let root;
let body;
let pos = { x: 0, y: 0 };  // где сейчас аватар
let userPos = null;        // куда его поставил пользователь
let scriptActive = false;
let placement = null;      // anchor/placement текущей script-реплики (для resize)
let task = 0;              // номер текущей реплики: старые по нему понимают, что их заменили
let moving = null;         // текущая анимация переезда
let onAdvance = null;      // что сделает клик/Enter/пробел в script-режиме
let stopChoice = null;     // снимает слушатели показанного выбора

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
    onStart: () => moving?.cancel(),
    onEnd: (end) => {
      userPos = end;
      saveState({ sandyPos: end });
    },
  });

  face.addEventListener('click', advance);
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
    setPos(scriptActive && placement ? findPlace(placement) ?? pos : clampToScreen(pos, { width: SIZE, height: SIZE }));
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
  if (scriptActive) onAdvance?.();
}

// ---------- Прыжок по сценарию и отладчик ----------

// Молчит, спрятана, на своём месте. Незаконченная реплика уже никогда не завершится.
export function reset() {
  clearText();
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
  if (onAdvance) {
    onAdvance();
    return true;
  }
  const button = $('sandy-choices').querySelector('.choice-btn:not(.is-runaway)');
  button?.click();
  return Boolean(button);
}

// Меняется с каждой новой репликой
export const getLineNumber = () => task;

// off (не на экране) | script | comment | idle (молчит)
export function getMode() {
  if (!root.offsetParent) return 'off';
  if (scriptActive) return 'script';
  return body.hidden ? 'idle' : 'comment';
}

// ---------- Режим script ----------

export function beginScript() {
  if (scriptActive) return;
  scriptActive = true;
  clearText();
  $('desktop-ui').inert = true;
  $('script-layer').hidden = false;
  showSpotlight(null);
}

export async function endScript() {
  clearText();
  placement = null;
  const layer = $('script-layer');
  const fading = fadeOut(layer, 250);
  await Promise.all([fading, moveTo(userPos)]);
  layer.hidden = true;
  layer.getAnimations().forEach((animation) => animation.cancel());
  setEmotion('normal');
  $('desktop-ui').inert = false;
  scriptActive = false;
}

// Завершается, когда игрок нажал «дальше» или выбрал вариант
export async function sayScript(line) {
  const id = ++task;
  onAdvance = null;
  hideBody();
  showSpotlight(line.spotlight);
  setEmotion(line.emotion);

  prepareText(line.text);
  if (line.anchor) {
    placement = line;
    const place = findPlace(line);
    if (place) await moveTo(place);
  }

  await typeLine(id);

  if (line.choice) {
    await choose(line.choice);
    return;
  }
  $('sandy-hint').hidden = !line.hint;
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

// ---------- Режим comment ----------

// Завершается, когда комментарий погас или его заменили
export async function comment(line) {
  if (scriptActive) return;
  const id = ++task;
  resetBody();
  setEmotion(line.emotion);
  prepareText(line.text);
  await typeLine(id);

  await wait(Math.max(COMMENT_MIN_MS, COMMENT_CHAR_MS * line.text.length));
  if (id !== task) return;
  await fadeOut(body, 500); // новая реплика отменяет угасание
  if (id !== task) return;
  clearText();
  setEmotion('normal');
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
  onAdvance = () => { skipped = true; };

  return new Promise((resolve) => {
    loop((time) => {
      if (id !== task) { // реплику заменили
        resolve();
        return false;
      }
      const count = skipped ? text.length : Math.min(text.length, Math.floor((time - start) / CHAR_MS));
      shown.textContent = text.slice(0, count);
      rest.textContent = text.slice(count);
      if (count < text.length) return true;
      body.classList.remove('is-typing');
      onAdvance = null;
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
  task += 1; // обрывает печать и ожидание комментария
  onAdvance = null;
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
    const { reaction } = picked;
    picked.text = picked.becomes;
    picked.runaway = false;
    picked.reaction = null;
    const id = ++task;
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

function setPos(next) {
  pos = next;
  root.style.transform = `translate(${pos.x}px, ${pos.y}px)`;
  layoutBody();
}

// Текст справа от аватара; не помещается — слева. По вертикали не выходит за экран.
function layoutBody() {
  if (body.hidden) return;
  const { offsetWidth: width, offsetHeight: height } = body;
  const fitsRight = pos.x + SIZE + GAP + width + EDGE <= window.innerWidth;
  const top = Math.min(Math.max(pos.y, EDGE), Math.max(EDGE, window.innerHeight - EDGE - height));

  body.style.left = `${fitsRight ? SIZE + GAP : -GAP - width}px`;
  body.style.top = `${top - pos.y}px`;
  body.classList.toggle('is-left', !fitsRight);
}

// Куда встать, чтобы оказаться рядом с anchor
function findPlace({ anchor, placement: side = 'bottom' }) {
  if (anchor === 'center') {
    // Ширина группы фиксированная — чтобы от реплики к реплике Сэнди не ёрзала
    return {
      x: (window.innerWidth - SIZE - GAP - TEXT_WIDTH) / 2,
      y: window.innerHeight / 2 - SIZE,
    };
  }
  const target = document.querySelector(anchor);
  if (!target) return null;

  const rect = target.getBoundingClientRect();
  const distance = 24;
  const centerX = rect.left + rect.width / 2 - SIZE / 2;
  const centerY = rect.top + rect.height / 2 - SIZE / 2;
  const place = {
    top: { x: centerX, y: rect.top - distance - SIZE },
    bottom: { x: centerX, y: rect.bottom + distance },
    left: { x: rect.left - distance - SIZE, y: centerY },
    right: { x: rect.right + distance, y: centerY },
  }[side];
  return clampToScreen(place, { width: SIZE, height: SIZE });
}

async function moveTo(next) {
  const distance = Math.hypot(next.x - pos.x, next.y - pos.y);
  if (distance < 1) return;

  if (distance >= NEAR_PX) {
    await glitchOut();
    setPos(next);
    await glitchIn();
    return;
  }

  const from = root.style.transform;
  setPos(next);
  moving = animate(
    root,
    { transform: [from, root.style.transform] },
    { duration: MOVE_MS, easing: 'cubic-bezier(.4, 0, .2, 1)' },
  );
  await finished(moving); // доехала или отменили перетаскиванием
  moving = null;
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
// Пиксельная заглушка: глаза 5×5 в визоре. TODO: заменить на спрайты из assets/sandy/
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
};

export const EMOTIONS = Object.keys(EYES);

export function setEmotion(name = 'normal') {
  const [left, right = left.map((row) => [...row].reverse().join(''))] = EYES[name] ?? EYES.normal;
  $('sandy').dataset.emotion = name;
  $('sandy-eyes').innerHTML = eyeRects(left, 4) + eyeRects(right, 13);
}

function eyeRects(rows, x0) {
  return rows
    .flatMap((row, y) => [...row].map((cell, x) => (
      cell === '#' ? `<rect x="${x0 + x}" y="${8.5 + y}" width="1" height="1"/>` : '')))
    .join('');
}
