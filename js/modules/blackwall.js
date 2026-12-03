// Глава 4: «за заслоном». Отдельный полноэкранный слой поверх всего (под панелью отладчика): интерфейс
// главного экрана проваливается полосами в черноту, по краям — красно-белые помехи, по центру — письмо сеснея
// «машинным кодом», которое расшифровывается строка за строкой. Сэнди тут своя (копия аватара и свой текст):
// у неё свой сценарий — удивляется, ломается, читает машинный код, собирается обратно. Настоящая спрятана.
// Сцена — blackwall:play (state.blackwall.phase: play): письмо расшифровано — «игра пройдена» в сохранении, слой
// остаётся (помехи по краям — тихо, фоном), Сэнди прощается, внизу — «Вернуться на главный экран» (blackwall:back);
// кнопка появилась — blackwall:done.
// phase: done — сразу итог: письмо расшифровано, тихие помехи, трек letter, кнопка на месте.
// Эндгейм: плашка «ЗА ЗАСЛОН» (final:beyond) — короткий провал в черноту и тот же итог; кнопка — обратно.
// Настоящую Сэнди слой прячет сам и сам показывает, когда уходит.
// Музыка — слой «blackwall» в music.js: трек blackwall до расшифровки, с первой строкой письма — letter (кроссфейд
// LETTER_FADE); итог и повторные визиты — сразу letter. Слой убрали — трек снова решает сюжет.
// Письмо — secrets.js, подписи — blackwallTexts в story.js, тайминги — BLACKWALL в final-config.js.

import { emit, on } from '../bus.js';
import {
  animate, every, loop, now, wait,
} from '../clock.js';
import { LETTER } from '../data/secrets.js';
import { BLACKWALL as T } from '../final-config.js';
import { setTrack } from '../music.js';
import { applyState as applySandy, eyesMarkup, showSandy } from '../sandy.js';
import { typingMs } from '../settings.js';
import { play } from '../sound.js';
import { saveState } from '../store.js';
import { blackwallTexts as TEXT } from '../story.js';
import { toLine } from '../text.js';

const defaults = () => ({
  phase: 'off', // off | play (идёт сцена) | done (письмо расшифровано)
});
const state = defaults();

const JUNK = '#$%&*<>/\\{}[]=+?!░▒▓';
const LETTER_FADE = 4000; // тёмный дрон растворяется в пианино: кроссфейд с началом расшифровки письма
const randomOf = (chars) => chars[Math.floor(Math.random() * chars.length)];
const randomGlyph = () => randomOf(T.glyphs);

let view = null;      // { el, canvas, flash, stage, sandy, eyes, text, letter, lines }
let noise = 0;        // сила помех по краям, 0…1+
let stopNoise = null;
let stopFlicker = null;
let entering = false; // идёт провал с плашки «ЗА ЗАСЛОН»

export function initBlackwall() {
  on('blackwall:play', playScene);
  on('final:beyond', enterAgain);
}

// ---------- Состояние ----------

export const getStatus = () => state.phase;
export const isOpen = () => Boolean(view) || entering;

export function reset() {
  Object.assign(state, defaults());
  entering = false;
  unmount(); // сами циклы уже остановил clock.stopAll — повторная остановка ничего не ломает
  document.querySelectorAll('.bw-strips').forEach((el) => el.remove());
}

// blackwall — правка состояния. play — слой появится со сценой (её запускает сценарий), done — сразу итог,
// off — слоя нет
export function applyState({ blackwall }) {
  if (!blackwall.phase || blackwall.phase === state.phase) return;
  state.phase = blackwall.phase;
  if (state.phase === 'done') showDone();
  if (state.phase === 'off') unmount();
}

// ---------- Разметка ----------

