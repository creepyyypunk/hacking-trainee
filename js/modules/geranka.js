// Вкладка «Геранька» (глава 3, часть 3): секретный пульт сеснея. Всё бутафория и игровой уровень: координаты
// выдуманные, «полёт» и «взрывы» — анимация на карте (geranka-map.js), ничего никуда не летит.
// Пока пароль не введён — окно «опасного раздела» с паролем. Дальше — пульт: список целей (импорт из докса и ручной
// ввод), карта, большая кнопка под крышкой. Пуск — сцена geranka:play:launch (её запускает сценарий по geranka:launch).
// Пароль и ответы — data/geranka.js, подписи — gerankaTexts в story.js, тайминги — geranka-config.js.

import { emit, on } from '../bus.js';
import {
  after, animate, finished, now, wait,
} from '../clock.js';
import {
  HINT, PASSWORD, SPECIAL, WRONG,
} from '../data/geranka.js';
import { GIRLS } from '../data/girls.js';
import { freezeTabs, openTab, registerTab } from '../desktop.js';
import { decryptText, shake } from '../effects.js';
import { GERANKA_FLIGHT as F, GERANKA_TIMING as T } from '../geranka-config.js';
import { clearZone, setZone } from '../sandy.js';
import { play } from '../sound.js';
import { gerankaTexts as TEXT } from '../story.js';
import { fillText, pick } from '../text.js';
import { createGerankaMap } from './geranka-map.js';
import { strikeAlt } from './girls.js';

// Пульт на экране — Сэнди говорит из-под телеметрии (зона, sandy.js): статус полёта, отсчёт, список целей
// и кнопку пуска не закрывает, цели реплик (импорт, крышка) только пульсируют
const ZONE = '.gk-telemetry';
const ZONE_AVOID = ['.gk-side', '.gk-bar', '.gk-count-num', '.gk-count-sub']; // отсчёт — во весь пульт: только цифры

const LAUNCH = ['off', 'countdown', 'flight', 'done'];
const DOX_POINTS = GIRLS.map(({ dox }) => dox.coords); // куда смотрит карта, пока целей нет

// Лучи осколков замка: центр излома и точки на краю (в процентах)
const CRACK = [48, 56];
const EDGE = [[0, 0], [50, 0], [100, 0], [100, 50], [100, 100], [50, 100], [0, 100], [0, 50]];
const LOCK_SVG = `
  <svg viewBox="0 0 48 56" aria-hidden="true">
    <path d="M14 25v-8a10 10 0 0 1 20 0v8"/>
    <rect x="7" y="25" width="34" height="26" rx="4"/>
    <circle cx="24" cy="36" r="3.4"/>
    <path d="M24 39.4v5"/>
  </svg>`;

const defaults = () => ({
  unlocked: false, // пароль введён
  targets: [],     // цели в списке по порядку: id девочки из докса или ручной цели (m1, m2…)
  cover: false,    // крышка пуска откинута
  launch: 'off',   // off | countdown | flight | done
  hit: [],         // поражённые цели
});
export const state = defaults();

let manual = new Map(); // id ручной цели → { lat, lon, n }; живут до перезагрузки
let manualSeq = 0;
let fresh = new Set();  // только что импортированные: строки проявляются
let view = null;        // открытое окно: { body, root, infoEl, console }
let busy = false;       // идёт анимация или сцена: окно не перерисовываем
let pressed = false;    // нажали «Запустить»: ждём, когда сценарий запустит сцену
let unlocking = false;
let alarmEl = null;
// Введённое живёт до перезагрузки
let passValue = '';
let answer = { text: '', tone: '' };
let latValue = '';
let lonValue = '';
let addError = '';

export function initGeranka() {
  registerTab('geranka', mount);
  on('geranka:play:launch', playLaunch);
  // Сценарий спрашивает, докуда игрок дошёл сам (мог открыть вкладку и ввести пароль ещё до шага)
  on('geranka:sync', () => {
    if (pressed && state.launch === 'off') emit('geranka:launch');
    else if (state.unlocked && isReady()) emit('geranka:import');
    else if (state.unlocked) emit('geranka:unlocked');
    else if (view) emit('geranka:gate');
  });
}

