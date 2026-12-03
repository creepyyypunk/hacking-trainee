// Телеграм на столе сеснея (глава 3). Свой вид мессенджера, без логотипов. Всё бутафория.
// Экраны: «Вы не вошли» → номер (сверяется с конфигом доксер-телефона) → код из перехваченной SMS (modules/phone.js) →
// секретный аккаунт. Переписки — data/chats.js; пока история не восстановлена из кэша — «История очищена».
// Часть 2: сверху списка — чаты атаки (modules/girls.js): девочки, бот, вторые аккаунты; уведомления о новых
// сообщениях справа снизу (на столе или поверх главного экрана — решает desk.js); «Выбрать» → экспорт переписок вторых
// аккаунтов в export.json («Загрузки»).
// Подписи — remoteTexts.telegram в story.js, тайминги — TG_TIMING и GIRLS_TIMING в remote-config.js.

import { emit } from '../../bus.js';
import { after, animate, wait } from '../../clock.js';
import { CHATS, getChat as getOldChat, KEY_CHAT } from '../../data/chats.js';
import { GIRLS } from '../../data/girls.js';
import { BROKEN } from '../../data/notes.js';
import { decryptText, shake } from '../../effects.js';
import { GIRLS_TIMING as G, TG_TIMING as T } from '../../remote-config.js';
import { compute } from '../../sandy.js';
import { createSmear } from '../../smear.js';
import { play } from '../../sound.js';
import { remoteTexts } from '../../story.js';
import { fillText } from '../../text.js';
import { hasFile, sendToDecrypt } from '../decrypt.js';
import {
  ALT_CHATS, canExport, draftFor, getChat as getAttackChat, hasBot, listChats, markRead, sendLink, setExported,
} from '../girls.js';
import {
  dropToast, lastCode, phoneNumber, requestSms,
} from '../phone.js';
import {
  openApp, render as renderWin, state,
} from './core.js';
import { icon } from './icons.js';

const TEXT = remoteTexts.telegram;
const TONES = 4; // цветов у аватарок чатов
// Переписки длинные: рисуем последние CHUNK сообщений, более ранние — порциями, когда до верха осталось LOAD_AHEAD px
const CHUNK = 50;
const LOAD_AHEAD = 400;

// Введённое живёт до перезагрузки (и пока окно закрыто)
const emptyForm = () => ({
  phone: '', phoneHint: '', phoneNote: '', code: '', codeHint: '', codeNote: '',
});
const form = emptyForm();
const scrolls = new Map(); // старый чат → { fromBottom, count }: где пролистали (px от низа) и сколько последних сообщений нарисовано
const restored = new Set(); // чаты, которые идущая сцена уже восстановила
let restoring = false;
let keySeen = false;        // сообщение с ключом уже увидели (tg:key:seen — один раз за открытие чата)
let keyTimer = null;        // ключ в средней полосе чата: через T.keyHold — «увидели» (checkKey)
// Глава 3, часть 2: выбор чатов для экспорта
let picking = null;    // null — режим выключен; иначе Set отмеченных чатов
let pickHint = '';
let exporting = false; // идёт экспорт выбранных
let toasts = [];       // уведомления о сообщениях: { el, stop }
const drafts = new Map(); // чат девочки → набранное в поле ввода (и где стоял курсор): { text, caret }

export function resetTelegram() {
  Object.assign(form, emptyForm());
  scrolls.clear();
  restored.clear();
  restoring = false;
  keySeen = false;
  stopKeyTimer();
  picking = null;
  pickHint = '';
  exporting = false;
  toasts.forEach(({ el, stop }) => {
    stop();
    el.remove();
  });
  toasts = [];
  document.querySelectorAll('.tg-toasts').forEach((box) => box.remove());
  drafts.clear();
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
const isRestored = (id) => state.history === 'restored' || restored.has(id) || Boolean(getAttackChat(id));
// Чаты атаки (girls.js) — свои, остальные — из data/chats
const chatOf = (id) => getAttackChat(id) ?? getOldChat(id);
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
  root.classList.toggle('is-picking', Boolean(picking));
  root.inert = restoring || exporting;
  root.querySelector('.tgm-ava.is-me').textContent = TEXT.me.letter;
  root.querySelector('.tgm-me-name').textContent = TEXT.me.name;
  const status = root.querySelector('.tgm-me-status');
  status.textContent = TEXT.me.status;
  status.dataset.text = TEXT.me.status;
  addPickButton(root.querySelector('.tgm-me'));

  // Свежие чаты атаки — наверху, под ними старые переписки
  const list = root.querySelector('.tgm-list');
  listChats().forEach((chat) => list.append(createItem(chat, toneOf(chat))));
  CHATS.forEach((chat) => list.append(createItem(chat, toneOf(chat))));
  if (picking) root.querySelector('.tgm-side').append(createExportBar());
  fillChat(root.querySelector('.tgm-chat'));
}

