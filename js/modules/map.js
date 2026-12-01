// Раздел «Сетевая карта»: окно, слои, карточки узлов и сцены (скан, проброс, взлом).
// Что доступно по сюжету, решает сценарий — через applyState (state.map в setup шага story.js).

import { emit, on } from '../bus.js';
import { clampCards, createLooseCard, flashCard, refreshCards, registerCards } from '../cards.js';
import { wait } from '../clock.js';
import { PLAYER_IP } from '../config.js';
import { getNode, LAYERS } from '../data/nodes.js';
import { freezeTabs, registerTab } from '../desktop.js';
import { decryptText, fadeOut, glitch, shake } from '../effects.js';
import { MAP_TIMING as T } from '../map-config.js';
import { play } from '../sound.js';
import { mapTexts } from '../story.js';
import { resetBreach, runBreach, runGlitch } from './breach.js';
import { createGraph } from './map-graph.js';
import { breakShield } from './shield.js';

const STATION = 'station';
const MASK_GLYPHS = '█▓▒░#%&@';

// gap — от центра узла до карточки: мимо подписи и щита; tile — ближе подходить нельзя совсем
const CARD = { gap: 66, tile: 32, edge: 14 };
const cardId = (id) => `node:${id}`;

const DEFAULTS = {
  layer: 'local',
  go: null,       // узел, у которого доступно «Перейти»
  scan: 'off',    // off | ready | running | done
  cracked: false, // щит со скрытого узла снят
  select: null,   // узел с открытой карточкой
  station: 'blocked', // доксер-станция: blocked | recon | scouted | revealed
  exploit: false, // открыто окно «Выбери эксплойт»
};
const state = { ...DEFAULTS };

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
}

// ---------- Состояние ----------

// Для отладчика
export const getLayer = () => state.layer;
export const getStation = () => state.station;

// Окно карты закрывает desktop.reset — вместе с ним останавливается и граф
export function reset() {
  Object.assign(state, DEFAULTS);
  found.clear();
  revealed = 0;
  revealing = false;
  resetBreach();
  const desktop = document.getElementById('desktop-ui');
  desktop.inert = false;
  desktop.classList.remove('is-breach');
}

// map — правка состояния: чего в ней нет, остаётся как было
export function applyState({ map }) {
  if (Object.keys(map).length) setMap(map);
}

function setMap(patch) {
  const layerChanged = Boolean(patch.layer) && patch.layer !== state.layer;
  if (layerChanged) state.select = null;
  Object.assign(state, patch);

  refreshCards('node:');
  if (layerChanged) view?.changeLayer();
  else view?.refresh();
}

const isLocked = (node) => Boolean(node.hidden) && !state.cracked;

function isVisible(node) {
  return !node.found || state.scan === 'done' || (state.scan === 'running' && found.has(node.id));
}

// Подпись узла: у скрытого — решётки
function nodeLabel(node) {
  return isLocked(node)
    ? { name: mapTexts.hiddenName, ip: mapTexts.hiddenIp, iconName: 'shield' }
    : { name: node.name, ip: node.config.ip, iconName: node.icon };
}

// ---------- Карточка узла ----------

function nodeCard(id) {
  const node = getNode(id);
  if (!node) return null;
  return { title: nodeLabel(node).name, fill: (body) => fillNodeCard(body, node) };
}

function fillNodeCard(body, node) {
  const locked = isLocked(node);
  body.classList.add('node-card');
  if (locked) addText(body, 'p', 'node-denied', mapTexts.denied);

  const wrap = document.createElement('div');
  const list = document.createElement('dl');
  wrap.className = 'node-list';
  list.className = 'node-config';
  for (const [field, value] of Object.entries(node.config)) {
    addText(list, 'dt', '', mapTexts.fields[field]);
    const dd = addText(list, 'dd', '', locked ? lockedValue(field) : value);
    dd.dataset.field = field;
    if (isMasked(node, field)) mask(dd);
    if (node.open && field === 'status') dd.classList.add('is-warn');
  }
  wrap.append(list);
  if (node.open && !isScouted()) addText(wrap, 'p', 'node-mask', mapTexts.masked);
  body.append(wrap);

  if (node.type === 'endpoint') addAction(body, mapTexts.hack, () => hack(node.id));
  if (node.open && state.station === 'recon') {
    addAction(body, mapTexts.recon, () => emit(`map:recon:${node.id}`), 'is-go');
  }
  if (node.type === 'transit' && state.go === node.id) {
    addAction(body, mapTexts.go, (button) => go(node.id, button), 'is-go');
  }
}

