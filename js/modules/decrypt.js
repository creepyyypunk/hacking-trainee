// Раздел «Дешифратор» — общий на всю игру. Всё бутафория: «анализ» — анимация заготовленных строк.
// Файлы, которые можно расшифровывать, — DECRYPT_FILES в data/files.js; подписи — decryptTexts в story.js.
// Файл попадает сюда кнопкой «Отправить в дешифратор», перетаскиванием из проводника стола
// (на вкладку или в зону загрузки) или через «выбери».
// Анализ запускает сценарий: клик — событие decrypt:analyze, сцена — decrypt:play:analyze.
// Глава 3: кэш Телеграма после анализа восстанавливается (decrypt:restore → сцена decrypt:play:restore),
// key.enc из переписки виден сразу. «Расшифровать» — событие decrypt:decode:key; первый раз сценарий запускает сцену
// decrypt:play:decode (полоса, лог, Сэнди вычисляет). Её прерывает первое сообщение девочки (глава 3, часть 2):
// сценарий ставит decode: 'cut' — полоса замирает, «процесс прерван». Кнопка снова жмётся, ответ — за сценарием.
// Глава 3, часть 4: после гераньки «Расшифровать» запускает сцену decrypt:play:layers (короткий анализ слоёв,
// decode: 'scan'), потом на месте вывода key.enc открывается мини-игра (decode: 'game', modules/keygame.js);
// собрали все слои — decode: 'solved', ключ на экране. «Применить к папке» вписывает его в поле ключа header.dump.
// Глава 4: FINAL_KEY в поле header.dump и «Расшифровать» — «ключ принят» (accepted), событие decrypt:key:final;
// папку на столе открывает сценарий (state.remote.vault). key в setup — что вписано в поле ключа header.dump.

import { emit, on } from '../bus.js';
import { animate, wait } from '../clock.js';
import { DECRYPT_FILES } from '../data/files.js';
import { FAKE_KEYS } from '../data/notes.js';
import { FINAL_KEY } from '../data/secrets.js';
import { freezeTabs, openTab, registerTab } from '../desktop.js';
import { decryptText, shake } from '../effects.js';
import { GIRLS_TIMING, DECRYPT_TIMING as T } from '../remote-config.js';
import { compute } from '../sandy.js';
import { play } from '../sound.js';
import { saveState } from '../store.js';
import { decryptTexts as TEXT } from '../story.js';
import * as keygame from './keygame.js';
import { state as remote } from './remote/core.js';

const defaults = () => ({
  files: [],      // загруженные файлы (ключи DECRYPT_FILES)
  selected: null, // выбранный в списке
  analyzed: [],   // уже проанализированные: результат и поле ключа видны сразу
  running: false, // идёт анализ
  restoring: false, // идёт восстановление (кэш Телеграма)
  restored: [],     // уже восстановленные
  // Расшифровка ключа: off | running (идёт) | cut (прервана — глава 3, часть 2) |
  // scan (анализ слоёв) | game (мини-игра) | solved (ключ получен — глава 3, часть 4)
  decode: 'off',
  accepted: false, // глава 4: ключ от папки принят (поле ключа header.dump гаснет)
});
const GAME = ['game', 'solved']; // вместо вывода key.enc — мини-игра или её итог

// Расшифровка ключа: строки лога и полоса. Прервана из setup (прыжок) — замерла там, где её застало бы
// первое сообщение девочки
const DECODE_LOG = DECRYPT_FILES.key.decode.log;
const CUT_LINES = Math.round(GIRLS_TIMING.firstGirl / T.decodeLine);
const state = defaults();

// Откуда файл берётся в игре: пока условия нет, в «выбери» его не видно
const AVAILABLE = {
  header: () => remote.scan === 'done',
  cache: () => remote.tg === 'in',              // вошли в секретный аккаунт — кэш его переписок
  key: () => remote.history === 'restored',     // ключ лежит в восстановленной переписке
};

// Файл уже можно достать со станции (проводник показывает плашку и даёт перетащить)
export const canSend = (id) => Boolean(AVAILABLE[id]?.());

let view = null;   // открытое окно: { root, render }
let keyValue = ''; // введённый ключ живёт до перезагрузки (и пока окно закрыто)
let keyHint = '';
let decodeLines = 0;  // сколько строк расшифровки ключа уже прошло
let decodeFill = 0;   // где полоса расшифровки (0..1)
let decodeAnim = null; // её анимация до следующей строки
let layerLines = 0;   // сколько строк анализа слоёв уже прошло (глава 3, часть 4)
let layerResult = false; // …и показан ли итог «требуется ручной обход»
let keyOk = false;    // в поле ключа — настоящий ключ