export const getStatus = () => {
  if (!state.unlocked) return 'закрыта';
  const hit = state.hit.length ? ` · поражено ${state.hit.length}` : '';
  return `пульт · целей ${state.targets.length}${state.cover ? ' · крышка' : ''} · ${state.launch}${hit}`;
};

// Окно закрывает desktop.reset
export function reset() {
  Object.assign(state, defaults());
  manual = new Map();
  manualSeq = 0;
  fresh = new Set();
  busy = false;
  pressed = false;
  unlocking = false;
  passValue = '';
  answer = { text: '', tone: '' };
  latValue = '';
  lonValue = '';
  addError = '';
  setAlarm(false);
  syncTab();
}

// geranka — правка состояния, всё «хотя бы так»: открытое не закрывается, цели не пропадают, поражённые не воскресают
export function applyState({ geranka }) {
  if (!geranka || !Object.keys(geranka).length) return;
  const before = JSON.stringify(state);
  if (geranka.unlocked) state.unlocked = true;
  for (const id of geranka.targets ?? []) {
    if (girlOf(id) && !state.targets.includes(id)) state.targets.push(id);
  }
  for (const id of geranka.hit ?? []) {
    if (!state.hit.includes(id)) state.hit.push(id);
    if (girlOf(id)) strikeAlt(id);
  }
  if ('launch' in geranka && LAUNCH.indexOf(geranka.launch) > LAUNCH.indexOf(state.launch)) state.launch = geranka.launch;
  if (state.launch === 'done') state.cover = false;
  else if (geranka.cover && isReady()) state.cover = true;
  syncTab();
  if (JSON.stringify(state) !== before && !busy) render();
}

// ---------- Цели ----------

const girlOf = (id) => GIRLS.find((girl) => girl.id === id) ?? null;
const coordsText = (lat, lon) => `${lat.toFixed(4)}, ${lon.toFixed(4)}`;

function targetOf(id) {
  const girl = girlOf(id);
  if (girl) {
    const [lat, lon] = girl.dox.coords;
    return {
      id, kind: 'girl', label: girl.alt.nick, city: girl.dox.city, lat, lon,
    };
  }
  const point = manual.get(id);
  if (!point) return null;
  return {
    id, kind: 'manual', label: fillText(TEXT.manual.name, point), city: TEXT.manual.city, lat: point.lat, lon: point.lon,
  };
}

const targets = () => state.targets.map(targetOf).filter(Boolean);
const missing = () => GIRLS.filter(({ id }) => !state.targets.includes(id));
// Пуск — когда в списке все девочки из докса (ручные цели — сверх того)
const isReady = () => state.targets.length > 0 && !missing().length;
const isDone = () => state.launch === 'done';

// Обводка вкладки исчезает, когда пароль введён
function syncTab() {
  document.getElementById('tab-geranka')?.classList.toggle('is-free', state.unlocked);
}

// ---------- Окно ----------

function mount({ body, infoEl }) {
  body.classList.add('is-geranka');
  body.closest('.window')?.classList.add('is-geranka');
  const root = document.createElement('div');
  root.className = 'gk-root';
  body.append(root);
  view = {
    body, root, infoEl, console: null,
  };
  render();
  if (!state.unlocked) emit('geranka:gate');
  return () => {
    view?.console?.map.destroy();
    view = null;
    clearZone(ZONE);
  };
}

function render() {
  if (!view) return;
  if (!state.unlocked) {
    view.console?.map.destroy();
    view.console = null;
    renderGate();
    return;
  }
  if (!view.console) buildConsole();
  update();
}

// ---------- Пароль ----------

