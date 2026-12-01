// Химера: форма «собери своё» и анимация сборки. Всё бутафория.

import { CHIMERA_TIMING as T } from '../builder-config.js';
import { emit } from '../bus.js';
import { after, animate, wait } from '../clock.js';
import {
  CHIMERA_MASK_LOG, CHIMERA_PACK_LOG, CHIMERA_PARTS, isInstalled, MASKS, TARGET,
} from '../data/builder.js';
import { decryptText } from '../effects.js';
import { play } from '../sound.js';
import { saveState } from '../store.js';
import { builderTexts } from '../story.js';
import { fillText } from '../text.js';
import {
  checkHints, getView, hint, ipField, isBusy, osField, portField, scene, setHint, showField, state,
  targetHints,
} from './builder-core.js';
import { createRun } from './run.js';

const TEXT = builderTexts.chimera;
const NAME_MAX = 24;

let named = ''; // на какое название Сэнди уже отозвалась

export function resetChimera() {
  named = '';
}

const cleanName = () => (state.build.name ?? '').trim();
const hasPart = (id) => (state.build.parts ?? []).includes(id);
const doneText = () => fillText(TEXT.done, { name: cleanName() });

// ---------- Форма ----------

export function renderChimera(mainEl) {
  const { build } = state;
  const part = ({ id, title }) => `
    <label class="part" data-part="${id}">
      <input type="checkbox" value="${id}" ${hasPart(id) ? 'checked' : ''}>
      <span class="part-box" aria-hidden="true"><svg viewBox="0 0 12 12"><path d="M2.5 6.5 5 9l4.5-6"/></svg></span>
      <span>${title}</span>
    </label>`;
  const mask = (game) => `
    <label class="port">
      <input type="radio" name="chimera-mask" value="${game}" ${game === build.mask ? 'checked' : ''}>
      <span class="port-number">${game}</span>
    </label>`;

  mainEl.innerHTML = `
    <form class="build chimera" novalidate autocomplete="off">
      <fieldset>
        <p class="chimera-sub">${TEXT.subtitle}</p>
        <div class="chimera-target">
          <div class="field" data-field="name">
            <label class="field-label" for="chimera-name">${TEXT.name}</label>
            <input class="input" id="chimera-name" type="text" maxlength="${NAME_MAX}" spellcheck="false"
              autocomplete="off">
            <p class="field-error" aria-live="polite"></p>
          </div>
          ${osField('chimera', build.os)}
          ${ipField('chimera')}
          ${portField('chimera', TEXT.port, build.port)}
        </div>
        <div class="field chimera-parts" data-field="parts" role="group" aria-labelledby="chimera-parts-label">
          <div class="parts-head">
            <span class="field-label" id="chimera-parts-label">${TEXT.parts}</span>
            <button class="parts-all" type="button">${TEXT.partsAll}</button>
          </div>
          ${CHIMERA_PARTS.map(part).join('')}
          <p class="field-error" aria-live="polite"></p>
        </div>
        <div class="field chimera-mask" data-field="mask">
          <span class="field-label" id="chimera-mask-label">${TEXT.mask}</span>
          <div class="ports" role="radiogroup" aria-labelledby="chimera-mask-label">${MASKS.map(mask).join('')}</div>
          <p class="field-note">${TEXT.maskNote}</p>
          <p class="field-error" aria-live="polite"></p>
        </div>
      </fieldset>
      <div class="chimera-side">
        <button class="btn" type="submit">${TEXT.send}</button>
      </div>
    </form>`;

  const run = createRun(TEXT);
  const form = mainEl.querySelector('form');
  const nameEl = mainEl.querySelector('#chimera-name');
  form.querySelector('.chimera-side').prepend(run.el);
  nameEl.value = build.name ?? '';
  mainEl.querySelector('#chimera-ip').value = build.ip ?? '';
  if (state.chimera === 'done') {
    run.done(doneText());
    form.querySelectorAll('.part').forEach((el) => el.classList.add('is-built'));
  }

  nameEl.addEventListener('focusout', () => { if (nameEl.isConnected) sayName(); });
  form.addEventListener('input', onInput);
  form.querySelector('.parts-all').addEventListener('click', checkAll);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    submit();
  });
  return run;
}

function onInput({ target }) {
  const { field } = target.closest('.field').dataset;
  setHint(field, '');
  if (field === 'parts') togglePart(target.value, target.checked);
  else state.build[field] = field === 'port' ? Number(target.value) : target.value;
  if (field === 'mask') checkMask();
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
  setHint('parts', '');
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

// «Полный фарш»: галочки встают волной
function checkAll() {
  const missing = CHIMERA_PARTS.filter(({ id }) => !hasPart(id));
  state.build.parts = CHIMERA_PARTS.map(({ id }) => id);
  setHint('parts', '');
  missing.forEach(({ id }, i) => {
    const el = partEl(id);
    el.querySelector('input').checked = true;
    animate(el.querySelector('.part-box'), { transform: ['scale(.4)', 'scale(1.25)', 'none'] }, {
      duration: T.allPop, delay: i * T.allStagger, fill: 'backwards', easing: 'ease-out',
    });
  });
  if (missing.length) play('key');
}

// ---------- Проверка ----------

function getHints() {
  const { build } = state;
  return {
    name: cleanName() ? '' : TEXT.nameEmpty,
    ...targetHints(build),
    port: hint(!build.port, build.port === TARGET.port, TEXT.portEmpty, TEXT.portWrong),
    parts: CHIMERA_PARTS.every(({ id }) => hasPart(id)) ? '' : TEXT.partsWrong,
    mask: hint(!build.mask, isInstalled(build.mask), TEXT.maskEmpty, TEXT.maskWrong),
  };
}

function submit() {
  if (isBusy() || state.chimera !== 'ready') return;
  if (!checkHints(getHints())) {
    if (state.build.mask) checkMask();
    return;
  }
  // Имя и маскировка нужны дальше по сюжету, поэтому переживают перезагрузку.
  // Сборку запустит следующий шаг сценария
  saveState({ chimera: { name: cleanName(), mask: state.build.mask } });
  emit('builder:chimera:hit');
}

// ---------- Сборка ----------

export function playChimera() {
  return scene(TEXT.sending, async (run) => {
    const texts = { ...state.build, name: cleanName() };
    const fillLines = (lines) => lines.map((line) => fillText(line, texts));
    // Доли полосы: модули, маскировка, упаковка
    const partsMs = T.part * CHIMERA_PARTS.length;
    const total = partsMs + T.mask + T.pack;
    const ends = [0, partsMs / total, (partsMs + T.mask) / total, 1];
    showField('parts');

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
