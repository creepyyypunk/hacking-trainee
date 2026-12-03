// Проводник на доксер-станции: боковая панель, адресная строка, список файлов. Всё бутафория.
// Данные — data/files.js, подписи — remoteTexts.explorer в story.js.
// Файлы для дешифратора (decrypt у элемента: header.dump после скана, cache.tdb после входа в Телеграм)
// можно перетащить мышью на вкладку «Дешифратор» или в его зону загрузки — или нажать кнопку на плашке над списком.
// Так же export.json (dox у элемента, глава 3) — на вкладку «Телеграм» или в зону загрузки «Докса».
// Глава 4: ключ принят — зашифрованная папка открывается (state.vault: opening → open). Анимация — как только её
// строку видно на экране (стол развёрнут, окно открыто): замок рассыпается, имя расшифровывается в «для_бульбика».

import { emit } from '../../bus.js';
import { animate, wait } from '../../clock.js';
import {
  FOLDERS, HOME_PATH, LOCKED, SIDEBAR, VAULT,
} from '../../data/files.js';
import { decryptText } from '../../effects.js';
import { VAULT_TIMING } from '../../final-config.js';
import { createSmear } from '../../smear.js';
import { play } from '../../sound.js';
import { remoteTexts } from '../../story.js';
import { fillText } from '../../text.js';
import { canSend, hasFile, sendToDecrypt } from '../decrypt.js';
import { canSendDox, hasDoxFile, sendToDox } from '../dox.js';
import { state as girls } from '../girls.js';
import {
  closeApp, isWinOpen, openApp, render as renderWin, state,
} from './core.js';
import { docWin } from './notepad.js';
import { icon } from './icons.js';

const TEXT = remoteTexts.explorer;
const DRAG_PX = 4; // дальше — это уже перетаскивание, а не клик

let selectedId = null; // выделенная строка в текущей папке
let photoTried = false; // уже пробовали открыть фото: первая попытка — своя реакция Сэнди (до перезагрузки)
let unlocking = false;  // идёт анимация открытия папки (глава 4)

export function resetExplorer() {
  selectedId = null;
  photoTried = false;
  unlocking = false;
  dropGhost();
}

export const explorerApp = {
  icon: 'explorer',
  title: () => folderTitle(state.folder),
  size: ({ w, h }) => ({ w: Math.min(860, w - 40), h: Math.min(500, h - 30) }),
  render: renderExplorer,
};

const folderTitle = (id) => (id === LOCKED.id ? '' : FOLDERS[id].title);

// Элементы папки, которые сейчас видны: header.dump — только после скана, export.json — после экспорта
const AFTER = {
  scan: () => state.scan === 'done',
  export: () => girls.exported,
};
// Открытая ключом папка (глава 4) — обычная папка «для_бульбика» вместо зашифрованной
const vaultOpen = () => state.vault === 'open';
const visibleItems = (id) => FOLDERS[id].items
  .filter((item) => !item.after || AFTER[item.after]())
  .map((item) => (item.kind === 'locked' && vaultOpen() ? VAULT : item));

// Куда файл можно отправить: поле элемента → { можно ли, уже там ли, отправить, куда бросать, подписи }
const SENDS = {
  decrypt: {
    can: canSend, has: hasFile, send: sendToDecrypt, targets: '#tab-decrypt, .dc-drop', text: () => TEXT.send,
  },
  dox: {
    can: canSendDox, has: hasDoxFile, send: sendToDox, targets: '#tab-telegram, .dx-drop', text: () => TEXT.sendDox,
  },
};

// Файл можно отправить (decrypt — в дешифратор, dox — в Докс), и это уже позволено по сюжету
function sendOf(item) {
  const to = Object.keys(SENDS).find((key) => item[key] && SENDS[key].can(item[key]));
  return to ? { ...SENDS[to], to, id: item[to] } : null;
}

// ---------- Разметка ----------

