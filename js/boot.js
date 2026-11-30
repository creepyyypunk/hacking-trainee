// Загрузка: карточка входа → капсула → статусы и логи → раскрытие на весь экран.
// Тексты и тайминги — в boot-config.js.

import { decryptText, fadeIn, fadeOut, glitch, morph, wait } from './effects.js';
import { play } from './sound.js';
import {
  DOTS_STEP_MS, LOG_FINAL, LOG_INTERVAL, LOGS, LOGS_PERSONAL, STATUSES, TEXTS, TIMING,
} from './boot-config.js';

const $ = (id) => document.getElementById(id);

// ---------- Сценарии ----------

// Полная загрузка после входа
export async function runBoot() {
  await collapseCard();

  const under = $('boot-under');
  const logs = createLogs($('boot-logs'));
  under.hidden = false;
  fadeIn(under, 400);
  logs.start('auth');

  // Каждый шаг занимает ровно ms: из суммы складывается полоса прогресса
  const steps = [
    { ms: TIMING.blink, run: showDots },
    ...[0, 1, 2].map((i) => ({ ms: TIMING.dot, run: () => lightDot(i) })),
    { ms: TIMING.decrypt + TIMING.grantedHold, run: showGranted },
    { ms: TIMING.checkDraw + TIMING.checkHold, run: showCheck },
    ...STATUSES.map((status) => ({
      ms: status.ms,
      run: () => {
        if (status.logs) logs.use(status.logs);
        const el = statusNode(status);
        swapContent(el);
        // Старый таймер гасим всегда, новый — только для animated
        if (status.animated) startDots(el.querySelector('.dots-js'));
        else stopDots();
      },
    })),
    {
      ms: TIMING.sandyHold,
      run: () => {
        logs.finish(LOG_FINAL);
        showSandy();
      },
    },
  ];

  const bar = $('boot-progress');
  const total = steps.reduce((sum, step) => sum + step.ms, 0);
  let passed = 0;
  bar.getBoundingClientRect(); // без этого браузер не увидит начальное состояние и не анимирует

  for (const { ms, run } of steps) {
    passed += ms;
    bar.style.transitionDuration = `${ms}ms`;
    bar.style.transform = `scaleX(${passed / total})`;
    run();
    await wait(ms);
  }
  stopDots();

  await Promise.all([fadeOut(under, 300), fadeOut($('capsule'), 300)]);
  under.hidden = true;
  await expandCapsule();
}

// Короткая версия, если вход уже пройден
export async function runWelcomeBack() {
  $('login-content').hidden = true;
  $('shell').classList.add('is-capsule');
  $('capsule').hidden = false;

  await wait(400);
  const text = textNode('');
  swapContent(text);
  await decryptText(text, TEXTS.welcomeBack, TIMING.decrypt);
  await wait(600);
  await fadeOut($('capsule'), 200);
  await expandCapsule();
}

// Приветствие поверх пустой главной панели
export async function runWelcome() {
  const el = $('welcome');
  el.hidden = false;
  await decryptText(el, TEXTS.welcome, TIMING.welcomeDecrypt);
  await wait(TIMING.welcomeHold);
  await fadeOut(el, 500);
  el.hidden = true;
}

// ---------- Капсула ----------

async function collapseCard() {
  const content = $('login-content');
  await fadeOut(content, 350);
  // Сначала меряем карточку, потом убираем содержимое — иначе она схлопнется рывком
  await morph($('shell'), () => {
    content.hidden = true;
    $('shell').classList.add('is-capsule');
  }, 600);
  $('capsule').hidden = false;
}

async function expandCapsule() {
  const shell = $('shell');
  await morph(shell, () => shell.classList.replace('is-capsule', 'is-full'), 500);
  await morph(shell, () => shell.classList.add('is-off'), 150);
}

// Плавная смена содержимого: старое уезжает вверх и гаснет, новое приходит снизу
let current = null;