export function initDecrypt() {
  registerTab('decrypt', mountDecrypt);
  on('decrypt:play:analyze', playAnalyze);
  on('decrypt:play:restore', playRestore);
  on('decrypt:play:decode', playDecode);
  on('decrypt:play:layers', playLayers);
  on('keygame:solved', () => {
    state.decode = 'solved';
    view?.render();
  });
}

// ---------- Состояние ----------

const DECODES = {
  running: ' · расшифровка', cut: ' · расшифровка прервана', scan: ' · анализ слоёв', solved: ' · ключ получен',
};
export const getStatus = () => {
  const mark = (id) => (state.restored.includes(id) ? ' ✓✓' : state.analyzed.includes(id) ? ' ✓' : '');
  const files = state.files.map((id) => `${id}${mark(id)}`).join(', ') || '—';
  const decode = state.decode === 'game' ? ` · обход: ${keygame.getStatus()}` : DECODES[state.decode] ?? '';
  const accepted = state.accepted ? ' · ключ принят' : '';
  return `${files}${state.running ? ' · анализ' : ''}${state.restoring ? ' · восстановление' : ''}${decode}${accepted}`;
};

export const hasFile = (id) => state.files.includes(id);

// Окно закрывает desktop.reset
export function reset() {
  Object.assign(state, defaults());
  keyValue = '';
  keyHint = '';
  decodeLines = 0;
  decodeFill = 0;
  decodeAnim = null;
  layerLines = 0;
  layerResult = false;
  keyOk = false;
}

// decrypt — правка состояния: чего в ней нет, остаётся как было. key — что вписано в поле ключа header.dump
export function applyState({ decrypt: { key, ...decrypt } }) {
  const keyChanged = key !== undefined && key !== keyValue;
  if (keyChanged) {
    keyValue = key ?? '';
    keyHint = '';
    keyOk = false;
  }
  if (!Object.keys(decrypt).length) {
    if (keyChanged) view?.render();
    return;
  }
  const before = JSON.stringify(state);
  const decodeWas = state.decode;
  Object.assign(state, structuredClone(decrypt));
  if (decodeWas === 'running' && state.decode === 'cut') {
    cutDecode();
    return;
  }
  // Из setup (прыжок), а сцены не было: полоса там, где её застало бы первое сообщение девочки
  if (state.decode !== 'off' && state.decode !== decodeWas && !decodeLines) {
    decodeLines = CUT_LINES;
    decodeFill = CUT_LINES / DECODE_LOG.length;
  }
  if (keyChanged || JSON.stringify(state) !== before) view?.render();
}

// Файл со стола — сюда: окно открывается, файл выбран
export function sendToDecrypt(id) {
  if (!DECRYPT_FILES[id]) return;
  play('dot');
  openTab('decrypt');
  addFile(id);
}

function addFile(id) {
  const added = !state.files.includes(id);
  if (added) state.files = [...state.files, id];
  // Анализ не нужен — итог виден сразу
  if (DECRYPT_FILES[id].instant && !state.analyzed.includes(id)) state.analyzed = [...state.analyzed, id];
  state.selected = id;
  view?.render();
  if (added) emit(`decrypt:add:${id}`);
}

// ---------- Окно ----------

