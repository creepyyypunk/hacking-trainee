// Состояние конструктора и то, что общее у форм Разведчика и Химеры.
// Форма живёт в «окне» view: { mainEl, run, refresh(), freeze(frozen) } — у каждой оно своё.

import { shake } from '../effects.js';
import { play } from '../sound.js';

const defaults = () => ({
  section: null,     // открытый раздел
  chimera: 'locked', // Химера: locked | ready | building | done
  build: {},         // введённое в Химере: { name, parts, mask } и поля цели (TARGET_FIELDS)
  honeypot: false,   // ханипот сработал: уязвимость-приманка в Химере помечена «✗ ханипот» и недоступна
  brute: 'locked',   // Брутфорс (глава 2): locked | ready | done (все словари испробованы)
  bruteForm: {},     // введённое в Брутфорсе: { target, dict, threads }
  bruteTried: [],    // испробованные словари (живут до перезагрузки)
  bruteHint: false,  // Сэнди уже советовала выкрутить потоки
});

export const state = defaults();

let busy = false;   // идёт сцена: форма и список разделов недоступны
let builder = null; // открытое окно конструктора: view + render()

export const isBusy = () => busy;
export const getView = () => builder;
export const setView = (next) => { builder = next; };

export function resetCore() {
  Object.assign(state, defaults());
  busy = false;
}

export function addText(parent, tag, className, text) {
  const el = document.createElement(tag);
  el.className = className;
  el.textContent = text;
  parent.append(el);
  return el;
}

// Пока идёт сцена, окно нельзя закрыть или сменить
export async function scene(view, title, playOut) {
  if (!view) return;
  busy = true;
  view.freeze(true);
  view.run.reset();
  view.run.setTitle(title);
  view.refresh();
  await playOut(view.run);
  busy = false;
  view.freeze(false);
  view.refresh();
}

// ---------- Поля ----------

// id — ключ в состоянии; prefix — чтобы id у Разведчика и Химеры не путались.
// Значение ввода ставится потом через .value: это ввод игрока, в разметку его нельзя
export const inputField = (prefix, id, { label, placeholder }, maxlength = 40) => field(prefix, id, label, `
  <input class="input" id="${prefix}-${id}" type="text" maxlength="${maxlength}" spellcheck="false" autocomplete="off"
    placeholder="${placeholder}">`);

export function selectField(prefix, id, { label, placeholder }, options, value) {
  const option = (item) => `<option value="${item}" ${item === value ? 'selected' : ''}>${item}</option>`;
  return field(prefix, id, label, `
    <select class="input" id="${prefix}-${id}">
      <option value="">${placeholder}</option>
      ${options.map(option).join('')}
    </select>`);
}

const field = (prefix, id, label, control) => `
  <div class="field" data-field="${id}">
    <label class="field-label" for="${prefix}-${id}">${label}</label>
    ${control}
    <p class="field-error" aria-live="polite"></p>
  </div>`;

// ---------- Подсказки под полями ----------

// Пусто — одна подсказка, неверно — другая, верно — пустая строка
export const hint = (empty, right, emptyText, wrongText) => (empty ? emptyText : right ? '' : wrongText);

const fieldEl = (view, field) => view.mainEl.querySelector(`.field[data-field="${field}"]`);

export function setHint(view, field, text) {
  const el = fieldEl(view, field);
  el.querySelector('.field-error').textContent = text;
  el.querySelector('.input')?.setAttribute('aria-invalid', String(Boolean(text)));
}

// Показывает подсказки; возвращает true, если всё верно
export function checkHints(view, hints) {
  Object.entries(hints).forEach(([field, text]) => setHint(view, field, text));
  const wrong = Object.keys(hints).find((field) => hints[field]);
  if (!wrong) return true;
  showField(view, wrong);
  shake(view.mainEl.querySelector('form'), 4, 250);
  play('error');
  return false;
}

// Прокручивает раздел к полю, если его не видно (не scrollIntoView: он двигает и окно)
export function showField(view, field) {
  const { mainEl } = view;
  const box = mainEl.getBoundingClientRect();
  const rect = fieldEl(view, field).getBoundingClientRect();
  if (rect.top < box.top) mainEl.scrollTop -= box.top - rect.top + 44; // и заголовок над полем
  else if (rect.bottom > box.bottom) mainEl.scrollTop += rect.bottom - box.bottom + 18;
}
