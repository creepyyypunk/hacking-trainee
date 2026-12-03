// Раздел «Сетевая карта»: окно, слои, карточки узлов и сцены (скан, проброс, взлом).
// Что доступно по сюжету, решает сценарий — через applyState (state.map в setup шага story.js).

import { emit, on } from '../bus.js';
import {
  clampCards, createLooseCard, flashCard, isFloating, refreshCards, registerCards,
} from '../cards.js';
import { animate, wait } from '../clock.js';
import { PLAYER_IP } from '../config.js';
import { EXPLOIT_LOG, isHoneypot } from '../data/builder.js';
import { getNode, layerOf, LAYERS } from '../data/nodes.js';
import { HONEYPOT_TEXT } from '../data/secrets.js';
import { freezeTabs, openTab, registerTab } from '../desktop.js';
import { decryptText, fadeOut, glitch, shake } from '../effects.js';
import { BREACH, MAP_TIMING as T } from '../map-config.js';
import { compute } from '../sandy.js';
import { createSmear, fillSmeared } from '../smear.js';
import { play, startGlitch } from '../sound.js';
import { saveState } from '../store.js';
import { mapTexts } from '../story.js';
import { fillText } from '../text.js';
import { resetBreach, runBreach, runGlitch } from './breach.js';
import { createGraph } from './map-graph.js';
import {
  fillPhoneCard, isHacking as isPhoneHacking, isOpen as isPhoneOpen, PHONE,
} from './phone.js';
import { createRun } from './run.js';
import { breakShield } from './shield.js';

const STATION = 'station';

// gap — от центра узла до карточки: мимо подписи и щита; tile — ближе подходить нельзя совсем
const CARD = { gap: 66, tile: 32, edge: 14 };
const cardId = (id) => `node:${id}`;

const HIDDEN = 'hidden';

const DEFAULTS = {
  layer: 'local',
  open: ['local'], // слои, на которые уже можно переходить
  scans: {},       // слой → off | ready | running | done; нет — off
  denied: false,   // скрытый узел уже показал «ДОСТУП ЗАПРЕЩЁН»
  cracked: false,  // щит со скрытого узла снят
  station: 'blocked', // доксер-станция: blocked | scouted | revealed | open
  exploit: false, // открыто окно «Выбери эксплойт»
  build: null,    // сборка игрока в списке эксплойтов: { name, mask }
  attack: 'off',  // взлом станции: off | picked (эксплойт выбран) | sending
  trap: false,    // открыто уведомление от сеснея: сработал ханипот (сборка с уязвимостью-приманкой)
};
const state = { ...DEFAULTS };

const selected = new Map(); // слой → узел с открытой карточкой: вернулись — она на месте
let storyLayer = null;      // слой из setup прошлого шага
let busy = false;           // идёт сцена: переходы недоступны
let denying = false;        // игрок разглядывает отказ, Сэнди ещё не отреагировала
let revealed = 0;        // сколько строк конфига станции уже раскрыто (пока station: 'scouted')
let revealing = false;   // раскрытие идёт прямо сейчас
const found = new Set(); // узлы, уже найденные идущим сканированием
let view = null;         // открытое окно карты

export function initMap() {
  registerTab('map', mountMap);
  registerCards('node', nodeCard);
  on('map:play:scan', playScan);
  on('map:play:breach', playBreach);
  on('map:play:crack', playCrack);
  on('map:play:exploit', playExploit);
  // Карточка запрещённого узла — тоже повод нажать ещё раз (в том числе откреплённая)
  document.addEventListener('click', ({ target }) => {
    if (target.closest(`.card[data-card="${cardId(HIDDEN)}"]`) && !target.closest('button')) insist();
  });
}

// ---------- Состояние ----------

// Для движка и отладчика
export const getLayer = () => state.layer;
export const isOpen = () => Boolean(view);
export const getProgress = () => {
  const scans = Object.entries(state.scans).map(([layer, scan]) => `${layer} ${scan}`).join(', ');
  return `до ${state.open.at(-1)} · скан: ${scans || '—'}`;
};
export const getStation = () => `${state.station} · взлом ${state.attack}${state.trap ? ' · ханипот' : ''}`;