// Цвет аватарки: старые чаты — по порядку, девочки — по своему номеру; бот и удалённые — свои
function toneOf(chat) {
  if (chat.gone) return 'gone';
  if (chat.kind === 'bot') return 'bot';
  if (chat.girl) return String(GIRLS.findIndex(({ id }) => id === chat.girl) % TONES);
  return String(Math.max(0, CHATS.findIndex((item) => item.id === chat.id)) % TONES);
}

function fillAva(ava, chat, tone) {
  ava.dataset.tone = tone;
  if (chat.kind === 'bot') ava.innerHTML = icon('bot');
  else ava.textContent = chat.avatarLetter ?? chat.letter ?? '';
}

function createItem(chat, tone) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = `tgm-item ${chat.id === state.chat && !picking ? 'is-active' : ''} ${chat.gone ? 'is-gone' : ''}`;
  button.dataset.chat = chat.id;
  button.dataset.kind = chat.kind ?? 'old';
  button.innerHTML = `
    <span class="tgm-check" aria-hidden="true"></span>
    <span class="tgm-ava"></span>
    <span class="tgm-item-main">
      <span class="tgm-item-top"><span class="tgm-item-title"></span><span class="tgm-item-time"></span></span>
      <span class="tgm-item-bottom"><span class="tgm-item-preview"></span><span class="tgm-badge" hidden></span></span>
    </span>`;
  fillAva(button.querySelector('.tgm-ava'), chat, tone);
  const title = button.querySelector('.tgm-item-title');
  title.textContent = chat.title;
  if (chat.gone) {
    title.classList.add('glitch-soft');
    title.dataset.text = chat.title;
  }
  const last = chat.messages.at(-1);
  const preview = button.querySelector('.tgm-item-preview');
  if (isRestored(chat.id) && last) {
    button.querySelector('.tgm-item-time').textContent = chat.kind ? last.date.slice(11, 16) : shortDate(last.date);
    preview.textContent = previewOf(last);
  } else {
    preview.textContent = TEXT.cleared;
    preview.classList.add('is-cleared');
  }
  const badge = button.querySelector('.tgm-badge');
  if (chat.unread) {
    badge.hidden = false;
    badge.textContent = String(chat.unread);
  }
  if (picking) {
    button.setAttribute('aria-pressed', String(picking.has(chat.id)));
    button.classList.toggle('is-picked', picking.has(chat.id));
  }
  button.addEventListener('click', () => (picking ? togglePick(chat.id) : openChat(chat.id)));
  return button;
}

function previewOf(message) {
  if (message.service) return message.text;
  let text;
  if (message.broken) text = TEXT.unrestored;
  else if (message.key) text = [message.note, message.text].filter(Boolean).join(' ');
  else text = (message.text || TEXT.media.labels[message.media?.type] || '').replaceAll(BROKEN, '▓▓');
  return message.from === 'me' ? `${TEXT.you} ${text}` : text;
}

// Подпись под именем в шапке чата
function subOf(chat) {
  if (chat.gone) return TEXT.attack.goneSub;
  if (chat.kind === 'bot') return TEXT.attack.botSub;
  if (chat.kind) return TEXT.attack.online;
  return TEXT.seen;
}

