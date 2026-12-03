// «Снос» — раздел вкладки «Телеграм» главного экрана (глава 3, часть 2). Всё бутафория: бот, права и жалобы — анимации
// заготовленных строк (SNOS_LOG в data/girls.js), счётчик жалоб считается от времени анимации.
// Бот создаётся тут; ссылку на него девочкам шлют из Телеграма сеснея на столе. Кто запустил бота — в списке:
// «Сделать владельцем» → «Снести аккаунт». Владелица одна: пока её не снесли, остальных владелицами не сделать.
// Это не сцены сценария: их запускает сам раздел, сценарий ждёт итог —
// snos:bot:done и snos:all-gone.

import { emit } from '../bus.js';
import { every, loop, now } from '../clock.js';
import {
  BOT_NAME, GIRLS, SNOS_COMPLAINTS, SNOS_LOG, SNOS_REASONS, getGirl,
} from '../data/girls.js';
import { glitch, shake } from '../effects.js';
import { GIRLS_TIMING as T } from '../remote-config.js';
import { compute } from '../sandy.js';
import { play } from '../sound.js';
import { tgToolTexts } from '../story.js';
import { fillText } from '../text.js';
import {
  allGone, complaintsOf, isAt, linkOf, ownerOf, setBot, setGone, setOwner, state, statusOf,
} from './girls.js';
import { icon } from './remote/icons.js';
import { createRun } from './run.js';

const TEXT = tgToolTexts.snos;
const MAX_LOG = 40; // строк лога жалоб в DOM: остальные всё равно не видно

// Введённое живёт до перезагрузки
const form = { open: false, name: BOT_NAME, hint: '' };
let selected = null;      // выбранная девочка в списке
let creating = false;     // идёт создание бота
let results = new Map();  // девочка → чем кончилась последняя анимация: { kind, title, lines }

export function resetSnos() {
  Object.assign(form, { open: false, name: BOT_NAME, hint: '' });
  selected = null;
  creating = false;
  results = new Map();
}

// Цвет аватарки — как у её чата в Телеграме сеснея
const toneOf = (id) => String(GIRLS.findIndex((girl) => girl.id === id) % 4);

// Кто запустил бота — в порядке GIRLS
const launched = () => GIRLS.filter(({ id }) => isAt(id, 'started'));

// ---------- Разметка ----------

export function renderSnos(main, ctx) {
  main.innerHTML = `
    <div class="sn">
      <section class="sn-left">
        <p class="chimera-sub">${TEXT.subtitle}</p>
        <div class="sn-bot"></div>
        <p class="sn-label">${TEXT.list}</p>
        <ul class="sn-list"></ul>
      </section>
      <section class="sn-right"></section>
    </div>`;
  const root = main.querySelector('.sn');
  fillBot(root.querySelector('.sn-bot'), ctx);

  const list = launched();
  // Никто не выбран (или выбранная ещё не в списке) — первая, кого ещё можно снести
  if (!list.some(({ id }) => id === selected)) selected = (list.find(({ id }) => statusOf(id) !== 'gone') ?? list[0])?.id ?? null;
  fillList(root.querySelector('.sn-list'), list, ctx);
  fillPanel(root.querySelector('.sn-right'), ctx);
}