function renderExplorer(body) {
  const scanning = state.scan === 'running';
  const items = visibleItems(state.folder);
  body.innerHTML = `
    <div class="fx">
      <div class="fx-bar">
        <button class="fx-up" type="button" aria-label="${TEXT.up}" ${FOLDERS[state.folder].parent ? '' : 'disabled'}>${icon('up')}</button>
        <nav class="fx-path" aria-label="${TEXT.path}"></nav>
      </div>
      <div class="fx-main">
        <nav class="fx-side" aria-label="${TEXT.side}"></nav>
        <div class="fx-view">
          <div class="fx-row fx-head" aria-hidden="true">
            ${TEXT.columns.map((name) => `<span>${name}</span>`).join('')}
          </div>
          <div class="fx-list" role="list"></div>
        </div>
      </div>
      <footer class="fx-status">
        <span class="fx-count">${fillText(TEXT.count, { count: items.length })}</span>
        <span class="fx-scan" ${scanning ? '' : 'hidden'}>
          <span class="fx-scan-text">${TEXT.scanning}</span>
          <span class="fx-scan-bar"><span class="fx-scan-fill"></span></span>
        </span>
      </footer>
    </div>`;

  const root = body.querySelector('.fx');
  root.querySelector('.fx-main').inert = scanning; // пока идёт скан — никуда не уйти
  root.querySelector('.fx-bar').inert = scanning;
  root.querySelector('.fx-up').addEventListener('click', () => navigate(FOLDERS[state.folder].parent));
  fillPath(root.querySelector('.fx-path'));
  fillSide(root.querySelector('.fx-side'));

  const list = root.querySelector('.fx-list');
  const ready = items.find(sendOf);
  if (ready) root.querySelector('.fx-view').prepend(createBanner(sendOf(ready)));
  for (const item of items) list.append(createRow(item));
  if (!items.length) addText(list, 'p', 'fx-empty', TEXT.empty);
  if (state.vault === 'opening' && isShown(root)) unlockVault(root);
}

// Видно на экране: стол развёрнут, окно не свёрнуто
const isShown = (el) => el.isConnected && !el.closest('[hidden]');

function fillPath(nav) {
  const chain = [];
  for (let id = state.folder; id; id = FOLDERS[id].parent) chain.unshift(id);
  for (const name of HOME_PATH) addCrumb(nav, name, null);
  chain.forEach((id) => addCrumb(nav, FOLDERS[id].title, id === state.folder ? null : id));
}

function addCrumb(nav, name, target) {
  if (nav.childElementCount) nav.insertAdjacentHTML('beforeend', icon('chevron', 'fx-sep'));
  const crumb = addText(nav, target ? 'button' : 'span', 'fx-crumb', name);
  if (!target) return;
  crumb.type = 'button';
  crumb.addEventListener('click', () => navigate(target));
}

function fillSide(nav) {
  for (const slot of SIDEBAR) {
    const id = slot === LOCKED.id && vaultOpen() ? VAULT.id : slot; // открытая ключом — обычная папка
    const locked = id === LOCKED.id;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `fx-side-item ${locked ? 'is-locked' : ''} ${id === state.folder ? 'is-active' : ''}`;
    button.dataset.id = id;
    button.innerHTML = icon(locked ? 'locked' : id === 'root' ? 'home' : 'folder');
    if (locked) button.append(createSmear(LOCKED.smear));
    else addText(button, 'span', '', FOLDERS[id].title);
    button.addEventListener('click', () => (locked ? openLocked() : navigate(id)));
    nav.append(button);
  }
}

// Строка списка: имя, дата, тип, размер
function createRow(item) {
  const row = document.createElement('div');
  const locked = item.kind === 'locked';
  const folder = item.kind === 'folder';
  row.className = `fx-row fx-item ${locked ? 'is-locked' : ''} ${item.broken ? 'is-broken' : ''} ${item.id === selectedId ? 'is-selected' : ''}`;
  row.dataset.id = item.id;
  row.dataset.kind = item.kind;
  row.setAttribute('role', 'listitem');
  row.tabIndex = 0;

  const name = addText(row, 'span', 'fx-name', '');
  name.innerHTML = icon(locked ? 'locked' : item.broken ? 'broken' : item.kind);
  if (locked) name.append(createSmear(LOCKED.smear));
  else addText(name, 'span', 'fx-label', folder ? FOLDERS[item.id].title : item.name);
  if (locked) addScan(name);

  addText(row, 'span', '', item.date);
  addText(row, 'span', '', locked ? LOCKED.type : folder ? TEXT.folderType : item.type);
  addText(row, 'span', 'fx-size', locked ? LOCKED.size : folder ? '' : item.size);

  // Фото — как в настоящем проводнике: клик выделяет, двойной клик (или Enter) открывает. Остальное — по клику
  row.addEventListener('click', (event) => {
    if (event.target.closest('button')) return;
    if (item.kind === 'image') select(item.id);
    else openItem(item);
  });
  if (item.kind === 'image') {
    row.addEventListener('dblclick', (event) => {
      if (!event.target.closest('button')) openItem(item);
    });
  }
  row.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && event.target === row) openItem(item);
  });
  const send = sendOf(item);
  if (send) {
    row.classList.add('is-draggable');
    makeFileDrag(row, send);
  }
  return row;
}