function renderGate() {
  view.infoEl.textContent = TEXT.gate.info;
  view.infoEl.classList.add('is-danger');
  view.root.innerHTML = `
    <div class="gk-gate">
      <form class="gk-gate-box" novalidate>
        <div class="gk-lock">${shardsHtml()}</div>
        <p class="gk-gate-title glitch-soft" data-text="${TEXT.gate.title}">${TEXT.gate.title}</p>
        <p class="gk-gate-sub">${TEXT.gate.sub}</p>
        <label class="gk-label" for="gk-pass">${TEXT.gate.label}</label>
        <div class="gk-pass-row">
          <input class="gk-input" id="gk-pass" type="password" autocomplete="off" spellcheck="false">
          <button class="gk-btn gk-btn-danger" type="submit">${TEXT.gate.submit}</button>
        </div>
        <p class="gk-answer" aria-live="polite"></p>
        <p class="gk-hint"></p>
      </form>
    </div>`;
  const form = view.root.querySelector('.gk-gate-box');
  const input = form.querySelector('#gk-pass');
  input.value = passValue;
  input.addEventListener('input', () => {
    passValue = input.value;
  });
  form.querySelector('.gk-hint').textContent = fillText(TEXT.gate.hint, { hint: HINT });
  showAnswer();
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (!unlocking) checkPassword(input.value);
  });
}

// Осколки — один и тот же замок, обрезанный по лучам от точки излома
function shardsHtml() {
  return EDGE.map((point, i) => {
    const next = EDGE[(i + 1) % EDGE.length];
    const poly = [CRACK, point, next].map(([x, y]) => `${x}% ${y}%`).join(', ');
    return `<span class="gk-shard" style="clip-path: polygon(${poly})">${LOCK_SVG}</span>`;
  }).join('');
}

const normalize = (value) => value.trim().toLowerCase();

function checkPassword(raw) {
  const value = normalize(raw);
  const box = view.root.querySelector('.gk-gate-box');
  if (!value) {
    setAnswer(TEXT.gate.empty, 'warn');
    play('error');
    shake(box, 6, T.wrongShake);
    emit('geranka:empty');
    return;
  }
  if (value === normalize(PASSWORD)) {
    unlock();
    return;
  }
  const special = SPECIAL.find(({ input }) => normalize(input) === value);
  if (special) {
    setAnswer(special.answer, 'special');
    play('error');
    shake(box, 4, T.wrongShake);
    emit(`geranka:special:${special.id}`);
  } else {
    setAnswer(pick(WRONG), 'wrong');
    play('error');
    shake(view.body.closest('.window') ?? box, 6, T.wrongShake);
    emit('geranka:wrong');
  }
  view.root.querySelector('#gk-pass')?.select();
}

function setAnswer(text, tone) {
  answer = { text, tone };
  showAnswer();
}

function showAnswer() {
  const el = view?.root.querySelector('.gk-answer');
  if (!el) return;
  el.textContent = answer.text;
  el.dataset.tone = answer.tone;
}

// Верно: замок разлетается осколками с глитчем и красной вспышкой, обводка вкладки исчезает, проявляется пульт.
// Не сцена сценария: её запускает сам игрок, в конце — geranka:unlocked
async function unlock() {
  unlocking = true;
  busy = true;
  freezeTabs(true);
  state.unlocked = true;
  passValue = '';
  answer = { text: '', tone: '' };
  syncTab();
  play('confirm');
  const gate = view.root.querySelector('.gk-gate');
  gate.classList.add('is-breaking');
  gate.querySelector('.gk-answer').textContent = TEXT.gate.granted;
  gate.querySelector('.gk-answer').dataset.tone = 'ok';
  gate.querySelectorAll('.gk-shard').forEach((shard, i) => {
    const [x, y] = EDGE[i];
    const [nx, ny] = EDGE[(i + 1) % EDGE.length];
    const dx = (x + nx) / 2 - CRACK[0];
    const dy = (y + ny) / 2 - CRACK[1];
    const spin = (Math.random() - 0.5) * 140;
    animate(shard, {
      transform: ['translate(0, 0) rotate(0)', `translate(${dx * 2.4}px, ${dy * 2.4 + 30}px) rotate(${spin}deg)`],
      opacity: [1, 1, 0],
    }, { duration: T.shatter, easing: 'cubic-bezier(.2, .7, .3, 1)', fill: 'forwards' });
  });
  await wait(T.shatter * 0.75);
  await finished(animate(gate, { opacity: [1, 0] }, { duration: T.shatterFade, fill: 'forwards' }));
  view.console = null;
  buildConsole();
  update();
  animate(view.root.querySelector('.gk'), { opacity: [0, 1] }, { duration: T.shatterFade, easing: 'ease-out' });
  unlocking = false;
  busy = false;
  freezeTabs(false);
  emit('geranka:unlocked');
}

