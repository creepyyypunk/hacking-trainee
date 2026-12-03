// Мини-игра расшифровки ключа (глава 3, часть 4) — в окне дешифратора, на месте вывода key.enc.
// Всё бутафория: сетка, «слои шифра» и буфер — головоломка, ключ на выходе — FINAL_KEY из data/secrets.js.
//
// Правила: первый ход — любая ячейка верхней строки, дальше по очереди: столбец выбранной ячейки → её строка →
// столбец… Выбранная ячейка гаснет. Слой засчитан, когда его значения идут в буфере подряд. Собраны все три — успех;
// буфер кончился, ходить некуда или время вышло — «Сбой обхода» и через паузу новая сетка, без наказания.
// После KEYGAME.helpAfter провалов — «Сэнди, помоги»: подсвечивает следующую верную ячейку, по одной за нажатие.
//
// Генерация: сначала маршрут по правилам (KEYGAME.route ходов), на нём — строка значений, слои — её куски внахлёст.
// Решатель проверяет, что все три собираются в пределах буфера и что кратчайшее решение не слишком короткое.
//
// Окно рисует дешифратор: mount(box, { solved, onApply }) — при каждой его перерисовке; всё нужное живёт тут.
// Решено — событие keygame:solved (в конце анимации), decrypt.js ставит decode: 'solved'.
// Состояние сценария — state.keygame: { fails } (в setup — «хотя бы столько»); остальное — до перезагрузки.
// Реплики Сэнди — события keygame:* (реакции — comments в story.js); «по ходу» — не чаще KEYGAME_TIMING.talkGap.

import { emit } from '../bus.js';
import { after, every, now, wait } from '../clock.js';
import { isDev } from '../config.js';
import { FINAL_KEY } from '../data/secrets.js';
import { freezeTabs } from '../desktop.js';
import { decryptText, shake } from '../effects.js';
import { KEYGAME as K, KEYGAME_TIMING as T } from '../remote-config.js';
import {
  clearZone, endCompute, setPanic, setZone,
} from '../sandy.js';
import { play } from '../sound.js';
import { loadState } from '../store.js';
import { keygameTexts as TEXT } from '../story.js';

const fresh = () => ({
  puzzle: null,      // { grid: [[значение]], layers: [[значение]] }
  picks: [],         // выбранные ячейки по порядку: [r, c]
  startedAt: null,   // когда пошёл таймер (первый клик); null — ещё не пошёл
  phase: 'play',     // play | fail (сбой на экране) | scatter (сетка рассыпается) | key (ключ проявляется) | solved
  reason: null,      // почему сбой: time | buffer | stuck
  fails: 0,
  hint: null,        // [r, c] — ячейка, которую подсветила Сэнди
  panic: false,      // последние секунды
  hurried: [],       // пороги таймера, на которых Сэнди уже торопила
  saidAt: -Infinity, // когда Сэнди в последний раз говорила «по ходу»
});

let game = fresh();
let view = null;      // { box, solved, onApply }
let stopTick = null;  // таймер раунда
let preview = null;   // [r, c] — ячейка под курсором

// Пока игра на экране, Сэнди говорит из-под строки правил, по центру (зона, sandy.js): сетку, буфер и слои не закрывает
const ZONE = '.kg-rule';
const ZONE_AVOID = ['.kg-head', '.kg-board', '.kg-side', '.kg-slots'];

// ---------- Сценарий ----------

export function reset() {
  stopTimer();
  game = fresh();
  view = null;
  preview = null;
  clearZone(ZONE);
}

// keygame — правка: чего в ней нет, не трогаем. fails — «хотя бы столько» (для прыжка на шаг с подсказкой)
export function applyState({ keygame }) {
  if (!keygame || keygame.fails === undefined || keygame.fails <= game.fails) return;
  game.fails = keygame.fails;
  render();
}