function swapContent(next) {
  const old = current;
  current = next;
  $('capsule').append(next);

  const options = { duration: 300, easing: 'ease-out' };
  next.animate(
    [{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }],
    options,
  );
  old?.animate(
    [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(-10px)' }],
    { ...options, fill: 'forwards' },
  ).finished.then(() => old.remove());
}

function node(className, html = '') {
  const el = document.createElement('div');
  el.className = `capsule-item ${className}`;
  el.innerHTML = html;
  return el;
}

function textNode(text) {
  const el = node('capsule-text');
  el.textContent = text;
  return el;
}

// Статус загрузки. При animated текст «дышит» (CSS на внутреннем span, чтобы не мешать
// fade/slide самой капсулы), а за ним бегут точки (JS-таймер, см. startDots).
// У span точек фиксированная ширина, поэтому текст не прыгает.
function statusNode({ text, animated }) {
  const el = node('capsule-text');
  const label = document.createElement('span');
  label.textContent = text;
  el.append(label);

  if (animated) {
    label.className = 'status-breath';
    label.insertAdjacentHTML('beforeend', '<span class="dots-js" aria-hidden="true"><span>.</span><span>.</span><span>.</span></span>');
  }
  return el;
}

// Бегущее многоточие. Таймер всегда один: новый запуск сперва гасит старый.
let dotsTimer = null;

function startDots(el) {
  stopDots();
  const dots = [...el.children];
  let count = 0;
  dots.forEach((dot) => dot.classList.remove('is-on'));
  dotsTimer = setInterval(() => {
    count = (count + 1) % 4; // 0 → 1 → 2 → 3 → 0: загорается столько точек, какой шаг
    dots.forEach((dot, i) => dot.classList.toggle('is-on', i < count));
  }, DOTS_STEP_MS);
}

function stopDots() {
  clearInterval(dotsTimer);
  dotsTimer = null;
}

// Точки: три быстрых мигания, потом гаснут
function showDots() {
  const dots = node('intro-dots', '<i></i><i></i><i></i>');
  swapContent(dots);
  for (const dot of dots.children) {
    dot.animate({ opacity: [0, 1, 0] }, { duration: 220, iterations: 3 });
  }
}

function lightDot(i) {
  current.children[i].classList.add('is-on');
  play('dot');
}

function showGranted() {
  const text = textNode('');
  swapContent(text);
  decryptText(text, TEXTS.granted, TIMING.decrypt);
}

function showCheck() {
  // pathLength=1 — длина линии в долях, чтобы не считать её вручную
  const check = node(
    'check',
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path pathLength="1" d="M4 12.5 L10 18.5 L20 6.5"/></svg>',
  );
  swapContent(check);
  check.querySelector('path').animate(
    { strokeDashoffset: [1, 0] },
    { duration: TIMING.checkDraw, easing: 'ease-out' },
  );
  play('confirm');
}

function showSandy() {
  // TODO: заменить букву на спрайт Сэнди из assets/sandy/
  const sandy = node(
    'sandy',
    `<div class="sandy-slot"><div class="sandy-avatar glitch" data-text="С">С</div></div>
     <span class="glitch"></span>`,
  );
  const text = sandy.querySelector('span');
  text.textContent = TEXTS.sandyHere;
  text.dataset.text = TEXTS.sandyHere;
  swapContent(sandy);

  sandy.querySelector('.sandy-slot').animate(
    [{ opacity: 0, transform: 'translateX(-28px)' }, { opacity: 1, transform: 'none' }],
    { duration: 350, easing: 'cubic-bezier(.2, .8, .2, 1)' },
  );
  glitch(sandy.querySelector('.sandy-avatar'), 450);
  glitch(text, 300);
}

// ---------- Бегущие логи ----------

const VISIBLE_LINES = 5;

function createLogs(box) {
  const startedAt = performance.now();
  const lines = []; // элементы на экране, от новых к старым
  let timer = null;
  let pool = [];
  let index = 0;
  let repeat = 0;

  function use(name) {
    pool = name === 'boot' ? withPersonal(LOGS.boot) : LOGS[name];
    index = 0;
    repeat = 0;
  }

  function next() {
    const line = pool[index % pool.length];
    index += 1;
    push(format(line));
    timer = setTimeout(next, LOG_INTERVAL.min + Math.random() * (LOG_INTERVAL.max - LOG_INTERVAL.min));
  }

  function format(line) {
    const text = line
      .replace('{n}', () => (repeat += 1))
      .replace('{ms}', () => 1 + Math.floor(Math.random() * 99))
      .replace('{hex}', () => Math.floor(Math.random() * 0xffffffff).toString(16).padStart(8, '0'));
    if (text.startsWith('[')) return text;
    const seconds = ((performance.now() - startedAt) / 1000).toFixed(6);
    return `[${seconds.padStart(11)}] ${text}`;
  }

  function push(text) {
    const el = document.createElement('div');
    el.className = 'log-line';
    if (text.startsWith('[ OK ]')) {
      const ok = document.createElement('span');
      ok.className = 'log-ok';
      ok.textContent = '[ OK ]';
      el.append(ok, text.slice('[ OK ]'.length));
    } else {
      el.textContent = text;
    }
    box.append(el);
    el.getBoundingClientRect(); // фиксируем старт снизу, в размытии

    lines.unshift(el);
    // Место строки — в data-slot, положение/размытие/прозрачность задаёт CSS
    lines.forEach((line, slot) => { line.dataset.slot = slot; });
    while (lines.length > VISIBLE_LINES + 2) lines.pop().remove();
  }

  return {
    use,
    start(name) {
      use(name);
      next();
    },
    finish(line) {
      clearTimeout(timer);
      push(line);
    },
  };
}

// Раскидывает личные строки автора равномерно по первым ~40 строкам пачки:
// дальше показ может и не дойти, интервалы случайные
function withPersonal(source) {
  const result = [...source];
  const gap = Math.max(2, Math.floor(40 / (LOGS_PERSONAL.length + 1)));
  LOGS_PERSONAL.forEach((line, i) => result.splice((i + 1) * gap, 0, line));
  return result;
}