function mountDecrypt({ body }) {
  body.classList.add('is-decrypt');
  const root = document.createElement('div');
  root.className = 'dc';
  body.prepend(root);

  function render() {
    keygame.unmount(); // её разметку сейчас сотрём; нужна — смонтируется заново
    root.innerHTML = `
      <section class="dc-side">
        <div class="dc-drop">
          <svg class="dc-drop-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V4M7.5 8.5 12 4l4.5 4.5M4.5 14v4.5a1.5 1.5 0 0 0 1.5 1.5h12a1.5 1.5 0 0 0 1.5-1.5V14"/></svg>
          <p>${TEXT.drop} <button class="dc-pick" type="button">${TEXT.pick}</button></p>
          <p class="dc-drop-note" aria-live="polite"></p>
          <div class="dc-picker" hidden></div>
        </div>
        <p class="dc-label">${TEXT.files}</p>
        <ul class="dc-files"></ul>
        <button class="btn dc-analyze" id="decrypt-analyze" type="button">${TEXT.analyze}</button>
      </section>
      <section class="dc-out">
        <header class="dc-out-head">
          <span>${TEXT.output}</span>
          <span class="dc-out-file"></span>
        </header>
        <div class="run-bar"><div class="run-fill"></div></div>
        <ol class="dc-log"></ol>
        <div class="dc-result"></div>
      </section>`;

    fillFiles(root.querySelector('.dc-files'));
    const busy = state.running || state.restoring || state.decode === 'scan';
    const analyze = root.querySelector('.dc-analyze');
    analyze.disabled = !state.selected || busy || Boolean(DECRYPT_FILES[state.selected]?.instant);
    analyze.addEventListener('click', onAnalyze);
    root.querySelector('.dc-pick').addEventListener('click', togglePicker);
    root.querySelector('.dc-side').inert = busy;
    watchNativeDrop(root.querySelector('.dc-drop'));

    const file = DECRYPT_FILES[state.selected];
    root.querySelector('.dc-out-file').textContent = file?.name ?? '';
    if (state.selected === 'key' && GAME.includes(state.decode)) {
      root.querySelector('.dc-out').classList.add('is-game');
      keygame.mount(root.querySelector('.dc-result'), { solved: state.decode === 'solved', onApply: applyFinalKey });
    } else if (!file) addText(root.querySelector('.dc-log'), 'li', 'dc-empty', TEXT.idle);
    else if (state.analyzed.includes(state.selected)) showResult(file, false);
    else if (!state.running) addText(root.querySelector('.dc-log'), 'li', 'dc-empty', TEXT.ready);
  }

  view = { root, render };
  render();
  return () => {
    view = null;
    keygame.unmount();
  };
}

function fillFiles(list) {
  if (!state.files.length) {
    addText(list, 'li', 'dc-files-empty', TEXT.noFiles);
    return;
  }
  for (const id of state.files) {
    const file = DECRYPT_FILES[id];
    const item = addText(list, 'li', '', '');
    const button = addText(item, 'button', `dc-file ${id === state.selected ? 'is-active' : ''}`, '');
    button.type = 'button';
    addText(button, 'span', 'dc-file-name', file.name);
    addText(button, 'span', 'dc-file-note', `${file.size} · ${fileStatus(id)}`);
    button.addEventListener('click', () => {
      if (state.selected === id) return;
      state.selected = id;
      view.render();
    });
  }
}

function fileStatus(id) {
  if (state.restored.includes(id)) return TEXT.restored;
  if (state.analyzed.includes(id) && !DECRYPT_FILES[id].instant) return TEXT.analyzed;
  return TEXT.loaded;
}

// «выбери»: файлы, которые уже можно достать со станции
function togglePicker() {
  const picker = view.root.querySelector('.dc-picker');
  picker.hidden = !picker.hidden;
  if (picker.hidden) return;
  picker.replaceChildren();
  const ids = Object.keys(DECRYPT_FILES).filter(canSend);
  if (!ids.length) addText(picker, 'p', 'dc-picker-empty', TEXT.pickEmpty);
  for (const id of ids) {
    const button = addText(picker, 'button', 'dc-picker-item', '');
    button.type = 'button';
    addText(button, 'span', 'dc-file-name', DECRYPT_FILES[id].name);
    addText(button, 'span', 'dc-file-note', DECRYPT_FILES[id].source);
    button.addEventListener('click', () => {
      picker.hidden = true;
      play('dot');
      addFile(id);
    });
  }
}

// Настоящий файл с компьютера сюда не пустим, но и браузер не должен его открыть вместо игры
function watchNativeDrop(zone) {
  zone.addEventListener('dragover', (event) => {
    event.preventDefault();
    zone.classList.add('is-drop-over');
  });
  zone.addEventListener('dragleave', () => zone.classList.remove('is-drop-over'));
  zone.addEventListener('drop', (event) => {
    event.preventDefault();
    zone.classList.remove('is-drop-over');
    zone.querySelector('.dc-drop-note').textContent = TEXT.foreign;
    play('error');
  });
}

function onAnalyze() {
  if (!state.selected || state.running) return;
  play('key', { duck: true });
  if (state.analyzed.includes(state.selected)) {
    view.render(); // уже знаем ответ
    return;
  }
  emit('decrypt:analyze', { file: state.selected });
}

