// Раздел «Конструктор»: список разделов и Разведчик. Всё бутафория: «отправка» — анимация и готовые строки.
// Что доступно по сюжету, решает сценарий — через applyState (state.builder в setup шага story.js).

import { SCOUT_TIMING as T } from '../builder-config.js';
import { emit, on } from '../bus.js';
import { animate, wait } from '../clock.js';
import {
  SCOUT_ANSWER, SCOUT_LOG, SCOUT_MISS_LOG, SCOUT_OS, SCOUT_PORTS, SECTIONS,
} from '../data/builder.js';
import { freezeTabs, registerTab } from '../desktop.js';
import { decryptText, glitch, shake } from '../effects.js';
import { play } from '../sound.js';
import { builderTexts } from '../story.js';

const TEXT = builderTexts.scout;

const defaults = () => ({
  section: null,    // открытый раздел
  scout: 'locked',  // Разведчик: locked (ещё рано) | ready | sending | done
  fields: {},       // введённое: { os, ip, port }
  tried: [],        // неверные порты, которые уже пробовали
  pulse: null,      // раздел, который мягко пульсирует, пока его не откроют
});

let state = defaults();
let busy = false; // идёт отправка: форма и список разделов недоступны
let view = null;  // открытое окно конструктора

export function initBuilder() {
  registerTab('builder', mountBuilder);
  on('builder:play:scout', playScout);
}

// ---------- Состояние ----------

// Для отладчика
export const getStatus = () => `${state.section ?? '—'} · ${state.scout} · ошибок ${state.tried.length}`;

// Окно закрывает desktop.reset
export function reset() {
  state = defaults();
  busy = false;
}

// builder — правка состояния: чего в ней нет, остаётся как было
export function applyState({ builder }) {
  if (!Object.keys(builder).length) return;
  Object.assign(state, structuredClone(builder));
  view?.render();
}

// ---------- Окно ----------

function mountBuilder({ body }) {
  body.classList.add('is-builder');
  const root = document.createElement('div');
  root.className = 'builder';
  root.innerHTML = `
    <nav class="builder-list" aria-label="Разделы"></nav>
    <div class="builder-main"></div>`;
  body.prepend(root);

  const listEl = root.querySelector('.builder-list');
  const mainEl = root.querySelector('.builder-main');
  for (const section of SECTIONS) listEl.append(createItem(section));

  function render() {
    listEl.querySelectorAll('.builder-item').forEach((el) => {
      el.classList.toggle('is-active', el.dataset.section === state.section);
      el.classList.toggle('is-pulsing', el.dataset.section === state.pulse);
    });
    mainEl.replaceChildren();
    if (state.section === 'scout') renderScout(mainEl);
    else addText(mainEl, 'p', 'window-stub', state.section ? builderTexts.stub : builderTexts.empty);
    refresh();
  }

  // Что доступно: зависит от того, идёт ли отправка
  function refresh() {
    listEl.inert = busy;
    const form = mainEl.querySelector('fieldset');
    if (form) form.disabled = busy || state.scout !== 'ready';
  }

  view = { mainEl, render, refresh };
  render();
  return () => { view = null; };
}

function createItem({ id, title, soon }) {
  const el = document.createElement('button');
  el.type = 'button';
  el.className = 'builder-item';
  el.dataset.section = id;
  el.disabled = Boolean(soon);
  addText(el, 'span', '', title);
  if (soon) addText(el, 'span', 'builder-badge', builderTexts.soon);
  el.addEventListener('click', () => openSection(id));
  return el;
}

function openSection(id) {
  if (state.pulse === id) state.pulse = null;
  if (state.section !== id) {
    state.section = id;
    view.render();
  }
  emit(`builder:open:${id}`);
}

function addText(parent, tag, className, text) {
  const el = document.createElement(tag);
  el.className = className;
  el.textContent = text;
  parent.append(el);
  return el;
}

// ---------- Разведчик: форма ----------

function renderScout(mainEl) {
  const { fields, tried } = state;
  const option = (os) => `<option ${os === fields.os ? 'selected' : ''}>${os}</option>`;
  const port = (value) => `
    <label class="port ${tried.includes(value) ? 'is-tried' : ''}">
      <input type="radio" name="scout-port" value="${value}"
        ${value === fields.port ? 'checked' : ''} ${tried.includes(value) ? 'disabled' : ''}>
      <span class="port-number">${value}</span>
      <span class="port-note">${TEXT.tried}</span>
    </label>`;

  mainEl.innerHTML = `
    <form class="scout" novalidate autocomplete="off">
      <fieldset>
        <div class="field" data-field="os">
          <label class="field-label" for="scout-os">${TEXT.os}</label>
          <select class="input" id="scout-os">
            <option value="">${TEXT.osNone}</option>
            ${SCOUT_OS.map(option).join('')}
          </select>
          <p class="field-error" aria-live="polite"></p>
        </div>
        <div class="field" data-field="ip">
          <label class="field-label" for="scout-ip">${TEXT.ip}</label>
          <input class="input" id="scout-ip" type="text" maxlength="24" spellcheck="false" autocomplete="off"
            placeholder="0.0.0.0">
          <p class="field-error" aria-live="polite"></p>
        </div>
        <div class="field" data-field="port">
          <span class="field-label" id="scout-port-label">${TEXT.port}</span>
          <div class="ports" role="radiogroup" aria-labelledby="scout-port-label">
            ${SCOUT_PORTS.map(port).join('')}
          </div>
          <p class="field-error" aria-live="polite"></p>
        </div>
        <button class="btn" type="submit">${TEXT.send}</button>
      </fieldset>
    </form>
    <section class="run" aria-live="polite">
      <p class="run-title"><span class="glitch"></span></p>
      <ol class="run-stages">${TEXT.stages.map((stage) => `<li>${stage}</li>`).join('')}</ol>
      <div class="run-bar"><div class="run-fill"></div></div>
      <ol class="run-log"></ol>
    </section>`;

  mainEl.querySelector('#scout-ip').value = fields.ip ?? ''; // не через разметку: это ввод игрока
  mainEl.querySelector('form').addEventListener('submit', (event) => {
    event.preventDefault();
    submit();
  });
  mainEl.querySelector('form').addEventListener('input', (event) => {
    const { field } = event.target.closest('.field').dataset;
    state.fields[field] = field === 'port' ? Number(event.target.value) : event.target.value;
    setHint(field, '');
  });
  if (state.scout === 'done') showDone();
  else resetRun();
}

