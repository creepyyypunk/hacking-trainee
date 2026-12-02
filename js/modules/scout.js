// Окно «Разведчик» на сетевой карте: форма, подбор порта, отправка. Всё бутафория.
// Открывает его «Разведать» в карточке станции; видно, только пока открыта карта.

import { SCOUT_TIMING as T } from '../builder-config.js';
import { emit, on } from '../bus.js';
import { raise } from '../cards.js';
import { animate, wait } from '../clock.js';
import {
  isEmpty, isRight, SCOUT_LOG, SCOUT_MISS_LOG, TARGET, TARGET_PORTS,
} from '../data/builder.js';
import { openTab } from '../desktop.js';
import { clampToScreen, makeDraggable } from '../drag.js';
import { decryptText, fadeOut, shake } from '../effects.js';
import { play } from '../sound.js';
import { scoutTexts as TEXT } from '../story.js';
import { fillText } from '../text.js';
import {
  checkHints, hint, inputField, isBusy, scene, setHint,
} from './builder-core.js';
import { isOpen as isMapOpen, setBusy } from './map.js';
import { createRun } from './run.js';

const GAP = 12; // от карточки станции до окна

const defaults = () => ({
  status: 'ready', // ready | sending | done
  open: false,     // окно открыто (при закрытой карте — спрятано вместе с ней)
  fields: {},      // введённое: { ip, port }
  tried: [],       // неверные порты, которые уже пробовали
});
const state = defaults();

let view = null; // окно на экране: { el, mainEl, run, refresh, freeze }
let pos = null;  // где оно стоит; null — рядом с карточкой станции

export function initScout() {
  on('map:recon:station', openScout);
  on('tab:open:map', () => { if (state.open) show(); });
  on('tab:close:map', hide);
  on('scout:play:send', playScout);
  window.addEventListener('resize', () => { if (view) move(pos); });
}

// ---------- Состояние ----------

// Для отладчика
export const getStatus = () => `${state.status}, ошибок ${state.tried.length}${state.open ? ' · открыт' : ''}`;

export function reset() {
  Object.assign(state, defaults());
  hide();
  pos = null;
}

// scout — правка состояния: чего в ней нет, остаётся как было
export function applyState({ scout }) {
  const before = JSON.stringify(state);
  Object.assign(state, structuredClone(scout));
  if (JSON.stringify(state) === before) return;
  if (!state.open) close();
  else if (view) render();
  else if (isMapOpen()) show(); // иначе появится вместе с картой
}

// ---------- Окно ----------

function openScout() {
  if (state.status === 'done') return;
  openTab('map'); // карточка могла быть откреплена, а карта закрыта
  state.open = true;
  if (!view) {
    show();
    return;
  }
  raise(view.el);
  animate(view.el, { borderColor: ['#7CE0C3', '#2E3135'] }, { duration: T.flash });
}

function close() {
  state.open = false;
  hide();
  pos = null; // откроют снова — опять рядом с карточкой
}

function hide() {
  view?.el.remove();
  view = null;
}

function show() {
  if (view) return;
  const el = document.createElement('article');
  el.id = 'scout-window';
  el.className = 'card is-floating scout-window';
  el.innerHTML = `
    <header class="card-head">
      <span class="card-title">${TEXT.title}</span>
      <button class="icon-btn" type="button" aria-label="Закрыть">✕</button>
    </header>
    <div class="scout-body"></div>`;
  const head = el.querySelector('.card-head');
  const closeEl = el.querySelector('.icon-btn');
  const mainEl = el.querySelector('.scout-body');

  // Что доступно: зависит от того, идёт ли отправка
  function refresh() {
    closeEl.disabled = isBusy();
    mainEl.querySelector('fieldset').disabled = isBusy() || state.status !== 'ready';
  }

  document.getElementById('cards-layer').append(el);
  view = { el, mainEl, run: null, refresh, freeze: setBusy };
  render();
  raise(el);
  move(pos ?? findSpot());

  closeEl.addEventListener('click', close);
  el.addEventListener('pointerdown', () => raise(el));
  makeDraggable(head, {
    getPos: () => pos,
    getSize: () => ({ width: el.offsetWidth, height: el.offsetHeight }),
    setPos: move,
  });
}

function move(next) {
  const { offsetWidth: width, offsetHeight: height } = view.el;
  pos = clampToScreen(next, { width, height });
  view.el.style.transform = `translate(${pos.x}px, ${pos.y}px)`;
}

