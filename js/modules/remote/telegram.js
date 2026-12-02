// Телеграм на столе сеснея (глава 3). Свой вид мессенджера, без логотипов. Всё бутафория.
// Экраны: «Вы не вошли» → номер (сверяется с конфигом доксер-телефона) → код из перехваченной SMS (modules/phone.js) →
// секретный аккаунт. Переписки — data/chats.js; пока история не восстановлена из кэша — «История очищена».
// Подписи — remoteTexts.telegram в story.js, тайминги — TG_TIMING в remote-config.js.

import { emit } from '../../bus.js';
import { wait } from '../../clock.js';
import { CHATS, getChat, KEY_CHAT } from '../../data/chats.js';
import { BROKEN } from '../../data/notes.js';
import { decryptText, shake } from '../../effects.js';
import { TG_TIMING as T } from '../../remote-config.js';
import { compute } from '../../sandy.js';
import { createSmear } from '../../smear.js';
import { play } from '../../sound.js';
import { remoteTexts } from '../../story.js';
import { fillText } from '../../text.js';
import { hasFile, sendToDecrypt } from '../decrypt.js';
import {
  dropToast, lastCode, phoneNumber, requestSms,
} from '../phone.js';
import { render as renderWin, state } from './core.js';
import { icon } from './icons.js';

const TEXT = remoteTexts.telegram;
const TONES = 4; // цветов у аватарок чатов

// Введённое живёт до перезагрузки (и пока окно закрыто)
const emptyForm = () => ({
  phone: '', phoneHint: '', phoneNote: '', code: '', codeHint: '', codeNote: '',
});
const form = emptyForm();
const scrolls = new Map(); // чат → где его пролистали
const restored = new Set(); // чаты, которые идущая сцена уже восстановила
let restoring = false;

export function resetTelegram() {
  Object.assign(form, emptyForm());
  scrolls.clear();
  restored.clear();
  restoring = false;
}

export const telegramApp = {
  icon: 'telegram',
  title: () => TEXT.title,
  size: ({ w, h }) => ({ w: Math.min(880, w - 40), h: Math.min(560, h - 30) }),
  render(body) {
    if (state.tg === 'in') renderMessenger(body);
    else renderGate(body);
  },
};

const winEl = () => document.querySelector('.rw[data-app="telegram"]');
const isRestored = (id) => state.history === 'restored' || restored.has(id);
const digitsOf = (text) => text.replace(/\D/g, '');

// +7 955…, 8 955…, 955… — всё один номер
function normalizePhone(text) {
  const digits = digitsOf(text);
  if (digits.length === 11 && digits[0] === '8') return `7${digits.slice(1)}`;
  if (digits.length === 10) return `7${digits}`;
  return digits;
}

// ---------- Вход ----------

function renderGate(body) {
  body.innerHTML = `
    <div class="tg">
      <div class="tg-logo">${icon('telegram')}</div>
      <div class="tg-box"></div>
    </div>`;
  const box = body.querySelector('.tg-box');
  if (state.tg === 'out') renderOut(box);
  else if (state.tg === 'phone') renderPhone(box);
  else renderCode(box);
}

function renderOut(box) {
  box.innerHTML = `
    <p class="tg-title">${TEXT.out.title}</p>
    <p class="tg-text">${TEXT.out.text}</p>
    <button class="rd-action is-accent tg-main" type="button" data-action="login">${TEXT.out.login}</button>`;
  box.querySelector('button').addEventListener('click', () => {
    play('key');
    state.tg = 'phone';
    renderWin('telegram');
    winEl()?.querySelector('#tg-phone')?.focus();
    emit('tg:login');
  });
}

// Поле, подсказка под ним (ошибка) и заметка под кнопкой
function createForm(box, { title, text, input, button, hint, note }) {
  box.innerHTML = `
    <form class="tg-form" novalidate autocomplete="off">
      <p class="tg-title">${title}</p>
      <p class="tg-text"></p>
      <input class="input tg-input">
      <p class="field-error tg-hint" aria-live="polite"></p>
      <button class="rd-action is-accent tg-main" type="submit">${button.text}</button>
      <div class="tg-links"></div>
      <p class="tg-note" aria-live="polite"></p>
    </form>`;
  const formEl = box.querySelector('form');
  formEl.querySelector('.tg-text').textContent = text;
  const field = formEl.querySelector('input');
  Object.assign(field, input);
  field.spellcheck = false;
  field.setAttribute('aria-label', input.placeholder);
  field.setAttribute('aria-invalid', String(Boolean(hint)));
  formEl.querySelector('.tg-hint').textContent = hint;
  formEl.querySelector('.tg-note').textContent = note;
  formEl.querySelector('.tg-main').dataset.action = button.action;
  return formEl;
}