// ---------- Результат и ключ ----------

// animated — строки появляются расшифровкой (сразу после анализа)
async function showResult(file, animated) {
  const { root } = view;
  const log = root.querySelector('.dc-log');
  if (!animated) {
    log.replaceChildren();
    for (const line of file.log) addText(log, 'li', '', `› ${line}`);
    root.querySelector('.run-fill').style.transform = 'scaleX(1)';
  }
  const box = root.querySelector('.dc-result');
  box.replaceChildren();
  const list = addText(box, 'dl', 'dc-rows', '');
  for (const [label, value, danger] of file.result) {
    addText(list, 'dt', '', label);
    const dd = addText(list, 'dd', danger ? 'is-danger' : '', animated ? '' : value);
    if (animated) {
      play('key', { duck: true });
      await decryptText(dd, value, T.resultRow);
    }
  }
  if (file.key) addKeyForm(box);
  if (file.restore) addRestore(box, file);
  if (file.decode) addDecode(box, file);
}

// ---------- Восстановление (кэш Телеграма) ----------

// Вопрос и кнопка; во время сцены — ещё полоса и лог, после — итог
function addRestore(box, file) {
  const id = state.selected;
  const done = state.restored.includes(id);
  const section = addText(box, 'section', 'dc-restore', '');
  addText(section, 'p', `dc-restore-question ${done ? 'is-done' : ''}`, done ? file.restore.done : file.restore.question);
  if (!done) {
    const button = addText(section, 'button', 'btn dc-restore-btn', TEXT.restore);
    button.type = 'button';
    button.id = 'decrypt-restore';
    button.disabled = state.restoring;
    button.addEventListener('click', () => {
      if (state.restoring) return;
      play('key', { duck: true });
      emit('decrypt:restore', { file: id });
    });
  }
  if (!done && !state.restoring) return;
  section.insertAdjacentHTML('beforeend', '<div class="run-bar"><div class="run-fill"></div></div>');
  const log = addText(section, 'ol', 'dc-log', '');
  if (done) {
    for (const line of file.restore.log) addText(log, 'li', '', `› ${line}`);
    section.querySelector('.run-fill').style.transform = 'scaleX(1)';
  }
}

async function playRestore() {
  const id = state.selected;
  const file = DECRYPT_FILES[id];
  if (!file?.restore) return;
  if (!view) openTab('decrypt');
  state.restoring = true;
  view.render();
  freezeTabs(true);

  const section = view.root.querySelector('.dc-restore');
  const log = section.querySelector('.dc-log');
  const fill = section.querySelector('.run-fill');
  const total = T.restoreLine * file.restore.log.length;
  compute(total + T.restoreHold);
  fill.style.transform = 'scaleX(1)';
  animate(fill, { transform: ['scaleX(0)', 'scaleX(1)'] }, { duration: total, easing: 'linear' });
  play('dot');
  for (const line of file.restore.log) {
    decryptText(addText(log, 'li', '', ''), `› ${line}`, T.lineDecrypt);
    play('key', { duck: true });
    await wait(T.restoreLine);
  }
  await wait(T.restoreHold);

  state.restored = [...state.restored, id];
  state.restoring = false;
  freezeTabs(false);
  view.render();
  play('confirm');
  emit('decrypt:restored', { file: id });
}

// ---------- «Расшифровать» (ключ из переписки) ----------

// Кнопка — событие decrypt:decode:<файл>, дальше решает сценарий. Под ней — ход расшифровки: идёт (кнопка занята)
// или прервана (полоса замерла, «процесс прерван», кнопка снова жмётся)
function addDecode(box, file) {
  const scan = state.decode === 'scan';
  const running = state.decode === 'running' || scan;
  const button = addText(box, 'button', 'btn dc-decode', scan ? TEXT.layers : running ? TEXT.decoding : TEXT.decode);
  button.type = 'button';
  button.id = 'decrypt-decode';
  button.disabled = running;
  button.addEventListener('click', () => {
    if (state.decode === 'running') return;
    play('key', { duck: true });
    emit(`decrypt:decode:${state.selected}`);
  });
  if (state.decode === 'off') return;
  if (scan) {
    addLayers(box, file);
    return;
  }

  const section = addText(box, 'section', `dc-decode-run ${state.decode === 'cut' ? 'is-cut' : ''}`, '');
  section.insertAdjacentHTML('beforeend', '<div class="run-bar"><div class="run-fill"></div></div>');
  const log = addText(section, 'ol', 'dc-log', '');
  file.decode.log.slice(0, decodeLines).forEach((line) => addText(log, 'li', '', `› ${line}`));
  section.querySelector('.run-fill').style.transform = `scaleX(${decodeFill})`;
  if (state.decode === 'cut') addText(section, 'p', 'dc-decode-cut', TEXT.cut);
}