const PHASES = { fail: 'сбой', scatter: 'успех', key: 'успех', solved: 'решено' };
export function getStatus() {
  if (!game.puzzle) return PHASES[game.phase] ?? '—';
  const done = game.puzzle.layers.filter((layer) => contains(values(), layer)).length;
  const time = game.startedAt === null ? 'таймер стоит' : `${Math.ceil(timeLeft() / 1000)} с`;
  return `${PHASES[game.phase] ?? 'игра'} · слоёв ${done}/3 · буфер ${game.picks.length}/${K.buffer} · ${time} · провалов ${game.fails}`;
}

// ---------- Окно ----------

export function mount(box, options) {
  view = { box, ...options };
  if (options.solved) game.phase = 'solved';
  else if (!game.puzzle && game.phase === 'play') newRound();
  render();
}

export function unmount() {
  view = null;
  preview = null;
  clearZone(ZONE);
}

function render() {
  if (!view) return;
  const { box } = view;
  box.replaceChildren();
  if (['key', 'solved'].includes(game.phase)) {
    box.append(keyView(game.phase === 'solved'));
    clearZone(ZONE);
    return;
  }
  const root = make('div', `kg ${game.panic ? 'is-panic' : ''} ${game.phase === 'scatter' ? 'is-scatter' : ''}`);
  root.innerHTML = `
    <header class="kg-head">
      <div>
        <p class="kg-title">${TEXT.title}</p>
        <p class="kg-sub">${TEXT.sub}</p>
      </div>
      <div class="kg-timer"><span class="kg-time"></span><span class="kg-time-note"></span></div>
    </header>
    <div class="kg-main">
      <div class="kg-board" style="--size: ${K.size}"></div>
      <aside class="kg-side">
        <p class="kg-label">${TEXT.layers}</p>
        <ol class="kg-layers"></ol>
        <div class="kg-tools"></div>
      </aside>
    </div>
    <div class="kg-buffer">
      <p class="kg-label">${TEXT.buffer}</p>
      <div class="kg-slots"></div>
    </div>
    <p class="kg-rule">${TEXT.rule}</p>`;
  box.append(root);
  setZone(ZONE, { avoid: ZONE_AVOID, cover: true }); // строку правил задеть можно, если под ней тесно
  drawBoard(root.querySelector('.kg-board'));
  drawLayers();
  drawBuffer();
  drawTimer();
  drawTools(root.querySelector('.kg-tools'));
}

const part = (selector) => view?.box.querySelector(selector);

function drawBoard(board) {
  const { grid } = game.puzzle;
  const open = game.phase === 'play' ? available(game.picks) : [];
  const line = activeLine(game.picks);
  const used = new Set(game.picks.map(cellKey));
  // Полоса под доступной строкой или столбцом
  if (game.phase === 'play') {
    const band = make('span', `kg-band is-${line.axis}`);
    band.style.setProperty(line.axis === 'row' ? '--row' : '--col', String(line.index + 1));
    board.append(band);
  }
  grid.forEach((row, r) => row.forEach((value, c) => {
    const cell = [r, c];
    const isOpen = open.some((item) => same(item, cell));
    const button = make('button', 'kg-cell', value);
    button.type = 'button';
    button.dataset.r = r;
    button.dataset.c = c;
    button.style.gridArea = `${r + 1} / ${c + 1}`;
    button.classList.toggle('is-open', isOpen);
    button.classList.toggle('is-used', used.has(cellKey(cell)));
    button.classList.toggle('is-hint', same(game.hint, cell));
    if (game.phase === 'scatter') scatterStyle(button);
    button.addEventListener('click', () => pickCell(cell));
    if (isOpen) {
      const show = () => setPreview(cell);
      const hide = () => { if (same(preview, cell)) setPreview(null); };
      button.addEventListener('pointerenter', show);
      button.addEventListener('focus', show);
      button.addEventListener('pointerleave', hide);
      button.addEventListener('blur', hide);
    }
    board.append(button);
  }));
  if (game.phase === 'fail') {
    const banner = make('div', 'kg-fail');
    banner.append(make('p', 'kg-fail-title', TEXT.fail), make('p', 'kg-fail-reason', TEXT.reasons[game.reason] ?? ''));
    board.append(banner);
  }
}