// ---------- Пульт ----------

function buildConsole() {
  setZone(ZONE, { avoid: ZONE_AVOID });
  view.infoEl.textContent = TEXT.info;
  view.infoEl.classList.remove('is-danger');
  view.root.innerHTML = `
    <div class="gk">
      <aside class="gk-side">
        <header class="gk-head"><span>${TEXT.targets}</span><span class="gk-total"></span></header>
        <button class="gk-btn gk-import" id="gk-import" type="button">${TEXT.import}</button>
        <ul class="gk-list"></ul>
        <form class="gk-manual" novalidate>
          <p class="gk-label">${TEXT.manual.title}</p>
          <div class="gk-manual-row">
            <input class="gk-input" id="gk-lat" inputmode="decimal" autocomplete="off" placeholder="${TEXT.manual.lat}" aria-label="${TEXT.manual.lat}">
            <input class="gk-input" id="gk-lon" inputmode="decimal" autocomplete="off" placeholder="${TEXT.manual.lon}" aria-label="${TEXT.manual.lon}">
          </div>
          <button class="gk-btn" type="submit">${TEXT.manual.add}</button>
          <p class="gk-error" aria-live="polite"></p>
        </form>
      </aside>
      <section class="gk-map-wrap">
        <dl class="gk-telemetry"></dl>
      </section>
      <footer class="gk-bar">
        <p class="gk-bar-status"><span class="gk-bar-dot"></span><span class="gk-bar-text"></span></p>
        <div class="gk-fire">
          <button class="gk-launch" id="gk-launch" type="button"><span>${TEXT.launch}</span></button>
          <button class="gk-cover" type="button"><span class="gk-cover-text">${TEXT.cover}</span></button>
        </div>
      </footer>
      <div class="gk-countdown" hidden><span class="gk-count-num"></span><span class="gk-count-sub"></span></div>
    </div>`;
  const root = view.root.querySelector('.gk');
  const mapWrap = root.querySelector('.gk-map-wrap');
  view.console = {
    root,
    side: root.querySelector('.gk-side'),
    list: root.querySelector('.gk-list'),
    total: root.querySelector('.gk-total'),
    importBtn: root.querySelector('#gk-import'),
    form: root.querySelector('.gk-manual'),
    error: root.querySelector('.gk-error'),
    telemetry: root.querySelector('.gk-telemetry'),
    mapWrap,
    bar: root.querySelector('.gk-bar'),
    barText: root.querySelector('.gk-bar-text'),
    fire: root.querySelector('.gk-fire'),
    launchBtn: root.querySelector('#gk-launch'),
    cover: root.querySelector('.gk-cover'),
    countdown: root.querySelector('.gk-countdown'),
    map: createGerankaMap(mapWrap, { launch: TEXT.map.launch }),
  };
  const c = view.console;
  c.importBtn.addEventListener('click', importDox);
  const lat = c.form.querySelector('#gk-lat');
  const lon = c.form.querySelector('#gk-lon');
  lat.value = latValue;
  lon.value = lonValue;
  lat.addEventListener('input', () => { latValue = lat.value; });
  lon.addEventListener('input', () => { lonValue = lon.value; });
  c.form.addEventListener('submit', (event) => {
    event.preventDefault();
    addManual();
  });
  c.cover.addEventListener('click', openCover);
  c.launchBtn.addEventListener('click', launch);
}