function mount() {
  const el = document.createElement('section');
  el.className = 'bw';
  el.id = 'blackwall';
  el.innerHTML = `
    <canvas class="bw-noise" aria-hidden="true"></canvas>
    <div class="bw-flash" aria-hidden="true"></div>
    <div class="bw-stage">
      <div class="bw-column">
        <div class="bw-sandy sandy-root" data-emotion="normal">
          <div class="sandy-face bw-face"></div>
          <div class="bw-say" hidden>
            <p class="bw-name">${TEXT.name}</p>
            <p class="bw-text"></p>
          </div>
        </div>
        <article class="bw-letter" aria-live="polite"></article>
      </div>
    </div>
    <button class="btn bw-back" id="bw-back" type="button" hidden>${TEXT.back}</button>`;
  document.body.append(el);
  document.getElementById('screen-desktop').inert = true;

  // Аватар — копия настоящего (причёска, визор, лампы), глаза — свои
  const face = document.getElementById('sandy-face').querySelector('.sandy-float').cloneNode(true);
  face.querySelectorAll('[id]').forEach((item) => item.removeAttribute('id'));
  el.querySelector('.bw-face').append(face);

  view = {
    el,
    canvas: el.querySelector('.bw-noise'),
    flash: el.querySelector('.bw-flash'),
    stage: el.querySelector('.bw-stage'),
    sandy: el.querySelector('.bw-sandy'),
    eyes: el.querySelector('.sandy-eyes'),
    say: el.querySelector('.bw-say'),
    text: el.querySelector('.bw-text'),
    letter: el.querySelector('.bw-letter'),
    back: el.querySelector('.bw-back'),
    lines: buildLetter(el.querySelector('.bw-letter')),
  };
  view.back.addEventListener('click', goBack);
  setEmotion('normal');
}

// Слой убрать: помехи, письмо, его музыка. Главный экран снова живой
function unmount() {
  stopNoise?.();
  stopNoise = null;
  stopFlicker?.();
  stopFlicker = null;
  noise = 0;
  setTrack('blackwall', null);
  view?.el.remove();
  view = null;
  document.getElementById('screen-desktop').inert = false;
}

// «Вернуться на главный экран»: слоя нет, настоящая Сэнди — обратно
function goBack() {
  if (!view || entering) return;
  state.phase = 'off';
  unmount();
  showSandy();
  emit('blackwall:back');
}

// Строка письма → ряды не длиннее rowChars (по словам). Ряды не переносятся: расшифровка ничего не сдвигает
function toRows(text) {
  const rows = [];
  let row = '';
  for (const word of text.split(' ')) {
    if (row && row.length + 1 + word.length > T.rowChars) {
      rows.push(row);
      row = word;
    } else {
      row = row ? `${row} ${word}` : word;
    }
  }
  rows.push(row);
  return rows;
}

// Каждый ряд: настоящий текст и его «машинный код» — символы того же количества, пробелы на месте.
// Символ — ячейка шириной 1ch: символы кода не из моно-шрифта и шире, а так ряд не меняет длину
function buildLetter(article) {
  return LETTER.map((text) => {
    const line = document.createElement('div');
    line.className = 'bw-line';
    article.append(line);
    const rows = toRows(text).map((real) => {
      const el = document.createElement('div');
      el.className = 'bw-row';
      line.append(el);
      const cells = [...real].map(() => document.createElement('span'));
      el.append(...cells);
      const row = { el, real: [...real], cells };
      paintRow(row, 0);
      return row;
    });
    return { el: line, rows, state: 'code' }; // code | decoding | done
  });
}

// Первые open символов ряда — настоящие, остальные — машинный код (пробелы всегда на месте)
function paintRow(row, open) {
  row.cells.forEach((cell, i) => {
    const ch = row.real[i];
    const real = i < open || ch === ' ';
    cell.textContent = real ? ch : randomGlyph();
    cell.className = real ? '' : 'g';
  });
}

function setEmotion(name) {
  view.sandy.dataset.emotion = name;
  view.eyes.innerHTML = eyesMarkup(name);
}

// ---------- Итог: письмо расшифровано ----------

// Без сцены: письмо открыто, помехи тихо по краям, Сэнди с последней репликой (или с text), кнопка на месте
function showDone(text = TEXT.farewell.at(-1)) {
  applySandy({ sandy: false });
  if (!view) mount();
  view.el.classList.add('is-calm');
  for (const line of view.lines) {
    line.state = 'done';
    line.el.classList.add('is-done');
    for (const row of line.rows) paintRow(row, row.real.length);
  }
  noise = T.quietNoise;
  if (!stopNoise) startNoise();
  const { text: said, emotion } = toLine(text);
  setEmotion(emotion ?? 'happy');
  view.say.hidden = false;
  view.text.textContent = said;
  view.back.hidden = false;
  setTrack('blackwall', 'letter');
}

// Эндгейм: с плашки «ЗА ЗАСЛОН» — короткий провал в черноту, и письмо уже расшифровано
async function enterAgain() {
  if (isOpen()) return;
  entering = true;
  applySandy({ sandy: false });
  showDone(TEXT.again);
  view.stage.style.opacity = '0';
  view.back.hidden = true;
  await fallApart(T.againFall);
  animate(view.stage, { opacity: [0, 1] }, { duration: T.appear, easing: 'ease-out' });
  view.stage.style.opacity = '';
  await wait(T.appear);
  entering = false;
  state.phase = 'done';
  showBack();
}

