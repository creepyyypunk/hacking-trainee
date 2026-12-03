// Вкладка «Телеграм» главного экрана (глава 3, часть 2): разделы «Снос» и «Докс». Всё бутафория.
// Модель — girls.js (там же, какой раздел открыт), Снос — snos.js, Докс — dox.js. Подписи — tgToolTexts в story.js.
// Снос открывается, когда девочки написали сеснею; Докс — когда переписки вторых аккаунтов выгружены.

import { emit, on } from '../bus.js';
import { registerCards } from '../cards.js';
import { freezeTabs, registerTab } from '../desktop.js';
import { tgToolTexts as TEXT } from '../story.js';
import { doxCard, playDox, renderDox, resetDox } from './dox.js';
import { setSection, state, subscribe } from './girls.js';
import { renderSnos, resetSnos } from './snos.js';

const SECTIONS = ['snos', 'dox'];

let view = null;  // открытое окно: { listEl, mainEl, render }
let busy = false; // идёт анимация раздела: перерисовка подождёт, вкладки заморожены
let dirty = false;

export function initTelegramTool() {
  registerTab('telegram', mount);
  registerCards('dox', doxCard); // до initCards: откреплённые карточки докса восстанавливаются вместе с остальными
  on('dox:play:run', playDox);
  subscribe(() => {
    if (!view) return;
    if (busy) dirty = true;
    else view.render();
  });
}

// Окно закрывает desktop.reset
export function reset() {
  busy = false;
  dirty = false;
  resetSnos();
  resetDox();
}

// Закрыт раздел: Снос — пока девочки не написали, Докс — пока нечего пробивать
const isLocked = (id) => (id === 'snos' ? !Object.keys(state.status).length : state.dox === 'off');

// Открытый раздел; не выбран — первый доступный
const current = () => state.section ?? SECTIONS.find((id) => !isLocked(id)) ?? null;

// Пока идёт анимация, окно не перерисовывается и не закрывается, разделы не переключить
function setBusy(next) {
  busy = next;
  freezeTabs(next);
  if (!view) return;
  view.listEl.inert = next;
  view.mainEl.inert = next;
  if (!next && dirty) {
    dirty = false;
    view.render();
  }
}

// То, что нужно разделам от окна
const ctx = {
  render: () => view?.render(),
  setBusy,
  getMain: () => view?.mainEl ?? null,
};

// ---------- Окно ----------

function mount({ body }) {
  body.classList.add('is-builder');
  const root = document.createElement('div');
  root.className = 'builder tt';
  root.innerHTML = `
    <nav class="builder-list" aria-label="${TEXT.sections}"></nav>
    <div class="builder-main tt-main"></div>`;
  body.prepend(root);

  const listEl = root.querySelector('.builder-list');
  const mainEl = root.querySelector('.builder-main');
  for (const id of SECTIONS) listEl.append(createItem(id));

  function render() {
    const open = current();
    listEl.querySelectorAll('.builder-item').forEach((el) => {
      el.classList.toggle('is-active', el.dataset.section === open);
      el.classList.toggle('is-locked', isLocked(el.dataset.section));
    });
    // Перерисовка посреди ввода (пришёл ответ девочки) не должна выбивать курсор из поля
    const typing = mainEl.contains(document.activeElement) ? document.activeElement.id : '';
    mainEl.replaceChildren();
    if (open === 'snos' && !isLocked('snos')) renderSnos(mainEl, ctx);
    else if (open === 'dox' && !isLocked('dox')) renderDox(mainEl, ctx);
    else addText(mainEl, 'p', 'window-stub', open ? TEXT.locked : TEXT.empty);
    if (typing) mainEl.querySelector(`#${typing}`)?.focus();
  }

  view = { listEl, mainEl, render };
  render();
  return () => {
    view = null;
  };
}

function createItem(id) {
  const el = document.createElement('button');
  el.type = 'button';
  el.className = 'builder-item';
  el.dataset.section = id;
  addText(el, 'span', '', TEXT[id].title);
  el.addEventListener('click', () => openSection(id));
  return el;
}

function openSection(id) {
  if (isLocked(id)) {
    emit(`tgtool:locked:${id}`);
    return;
  }
  if (current() !== id) {
    setSection(id);
    view.render();
  }
  emit(`tgtool:open:${id}`);
}

function addText(parent, tag, className, text) {
  const el = document.createElement(tag);
  el.className = className;
  el.textContent = text;
  parent.append(el);
  return el;
}