// Успех: ячейки разлетаются каждая в свою сторону
function scatterStyle(button) {
  const spread = (max) => `${Math.round((Math.random() * 2 - 1) * max)}`;
  button.style.setProperty('--dx', `${spread(160)}px`);
  button.style.setProperty('--dy', `${spread(120) - 40}px`);
  button.style.setProperty('--rot', `${spread(90)}deg`);
  button.style.setProperty('--delay', `${Math.round(Math.random() * 260)}ms`);
}

// Слои: собранное — мятным; под курсором — какую ячейку слоя продвинет выбор (или что собьёт прогресс)
function drawLayers() {
  const list = part('.kg-layers');
  if (!list) return;
  list.replaceChildren();
  const buffer = values();
  const next = preview ? [...buffer, valueAt(preview)] : null;
  game.puzzle.layers.forEach((layer, i) => {
    const done = contains(buffer, layer);
    const have = done ? layer.length : progress(buffer, layer);
    const will = next && !done ? progress(next, layer) : have;
    const item = make('li', 'kg-layer');
    item.classList.toggle('is-done', done);
    item.classList.toggle('is-will', will === layer.length && !done);
    item.classList.toggle('is-break', will < have);
    item.append(make('span', 'kg-layer-name', TEXT.layer(i + 1)));
    const chips = make('span', 'kg-chips');
    layer.forEach((value, j) => {
      const chip = make('span', 'kg-chip', value);
      chip.classList.toggle('is-have', j < have);
      chip.classList.toggle('is-next', j >= have && j < will);
      chips.append(chip);
    });
    item.append(chips);
    item.append(make('span', 'kg-layer-mark', done ? '✓' : layerNote(have, will)));
    list.append(item);
  });
}

const layerNote = (have, will) => {
  if (will > have) return '+1';
  if (will < have) return TEXT.breaks;
  return '';
};

function drawBuffer() {
  const slots = part('.kg-slots');
  if (!slots) return;
  slots.replaceChildren();
  const buffer = values();
  for (let i = 0; i < K.buffer; i++) {
    const slot = make('span', 'kg-slot', buffer[i] ?? '');
    slot.classList.toggle('is-filled', i < buffer.length);
    if (preview && i === buffer.length) {
      slot.textContent = valueAt(preview);
      slot.classList.add('is-ghost');
    }
    slots.append(slot);
  }
}

function drawTimer() {
  const timer = part('.kg-timer');
  if (!timer) return;
  const left = timeLeft();
  const seconds = Math.ceil(left / 1000);
  timer.querySelector('.kg-time').textContent = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  timer.querySelector('.kg-time-note').textContent = game.startedAt === null ? TEXT.timerIdle : '';
  timer.classList.toggle('is-idle', game.startedAt === null);
  timer.classList.toggle('is-low', game.startedAt !== null && left <= K.panicAt);
}

function drawTools(tools) {
  if (game.fails >= K.helpAfter) {
    const help = make('button', 'btn kg-help', TEXT.help);
    help.type = 'button';
    help.id = 'keygame-help';
    help.disabled = game.phase !== 'play';
    help.addEventListener('click', giveHint);
    tools.append(help);
  }
  if (isDev()) {
    const solve = make('button', 'btn kg-dev', TEXT.devSolve);
    solve.type = 'button';
    solve.title = 'только в режиме разработчика';
    solve.disabled = game.phase !== 'play';
    solve.addEventListener('click', win);
    tools.append(solve);
  }
}

function setPreview(cell) {
  preview = cell;
  drawLayers();
  drawBuffer();
}

// ---------- Ключ ----------