// Окно карты закрывает desktop.reset — вместе с ним останавливается и граф
export function reset() {
  Object.assign(state, DEFAULTS);
  selected.clear();
  storyLayer = null;
  busy = false;
  denying = false;
  found.clear();
  revealed = 0;
  revealing = false;
  resetBreach();
  document.querySelectorAll('.trap-flash').forEach((el) => el.remove());
  const desktop = document.getElementById('desktop-ui');
  desktop.inert = false;
  desktop.classList.remove('is-breach');
}

// map — правка состояния: чего в ней нет, остаётся как было
export function applyState({ map }) {
  if (Object.keys(map).length) setMap(map);
}

// layer переносит игрока, только если сюжет и правда перешёл на другой слой: игрока, который
// сам куда-то ушёл, следующий шаг обратно не дёргает
function setMap({ layer, select, ...patch }) {
  Object.assign(state, patch);
  if (select) selected.set(layerOf(select), select);
  const moved = Boolean(layer) && layer !== storyLayer && layer !== state.layer;
  if (layer) storyLayer = layer;
  if (moved) leaveTo(layer);

  refreshCards('node:');
  if (moved) view?.changeLayer();
  else view?.refresh();
}

// Карточка пройденного узла-перехода при возврате не нужна
function leaveTo(layer) {
  if (getNode(selected.get(state.layer))?.type === 'transit') selected.delete(state.layer);
  state.layer = layer;
}

// Сразу, без анимации: экран и так закрыт помехами
function switchLayer(layer) {
  leaveTo(layer);
  refreshCards('node:');
  view.changeLayerNow();
}

const scanOf = (layer) => state.scans[layer] ?? 'off';
const setScan = (layer, scan) => { state.scans = { ...state.scans, [layer]: scan }; };

const isLocked = (node) => Boolean(node.hidden) && !state.cracked;

function isVisible(node) {
  if (node.after && !state.open.includes(node.after)) return false;
  const scan = scanOf(layerOf(node.id));
  return !node.found || scan === 'done' || (scan === 'running' && found.has(node.id));
}

// Слой ещё не просканирован: о его узлах ничего не известно
function isVeiled(node) {
  const layer = layerOf(node.id);
  return Boolean(LAYERS[layer].veil) && scanOf(layer) !== 'done' && !found.has(node.id);
}

// Подпись узла. У скрытого адреса нет (ip: null) — на его месте смаз
function nodeLabel(node) {
  if (isLocked(node)) return { name: mapTexts.hiddenName, ip: null, iconName: 'shield', hidden: true };
  return {
    name: node.uplink ? mapTexts.layers[node.to] : node.name,
    ip: isVeiled(node) ? null : node.config.ip,
    iconName: node.icon,
    hidden: false,
  };
}

// Под подписью на самой карте: у uplink — что это путь назад, у мелких — ничего
function graphLabel(node) {
  const label = nodeLabel(node);
  if (node.uplink) return { ...label, ip: mapTexts.uplink };
  return node.small ? { ...label, ip: '' } : label;
}

// ---------- Карточка узла ----------

function nodeCard(id) {
  const node = getNode(id);
  if (!node) return null;
  const { name, hidden } = nodeLabel(node);
  return { title: name, hidden, fill: (body) => fillNodeCard(body, node) };
}

function fillNodeCard(body, node) {
  const locked = isLocked(node);
  const veiled = isVeiled(node);
  body.classList.add('node-card');
  body.closest('.card').classList.toggle('is-denied', locked);
  if (locked) addText(body, 'p', 'node-denied', mapTexts.denied);

  const wrap = document.createElement('div');
  const list = document.createElement('dl');
  wrap.className = 'node-list';
  list.className = 'node-config';
  for (const field of Object.keys(node.config)) {
    const value = shownValue(node, field);
    addText(list, 'dt', '', mapTexts.fields[field]);
    const dd = addText(list, 'dd', '', '');
    dd.dataset.field = field;
    fillSmeared(dd, value);
    if (locked || veiled || isMasked(node, field)) mask(dd, value);
    if (node.open && field === 'status') showAccess(dd);
    if (node.id === PHONE && field === 'status' && value !== node.config.status) {
      dd.classList.add(isPhoneOpen() ? 'is-ok' : 'is-denied');
    }
  }
  wrap.append(list);
  if ((node.open && !isScouted()) || (veiled && !locked)) addText(wrap, 'p', 'node-mask', mapTexts.masked);
  body.append(wrap);
  if (node.id === PHONE && isPhoneOpen()) fillPhoneCard(body); // глава 3: перехват SMS

  if (node.open && state.station === 'open') {
    // «Войти» остаётся навсегда: после главы 1 — переподключение к столу (modules/remote/desk.js)
    addAction(body, 'enter', mapTexts.enter, async (button) => {
      await act(`map:enter:${node.id}`, button);
      button.disabled = false;
    }, 'is-go');
  } else if (node.type === 'endpoint' && !(node.id === PHONE && isPhoneOpen())) {
    addAction(body, 'hack', mapTexts.hack, () => hack(node.id)).disabled = node.id === PHONE && isPhoneHacking();
  }
  if (node.open && !isScouted()) {
    addAction(body, 'recon', mapTexts.recon, () => emit(`map:recon:${node.id}`));
  }
  if (canGo(node)) {
    addAction(body, 'go', mapTexts.go, (button) => go(node, button), 'is-go is-travel').disabled = busy;
  }
}

