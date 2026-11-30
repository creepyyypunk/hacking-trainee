// Открепляемые карточки-справки. Карточка лежит в окне раздела; булавка делает её
// плавающей поверх всех вкладок. Тексты — в help-cards.js.

import { emit } from './bus.js';
import { clampToScreen, makeDraggable } from './drag.js';
import { shake } from './effects.js';
import { HELP_CARDS } from './help-cards.js';
import { loadState, saveState } from './store.js';

const MAX_FLOATING = 3;
const PIN_ICON = `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 2h4l-.5 4.5L12 9H4l2.5-2.5zM8 9v5"/></svg>`;

const floating = new Map(); // id → { el, pos }
let layer = null;

export function initCards() {
  layer = document.getElementById('cards-layer');

  for (const { id, x, y } of loadState().cards ?? []) {
    if (HELP_CARDS[id] && floating.size < MAX_FLOATING) addFloating(id, { x, y });
  }

  window.addEventListener('resize', () => {
    for (const card of floating.values()) moveCard(card, card.pos);
  });
}

// Карточки раздела для вставки в его окно
export function createTabCards(tab) {
  return Object.keys(HELP_CARDS)
    .filter((id) => HELP_CARDS[id].tab === tab)
    .map((id) => {
      const el = createCard(id);
      el.dataset.inline = id;
      el.hidden = floating.has(id);
      el.querySelector('.card-pin').addEventListener('click', () => pin(id, el));
      return el;
    });
}

function createCard(id) {
  const { title, text } = HELP_CARDS[id];
  const el = document.createElement('article');
  el.className = 'card';
  el.innerHTML = `
    <header class="card-head">
      <span class="card-title"></span>
      <button class="icon-btn card-pin" type="button" title="Открепить" aria-label="Открепить">${PIN_ICON}</button>
    </header>
    <p class="card-text"></p>`;
  el.querySelector('.card-title').textContent = title;
  el.querySelector('.card-text').textContent = text;
  return el;
}

function pin(id, inline) {
  if (floating.size >= MAX_FLOATING) {
    shake(inline, 4, 250);
    emit('card:limit', { id });
    return;
  }
  const { left, top } = inline.getBoundingClientRect();
  addFloating(id, { x: left, y: top });
  inline.hidden = true;
  saveCards();
  emit(`card:pin:${id}`);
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
  head.insertAdjacentHTML(
    'beforeend',
    '<button class="icon-btn card-close" type="button" aria-label="Закрыть">✕</button>',
  );
  head.querySelector('.card-close').addEventListener('click', () => unpin(id));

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

// Поверх остальных карточек. Именно z-index: перестановка в DOM обрывает захват курсора
let topZ = 0;

function raise(el) {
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

function saveCards() {
  saveState({ cards: [...floating].map(([id, { pos }]) => ({ id, ...pos })) });
}
