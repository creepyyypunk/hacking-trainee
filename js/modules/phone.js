// Доксер-телефон (глава 3): взлом, переадресация SMS на главный экран, история перехваченных SMS и уведомление о них.
// Всё бутафория: код — случайные 5 цифр, никакие SMS никуда не ходят.
// Карточка телефона — на сетевой карте: конфиг рисует map.js, блок «Перехват SMS» — fillPhoneCard отсюда.
// Телеграм на столе просит код через requestSms(). Взлом запускает сценарий: phone:play:hack.

import { emit, on } from '../bus.js';
import { refreshCards } from '../cards.js';
import {
  after, animate, every, wait,
} from '../clock.js';
import { getNode } from '../data/nodes.js';
import { freezeTabs } from '../desktop.js';
import { decryptText } from '../effects.js';
import { PHONE_TIMING as T } from '../remote-config.js';
import { compute, refit } from '../sandy.js';
import { play, startGlitch } from '../sound.js';
import { phoneTexts as TEXT } from '../story.js';
import { fillText } from '../text.js';
import { runGlitch } from './breach.js';

export const PHONE = 'doxphone';
const CARD = `node:${PHONE}`;

const defaults = () => ({
  status: 'blocked', // blocked — номер частично скрыт | hacking — идёт взлом | open — взломан
  forward: false,    // переадресация SMS на главный экран
  sms: 0,            // сколько SMS перехвачено. В setup — «хотя бы столько»: недостающие появятся сразу, без задержки
  toast: false,      // уведомление о последнем SMS на экране
});
export const state = defaults();

let log = [];           // перехваченные SMS: { code, time }
let stopPending = null; // SMS в пути
let toast = null;       // { el, stop }
let smsBlock = 'shown'; // блок «Перехват SMS» в карточке: hidden — ещё нет (идёт взлом) | fresh — появляется | shown

export function initPhone() {
  on('phone:play:hack', playHack);
}

// ---------- Состояние ----------

export const isOpen = () => state.status === 'open';
export const isHacking = () => state.status === 'hacking';
export const phoneNumber = () => getNode(PHONE).config.phone;
export const lastCode = () => log.at(-1)?.code ?? null;

const STATUSES = { blocked: 'закрыт', hacking: 'взлом', open: 'взломан' };
export const getStatus = () => `${STATUSES[state.status]} · переадр. ${state.forward ? 'вкл' : 'выкл'} · sms ${log.length}`
  + `${lastCode() ? ` (${lastCode()})` : ''}`;

export function reset() {
  Object.assign(state, defaults());
  log = [];
  stopPending?.();
  stopPending = null;
  smsBlock = 'shown';
  document.querySelectorAll(PHONE_CARDS).forEach((card) => card.classList.remove('is-hacking'));
  dropToast();
}

// phone — правка состояния: чего в ней нет, остаётся как было
export function applyState({ phone }) {
  if (!Object.keys(phone).length) return;
  const { sms = 0, toast: showIt, ...patch } = phone;
  Object.assign(state, patch);
  while (log.length < sms) log.push(newSms());
  state.sms = log.length;
  if (showIt === true && !toast && lastCode()) showToast(lastCode());
  if (showIt === false) dropToast();
  refreshCards(CARD);
}

// ---------- Карточка телефона: блок «Перехват SMS» ----------

export function fillPhoneCard(body) {
  if (smsBlock === 'hidden') return; // взлом ещё идёт: блок появится в его конце
  const box = document.createElement('section');
  box.className = `ph ${smsBlock === 'fresh' ? 'is-fresh' : ''}`;
  box.innerHTML = `
    <p class="ph-title">${TEXT.title}</p>
    <button class="ph-switch" type="button" role="switch" data-action="forward">
      <span class="ph-switch-label">${TEXT.forward}</span>
      <span class="ph-toggle" aria-hidden="true"><span class="ph-knob"></span></span>
    </button>
    <p class="ph-label">${TEXT.history}</p>
    <ul class="ph-log"></ul>`;
  const toggle = box.querySelector('.ph-switch');
  toggle.setAttribute('aria-checked', String(state.forward));
  toggle.classList.toggle('is-on', state.forward);
  toggle.addEventListener('click', switchForward);

  const list = box.querySelector('.ph-log');
  if (!log.length) addText(list, 'li', 'ph-empty', TEXT.empty);
  for (const { code, time } of [...log].reverse()) {
    const item = addText(list, 'li', '', '');
    addText(item, 'span', 'ph-sms', fillText(TEXT.sms, { code }));
    addText(item, 'span', 'ph-time', time);
  }
  body.append(box);
}

function switchForward() {
  state.forward = !state.forward;
  play('key');
  refreshCards(CARD);
  emit(`phone:forward:${state.forward ? 'on' : 'off'}`);
}

// ---------- SMS ----------

