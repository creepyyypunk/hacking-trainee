// Удалённый рабочий стол доксер-станции (глава 2). Всё бутафория: это просто окна с заготовленными файлами.
// Окно во всю рабочую область поверх окон разделов. Его можно свернуть в плашку в шапке (тогда доступны вкладки
// главного экрана) или отключиться — всё на столе при этом остаётся как было. Открыли вкладку — стол сворачивается сам,
// развернули — вкладка закрывается. Вернуться: плашка (если свёрнут) или «Войти» у доксер-станции на карте —
// после отключения это короткое CRT-включение.
// Что есть на столе, решает сценарий — state.remote в setup шага (поля — core.js).
// Глава 3: стол сам не разворачивается — ни ради сообщений девочек, ни ради восстановленной истории. Игрок видит
// уведомления и бейджи и идёт сам (клик по уведомлению — тоже его действие).

import { emit, on } from '../../bus.js';
import {
  after, animate, every, wait,
} from '../../clock.js';
import { closeTab, freezeTabs } from '../../desktop.js';
import { crtOn } from '../../effects.js';
import { GIRLS_TIMING, REMOTE_TIMING as T } from '../../remote-config.js';
import { compute } from '../../sandy.js';
import { play } from '../../sound.js';
import { remoteTexts as TEXT } from '../../story.js';
import { lockedApp, viewerApp } from './apps.js';
import {
  clampWindows, closeApp, focus, isBusy, isFocused, isWinOpen, isWinShown, minimizeApp, openApp,
  registerApp, render, resetCore, setDesk, setWinsBusy, state, syncWindows,
} from './core.js';
import {
  explorerApp, getScanView, resetExplorer, showVaultIfPending,
} from './explorer.js';
import { icon } from './icons.js';
import { docApp, docName, notepadApp } from './notepad.js';
import {
  markRead, playAlts, playArrive, state as girls, subscribe, unreadTotal,
} from '../girls.js';
import { createSparkles } from './sparkles.js';
import {
  openChat, playRestore, resetTelegram, showToast, telegramApp,
} from './telegram.js';

// Закреплены на панели задач; остальные окна (фото, «папка зашифрована») появляются справа от них
const PINNED = ['explorer', 'notepad', 'telegram'];

// Обои; поверх них — блёстки (sparkles.js)
const WALLPAPER = 'assets/remote/wallpaper.png';
const APP_ICONS = {
  explorer: 'explorer', notepad: 'notepad', telegram: 'telegram', viewer: 'image', locked: 'lock', doc: 'notepad',
};

// Поля, которые переносят игрока: применяются, только если сюжет и правда их поменял.
// Игрок сам свернул стол или ушёл в другую папку — следующий шаг его обратно не дёргает
const MOVING = ['view', 'windows', 'folder', 'note', 'photo', 'tg', 'chat', 'at'];

let frame = null;   // { el, sparkles, desk, bar, apps, time, date, min, off }
let pill = null;    // плашка свёрнутого стола в шапке
let stopClock = null;
let storySeen = {}; // эти поля в setup прошлого шага
let connecting = false; // идёт переподключение
let exportedSeen = false; // export.json уже был в «Загрузках»: проводник перерисовываем, только когда он появился
let stopWaiting = null;   // восстановленная история ждёт, когда стол окажется на экране: отписка

export function initRemote() {
  registerApp('explorer', explorerApp);
  registerApp('notepad', notepadApp);
  registerApp('doc', docApp);
  registerApp('viewer', viewerApp);
  registerApp('locked', lockedApp);
  registerApp('telegram', telegramApp);
  on('remote:play:connect', playConnect);
  on('remote:play:scan', playScan);
  on('remote:play:restore', playRestoreScene);
  // Глава 3, часть 2: девочки пишут сеснею, потом — со вторых аккаунтов
  on('girls:play:arrive', playArrive);
  on('girls:play:alts', playAltsLater);
  on('tg:incoming', onIncoming);
  subscribe(onGirlsChange);
  on('map:enter:station', reconnect); // «Войти» на станции остаётся навсегда
  on('*', (name) => {
    if (name.startsWith('tab:open:') && frame && state.view === 'full') minimize();
  });

  pill = document.getElementById('remote-pill');
  pill.innerHTML = `${icon('expand')}<span>${TEXT.pill}</span><span class="rd-badge" hidden></span>`;
  pill.addEventListener('click', restore);
  window.addEventListener('resize', clampWindows);
}

// ---------- Состояние ----------

// Для движка и отладчика. isAway — стола сейчас не видно (свёрнут или отключён)
export const isAway = () => !frame || state.view !== 'full';
export const isOff = () => state.view === 'off';

