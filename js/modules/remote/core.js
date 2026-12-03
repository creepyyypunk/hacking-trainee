// Удалённый рабочий стол: состояние и окна приложений внутри него (свои, не окна разделов главного экрана).
// Окно перетаскивается за заголовок, сворачивается, закрывается, поднимается кликом.
// Приложение регистрирует себя: registerApp(id, { title(win), icon, size(desk), render(body, win), dialog }).
// Окно — по id; у окон-экземпляров id вида «приложение:что» (doc:todo — документ в Блокноте), приложение — до «:».
// render зовут на каждую правку состояния из сценария: поля ввода в окне — с id, чтобы фокус пережил перерисовку.

import { emit } from '../../bus.js';
import { makeDraggable } from '../../drag.js';
import { icon } from './icons.js';

const defaults = () => ({
  open: false,     // стол есть (после первого «Войти» на станции)
  view: 'full',    // full — на экране, mini — свёрнут в плашку в шапке, off — отключились (вернуться — «Войти» на карте)
  windows: [],     // открытые окна: explorer, notepad, viewer, locked, telegram, doc:<id> (документ из проводника)
  folder: 'root',  // папка в проводнике (ключ FOLDERS в data/files.js)
  note: null,      // открытая заметка в Блокноте (id из data/notes.js); документы — отдельными окнами doc:<id>
  photo: null,     // фото, которое пытались открыть (окно ошибки viewer: файл повреждён)
  scan: 'off',     // скан зашифрованной папки: off (кнопки нет) | ready | running | done
  telegram: false, // Телеграм на панели задач активен
  // Глава 3, Телеграм (remote/telegram.js)
  tg: 'out',          // экран: out (не вошли) | phone (номер) | code (код из SMS) | in (вошли в секретный аккаунт)
  history: 'cleared', // переписки: cleared (история очищена) | restored (восстановлена из кэша)
  chat: null,         // открытый чат (id из data/chats)
  at: null,           // куда прокручен открытый чат: null — как пролистала сама (с начала), 'key' — к сообщению с ключом
  // Глава 4: зашифрованная папка. locked | opening (ключ принят, анимация — как только папку видно) | open
  vault: 'locked',
});

export const state = defaults();

const apps = new Map();
const wins = new Map();      // id → { el, body, pos, min, max }
const positions = new Map(); // где окно стояло: закрыли и открыли — на том же месте
let deskEl = null;
let onChange = null;         // панель задач перерисовывает себя
let topZ = 0;
let focused = null;
let busy = false;            // идёт сцена: окна не закрыть и не свернуть

export function registerApp(id, app) {
  apps.set(id, app);
}

const appOf = (id) => apps.get(id) ?? apps.get(id.split(':')[0]);

export function resetCore() {
  Object.assign(state, defaults());
  wins.clear();
  positions.clear();
  deskEl = null;
  onChange = null;
  focused = null;
  busy = false;
}

// Стол на экране (или null — убран)
export function setDesk(el, changed) {
  deskEl = el;
  onChange = changed;
  if (!el) {
    wins.clear();
    focused = null;
  }
}

export const isWinOpen = (id) => wins.has(id);
export const isWinShown = (id) => wins.has(id) && !wins.get(id).min;
export const isFocused = (id) => focused === id && isWinShown(id);
export const isBusy = () => busy;

// ---------- Открыть, свернуть, закрыть ----------

// Открывает или разворачивает окно и поднимает его; содержимое перерисовывается.
// silent — без события (окно открывает сцена, а не игрок)
export function openApp(id, { silent = false } = {}) {
  if (!state.windows.includes(id)) state.windows = [...state.windows, id];
  if (!deskEl) return;
  const win = wins.get(id) ?? createWin(id);
  win.min = false;
  win.el.hidden = false;
  render(id);
  focus(id);
  if (!silent) emit(`remote:open:${id}`);
}

export function minimizeApp(id) {
  const win = wins.get(id);
  if (!win || busy) return;
  win.min = true;
  win.el.hidden = true;
  if (focused === id) focused = null;
  changed();
}

export function closeApp(id) {
  if (busy) return;
  removeWin(id);
  state.windows = state.windows.filter((item) => item !== id);
  changed();
  emit(`remote:close:${id}`);
}

function removeWin(id) {
  wins.get(id)?.el.remove();
  wins.delete(id);
  if (focused === id) focused = null;
}

export function focus(id) {
  const win = wins.get(id);
  if (!win) return;
  topZ += 1;
  win.el.style.zIndex = topZ;
  focused = id;
  for (const [other, item] of wins) item.el.classList.toggle('is-focused', other === id);
  changed();
}

// Перерисовать содержимое (что-то изменилось по сюжету)
export function render(id) {
  const win = wins.get(id);
  const app = appOf(id);
  if (!win || !app) return;
  win.el.querySelector('.rw-title').textContent = app.title(id);
  // Перерисовка посреди ввода (сменился шаг) не должна выбивать курсор из поля
  const typing = win.body.contains(document.activeElement) ? document.activeElement.id : '';
  win.body.replaceChildren();
  app.render(win.body, id);
  if (typing) win.body.querySelector(`#${typing}`)?.focus();
}

