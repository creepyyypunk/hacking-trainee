// Раздел «Конструктор»: окно и список разделов. Всё бутафория: «сборка» — анимация и готовые строки.
// Что доступно по сюжету, решает сценарий — через applyState (state.builder в setup шага story.js).
// Химера — chimera.js, Брутфорс — brute.js, общее с Разведчиком — builder-core.js.

import { emit, on } from '../bus.js';
import { SECTIONS } from '../data/builder.js';
import { freezeTabs, registerTab } from '../desktop.js';
import { clearZone, setZone } from '../sandy.js';
import { saveState } from '../store.js';
import { builderTexts } from '../story.js';
import {
  addText, getView, isBusy, resetCore, setView, state,
} from './builder-core.js';
import { renderBrute, resetBrute } from './brute.js';
import { playChimera, renderChimera, resetChimera } from './chimera.js';

const BRUTE_ZONE = '.brute-side'; // блок перебора: лог, счётчики, прогресс

export function initBuilder() {
  registerTab('builder', mountBuilder);
  on('builder:play:chimera', playChimera);
}

// ---------- Состояние ----------

// Для отладчика
export const getStatus = () => {
  const tried = state.bruteTried.length ? ` (${state.bruteTried.join(', ')})` : '';
  const trap = state.honeypot ? ' · ханипот' : '';
  return `${state.section ?? '—'} · химера ${state.chimera}${trap} · брутфорс ${state.brute}${tried}`;
};

// Окно закрывает desktop.reset
export function reset() {
  resetCore();
  resetChimera();
  resetBrute();
}

// builder — правка состояния: чего в ней нет, остаётся как было
export function applyState({ builder }) {
  if (!Object.keys(builder).length) return;
  const before = JSON.stringify(state);
  Object.assign(state, structuredClone(builder));
  if (state.honeypot) saveState({ honeypotTriggered: true }); // прыжок на шаг после ловушки — флаг как при проходе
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
      el.classList.toggle('is-locked', isLocked(el.dataset.section));
    });
    mainEl.replaceChildren();
    mainEl.scrollTop = 0;
    view.run = null;
    const brute = state.section === 'brute' && state.brute !== 'locked';
    // в «Брутфорсе» Сэнди говорит из-под блока перебора (sandy.js, зона)
    if (brute) setZone(BRUTE_ZONE);
    else clearZone(BRUTE_ZONE);
    if (state.section === 'chimera' && state.chimera !== 'locked') view.run = renderChimera(mainEl);
    else if (brute) view.run = renderBrute(mainEl);
    else addText(mainEl, 'p', 'window-stub', state.section ? builderTexts.stub : builderTexts.empty);
    refresh();
  }

  // Что доступно: зависит от того, идёт ли сцена
  function refresh() {
    listEl.inert = isBusy();
    const form = mainEl.querySelector('form');
    if (!form) return;
    const ready = state.section === 'brute' ? state.brute !== 'locked' : state.chimera === 'ready';
    form.querySelectorAll('fieldset, [type="submit"]').forEach((el) => {
      el.disabled = isBusy() || !ready;
    });
    form.classList.toggle('is-assembling', state.section === 'chimera' && state.chimera === 'building');
  }

  setView(view);
  render();
  return () => {
    setView(null);
    clearZone(BRUTE_ZONE);
  };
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

// Брутфорс до главы 2 закрыт: клик — только реакция Сэнди
const isLocked = (id) => id === 'brute' && state.brute === 'locked';

function openSection(id) {
  if (isLocked(id)) {
    emit(`builder:locked:${id}`);
    return;
  }
  if (state.section !== id) {
    state.section = id;
    getView().render();
  }
  emit(`builder:open:${id}`);
}