const VIEWS = { full: 'развёрнут', mini: 'свёрнут', off: 'отключён' };
export const getStatus = () => {
  if (!state.open) return 'нет';
  const windows = state.windows.join(', ') || '—';
  const tg = state.telegram ? ` · tg ${state.tg}/${state.history}${state.chat ? `/${state.chat}` : ''}` : '';
  const vault = state.vault === 'locked' ? '' : ` · папка ${state.vault}`;
  return `${VIEWS[state.view]} · окна: ${windows} · скан ${state.scan}${tg}${vault}`;
};

export function reset() {
  stopClock?.();
  stopClock = null;
  frame?.sparkles.destroy();
  frame?.el.remove();
  frame = null;
  resetCore();
  resetExplorer();
  resetTelegram();
  storySeen = {};
  connecting = false;
  exportedSeen = false;
  stopWaiting?.();
  stopWaiting = null;
  pill.hidden = true;
  refreshBadges();
}

// remote — правка состояния: чего в ней нет, остаётся как было
export function applyState({ remote }) {
  if (!Object.keys(remote).length) return;
  const patch = structuredClone(remote);
  for (const key of MOVING) {
    if (!(key in patch)) continue;
    const same = JSON.stringify(patch[key]) === JSON.stringify(storySeen[key]);
    storySeen[key] = structuredClone(patch[key]);
    if (same) delete patch[key];
  }
  const telegramWas = state.telegram;
  Object.assign(state, patch);

  if (!state.open) return;
  if (!frame) mountFrame();
  setView(state.view);
  syncWindows();
  refreshTaskbar();
  if (state.telegram && !telegramWas) flashApp('telegram');
}

// ---------- Окно стола ----------

function mountFrame() {
  const el = document.createElement('section');
  el.className = 'rd';
  el.id = 'remote';
  el.innerHTML = `
    <header class="rd-head">
      <h2 class="rd-title">${TEXT.title}</h2>
      <span class="rd-info">${TEXT.info}</span>
      <button class="icon-btn rd-min" type="button" aria-label="${TEXT.minimize}" title="${TEXT.minimize}">${icon('minimize')}</button>
      <button class="rd-off" type="button">${icon('power')}<span>${TEXT.disconnect}</span></button>
    </header>
    <div class="rd-screen">
      <img class="rd-wallpaper" src="${WALLPAPER}" alt="" draggable="false">
      <canvas class="rd-sparkles" aria-hidden="true"></canvas>
      <div class="rd-desk"></div>
      <footer class="rd-taskbar">
        <div class="rd-weather">
          ${icon('cloud')}
          <span class="rd-two"><span>${TEXT.weather.temp}</span><span>${TEXT.weather.sky}</span></span>
        </div>
        <div class="rd-center">
          <button class="rd-app rd-start" type="button" title="${TEXT.start}" aria-label="${TEXT.start}">${icon('start')}</button>
          <div class="rd-search" aria-hidden="true">${icon('search')}<span>${TEXT.search}</span></div>
          <div class="rd-apps"></div>
        </div>
        <div class="rd-tray">
          <span class="rd-tray-item" title="${TEXT.hidden}">${icon('caret')}</span>
          <span class="rd-tray-item rd-lang">${TEXT.lang}</span>
          <span class="rd-tray-item">${icon('wifi')}${icon('volume')}</span>
          <span class="rd-two rd-clock"><span class="rd-time"></span><span class="rd-date"></span></span>
        </div>
      </footer>
    </div>`;
  document.getElementById('workspace').append(el);

  frame = {
    el,
    sparkles: createSparkles(el.querySelector('.rd-sparkles')),
    desk: el.querySelector('.rd-desk'),
    bar: el.querySelector('.rd-taskbar'),
    apps: el.querySelector('.rd-apps'),
    time: el.querySelector('.rd-time'),
    date: el.querySelector('.rd-date'),
    min: el.querySelector('.rd-min'),
    off: el.querySelector('.rd-off'),
  };
  frame.min.addEventListener('click', minimize);
  frame.off.addEventListener('click', disconnect);
  el.querySelector('.rd-start').addEventListener('click', () => {
    play('key');
    emit('remote:start');
  });
  setDesk(frame.desk, refreshTaskbar);
  startClock();
}

// Часы на панели задач — настоящее время, раз в минуту, ровно на смене минуты
function startClock() {
  tick();
  const toNextMinute = 60_000 - (Date.now() % 60_000);
  stopClock = after(toNextMinute, () => {
    tick();
    stopClock = every(T.clock, tick);
  });
}

function tick() {
  const date = new Date();
  const pad = (value) => String(value).padStart(2, '0');
  frame.time.textContent = `${pad(date.getHours())}:${pad(date.getMinutes())}`;
  frame.date.textContent = `${pad(date.getDate())}.${pad(date.getMonth() + 1)}.${date.getFullYear()}`;
}

