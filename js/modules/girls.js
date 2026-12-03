// Атака девочек (глава 3, часть 2): кто написал сеснею, ссылка на бота, снос, вторые аккаунты, экспорт, докс.
// Всё бутафория: никакие сообщения, жалобы и «пробивы» никуда не ходят — это заготовленные строки из data/girls.js.
// Это модель: Телеграм на столе (remote/telegram.js) и вкладка «Телеграм» главного экрана (telegram.js, snos.js, dox.js)
// рисуют себя по ней и подписываются на изменения (subscribe). Сцены прихода сообщений запускает desk.js — без
// переключений: игрок видит только уведомления (tg:incoming) и бейджи непрочитанных, а смотреть идёт сам.

import { emit } from '../bus.js';
import { after, wait } from '../clock.js';
import {
  BOT_NAME, GIRLS, getGirl, LINK_TEMPLATES,
} from '../data/girls.js';
import { GIRLS_TIMING as T } from '../remote-config.js';
import { play } from '../sound.js';
import { girlsTexts as TEXT } from '../story.js';
import { fillText } from '../text.js';

// Как далеко зашла каждая девочка: в setup — «хотя бы так» (игрок мог уйти дальше сам)
const RANKS = ['new', 'linked', 'started', 'owner', 'gone'];
const DOX = ['off', 'ready', 'loaded', 'running', 'done'];

const defaults = () => ({
  status: {},      // id девочки → new (написала) | linked (ушла ссылка) | started (запустила бота) | owner (бот — владелец) | gone (снесена); нет id — ещё не писала
  bot: null,       // имя созданного бота или null
  alts: 0,         // сколько написали со вторых аккаунтов (по порядку GIRLS)
  exported: false, // export.json лежит в «Загрузках»
  dox: 'off',      // Докс: off (неактивен) | ready | loaded (export.json загружен) | running | done
  section: null,   // открытый раздел вкладки «Телеграм»: snos | dox
  struck: [],      // по чьим вторым аккаунтам прилетела геранька (часть 3): их чаты — «Удалённый аккаунт»
});
export const state = defaults();

const listeners = new Set(); // кто перерисовывает себя по модели (подписываются один раз, при запуске)
let shown = new Map();       // чат → сколько сообщений уже пришло (идёт сцена); нет — все
let unread = new Map();      // чат → непрочитанные
let order = new Map();       // чат → номер последнего события: свежие — наверху списка
let stamps = new Map();      // событие → дата, когда оно случилось
let complaints = new Map();  // девочка → сколько жалоб ушло
let replies = new Map();     // девочка → остановить ожидание её ответа
let sent = new Map();        // девочка → что ей отправили (сообщение со ссылкой)
let seq = 0;
let lastSection = null;      // section из setup прошлого шага
let arriving = false;        // идёт сцена: пишут девочки — новых из setup не добавляем, их приведёт сама сцена
let viewed = new Set();      // девочки, чей чат игрок открыл, когда все её сообщения уже пришли
let allViewed = false;       // girls:viewed уже послали
let altsArriving = false;    // идёт сцена: пишут вторые аккаунты

export const subscribe = (fn) => listeners.add(fn);
const changed = () => listeners.forEach((fn) => fn());

// ---------- Состояние ----------

const rank = (id) => RANKS.indexOf(state.status[id]);
export const statusOf = (id) => state.status[id] ?? null;
export const isAt = (id, status) => rank(id) >= RANKS.indexOf(status);
export const hasBot = () => Boolean(state.bot);
export const allGone = () => GIRLS.every(({ id }) => statusOf(id) === 'gone');
export const canExport = () => state.alts >= GIRLS.length && !state.exported;
export const complaintsOf = (id) => complaints.get(id) ?? 0;
// Владелица сейчас: бот — владелец её аккаунта, а снос ещё не завершён. Она одна (или никого)
export const ownerOf = () => GIRLS.find(({ id }) => statusOf(id) === 'owner')?.id ?? null;
// Непрочитанных во всех чатах атаки: бейджи на значке Телеграма и на плашке стола
export const unreadTotal = () => [...unread.values()].reduce((sum, count) => sum + count, 0);

export const getStatus = () => {
  const counts = RANKS.map((name) => [name, GIRLS.filter(({ id }) => statusOf(id) === name).length])
    .filter(([, count]) => count).map(([name, count]) => `${name} ${count}`).join(', ');
  const bot = state.bot ? ` · бот ${state.bot}` : '';
  const struck = state.struck.length ? ` · удалено вторых ${state.struck.length}` : '';
  return `${counts || 'тихо'}${bot} · вторых ${state.alts}${state.exported ? ' · экспорт' : ''} · докс ${state.dox}${struck}`;
};