// Перерисовать то, что зависит от состояния. Во время полёта карту не трогаем: она рисует его сама
function update() {
  const c = view?.console;
  if (!c) return;
  renderList();
  c.total.textContent = String(state.targets.length);
  c.importBtn.disabled = isDone();
  c.form.inert = isDone();
  c.form.classList.toggle('is-off', isDone());
  c.error.textContent = addError;
  renderBar();
  setTelemetry(staticTelemetry());
  if (state.launch === 'off' || isDone()) {
    c.map.setTargets(
      targets().map((target) => ({ ...target, hit: state.hit.includes(target.id) })),
      { flownIds: state.hit, fallbackPoints: DOX_POINTS },
    );
  }
}

function renderList() {
  const { list } = view.console;
  list.replaceChildren();
  const all = targets();
  if (!all.length) {
    addText(list, 'li', 'gk-empty', TEXT.empty);
    return;
  }
  all.forEach((target, i) => {
    const hit = state.hit.includes(target.id);
    const row = document.createElement('li');
    row.className = `gk-row ${hit ? 'is-hit' : ''}`;
    row.dataset.id = target.id;
    row.innerHTML = `
      <span class="gk-row-mark" aria-hidden="true"></span>
      <span class="gk-row-main"><span class="gk-row-name"></span><span class="gk-row-sub"></span></span>`;
    const name = row.querySelector('.gk-row-name');
    const sub = row.querySelector('.gk-row-sub');
    const subText = `${target.city} · ${coordsText(target.lat, target.lon)}`;
    name.textContent = target.label;
    sub.textContent = subText;
    if (hit) {
      addText(row, 'span', 'gk-row-tag', TEXT.hit);
    } else if (!isDone() && state.launch === 'off') {
      const remove = addText(row, 'button', 'gk-row-remove', '✕');
      remove.type = 'button';
      remove.setAttribute('aria-label', fillText(TEXT.remove, target));
      remove.addEventListener('click', () => removeTarget(target));
    }
    if (fresh.has(target.id)) {
      fresh.delete(target.id);
      row.classList.add('is-new');
      row.style.animationDelay = `calc(${i * T.importRow}ms * var(--time))`;
      after(i * T.importRow, () => {
        decryptText(name, target.label, T.rowDecrypt);
        decryptText(sub, subText, T.rowDecrypt);
      });
    }
    list.append(row);
  });
}

function renderBar() {
  const c = view.console;
  const ready = isReady();
  const status = barStatus();
  c.barText.textContent = status;
  c.bar.dataset.state = isDone() ? 'done' : state.launch !== 'off' ? 'live' : ready ? 'ready' : 'idle';
  c.fire.classList.toggle('is-open', state.cover && !isDone());
  c.fire.classList.toggle('is-ready', ready && !isDone());
  c.fire.classList.toggle('is-done', isDone());
  c.cover.setAttribute('aria-label', TEXT.coverLabel);
  c.cover.setAttribute('aria-disabled', String(!ready || isDone()));
  c.cover.tabIndex = state.cover || isDone() ? -1 : 0;
  c.launchBtn.disabled = !state.cover || !ready || isDone() || pressed || state.launch !== 'off';
  c.launchBtn.querySelector('span').textContent = isDone() ? TEXT.launchDone : TEXT.launch;
}

function barStatus() {
  if (isDone()) return TEXT.bar.done;
  if (state.launch === 'countdown') return TEXT.bar.countdown;
  if (state.launch === 'flight') return TEXT.bar.flight;
  if (!state.targets.length) return TEXT.bar.empty;
  if (!isReady()) return TEXT.bar.missing;
  return state.cover ? TEXT.bar.armed : TEXT.bar.ready;
}

// ---------- Телеметрия ----------

function staticTelemetry() {
  const total = targets().length;
  if (isDone()) {
    return {
      status: TEXT.tele.done, altitude: '—', speed: '—', eta: '00:00.0', target: fillText(TEXT.tele.allHit, { count: state.hit.length, total }),
    };
  }
  return {
    status: state.launch === 'countdown' ? TEXT.tele.countdown : (total ? TEXT.tele.ready : TEXT.tele.idle),
    altitude: '—',
    speed: '—',
    eta: '—',
    target: total ? fillText(TEXT.tele.count, { total }) : '—',
  };
}