// Без событий: так сценарий выставляет состояние. Плашка — только у свёрнутого.
// Блёстки идут, только пока стол на экране
function setView(view) {
  frame.el.hidden = view !== 'full';
  pill.hidden = view !== 'mini';
  if (view === 'full') {
    closeTab();
    frame.sparkles.start();
  } else {
    frame.sparkles.stop();
  }
}

// Игрок свернул стол (или открыл вкладку главного экрана)
function minimize() {
  if (!frame || state.view !== 'full' || isBusy()) return;
  state.view = 'mini';
  setView('mini');
  emit('remote:minimize');
}

function restore() {
  if (!frame || state.view !== 'mini') return;
  play('key');
  state.view = 'full';
  setView('full');
  clampWindows();
  showVaultIfPending(); // глава 4: папка открывается у игрока на глазах
  emit('remote:restore');
}

// «Отключиться»: окно уходит, но окна, файлы и разблокировки на столе остаются
function disconnect() {
  if (!frame || state.view === 'off' || isBusy() || connecting) return;
  play('dot');
  state.view = 'off';
  setView('off');
  emit('remote:disconnect');
}

// «Войти» у станции на карте. Отключён — короткое CRT-включение, свёрнут — просто развернуть.
// До главы 2 стола ещё нет: это «Войти» ведёт сценарий
async function reconnect() {
  if (!state.open || !frame || connecting || isBusy()) return;
  if (state.view === 'mini') restore();
  if (state.view !== 'off') return;
  connecting = true;
  state.view = 'full';
  setView('full');
  clampWindows();
  setBusy(true);
  play('dot');
  await crtOn(frame.el, T.reconnect);
  setBusy(false);
  connecting = false;
  showVaultIfPending();
  emit('remote:reconnect');
}

// На время сцены: стол не свернуть и не отключить, вкладки и окна заморожены
function setBusy(busy) {
  freezeTabs(busy);
  setWinsBusy(busy);
  if (!frame) return;
  frame.min.disabled = busy;
  frame.off.disabled = busy;
  frame.bar.inert = busy;
}

// ---------- Панель задач ----------

function refreshTaskbar() {
  if (!frame) return;
  const extra = state.windows.filter((id) => !PINNED.includes(id));
  frame.apps.replaceChildren(...[...PINNED, ...extra].map(createAppButton));
  refreshBadges();
}

function createAppButton(id) {
  const button = document.createElement('button');
  const off = id === 'telegram' && !state.telegram;
  button.type = 'button';
  button.id = `rd-app-${id.replace(':', '-')}`; // doc:todo → rd-app-doc-todo: без «:» в селекторах
  button.className = 'rd-app';
  button.classList.toggle('is-off', off);
  button.classList.toggle('is-open', isWinOpen(id));
  button.classList.toggle('is-active', isFocused(id));
  const [kind, what] = id.split(':');
  const label = kind === 'doc' ? docName(what) : TEXT.apps[id];
  button.title = label;
  button.setAttribute('aria-label', label);
  button.innerHTML = icon(APP_ICONS[kind]);
  if (id === 'telegram') button.insertAdjacentHTML('beforeend', '<span class="rd-badge" hidden></span>');
  button.addEventListener('click', () => onAppClick(id));
  return button;
}

// Непрочитанные в чатах атаки — бейджем на значке Телеграма и на плашке свёрнутого стола
function refreshBadges() {
  const count = unreadTotal();
  const badges = [pill?.querySelector('.rd-badge'), document.getElementById('rd-app-telegram')?.querySelector('.rd-badge')];
  for (const badge of badges.filter(Boolean)) {
    badge.hidden = !count;
    badge.textContent = count > 9 ? '9+' : String(count);
  }
}

// Как в настоящей панели задач: открыть, свернуть, поднять
function onAppClick(id) {
  if (id === 'telegram' && !state.telegram) {
    play('error');
    emit('remote:blocked:telegram');
  } else if (!isWinShown(id)) {
    play('key');
    openApp(id);
  } else if (isFocused(id)) {
    minimizeApp(id);
  } else {
    focus(id);
  }
}

function flashApp(id) {
  const button = document.getElementById(`rd-app-${id}`);
  if (!button) return;
  const mint = (alpha) => `rgb(124 224 195 / ${alpha})`;
  animate(button, {
    backgroundColor: [mint(0), mint(0.35), mint(0), mint(0.25), mint(0)],
    boxShadow: [`0 0 0 ${mint(0)}`, `0 0 18px ${mint(0.5)}`, `0 0 0 ${mint(0)}`, `0 0 14px ${mint(0.4)}`, `0 0 0 ${mint(0)}`],
  }, { duration: 1600, easing: 'ease-out' });
  play('confirm');
}