export function reset() {
  Object.assign(state, defaults());
  replies.forEach((stop) => stop());
  shown = new Map();
  unread = new Map();
  order = new Map();
  stamps = new Map();
  complaints = new Map();
  replies = new Map();
  sent = new Map();
  viewed = new Set();
  allViewed = false;
  seq = 0;
  lastSection = null;
  arriving = false;
  altsArriving = false;
}

// girls — правка состояния. Статусы, вторые аккаунты, экспорт и докс — «хотя бы так»: дальше игрока не откатываем.
// Чаты, которых ещё не было, появляются сразу целиком, без сцены
export function applyState({ girls }) {
  if (!Object.keys(girls).length) return;
  const before = JSON.stringify(state);
  const { status = {}, struck = [], ...rest } = structuredClone(girls);
  for (const [id, next] of Object.entries(status)) {
    if (arriving && !state.status[id]) continue; // ещё не написала — напишет по ходу сцены
    if (RANKS.indexOf(next) > rank(id)) state.status[id] = next;
  }
  if ('bot' in rest && !state.bot) state.bot = rest.bot;
  if ('alts' in rest && !altsArriving) state.alts = Math.max(state.alts, rest.alts);
  if (rest.exported) state.exported = true;
  if ('dox' in rest && DOX.indexOf(rest.dox) > DOX.indexOf(state.dox)) state.dox = rest.dox;
  for (const id of struck) {
    if (!state.struck.includes(id)) state.struck.push(id);
  }
  if ('section' in rest && rest.section !== lastSection) {
    lastSection = rest.section;
    state.section = rest.section;
  }

  // Новые чаты — в том порядке, в каком пришли бы при проходе: девочки, бот, вторые аккаунты (свежее — выше)
  GIRLS.forEach((girl, i) => {
    if (state.status[girl.id] && !order.has(girlChat(girl.id))) {
      appear(girlChat(girl.id), statusOf(girl.id) === 'new' ? girl.messages.length : 0);
    }
    if (statusOf(girl.id) === 'gone' && !complaints.has(girl.id)) complaints.set(girl.id, sampleComplaints(i));
    if (statusOf(girl.id) === 'linked' && !replies.has(girl.id)) waitReply(girl.id);
  });
  if (state.bot && !order.has(BOT_CHAT)) appear(BOT_CHAT, 0);
  GIRLS.slice(0, state.alts).forEach((girl) => {
    if (!order.has(altChat(girl.id))) appear(altChat(girl.id), state.exported ? 0 : girl.alt.messages.length);
  });
  if (JSON.stringify(state) !== before) changed();
}

// Из setup — не случайное число: прыжок туда и обратно даёт то же самое
const sampleComplaints = (i) => 517 + ((i * 47) % 120);

function appear(chat, count) {
  bump(chat);
  shown.delete(chat);
  if (count) unread.set(chat, count);
}

function bump(chat) {
  seq += 1;
  order.set(chat, seq);
}

// Когда случилось: запоминается при первом вопросе
function stamp(key) {
  if (!stamps.has(key)) {
    const date = new Date();
    const pad = (value) => String(value).padStart(2, '0');
    stamps.set(key, `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}:00`);
  }
  return stamps.get(key);
}

// ---------- Чаты для Телеграма на столе ----------

export const BOT_CHAT = 'bot';
export const girlChat = (id) => `girl:${id}`;
export const altChat = (id) => `alt:${id}`;
export const ALT_CHATS = GIRLS.map(({ id }) => altChat(id));

// Чаты атаки, свежие — сверху: { id, kind: girl|alt|bot, girl, title, letter, gone, unread, messages }.
// Сообщение — как в data/chats: { id, from, date, text } (+ service — серая строка посередине, link — ссылка на бота)
export function listChats() {
  return [...order.keys()]
    .sort((a, b) => order.get(b) - order.get(a))
    .map(getChat)
    .filter(Boolean);
}

export function getChat(chat) {
  if (!order.has(chat)) return null;
  if (chat === BOT_CHAT) return botChat();
  const [kind, id] = chat.split(':');
  const girl = getGirl(id);
  if (!girl) return null;
  return kind === 'alt' ? altOf(girl) : girlOf(girl);
}

function message(chat, i, from, text, extra) {
  return { id: `${chat}-${i}`, from, date: stamp(`${chat}:${i}`), text, ...extra };
}