// Бот: нет — «Создать бота», форма имени, создаётся, готов
function fillBot(box, ctx) {
  if (state.bot || creating) {
    box.innerHTML = `
      <div class="sn-bot-card ${creating ? 'is-creating' : ''}">
        <span class="sn-ava is-bot">${icon('bot')}</span>
        <span class="sn-bot-text">
          <span class="sn-bot-name"></span>
          <span class="sn-bot-status"><span class="sn-dot"></span><span></span></span>
        </span>
      </div>`;
    box.querySelector('.sn-bot-name').textContent = state.bot ?? form.name;
    box.querySelector('.sn-bot-status span:last-child').textContent = creating ? TEXT.bot.creating
      : fillText(TEXT.bot.online, { link: linkOf() });
    return;
  }
  if (!form.open) {
    box.innerHTML = `
      <p class="sn-note">${TEXT.bot.none}</p>
      <button class="btn sn-main" id="snos-bot-btn" type="button">${TEXT.bot.create}</button>`;
    box.querySelector('button').addEventListener('click', () => {
      play('key');
      form.open = true;
      ctx.render();
      document.getElementById('snos-bot-name')?.focus();
      emit('snos:bot:form');
    });
    return;
  }
  box.innerHTML = `
    <form class="build sn-form" novalidate autocomplete="off">
      <div class="field">
        <label class="field-label" for="snos-bot-name">${TEXT.bot.label}</label>
        <input class="input" id="snos-bot-name" type="text" maxlength="33" spellcheck="false" autocomplete="off">
        <p class="field-error" aria-live="polite"></p>
      </div>
      <button class="btn sn-main" id="snos-bot-btn" type="submit">${TEXT.bot.submit}</button>
    </form>`;
  const formEl = box.querySelector('form');
  const input = formEl.querySelector('input');
  const error = formEl.querySelector('.field-error');
  input.value = form.name;
  input.placeholder = BOT_NAME;
  error.textContent = form.hint;
  input.setAttribute('aria-invalid', String(Boolean(form.hint)));
  input.addEventListener('input', () => {
    form.name = input.value;
    form.hint = '';
    error.textContent = '';
    input.setAttribute('aria-invalid', 'false');
  });
  formEl.addEventListener('submit', (event) => {
    event.preventDefault();
    submitBot(formEl, ctx);
  });
}

function fillList(list, girls, ctx) {
  if (!girls.length) {
    addText(list, 'li', 'sn-empty', state.bot ? TEXT.waiting : TEXT.noBot);
    return;
  }
  for (const girl of girls) {
    const gone = statusOf(girl.id) === 'gone';
    const item = addText(list, 'li', '', '');
    const button = addText(item, 'button', `sn-item ${girl.id === selected ? 'is-active' : ''} ${gone ? 'is-gone' : ''}`, '');
    button.type = 'button';
    button.dataset.girl = girl.id;
    addText(button, 'span', 'sn-ava', gone ? '' : girl.letter).dataset.tone = toneOf(girl.id);
    const text = addText(button, 'span', 'sn-item-text', '');
    addText(text, 'span', 'sn-item-name', girl.name);
    addText(text, 'span', 'sn-item-nick', girl.nick);
    addText(button, 'span', `sn-chip is-${statusOf(girl.id)}`, TEXT.status[statusOf(girl.id)]);
    button.addEventListener('click', () => {
      if (selected === girl.id) return;
      play('key');
      selected = girl.id;
      ctx.render();
    });
  }
}