// Что показать в строке. У доксер-телефона до взлома номер частично скрыт (partial в nodes.js),
// а статус говорит, как идут дела со взломом
function shownValue(node, field) {
  const value = node.config[field];
  if (node.id !== PHONE) return value;
  if (field === 'status') {
    if (isPhoneHacking()) return mapTexts.phoneHacking;
    return isPhoneOpen() ? mapTexts.granted : value;
  }
  return isPhoneOpen() ? value : node.partial?.[field] ?? value;
}

function addText(parent, tag, className, text) {
  const el = document.createElement(tag);
  el.className = className;
  el.textContent = text;
  parent.append(el);
  return el;
}

function hack(id) {
  // Есть чем взламывать — открываем окно (карточка может быть откреплена, а карта закрыта).
  // Пустое окно покажет сценарий, если ему это нужно
  if (id === STATION && state.build) {
    openTab('map');
    setExploit(true);
  }
  emit(`map:hack:${id}`);
}

const exploitStages = (build) => mapTexts.exploitStages.map((stage) => fillText(stage, build));

function setExploit(open) {
  state.exploit = open;
  view?.refresh();
}

// Уведомление о ханипоте прочитано
function closeTrap() {
  if (!state.trap) return;
  play('key');
  state.trap = false;
  view?.refresh();
  emit('map:trap:close');
}

// ---------- Конфиг доксер-станции: скрытые строки и их раскрытие ----------

const isRevealed = () => state.station === 'revealed' || state.station === 'open';
const isScouted = () => state.station === 'scouted' || isRevealed();
const hiddenFields = (node) => Object.keys(node.config).filter((field) => !node.open.includes(field));

function isMasked(node, field) {
  if (!node.open || node.open.includes(field) || isRevealed()) return false;
  return state.station !== 'scouted' || hiddenFields(node).indexOf(field) >= revealed;
}

// Статус станции: пока не взломана — как в её конфиге
function showAccess(dd) {
  const open = state.station === 'open';
  if (open) dd.textContent = mapTexts.granted;
  dd.classList.add(open ? 'is-ok' : 'is-denied');
}

// Смаз вместо значения
function mask(dd, value) {
  dd.classList.add('is-masked');
  dd.replaceChildren(createSmear(value.length));
}

// Строки по очереди расшифровываются во всех видимых карточках станции. Карточек не осталось
// (закрыли окно) — пауза; открыли снова — с того же места.
async function revealStation() {
  if (revealing || !view || !canReveal()) return;
  const node = getNode(STATION);
  const fields = hiddenFields(node);

  revealing = true;
  await wait(T.revealStart);
  while (canReveal() && revealed < fields.length) {
    const field = fields[revealed];
    const value = node.config[field];
    const ms = T.revealRow + T.revealChar * value.length;

    play('key');
    for (const dd of stationRows(field)) {
      dd.classList.remove('is-masked');
      decryptText(dd, value, ms);
      keepVisible(dd);
    }
    await wait(ms);
    if (!canReveal()) break;
    revealed += 1;
    // Карточку могли перерисовать или открепить посреди строки
    for (const dd of stationRows(field)) {
      dd.classList.remove('is-masked');
      fillSmeared(dd, value);
      keepVisible(dd);
    }
    clampCards(); // откреплённая карточка подросла
  }
  if (canReveal()) await wait(T.revealEnd);
  revealing = false;
  if (state.station !== 'scouted' || revealed < fields.length) return;

  state.station = 'revealed';
  play('confirm');
  emit(`map:reveal:${STATION}`);
}