function girlOf(girl) {
  const chat = girlChat(girl.id);
  const count = shown.get(chat) ?? girl.messages.length;
  const messages = girl.messages.slice(0, count).map((text, i) => message(chat, i, 'them', text));
  if (isAt(girl.id, 'linked')) messages.push(message(chat, 'link', 'me', sentTo(girl.id), { link: linkOf() }));
  if (isAt(girl.id, 'started')) {
    messages.push(message(chat, 'reply', 'them', replyOf(girl.id)));
    messages.push(message(chat, 'start', 'them', fillText(TEXT.started, girl), { service: true }));
  }
  const gone = statusOf(girl.id) === 'gone';
  return {
    id: chat,
    kind: 'girl',
    girl: girl.id,
    title: gone ? TEXT.gone : girl.name,
    letter: gone ? '' : girl.letter,
    gone,
    status: statusOf(girl.id),
    unread: unread.get(chat) ?? 0,
    messages,
  };
}

function altOf(girl) {
  const chat = altChat(girl.id);
  const count = shown.get(chat) ?? girl.alt.messages.length;
  const gone = state.struck.includes(girl.id);
  return {
    id: chat,
    kind: 'alt',
    girl: girl.id,
    title: gone ? TEXT.gone : girl.alt.name,
    letter: gone ? '' : girl.alt.letter,
    gone,
    unread: unread.get(chat) ?? 0,
    messages: girl.alt.messages.slice(0, count).map((text, i) => message(chat, i, 'them', text)),
  };
}

// Бот пишет сеснею, как идут дела: кто запустил, кто отдал права, кого снесли
function botChat() {
  const messages = [message(BOT_CHAT, 'hello', 'them', fillText(TEXT.bot.hello, { bot: state.bot, link: linkOf() }))];
  for (const girl of GIRLS) {
    const data = { ...girl, count: complaintsOf(girl.id) };
    if (isAt(girl.id, 'started')) messages.push(message(BOT_CHAT, `${girl.id}-start`, 'them', fillText(TEXT.bot.started, data)));
    if (isAt(girl.id, 'owner')) messages.push(message(BOT_CHAT, `${girl.id}-owner`, 'them', fillText(TEXT.bot.owner, data)));
    if (isAt(girl.id, 'gone')) messages.push(message(BOT_CHAT, `${girl.id}-gone`, 'them', fillText(TEXT.bot.gone, data)));
  }
  return {
    id: BOT_CHAT, kind: 'bot', title: state.bot, letter: '', gone: false, unread: unread.get(BOT_CHAT) ?? 0, messages,
  };
}

// t.me/snos_kitty_bot — без «@»
export const linkOf = () => `t.me/${(state.bot ?? BOT_NAME).replace(/^@/, '')}`;

// Чат открыли (или он открыт, когда пришло сообщение) — прочитано
export function markRead(chat) {
  noteViewed(chat);
  if (!unread.get(chat)) return;
  unread.delete(chat);
  changed();
}

// Девочку «посмотрели», когда её чат открыт, а все её сообщения уже пришли. Посмотрели всех, и все уже
// написали — girls:viewed (один раз): только после этого Сэнди зовёт сносить (шаг girls-arrive)
function noteViewed(chat) {
  const [kind, id] = chat.split(':');
  const girl = kind === 'girl' && getGirl(id);
  if (!girl || !state.status[id] || (shown.get(chat) ?? girl.messages.length) < girl.messages.length) return;
  viewed.add(id);
  checkViewed();
}

function checkViewed() {
  if (allViewed || arriving || !GIRLS.every(({ id }) => viewed.has(id))) return;
  allViewed = true;
  emit('girls:viewed');
}

// ---------- Сцены: приходят сообщения ----------

const between = ([from, to]) => from + Math.random() * (to - from);

// Одна за другой пишут 4 девочки: у каждой сообщения по одному, уведомление, чат — наверх.
// Уже идёт — второй раз не запускается (шаг, на который прыгнули посреди, тоже её зовёт)
export async function playArrive() {
  if (arriving) return;
  arriving = true;
  await wait(T.firstGirl);
  for (const [i, girl] of GIRLS.entries()) {
    if (state.status[girl.id]) continue; // уже тут (прыжок из середины)
    if (Object.keys(state.status).length) await wait(between(T.girlGap));
    state.status[girl.id] = 'new';
    await arrive(girl, 'girl', girl);
  }
  arriving = false;
  emit('girls:arrived');
  checkViewed(); // последний чат был открыт, пока она дописывала
}