// Справа: создание бота или выбранная девочка — кнопки, счётчик жалоб, ход
function fillPanel(box, ctx) {
  if (creating) {
    box.append(createRun(TEXT.createRun).el);
    return;
  }
  const girl = getGirl(selected);
  if (!girl) {
    addText(box, 'p', 'sn-hint', state.bot ? TEXT.nobody : TEXT.noBot);
    return;
  }
  const status = statusOf(girl.id);
  const gone = status === 'gone';
  box.innerHTML = `
    <header class="sn-target">
      <span class="sn-ava ${gone ? 'is-gone' : ''}"></span>
      <span class="sn-target-text">
        <span class="sn-target-name"></span>
        <span class="sn-target-nick"></span>
      </span>
      <span class="sn-chip is-${status}">${TEXT.status[status]}</span>
    </header>
    <div class="sn-actions" ${gone ? 'hidden' : ''}>
      <button class="btn" id="snos-owner" type="button">${TEXT.owner.button}</button>
      <button class="btn sn-danger" id="snos-delete" type="button">${TEXT.remove.button}</button>
    </div>
    <div class="sn-meter" ${gone || results.get(girl.id)?.kind === 'remove' ? '' : 'hidden'}>
      <span class="sn-count">${complaintsOf(girl.id)}</span>
      <span class="sn-meter-label">${TEXT.remove.meter}</span>
    </div>
    <div class="sn-run"></div>`;
  box.querySelector('.sn-ava').textContent = gone ? '' : girl.letter;
  box.querySelector('.sn-ava').dataset.tone = toneOf(girl.id);
  const name = box.querySelector('.sn-target-name');
  name.textContent = gone ? TEXT.gone : girl.name;
  if (gone) {
    name.classList.add('glitch-soft');
    name.dataset.text = TEXT.gone;
  }
  box.querySelector('.sn-target-nick').textContent = girl.nick;

  const owner = box.querySelector('#snos-owner');
  owner.disabled = isAt(girl.id, 'owner');
  if (owner.disabled) owner.textContent = TEXT.owner.doneButton;
  // Владелица уже есть (другая): кнопка неактивна, но клик доходит — Сэнди скажет «по одной»
  const busy = !owner.disabled && Boolean(ownerOf());
  owner.classList.toggle('is-blocked', busy);
  owner.setAttribute('aria-disabled', String(busy));
  if (busy) owner.title = fillText(TEXT.owner.busyTitle, getGirl(ownerOf()));
  owner.addEventListener('click', () => makeOwner(girl.id, ctx));
  box.querySelector('#snos-delete').addEventListener('click', () => remove(girl.id, ctx));
  showResult(box.querySelector('.sn-run'), girl.id);
}

// Ход прошлой анимации остаётся на месте после перерисовки
function showResult(box, id) {
  const result = results.get(id);
  const texts = result?.kind === 'remove' ? TEXT.removeRun : TEXT.ownerRun;
  const run = createRun(texts);
  box.append(run.el);
  if (!result) return;
  for (const line of result.lines) run.log(line);
  run.done(result.title);
}

// ---------- Бот ----------

// «@snos_kitty_bot»: латиница, цифры и «_», 5–32 символа, в конце — bot. «@» допишем сами
function checkName(raw) {
  const name = raw.trim().replace(/^@?/, '@');
  if (name === '@') return { hint: TEXT.bot.empty };
  if (!/^@[a-z0-9_]+$/i.test(name)) return { hint: TEXT.bot.chars };
  if (!/bot$/i.test(name)) return { hint: TEXT.bot.suffix };
  if (name.length < 6 || !/^@[a-z]/i.test(name)) return { hint: TEXT.bot.short };
  return { name };
}

async function submitBot(formEl, ctx) {
  const { name, hint } = checkName(form.name);
  if (hint) {
    form.hint = hint;
    ctx.render();
    const fresh = ctx.getMain()?.querySelector('.sn-form');
    if (fresh) shake(fresh, 4, T.shake);
    play('error');
    emit('snos:bot:wrong');
    return;
  }
  play('key');
  form.name = name;
  creating = true;
  ctx.render();
  ctx.setBusy(true);

  const run = runIn(ctx, TEXT.createRun);
  run.setTitle(fillText(TEXT.createRun.title, { bot: name }));
  const total = T.botStage * SNOS_LOG.create.length;
  compute(total);
  for (const [i, lines] of SNOS_LOG.create.entries()) {
    await run.stage(i, lines.map((line) => fillText(line, { bot: name })), T.botStage, run.range(i));
    run.pass(i);
  }
  run.done(fillText(TEXT.createRun.done, { bot: name }));
  play('confirm');

  creating = false;
  form.open = false;
  setBot(name); // перерисует окно, как только оно освободится
  ctx.setBusy(false);
  emit('snos:bot:done', { bot: name });
}

// Панель хода справа: свежая, на месте старой
function runIn(ctx, texts) {
  const main = ctx.getMain();
  const box = main.querySelector('.sn-run') ?? main.querySelector('.sn-right');
  const run = createRun(texts);
  box.replaceChildren(run.el);
  return run;
}

// ---------- Права и снос ----------

