// Химера: форма «собери своё» и анимация сборки. Всё бутафория.

import { CHIMERA_TIMING as T } from '../builder-config.js';
import { emit } from '../bus.js';
import { isFloating } from '../cards.js';
import { after, animate, wait } from '../clock.js';
import {
  CHIMERA_MASK_LOG, CHIMERA_PACK_LOG, CHIMERA_PARTS, isEmpty, isHoneypot, isInstalled, isRight, MASKS, TARGET_FIELDS,
} from '../data/builder.js';
import { decryptText } from '../effects.js';
import { play } from '../sound.js';
import { saveState } from '../store.js';
import { builderTexts } from '../story.js';
import { fillText } from '../text.js';
import {
  checkHints, getView, hint, inputField, isBusy, scene, selectField, setHint, showField, state,
} from './builder-core.js';
import { createRun } from './run.js';

const TEXT = builderTexts.chimera;
const NAME_MAX = 24;

let named = '';         // на какое название Сэнди уже отозвалась
let vulnSeen = false;   // игрок уже дошёл до поля уязвимости: Сэнди подсказала (приманку) — второй раз молчит
let cascading = false;  // «Полный фарш» как раз включает функции

export function resetChimera() {
  named = '';
  vulnSeen = false;
  cascading = false;
}

const cleanName = () => (state.build.name ?? '').trim();
const hasPart = (id) => (state.build.parts ?? []).includes(id);
// До «Полного фарша» функции неактивны. После него включена хоть одна — снятую Сэнди возвращает
const isUnlocked = () => Boolean(state.build.parts?.length);
const doneText = () => fillText(TEXT.done, { name: cleanName() });

// ---------- Форма ----------

export function renderChimera(mainEl) {
  const { build } = state;
  // Не disabled: клик по неактивной функции нужен — на него отзывается Сэнди
  const off = !isUnlocked();
  const part = ({ id, title }) => `
    <label class="part ${off ? 'is-off' : ''}" data-part="${id}">
      <input type="checkbox" value="${id}" ${hasPart(id) ? 'checked' : ''} ${off ? 'aria-disabled="true"' : ''}>
      <span class="part-box" aria-hidden="true"><svg viewBox="0 0 12 12"><path d="M2.5 6.5 5 9l4.5-6"/></svg></span>
      <span>${title}</span>
    </label>`;
  const target = ({ id, options }) => (options
    ? selectField('chimera', id, TEXT.target[id], options, build[id])
    : inputField('chimera', id, TEXT.target[id]));
  const mask = (game) => `
    <label class="port">
      <input type="radio" name="chimera-mask" value="${game}" ${game === build.mask ? 'checked' : ''}>
      <span class="port-number">${game}</span>
    </label>`;

  mainEl.innerHTML = `
    <form class="build chimera" novalidate autocomplete="off">
      <fieldset>
        <p class="chimera-sub">${TEXT.subtitle}</p>
        ${inputField('chimera', 'name', TEXT.name, NAME_MAX)}
        <div class="chimera-target" role="group" aria-labelledby="chimera-target-label">
          <p class="chimera-label" id="chimera-target-label">${TEXT.targetTitle}</p>
          ${TARGET_FIELDS.map(target).join('')}
        </div>
        <div class="field chimera-parts" data-field="parts" role="group" aria-labelledby="chimera-parts-label">
          <span class="field-label" id="chimera-parts-label">${TEXT.parts}</span>
          <button class="parts-all" type="button">${TEXT.partsAll}</button>
          ${CHIMERA_PARTS.map(part).join('')}
          <p class="field-error" aria-live="polite"></p>
        </div>
        <div class="field chimera-mask" data-field="mask">
          <span class="field-label" id="chimera-mask-label">${TEXT.mask}</span>
          <div class="ports" role="radiogroup" aria-labelledby="chimera-mask-label">${MASKS.map(mask).join('')}</div>
          <p class="field-note">${TEXT.maskNote}</p>
          <p class="field-error" aria-live="polite"></p>
        </div>
        <button class="btn" type="submit">${TEXT.send}</button>
      </fieldset>
      <div class="chimera-side"></div>
    </form>`;

  const run = createRun(TEXT);
  const form = mainEl.querySelector('form');
  const nameEl = mainEl.querySelector('#chimera-name');
  form.querySelector('.chimera-side').append(run.el);
  form.querySelectorAll('input.input').forEach((el) => {
    el.value = build[el.closest('.field').dataset.field] ?? '';
  });
  markHoneypot(form);
  if (state.chimera === 'done') {
    run.done(doneText());
    form.querySelectorAll('.part').forEach((el) => el.classList.add('is-built'));
  }

  nameEl.addEventListener('focusout', () => { if (nameEl.isConnected) sayName(); });
  form.querySelector('.field[data-field="vuln"]').addEventListener('focusin', reachVuln);
  form.addEventListener('input', onInput);
  form.querySelector('.parts-all').addEventListener('click', checkAll);
  form.querySelector('.chimera-parts').addEventListener('click', onPartClick);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    submit();
  });
  return run;
}

