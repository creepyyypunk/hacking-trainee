// Открепляемые карточки. Карточка лежит в окне раздела; булавка делает её плавающей
// поверх всех вкладок. Справки — из help-cards.js (id без префикса), остальные виды
// регистрируют модули: id «<вид>:<ключ>», например node:router.

import { emit } from './bus.js';
import { animate } from './clock.js';
import { clampToScreen, makeDraggable } from './drag.js';
import { shake } from './effects.js';
import { HELP_CARDS } from './help-cards.js';
import { loadState, saveState } from './store.js';

const MAX_FLOATING = 3;
const PIN_ICON = `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 2h4l-.5 4.5L12 9H4l2.5-2.5zM8 9v5"/></svg>`;

const floating = new Map(); // id → { el, pos }
const sources = new Map();  // вид → (ключ) → { title, fill(body), hidden }; hidden — название глитчит
let layer = null;

// Регистрировать до initCards, иначе сохранённые карточки этого вида не восстановятся
export function registerCards(kind, getContent) {
  sources.set(kind, getContent);
}

function getContent(id) {
  const [kind, key] = id.split(':');
  if (key) return sources.get(kind)?.(key) ?? null;

  const help = HELP_CARDS[id];
  return help && { title: help.title, fill: (body) => fillHelp(body, help.text) };
}

function fillHelp(body, text) {
  const p = document.createElement('p');
  p.className = 'card-text';
  p.textContent = text;
  body.append(p);
}

export function initCards() {
  layer = document.getElementById('cards-layer');

  for (const { id, x, y } of loadState().cards ?? []) {
    if (getContent(id) && floating.size < MAX_FLOATING) addFloating(id, { x, y });
  }

  window.addEventListener('resize', () => {
    for (const card of floating.values()) moveCard(card, card.pos);
  });
}

// Карточки раздела для вставки в его окно
export function createTabCards(tab) {
  return Object.keys(HELP_CARDS)
    .filter((id) => HELP_CARDS[id].tab === tab)
    .map(createInlineCard);
}

// Карточка на своём месте в окне раздела: открепили — тут её не видно, вернули — снова тут
export function createInlineCard(id) {
  const el = createCard(id);
  el.dataset.inline = id;
  el.hidden = floating.has(id);
  el.querySelector('.card-pin').addEventListener('click', () => pin(id, el));
  return el;
}

// Карточка для модуля: он сам ставит её куда нужно. onPin — открепили, onClose — нажали ✕
export function createLooseCard(id, { onPin, onClose }) {
  const el = createCard(id);
  el.classList.add('is-loose');
  el.querySelector('.card-pin').addEventListener('click', () => {
    if (pin(id, el)) onPin();
  });
  addCloseButton(el, onClose);
  return el;
}

export const isFloating = (id) => floating.has(id);

// Если карточка уже плавает — подсветить её
export function flashCard(id) {
  const card = floating.get(id);
  if (!card) return;
  raise(card.el);
  animate(card.el, { borderColor: ['#7CE0C3', '#2E3135'] }, { duration: 900 });
}

// Перерисовать содержимое карточек (что-то изменилось по сюжету)
export function refreshCards(prefix) {
  document.querySelectorAll(`.card[data-card^="${prefix}"]`).forEach(fillCard);
  clampCards(); // могли измениться размеры
}

function fillCard(el) {
  const { title, fill, hidden } = getContent(el.dataset.card);
  const body = el.querySelector('.card-body');
  const titleEl = el.querySelector('.card-title');
  titleEl.textContent = title;
  titleEl.dataset.text = title;
  titleEl.classList.toggle('glitch-soft', Boolean(hidden));
  body.replaceChildren();
  fill(body);
}

function createCard(id) {
  const el = document.createElement('article');
  el.className = 'card';
  el.dataset.card = id;
  el.innerHTML = `
    <div class="card-inner">
      <header class="card-head">
        <span class="card-title"></span>
        <button class="icon-btn card-pin" type="button" title="Открепить" aria-label="Открепить">${PIN_ICON}</button>
      </header>
      <div class="card-body"></div>
    </div>`;
  fillCard(el);
  return el;
}

function addCloseButton(el, onClose) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'icon-btn card-close';
  button.setAttribute('aria-label', 'Закрыть');
  button.textContent = '✕';
  button.addEventListener('click', onClose);
  el.querySelector('.card-head').append(button);
}

function pin(id, inline) {
  if (floating.size >= MAX_FLOATING) {
    shake(inline.querySelector('.card-inner'), 4, 250); // саму карточку может двигать transform
    emit('card:limit', { id });
    return false;
  }
  const { left, top } = inline.getBoundingClientRect();
  addFloating(id, { x: left, y: top });
  inline.hidden = true;
  saveCards();
  emit(`card:pin:${id}`);
  return true;
}

function unpin(id) {
  floating.get(id).el.remove();
  floating.delete(id);
  // Если раздел открыт, карточка возвращается на своё место в нём
  const inline = document.querySelector(`[data-inline="${id}"]`);
  if (inline) inline.hidden = false;
  saveCards();
  emit(`card:unpin:${id}`);
}

function addFloating(id, pos) {
  const el = createCard(id);
  const head = el.querySelector('.card-head');
  const pinButton = el.querySelector('.card-pin');
  const card = { el, pos };
  floating.set(id, card);

  el.classList.add('is-floating');
  pinButton.title = 'Закрепить обратно';
  pinButton.setAttribute('aria-label', 'Закрепить обратно');
  pinButton.addEventListener('click', () => unpin(id));
  addCloseButton(el, () => unpin(id));

  layer.append(el);
  raise(el);
  moveCard(card, pos);

  makeDraggable(head, {
    getPos: () => card.pos,
    getSize: () => ({ width: el.offsetWidth, height: el.offsetHeight }),
    setPos: (next) => moveCard(card, next),
    onStart: () => raise(el),
    onEnd: saveCards,
  });
}

// Поверх остальных карточек (и окна «Разведчик» — оно в том же слое). Именно z-index: перестановка в DOM обрывает захват курсора
let topZ = 0;

export function raise(el) {
  topZ += 1;
  el.style.zIndex = topZ;
}

function moveCard(card, pos) {
  // На скрытом экране размеров ещё нет (0×0) — тогда оставляем как есть, поправит clampCards
  const { offsetWidth: width, offsetHeight: height } = card.el;
  card.pos = width ? clampToScreen(pos, { width, height }) : pos;
  card.el.style.transform = `translate(${card.pos.x}px, ${card.pos.y}px)`;
}

// Вызывается, когда главный экран стал виден
export function clampCards() {
  for (const card of floating.values()) moveCard(card, card.pos);
}

// Вернуть все открепленные карточки на место
export function closeAllCards() {
  for (const id of [...floating.keys()]) unpin(id);
}

export const countCards = () => floating.size;

// Без событий: для сценария ничего не произошло
export function reset() {
  for (const { el } of floating.values()) el.remove();
  floating.clear();
  saveCards();
}

// cards — какие карточки уже открепили: [{ id, x, y }]; нет поля — не трогать
export function applyState({ cards }) {
  if (!cards) return;
  reset();
  for (const { id, x, y } of cards) addFloating(id, { x, y });
  saveCards();
}

function saveCards() {
  saveState({ cards: [...floating].map(([id, { pos }]) => ({ id, ...pos })) });
}