function fillChat(pane) {
  const chat = chatOf(state.chat);
  if (!chat || picking) {
    addText(pane, 'p', 'tgm-pick', picking ? TEXT.attack.pickHelp : TEXT.pick);
    return;
  }
  pane.innerHTML = `
    <header class="tgm-head">
      <span class="tgm-ava"></span>
      <span class="tgm-head-text"><span class="tgm-head-title"></span><span class="tgm-head-sub"></span></span>
    </header>
    <div class="tgm-msgs"></div>
    <footer class="tgm-input"></footer>`;
  fillAva(pane.querySelector('.tgm-ava'), chat, toneOf(chat));
  const title = pane.querySelector('.tgm-head-title');
  title.textContent = chat.title;
  if (chat.gone) {
    title.classList.add('glitch-soft');
    title.dataset.text = chat.title;
  }
  pane.querySelector('.tgm-head-sub').textContent = subOf(chat);
  fillFooter(pane.querySelector('.tgm-input'), chat);

  const msgs = pane.querySelector('.tgm-msgs');
  if (!isRestored(chat.id)) {
    addText(msgs, 'p', 'tgm-cleared', TEXT.cleared);
    return;
  }
  // Как в обычном мессенджере: чат открывается внизу, на последних сообщениях. Рисуем последние CHUNK, более ранние —
  // порциями при прокрутке вверх, без прыжка. Вернулась — там, где была (позиция считается от низа), со всем, что уже
  // подгрузилось. Чаты атаки — всегда внизу: там новые сообщения. state.at === 'key' (прыжок на шаг) — сразу на ключе
  const total = chat.messages.length;
  const saved = chat.kind ? null : scrolls.get(chat.id);
  let start = Math.max(0, total - (saved?.count ?? CHUNK)); // первое нарисованное сообщение
  const keyIndex = state.at === 'key' && chat.id === KEY_CHAT && msgs.clientHeight > 0
    ? chat.messages.findIndex((message) => message.key) : -1;
  if (keyIndex >= 0) start = Math.min(start, Math.max(0, keyIndex - 5));
  msgs.append(renderRange(chat, start, total));
  const key = keyIndex >= 0 ? msgs.querySelector('.tgm-msg.is-key') : null;
  if (key) {
    msgs.scrollTop = key.offsetTop - (msgs.clientHeight - key.offsetHeight) / 2;
    state.at = null;
  } else {
    msgs.scrollTop = saved ? msgs.scrollHeight - saved.fromBottom : msgs.scrollHeight;
  }
  const remember = () => {
    if (!chat.kind) scrolls.set(chat.id, { fromBottom: msgs.scrollHeight - msgs.scrollTop, count: total - start });
  };
  remember();
  msgs.addEventListener('scroll', () => {
    if (start > 0 && msgs.scrollTop < LOAD_AHEAD) {
      const from = Math.max(0, start - CHUNK);
      prependMessages(msgs, chat, from, start);
      start = from;
    }
    remember();
    checkKey();
  }, { passive: true });
  checkKey();
}

// Сообщения с from по to (не включая) с разделителями дней; первое — всегда со своим днём
function renderRange(chat, from, to) {
  let day = null;
  const part = document.createDocumentFragment();
  for (const message of chat.messages.slice(from, to)) {
    const date = message.date.slice(0, 10);
    if (date !== day) {
      day = date;
      addText(part, 'p', 'tgm-day', dayLabel(message.date));
    }
    part.append(createMessage(message));
  }
  return part;
}

// Более ранние сообщения — в начало ленты. Видимое не прыгает: прокрутка сдвигается ровно на высоту добавленного
// (встроенная «якорная» прокрутка браузера в .tgm-msgs выключена, иначе сдвиг был бы двойным)
function prependMessages(msgs, chat, from, to) {
  const height = msgs.scrollHeight;
  // Разделитель дня у прежнего первого сообщения лишний, если добавленные кончаются тем же днём
  const first = msgs.firstElementChild;
  if (first?.classList.contains('tgm-day') && chat.messages[to - 1].date.slice(0, 10) === chat.messages[to].date.slice(0, 10)) {
    first.remove();
  }
  msgs.prepend(renderRange(chat, from, to));
  msgs.scrollTop += msgs.scrollHeight - height;
}