const stationCards = () => [...document.querySelectorAll(`.card[data-card="${cardId(STATION)}"]:not([hidden])`)];
const stationRows = (field) => stationCards().map((card) => card.querySelector(`[data-field="${field}"]`));
const canReveal = () => state.station === 'scouted' && stationCards().length > 0;

// Прокручивает список карточки к строке (не scrollIntoView: он двигает и окно)
function keepVisible(dd) {
  const list = dd.parentElement;
  list.scrollTop = Math.max(0, dd.offsetTop + dd.offsetHeight - list.clientHeight);
}

// action — чтобы Сэнди могла встать к кнопке
function addAction(body, action, text, onClick, className = '') {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = `node-action ${className}`;
  button.dataset.action = action;
  button.textContent = text;
  button.addEventListener('click', () => onClick(button));
  body.append(button);
  return button;
}

// «Войти»
async function act(event, button) {
  button.disabled = true;
  play('dot');
  await wait(T.goDelay);
  emit(event);
}

// ---------- Переходы между слоями ----------

// Только с того слоя, где узел стоит: откреплённая карточка — не портал
const canGo = (node) => Boolean(node.to) && !isLocked(node)
  && state.open.includes(node.to) && layerOf(node.id) === state.layer;

async function go(node, button) {
  if (busy) return;
  openTab('map'); // карточка могла быть откреплена, а карта закрыта
  await act(`map:go:${node.id}`, button);
  if (busy || !canGo(node)) return;
  // Пока ждали, карту могли закрыть — тогда слой просто сменится
  if (view) await scene(travel(node.to));
  else leaveTo(node.to);
  refreshCards('node:');
  emit(`map:layer:${node.to}`);
}

// Короткий глитч, под которым меняется слой
const travel = (layer) => async () => {
  const glitching = runGlitch(T.travelGlitch, { dim: 0.15, fade: T.travelFade, flashes: [] });
  await wait(T.travelSwap);
  switchLayer(layer);
  await glitching;
};

// ---------- Окно ----------