function setTelemetry(values) {
  const el = view?.console?.telemetry;
  if (!el) return;
  if (!el.childElementCount) {
    for (const key of ['status', 'altitude', 'speed', 'eta', 'target']) {
      addText(el, 'dt', '', TEXT.tele.rows[key]);
      addText(el, 'dd', '', '').dataset.key = key;
    }
  }
  for (const [key, value] of Object.entries(values)) {
    const dd = el.querySelector(`dd[data-key="${key}"]`);
    if (dd && dd.textContent !== value) dd.textContent = value;
  }
  el.dataset.state = state.launch;
}

const between = ([from, to], k) => from + (to - from) * k;
const eta = (ms) => {
  const s = Math.max(0, ms) / 1000;
  return `00:${String(Math.floor(s)).padStart(2, '0')}.${Math.floor((s % 1) * 10)}`;
};

// ---------- Действия ----------

function importDox() {
  if (isDone() || busy) return;
  const added = missing().map(({ id }) => id);
  if (!added.length) {
    play('error');
    emit('geranka:import:none');
    return;
  }
  state.targets.push(...added);
  added.forEach((id) => fresh.add(id));
  play('confirm');
  update();
  emit('geranka:import', { count: added.length });
}

// Широта/долгота: запятая — тоже разделитель
function parseCoord(raw, limit) {
  const text = raw.trim().replace(',', '.');
  if (!/^[-+]?\d+(\.\d+)?$/.test(text)) return null;
  const value = Number(text);
  return Math.abs(value) <= limit ? value : null;
}

function addManual() {
  if (isDone() || busy) return;
  const lat = parseCoord(latValue, 90);
  const lon = parseCoord(lonValue, 180);
  if (lat === null || lon === null) {
    addError = lat === null ? TEXT.manual.badLat : TEXT.manual.badLon;
    play('error');
    shake(view.console.form, 5, T.wrongShake);
    update();
    emit('geranka:add:wrong');
    return;
  }
  manualSeq += 1;
  const id = `m${manualSeq}`;
  manual.set(id, { lat, lon, n: manualSeq });
  state.targets.push(id);
  fresh.add(id);
  addError = '';
  latValue = '';
  lonValue = '';
  view.console.form.querySelector('#gk-lat').value = '';
  view.console.form.querySelector('#gk-lon').value = '';
  play('dot');
  update();
  emit('geranka:add', { name: targetOf(id).label });
}

function removeTarget(target) {
  if (isDone() || busy || state.launch !== 'off') return;
  state.targets = state.targets.filter((id) => id !== target.id);
  manual.delete(target.id);
  if (state.cover && !isReady()) closeCover();
  play('key');
  update();
  emit(`geranka:remove:${target.kind}`, { name: target.label });
}

// Первый клик — крышка откидывается. Пуск не готов — тряска и Сэнди
function openCover() {
  const c = view?.console;
  if (!c || state.cover || isDone() || busy) return;
  if (!isReady()) {
    play('error');
    shake(c.fire, 6, T.wrongShake);
    if (!state.targets.length) emit('geranka:notargets');
    else emit('geranka:missing', { names: missing().map(({ alt }) => alt.nick).join(', ') });
    return;
  }
  state.cover = true;
  play('dot');
  renderBar();
  c.launchBtn.focus({ preventScroll: true });
  emit('geranka:cover');
}

function closeCover() {
  state.cover = false;
  play('dot');
}

// Второй клик — пуск. Сцену запустит сценарий
function launch() {
  if (!state.cover || !isReady() || isDone() || pressed || state.launch !== 'off') return;
  pressed = true;
  play('key');
  renderBar();
  emit('geranka:launch');
}

// ---------- Пуск ----------