// ---------- Сцены ----------

// «Войти» на станции: стол включается, как старый монитор
async function playConnect() {
  if (!frame) return;
  setBusy(true);
  compute(T.connect + T.connectHold);
  play('dot');
  await crtOn(frame.el, T.connect);
  await wait(T.connectHold);
  setBusy(false);
  emit('remote:connected');
}

// Скан зашифрованной папки: из неё достаётся заголовок — header.dump в «Загрузках»
async function playScan() {
  if (!frame) return;
  state.scan = 'running';
  state.folder = 'root';
  if (state.view !== 'full') {
    state.view = 'full';
    setView('full');
  }
  openApp('explorer', { silent: true });
  if (isWinOpen('locked')) render('locked');
  setBusy(true);

  const view = getScanView();
  const total = T.scanStages.reduce((sum, ms) => sum + ms, 0);
  compute(total + T.scanHold);
  view.row.classList.add('is-scanning');
  let done = 0;
  for (const [i, ms] of T.scanStages.entries()) {
    view.text.textContent = TEXT.explorer.scanStages[i];
    const from = done / total;
    done += ms;
    view.fill.style.transform = `scaleX(${done / total})`;
    animate(view.fill, { transform: [`scaleX(${from})`, `scaleX(${done / total})`] }, { duration: ms, easing: 'linear' });
    play('dot');
    await wait(ms);
  }
  view.row.classList.remove('is-scanning');
  view.text.textContent = TEXT.explorer.scanDone;
  play('confirm');
  await wait(T.scanHold);

  state.scan = 'done';
  state.folder = 'downloads';
  render('explorer');
  if (isWinOpen('locked')) render('locked');
  const row = frame.desk.querySelector('.fx-item[data-kind="dump"]');
  const mint = (alpha) => `rgb(124 224 195 / ${alpha})`;
  if (row) animate(row, { backgroundColor: [mint(0.3), mint(0)] }, { duration: T.dumpFlash, easing: 'ease-out' });
  setBusy(false);
  closeApp('locked'); // заголовок достали — окно с паролем больше не нужно и не закрывает «Загрузки»
  emit('remote:scan:done');
}

// ---------- Глава 3, часть 2: атака девочек ----------

// Модель поменялась: Телеграм и бейджи перерисовываются всегда, проводник — когда появился export.json
function onGirlsChange() {
  render('telegram');
  refreshBadges();
  if (girls.exported !== exportedSeen) {
    exportedSeen = girls.exported;
    render('explorer');
  }
}

// Все снесены — пара секунд тишины, потом пишут со вторых аккаунтов
async function playAltsLater() {
  const [from, to] = GIRLS_TIMING.altsDelay;
  await wait(from + Math.random() * (to - from));
  await playAlts();
}

// Пришло сообщение: уведомление справа снизу — на столе, если он на экране, иначе поверх главного экрана.
// Этот чат и так открыт перед глазами — уведомление не нужно, и сообщение сразу прочитано
function onIncoming(message) {
  const onDesk = Boolean(frame) && !isAway();
  if (onDesk && state.chat === message.chat && isWinShown('telegram')) {
    markRead(message.chat);
    return;
  }
  showToast(message, {
    host: onDesk ? frame.el.querySelector('.rd-screen') : document.getElementById('workspace'),
    onDesk,
    open: () => openFromToast(message.chat),
  });
}

// Клик по уведомлению — действие игрока: стол на экран (свёрнут — развернуть, отключён — переподключиться),
// Телеграм наверх, нужный чат открыт
function openFromToast(chat) {
  if (!frame || isBusy() || connecting) return;
  if (state.view === 'mini') restore();
  else if (state.view === 'off') reconnect();
  openApp('telegram');
  openChat(chat);
}

// Ждём, пока стол окажется на экране (развернули или переподключились)
function untilShown() {
  return new Promise((resolve) => {
    const done = () => {
      if (isAway()) return;
      stopWaiting();
      resolve();
    };
    const offs = ['remote:restore', 'remote:reconnect'].map((name) => on(name, done));
    stopWaiting = () => {
      offs.forEach((stop) => stop());
      stopWaiting = null;
    };
  });
}

// Глава 3: история Телеграма восстановлена из кэша — чаты проявляются по очереди. Стола не видно — сцена ждёт,
// пока игрок сам к нему вернётся (Сэнди зовёт: tg:restore:wait)
async function playRestoreScene() {
  if (!frame) return;
  if (isAway()) {
    emit('tg:restore:wait');
    await untilShown();
  }
  openApp('telegram', { silent: true });
  setBusy(true);
  await playRestore();
  setBusy(false);
  emit('tg:restored');
}