function mountMap({ body, titleEl, infoEl }) {
  body.classList.add('is-map');
  titleEl.classList.add('is-plain');

  const root = document.createElement('div');
  root.className = 'map';
  root.innerHTML = `
    <div class="map-bg" aria-hidden="true"><div class="radar"></div></div>
    <div class="map-graph"></div>
    <div class="map-cards"></div>
    <button class="btn map-scan" id="map-scan" type="button"></button>
    <div class="exploit" hidden>
      <section class="exploit-box" id="map-exploit">
        <header class="exploit-head">
          <h3>${mapTexts.exploitTitle}</h3>
          <button class="icon-btn" type="button" aria-label="Закрыть">✕</button>
        </header>
        <div class="exploit-body"></div>
      </section>
    </div>
    <div class="trap" hidden>
      <section class="trap-box" id="map-trap" role="alertdialog" aria-labelledby="map-trap-title">
        <header class="trap-head">
          <span class="trap-dot" aria-hidden="true"></span>
          <h3 id="map-trap-title">${mapTexts.trap.title}</h3>
          <button class="icon-btn" type="button" aria-label="Закрыть">✕</button>
        </header>
        <p class="trap-from">${mapTexts.trap.from}</p>
        <p class="trap-text"></p>
        <div class="trap-actions"><button class="btn trap-ok" type="button">${mapTexts.trap.ok}</button></div>
      </section>
    </div>`;
  body.prepend(root);

  const cardsEl = root.querySelector('.map-cards');
  const scanEl = root.querySelector('.map-scan');
  const graphEl = root.querySelector('.map-graph');
  const exploitEl = root.querySelector('.exploit');
  const trapEl = root.querySelector('.trap');
  trapEl.querySelector('.trap-text').textContent = HONEYPOT_TEXT;
  trapEl.addEventListener('click', (event) => {
    if (event.target === trapEl || event.target.closest('.icon-btn, .trap-ok')) closeTrap();
  });
  let card = null; // { id, el, dx, dy } — карточка и её сдвиг от узла
  let layerTask = 0;
  let exploitDrawn = null; // что нарисовано в окне эксплойтов
  let exploitRun = null;   // ход взлома в нём

  const graph = createGraph(graphEl, { onSelect, onFrame: placeCard });
  scanEl.addEventListener('click', () => emit(`map:scan:${state.layer}`));
  exploitEl.addEventListener('click', (event) => {
    if (state.attack === 'sending') return;
    if (event.target === exploitEl || event.target.closest('.icon-btn')) setExploit(false);
  });
  // Клик по пустому месту закрывает карточку
  graphEl.addEventListener('click', (event) => {
    if (event.target === graphEl) deselect();
  });

  function deselect() {
    closeCard();
    selected.delete(state.layer);
    refresh();
  }

  // ---------- Слой ----------

  function buildLayer() {
    const { nodes, links } = LAYERS[state.layer];
    graph.clear();
    const visible = nodes.filter(isVisible);
    const stagger = Math.min(T.layerStagger, T.layerSpread / visible.length);
    visible.forEach((node, i) => showNode(node, { delay: i * stagger }));
    links.forEach(([a, b], i) => graph.addLink(a, b, Math.min(i, visible.length) * stagger));
    refresh();
  }

  function showNode(node, options) {
    const el = graph.addNode(node, graphLabel(node), options);
    el.classList.toggle('is-me', node.config.ip === PLAYER_IP);
    el.classList.toggle('is-shielded', isLocked(node));
    return el;
  }

  async function changeLayer() {
    const id = ++layerTask;
    closeCard();
    setTitle(true);
    scanEl.disabled = true;
    await fadeOut(graphEl, T.layerOut);
    if (id !== layerTask || !root.isConnected) return;
    buildLayer();
    graphEl.getAnimations().forEach((animation) => animation.cancel());
  }

  // Без анимации — когда экран и так закрыт помехами
  function changeLayerNow() {
    layerTask += 1;
    closeCard();
    setTitle(false);
    buildLayer();
  }

  function setTitle(animate) {
    const text = mapTexts.layers[state.layer];
    if (titleEl.textContent === text) return;
    titleEl.dataset.text = text;
    if (animate) {
      glitch(titleEl, T.titleDecrypt);
      decryptText(titleEl, text, T.titleDecrypt);
    } else {
      titleEl.textContent = text;
    }
  }

  // Кнопки, подписи, выделение — всё, что зависит от состояния
  function refresh() {
    const scan = scanOf(state.layer);
    scanEl.disabled = scan !== 'ready';
    // Искать нечего — кнопка доступна, но не зовёт
    scanEl.classList.toggle('is-ready', scan === 'ready' && LAYERS[state.layer].nodes.some((node) => node.found));
    scanEl.textContent = scan === 'running' ? mapTexts.scanning : mapTexts.scan;
    root.classList.toggle('is-scanning', scan === 'running');
    exploitEl.hidden = !state.exploit;
    drawExploit();
    trapEl.hidden = !state.trap;

    const node = getNode(selected.get(state.layer));
    if (node && graph.el(node.id) && card?.id !== node.id) openCard(node);
    showInfo(node);
    graphEl.querySelectorAll('.map-node').forEach((el) => {
      el.classList.toggle('is-selected', el.dataset.id === node?.id);
    });
    revealStation();
  }

  function showInfo(node) {
    if (!node) {
      infoEl.replaceChildren();
      return;
    }
    const { name, ip, hidden } = nodeLabel(node);
    if (!hidden) {
      infoEl.textContent = ip ? `${name} · ${ip}` : name;
      return;
    }
    infoEl.replaceChildren();
    addText(infoEl, 'span', 'glitch-soft', name).dataset.text = name;
  }

  // ---------- Окно «Выбери эксплойт» ----------

  // Без изменений не перерисовываем: там может идти взлом
  function drawExploit() {
    const { build, attack } = state;
    const next = JSON.stringify([build, attack]);
    if (next === exploitDrawn) return;
    exploitDrawn = next;

    const box = exploitEl.querySelector('.exploit-body');
    const sending = attack === 'sending';
    box.replaceChildren();
    exploitEl.classList.toggle('is-sending', sending);
    exploitEl.querySelector('.icon-btn').hidden = sending;
    exploitEl.querySelector('h3').textContent = sending ? build.name : mapTexts.exploitTitle;

    if (!build) addText(box, 'p', 'exploit-empty', mapTexts.exploitEmpty);
    else if (sending) addAttack(box, build);
    else addBuild(box, build, attack === 'picked');
  }

  function addBuild(box, build, picked) {
    const item = addText(box, 'button', 'exploit-item', '');
    item.type = 'button';
    item.setAttribute('aria-pressed', String(picked));
    addText(item, 'span', 'exploit-name', build.name);
    addText(item, 'span', 'exploit-note', fillText(mapTexts.exploitMask, build));
    item.addEventListener('click', () => {
      if (state.attack !== 'off') return;
      play('key');
      setMap({ attack: 'picked' });
      emit('map:exploit:pick');
    });

    const send = addText(box, 'button', 'btn exploit-send', mapTexts.exploitSend);
    send.type = 'button';
    send.disabled = !picked;
    send.addEventListener('click', () => emit('map:exploit:send'));
    if (picked && state.exploit) send.focus();
  }

  function addAttack(box, build) {
    exploitRun = createRun({ idle: mapTexts.exploitIdle, stages: exploitStages(build) });
    box.append(exploitRun.el);
    const status = addText(box, 'p', 'exploit-status', '');
    addText(status, 'span', 'glitch', mapTexts.exploitDenied).dataset.text = mapTexts.exploitDenied;
  }

  // ---------- Клик по узлу и карточка ----------

  function onSelect(id) {
    const node = getNode(id);
    selected.set(state.layer, id);
    refresh();
    flashCard(cardId(id)); // откреплена и плавает где-то — вот она
    emit(`map:open:${id}`);
    if (isLocked(node)) deny(node);
  }

  // Первый клик — отказ; дальше каждый — «ну давай уже»
  async function deny(node) {
    if (denying || busy) return;
    play('error');
    if (card?.id === node.id) shake(card.el.querySelector('.card-inner'), 6, 380);
    if (state.denied) {
      insist();
      return;
    }
    denying = true;
    await wait(T.deniedHold);
    denying = false;
    state.denied = true;
    emit(`map:denied:${node.id}`);
  }

  function openCard(node) {
    closeCard();
    if (isFloating(cardId(node.id))) return;
    const el = createLooseCard(cardId(node.id), {
      onPin: closeCard,
      onClose: deselect,
    });
    cardsEl.append(el);
    card = { id: node.id, el, ...findCardSpot(node, el.offsetWidth, el.offsetHeight) };
    placeCard();
  }

  function closeCard() {
    card?.el.remove();
    card = null;
  }

  // Сторона, с которой карточка закроет меньше всего соседних узлов
  function findCardSpot(node, width, height) {
    const point = graph.anchor(node.id);
    const others = graph.ids().filter((id) => id !== node.id).map((id) => graph.anchor(id));
    let best = null;

    for (const dx of [CARD.gap, -CARD.gap - width]) {
      for (const dy of [-56, -height / 2, 70 - height]) {
        const { x, y } = clampCard(point.x + dx, point.y + dy, width, height);
        const covers = (p) => p.x > x - 60 && p.x < x + width + 60 && p.y > y - 56 && p.y < y + height + 28;
        // У края карточку может прижать к самому узлу
        const hidesNode = x < point.x + CARD.tile && x + width > point.x - CARD.tile;
        const score = others.filter(covers).length + (hidesNode ? 10 : 0);
        if (!best || score < best.score) best = { dx, dy, score };
      }
    }
    return best;
  }

  function clampCard(x, y, width, height) {
    const { w, h } = graph.size();
    return {
      x: Math.max(CARD.edge, Math.min(x, w - width - CARD.edge)),
      y: Math.max(CARD.edge, Math.min(y, h - height - CARD.edge)),
    };
  }

  // Карточка едет за узлом, если его тащат
  function placeCard() {
    const point = card && graph.anchor(card.id);
    if (!point) return;
    const { offsetWidth: width, offsetHeight: height } = card.el;
    const { x, y } = clampCard(point.x + card.dx, point.y + card.dy, width, height);
    card.el.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  }

  titleEl.classList.add('glitch');
  setTitle(false);
  buildLayer();

  view = {
    root, body, titleEl, graph, showNode, changeLayer, changeLayerNow, refresh, getRun: () => exploitRun,
  };
  revealStation(); // карточка могла открыться ещё в buildLayer
  return () => {
    graph.destroy();
    view = null;
  };
}