function setBusy(next) {
  busy = next;
  freezeTabs(next);
  const c = view?.console;
  if (!c) return;
  c.side.inert = next;
  c.fire.inert = next;
}

// Красная пульсация всего экрана на последних секундах
function setAlarm(on) {
  if (on && !alarmEl) {
    alarmEl = document.createElement('div');
    alarmEl.className = 'gk-alarm';
    document.body.append(alarmEl);
  } else if (!on && alarmEl) {
    alarmEl.remove();
    alarmEl = null;
  }
}

function showCount(n, sub = '') {
  const { countdown } = view.console;
  countdown.hidden = false;
  countdown.classList.toggle('is-hot', n <= T.alarmFrom);
  const num = countdown.querySelector('.gk-count-num');
  num.textContent = String(n);
  countdown.querySelector('.gk-count-sub').textContent = sub;
  animate(num, { transform: ['scale(1.35)', 'scale(1)'], opacity: [0.2, 1] }, { duration: 260, easing: 'cubic-bezier(.2, .7, .3, 1)' });
}

// Сцена: отсчёт 10 → 0, полёт к каждой цели по очереди, взрывы, итог. Перезагрузка посреди — заново
async function playLaunch() {
  if (isDone() || busy) return;
  if (!view) openTab('geranka');
  if (!view?.console || !isReady()) return;
  pressed = false;
  state.cover = true;
  state.launch = 'countdown';
  setBusy(true);
  update();

  for (let n = T.countFrom; n >= 1; n--) {
    showCount(n, n === T.countFrom ? TEXT.count.sub : '');
    play(n <= T.alarmFrom ? 'tickHigh' : 'tick');
    setAlarm(n <= T.alarmFrom);
    await wait(T.tick);
  }
  showCount(0, TEXT.count.go);
  play('launch');
  await wait(T.zero);
  setAlarm(false);
  view.console.countdown.hidden = true;

  state.launch = 'flight';
  renderBar();
  const list = targets();
  const dur = Math.min(T.flightMax, Math.max(T.flightMin, T.flightTotal / (1 + T.overlap * (list.length - 1))));
  const plan = list.map(({ id }, i) => ({ id, start: i * dur * T.overlap, dur }));
  const wobble = () => Math.sin(now() / 700) * 0.5 + 0.5;
  await view.console.map.fly(plan, {
    blastMs: T.blast,
    onHit: (id) => onHit(targetOf(id)),
    onFrame: ({ lead, eta: left }) => {
      if (lead < 0) return;
      const target = list[lead];
      setTelemetry({
        status: TEXT.tele.flight,
        altitude: `${Math.round(between(F.altitude, wobble()))} ${TEXT.tele.m}`,
        speed: `${Math.round(between(F.speed, 1 - wobble()))} ${TEXT.tele.kmh}`,
        eta: eta(left),
        target: `${target.label} · ${lead + 1}/${list.length}`,
      });
    },
  });
  await wait(T.outro);

  state.launch = 'done';
  state.cover = false;
  setBusy(false);
  update();
  emit('geranka:done');
}

// Попадание: строка «поражена», второй аккаунт девочки — удалённый, тряска экрана, глитч карты, гул
function onHit(target) {
  if (!target) return;
  if (!state.hit.includes(target.id)) state.hit.push(target.id);
  if (target.kind === 'girl') strikeAlt(target.id);
  play('boom');
  const desk = document.getElementById('desktop-ui');
  if (desk) shake(desk, 7, 300);
  const wrap = view?.console?.mapWrap;
  if (wrap) {
    wrap.classList.remove('is-jolt');
    void wrap.offsetWidth; // перезапуск CSS-анимации
    wrap.classList.add('is-jolt');
    after(T.jolt, () => wrap.classList.remove('is-jolt'));
  }
  if (view?.console) renderList();
  emit(`geranka:hit:${target.kind}`, { name: target.label });
}

function addText(parent, tag, className, text) {
  const el = document.createElement(tag);
  el.className = className;
  el.textContent = text;
  parent.append(el);
  return el;
}
