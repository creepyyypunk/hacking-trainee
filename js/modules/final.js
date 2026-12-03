// Глава 4: плашка «СИСТЕМНЫЙ ДОСТУП» на главном экране и DevTools-квест. Всё бутафория.
// Плашка лежит в рабочей области под окнами разделов и под удалённым столом: видна, только когда рабочую область
// видно (стол свёрнут или отключён, вкладки закрыты). Появилась на экране — событие final:shown.
// Пароль открытым текстом в JS не хранится: в secrets.js — его SHA-256 (с ним сравнивается ввод) и коды символов,
// перемешанные XOR, из которых пароль собирается только для дорожки квеста (state.final.hints). Квест — дорожка
// одной веткой первыми узлами <body>: комментарий «##» → div.trail → внутри первым узлом следующий комментарий →
// div.trail… → в самом глубоком — пароль. Каждая подсказка стоит прямо перед блоком, который разворачивать.
// div.trail невидимы (display: none в final.css). Верный пароль — ветка убирается целиком.
// Эндгейм (state.final.beyond): на месте плашки — «ЗА ЗАСЛОН», кнопка шлёт final:beyond (заслон — blackwall.js).
// Сменить пароль — node tools/final-password.mjs (схема перемешивания там та же, что в decodePassword).
// Подписи — finalTexts в story.js, тайминги — FINAL_TIMING в final-config.js.

import { emit, on } from '../bus.js';
import { animate, wait } from '../clock.js';
import { isDev } from '../config.js';
import { FINAL_PASSWORD_CODES, FINAL_PASSWORD_HASH } from '../data/secrets.js';
import { freezeTabs } from '../desktop.js';
import { decryptText, glitch, shake } from '../effects.js';
import { FINAL_TIMING as T } from '../final-config.js';
import { compute } from '../sandy.js';
import { play } from '../sound.js';
import { finalTexts as TEXT } from '../story.js';
import { fillText, pick } from '../text.js';

const defaults = () => ({
  panel: false, // плашка есть (появляется с репликой «В главное меню?..»)
  hints: false, // в <body> вставлена дорожка DevTools-квеста (только шаг final-panel)
  hack: 'off',  // off | running (идёт «ФИНАЛЬНЫЙ ВЗЛОМ») | done
  beyond: false, // эндгейм: вместо «СИСТЕМНОГО ДОСТУПА» — плашка «ЗА ЗАСЛОН»
});
const state = defaults();

// Схема перемешивания — как в tools/final-password.mjs
const SALT = 0x6b;
const STEP = 31;

let el = null;     // #final-panel
let trail = [];    // верхние узлы дорожки квеста в <body> (пока они там): первый комментарий и его блок
let typed = '';    // введённое живёт до перезагрузки (и пока плашку не видно)
let hint = '';
let run = 0;       // номер прохода: проверка пароля после прыжка не должна ничего сделать

export function initFinal() {
  el = document.createElement('section');
  el.className = 'final';
  el.id = 'final-panel';
  el.hidden = true;
  document.getElementById('workspace-empty').after(el); // под окнами разделов и столом
  on('final:play:hack', playHack);
  // Пароль подошёл — дорожка в коде страницы больше не нужна
  on('final:password', () => {
    state.hints = false;
    syncTrail();
  });
  // Рабочую область закрыли или открыли: вкладка, стол (свернули, развернули, отключились, вернулись)
  on('*', (name) => {
    if (name.startsWith('tab:') || name.startsWith('remote:')) refresh();
  });
  if (isDev()) checkPassword();
}

// ---------- Состояние ----------

export const getStatus = () => {
  if (!state.panel) return 'нет';
  if (state.beyond) return `«за заслон»${isShown() ? ' на экране' : ''}`;
  return `плашка${isShown() ? ' на экране' : ''}${state.hints ? ' · дорожка' : ''} · взлом ${state.hack}`;
};

// Плашка на экране. hiddenBy — что её закрывает: вкладка или стол
export const isShown = () => Boolean(el && !el.hidden);
export const hiddenBy = () => (document.querySelector('#workspace > .window') ? 'tab' : 'desk');

