// Конструктор: состояние и то, что общее у Разведчика и Химеры.

import { TARGET, TARGET_OS, TARGET_PORTS } from '../data/builder.js';
import { freezeTabs } from '../desktop.js';
import { shake } from '../effects.js';
import { play } from '../sound.js';
import { builderTexts } from '../story.js';

const TEXT = builderTexts.target;

const defaults = () => ({
  section: null,     // открытый раздел
  scout: 'locked',   // Разведчик: locked (ещё рано) | ready | sending | done
  fields: {},        // введённое в Разведчике: { os, ip, port }
  tried: [],         // неверные порты, которые уже пробовали
  chimera: 'locked', // Химера: locked | ready | building | done
  build: {},         // введённое в Химере: { name, os, ip, port, parts, mask }
  pulse: null,       // раздел, который мягко пульсирует, пока его не откроют
});

export const state = defaults();

let busy = false; // идёт сцена: форма и список разделов недоступны
let view = null;  // открытое окно конструктора: { mainEl, render, refresh, run }

export const isBusy = () => busy;
export const getView = () => view;
export const setView = (next) => { view = next; };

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
export async function scene(title, playOut) {
  if (!view) return;
  busy = true;
  freezeTabs(true);
  view.run.reset();
  view.run.setTitle(title);
  view.refresh();
  await playOut(view.run);
  busy = false;
  freezeTabs(false);
  view.refresh();
}

// ---------- Поля цели ----------

// prefix — чтобы id у Разведчика и Химеры не путались
export function osField(prefix, value) {
  const option = (os) => `<option ${os === value ? 'selected' : ''}>${os}</option>`;
  return `
    <div class="field" data-field="os">
      <label class="field-label" for="${prefix}-os">${TEXT.os}</label>
      <select class="input" id="${prefix}-os">
        <option value="">${TEXT.osNone}</option>
        ${TARGET_OS.map(option).join('')}
      </select>
      <p class="field-error" aria-live="polite"></p>
    </div>`;
}

// Значение ставится потом через .value: это ввод игрока, в разметку его нельзя
export function ipField(prefix) {
  return `
    <div class="field" data-field="ip">
      <label class="field-label" for="${prefix}-ip">${TEXT.ip}</label>
      <input class="input" id="${prefix}-ip" type="text" maxlength="24" spellcheck="false" autocomplete="off"
        placeholder="0.0.0.0">
      <p class="field-error" aria-live="polite"></p>
    </div>`;
}

export function portField(prefix, label, value, tried = []) {
  const port = (item) => `
    <label class="port ${tried.includes(item) ? 'is-tried' : ''}">
      <input type="radio" name="${prefix}-port" value="${item}"
        ${item === value ? 'checked' : ''} ${tried.includes(item) ? 'disabled' : ''}>
      <span class="port-number">${item}</span>
      <span class="port-note">${TEXT.tried}</span>
    </label>`;
  return `
    <div class="field" data-field="port">
      <span class="field-label" id="${prefix}-port-label">${label}</span>
      <div class="ports" role="radiogroup" aria-labelledby="${prefix}-port-label">
        ${TARGET_PORTS.map(port).join('')}
      </div>
      <p class="field-error" aria-live="polite"></p>
    </div>`;
}

// ---------- Подсказки под полями ----------

// Пусто — одна подсказка, неверно — другая, верно — пустая строка
export const hint = (empty, right, emptyText, wrongText) => (empty ? emptyText : right ? '' : wrongText);

// ОС и IP — мягко, без штрафа
export function targetHints({ os, ip = '' }) {
  const typedIp = ip.replace(/\s/g, '').replaceAll(',', '.');
  return {
    os: hint(!os, os === TARGET.os, TEXT.osEmpty, TEXT.osWrong),
    ip: hint(!typedIp, typedIp === TARGET.ip, TEXT.ipEmpty, TEXT.ipWrong),
  };
}

const fieldEl = (field) => view.mainEl.querySelector(`.field[data-field="${field}"]`);

export function setHint(field, text) {
  const el = fieldEl(field);
  el.querySelector('.field-error').textContent = text;
  el.querySelector('.input')?.setAttribute('aria-invalid', String(Boolean(text)));
}

// Показывает подсказки; возвращает true, если всё верно
export function checkHints(hints) {
  Object.entries(hints).forEach(([field, text]) => setHint(field, text));
  const wrong = Object.keys(hints).find((field) => hints[field]);
  if (!wrong) return true;
  showField(wrong);
  shake(view.mainEl.querySelector('form'), 4, 250);
  play('error');
  return false;
}

// Прокручивает раздел к полю, если его не видно (не scrollIntoView: он двигает и окно)
export function showField(field) {
  const { mainEl } = view;
  const box = mainEl.getBoundingClientRect();
  const rect = fieldEl(field).getBoundingClientRect();
  if (rect.top < box.top) mainEl.scrollTop -= box.top - rect.top + 18;
  else if (rect.bottom > box.bottom) mainEl.scrollTop += rect.bottom - box.bottom + 18;
}
