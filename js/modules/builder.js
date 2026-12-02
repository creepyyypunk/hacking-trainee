// Раздел «Конструктор»: окно и список разделов. Всё бутафория: «сборка» — анимация и готовые строки.
// Что доступно по сюжету, решает сценарий — через applyState (state.builder в setup шага story.js).
// Химера — chimera.js, общее с Разведчиком — builder-core.js.

import { emit, on } from '../bus.js';
import { SECTIONS } from '../data/builder.js';
import { freezeTabs, registerTab } from '../desktop.js';
import { builderTexts } from '../story.js';
import {
  addText, getView, isBusy, resetCore, setView, state,
} from './builder-core.js';
import { playChimera, renderChimera, resetChimera } from './chimera.js';

export function initBuilder() {
  registerTab('builder', mountBuilder);
  on('builder:play:chimera', playChimera);
}

// ---------- Состояние ----------

// Для отладчика
export const getStatus = () => `${state.section ?? '—'} · химера ${state.chimera}`;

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
  // Ничего не изменилось — не перерисовываем: на месте останутся ход сборки и прокрутка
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
  const view = { mainEl, render, refresh, freeze: freezeTabs, run: null };

  function render() {
    listEl.querySelectorAll('.builder-item').forEach((el) => {
      el.classList.toggle('is-active', el.dataset.section === state.section);
    });
    mainEl.replaceChildren();
    mainEl.scrollTop = 0;
    view.run = null;
    if (state.section === 'chimera' && state.chimera !== 'locked') view.run = renderChimera(mainEl);
    else addText(mainEl, 'p', 'window-stub', state.section ? builderTexts.stub : builderTexts.empty);
    refresh();
  }

  // Что доступно: зависит от того, идёт ли сцена
  function refresh() {
    listEl.inert = isBusy();
    const form = mainEl.querySelector('form');
    if (!form) return;
    form.querySelectorAll('fieldset, [type="submit"]').forEach((el) => {
      el.disabled = isBusy() || state.chimera !== 'ready';
    });
    form.classList.toggle('is-assembling', state.chimera === 'building');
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
  if (state.section !== id) {
    state.section = id;
    getView().render();
  }
  emit(`builder:open:${id}`);
}