// ---------- Сцены ----------

// На время сцены (и отправки Разведчика) окно карты нельзя закрыть или сменить, а со слоя — уйти
async function scene(run) {
  if (!view) return;
  setBusy(true);
  try {
    await run(view);
  } finally {
    setBusy(false);
  }
}

export function setBusy(next) {
  busy = next;
  freezeTabs(next);
  document.querySelectorAll('.node-action.is-travel').forEach((button) => { button.disabled = next; });
}

// Сцена идёт на своём слое, даже если игрок ушёл на другой
function ensureLayer(layer) {
  if (state.layer !== layer) switchLayer(layer);
}

// Игрок ещё раз ткнул в запрещённый узел или его карточку
function insist() {
  if (busy || !view || !state.denied || !isLocked(getNode(HIDDEN)) || state.layer !== layerOf(HIDDEN)) return;
  emit(`map:insist:${HIDDEN}`);
}

function playScan() {
  const layer = Object.keys(state.scans).find((id) => scanOf(id) === 'running') ?? state.layer;
  return scene(async ({ graph, root, showNode }) => {
    ensureLayer(layer);
    const { nodes, links, burst } = LAYERS[layer];
    const queue = nodes.filter((item) => item.found);
    const every = burst ? T.burstEvery : T.scanEvery;
    compute(T.scanStart + every * queue.length + T.scanEnd);
    found.clear();
    play('dot');
    await wait(T.scanStart);

    for (const node of queue) {
      found.add(node.id);
      const el = showNode(node, { from: burst });
      links.filter((link) => link.includes(node.id)).forEach(([a, b]) => graph.addLink(a, b));
      if (!isLocked(node) && !node.small) decryptText(el.querySelector('.node-ip'), node.config.ip, T.scanDecrypt);
      play('node');
      await wait(every);
    }

    setScan(layer, 'done');
    root.classList.remove('is-scanning');
    if (LAYERS[layer].veil) unveil(graph, nodes.filter((node) => !node.found && !node.uplink));
    await wait(T.scanEnd);
  }).then(() => emit('map:scan:done'));
}