// Итог: ключ по центру, «ключ получен», «Скопировать» и «Применить к папке». ready — кнопки видны сразу.
// Ключ написан целиком: проявление расшифровкой запускает win (перерисовали посреди него — просто виден ключ)
function keyView(ready) {
  const root = make('div', `kg-done ${ready ? 'is-ready' : ''}`);
  root.append(make('p', 'kg-label', TEXT.keyLabel));
  root.append(make('p', 'kg-key', FINAL_KEY));
  root.append(make('p', 'kg-got', TEXT.got));
  const actions = make('div', 'kg-actions');
  const copy = make('button', 'btn kg-copy', TEXT.copy);
  copy.type = 'button';
  copy.addEventListener('click', () => copyKey(copy));
  const apply = make('button', 'btn kg-apply', TEXT.apply);
  apply.type = 'button';
  apply.id = 'keygame-apply';
  apply.addEventListener('click', applyKey);
  actions.append(copy, apply);
  root.append(actions);
  if (loadState().finalKey) root.append(make('p', 'kg-note', TEXT.applied));
  return root;
}

async function copyKey(button) {
  try {
    await navigator.clipboard.writeText(FINAL_KEY);
  } catch {
    // буфер обмена недоступен — ключ и так на экране
  }
  play('dot');
  button.textContent = TEXT.copied;
  after(T.copied, () => { button.textContent = TEXT.copy; });
  emit('keygame:copy');
}

function applyKey() {
  play('confirm');
  const filled = Boolean(view?.onApply?.());
  render();
  emit(`keygame:apply:${filled ? 'field' : 'saved'}`);
}

// ---------- Ходы ----------

function pickCell(cell) {
  if (game.phase !== 'play') return;
  if (!available(game.picks).some((item) => same(item, cell))) {
    miss(cell);
    return;
  }
  const before = game.puzzle.layers.map((layer) => contains(values(), layer));
  const first = game.startedAt === null;
  if (first) startTimer();
  game.picks.push(cell);
  game.hint = null;
  preview = null;
  play('key');
  render();

  const buffer = values();
  const done = game.puzzle.layers.map((layer) => contains(buffer, layer));
  if (done.every(Boolean)) {
    win();
    return;
  }
  const gained = done.some((item, i) => item && !before[i]);
  if (gained) {
    play('confirm');
    talk('keygame:layer', { left: done.filter((item) => !item).length }, true);
  }
  if (game.picks.length >= K.buffer) fail('buffer');
  else if (!available(game.picks).length) fail('stuck');
  else if (first) talk('keygame:start');
  else if (!gained && isClose(buffer, done)) talk('keygame:close');
}

// Остался один слой, и до него один ход
function isClose(buffer, done) {
  const left = game.puzzle.layers.filter((layer, i) => !done[i]);
  return left.length === 1 && progress(buffer, left[0]) === left[0].length - 1;
}

function miss(cell) {
  play('error');
  const button = part(`.kg-cell[data-r="${cell[0]}"][data-c="${cell[1]}"]`);
  if (button) shake(button, 3, T.miss);
  talk('keygame:miss');
}

// Реплика Сэнди: «по ходу» — не чаще talkGap; always — слой, провал, подсказка
function talk(name, data, always = false) {
  const time = now();
  if (!always && time - game.saidAt < T.talkGap) return;
  game.saidAt = time;
  emit(name, data);
}

// ---------- Таймер ----------

const timeLeft = () => (game.startedAt === null ? K.time : Math.max(0, K.time - (now() - game.startedAt)));

function startTimer() {
  game.startedAt = now();
  stopTick = every(T.tick, tick);
}

function stopTimer() {
  stopTick?.();
  stopTick = null;
}

function tick() {
  const left = timeLeft();
  drawTimer();
  if (left <= 0) {
    fail('time');
    return;
  }
  if (left <= K.panicAt && !game.panic) {
    game.panic = true;
    setPanic(true);
    part('.kg')?.classList.add('is-panic');
    talk('keygame:panic', {}, true);
    return;
  }
  const mark = K.hurryAt.find((item) => left <= item && !game.hurried.includes(item));
  if (mark === undefined) return;
  game.hurried.push(mark);
  talk('keygame:hurry');
}

// ---------- Раунды ----------