export function reset() {
  run += 1;
  Object.assign(state, defaults());
  typed = '';
  hint = '';
  el.replaceChildren();
  el.hidden = true;
  syncTrail();
}

// final — правка состояния: чего в ней нет, остаётся как было
export function applyState({ final }) {
  if (!Object.keys(final).length) return;
  const before = JSON.stringify(state);
  Object.assign(state, final);
  if (JSON.stringify(state) !== before) render();
  syncTrail();
  if (state.beyond) freezeTabs(false); // «ФИНАЛЬНЫЙ ВЗЛОМ» морозил вкладки до самого заслона
  refresh();
}

// Рабочая область на экране: ни окна раздела, ни развёрнутого стола
function workspaceShown() {
  if (document.getElementById('screen-desktop').hidden) return false;
  if (document.querySelector('#workspace > .window')) return false;
  return document.getElementById('remote')?.hidden ?? true;
}

function refresh() {
  if (!el) return;
  const visible = state.panel && workspaceShown();
  if (el.hidden !== visible) return;
  el.hidden = !visible;
  if (visible) emit('final:shown');
}

// ---------- Разметка ----------

function render() {
  el.replaceChildren();
  if (!state.panel) return;
  if (state.beyond) {
    renderBeyond();
    return;
  }
  const hacking = state.hack !== 'off';
  el.innerHTML = `
    <div class="final-box ${hacking ? 'is-hack' : ''}">
      <p class="final-head"><span class="final-dot"></span><span>${TEXT.head}</span></p>
      <h2 class="final-title glitch"></h2>
      <p class="final-sub">${TEXT.sub}</p>
      <form class="final-form" novalidate autocomplete="off">
        <div class="final-field">
          <input class="input final-input" id="final-pass" type="password" maxlength="64" spellcheck="false"
            autocomplete="one-time-code" placeholder="${TEXT.placeholder}" aria-label="${TEXT.placeholder}">
        </div>
        <button class="btn final-btn" id="final-hack" type="submit">${TEXT.button}</button>
      </form>
      <p class="field-error final-error" aria-live="polite"></p>
      <div class="final-run" ${hacking ? '' : 'hidden'}>
        <div class="final-bar"><div class="final-fill"></div></div>
        <p class="final-step"></p>
      </div>
    </div>`;
  const title = el.querySelector('.final-title');
  title.textContent = state.hack === 'done' ? TEXT.breach : TEXT.title; // «ФИНАЛЬНЫЙ ВЗЛОМ» проявит сцена
  title.dataset.text = title.textContent;
  const form = el.querySelector('.final-form');
  const input = form.querySelector('input');
  input.value = typed;
  input.disabled = hacking;
  form.querySelector('button').disabled = hacking;
  el.querySelector('.final-error').textContent = hacking ? '' : hint;
  if (state.hack === 'done') {
    el.querySelector('.final-fill').style.transform = 'scaleX(1)';
    el.querySelector('.final-step').textContent = TEXT.steps.at(-1);
  }
  input.addEventListener('input', () => {
    typed = input.value;
    hint = '';
    el.querySelector('.final-error').textContent = '';
  });
  form.addEventListener('submit', onSubmit);
}

// Эндгейм: плашка «ЗА ЗАСЛОН» — обратно к письму
function renderBeyond() {
  el.innerHTML = `
    <div class="final-box is-beyond">
      <p class="final-head"><span class="final-dot"></span><span>${TEXT.head}</span></p>
      <h2 class="final-title glitch-soft"></h2>
      <p class="final-sub">${TEXT.beyondSub}</p>
      <button class="btn final-btn final-go" id="final-beyond" type="button">${TEXT.beyondButton}</button>
    </div>`;
  const title = el.querySelector('.final-title');
  title.textContent = TEXT.beyond;
  title.dataset.text = TEXT.beyond;
  el.querySelector('#final-beyond').addEventListener('click', () => emit('final:beyond'));
}