// Ключ нашла, когда его пузырь по-настоящему в поле зрения: центр — в средней полосе видимой области чата
// (T.keyBand, 35–65% высоты) и держится там T.keyHold. У края или за краем — молчим. Зовётся при прокрутке
// и отрисовке; таймер — через clock.js, по его концу положение проверяется ещё раз
function keyInView() {
  if (keySeen || restoring || state.chat !== KEY_CHAT) return false;
  const msgs = winEl()?.querySelector('.tgm-msgs');
  const key = msgs?.querySelector('.tgm-msg.is-key');
  if (!key || !msgs.clientHeight) return false;
  const box = msgs.getBoundingClientRect();
  const rect = key.getBoundingClientRect();
  const center = (rect.top + rect.height / 2 - box.top) / box.height;
  return center >= T.keyBand[0] && center <= T.keyBand[1];
}

function checkKey() {
  if (!keyInView()) {
    stopKeyTimer();
    return;
  }
  keyTimer ??= after(T.keyHold, () => {
    keyTimer = null;
    if (!keyInView()) return;
    keySeen = true;
    emit('tg:key:seen');
  });
}

function stopKeyTimer() {
  keyTimer?.();
  keyTimer = null;
}

// Внизу чата: поле (неактивное), «аккаунт удалён» или — девочке, когда бот готов, — живое поле:
// «Отправить ссылку на бота» вставляет туда готовое сообщение от лица сеснея, его можно переписать и отправить
function fillFooter(footer, chat) {
  if (chat.gone) {
    addText(footer, 'p', 'tgm-input-note', TEXT.attack.goneInput);
    return;
  }
  if (chat.kind === 'girl' && chat.status === 'new' && hasBot()) {
    fillCompose(footer, chat);
    return;
  }
  footer.innerHTML = `<input class="input" type="text" disabled placeholder="${TEXT.input}" aria-label="${TEXT.input}">`;
}

function fillCompose(footer, chat) {
  footer.classList.add('is-compose');
  footer.innerHTML = `
    <button class="rd-action is-accent tgm-link-btn" id="tg-send-link" type="button" data-action="send-link">${icon('bot')}<span></span></button>
    <form class="tgm-compose" novalidate autocomplete="off">
      <input class="input" id="tg-msg" type="text" maxlength="300" spellcheck="false" autocomplete="off">
      <button class="tgm-send-btn" id="tg-send" type="submit">${icon('send')}</button>
    </form>`;
  footer.querySelector('#tg-send-link span').textContent = TEXT.attack.sendLink;
  const input = footer.querySelector('#tg-msg');
  const send = footer.querySelector('#tg-send');
  input.placeholder = TEXT.input;
  input.setAttribute('aria-label', TEXT.input);
  send.setAttribute('aria-label', TEXT.attack.send);
  send.title = TEXT.attack.send;
  // Перерисовка (пришёл чей-то ответ) не теряет набранное и место курсора: core.render вернёт фокус по id
  const draft = drafts.get(chat.id);
  if (draft) {
    input.value = draft.text;
    input.setSelectionRange(draft.caret, draft.caret);
  }
  const remember = () => drafts.set(chat.id, { text: input.value, caret: input.selectionStart ?? input.value.length });
  input.addEventListener('input', remember);
  input.addEventListener('keyup', remember);
  input.addEventListener('pointerup', remember);

  footer.querySelector('#tg-send-link').addEventListener('click', () => {
    play('key');
    input.value = draftFor(chat.girl);
    input.focus();
    input.setSelectionRange(input.value.length, input.value.length);
    remember();
    emit('tg:draft', { name: chat.title });
  });
  footer.querySelector('form').addEventListener('submit', (event) => {
    event.preventDefault();
    const result = sendLink(chat.girl, input.value);
    if (result === 'ok') {
      play('key');
      drafts.delete(chat.id);
      return;
    }
    play('error');
    shake(footer.querySelector('form'), 4, T.shake);
    emit(`tg:link:${result}`, { name: chat.title });
  });
}

