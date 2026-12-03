// Брутфорс (раздел конструктора, глава 2). Всё бутафория: никакого подбора нет — мелькают заготовленные строки,
// счётчики считаются от времени анимации, и любой прогон кончается ничем.
// Прогоны запускает сам раздел, сколько угодно раз; сценарий слушает только итог — builder:brute:exhausted.

import { BRUTE_TIMING as T } from '../builder-config.js';
import { emit } from '../bus.js';
import {
  animate, finished, loop, wait,
} from '../clock.js';
import {
  BRUTE_CHARSET, BRUTE_DICTS, BRUTE_LOG, BRUTE_ROCKYOU_WORDS, BRUTE_SESNEI_WORDS, BRUTE_TARGETS, BRUTE_THREADS, getDict,
} from '../data/builder.js';
import { shake } from '../effects.js';
import { compute, endCompute } from '../sandy.js';
import { createSmear } from '../smear.js';
import { play } from '../sound.js';
import { builderTexts } from '../story.js';
import { fillText } from '../text.js';
import {
  checkHints, getView, hint, isBusy, scene, setHint, state,
} from './builder-core.js';
import { createRun } from './run.js';

const TEXT = builderTexts.brute;
const LOCKED_SMEAR = 7; // имя зашифрованной папки — смаз, как на столе
const ORDER = BRUTE_DICTS.map(({ id }) => id); // в этом порядке Сэнди советует следующий словарь

const form = () => state.bruteForm;
const threads = () => form().threads ?? BRUTE_THREADS.value;
const rate = () => T.rate * threads();
const isTried = (id) => state.bruteTried.includes(id);

let stopNow = null; // «Стоп» во время полного перебора

export function resetBrute() {
  stopNow = null;
}

// ---------- Форма ----------

export function renderBrute(mainEl) {
  const target = ({ id }) => `
    <label class="port brute-choice">
      <input type="radio" name="brute-target" value="${id}" ${form().target === id ? 'checked' : ''}>
      <span class="port-number brute-target-name"></span>
    </label>`;
  const dict = ({
    id, title, count, note,
  }) => `
    <label class="port brute-choice brute-dict ${isTried(id) ? 'is-empty' : ''}" data-dict="${id}">
      <input type="radio" name="brute-dict" value="${id}" ${form().dict === id ? 'checked' : ''}>
      <span class="brute-dict-head"><span class="port-number">${title}</span><span class="brute-empty">${TEXT.empty}</span></span>
      <span class="brute-count-note">${count}</span>
      <span class="brute-note">${note}</span>
    </label>`;

  mainEl.innerHTML = `
    <form class="build brute" novalidate autocomplete="off">
      <fieldset>
        <p class="chimera-sub">${TEXT.subtitle}</p>
        <div class="field" data-field="target">
          <span class="field-label" id="brute-target-label">${TEXT.target}</span>
          <div class="ports brute-targets" role="radiogroup" aria-labelledby="brute-target-label">
            ${BRUTE_TARGETS.map(target).join('')}
          </div>
          <p class="field-error" aria-live="polite"></p>
        </div>
        <div class="field brute-dicts" data-field="dict">
          <span class="field-label" id="brute-dict-label">${TEXT.dict}</span>
          <div class="ports" role="radiogroup" aria-labelledby="brute-dict-label">
            ${BRUTE_DICTS.map(dict).join('')}
          </div>
          <p class="field-error" aria-live="polite"></p>
        </div>
        <div class="field brute-threads" data-field="threads">
          <label class="field-label" for="brute-threads">${TEXT.threads} <output class="brute-count">${threads()}</output></label>
          <input id="brute-threads" type="range" min="${BRUTE_THREADS.min}" max="${BRUTE_THREADS.max}"
            step="${BRUTE_THREADS.step}" value="${threads()}">
          <p class="field-error" aria-live="polite"></p>
        </div>
        <div class="brute-actions">
          <button class="btn" type="submit">${TEXT.send}</button>
        </div>
      </fieldset>
      <div class="brute-side">
        <div class="brute-live">
          <p class="brute-word">${TEXT.wordIdle}</p>
          <dl class="brute-stats">
            <dt>${TEXT.rate}</dt><dd data-stat="rate"></dd>
            <dt>${TEXT.checked}</dt><dd data-stat="checked"></dd>
            <dt>${TEXT.left}</dt><dd data-stat="left"></dd>
          </dl>
          <button class="btn brute-stop" type="button" hidden>${TEXT.stop}</button>
        </div>
      </div>
    </form>`;

  // Имя папки — смаз, а не текст
  mainEl.querySelectorAll('.brute-target-name').forEach((el, i) => {
    el.append(createSmear(LOCKED_SMEAR), ` ${fillText(TEXT.targetOn, BRUTE_TARGETS[i])}`);
  });

  const run = createRun(TEXT);
  const formEl = mainEl.querySelector('form');
  formEl.querySelector('.brute-side').append(run.el);

  formEl.addEventListener('input', onInput);
  formEl.addEventListener('submit', (event) => {
    event.preventDefault();
    submit();
  });
  formEl.querySelector('.brute-stop').addEventListener('click', () => stopNow?.());
  setStats({ checked: 0, left: null });
  return run;
}

