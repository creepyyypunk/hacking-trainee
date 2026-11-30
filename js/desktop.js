// Главный экран: шапка, вкладки, окна разделов.

import { emit } from './bus.js';
import { createTabCards } from './cards.js';
import { APP_TITLE, PLAYER_IP, TABS } from './config.js';

const LOCK_ICON = `<svg class="tab-lock" viewBox="0 0 12 14" aria-hidden="true"><path d="M3.5 6V4a2.5 2.5 0 0 1 5 0v2"/><rect x="1.5" y="6" width="9" height="7" rx="1.5"/></svg>`;

const locked = new Set();
const mounts = new Map(); // раздел → функция, которая наполняет его окно
let openId = null;
let unmount = null;

// mount({ body, titleEl, infoEl }) наполняет окно и возвращает функцию, которую вызовут при закрытии
export function registerTab(id, mount) {
  mounts.set(id, mount);
}

const $ = (id) => document.getElementById(id);
const tabEl = (id) => $(`tab-${id}`);

export function initDesktop() {
  $('app-title').textContent = APP_TITLE;
  $('player-ip').textContent = PLAYER_IP;

  for (const { id, title, danger } of TABS) {
    const tab = document.createElement('button');
    tab.type = 'button';
    tab.id = `tab-${id}`;
    tab.className = danger ? 'tab tab-danger' : 'tab';
    tab.innerHTML = `<span>${title}</span>${danger ? LOCK_ICON : ''}`;
    tab.addEventListener('click', () => onTabClick(id));
    $('tabs').append(tab);
  }
}

function onTabClick(id) {
  if (locked.has(id)) emit(`tab:blocked:${id}`);
  else if (openId === id) closeTab();
  else openTab(id);
}

// ---------- Окна ----------

export function openTab(id) {
  if (openId === id) return;
  closeTab();

  openId = id;
  tabEl(id).classList.add('is-active');
  tabEl(id).classList.remove('is-pulsing');
  $('workspace-empty').hidden = true;
  const el = createWindow(id);
  $('workspace').append(el);
  // Наполняем уже вставленное окно: модулю нужны его размеры
  unmount = mounts.get(id)?.({
    body: el.querySelector('.window-body'),
    titleEl: el.querySelector('.window-title'),
    infoEl: el.querySelector('.window-info'),
  });
  emit(`tab:open:${id}`);
}

export function closeTab() {
  if (!openId) return;
  const id = openId;
  removeWindow();
  emit(`tab:close:${id}`);
}

function removeWindow() {
  tabEl(openId).classList.remove('is-active');
  openId = null;
  unmount?.();
  unmount = null;
  $('workspace').querySelector('.window').remove();
  $('workspace-empty').hidden = false;
}

function createWindow(id) {
  const { title } = TABS.find((tab) => tab.id === id);
  const el = document.createElement('section');
  el.className = 'window';
  el.dataset.tab = id;
  el.innerHTML = `
    <header class="window-head">
      <h2 class="window-title">${title}</h2>
      <span class="window-info"></span>
      <button class="icon-btn" type="button" aria-label="Закрыть">✕</button>
    </header>
    <div class="window-body">
      ${mounts.has(id) ? '' : '<p class="window-stub">раздел ещё не подключён</p>'}
    </div>`;
  el.querySelector('.icon-btn').addEventListener('click', closeTab);
  el.querySelector('.window-body').append(...createTabCards(id));
  return el;
}

// ---------- Управление из сценария ----------

const toIds = (ids) => (ids === 'all' ? TABS.map((tab) => tab.id) : ids);

function lockTabs(ids) {
  for (const id of toIds(ids)) {
    locked.add(id);
    if (openId === id) closeTab();
    tabEl(id).classList.add('is-locked');
  }
}

function unlockTabs(ids) {
  for (const id of toIds(ids)) {
    locked.delete(id);
    tabEl(id).classList.remove('is-locked');
  }
}

// Во время сцен: вкладки и закрытие окна недоступны
export function freezeTabs(frozen) {
  document.querySelector('.topbar').inert = frozen;
  const head = document.querySelector('.window-head');
  if (head) head.inert = frozen;
}

// Мягко пульсирует, пока её не откроют
export function pulseTab(id) {
  tabEl(id).classList.add('is-pulsing');
}

// ---------- Прыжок по сценарию ----------

// Окно закрыто (без событий), вкладки открыты и не пульсируют
export function reset() {
  if (openId) removeWindow();
  freezeTabs(false);
  unlockTabs('all');
  for (const { id } of TABS) tabEl(id).classList.remove('is-pulsing');
}

// locked — все заблокированные вкладки; open — открыть раздел, null — закрыть, нет поля — не трогать
export function applyState({ tabs: { locked: lockedIds, open } }) {
  if (lockedIds) {
    const closed = toIds(lockedIds);
    unlockTabs(toIds('all').filter((id) => !closed.includes(id)));
    lockTabs(closed);
  }
  if (open) openTab(open);
  else if (open === null) closeTab();
}