function renderPhone(box) {
  const formEl = createForm(box, {
    title: TEXT.phone.title,
    text: TEXT.phone.text,
    input: { id: 'tg-phone', type: 'tel', maxLength: 20, placeholder: TEXT.phone.placeholder, value: form.phone },
    button: { text: TEXT.phone.send, action: 'code' },
    hint: form.phoneHint,
    note: form.phoneNote,
  });
  formEl.querySelector('input').addEventListener('input', ({ target }) => {
    form.phone = target.value;
    clearHint(formEl, 'phoneHint');
  });
  formEl.addEventListener('submit', (event) => {
    event.preventDefault();
    requestCode();
  });
}

function renderCode(box) {
  const formEl = createForm(box, {
    title: TEXT.code.title,
    text: fillText(TEXT.code.text, { phone: phoneNumber() }),
    input: {
      id: 'tg-code', type: 'text', inputMode: 'numeric', maxLength: 5, placeholder: TEXT.code.placeholder, value: form.code,
    },
    button: { text: TEXT.code.send, action: 'signin' },
    hint: form.codeHint,
    note: form.codeNote,
  });
  formEl.querySelector('input').classList.add('is-code');
  formEl.querySelector('input').addEventListener('input', ({ target }) => {
    form.code = target.value;
    clearHint(formEl, 'codeHint');
  });
  formEl.addEventListener('submit', (event) => {
    event.preventDefault();
    signIn();
  });
  const links = formEl.querySelector('.tg-links');
  addLink(links, TEXT.code.resend, 'resend', () => sendCode('code'));
  addLink(links, TEXT.code.back, 'back', () => {
    play('key');
    state.tg = 'phone';
    form.phoneNote = '';
    renderWin('telegram');
  });
}

function addLink(parent, text, action, onClick) {
  const button = addText(parent, 'button', 'tg-link', text);
  button.type = 'button';
  button.dataset.action = action;
  button.addEventListener('click', onClick);
}

function clearHint(formEl, key) {
  if (!form[key]) return;
  form[key] = '';
  formEl.querySelector('.tg-hint').textContent = '';
  formEl.querySelector('input').setAttribute('aria-invalid', 'false');
}

// Ошибка под полем: окно перерисовано, трясём уже новую форму
function fail(key, text) {
  form[key] = text;
  renderWin('telegram');
  const formEl = winEl()?.querySelector('.tg-form');
  if (formEl) shake(formEl, 4, T.shake);
  play('error');
}

// «Получить код»: номер сверяется мягко — только цифры, +7 и 8 — одно и то же
function requestCode() {
  const digits = normalizePhone(form.phone);
  form.phoneNote = '';
  if (!digits) {
    fail('phoneHint', TEXT.phone.empty);
    return;
  }
  if (digits !== normalizePhone(phoneNumber())) {
    fail('phoneHint', TEXT.phone.wrong);
    emit('tg:phone:wrong');
    return;
  }
  sendCode('phone');
}

// from — с какого экрана: с экрана кода это «Отправить ещё раз»
function sendCode(from) {
  play('key');
  if (requestSms() === 'lost') {
    // Без переадресации код ушёл на настоящий телефон сеснея
    form[from === 'phone' ? 'phoneNote' : 'codeNote'] = TEXT.lost;
    renderWin('telegram');
    emit('tg:code:lost');
    return;
  }
  form.code = '';
  form.codeHint = '';
  form.codeNote = from === 'code' ? TEXT.code.resent : '';
  state.tg = 'code';
  renderWin('telegram');
  winEl()?.querySelector('#tg-code')?.focus();
  emit('tg:code:sent');
}

function signIn() {
  const code = digitsOf(form.code);
  if (!code) {
    fail('codeHint', TEXT.code.empty);
    return;
  }
  if (code !== lastCode()) {
    fail('codeHint', TEXT.code.wrong);
    emit('tg:code:wrong');
    return;
  }
  play('confirm');
  dropToast();
  state.tg = 'in';
  state.chat = null;
  renderWin('telegram');
  emit('tg:signed');
}

// ---------- Мессенджер ----------