function onInput({ target }) {
  const { field } = target.closest('.field').dataset;
  setHint(getView(), field, '');
  if (field === 'parts') togglePart(target.value, target.checked);
  else state.build[field] = field === 'port' ? Number(target.value) : target.value;
  if (field === 'mask') checkMask();
}

// Ханипот уже сработал: приманка в списке уязвимостей помечена и недоступна
function markHoneypot(form) {
  if (!state.honeypot) return;
  const select = form.querySelector('#chimera-vuln');
  const option = [...select.options].find((item) => isHoneypot(item.value));
  if (!option) return;
  option.disabled = true;
  option.textContent = `${option.value}  ${TEXT.target.vuln.burnedMark}`;
  if (isHoneypot(state.build.vuln)) {
    state.build.vuln = '';
    select.value = '';
  }
}

// Впервые дошла до поля «Уязвимость для входа» — Сэнди сама кивает на вайфай (приманку). Реплика — в story.js
function reachVuln() {
  if (vulnSeen || state.chimera !== 'ready' || state.honeypot) return;
  vulnSeen = true;
  emit('builder:chimera:vuln');
}

// На одно и то же название второй раз не отзывается
function sayName() {
  const name = cleanName();
  if (!name || name === named || state.chimera !== 'ready') return;
  named = name;
  emit('builder:chimera:name', { name });
}

function checkMask() {
  if (!isInstalled(state.build.mask)) emit('builder:chimera:mask:miss');
}

// ---------- Функции ----------

const partEl = (id) => getView()?.mainEl.querySelector(`.part[data-part="${id}"]`);

function setPart(id, on) {
  const others = (state.build.parts ?? []).filter((item) => item !== id);
  state.build.parts = on ? [...others, id] : others;
}

// Функции ещё неактивны: галочка не ставится, Сэнди зовёт на «Полный фарш»
function onPartClick(event) {
  if (!event.target.closest('.part.is-off')) return;
  event.preventDefault();
  if (cascading) return;
  emit('builder:chimera:parts:locked');
  const mint = (alpha) => `rgb(124 224 195 / ${alpha})`;
  const lit = { backgroundColor: mint(0.3), borderColor: mint(1), boxShadow: `0 0 14px ${mint(0.45)}` };
  const idle = { backgroundColor: mint(0), borderColor: mint(0.4), boxShadow: `0 0 0 ${mint(0)}` };
  animate(event.currentTarget.querySelector('.parts-all'), [idle, lit, idle, lit, idle], { duration: T.allFlash });
}

function togglePart(id, on) {
  setPart(id, on);
  if (!on) after(T.restoreDelay, () => restorePart(id));
}

// Сэнди ставит галочку обратно. Раздел за это время могли закрыть — тогда без анимации
function restorePart(id) {
  if (hasPart(id) || state.chimera !== 'ready') return;
  setPart(id, true);
  emit('builder:chimera:uncheck');
  const el = partEl(id);
  if (!el) return;

  el.querySelector('input').checked = true;
  setHint(getView(), 'parts', '');
  play('dot');
  const mint = (alpha) => `rgb(124 224 195 / ${alpha})`;
  animate(el, [
    { backgroundColor: mint(0.34), transform: 'none' },
    { backgroundColor: mint(0.3), transform: 'translateX(7px)', offset: 0.15 },
    { backgroundColor: mint(0.26), transform: 'translateX(-5px)', offset: 0.32 },
    { backgroundColor: mint(0.2), transform: 'none', offset: 0.5 },
    { backgroundColor: mint(0), transform: 'none' },
  ], { duration: T.restore, easing: 'ease-out' });
  animate(el.querySelector('.part-box'), [
    { transform: 'scale(2.1) rotate(-18deg)' },
    { transform: 'scale(.85)', offset: 0.45 },
    { transform: 'none' },
  ], { duration: T.restore * 0.7, easing: 'ease-out' });
}