function showBack() {
  view.back.hidden = false;
  animate(view.back, { opacity: [0, 1], transform: ['translate(-50%, 8px)', 'translate(-50%, 0)'] }, {
    duration: 600, easing: 'ease-out',
  });
}

// ---------- Сцена ----------

async function playScene() {
  state.phase = 'play';
  mount();
  setTrack('blackwall', 'blackwall');
  view.stage.style.opacity = '0';
  await fallApart();

  // Пустота: помехи по краям, письмо машинным кодом
  noise = 0.55;
  startNoise();
  startFlicker();
  play('error');
  animate(view.stage, { opacity: [0, 1] }, { duration: T.appear, easing: 'ease-out' });
  view.stage.style.opacity = '';
  await wait(T.appear + T.firstPause);

  // Сэнди удивляется (normal → shock на «машинный») и обрывается на полуслове
  view.say.hidden = false;
  await type(TEXT.first, {
    onChar: (i) => { if (i === TEXT.first.indexOf(T.shockAt)) setEmotion('shock'); },
  });
  await wait(T.secondPause);
  await type(TEXT.second);
  await wait(T.cutHold);

  await breakDown();

  // Искажённая печать: «н а ч и н а ю   ч т е н и е …»
  view.text.classList.add('is-machine');
  view.text.textContent = '';
  await typeBroken(TEXT.reading);
  await wait(T.afterRead);

  // Расшифровка: строки по очереди, помехи стихают. Музыка — в пианино
  setTrack('blackwall', 'letter', LETTER_FADE);
  for (const [i, line] of view.lines.entries()) {
    noise = T.noiseFrom + (T.noiseTo - T.noiseFrom) * (i / Math.max(1, view.lines.length - 1));
    await decodeLine(line);
    await wait(T.linePause);
  }
  stopFlicker?.();
  stopFlicker = null;
  await wait(T.backPause);

  // Сэнди собирается обратно. Письмо прочитано — игра пройдена, даже если дальше перезагрузят
  await mendSandy();
  await type(TEXT.end);
  saveState({ finished: true });
  await calmDown();

  // Слой остаётся: Сэнди прощается, потом — кнопка обратно на главный экран
  await wait(T.farewellPause);
  for (const [i, raw] of TEXT.farewell.entries()) {
    if (i) await wait(T.farewellGap);
    const { text, emotion } = toLine(raw);
    setEmotion(emotion ?? 'happy');
    await type(text);
  }
  await wait(T.buttonPause);
  showBack();
  state.phase = 'done';
  emit('blackwall:done');
}

// 1. Интерфейс режется на полосы: они дёргаются в стороны и проваливаются вниз. Под ними уже чернота
async function fallApart(duration = T.fall) {
  const screen = document.getElementById('screen-desktop');
  const holder = document.createElement('div');
  holder.className = 'bw-strips';
  holder.inert = true;
  // Одна облегчённая копия (без скрытого), остальные — её копии
  const base = screen.cloneNode(true);
  base.removeAttribute('id');
  base.hidden = false;
  base.querySelectorAll('[hidden]').forEach((item) => item.remove());
  base.querySelectorAll('[id]').forEach((item) => item.removeAttribute('id'));
  base.classList.add('bw-strip');

  // Полосы неравной высоты
  const weights = Array.from({ length: T.strips }, () => 0.6 + Math.random() * 0.8);
  const total = weights.reduce((sum, w) => sum + w, 0);
  let top = 0;
  for (const [i, w] of weights.entries()) {
    const bottom = i === weights.length - 1 ? 100 : top + (w / total) * 100;
    const strip = i ? base.cloneNode(true) : base;
    strip.style.clipPath = `inset(${top}% 0 ${100 - bottom}% 0)`;
    holder.append(strip);
    top = bottom;
  }
  document.body.append(holder);
  play('boom');

  const strips = [...holder.children];
  for (const strip of strips) {
    const dir = Math.random() < 0.5 ? -1 : 1;
    const jerk = () => `${(8 + Math.random() * 40) * (Math.random() < 0.5 ? -1 : 1)}px`;
    const delay = Math.random() * T.stagger * (duration / T.fall);
    animate(strip, [
      { offset: 0, transform: 'none', filter: 'none', opacity: 1 },
      { offset: 0.12, transform: `translateX(${jerk()})` },
      { offset: 0.24, transform: `translateX(${jerk()})`, filter: 'hue-rotate(-30deg) saturate(2)' },
      { offset: 0.36, transform: `translateX(${jerk()})` },
      { offset: 0.48, transform: `translate(${dir * 30}px, 2vh)`, filter: 'brightness(.8)', easing: 'cubic-bezier(.5, 0, .9, .4)' },
      { offset: 1, transform: `translate(${dir * (40 + Math.random() * 80)}px, 110vh)`, filter: 'brightness(0)', opacity: 0 },
    ], { duration: duration - delay, delay, fill: 'forwards' });
  }
  await wait(duration);
  holder.remove();
}