const decodeView = () => view?.root.querySelector('.dc-decode-run');

// Сцена: строки лога одна за другой, полоса ползёт. Строк с запасом — её прервёт первое сообщение девочки.
// Вкладки не морозим: игрок волен уйти, расшифровка идёт и без окна
async function playDecode() {
  state.decode = 'running';
  decodeLines = 0;
  decodeFill = 0;
  view?.render();
  compute(T.decodeLine * (DECODE_LOG.length + 1));
  play('dot');
  for (const line of DECODE_LOG) {
    const from = decodeLines / DECODE_LOG.length;
    decodeLines += 1;
    decodeFill = decodeLines / DECODE_LOG.length;
    const section = decodeView();
    if (section) {
      decryptText(addText(section.querySelector('.dc-log'), 'li', '', ''), `› ${line}`, T.lineDecrypt);
      const fill = section.querySelector('.run-fill');
      fill.style.transform = `scaleX(${decodeFill})`;
      decodeAnim = animate(fill, { transform: [`scaleX(${from})`, `scaleX(${decodeFill})`] }, { duration: T.decodeLine, easing: 'linear' });
    }
    play('key', { duck: true });
    await wait(T.decodeLine);
    if (state.decode !== 'running') return; // прервали
  }
}

// Прервали: полоса замирает там, где её застали, статус — «процесс прерван»
function cutDecode() {
  const fill = decodeView()?.querySelector('.run-fill');
  decodeFill = fill
    ? new DOMMatrixReadOnly(getComputedStyle(fill).transform).a
    : Math.max(0, (decodeLines - 0.5) / DECODE_LOG.length);
  decodeAnim?.cancel();
  decodeAnim = null;
  play('error');
  view?.render();
  const section = decodeView();
  if (section) shake(section, 4, T.keyShake);
}

// ---------- Глава 3, часть 4: анализ слоёв → мини-игра ----------

// Ход анализа: полоса, строки лога, в конце — «требуется ручной обход»
function addLayers(box, file) {
  const { log, result } = file.decode.layers;
  const section = addText(box, 'section', 'dc-decode-run is-layers', '');
  section.insertAdjacentHTML('beforeend', '<div class="run-bar"><div class="run-fill"></div></div>');
  const list = addText(section, 'ol', 'dc-log', '');
  log.slice(0, layerLines).forEach((line) => addText(list, 'li', '', `› ${line}`));
  section.querySelector('.run-fill').style.transform = `scaleX(${layerLines / log.length})`;
  if (layerResult) addText(section, 'p', 'dc-layers-result', result);
}

const layersView = () => view?.root.querySelector('.dc-decode-run.is-layers');

// Сцена: ~2 с анализа (Сэнди вычисляет), итог — и на месте вывода открывается мини-игра.
// Игрок только что нажал «Расшифровать» в этом окне: само ничего не открываем
async function playLayers() {
  const { log, result } = DECRYPT_FILES.key.decode.layers;
  state.decode = 'scan';
  layerLines = 0;
  layerResult = false;
  view?.render();
  freezeTabs(true);
  compute(T.layersLine * log.length + T.layersResult);
  play('dot');
  for (const line of log) {
    layerLines += 1;
    const section = layersView();
    if (section) {
      decryptText(addText(section.querySelector('.dc-log'), 'li', '', ''), `› ${line}`, T.lineDecrypt);
      const fill = section.querySelector('.run-fill');
      fill.style.transform = `scaleX(${layerLines / log.length})`;
      animate(fill, {
        transform: [`scaleX(${(layerLines - 1) / log.length})`, `scaleX(${layerLines / log.length})`],
      }, { duration: T.layersLine, easing: 'linear' });
    }
    play('key', { duck: true });
    await wait(T.layersLine);
  }
  layerResult = true;
  const section = layersView();
  if (section) decryptText(addText(section, 'p', 'dc-layers-result', ''), result, T.layersResult);
  play('error');
  await wait(T.layersResult + T.layersHold);

  state.decode = 'game';
  freezeTabs(false);
  view?.render();
  emit('decrypt:layers:done');
}

