// «Докс» — раздел вкладки «Телеграм» главного экрана (глава 3, часть 2). Всё бутафория: «пробив» — анимация, а ник,
// имя, IP, город, координаты и провайдер — выдуманные данные из data/girls.js (dox у девочки).
// Сюда кладут export.json из «Загрузок» станции: перетащить на вкладку «Телеграм» или в зону загрузки,
// кнопкой на плашке в проводнике или через «выбери». «Пробить» — событие dox:run, сцену dox:play:run запускает сценарий.
// Карточки результатов открепляемые (cards.js, id dox:<девочка>).

import { emit } from '../bus.js';
import { createInlineCard } from '../cards.js';
import { wait } from '../clock.js';
import { DOX_LOG, EXPORT_FILE, GIRLS, getGirl } from '../data/girls.js';
import { openTab } from '../desktop.js';
import { decryptText } from '../effects.js';
import { GIRLS_TIMING as T } from '../remote-config.js';
import { compute } from '../sandy.js';
import { play } from '../sound.js';
import { tgToolTexts } from '../story.js';
import { fillText } from '../text.js';
import { setDox, setSection, state } from './girls.js';
import { createRun } from './run.js';

const TEXT = tgToolTexts.dox;

let found = new Set(); // кого уже нашли (идёт сцена)
let note = '';         // заметка под зоной загрузки
let ctx = null;        // окно вкладки (telegram.js), пока оно открыто

export function resetDox() {
  found = new Set();
  note = '';
  ctx = null;
}

// export.json уже лежит в «Загрузках» — его можно отправить сюда
export const canSendDox = (id) => id === 'export' && state.exported;
export const hasDoxFile = () => ['loaded', 'running', 'done'].includes(state.dox);

// Файл со стола — сюда: вкладка открывается на «Доксе»
export function sendToDox(id) {
  if (!canSendDox(id)) return;
  play('dot');
  setSection('dox');
  const added = !hasDoxFile();
  if (added) setDox('loaded');
  openTab('telegram');
  ctx?.render();
  if (added) emit('dox:add');
}

// ---------- Разметка ----------

export function renderDox(main, context) {
  ctx = context;
  main.innerHTML = `
    <div class="dc dx">
      <section class="dc-side">
        <p class="chimera-sub">${TEXT.subtitle}</p>
        <div class="dx-drop">
          <svg class="dc-drop-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V4M7.5 8.5 12 4l4.5 4.5M4.5 14v4.5a1.5 1.5 0 0 0 1.5 1.5h12a1.5 1.5 0 0 0 1.5-1.5V14"/></svg>
          <p>${TEXT.drop} <button class="dc-pick" type="button">${TEXT.pick}</button></p>
          <p class="dc-drop-note" aria-live="polite"></p>
        </div>
        <p class="dc-label">${TEXT.file}</p>
        <div class="dx-file"></div>
        <button class="btn dc-analyze" id="dox-run" type="button"></button>
      </section>
      <section class="dc-out dx-out">
        <header class="dc-out-head"><span>${TEXT.output}</span><span class="dc-out-file"></span></header>
        <div class="dx-search"></div>
        <div class="dx-results"></div>
      </section>
    </div>`;
  const root = main.querySelector('.dx');
  root.querySelector('.dc-drop-note').textContent = note;
  root.querySelector('.dc-pick').addEventListener('click', pick);
  watchNativeDrop(root.querySelector('.dx-drop'));

  const file = root.querySelector('.dx-file');
  if (hasDoxFile()) {
    file.className = 'dx-file dc-file is-active';
    addText(file, 'span', 'dc-file-name', EXPORT_FILE.name);
    addText(file, 'span', 'dc-file-note', fillText(TEXT.fileNote, EXPORT_FILE));
  } else {
    addText(file, 'p', 'dc-files-empty', TEXT.noFile);
  }

  const button = root.querySelector('#dox-run');
  button.textContent = state.dox === 'done' ? TEXT.doneButton : TEXT.start;
  button.disabled = state.dox !== 'loaded';
  button.addEventListener('click', () => {
    if (state.dox !== 'loaded') return;
    play('key');
    emit('dox:run');
  });

  root.querySelector('.dc-out-file').textContent = hasDoxFile() ? EXPORT_FILE.name : '';
  const results = root.querySelector('.dx-results');
  const shown = GIRLS.filter(({ id }) => state.dox === 'done' || found.has(id));
  if (!shown.length && state.dox !== 'running') {
    addText(results, 'p', 'dc-empty', hasDoxFile() ? TEXT.ready : TEXT.idle);
  }
  for (const girl of shown) results.append(createInlineCard(`dox:${girl.id}`));
}