// 2. Помехи по краям: canvas низкого разрешения, растянутый на экран; центр чистый (маска в CSS)
function startNoise() {
  const { canvas } = view;
  const w = T.noiseWidth;
  const h = Math.max(1, Math.round((w * window.innerHeight) / window.innerWidth));
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  let last = -Infinity;
  stopNoise = loop((time) => {
    if (time - last < 1000 / T.noiseFps) return true;
    last = time;
    drawNoise(ctx, w, h, noise);
    return true;
  }, { background: true });
}

function drawNoise(ctx, w, h, power) {
  ctx.clearRect(0, 0, w, h);
  if (power <= 0.01) return;
  const red = (alpha) => `rgb(229 72 77 / ${alpha})`;
  const white = (alpha) => `rgb(255 255 255 / ${alpha})`;
  // Рваные полосы от левого и правого края
  const bars = Math.round(18 * power);
  for (let i = 0; i < bars; i++) {
    const y = Math.random() * h;
    const height = 1 + Math.random() * 3 * Math.min(1.5, power);
    const length = (0.04 + Math.random() * 0.26 * Math.min(1.4, power)) * w;
    const left = Math.random() < 0.5;
    const shift = (Math.random() - 0.3) * 10;
    ctx.fillStyle = Math.random() < 0.68 ? red(0.35 + Math.random() * 0.55) : white(0.25 + Math.random() * 0.5);
    ctx.fillRect(left ? -shift : w - length + shift, y, length, height);
  }
  // Срезы у верхнего и нижнего края
  const cuts = Math.round(5 * power);
  for (let i = 0; i < cuts; i++) {
    const top = Math.random() < 0.5;
    const y = top ? Math.random() * h * 0.12 : h - Math.random() * h * 0.12;
    ctx.fillStyle = Math.random() < 0.5 ? red(0.3 + Math.random() * 0.4) : white(0.2 + Math.random() * 0.3);
    ctx.fillRect(Math.random() * w, y, (0.1 + Math.random() * 0.4) * w, 1);
  }
  // Лёгкий шум
  const dots = Math.round(260 * Math.min(1.2, power));
  ctx.fillStyle = white(0.4);
  for (let i = 0; i < dots; i++) ctx.fillRect(Math.random() * w, Math.random() * h, 1, 1);
  // Редкая вспышка
  if (Math.random() < T.flashChance * power) flash(power);
}

function flash(power) {
  animate(view.flash, { opacity: [0, Math.min(0.8, 0.35 + power * 0.3), 0] }, { duration: 160 + Math.random() * 140, easing: 'ease-out' });
}

// 3. Машинный код мерцает: часть символов ещё не расшифрованных строк меняется
function startFlicker() {
  stopFlicker = every(T.flicker, () => {
    for (const line of view.lines) {
      if (line.state !== 'code') continue;
      for (const row of line.rows) {
        for (const cell of row.cells) if (cell.className && Math.random() < T.flickerShare) cell.textContent = randomGlyph();
      }
    }
  });
}

// Расшифровка строки: символы машинного кода слева направо становятся текстом (все её ряды подряд)
function decodeLine(line) {
  line.state = 'decoding';
  line.el.classList.add('is-decoding');
  const total = line.rows.reduce((sum, row) => sum + row.real.length, 0);
  const start = now();
  let lastDraw = -Infinity;
  play('key');
  return new Promise((resolve) => {
    loop((time) => {
      const progress = Math.min(1, (time - start) / T.lineMs);
      if (progress === 1) {
        for (const row of line.rows) paintRow(row, row.real.length);
        line.state = 'done';
        line.el.classList.remove('is-decoding');
        line.el.classList.add('is-done');
        resolve();
        return false;
      }
      if (time - lastDraw > 40) {
        lastDraw = time;
        let left = Math.floor(progress * total);
        for (const row of line.rows) {
          const open = Math.max(0, Math.min(row.real.length, left));
          left -= row.real.length;
          paintRow(row, open);
        }
      }
      return true;
    });
  });
}