// «Применить к папке»: ключ — в прогресс (глава 4 возьмёт его оттуда) и в поле ключа header.dump, если оно есть.
// true — вписали в поле
function applyFinalKey() {
  saveState({ finalKey: FINAL_KEY });
  if (!state.analyzed.includes('header')) return false;
  keyValue = FINAL_KEY;
  keyHint = '';
  keyOk = false;
  state.selected = 'header';
  view?.render();
  return true;
}

function addKeyForm(box) {
  const form = document.createElement('form');
  form.className = 'dc-key';
  form.noValidate = true;
  form.autocomplete = 'off';
  form.innerHTML = `
    <label class="field-label" for="decrypt-key">${TEXT.key.label}</label>
    <div class="dc-key-row">
      <input class="input" id="decrypt-key" type="text" maxlength="24" spellcheck="false" autocomplete="off"
        placeholder="${TEXT.key.placeholder}">
      <button class="btn" type="submit">${TEXT.key.send}</button>
    </div>
    <p class="field-error" aria-live="polite"></p>`;
  const input = form.querySelector('input');
  const error = form.querySelector('.field-error');
  // Глава 4: ключ уже принят — поле и кнопка гаснут, под ними «ключ принят»
  if (state.accepted) {
    input.value = FINAL_KEY;
    input.disabled = true;
    form.querySelector('button').disabled = true;
    error.textContent = TEXT.key.accepted;
    error.classList.add('is-ok');
    box.append(form);
    return;
  }
  input.value = keyValue;
  error.textContent = keyHint;
  error.classList.toggle('is-ok', keyOk);
  input.setAttribute('aria-invalid', String(Boolean(keyHint) && !keyOk));
  input.addEventListener('input', () => {
    keyValue = input.value;
    keyHint = '';
    keyOk = false;
    error.textContent = '';
    error.classList.remove('is-ok');
    input.setAttribute('aria-invalid', 'false');
  });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    tryKey(form, input, error);
  });
  box.append(form);
}

// Настоящий ключ — из мини-игры (FINAL_KEY): «ключ принят» и событие decrypt:key:final — папку на столе
// открывает сценарий (глава 4). Любой другой — неверный
function tryKey(form, input, error) {
  if (state.accepted) return;
  const key = input.value.trim().toUpperCase().replace(/\s/g, '');
  if (key === FINAL_KEY) {
    keyValue = FINAL_KEY;
    keyHint = '';
    keyOk = true;
    state.accepted = true;
    view?.render();
    play('confirm');
    emit('decrypt:key:final');
    return;
  }
  keyHint = key ? TEXT.key.wrong : TEXT.key.empty;
  error.textContent = keyHint;
  input.setAttribute('aria-invalid', 'true');
  shake(form, 4, T.keyShake);
  play('error');
  if (!key) return;
  // Ключ из заметки «ключи» — у каждого своя реакция Сэнди (decrypt:key:fake:<ключ>)
  emit(FAKE_KEYS.includes(key) ? `decrypt:key:fake:${key}` : 'decrypt:key:wrong', { key });
}

// ---------- Анализ ----------

async function playAnalyze() {
  const id = state.selected;
  const file = DECRYPT_FILES[id];
  if (!file) return;
  if (!view) openTab('decrypt');
  state.running = true;
  view.render();
  freezeTabs(true);

  const { root } = view;
  const log = root.querySelector('.dc-log');
  const fill = root.querySelector('.run-fill');
  const total = T.line * file.log.length;
  compute(total + T.resultRow * file.result.length);
  log.replaceChildren();
  fill.style.transform = 'scaleX(1)';
  animate(fill, { transform: ['scaleX(0)', 'scaleX(1)'] }, { duration: total, easing: 'linear' });
  play('dot');

  for (const line of file.log) {
    const item = addText(log, 'li', '', '');
    decryptText(item, `› ${line}`, T.lineDecrypt);
    play('key', { duck: true });
    await wait(T.line);
  }
  await showResult(file, true);

  state.analyzed = [...state.analyzed, id];
  state.running = false;
  freezeTabs(false);
  view.render(); // то же самое, но уже без анимаций
  play('confirm');
  emit('decrypt:done', { file: id });
}

function addText(parent, tag, className, text) {
  const el = document.createElement(tag);
  el.className = className;
  el.textContent = text;
  parent.append(el);
  return el;
}