// Все снесены — и пишут снова, уже со вторых аккаунтов
export async function playAlts() {
  if (altsArriving) return;
  altsArriving = true;
  for (const [i, girl] of GIRLS.entries()) {
    if (i < state.alts) continue;
    if (i) await wait(between(T.altGap));
    state.alts = i + 1;
    await arrive(girl, 'alt', girl.alt);
  }
  altsArriving = false;
  emit('girls:alts:done');
}

// Она пишет: на первое сообщение — tg:new:<girl|alt>:<id> (Сэнди — разве что нейтральное «ещё одна пишет»;
// про неё саму — только когда откроют её чат), дальше по одному
async function arrive(girl, kind, who) {
  const chat = kind === 'alt' ? altChat(girl.id) : girlChat(girl.id);
  shown.set(chat, 0);
  for (const [i, text] of who.messages.entries()) {
    if (i) await wait(T.message);
    shown.set(chat, i + 1);
    incoming(chat, who, text);
    if (!i) emit(`tg:new:${kind}:${girl.id}`, { name: who.name, nick: who.nick });
  }
  shown.delete(chat);
}

// Новое сообщение: наверх списка, +1 к непрочитанным, уведомление и звук (уведомление рисует remote/telegram.js)
function incoming(chat, { name, nick, letter }, text) {
  bump(chat);
  unread.set(chat, (unread.get(chat) ?? 0) + 1);
  changed();
  play('notify');
  emit('tg:incoming', {
    chat, title: name, nick, letter, text,
  });
}

// ---------- Действия ----------

// Готовое сообщение со ссылкой для её чата: шаблон по её номеру, по кругу
export function draftFor(id) {
  const i = Math.max(0, GIRLS.findIndex((girl) => girl.id === id));
  return fillText(LINK_TEMPLATES[i % LINK_TEMPLATES.length].text, { link: linkOf() });
}

// Что ей отправили; из setup (прыжок) — шаблон без правок
const sentTo = (id) => sent.get(id) ?? draftFor(id);

// Её ответ: узнала шаблон в отправленном — реакция на него, нет — её собственная
function replyOf(id) {
  const text = sentTo(id).toLowerCase();
  return LINK_TEMPLATES.find(({ key }) => text.includes(key))?.reply ?? getGirl(id).reply;
}

// Отправить в её чат сообщение со ссылкой (его можно было переписать): через 1–3 с она отвечает и «запускает» бота.
// 'empty' — пусто, 'nolink' — ссылку на бота стёрли (без неё бот не запустить), 'ok' — ушло
export function sendLink(id, text) {
  if (!state.bot || statusOf(id) !== 'new') return 'ok';
  const message = text.trim();
  if (!message) return 'empty';
  if (!message.toLowerCase().includes(linkOf().toLowerCase())) return 'nolink';
  sent.set(id, message);
  state.status[id] = 'linked';
  bump(girlChat(id));
  changed();
  emit('tg:link', { name: getGirl(id).name });
  waitReply(id);
  return 'ok';
}

function waitReply(id) {
  replies.get(id)?.();
  replies.set(id, after(between(T.reply), () => {
    replies.delete(id);
    if (statusOf(id) !== 'linked') return;
    const girl = getGirl(id);
    state.status[id] = 'started';
    incoming(girlChat(id), girl, replyOf(id));
    emit('girls:started', { name: girl.name, nick: girl.nick });
  }));
}

export function setBot(name) {
  state.bot = name;
  bump(BOT_CHAT);
  unread.set(BOT_CHAT, 1);
  changed();
}

// Снос: бот стал владельцем / аккаунт удалён (анимации — snos.js)
export function setOwner(id) {
  if (ownerOf()) return; // по одной
  state.status[id] = 'owner';
  bump(BOT_CHAT);
  changed();
}

export function setGone(id, count) {
  state.status[id] = 'gone';
  complaints.set(id, count);
  bump(BOT_CHAT);
  changed();
}

export function setExported() {
  state.exported = true;
  if (DOX.indexOf(state.dox) < DOX.indexOf('ready')) state.dox = 'ready';
  ALT_CHATS.forEach((chat) => unread.delete(chat));
  changed();
}

export function setDox(next) {
  state.dox = next;
  changed();
}

// Геранька долетела: второй аккаунт — удалённый
export function strikeAlt(id) {
  if (state.struck.includes(id)) return;
  state.struck.push(id);
  unread.delete(altChat(id));
  changed();
}

export function setSection(id) {
  state.section = id;
}