// «Сканировать» у зашифрованной папки — когда брутфорс не справился
function addScan(parent) {
  if (state.scan !== 'ready' && state.scan !== 'running') return;
  const button = addText(parent, 'button', 'rd-action fx-scan-btn', '');
  button.type = 'button';
  button.dataset.action = 'scan';
  button.innerHTML = `${icon('scan')}<span>${TEXT.scan}</span>`;
  button.disabled = state.scan === 'running';
  button.addEventListener('click', startScan);
}

export function startScan() {
  if (state.scan !== 'ready') return;
  play('key');
  emit('remote:scan:locked'); // сцену запустит сценарий
}

// Плашка над списком: в этой папке есть файл для дешифратора (header.dump, cache.tdb) или Докса (export.json)
function createBanner(send) {
  const { id } = send;
  const text = TEXT.banners[id];
  const labels = send.text();
  const banner = document.createElement('div');
  banner.className = 'fx-banner';
  banner.innerHTML = `
    ${icon('dump')}
    <div class="fx-banner-text">
      <p class="fx-banner-title"></p>
      <p class="fx-banner-sub"></p>
    </div>
    <button class="rd-action is-accent" type="button" data-action="send">${icon('send')}<span></span></button>`;
  banner.querySelector('.fx-banner-title').textContent = text.title;
  banner.querySelector('.fx-banner-sub').textContent = text.text;
  const button = banner.querySelector('button');
  button.querySelector('span').textContent = send.has(id) ? labels.sent : labels.send;
  button.addEventListener('click', () => send.send(id));
  addText(banner, 'p', 'fx-banner-hint', labels.hint);
  return banner;
}

// ---------- Действия ----------

function navigate(id) {
  if (!id || id === state.folder) return;
  state.folder = id;
  selectedId = null;
  renderWin('explorer');
  emit(`remote:folder:${id}`);
}

function openLocked() {
  if (unlocking) return; // уже открывается
  play('error');
  openApp('locked');
}

// ---------- Глава 4: папка открывается ----------

// Замок рассыпается осколками, смаз расшифровывается в имя, красный уходит. В конце — обычная папка (open).
// Перерисовка посреди анимации покажет папку ещё запертой, а в конце — уже открытой
async function unlockVault(root) {
  if (unlocking) return;
  unlocking = true;
  const T = VAULT_TIMING;
  const targets = [root.querySelector('.fx-item[data-kind="locked"]'), root.querySelector('.fx-side-item.is-locked')]
    .filter(Boolean);
  if (isWinOpen('locked')) closeApp('locked');
  play('dot');
  targets.forEach(crumble);
  await wait(T.crumble);

  play('key');
  for (const el of targets) {
    el.classList.remove('is-locked');
    el.querySelector('.rd-icon')?.remove();
    const holder = el.querySelector('.fx-name') ?? el;
    holder.insertAdjacentHTML('afterbegin', icon('folder'));
    animate(holder.querySelector('.rd-icon'), { opacity: [0, 1], transform: ['scale(.6)', 'none'] }, { duration: 260, easing: 'ease-out' });
    const smear = el.querySelector('.smear');
    const label = document.createElement('span');
    label.className = el.matches('.fx-item') ? 'fx-label' : '';
    smear?.replaceWith(label);
    decryptText(label, FOLDERS.vault.title, T.name);
  }
  await wait(T.name + T.hold);

  state.vault = 'open';
  unlocking = false;
  renderWin('explorer');
  play('confirm');
  emit('remote:vault:open');
}

// Осколки замка разлетаются от иконки, сама иконка гаснет
function crumble(el) {
  const T = VAULT_TIMING;
  const svg = el.querySelector('.rd-icon');
  el.classList.add('is-unlocking');
  if (!svg) return;
  const box = el.getBoundingClientRect();
  const rect = svg.getBoundingClientRect();
  const cx = rect.left - box.left + rect.width / 2;
  const cy = rect.top - box.top + rect.height / 2;
  for (let i = 0; i < T.shards; i++) {
    const shard = document.createElement('span');
    shard.className = 'fx-shard';
    shard.style.left = `${cx + (Math.random() - 0.5) * rect.width * 0.6}px`;
    shard.style.top = `${cy + (Math.random() - 0.5) * rect.height * 0.6}px`;
    el.append(shard);
    const angle = Math.random() * Math.PI * 2;
    const far = 10 + Math.random() * 18;
    const fly = animate(shard, {
      transform: ['none', `translate(${Math.cos(angle) * far}px, ${Math.sin(angle) * far + 8}px) rotate(${Math.random() * 360}deg)`],
      opacity: [1, 0],
    }, { duration: T.crumble * (0.6 + Math.random() * 0.4), easing: 'cubic-bezier(.2, .7, .4, 1)', fill: 'forwards' });
    fly.finished.then(() => shard.remove(), () => shard.remove());
  }
  animate(svg, { opacity: [1, 0], transform: ['none', 'scale(1.35)'], filter: ['none', 'blur(2px)'] }, {
    duration: T.crumble * 0.5, easing: 'ease-in', fill: 'forwards',
  });
}