// «выбери»: export.json, если он уже есть в «Загрузках»
function pick() {
  if (canSendDox('export')) {
    note = '';
    sendToDox('export');
    return;
  }
  note = TEXT.pickEmpty;
  play('error');
  ctx?.render();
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
    note = TEXT.foreign;
    zone.querySelector('.dc-drop-note').textContent = note;
    play('error');
  });
}

// ---------- Пробив ----------

// Сцена: по каждой — поиск (Сэнди вычисляет), потом карточка-результат проявляется расшифровкой
export async function playDox() {
  if (state.dox === 'done') return;
  setSection('dox');
  found = new Set();
  setDox('running');
  openTab('telegram');
  if (!ctx) return;
  ctx.render();
  ctx.setBusy(true);
  const main = ctx.getMain();
  const search = main.querySelector('.dx-search');
  const results = main.querySelector('.dx-results');
  const stageMs = T.doxGirl / DOX_LOG.length;
  compute(GIRLS.length * (T.doxGirl + T.doxHold + T.doxReveal));
  play('dot');

  for (const girl of GIRLS) {
    const run = createRun(TEXT.run);
    search.replaceChildren(run.el);
    run.setTitle(fillText(TEXT.searching, girl.alt));
    const data = doxData(girl);
    for (const [i, line] of DOX_LOG.entries()) {
      run.start(i, stageMs, run.range(i));
      run.log(fillText(line, data));
      play('key');
      await wait(stageMs);
      run.pass(i);
    }
    run.done(fillText(TEXT.found, girl));
    await wait(T.doxHold);

    found.add(girl.id);
    const card = createInlineCard(`dox:${girl.id}`);
    results.append(card);
    card.querySelectorAll('.dx-rows dd').forEach((dd) => decryptText(dd, dd.textContent, T.doxReveal));
    play('confirm');
    await wait(T.doxReveal);
  }

  search.replaceChildren();
  ctx.setBusy(false);
  setDox('done');
  emit('dox:done');
}

// ---------- Карточка ----------

const coords = ([lat, lon]) => `${lat.toFixed(4)}, ${lon.toFixed(4)}`; // широта, долгота
const doxData = (girl) => ({ ...girl.dox, nick: girl.alt.nick, coords: coords(girl.dox.coords) });

// Для cards.js: id «dox:<девочка>»
export function doxCard(key) {
  const girl = getGirl(key);
  if (!girl) return null;
  return { title: girl.alt.nick, fill: (body) => fillCard(body, girl) };
}

function fillCard(body, girl) {
  const rows = [
    [TEXT.rows.nick, girl.alt.nick],
    [TEXT.rows.old, girl.nick],
    [TEXT.rows.name, girl.name],
    [TEXT.rows.ip, girl.dox.ip],
    [TEXT.rows.city, girl.dox.city],
    [TEXT.rows.coords, coords(girl.dox.coords)],
    [TEXT.rows.provider, girl.dox.provider],
  ];
  const list = addText(body, 'dl', 'dx-rows', '');
  for (const [label, value] of rows) {
    addText(list, 'dt', '', label);
    addText(list, 'dd', '', value);
  }
  body.insertAdjacentHTML('beforeend', miniMap(girl));
}

// Мини-карта: улицы и река — из координат (одни и те же для одной девочки), точка — где она
function miniMap(girl) {
  const [lat, lon] = girl.dox.coords;
  let seed = Math.floor(lat * 1000 + lon * 7919);
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const W = 240;
  const H = 110;
  const roads = Array.from({ length: 6 }, (_, i) => {
    if (i % 2) {
      const y = 10 + random() * (H - 20);
      return `M0 ${y.toFixed(1)} L${W} ${(y + (random() - 0.5) * 40).toFixed(1)}`;
    }
    const x = 15 + random() * (W - 30);
    return `M${x.toFixed(1)} 0 L${(x + (random() - 0.5) * 60).toFixed(1)} ${H}`;
  });
  const river = `M0 ${(H * (0.2 + random() * 0.6)).toFixed(1)} C${W * 0.3} ${(random() * H).toFixed(1)}, ${W * 0.6} ${(random() * H).toFixed(1)}, ${W} ${(H * (0.2 + random() * 0.6)).toFixed(1)}`;
  const x = 30 + ((lon * 37) % 1) * (W - 60);
  const y = 18 + ((lat * 53) % 1) * (H - 36);
  return `
    <div class="dx-map" aria-hidden="true">
      <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice">
        <path class="dx-river" d="${river}"/>
        ${roads.map((d) => `<path class="dx-road" d="${d}"/>`).join('')}
        <path class="dx-cross" d="M${x.toFixed(1)} 0V${H}M0 ${y.toFixed(1)}H${W}"/>
        <circle class="dx-ping" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4"/>
        <circle class="dx-point" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3.5"/>
      </svg>
    </div>`;
}

function addText(parent, tag, className, text) {
  const el = document.createElement(tag);
  el.className = className;
  el.textContent = text;
  parent.append(el);
  return el;
}