// Скан закончен: у скрытых до него узлов проявляются адреса и конфиги
function unveil(graph, nodes) {
  refreshCards('node:');
  for (const node of nodes) decryptText(graph.el(node.id).querySelector('.node-ip'), node.config.ip, T.unveil);
}

function playBreach() {
  return scene(async ({ root, body, titleEl }) => {
    const desktop = document.getElementById('desktop-ui');
    const titles = mapTexts.breachRoute;
    ensureLayer('gme');
    compute(BREACH.intro + BREACH.hop * (titles.length - 1) + BREACH.outro, { glitch: true });
    desktop.inert = true;
    body.classList.add('is-breach');
    desktop.classList.add('is-breach'); // прячет и откреплённые карточки
    const stopSound = startGlitch('hop_glitch');
    await runBreach({
      rect: root.getBoundingClientRect(),
      titleEl,
      titles,
      onHop(title) {
        titleEl.textContent = title;
        play('dot');
      },
      onCover() {
        // Экран тёмный: подменяем слой, сценарий потом подтвердит его своим шагом
        body.classList.remove('is-breach');
        desktop.classList.remove('is-breach');
        switchLayer('node');
      },
    });
    stopSound();
    desktop.inert = false;
  }).then(() => emit('map:breach:done'));
}

function playCrack() {
  return scene(async ({ graph, refresh }) => {
    const node = getNode(HIDDEN);
    ensureLayer(layerOf(HIDDEN));
    const el = graph.el(node.id);
    const glitching = runGlitch(T.crackGlitch);
    const stopSound = startGlitch('hack_glitch');
    compute(T.crackShield + T.shieldCrack + T.shieldShatter + T.crackIp, { glitch: true });

    await wait(T.crackShield);
    play('error');
    await breakShield(el, { crackMs: T.shieldCrack, shatterMs: T.shieldShatter });
    await glitching;
    stopSound();

    state.cracked = true;
    graph.setLabel(node.id, graphLabel(node));
    refresh();
    refreshCards('node:');
    play('confirm');
    await decryptText(el.querySelector('.node-ip'), node.config.ip, T.crackIp);
  }).then(() => emit('map:crack:done'));
}