function newRound() {
  stopTimer();
  Object.assign(game, {
    puzzle: generate(), picks: [], startedAt: null, phase: 'play', reason: null, hint: null, panic: false, hurried: [],
  });
  preview = null;
  setPanic(false);
}

// Мягкий провал: «Сбой обхода», через паузу — новая сетка. Второй провал открывает подсказку
async function fail(reason) {
  stopTimer();
  Object.assign(game, { phase: 'fail', reason, panic: false, hint: null });
  game.fails += 1;
  preview = null;
  setPanic(false);
  play('error');
  render();
  const board = part('.kg-board');
  if (board) shake(board, 6, 380);
  talk(game.fails === K.helpAfter ? 'keygame:help:ready' : 'keygame:fail', { reason }, true);
  await wait(T.failPause);
  newRound();
  render();
}

// «Сэнди, помоги»: следующая ячейка кратчайшего решения. Отсюда уже не собрать — ход раунда откатывается
// к началу (та же сетка, таймер снова ждёт первого клика)
function giveHint() {
  if (game.phase !== 'play') return;
  let route = solve(game.puzzle.grid, game.puzzle.layers, game.picks);
  let name = 'keygame:help';
  if (!route) {
    stopTimer();
    Object.assign(game, { picks: [], startedAt: null, panic: false, hurried: [] });
    setPanic(false);
    route = solve(game.puzzle.grid, game.puzzle.layers, []);
    name = 'keygame:help:reset';
  }
  [game.hint] = route;
  play('dot');
  render();
  talk(name, {}, true);
}

// Успех: сетка рассыпается, ключ проявляется расшифровкой, потом «ключ получен» и кнопки
async function win() {
  if (game.phase !== 'play') return;
  stopTimer();
  Object.assign(game, { phase: 'scatter', panic: false, hint: null });
  preview = null;
  endCompute(); // уф: паника кончилась
  freezeTabs(true);
  play('confirm');
  render();
  await wait(T.scatter);

  game.phase = 'key';
  render();
  const key = part('.kg-key');
  if (key) {
    key.textContent = '';
    play('key');
    await decryptText(key, FINAL_KEY, T.keyDecrypt);
  } else {
    await wait(T.keyDecrypt);
  }
  await wait(T.keyHold);
  part('.kg-done')?.classList.add('is-ready');
  play('confirm');
  game.phase = 'solved';
  freezeTabs(false);
  emit('keygame:solved');
}

// ---------- Правила ----------

const cellKey = ([r, c]) => `${r}:${c}`;
const same = (a, b) => Boolean(a && b) && a[0] === b[0] && a[1] === b[1];
const valueAt = ([r, c]) => game.puzzle.grid[r][c];
const values = () => game.picks.map(valueAt);

// Где можно ходить: до первого хода — верхняя строка; после хода в строке — столбец выбранной, после столбца — строка
function activeLine(picks) {
  if (!picks.length) return { axis: 'row', index: 0 };
  const [r, c] = picks.at(-1);
  return picks.length % 2 ? { axis: 'col', index: c } : { axis: 'row', index: r };
}

function available(picks) {
  const used = new Set(picks.map(cellKey));
  const { axis, index } = activeLine(picks);
  return Array.from({ length: K.size }, (_, i) => (axis === 'row' ? [index, i] : [i, index]))
    .filter((cell) => !used.has(cellKey(cell)));
}

// Слой идёт в буфере подряд
function contains(buffer, layer) {
  for (let i = 0; i + layer.length <= buffer.length; i++) {
    if (layer.every((value, j) => buffer[i + j] === value)) return true;
  }
  return false;
}

// Сколько первых значений слоя лежит в конце буфера (собран — вся длина)
function progress(buffer, layer) {
  if (contains(buffer, layer)) return layer.length;
  for (let k = Math.min(layer.length - 1, buffer.length); k > 0; k--) {
    if (layer.slice(0, k).every((value, j) => buffer[buffer.length - k + j] === value)) return k;
  }
  return 0;
}