function onInput({ target }) {
  const { field } = target.closest('.field').dataset;
  setHint(getView(), field, '');
  if (field !== 'threads') {
    form()[field] = target.value;
    return;
  }
  const value = Number(target.value);
  const was = threads();
  form().threads = value;
  getView().mainEl.querySelector('.brute-count').textContent = value;
  setStats({ checked: 0, left: null });
  if (value >= T.maxNote && was < T.maxNote) emit('builder:brute:threads:max');
}

function submit() {
  if (state.brute === 'locked' || isBusy()) return;
  const ok = checkHints(getView(), {
    target: hint(!form().target, true, TEXT.targetEmpty, ''),
    dict: hint(!form().dict, true, TEXT.dictEmpty, ''),
  });
  if (!ok) return;
  form().threads = threads();
  playRun(form().dict);
}

// ---------- Числа ----------

const format = (value) => Math.round(value).toLocaleString('ru-RU');

function plural(n, [one, few, many]) {
  const tens = n % 100;
  const ones = n % 10;
  if (tens >= 11 && tens <= 14) return many;
  if (ones === 1) return one;
  return ones >= 2 && ones <= 4 ? few : many;
}

const DAY = 86_400;
const MONTH = 30.44 * DAY;

// Сколько осталось, по-человечески: «~12 с», «~3 года 4 месяца», «~212 лет»
function formatLeft(seconds) {
  if (seconds < 1) return TEXT.lessSecond;
  if (seconds < 60) return `~${Math.round(seconds)} с`;
  if (seconds < 3600) return `~${Math.floor(seconds / 60)} мин ${Math.round(seconds % 60)} с`;
  if (seconds < DAY) return `~${Math.floor(seconds / 3600)} ч ${Math.round((seconds % 3600) / 60)} мин`;
  if (seconds < MONTH) {
    const days = Math.round(seconds / DAY);
    return `~${days} ${plural(days, ['день', 'дня', 'дней'])}`;
  }
  const months = Math.round(seconds / MONTH);
  const years = Math.floor(months / 12);
  const rest = months % 12;
  const yearsText = `${years} ${plural(years, ['год', 'года', 'лет'])}`;
  const monthsText = `${rest} ${plural(rest, ['месяц', 'месяца', 'месяцев'])}`;
  if (!years) return `~${monthsText}`;
  return years >= 10 || !rest ? `~${yearsText}` : `~${yearsText} ${monthsText}`;
}

function setStats({ checked, left }) {
  const view = getView();
  const cell = (name) => view?.mainEl.querySelector(`[data-stat="${name}"]`);
  if (!cell('rate')) return;
  cell('rate').textContent = format(rate());
  cell('checked').textContent = format(checked);
  cell('left').textContent = left === null ? '—' : formatLeft(left);
}

// Длительность прогона: линейно от 1 потока до 64
function runMs(dict) {
  const [slow, fast] = T.run[dict];
  const share = (threads() - BRUTE_THREADS.min) / (BRUTE_THREADS.max - BRUTE_THREADS.min);
  return slow + (fast - slow) * share;
}

// Полный перебор: оценка на 64 потоках, на меньших — во столько же раз дольше
const allSeconds = () => T.allMonths * MONTH * (BRUTE_THREADS.max / threads());

// ---------- Что мелькает ----------

const randomOf = (list) => list[Math.floor(Math.random() * list.length)];

function fakeWord(dict) {
  if (dict === 'rockyou') return randomOf(BRUTE_ROCKYOU_WORDS);
  if (dict === 'sesnei') return randomOf(BRUTE_SESNEI_WORDS);
  const length = 1 + Math.floor(Math.random() * 10);
  return Array.from({ length }, () => randomOf(BRUTE_CHARSET)).join('');
}

// Каждый кадр: «пароль», счётчики, строки лога. Кончается через ms или когда stop() → true.
// total — размер словаря (к концу он «проверен» целиком); null — полный перебор
function churn(run, dict, { ms, total, stop }) {
  const word = getView().mainEl.querySelector('.brute-word');
  let start = null;
  let lastWord = -Infinity;
  let lastLog = -Infinity;
  return new Promise((resolve) => {
    loop((time) => {
      start ??= time;
      const elapsed = Math.min(time - start, ms);
      if (time - lastWord >= T.flicker) {
        lastWord = time;
        word.textContent = fakeWord(dict);
        const checked = total === null ? (rate() * elapsed) / 1000 : total * (elapsed / ms);
        const left = total === null ? allSeconds() - elapsed / 1000 : (total - checked) / rate();
        setStats({ checked, left });
      }
      if (time - lastLog >= T.logEvery) {
        lastLog = time;
        run.log(dict === 'all' ? fakeWord(dict) : fillText(TEXT.miss, { word: fakeWord(dict) }));
      }
      if (elapsed >= ms || stop?.() || !word.isConnected) {
        resolve();
        return false;
      }
      return true;
    });
  });
}