const lockedValue = (field) => (field === 'ip' ? mapTexts.hiddenIp : mapTexts.hiddenValue);

function addText(parent, tag, className, text) {
  const el = document.createElement(tag);
  el.className = className;
  el.textContent = text;
  parent.append(el);
  return el;
}

function hack(id) {
  // Карточка может быть откреплена, а карта закрыта — тогда окно откроет сценарий, если он этого ждёт
  if (id === STATION && view) setExploit(true);
  emit(`map:hack:${id}`);
}

function setExploit(open) {
  state.exploit = open;
  view?.refresh();
}

// ---------- Конфиг доксер-станции: скрытые строки и их раскрытие ----------

const isScouted = () => state.station === 'scouted' || state.station === 'revealed';
const hiddenFields = (node) => Object.keys(node.config).filter((field) => !node.open.includes(field));

function isMasked(node, field) {
  if (!node.open || node.open.includes(field) || state.station === 'revealed') return false;
  return state.station !== 'scouted' || hiddenFields(node).indexOf(field) >= revealed;
}

// Мусор вместо значения; у каждой строки свой ритм глитча
function mask(dd) {
  const length = Math.min(22, Math.max(6, dd.textContent.length));
  dd.classList.add('is-masked');
  dd.style.setProperty('--glitch-delay', `${-Math.round(Math.random() * 3000)}ms`);
  dd.textContent = Array.from(
    { length },
    () => MASK_GLYPHS[Math.floor(Math.random() * MASK_GLYPHS.length)],
  ).join('');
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
      dd.textContent = value;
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

function addAction(body, text, onClick, className = '') {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = `node-action ${className}`;
  button.textContent = text;
  button.addEventListener('click', () => onClick(button));
  body.append(button);
}

async function go(id, button) {
  button.disabled = true;
  play('dot');
  await wait(T.goDelay);
  emit(`map:go:${id}`);
}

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
        <p class="exploit-empty">${mapTexts.exploitEmpty}</p>
      </section>
    </div>`;
  body.prepend(root);

  const cardsEl = root.querySelector('.map-cards');
  const scanEl = root.querySelector('.map-scan');
  const graphEl = root.querySelector('.map-graph');
  const exploitEl = root.querySelector('.exploit');
  let card = null; // { id, el, dx, dy } — карточка и её сдвиг от узла
  let layerTask = 0;

  const graph = createGraph(graphEl, { onSelect, onFrame: placeCard });
  scanEl.addEventListener('click', () => emit('map:scan'));
  exploitEl.addEventListener('click', (event) => {
    if (event.target === exploitEl || event.target.closest('.icon-btn')) setExploit(false);
  });
  // Клик по пустому месту закрывает карточку
  graphEl.addEventListener('click', (event) => {
    if (event.target === graphEl) deselect();
  });

  function deselect() {
    closeCard();
    state.select = null;
    refresh();
  }

  // ---------- Слой ----------

  function buildLayer() {
    const { nodes, links } = LAYERS[state.layer];
    graph.clear();
    nodes.filter(isVisible).forEach((node, i) => showNode(node, i * T.layerStagger));
    links.forEach(([a, b], i) => graph.addLink(a, b, i * T.layerStagger));
    refresh();
  }

  function showNode(node, delay = 0) {
    const el = graph.addNode(node, nodeLabel(node), delay);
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
    scanEl.disabled = state.scan !== 'ready';
    scanEl.classList.toggle('is-ready', state.scan === 'ready');
    scanEl.textContent = state.scan === 'running' ? mapTexts.scanning : mapTexts.scan;
    root.classList.toggle('is-scanning', state.scan === 'running');
    exploitEl.hidden = !state.exploit;

    const node = state.select && getNode(state.select);
    if (node && graph.el(node.id) && card?.id !== node.id) openCard(node);
    showInfo(node);
    graphEl.querySelectorAll('.map-node').forEach((el) => {
      el.classList.toggle('is-selected', el.dataset.id === state.select);
    });
    revealStation();
  }

  function showInfo(node) {
    if (!node) {
      infoEl.textContent = '';
      return;
    }
    const { name, ip } = nodeLabel(node);
    infoEl.textContent = `${name} · ${ip}`;
  }

  // ---------- Клик по узлу и карточка ----------

  function onSelect(id) {
    const node = getNode(id);
    state.select = id;
    refresh();
    emit(`map:open:${id}`);
    if (isLocked(node)) deny(node);
  }

  async function deny(node) {
    play('error');
    if (card?.id === node.id) shake(card.el.querySelector('.card-inner'), 6, 380);
    await wait(T.deniedHold);
    emit(`map:denied:${node.id}`);
  }

  function openCard(node) {
    closeCard();
    if (flashCard(cardId(node.id))) return; // уже откреплена и плавает где-то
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

  view = { root, body, titleEl, graph, showNode, changeLayer, changeLayerNow, refresh };
  revealStation(); // карточка могла открыться ещё в buildLayer
  return () => {
    graph.destroy();
    view = null;
  };
}

// ---------- Сцены ----------

// На время сцены окно карты нельзя закрыть или сменить
async function scene(run) {
  if (!view) return;
  freezeTabs(true);
  try {
    await run(view);
  } finally {
    freezeTabs(false);
  }
}

function playScan() {
  return scene(async ({ graph, root, showNode }) => {
    const { nodes, links } = LAYERS[state.layer];
    found.clear();
    play('dot');
    await wait(T.scanStart);

    for (const node of nodes.filter((item) => item.found)) {
      found.add(node.id);
      const el = showNode(node);
      links.filter((link) => link.includes(node.id)).forEach(([a, b]) => graph.addLink(a, b));
      decryptText(el.querySelector('.node-ip'), nodeLabel(node).ip, T.scanDecrypt);
      play('dot');
      await wait(T.scanEvery);
    }
    root.classList.remove('is-scanning');
    await wait(T.scanEnd);
  }).then(() => emit('map:scan:done'));
}

function playBreach() {
  return scene(async ({ root, body, titleEl, changeLayerNow }) => {
    const desktop = document.getElementById('desktop-ui');
    desktop.inert = true;
    body.classList.add('is-breach');
    desktop.classList.add('is-breach'); // прячет и откреплённые карточки
    await runBreach({
      rect: root.getBoundingClientRect(),
      titleEl,
      titles: mapTexts.breachRoute,
      onHop(title) {
        titleEl.textContent = title;
        play('dot');
      },
      onCover() {
        // Экран тёмный: подменяем слой, сценарий потом подтвердит его своим шагом
        state.layer = 'node';
        body.classList.remove('is-breach');
        desktop.classList.remove('is-breach');
        changeLayerNow();
      },
    });
    desktop.inert = false;
  }).then(() => emit('map:breach:done'));
}

function playCrack() {
  return scene(async ({ graph, refresh }) => {
    const node = LAYERS[state.layer].nodes.find((item) => item.hidden);
    const el = graph.el(node.id);
    const glitching = runGlitch(T.crackGlitch);

    await wait(T.crackShield);
    play('error');
    await breakShield(el, { crackMs: T.shieldCrack, shatterMs: T.shieldShatter });
    await glitching;

    state.cracked = true;
    graph.setLabel(node.id, nodeLabel(node));
    refresh();
    refreshCards('node:');
    play('confirm');
    await decryptText(el.querySelector('.node-ip'), node.config.ip, T.crackIp);
  }).then(() => emit('map:crack:done'));
}