// Телеграм просит код. Переадресации нет — код ушёл на настоящий телефон сеснея ('lost'),
// есть — через пару секунд SMS прилетит на главный экран ('sent')
export function requestSms() {
  if (!state.forward) return 'lost';
  stopPending?.();
  stopPending = after(T.sms, deliver);
  return 'sent';
}

function deliver() {
  stopPending = null;
  const sms = newSms();
  log.push(sms);
  state.sms = log.length;
  refreshCards(CARD);
  showToast(sms.code);
  play('confirm');
  emit('phone:sms', { code: sms.code });
}

function newSms() {
  const date = new Date();
  const pad = (value) => String(value).padStart(2, '0');
  return {
    code: String(10000 + Math.floor(Math.random() * 90000)),
    time: `${pad(date.getHours())}:${pad(date.getMinutes())}`,
  };
}

// ---------- Уведомление на главном экране ----------

function showToast(code) {
  dropToast();
  const el = document.createElement('aside');
  el.className = 'sms-toast';
  el.setAttribute('role', 'status');
  el.innerHTML = `
    <svg class="sms-toast-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5.5h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H9l-4.5 3v-3H4a1 1 0 0 1-1-1v-10a1 1 0 0 1 1-1z"/><path d="M7.5 10h9M7.5 13h6"/></svg>
    <div class="sms-toast-main">
      <p class="sms-toast-title">${TEXT.toast}</p>
      <p class="sms-toast-text"></p>
      <p class="sms-toast-from"></p>
    </div>
    <button class="icon-btn" type="button" aria-label="Закрыть">✕</button>`;
  el.querySelector('.sms-toast-text').textContent = fillText(TEXT.sms, { code });
  el.querySelector('.sms-toast-from').textContent = fillText(TEXT.from, { number: phoneNumber() });
  el.querySelector('.icon-btn').addEventListener('click', dropToast);
  document.getElementById('desktop-ui').append(el);
  toast = { el, stop: after(T.toast, dropToast) };
  state.toast = true;
}

// Вошли в Телеграм — код больше не нужен
export function dropToast() {
  toast?.stop();
  toast?.el.remove();
  toast = null;
  document.querySelectorAll('.sms-toast').forEach((el) => el.remove());
  state.toast = false;
}

// ---------- Взлом ----------
// Как взлом щита скрытого узла (map.js, playCrack): помехи на весь экран (runGlitch), звук hack_glitch с затуханием
// (он же приглушает музыку), карточка дёргается и разъезжается по каналам, Сэнди вычисляет с glitch.
// Потом номер проявляется расшифровкой, и только после этого появляется блок «Перехват SMS»

const PHONE_CARDS = `.card[data-card="${CARD}"]`;
const phoneCards = () => [...document.querySelectorAll(`${PHONE_CARDS}:not([hidden])`)];

async function playHack() {
  if (isOpen()) return;
  state.status = 'hacking';
  smsBlock = 'hidden';
  refreshCards(CARD);
  freezeTabs(true);
  compute(T.hack + T.reveal + T.smsIn, { glitch: true });
  play('dot');
  const stopSound = startGlitch('hack_glitch');
  const glitching = runGlitch(T.hack);
  phoneCards().forEach((card) => card.classList.add('is-hacking'));

  const stopJolts = every(T.hackJoltEvery, () => {
    phoneCards().forEach((card) => jolt(card.querySelector('.card-inner')));
    play('key');
  });
  await wait(T.hack);
  stopJolts();
  stopSound();
  await glitching;
  document.querySelectorAll(PHONE_CARDS).forEach((card) => card.classList.remove('is-hacking'));

  state.status = 'open';
  refreshCards(CARD);
  play('confirm');
  const number = phoneNumber();
  const rows = phoneCards().map((card) => card.querySelector('[data-field="phone"]')).filter(Boolean);
  await Promise.all([wait(T.reveal), ...rows.map((dd) => decryptText(dd, number, T.reveal))]);

  smsBlock = 'fresh'; // блок «Перехват SMS» въезжает
  refreshCards(CARD);
  refit(); // карточка выросла — Сэнди её не закрывает
  play('key');
  await wait(T.smsIn);
  smsBlock = 'shown';
  freezeTabs(false);
  emit('phone:hacked');
}

// Короткий рывок карточки
function jolt(el) {
  const frames = [
    { transform: 'none', clipPath: 'inset(0)' },
    { transform: 'translateX(-4px) skewX(-2deg)', clipPath: 'inset(0 0 14% 0)' },
    { transform: 'translateX(3px)', clipPath: 'inset(10% 0 0 0)' },
    { transform: 'none', clipPath: 'inset(0)' },
  ];
  animate(el, frames.map((frame) => ({ ...frame, easing: 'steps(1)' })), { duration: T.hackJolt });
}

function addText(parent, tag, className, text) {
  const el = document.createElement(tag);
  el.className = className;
  el.textContent = text;
  parent.append(el);
  return el;
}