// ---------- Прогон ----------

// Во время полного перебора видна кнопка «Стоп»
function showStop(shown) {
  const stop = getView()?.mainEl.querySelector('.brute-stop');
  if (!stop) return;
  stop.hidden = !shown;
  stop.disabled = false;
}

function playRun(dict) {
  const info = getDict(dict);
  const texts = {
    dict: info.title, count: info.count, threads: threads(), rate: format(rate()),
  };
  emit(`builder:brute:start:${dict}`);
  return scene(getView(), TEXT.sending, async (run) => {
    if (dict === 'all') await runAll(run, texts);
    else await runDict(run, dict, texts);
    markTried(dict);
  }).then(() => react(dict));
}

// rockyou и словарь сеснея: загрузка → перебор → проверка → «Пароль не найден»
async function runDict(run, dict, texts) {
  const total = runMs(dict);
  const crack = total - T.load - T.check;
  const at = (ms) => ms / total;
  compute(total + T.failGlitch, { glitch: true });

  await run.stage(0, BRUTE_LOG.start.map((line) => fillText(line, texts)), T.load, [0, at(T.load)]);
  run.pass(0);
  run.start(1, crack, [at(T.load), at(T.load + crack)]);
  await churn(run, dict, { ms: crack, total: getDict(dict).size });
  run.pass(1);
  getView().mainEl.querySelector('.brute-word').textContent = TEXT.wordCheck;
  await run.stage(2, BRUTE_LOG.end, T.check, [at(T.load + crack), 1]);

  getView().mainEl.querySelector('.brute-word').textContent = TEXT.wordFail;
  play('error');
  shake(run.el, 6, 380);
  await run.fail(2, TEXT.fail, T.failGlitch);
  endCompute();
  await wait(T.failHold);
}

// Полный перебор: оценка в годах, через ~4 с Сэнди жмёт «Стоп» (или игрок — раньше)
async function runAll(run, texts) {
  compute(T.allStop, { glitch: true });
  for (const line of BRUTE_LOG.allStart) run.log(fillText(line, texts));
  run.pass(0);
  run.start(1, T.allStop, [0, 0.004]); // полоса почти не двигается — в этом и шутка
  showStop(true);

  let byHand = false;
  stopNow = () => { byHand = true; };
  await churn(run, 'all', { ms: T.allStop, total: null, stop: () => byHand });
  stopNow = null;
  if (!byHand) await pressStop(); // время вышло — «Стоп» жмёт Сэнди
  showStop(false);

  play('error');
  for (const line of BRUTE_LOG.allStop) run.log(line);
  getView().mainEl.querySelector('.brute-word').textContent = TEXT.wordStop;
  endCompute();
  emit('builder:brute:stop');
  await run.fail(1, TEXT.stopped, T.failGlitch / 2);
  await wait(T.nextDelay);
}

// Кнопка «Стоп» нажимается сама
async function pressStop() {
  const stop = getView()?.mainEl.querySelector('.brute-stop');
  if (!stop) return;
  stop.disabled = true;
  play('key', { duck: true });
  const mint = (alpha) => `rgb(124 224 195 / ${alpha})`;
  await finished(animate(stop, [
    { transform: 'none', borderColor: mint(0.3), backgroundColor: mint(0) },
    { transform: 'scale(.9)', borderColor: mint(1), backgroundColor: mint(0.22), offset: 0.35 },
    { transform: 'none', borderColor: mint(0.3), backgroundColor: mint(0) },
  ], { duration: T.stopPress, easing: 'ease-out' }));
}

function markTried(dict) {
  if (!isTried(dict)) state.bruteTried = [...state.bruteTried, dict];
  getView()?.mainEl.querySelector(`.brute-dict[data-dict="${dict}"]`)?.classList.add('is-empty');
}

// ---------- Что скажет Сэнди ----------

// Совет после провала: сперва — потоки (один раз), потом — следующий словарь; всё испробовано — сканировать
function react(failed) {
  emit(`builder:brute:fail:${failed}`);
  const untried = ORDER.filter((id) => !isTried(id));
  if (!untried.length) {
    if (state.brute === 'done') {
      emit('builder:brute:again');
      return;
    }
    state.brute = 'done';
    emit('builder:brute:exhausted');
    return;
  }
  if (failed !== 'all' && threads() < BRUTE_THREADS.max && !state.bruteHint) {
    state.bruteHint = true;
    emit('builder:brute:threads');
    return;
  }
  const [next] = untried;
  emit(`builder:brute:next:${failed}-${next}`, { failed: getDict(failed).title, next: getDict(next).title });
}