function renderMessenger(body) {
  body.innerHTML = `
    <div class="tgm">
      <aside class="tgm-side">
        <header class="tgm-me">
          <span class="tgm-ava is-me"></span>
          <span class="tgm-me-text">
            <span class="tgm-me-name"></span>
            <span class="tgm-me-status glitch-soft"></span>
          </span>
        </header>
        <div class="tgm-search" aria-hidden="true">${icon('search')}<span>${TEXT.search}</span></div>
        <nav class="tgm-list" aria-label="${TEXT.chats}"></nav>
      </aside>
      <section class="tgm-chat"></section>
    </div>`;
  const root = body.querySelector('.tgm');
  root.classList.toggle('is-restoring', restoring);
  root.inert = restoring;
  root.querySelector('.tgm-ava.is-me').textContent = TEXT.me.letter;
  root.querySelector('.tgm-me-name').textContent = TEXT.me.name;
  const status = root.querySelector('.tgm-me-status');
  status.textContent = TEXT.me.status;
  status.dataset.text = TEXT.me.status;

  const list = root.querySelector('.tgm-list');
  CHATS.forEach((chat, i) => list.append(createItem(chat, i)));
  fillChat(root.querySelector('.tgm-chat'));
}

const toneOf = (id) => Math.max(0, CHATS.findIndex((chat) => chat.id === id)) % TONES;

function createItem(chat, i) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = `tgm-item ${chat.id === state.chat ? 'is-active' : ''}`;
  button.dataset.chat = chat.id;
  button.innerHTML = `
    <span class="tgm-ava" data-tone="${i % TONES}"></span>
    <span class="tgm-item-main">
      <span class="tgm-item-top"><span class="tgm-item-title"></span><span class="tgm-item-time"></span></span>
      <span class="tgm-item-preview"></span>
    </span>`;
  button.querySelector('.tgm-ava').textContent = chat.avatarLetter;
  button.querySelector('.tgm-item-title').textContent = chat.title;
  const last = chat.messages.at(-1);
  const preview = button.querySelector('.tgm-item-preview');
  if (isRestored(chat.id) && last) {
    button.querySelector('.tgm-item-time').textContent = shortDate(last.date);
    preview.textContent = previewOf(last);
  } else {
    preview.textContent = TEXT.cleared;
    preview.classList.add('is-cleared');
  }
  button.addEventListener('click', () => openChat(chat.id));
  return button;
}

function previewOf(message) {
  const text = message.broken ? TEXT.unrestored : message.text.replaceAll(BROKEN, '▓▓');
  return message.from === 'me' ? `${TEXT.you} ${text}` : text;
}

function fillChat(pane) {
  const chat = getChat(state.chat);
  if (!chat) {
    addText(pane, 'p', 'tgm-pick', TEXT.pick);
    return;
  }
  pane.innerHTML = `
    <header class="tgm-head">
      <span class="tgm-ava"></span>
      <span class="tgm-head-text"><span class="tgm-head-title"></span><span class="tgm-head-sub">${TEXT.seen}</span></span>
    </header>
    <div class="tgm-msgs"></div>
    <footer class="tgm-input"><input class="input" type="text" disabled placeholder="${TEXT.input}" aria-label="${TEXT.input}"></footer>`;
  const ava = pane.querySelector('.tgm-ava');
  ava.textContent = chat.avatarLetter;
  ava.dataset.tone = toneOf(chat.id);
  pane.querySelector('.tgm-head-title').textContent = chat.title;

  const msgs = pane.querySelector('.tgm-msgs');
  if (!isRestored(chat.id)) {
    addText(msgs, 'p', 'tgm-cleared', TEXT.cleared);
    return;
  }
  let day = null;
  for (const message of chat.messages) {
    const date = message.date.slice(0, 10);
    if (date !== day) {
      day = date;
      addText(msgs, 'p', 'tgm-day', dayLabel(message.date));
    }
    msgs.append(createMessage(message));
  }
  // Как в настоящем мессенджере: открылся внизу, а вернулась — там, где была. Чат с ключом — сразу на ключе
  const key = msgs.querySelector('.tgm-msg.is-key');
  const start = key ? key.offsetTop - (msgs.clientHeight - key.offsetHeight) / 2 : msgs.scrollHeight;
  msgs.scrollTop = scrolls.get(chat.id) ?? start;
  msgs.addEventListener('scroll', () => scrolls.set(chat.id, msgs.scrollTop), { passive: true });
}