// Взлом станции: ход — в окне эксплойтов, финал — ещё и в карточке станции.
// Сборка с уязвимостью-приманкой — ловушка: обрыв на «обходе защиты» (playTrap)
function playExploit() {
  if (isHoneypot(state.build?.vuln)) return playTrap();
  return scene(async ({ root, getRun }) => {
    const { build } = state;
    const run = getRun();
    const box = root.querySelector('.exploit-box');
    const status = box.querySelector('.exploit-status .glitch');
    const stagesMs = T.attackStages.reduce((sum, ms) => sum + ms, 0);
    compute(T.attackStart + stagesMs + T.attackFlip * 2, { glitch: true });

    await wait(T.attackStart);
    for (const [i, title] of exploitStages(build).entries()) {
      jolt(box);
      glitch(run.setTitle(title), T.attackJolt);
      await run.stage(i, EXPLOIT_LOG[i].map((line) => fillText(line, build)), T.attackStages[i], run.range(i));
      run.pass(i);
    }

    // «доступ запрещён» → «доступ разрешён»
    runGlitch(T.attackGlitch);
    jolt(box);
    play('error');
    await glitch(status, T.attackFlip);
    status.dataset.text = mapTexts.granted;
    status.parentElement.classList.add('is-ok');
    run.done(mapTexts.exploitDone);
    play('confirm');
    await Promise.all([glitch(status, T.attackFlip), decryptText(status, mapTexts.granted, T.attackFlip)]);
    await wait(T.attackHold);

    setMap({ station: 'open', exploit: false, attack: 'off' });
    for (const dd of stationRows('status')) decryptText(dd, mapTexts.granted, T.attackCard);
    await wait(T.attackCard);
  }).then(() => emit('map:exploit:done'));
}

// Ханипот: доставка как обычно, на «обходе защиты» — обрыв: помехи, красная вспышка, тряска,
// «HONEYPOT DETECTED». Сборка спалена (уходит из списка эксплойтов), всплывает уведомление от сеснея
function playTrap() {
  return scene(async ({ root, getRun }) => {
    const { build } = state;
    const run = getRun();
    const box = root.querySelector('.exploit-box');
    const [delivery, bypass] = EXPLOIT_LOG.map((lines) => lines.map((line) => fillText(line, build)));
    const total = T.attackStart + T.attackStages[0] + T.trapCut + T.trapGlitch + T.trapHold;
    compute(total, { glitch: true });

    await wait(T.attackStart);
    const stages = exploitStages(build);
    jolt(box);
    glitch(run.setTitle(stages[0]), T.attackJolt);
    await run.stage(0, delivery, T.attackStages[0], run.range(0));
    run.pass(0);
    jolt(box);
    glitch(run.setTitle(stages[1]), T.attackJolt);
    run.start(1, T.attackStages[1], run.range(1));
    run.log(bypass[0]);
    await wait(T.trapCut);

    // Обрыв
    saveState({ honeypotTriggered: true });
    play('error');
    runGlitch(T.trapGlitch, { dim: 0.45 });
    const stopSound = startGlitch('hack_glitch');
    redFlash();
    shake(box, 12, T.trapShake);
    run.log(mapTexts.trap.log);
    run.fail(1, mapTexts.trap.detected, T.trapGlitch);
    box.querySelector('.exploit-status .glitch').textContent = mapTexts.trap.intercepted;
    box.querySelector('.exploit-status .glitch').dataset.text = mapTexts.trap.intercepted;
    await wait(T.trapGlitch);
    stopSound();
    await wait(T.trapHold);

    setMap({ exploit: false, attack: 'off', build: null, trap: true });
    play('error');
  }).then(() => emit('map:exploit:honeypot'));
}

// Красная вспышка на весь экран
function redFlash() {
  const flash = document.createElement('div');
  flash.className = 'trap-flash';
  document.body.append(flash);
  animate(flash, { opacity: [0, 0.55, 0.1, 0.35, 0] }, { duration: T.trapFlash, easing: 'ease-out' })
    .finished.finally(() => flash.remove());
}

// Лёгкий глитч окна на переходах
function jolt(el) {
  const frames = [
    { transform: 'none', clipPath: 'inset(0)' },
    { transform: 'translateX(-6px) skewX(-2deg)', clipPath: 'inset(0 0 12% 0)' },
    { transform: 'translateX(5px)', clipPath: 'inset(9% 0 0 0)' },
    { transform: 'translateX(-3px) skewX(1.5deg)', clipPath: 'inset(0)' },
    { transform: 'none', clipPath: 'inset(0)' },
  ];
  animate(el, frames.map((frame) => ({ ...frame, easing: 'steps(1)' })), { duration: T.attackJolt });
}
