// Раздел «Конструктор»: окно и список разделов. Всё бутафория: «отправка» — анимация и готовые строки.
// Что доступно по сюжету, решает сценарий — через applyState (state.builder в setup шага story.js).
// Сами разделы — scout.js и chimera.js, общее — builder-core.js.

import { emit, on } from '../bus.js';
import { SECTIONS } from '../data/builder.js';
import { registerTab } from '../desktop.js';
import { builderTexts } from '../story.js';
import {
  addText, getView, isBusy, resetCore, setView, state,
} from './builder-core.js';
import { playChimera, renderChimera, resetChimera } from './chimera.js';
import { playScout, renderScout } from './scout.js';

export function initBuilder() {
  registerTab('builder', mountBuilder);
  on('builder:play:scout', playScout);
  on('builder:play:chimera', playChimera);
}

// ---------- Состояние ----------

// Для отладчика
export const getStatus = () => [
  state.section ?? '—',
  `разведчик ${state.scout}, ошибок ${state.tried.length}`,
  `химера ${state.chimera}`,
].join(' · ');

// Окно закрывает desktop.reset
export function reset() {
  resetCore();
  resetChimera();
}

// builder — правка состояния: чего в ней нет, остаётся как было
export function applyState({ builder }) {
  if (!Object.keys(builder).length) return;
  const before = JSON.stringify(state);
  Object.assign(state, structuredClone(builder));
  // Ничего не изменилось — не перерисовываем: на месте останутся лог и прокрутка
  if (JSON.stringify(state) !== before) getView()?.render();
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
  const view = { mainEl, render, refresh, run: null };

  function render() {
    listEl.querySelectorAll('.builder-item').forEach((el) => {
      el.classList.toggle('is-active', el.dataset.section === state.section);
      el.classList.toggle('is-pulsing', el.dataset.section === state.pulse);
    });
    mainEl.replaceChildren();
    mainEl.scrollTop = 0;
    view.run = null;
    if (state.section === 'scout') view.run = renderScout(mainEl);
    else if (state.section === 'chimera' && state.chimera !== 'locked') view.run = renderChimera(mainEl);
    else addText(mainEl, 'p', 'window-stub', state.section ? builderTexts.stub : builderTexts.empty);
    refresh();
  }

  // Что доступно: зависит от того, идёт ли сцена
  function refresh() {
    listEl.inert = isBusy();
    const form = mainEl.querySelector('form');
    if (!form) return;
    const status = state[state.section]; // разделы с формой называются как их поля в state
    form.querySelectorAll('fieldset, [type="submit"]').forEach((el) => {
      el.disabled = isBusy() || status !== 'ready';
    });
    form.classList.toggle('is-assembling', status === 'building');
  }

  setView(view);
  render();
  return () => setView(null);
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
    getView().render();
  }
  emit(`builder:open:${id}`);
}