// DevTools-квест: дорожка одной веткой в самом верху <body> (тексты — finalTexts.clues):
//   <!-- подсказка 1 --><div class="trail"><!-- подсказка 2 --><div class="trail">…<!-- пароль --></div></div>
// Других узлов в ветке нет — даже пробельных. Пароль собирается из кодов только в момент вставки
function syncTrail() {
  trail.forEach((node) => node.remove());
  trail = [];
  if (!state.hints) return;
  const comment = (text) => document.createComment(` ${text} `);
  const texts = [...TEXT.clues];
  // Изнутри наружу: самый глубокий — пароль, каждый уровень выше — подсказка и блок с тем, что глубже
  let inner = [comment(fillText(texts.pop(), { password: decodePassword() }))];
  for (const text of texts.reverse()) {
    const block = document.createElement('div');
    block.className = 'trail';
    block.append(...inner);
    inner = [comment(text), block];
  }
  document.body.prepend(...inner);
  trail = inner;
}

const decodePassword = () => String.fromCodePoint(
  ...FINAL_PASSWORD_CODES.map((code, i) => code ^ ((SALT + i * STEP) & 0xff)),
);

// ---------- Пароль ----------

async function sha256(text) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function onSubmit(event) {
  event.preventDefault();
  if (state.hack !== 'off') return;
  const form = event.currentTarget;
  const value = form.querySelector('input').value.trim().toLowerCase();
  if (!value) {
    wrong(form, TEXT.empty, 'final:empty');
    return;
  }
  if (!crypto.subtle) { // только https и localhost
    console.error('crypto.subtle недоступен: открой игру по https или с localhost');
    wrong(form, TEXT.insecure, null);
    return;
  }
  const mine = run;
  const ok = (await sha256(value)) === FINAL_PASSWORD_HASH;
  if (mine !== run || state.hack !== 'off') return; // пока считали — прыгнули
  if (!ok) {
    wrong(form, pick(TEXT.wrong), 'final:wrong');
    return;
  }
  play('confirm');
  hint = '';
  emit('final:password');
}

function wrong(form, text, event) {
  hint = text;
  el.querySelector('.final-error').textContent = text;
  form.querySelector('input').setAttribute('aria-invalid', 'true');
  shake(el.querySelector('.final-box'), 6, T.shake);
  play('error');
  if (event) emit(event);
}

// Коды и хеш — от одного пароля (иначе дорожка подскажет не тот пароль)
async function checkPassword() {
  if (!crypto.subtle) return;
  if ((await sha256(decodePassword())) !== FINAL_PASSWORD_HASH) {
    console.error('FINAL_PASSWORD_CODES и FINAL_PASSWORD_HASH в secrets.js — от разных паролей. '
      + 'Пересобери их: node tools/final-password.mjs "пароль"');
  }
}

// ---------- «ФИНАЛЬНЫЙ ВЗЛОМ» ----------

// Сцена: поле гаснет, заголовок глитчем становится «ФИНАЛЬНЫЙ ВЗЛОМ», полоса, Сэнди вычисляет — и за заслон.
// Вкладки заморожены до конца: дальше интерфейс проваливается (blackwall.js)
async function playHack() {
  state.panel = true;
  state.hack = 'running';
  render();
  refresh();
  freezeTabs(true);
  compute(T.title + T.bar + T.hold, { glitch: true });
  play('error');
  const title = el.querySelector('.final-title');
  title.dataset.text = TEXT.breach;
  glitch(title, T.title);
  decryptText(title, TEXT.breach, T.title);
  await wait(T.title);

  const fill = el.querySelector('.final-fill');
  const step = el.querySelector('.final-step');
  fill.style.transform = 'scaleX(1)';
  animate(fill, { transform: ['scaleX(0)', 'scaleX(1)'] }, { duration: T.bar, easing: 'cubic-bezier(.4, 0, .8, .6)' });
  const part = T.bar / TEXT.steps.length;
  for (const text of TEXT.steps) {
    play('key');
    decryptText(step, text, Math.min(400, part * 0.6));
    await wait(part);
  }
  await wait(T.hold);
  state.hack = 'done';
  emit('final:cracked');
}