function createMessage(message) {
  if (message.service) {
    const el = document.createElement('p');
    el.className = 'tgm-service';
    el.textContent = message.text;
    return el;
  }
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
    // Шифр и приписка в той же строке (tail: «— от папки»); необязательные строки над ним (note) и под ним (caption)
    el.classList.add('is-key');
    if (message.note) fillParts(addText(el, 'p', 'tgm-text', ''), message.note);
    const line = addText(el, 'p', 'tgm-key-line', '');
    addText(line, 'span', 'tgm-cipher', message.text);
    if (message.tail) addText(line, 'span', 'tgm-part tgm-key-tail', ` ${message.tail}`);
    if (message.caption) fillParts(addText(el, 'p', 'tgm-text', ''), message.caption);
    const send = addText(el, 'button', 'rd-action is-accent tgm-send', '');
    send.type = 'button';
    send.dataset.action = 'send-key';
    send.innerHTML = `${icon('send')}<span></span>`;
    send.querySelector('span').textContent = hasFile('key') ? TEXT.sent : TEXT.send;
    send.addEventListener('click', () => sendToDecrypt('key'));
  } else if (message.link) {
    // Текст сеснея, ссылка в нём — мятная
    const p = addText(el, 'p', 'tgm-text', '');
    const at = message.text.toLowerCase().indexOf(message.link.toLowerCase());
    if (at < 0) {
      p.textContent = message.text;
    } else {
      p.append(message.text.slice(0, at));
      addText(p, 'span', 'tgm-link', message.text.slice(at, at + message.link.length));
      p.append(message.text.slice(at + message.link.length));
    }
  } else {
    if (message.media) {
      el.classList.add('has-media');
      // Стикер и кружок без подписи — без пузыря, как в настоящем мессенджере
      if (!message.text && ['sticker', 'videonote'].includes(message.media.type)) el.classList.add('is-bare');
      el.append(createMedia(message.media, Number(message.id) || 1));
    }
    if (message.text) fillParts(addText(el, 'p', 'tgm-text', ''), message.text);
  }
  addText(el, 'span', 'tgm-time', message.date.slice(11, 16));
  return el;
}

// ---------- Медиа ----------

const MEDIA_ICON = {
  photo: 'image', video: 'video', videonote: 'video', sticker: 'sticker',
};
const WAVE_BARS = 28;
const duration = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
// Псевдослучайное 0…1 от номера сообщения: волна у голосового одна и та же при каждой перерисовке
const noise = (seed, i) => {
  const x = Math.sin(seed * 12.9898 + i * 78.233) * 43758.5453;
  return x - Math.floor(x);
};

// Без src — заглушка: кэш медиа не вытянул (серый блок, волна, кружок или квадратик с лёгким глитчем).
// Клик — Сэнди (tg:media). С src — настоящий файл из assets/chats/
function createMedia(media, seed) {
  if (media.src) return createRealMedia(media);
  const box = document.createElement('button');
  box.type = 'button';
  box.className = `tgm-media is-${media.type} is-lost`;
  box.style.setProperty('--glitch-delay', `${(seed * 0.73) % 5}s`); // глитчат не хором
  const label = TEXT.media.labels[media.type] ?? '';
  box.setAttribute('aria-label', `${label} · ${TEXT.media.lost}`);
  if (media.type === 'voice') {
    box.innerHTML = `<span class="tgm-voice-play">${icon('play')}</span><span class="tgm-wave"></span><span class="tgm-media-dur"></span>`;
    const wave = box.querySelector('.tgm-wave');
    for (let i = 0; i < WAVE_BARS; i++) {
      const bar = document.createElement('i');
      bar.style.height = `${18 + Math.round(noise(seed, i) * 82)}%`;
      wave.append(bar);
    }
  } else {
    box.innerHTML = `<span class="tgm-media-pic">${icon(MEDIA_ICON[media.type] ?? 'image')}<span class="tgm-media-dur"></span></span>`;
  }
  box.querySelector('.tgm-media-dur').textContent = media.duration ? duration(media.duration) : '';
  addText(box, 'span', 'tgm-media-cap', TEXT.media.lost);
  box.addEventListener('click', () => {
    play('error');
    shake(box, 3, T.shake);
    emit('tg:media');
  });
  return box;
}