export const renderAll = () => wins.forEach((win, id) => render(id));

// Окна — как в состоянии: лишние закрыть, недостающие открыть (без событий).
// Новых окон нет, а активное на месте — оно и остаётся сверху: смена шага не перекладывает окна игрока
export function syncWindows() {
  if (!deskEl) return;
  for (const id of [...wins.keys()]) if (!state.windows.includes(id)) removeWin(id);
  let created = false;
  for (const id of state.windows) {
    if (!wins.has(id)) {
      createWin(id);
      created = true;
    }
    render(id);
  }
  const last = state.windows.at(-1);
  if (last && (created || !wins.has(focused))) focus(last);
  else changed();
}

// На время сцены: кнопки окон недоступны
export function setWinsBusy(next) {
  busy = next;
  deskEl?.querySelectorAll('.rw-btn').forEach((button) => { button.disabled = next; });
}

function changed() {
  onChange?.();
}

// ---------- Окно ----------

function createWin(id) {
  const app = appOf(id);
  const el = document.createElement('section');
  el.className = `rw ${app.dialog ? 'is-dialog' : ''}`;
  el.dataset.app = id;
  el.dataset.kind = id.split(':')[0];
  el.innerHTML = `
    <header class="rw-head">
      ${icon(app.icon, 'rw-icon')}
      <span class="rw-title"></span>
      ${app.dialog ? '' : `<button class="rw-btn" type="button" data-do="min" aria-label="Свернуть">${icon('minimize')}</button>`}
      ${app.dialog ? '' : `<button class="rw-btn" type="button" data-do="max" aria-label="Развернуть">${icon('maximize')}</button>`}
      <button class="rw-btn rw-close" type="button" data-do="close" aria-label="Закрыть">${icon('close')}</button>
    </header>
    <div class="rw-body"></div>`;
  const win = { el, body: el.querySelector('.rw-body'), pos: null, min: false, max: false };
  wins.set(id, win);
  deskEl.append(el);

  const desk = deskSize();
  const { w, h } = app.size(desk);
  el.style.width = `${w}px`;
  el.style.height = `${h}px`;
  move(win, positions.get(id) ?? defaultPos(w, h, desk));

  el.addEventListener('pointerdown', () => { if (focused !== id) focus(id); });
  el.querySelector('[data-do="close"]').addEventListener('click', () => closeApp(id));
  el.querySelector('[data-do="min"]')?.addEventListener('click', () => minimizeApp(id));
  el.querySelector('[data-do="max"]')?.addEventListener('click', () => toggleMax(win));
  if (!app.dialog) {
    el.querySelector('.rw-head').addEventListener('dblclick', (event) => {
      if (!event.target.closest('button')) toggleMax(win);
    });
  }
  el.querySelectorAll('.rw-btn').forEach((button) => { button.disabled = busy; });
  makeDraggable(el.querySelector('.rw-head'), {
    getPos: () => win.pos,
    getSize: () => ({ width: el.offsetWidth, height: el.offsetHeight }),
    setPos: (next) => move(win, next),
    onEnd: () => positions.set(id, win.pos),
    clamp: clampToDesk,
  });
  return win;
}

// Стол свёрнут — размеров у него нет: прикидываем по экрану (шапка, отступы, заголовок, панель задач)
function deskSize() {
  if (deskEl.clientWidth) return { w: deskEl.clientWidth, h: deskEl.clientHeight };
  return { w: window.innerWidth - 50, h: window.innerHeight - 48 - 50 - 40 - 48 };
}

// По центру, каждое следующее — чуть ниже и правее
function defaultPos(w, h, desk) {
  const shift = (wins.size - 1) * 28;
  return clampToDesk({ x: (desk.w - w) / 2 + shift, y: (desk.h - h) / 2 - 20 + shift }, { width: w, height: h });
}

// Окно целиком на столе; больше стола — прижато к левому верхнему углу
function clampToDesk(pos, { width, height }) {
  const { w, h } = deskSize();
  return {
    x: Math.max(0, Math.min(pos.x, w - width)),
    y: Math.max(0, Math.min(pos.y, h - height)),
  };
}

// Развёрнутое окно — на весь стол, до верхнего края панели задач (стол над ней и кончается)
function toggleMax(win) {
  win.max = !win.max;
  win.el.classList.toggle('is-max', win.max);
  const button = win.el.querySelector('[data-do="max"]');
  button.innerHTML = icon(win.max ? 'unmaximize' : 'maximize');
  button.setAttribute('aria-label', win.max ? 'Восстановить' : 'Развернуть');
  if (!win.max) move(win, win.pos);
}

function move(win, next) {
  if (win.max) return; // развёрнутое не таскается
  win.pos = clampToDesk(next, { width: win.el.offsetWidth, height: win.el.offsetHeight });
  win.el.style.transform = `translate(${win.pos.x}px, ${win.pos.y}px)`;
}

// Стол поменял размер (окно браузера) — окна не должны уехать за край
export function clampWindows() {
  if (!deskEl?.clientWidth) return;
  for (const win of wins.values()) if (!win.min) move(win, win.pos);
}