// Стол снова на экране (развернули, переподключились): ждущая папка откроется у игрока на глазах
export function showVaultIfPending() {
  if (state.vault === 'opening' && !unlocking) renderWin('explorer');
}

function select(id) {
  selectedId = id;
  document.querySelectorAll('.fx-item').forEach((row) => row.classList.toggle('is-selected', row.dataset.id === id));
}

function openItem(item) {
  select(item.id);
  switch (item.kind) {
    case 'folder':
      navigate(item.id);
      return;
    case 'locked':
      openLocked();
      return;
    case 'image': // не открывается: окно ошибки. Первая попытка — общая реакция «тут что-то про подарок»
      play('error');
      state.photo = item.id;
      openApp('viewer', { silent: true });
      if (!photoTried) {
        photoTried = true;
        emit('remote:image:first', { name: item.name });
        return;
      }
      break;
    case 'doc': // каждый .txt — в своём окне Блокнота, без списка заметок
      openApp(docWin(item.id), { silent: true });
      break;
    default:
      play('key');
  }
  emit(`remote:${item.kind}:${item.id}`, { name: item.name });
}

// Для сцены скана: строка зашифрованной папки и полоса в строке состояния
export function getScanView() {
  const root = document.querySelector('.rw[data-app="explorer"] .fx');
  if (!root) return null;
  return {
    row: root.querySelector('.fx-item[data-kind="locked"]'),
    status: root.querySelector('.fx-scan'),
    text: root.querySelector('.fx-scan-text'),
    fill: root.querySelector('.fx-scan-fill'),
  };
}

// ---------- Перетаскивание файла в дешифратор или Докс ----------

let ghost = null;
let dropTargets = ''; // куда можно бросить то, что сейчас тащат

function makeFileDrag(row, send) {
  let start = null;
  let dragged = false;

  row.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || event.target.closest('button')) return;
    start = { x: event.clientX, y: event.clientY };
    dragged = false;
    row.setPointerCapture(event.pointerId);
  });
  row.addEventListener('pointermove', (event) => {
    if (!start) return;
    if (!dragged) {
      if (Math.hypot(event.clientX - start.x, event.clientY - start.y) <= DRAG_PX) return;
      dragged = true;
      select(row.dataset.id);
      createGhost(row, send);
    }
    moveGhost(event);
  });
  const finish = (event, drop) => {
    if (!start) return;
    start = null;
    if (!dragged) return;
    const target = drop && findTarget(event);
    dropGhost();
    if (target) send.send(send.id);
  };
  row.addEventListener('pointerup', (event) => finish(event, true));
  row.addEventListener('pointercancel', (event) => finish(event, false));
  // После перетаскивания браузер шлёт click — он не должен открыть файл
  row.addEventListener('click', (event) => {
    if (dragged) event.stopImmediatePropagation();
    dragged = false;
  }, true);
}

// data-drag на body — куда тащим: подсвечиваются только свои вкладка и зона загрузки
function createGhost(row, send) {
  ghost = document.createElement('div');
  ghost.className = 'file-ghost';
  ghost.innerHTML = row.querySelector('.fx-name').innerHTML;
  document.body.append(ghost);
  document.body.classList.add('is-dragging-file');
  document.body.dataset.drag = send.to;
  dropTargets = send.targets;
}

function findTarget({ clientX, clientY }) {
  return document.elementFromPoint(clientX, clientY)?.closest(dropTargets) ?? null;
}

function moveGhost(event) {
  ghost.style.transform = `translate(${event.clientX + 12}px, ${event.clientY + 10}px)`;
  const target = findTarget(event);
  document.querySelectorAll('.is-drop-over').forEach((el) => { if (el !== target) el.classList.remove('is-drop-over'); });
  target?.classList.add('is-drop-over');
}

// Убирает призрак файла и подсветку целей (и при прыжке посреди перетаскивания)
function dropGhost() {
  ghost?.remove();
  ghost = null;
  document.querySelectorAll('.file-ghost').forEach((el) => el.remove());
  document.body.classList.remove('is-dragging-file');
  delete document.body.dataset.drag;
  document.querySelectorAll('.is-drop-over').forEach((el) => el.classList.remove('is-drop-over'));
}

function addText(parent, tag, className, text) {
  const el = document.createElement(tag);
  el.className = className;
  el.textContent = text;
  parent.append(el);
  return el;
}