function setHint(field, text) {
  const el = view.mainEl.querySelector(`.field[data-field="${field}"]`);
  el.querySelector('.field-error').textContent = text;
  el.querySelector('.input')?.setAttribute('aria-invalid', String(Boolean(text)));
}

// ОС и IP — мягко, без штрафа: подсказка под полем. Порт так не проверяем, он — загадка
function getHints() {
  const { os, ip = '', port } = state.fields;
  const typedIp = ip.replace(/\s/g, '').replaceAll(',', '.');
  const hint = (empty, right, emptyText, wrongText) => (empty ? emptyText : right ? '' : wrongText);
  return {
    os: hint(!os, os === SCOUT_ANSWER.os, TEXT.osEmpty, TEXT.osWrong),
    ip: hint(!typedIp, typedIp === SCOUT_ANSWER.ip, TEXT.ipEmpty, TEXT.ipWrong),
    port: hint(!port, !state.tried.includes(port), TEXT.portEmpty, TEXT.portTried),
  };
}

function submit() {
  if (busy || state.scout !== 'ready') return;
  const hints = getHints();
  Object.entries(hints).forEach(([field, text]) => setHint(field, text));
  if (Object.values(hints).some(Boolean)) {
    shake(view.mainEl.querySelector('form'), 4, 250);
    play('error');
    return;
  }
  // Верно: отправку запустит следующий шаг сценария
  if (state.fields.port === SCOUT_ANSWER.port) emit('builder:scout:hit');
  else playMiss(state.fields.port);
}

// ---------- Разведчик: отправка ----------

const part = (selector) => view.mainEl.querySelector(selector);

function setTitle(text) {
  const el = part('.run-title .glitch');
  el.dataset.text = text;
  el.textContent = text;
  return el;
}

function resetRun() {
  part('.run').classList.remove('is-failed', 'is-done');
  part('.run-log').replaceChildren();
  part('.run-fill').style.transform = '';
  view.mainEl.querySelectorAll('.run-stages li').forEach((el) => { el.className = ''; });
  setTitle(TEXT.idle);
}

function showDone() {
  part('.run').classList.add('is-done');
  part('.run-fill').style.transform = 'scaleX(1)';
  view.mainEl.querySelectorAll('.run-stages li').forEach((el) => { el.className = 'is-passed'; });
  return setTitle(TEXT.done);
}

function addLog(text) {
  addText(part('.run-log'), 'li', '', `› ${text.replace('{port}', state.fields.port)}`);
}

// Этап: строки лога равномерно, полоса от from до to (доли 0…1)
async function runStage(index, lines, ms, [from, to]) {
  part(`.run-stages li:nth-child(${index + 1})`).className = 'is-active';
  const fill = part('.run-fill');
  const ends = [`scaleX(${from})`, `scaleX(${to})`];
  fill.style.transform = ends[1];
  animate(fill, { transform: ends }, { duration: ms, easing: 'linear' });
  play('dot');
  for (const line of lines) {
    addLog(line);
    await wait(ms / lines.length);
  }
}

const passStage = (index) => { part(`.run-stages li:nth-child(${index + 1})`).className = 'is-passed'; };

// Пока идёт отправка, окно нельзя закрыть или сменить
async function scene(run) {
  if (!view) return;
  busy = true;
  freezeTabs(true);
  resetRun();
  setTitle(TEXT.sending);
  view.refresh();
  await run();
  busy = false;
  freezeTabs(false);
  view.refresh();
}

function playMiss(port) {
  return scene(async () => {
    const third = 1 / 3;
    await runStage(0, SCOUT_LOG[0], T.missStage, [0, third]);
    passStage(0);
    await runStage(1, SCOUT_MISS_LOG, T.missInject, [third, third * 1.5]);

    part('.run-stages li:nth-child(2)').className = 'is-failed';
    part('.run').classList.add('is-failed');
    play('error');
    shake(part('.run'), 6, 380);
    state.tried.push(port);
    markTried(port);
    emit(`builder:scout:miss:${state.tried.length}`);
    await glitch(setTitle(TEXT.miss), T.missGlitch);
    await wait(T.missHold);
  });
}

// Введённое остаётся, меняется только пометка порта
function markTried(port) {
  const input = part(`.port input[value="${port}"]`);
  input.disabled = true;
  input.closest('.port').classList.add('is-tried');
}

function playScout() {
  return scene(async () => {
    const count = SCOUT_LOG.length;
    for (const [i, lines] of SCOUT_LOG.entries()) {
      await runStage(i, lines, T.stages[i], [i / count, (i + 1) / count]);
      passStage(i);
      if (i === 1) emit(`builder:scout:inside:${state.tried.length ? 'later' : 'first'}`);
    }
    state.scout = 'done';
    play('confirm');
    await decryptText(showDone(), TEXT.done, T.doneDecrypt);
    await wait(T.doneHold);
  }).then(() => emit('builder:scout:done'));
}