// «Полный фарш»: функции включаются каскадом. В состоянии они сразу все: закроют раздел посреди — не потеряются
async function checkAll() {
  const missing = CHIMERA_PARTS.filter(({ id }) => !hasPart(id));
  if (!missing.length) return;
  state.build.parts = CHIMERA_PARTS.map(({ id }) => id);
  setHint(getView(), 'parts', '');
  cascading = true;
  for (const { id } of missing) {
    const el = partEl(id);
    if (!el || state.chimera !== 'ready') break;
    switchOn(el);
    await wait(T.allStagger);
  }
  cascading = false;
}

function switchOn(el) {
  const input = el.querySelector('input');
  el.classList.remove('is-off');
  input.removeAttribute('aria-disabled');
  input.checked = true;
  play('key');
  const options = { duration: T.allPop, easing: 'ease-out' };
  animate(el, { backgroundColor: ['rgb(124 224 195 / .28)', 'rgb(124 224 195 / 0)'] }, options);
  animate(el.querySelector('.part-box'), { transform: ['scale(.3)', 'scale(1.35)', 'none'] }, options);
}

// ---------- Проверка ----------

function getTargetHints() {
  return Object.fromEntries(TARGET_FIELDS.map(({ id }) => {
    const value = state.build[id];
    const { empty = TEXT.targetEmpty, wrong = TEXT.targetWrong, burned } = TEXT.target[id];
    if (id === 'vuln' && state.honeypot && isHoneypot(value)) return [id, burned]; // спаленную не взять
    return [id, hint(isEmpty(value), isRight(id, value), empty, wrong)];
  }));
}

function getHints() {
  const { build } = state;
  return {
    name: cleanName() ? '' : TEXT.nameEmpty,
    ...getTargetHints(),
    parts: CHIMERA_PARTS.every(({ id }) => hasPart(id)) ? '' : TEXT.partsWrong,
    mask: hint(!build.mask, isInstalled(build.mask), TEXT.maskEmpty, TEXT.maskWrong),
  };
}

function submit() {
  if (isBusy() || state.chimera !== 'ready') return;
  if (!checkHints(getView(), getHints())) {
    // Сначала про цель: две реплики сразу перебили бы друг друга
    const wrong = Object.values(getTargetHints()).some(Boolean);
    if (wrong) emit(`builder:chimera:wrong:${isFloating('node:station') ? 'pinned' : 'loose'}`);
    else if (state.build.mask) checkMask();
    return;
  }
  // Имя, маскировка и уязвимость нужны дальше по сюжету (уязвимость — не ханипот ли), поэтому переживают
  // перезагрузку. Сборку запустит следующий шаг сценария
  saveState({ chimera: { name: cleanName(), mask: state.build.mask, vuln: state.build.vuln } });
  emit('builder:chimera:hit');
}

// ---------- Сборка ----------

export function playChimera() {
  return scene(getView(), TEXT.sending, async (run) => {
    const texts = { ...state.build, name: cleanName() };
    const fillLines = (lines) => lines.map((line) => fillText(line, texts));
    // Доли полосы: модули, маскировка, упаковка
    const partsMs = T.part * CHIMERA_PARTS.length;
    const total = partsMs + T.mask + T.pack;
    const ends = [0, partsMs / total, (partsMs + T.mask) / total, 1];
    showField(getView(), 'parts');

    // Модули по одному, лог справа
    run.start(0, partsMs, [ends[0], ends[1]]);
    for (const { id, log } of CHIMERA_PARTS) {
      const el = partEl(id);
      el.style.setProperty('--part-ms', `${T.part}ms`);
      el.classList.add('is-building');
      run.log(log);
      await wait(T.part);
      el.classList.replace('is-building', 'is-built');
      play('key');
    }
    run.pass(0);
    await run.stage(1, fillLines(CHIMERA_MASK_LOG), T.mask, [ends[1], ends[2]]);
    run.pass(1);
    await run.stage(2, fillLines(CHIMERA_PACK_LOG), T.pack, [ends[2], ends[3]]);

    state.chimera = 'done';
    play('confirm');
    await decryptText(run.done(doneText()), doneText(), T.doneDecrypt);
    await wait(T.doneHold);
  }).then(() => emit('builder:chimera:done'));
}
