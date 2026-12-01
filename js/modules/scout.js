// Разведчик: форма, подбор порта, отправка.

import { SCOUT_TIMING as T } from '../builder-config.js';
import { emit } from '../bus.js';
import { wait } from '../clock.js';
import { SCOUT_LOG, SCOUT_MISS_LOG, TARGET } from '../data/builder.js';
import { decryptText, shake } from '../effects.js';
import { play } from '../sound.js';
import { builderTexts } from '../story.js';
import { fillText } from '../text.js';
import {
  checkHints, getView, hint, ipField, isBusy, osField, portField, scene, setHint, state, targetHints,
} from './builder-core.js';
import { createRun } from './run.js';

const TEXT = builderTexts.scout;

// ---------- Форма ----------

export function renderScout(mainEl) {
  const { fields, tried } = state;
  mainEl.innerHTML = `
    <form class="build scout" novalidate autocomplete="off">
      <fieldset>
        ${osField('scout', fields.os)}
        ${ipField('scout')}
        ${portField('scout', TEXT.port, fields.port, tried)}
        <button class="btn" type="submit">${TEXT.send}</button>
      </fieldset>
    </form>`;
  const run = createRun(TEXT);
  mainEl.append(run.el);
  if (state.scout === 'done') run.done(TEXT.done);

  mainEl.querySelector('#scout-ip').value = fields.ip ?? '';
  const form = mainEl.querySelector('form');
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    submit();
  });
  form.addEventListener('input', (event) => {
    const { field } = event.target.closest('.field').dataset;
    state.fields[field] = field === 'port' ? Number(event.target.value) : event.target.value;
    setHint(field, '');
  });
  return run;
}

// Порт так не проверяем, он — загадка
function getHints() {
  const { port } = state.fields;
  return {
    ...targetHints(state.fields),
    port: hint(!port, !state.tried.includes(port), TEXT.portEmpty, TEXT.portTried),
  };
}

function submit() {
  if (isBusy() || state.scout !== 'ready' || !checkHints(getHints())) return;
  // Верно: отправку запустит следующий шаг сценария
  if (state.fields.port === TARGET.port) emit('builder:scout:hit');
  else playMiss(state.fields.port);
}

// ---------- Отправка ----------

const fillLines = (lines) => lines.map((line) => fillText(line, state.fields));

function playMiss(port) {
  return scene(TEXT.sending, async (run) => {
    const third = 1 / 3;
    await run.stage(0, fillLines(SCOUT_LOG[0]), T.missStage, [0, third]);
    run.pass(0);
    await run.stage(1, fillLines(SCOUT_MISS_LOG), T.missInject, [third, third * 1.5]);

    play('error');
    shake(run.el, 6, 380);
    state.tried.push(port);
    markTried(port);
    emit(`builder:scout:miss:${state.tried.length}`);
    await run.fail(1, TEXT.miss, T.missGlitch);
    await wait(T.missHold);
  });
}

// Введённое остаётся, меняется только пометка порта
function markTried(port) {
  const input = getView().mainEl.querySelector(`.port input[value="${port}"]`);
  input.disabled = true;
  input.closest('.port').classList.add('is-tried');
}

export function playScout() {
  return scene(TEXT.sending, async (run) => {
    for (const [i, lines] of SCOUT_LOG.entries()) {
      await run.stage(i, fillLines(lines), T.stages[i], run.range(i));
      run.pass(i);
      if (i === 1) emit(`builder:scout:inside:${state.tried.length ? 'later' : 'first'}`);
    }
    state.scout = 'done';
    play('confirm');
    await decryptText(run.done(TEXT.done), TEXT.done, T.doneDecrypt);
    await wait(T.doneHold);
  }).then(() => emit('builder:scout:done'));
}