function createMessage(message) {
  const el = document.createElement('div');
  el.className = `tgm-msg is-${message.from === 'me' ? 'me' : 'them'}`;
  el.dataset.id = message.id;
  if (message.broken) {
    // Всё сообщение не восстановилось
    el.classList.add('is-broken');
    el.append(createSmear(22));
    addText(el, 'span', 'tgm-lost', TEXT.unrestored);
    el.addEventListener('click', () => onBroken(el));
  } else if (message.key) {
    el.classList.add('is-key');
    addText(el, 'p', 'tgm-cipher', message.text);
    if (message.caption) fillParts(addText(el, 'p', 'tgm-text', ''), message.caption);
    const send = addText(el, 'button', 'rd-action is-accent tgm-send', '');
    send.type = 'button';
    send.dataset.action = 'send-key';
    send.innerHTML = `${icon('send')}<span></span>`;
    send.querySelector('span').textContent = hasFile('key') ? TEXT.sent : TEXT.send;
    send.addEventListener('click', () => sendToDecrypt('key'));
  } else {
    fillParts(addText(el, 'p', 'tgm-text', ''), message.text);
  }
  addText(el, 'span', 'tgm-time', message.date.slice(11, 16));
  return el;
}

// Текст с удалёнными кусками: [[BROKEN]] — красная глитч-плашка
function fillParts(p, text) {
  text.split(BROKEN).forEach((part, i) => {
    if (i > 0) {
      const broken = addText(p, 'span', 'tgm-broken glitch-soft', TEXT.broken);
      broken.dataset.text = TEXT.broken;
      broken.addEventListener('click', () => onBroken(broken));
    }
    if (part) addText(p, 'span', 'tgm-part', part);
  });
}

function onBroken(el) {
  play('error');
  shake(el, 3, T.shake);
  emit('tg:broken');
}

function openChat(id) {
  if (restoring) return;
  if (id === state.chat) { // уже открыт: не перерисовываем, но шаг, который ждёт ключ, не должен застрять
    if (id === KEY_CHAT && isRestored(id)) emit('tg:key:seen');
    return;
  }
  play('key');
  state.chat = id;
  renderWin('telegram');
  emit('tg:chat', { id, title: getChat(id)?.title });
  if (id === KEY_CHAT && isRestored(id)) emit('tg:key:seen');
}

// «2024-11-02T23:31:00» → «2 ноября»
const DAY = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long' });
const dayLabel = (date) => DAY.format(new Date(`${date.slice(0, 10)}T12:00:00`)); // полдень: без сдвига поясов
const shortDate = (date) => `${date.slice(8, 10)}.${date.slice(5, 7)}`;

// ---------- Восстановление истории ----------

// Сцена (её обёртку — стол на экране, заморозку — делает desk.js): чаты по очереди открываются,
// превью и видимые сообщения проявляются расшифровкой. В конце чат не выбран — найти ключ предстоит самой
export async function playRestore() {
  restoring = true;
  restored.clear();
  scrolls.clear();
  state.history = 'cleared';
  state.chat = null;
  renderWin('telegram');
  compute(T.restoreStart + T.restoreChat * CHATS.length + T.restoreEnd);
  await wait(T.restoreStart);

  for (const chat of CHATS) {
    restored.add(chat.id);
    state.chat = chat.id;
    renderWin('telegram');
    revealChat(chat.id);
    play('key');
    await wait(T.restoreChat);
  }

  state.history = 'restored';
  state.chat = null;
  restoring = false;
  restored.clear();
  scrolls.clear(); // пролистанное во время сцены не считается
  renderWin('telegram');
  play('confirm');
  await wait(T.restoreEnd);
}

// Расшифровываются только видимые строки: остальных всё равно не видно
function revealChat(id) {
  const win = winEl();
  if (!win) return;
  const preview = win.querySelector(`.tgm-item[data-chat="${id}"] .tgm-item-preview`);
  if (preview) decryptText(preview, preview.textContent, T.restoreDecrypt);
  const msgs = win.querySelector('.tgm-msgs');
  if (!msgs) return;
  const box = msgs.getBoundingClientRect();
  const rows = [...msgs.querySelectorAll('.tgm-part, .tgm-cipher, .tgm-time, .tgm-day, .tgm-lost')].filter((el) => {
    const rect = el.getBoundingClientRect();
    return rect.bottom > box.top && rect.top < box.bottom;
  });
  rows.forEach((el, i) => decryptText(el, el.textContent, T.restoreDecrypt + i * T.restoreStagger));
}

function addText(parent, tag, className, text) {
  const el = document.createElement(tag);
  el.className = className;
  el.textContent = text;
  parent.append(el);
  return el;
}