// Кратчайшее продолжение от picks, после которого собраны все слои и буфер не переполнен; нет — null.
// Перебор с углублением: веток не больше 4, глубина — не больше буфера
function solve(grid, layers, picks) {
  const done = (list) => {
    const buffer = list.map(([r, c]) => grid[r][c]);
    return layers.every((layer) => contains(buffer, layer));
  };
  const search = (list, limit) => {
    if (done(list)) return [];
    if (list.length >= limit) return null;
    for (const cell of available(list)) {
      const rest = search([...list, cell], limit);
      if (rest) return [cell, ...rest];
    }
    return null;
  };
  for (let limit = picks.length; limit <= K.buffer; limit++) {
    const found = search(picks, limit);
    if (found) return found;
  }
  return null;
}

// ---------- Генерация ----------

const rand = (n) => Math.floor(Math.random() * n);
const randomValue = () => K.values[rand(K.values.length)];
const ORDERS = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];

// Все способы уложить слои в строку длиной KEYGAME.route: порядок и с какого места начинается каждый
function makeLayouts() {
  const out = [];
  for (const order of ORDERS) {
    const [l1, l2, l3] = order.map((i) => K.layers[i]);
    for (let o1 = 0; o1 < Math.min(l1, l2); o1++) {
      for (let o2 = 0; o2 < Math.min(l2, l3); o2++) {
        if (l1 + l2 + l3 - o1 - o2 === K.route) out.push({ order, starts: [0, l1 - o1, l1 - o1 + l2 - o2] });
      }
    }
  }
  return out;
}

// Как уложить три слоя в строку маршрута: порядок и нахлёсты (считается один раз)
const LAYOUTS = makeLayouts();
if (!LAYOUTS.length) console.error('keygame: слои KEYGAME.layers не укладываются в маршрут KEYGAME.route');

// Маршрут по правилам: случайные ходы, тупик — начать заново
function randomRoute() {
  const route = [];
  while (route.length < K.route) {
    const options = available(route);
    if (!options.length) return null;
    route.push(options[rand(options.length)]);
  }
  return route;
}

function generate() {
  for (let attempt = 0; attempt < 500; attempt++) {
    const route = randomRoute();
    if (!route || !LAYOUTS.length) continue;
    const line = route.map(randomValue);
    const { order, starts } = LAYOUTS[rand(LAYOUTS.length)];
    const layers = [];
    order.forEach((i, n) => { layers[i] = line.slice(starts[n], starts[n] + K.layers[i]); });
    // Слой целиком внутри другого — собрался бы сам собой
    if (layers.some((a, i) => layers.some((b, j) => i !== j && contains(b, a)))) continue;
    const grid = Array.from({ length: K.size }, () => Array.from({ length: K.size }, randomValue));
    route.forEach(([r, c], i) => { grid[r][c] = line[i]; });
    const best = solve(grid, layers, []);
    if (best && best.length >= K.shortest) return { grid, layers };
  }
  // Сюда не попадаем; на всякий случай — сетка, где маршрут — первая строка и столбец
  console.error('keygame: не удалось сгенерировать сетку');
  return fallbackPuzzle();
}

// Запасная сетка: слои — по порядку на диагональном маршруте (0,0)→(1,0)→(1,1)→(2,1)→(2,2)→(3,2)
function fallbackPuzzle() {
  const route = [[0, 0], [1, 0], [1, 1], [2, 1], [2, 2], [3, 2]];
  const line = ['1C', 'BD', '55', 'E9', '7A', 'FF'];
  const grid = Array.from({ length: K.size }, (_, r) => Array.from({ length: K.size }, (__, c) => K.values[(r * 2 + c * 3 + 1) % K.values.length]));
  route.forEach(([r, c], i) => { grid[r][c] = line[i]; });
  return { grid, layers: [line.slice(0, 2), line.slice(1, 4), line.slice(2, 6)] };
}

function make(tag, className, text) {
  const el = document.createElement(tag);
  el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}