// ---------- Сэнди ----------

// Печать по буквам. onChar(i) — перед i-м символом
function type(text, { onChar } = {}) {
  const el = view.text;
  el.textContent = '';
  el.classList.add('is-typing');
  const start = now();
  let shown = 0;
  return new Promise((resolve) => {
    loop((time) => {
      const count = Math.min(text.length, Math.floor((time - start) / typingMs()));
      while (shown < count) {
        onChar?.(shown);
        shown += 1;
      }
      el.textContent = text.slice(0, count);
      if (count < text.length) return true;
      el.classList.remove('is-typing');
      resolve();
      return false;
    });
  });
}

// Сэнди ломается: аватар рвётся и инвертируется, текст рассыпается на символы, экран трясёт, помехи — на максимум
async function breakDown() {
  noise = 1.4;
  play('error');
  setEmotion('shock');
  view.sandy.classList.add('is-broken');
  flash(1.4);

  // Текст — по символу в span, каждый уезжает и гаснет, по пути превращаясь в мусор
  const chars = [...view.text.textContent];
  view.text.classList.remove('is-typing');
  view.text.replaceChildren(...chars.map((ch) => {
    const span = document.createElement('span');
    span.className = 'bw-bit';
    span.textContent = ch;
    return span;
  }));
  for (const span of view.text.children) {
    const delay = Math.random() * T.breakdown * 0.35;
    animate(span, {
      transform: ['none', `translate(${(Math.random() - 0.5) * 80}px, ${10 + Math.random() * 70}px) rotate(${(Math.random() - 0.5) * 120}deg)`],
      opacity: [1, 0],
    }, { duration: T.breakdown * 0.55, delay, easing: 'cubic-bezier(.5, 0, .9, .5)', fill: 'forwards' });
  }
  const scramble = every(70, () => {
    for (const span of view.text.children) if (Math.random() < 0.3 && span.textContent.trim()) span.textContent = randomOf(JUNK);
  });

  // Тряска экрана
  const jolt = () => `translate(${(Math.random() - 0.5) * 18}px, ${(Math.random() - 0.5) * 10}px)`;
  animate(view.stage, Array.from({ length: 18 }, (_, i) => ({ transform: i === 0 || i === 17 ? 'none' : jolt() })), {
    duration: T.breakdown * 0.8, easing: 'steps(1)',
  });
  const crackle = every(T.breakdown / 5, () => play(Math.random() < 0.5 ? 'error' : 'key'));
  await wait(T.breakdown);
  scramble();
  crackle();
  view.text.replaceChildren();
  view.sandy.classList.remove('is-broken');
  view.sandy.classList.add('is-corrupt'); // до конца расшифровки — инвертирована и подрагивает
  setEmotion('panic');
}

// Искажённая печать: дёргано, с подвисаниями и повторами букв (напечатала дважды — стёрла лишнюю)
async function typeBroken(text) {
  const el = view.text;
  const [from, to] = T.glitchType;
  let out = '';
  for (const ch of text) {
    out += ch;
    el.textContent = out;
    if (ch !== ' ' && Math.random() < T.repeatChance) {
      await wait(60 + Math.random() * 60);
      el.textContent = out + ch + (Math.random() < 0.5 ? ch : '');
      await wait(80 + Math.random() * 90);
      el.textContent = out;
    }
    if (Math.random() < T.stallChance) await wait(T.stallMs);
    if (ch !== ' ') play('type');
    await wait(from + Math.random() * (to - from));
  }
}

// Собирается обратно: обычный вид, happy
async function mendSandy() {
  view.text.classList.remove('is-machine');
  view.text.textContent = '';
  view.sandy.classList.remove('is-corrupt');
  view.sandy.classList.add('is-mending');
  setEmotion('happy');
  play('confirm');
  await wait(450);
  view.sandy.classList.remove('is-mending');
}

// Помехи стихают до тихого фона (не гаснут совсем: слой остаётся с письмом)
async function calmDown() {
  const from = noise;
  const start = now();
  view.el.classList.add('is-calm');
  await new Promise((resolve) => {
    loop((time) => {
      const progress = Math.min(1, (time - start) / T.fadeOut);
      noise = from + (T.quietNoise - from) * progress;
      if (progress < 1) return true;
      resolve();
      return false;
    });
  });
}