// Справа от карточки станции; не влезает — слева
function findSpot() {
  const { offsetWidth: width, offsetHeight: height } = view.el;
  const rect = [...document.querySelectorAll('.card[data-card="node:station"]')]
    .map((el) => el.getBoundingClientRect())
    .find((item) => item.width > 0);
  if (!rect) return { x: (window.innerWidth - width) / 2, y: (window.innerHeight - height) / 2 };
  const right = rect.right + GAP;
  const left = rect.left - GAP - width;
  const fitsRight = right + width + GAP <= window.innerWidth;
  return { x: fitsRight || left < GAP ? right : left, y: rect.top };
}

// ---------- Форма ----------

function render() {
  const { mainEl } = view;
  mainEl.innerHTML = `
    <form class="build scout" novalidate autocomplete="off">
      <fieldset>
        ${inputField('scout', 'ip', TEXT.ip)}
        ${portField()}
        <button class="btn" type="submit">${TEXT.send}</button>
      </fieldset>
    </form>`;
  view.run = createRun(TEXT);
  mainEl.append(view.run.el);
  if (state.status === 'done') view.run.done(TEXT.done);

  mainEl.querySelector('#scout-ip').value = state.fields.ip ?? '';
  const form = mainEl.querySelector('form');
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    submit();
  });
  form.addEventListener('input', (event) => {
    const { field } = event.target.closest('.field').dataset;
    state.fields[field] = field === 'port' ? Number(event.target.value) : event.target.value;
    setHint(view, field, '');
  });
  view.refresh();
}

function portField() {
  const { fields, tried } = state;
  const port = (item) => `
    <label class="port ${tried.includes(item) ? 'is-tried' : ''}">
      <input type="radio" name="scout-port" value="${item}"
        ${item === fields.port ? 'checked' : ''} ${tried.includes(item) ? 'disabled' : ''}>
      <span class="port-number">${item}</span>
      <span class="port-note">${TEXT.tried}</span>
    </label>`;
  return `
    <div class="field" data-field="port">
      <span class="field-label" id="scout-port-label">${TEXT.port}</span>
      <div class="ports" role="radiogroup" aria-labelledby="scout-port-label">
        ${TARGET_PORTS.map(port).join('')}
      </div>
      <p class="field-error" aria-live="polite"></p>
    </div>`;
}

// Порт так не проверяем, он — загадка
function getHints() {
  const { ip, port } = state.fields;
  return {
    ip: hint(isEmpty(ip), isRight('ip', ip), TEXT.ipEmpty, TEXT.ipWrong),
    port: hint(!port, !state.tried.includes(port), TEXT.portEmpty, TEXT.portTried),
  };
}

function submit() {
  if (isBusy() || state.status !== 'ready') return;
  const ok = checkHints(view, getHints());
  move(pos); // с подсказками окно подросло
  if (!ok) return;
  // Верно: отправку запустит следующий шаг сценария
  if (state.fields.port === TARGET.port) emit('scout:hit');
  else playMiss(state.fields.port);
}

// ---------- Отправка ----------

const fillLines = (lines) => lines.map((line) => fillText(line, state.fields));

function playMiss(port) {
  return scene(view, TEXT.sending, async (run) => {
    const third = 1 / 3;
    await run.stage(0, fillLines(SCOUT_LOG[0]), T.missStage, [0, third]);
    run.pass(0);
    await run.stage(1, fillLines(SCOUT_MISS_LOG), T.missInject, [third, third * 1.5]);

    play('error');
    shake(run.el, 6, 380);
    state.tried.push(port);
    markTried(port);
    emit(`scout:miss:${state.tried.length}`);
    await run.fail(1, TEXT.miss, T.missGlitch);
    await wait(T.missHold);
  });
}

// Введённое остаётся, меняется только пометка порта
function markTried(port) {
  const input = view.mainEl.querySelector(`.port input[value="${port}"]`);
  input.disabled = true;
  input.closest('.port').classList.add('is-tried');
}

// В конце окно закрывается само
function playScout() {
  return scene(view, TEXT.sending, async (run) => {
    for (const [i, lines] of SCOUT_LOG.entries()) {
      await run.stage(i, fillLines(lines), T.stages[i], run.range(i));
      run.pass(i);
      if (i === 1) emit(`scout:inside:${state.tried.length ? 'later' : 'first'}`);
    }
    state.status = 'done';
    play('confirm');
    await decryptText(run.done(TEXT.done), TEXT.done, T.doneDecrypt);
    await wait(T.doneHold);
    await fadeOut(view.el, T.close);
  }).then(() => {
    close();
    emit('scout:done');
  });
}