async function makeOwner(id, ctx) {
  const girl = getGirl(id);
  if (statusOf(id) !== 'started') return;
  if (ownerOf()) {
    play('error');
    const button = ctx.getMain()?.querySelector('#snos-owner');
    if (button) shake(button, 4, T.shake);
    emit('snos:owner:busy', { name: girl.name, owner: getGirl(ownerOf()).name });
    return;
  }
  play('key');
  ctx.setBusy(true);
  const data = { ...girl, bot: state.bot };
  const run = runIn(ctx, TEXT.ownerRun);
  run.setTitle(fillText(TEXT.ownerRun.title, data));
  const lines = [];
  for (const [i, stage] of SNOS_LOG.owner.entries()) {
    const filled = stage.map((line) => fillText(line, data));
    lines.push(...filled);
    await run.stage(i, filled, T.ownerStage, run.range(i));
    run.pass(i);
  }
  const title = fillText(TEXT.ownerRun.done, data);
  run.done(title);
  play('confirm');
  results.set(id, { kind: 'owner', title, lines });

  setOwner(id);
  ctx.setBusy(false);
  emit('snos:owner', { name: girl.name });
}

async function remove(id, ctx) {
  const girl = getGirl(id);
  if (statusOf(id) === 'started') {
    // Без прав бот её не снесёт
    play('error');
    const button = ctx.getMain()?.querySelector('#snos-owner');
    if (button) shake(button, 4, T.shake);
    emit('snos:delete:early', { name: girl.name });
    return;
  }
  if (statusOf(id) !== 'owner') return;
  play('key');
  ctx.setBusy(true);
  emit('snos:delete:start', { name: girl.name });

  const main = ctx.getMain();
  const meter = main.querySelector('.sn-meter');
  const count = meter.querySelector('.sn-count');
  meter.hidden = false;
  count.textContent = '0';
  const data = { ...girl, bot: state.bot };
  const run = runIn(ctx, TEXT.removeRun);
  run.setTitle(fillText(TEXT.removeRun.title, data));

  // Жалобы: счётчик бежит к 500+, в логе — строка за строкой
  const [low, high] = SNOS_COMPLAINTS;
  const target = Math.round(low + Math.random() * (high - low));
  let sent = 0;
  run.start(0, T.complaints, run.range(0));
  const log = run.el.querySelector('.run-log');
  const stopLog = every(T.complaintLine, () => {
    run.log(fillText(TEXT.removeRun.line, { n: Math.max(1, sent), reason: SNOS_REASONS[sent % SNOS_REASONS.length] }));
    while (log.childElementCount > MAX_LOG) log.firstElementChild.remove();
    if (sent % 4 === 0) play('key');
  });
  const start = now();
  await new Promise((resolve) => {
    loop((time) => {
      const k = Math.min(1, (time - start) / T.complaints);
      sent = Math.round(target * (1 - (1 - k) ** 2)); // быстро в начале, к концу медленнее
      count.textContent = String(sent);
      if (k < 1) return true;
      resolve();
      return false;
    });
  });
  stopLog();
  run.pass(0);

  const moderation = SNOS_LOG.moderation.map((line) => fillText(line, data));
  await run.stage(1, moderation, T.moderation, run.range(1));
  run.pass(1);
  const name = main.querySelector('.sn-target-name');
  name.classList.add('glitch');
  name.dataset.text = name.textContent;
  glitch(name, T.removal);
  const removal = SNOS_LOG.removal.map((line) => fillText(line, data));
  await run.stage(2, removal, T.removal, run.range(2));
  const title = fillText(TEXT.removeRun.done, data);
  run.done(title);
  play('confirm');
  results.set(id, {
    kind: 'remove', title, lines: [fillText(TEXT.removeRun.total, { count: target }), ...moderation, ...removal],
  });

  setGone(id, target);
  ctx.setBusy(false);
  const left = GIRLS.filter((item) => statusOf(item.id) !== 'gone').length;
  emit(allGone() ? 'snos:all-gone' : 'snos:gone', { name: girl.name, left });
}

function addText(parent, tag, className, text) {
  const el = document.createElement(tag);
  el.className = className;
  el.textContent = text;
  parent.append(el);
  return el;
}