function createRealMedia(media) {
  const wrap = document.createElement('div');
  wrap.className = `tgm-media is-${media.type} is-real`;
  let el;
  if (media.type === 'photo' || (media.type === 'sticker' && !/\.(webm|mp4)$/i.test(media.src))) {
    el = document.createElement('img');
    el.loading = 'lazy';
    el.decoding = 'async';
    el.alt = TEXT.media.labels[media.type];
  } else if (media.type === 'voice') {
    el = document.createElement('audio');
    el.controls = true;
    el.preload = 'none';
  } else {
    el = document.createElement('video');
    el.playsInline = true;
    el.preload = 'metadata';
    if (media.type === 'sticker') {
      el.autoplay = true;
      el.loop = true;
      el.muted = true;
    } else if (media.type === 'videonote') {
      el.addEventListener('click', () => (el.paused ? el.play() : el.pause()));
    } else {
      el.controls = true;
    }
  }
  el.src = media.src;
  wrap.append(el);
  return wrap;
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

export function openChat(id) {
  if (restoring) return;
  const chat = chatOf(id);
  if (id === state.chat) { // уже открыт: не перерисовываем, но шаг, который ждёт ключ, не должен застрять
    const msgs = winEl()?.querySelector('.tgm-msgs');
    if (id === KEY_CHAT && msgs) {
      keySeen = false;
      checkKey();
    }
    markRead(id);
    return;
  }
  play('key');
  state.chat = id;
  state.at = null;
  keySeen = false;
  stopKeyTimer();
  renderWin('telegram'); // ключ уже на экране (вернулась туда, где была) — tg:key:seen пошлёт сама отрисовка
  markRead(id);
  emit('tg:chat', { id, title: chat?.title, kind: chat?.kind ?? 'old' });
  // Чаты атаки: у Сэнди на каждый своё. Девочка и её второй аккаунт — реакция именно на неё (tg:open:girl:<id>),
  // а пока ей надо слать ссылку — подсказка про кнопку (tg:open:link)
  if (chat?.kind) emit(`tg:open:${openKind(chat)}`, { name: chat.title });
}

function openKind(chat) {
  if (chat.gone) return 'gone';
  if (chat.kind === 'bot') return 'bot';
  if (chat.kind === 'girl' && chat.status === 'new' && hasBot()) return 'link';
  return `${chat.kind}:${chat.girl}`;
}

// «2024-11-02T23:31:00» → «2 ноября»
const DAY = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long' });
const dayLabel = (date) => DAY.format(new Date(`${date.slice(0, 10)}T12:00:00`)); // полдень: без сдвига поясов
const shortDate = (date) => `${date.slice(8, 10)}.${date.slice(5, 7)}`;

// ---------- Экспорт выбранных чатов (глава 3, часть 2) ----------

// «Выбрать» в шапке — когда все написали со вторых аккаунтов и их переписки ещё не выгружены
function addPickButton(header) {
  if (!canExport() && !picking) return;
  const button = addText(header, 'button', 'rd-action tgm-tool', '');
  button.type = 'button';
  button.dataset.action = 'pick';
  button.textContent = picking ? TEXT.attack.cancel : TEXT.attack.pick;
  button.addEventListener('click', () => {
    play('key');
    picking = picking ? null : new Set();
    pickHint = '';
    renderWin('telegram');
    emit(picking ? 'tg:pick:on' : 'tg:pick:off');
  });
}

function togglePick(id) {
  play('key');
  if (picking.has(id)) picking.delete(id);
  else picking.add(id);
  pickHint = '';
  renderWin('telegram');
}

function createExportBar() {
  const bar = document.createElement('div');
  bar.className = 'tgm-export';
  bar.innerHTML = `
    <p class="tgm-export-count"></p>
    <p class="tgm-export-hint" aria-live="polite"></p>
    <div class="run-bar" hidden><div class="run-fill"></div></div>
    <button class="rd-action is-accent" id="tg-export" type="button">${icon('download')}<span></span></button>`;
  bar.querySelector('.tgm-export-count').textContent = fillText(TEXT.attack.picked, { count: picking.size });
  bar.querySelector('.tgm-export-hint').textContent = pickHint;
  const button = bar.querySelector('button');
  button.querySelector('span').textContent = exporting ? TEXT.attack.exporting : TEXT.attack.export;
  button.disabled = exporting;
  button.addEventListener('click', exportPicked);
  return bar;
}

// Нужны ровно чаты вторых аккаунтов: лишнее или не всё — Сэнди ругается
function exportPicked() {
  if (!picking || exporting) return;
  const picked = [...picking];
  let problem = null;
  if (!picked.length) problem = 'empty';
  else if (picked.some((id) => !ALT_CHATS.includes(id))) problem = 'extra';
  else if (picked.length < ALT_CHATS.length) problem = 'missing';
  if (problem) {
    pickHint = TEXT.attack.hints[problem];
    renderWin('telegram');
    const bar = winEl()?.querySelector('.tgm-export');
    if (bar) shake(bar, 4, T.shake);
    play('error');
    emit(`tg:export:${problem}`);
    return;
  }
  playExport();
}

async function playExport() {
  exporting = true;
  pickHint = '';
  renderWin('telegram');
  play('dot');
  const bar = winEl()?.querySelector('.tgm-export');
  const fill = bar?.querySelector('.run-fill');
  if (fill) {
    fill.parentElement.hidden = false;
    fill.style.transform = 'scaleX(1)';
    animate(fill, { transform: ['scaleX(0)', 'scaleX(1)'] }, { duration: G.exportMs, easing: 'linear' });
  }
  await wait(G.exportMs);
  exporting = false;
  picking = null;
  setExported(); // перерисует окно
  play('confirm');
  // Файл — в «Загрузках»: проводник открывается прямо там
  state.folder = 'downloads';
  openApp('explorer', { silent: true });
  const row = document.querySelector('.rw[data-app="explorer"] .fx-item[data-id="export"]');
  const mint = (alpha) => `rgb(124 224 195 / ${alpha})`;
  if (row) animate(row, { backgroundColor: [mint(0.3), mint(0)] }, { duration: 1400, easing: 'ease-out' });
  emit('tg:exported');
}

// ---------- Уведомления о сообщениях ----------

// Пришло сообщение (girls.js шлёт tg:incoming, desk.js решает где): справа снизу — на столе над панелью задач
// (onDesk) или поверх главного экрана. Аватар-буква, ник, начало сообщения; гаснет само. Клик — open (стол и этот чат)
export function showToast({
  chat, title, nick, letter, text,
}, { host, onDesk, open }) {
  if (!host) return;
  const box = host.querySelector(':scope > .tg-toasts') ?? addText(host, 'div', `tg-toasts ${onDesk ? '' : 'is-tool'}`, '');
  const el = document.createElement('button');
  el.type = 'button';
  el.className = 'tg-toast';
  el.dataset.chat = chat;
  el.innerHTML = `
    <span class="tgm-ava"></span>
    <span class="tg-toast-main">
      <span class="tg-toast-app">${icon('telegram')}<span></span></span>
      <span class="tg-toast-title"></span>
      <span class="tg-toast-text"></span>
    </span>`;
  const info = getAttackChat(chat) ?? { letter, kind: 'girl' };
  fillAva(el.querySelector('.tgm-ava'), info, toneOf(info));
  el.querySelector('.tg-toast-app span').textContent = onDesk ? TEXT.title : TEXT.attack.toastFrom;
  el.querySelector('.tg-toast-title').textContent = nick ?? title;
  el.querySelector('.tg-toast-text').textContent = text;
  el.addEventListener('click', () => {
    dropPreview(el);
    open();
  });
  box.append(el);
  const toast = { el, stop: after(G.toast, () => dropPreview(el)) };
  toasts.push(toast);
  while (toasts.length > G.toasts) dropPreview(toasts[0].el);
}

function dropPreview(el) {
  const toast = toasts.find((item) => item.el === el);
  if (!toast) return;
  toast.stop();
  toast.el.remove();
  toasts = toasts.filter((item) => item !== toast);
}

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
  const rows = [...msgs.querySelectorAll('.tgm-part, .tgm-cipher, .tgm-time, .tgm-day, .tgm-lost, .tgm-media-cap, .tgm-media-dur')].filter((el) => {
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
