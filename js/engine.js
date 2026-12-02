// Движок сценария: идёт по шагам story.js, показывает комментарии на события.
// Прыжок на любой шаг без перезагрузки — goTo(id).

import { emit, on } from './bus.js';
import * as cards from './cards.js';
import { fastForward, stopAll } from './clock.js';
import * as desktop from './desktop.js';
import * as effects from './effects.js';
import * as intro from './intro.js';
import * as builder from './modules/builder.js';
import * as decrypt from './modules/decrypt.js';
import * as map from './modules/map.js';
import * as phone from './modules/phone.js';
import * as remote from './modules/remote/desk.js';
import * as scout from './modules/scout.js';
import * as sandy from './sandy.js';
import * as screens from './screens.js';
import { loadState, saveState } from './store.js';
import { comments, mapTexts, story } from './story.js';
import { pick } from './text.js';

const HINT_LINES = 2;   // на скольких первых репликах висит «клик — дальше»
const SKIP_LIMIT = 500; // страховка: «Пропустить» не крутится вечно

// У модуля есть reset() — исходное состояние — и applyState(state), если ему есть что применять.
// Порядок важен: окно раздела (desktop) открывается, когда состояние карты уже готово.
// Новый раздел — добавить сюда перед desktop. Стол (remote) — тоже до desktop: развернувшись, он закрывает
// вкладку, а вкладка из setup, открываясь, сворачивает стол.
const MODULES = [effects, sandy, screens, intro, cards, map, phone, scout, builder, decrypt, remote, desktop];

let current = null; // текущий шаг
let running = false;
let runId = 0;      // номер прохода: старый после прыжка узнаёт, что его заменили
let offAwaited = null;
let spot = null;    // { anchor, placement } — где Сэнди сейчас место на этом шаге

// То, что доступно в onEnter/onDone/onAvatarClick
const api = { comment: sandy.comment, compute: sandy.compute, isSaying: sandy.isSaying, emit };

export const getCurrent = () => current;

// ---------- Запуск ----------

export function startStory() {
  const jump = new URLSearchParams(location.search).get('step');
  if (jump && goTo(jump)) return;

  // Вход уже пройден — короткая версия, дальше с сохранённого места
  play(savedIndex() === 0 ? story[0] : story.find((step) => step.aside));
}

function savedIndex() {
  const { step, stepDone } = loadState();
  const saved = story.find((item) => item.id === step);
  if (!saved) return 0;
  const target = stepDone ? nextOf(saved) : saved;
  return target ? story.indexOf(target) : story.length;
}

// С какого шага продолжать после «welcome back». Сценарий пройден — с последнего
const resumeStep = () => story.slice(savedIndex()).find((step) => !step.intro) ?? story.at(-1);

function nextOf(step) {
  if (step.aside) return resumeStep();
  if (step.next) return story.find((item) => item.id === step.next); // ветка возвращается в общий порядок
  return story.slice(story.indexOf(step) + 1).find((item) => !item.aside && !item.jumpOnly && !item.branch);
}

// ---------- Прыжок ----------

// Останавливает всё, возвращает модули в исходное состояние и запускает шаг,
// как будто всё до него пройдено. Возвращает false, если такого шага нет.
export function goTo(id) {
  const step = story.find((item) => item.id === id);
  if (!step) {
    console.warn(`Нет шага «${id}». Есть: ${story.map((item) => item.id).join(', ')}`);
    return false;
  }

  const run = ++runId;
  stop();
  // Уже сработавшие промисы доиграют до конца задачи — после них останавливаем ещё раз
  setTimeout(() => {
    if (run !== runId) return; // успели прыгнуть куда-то ещё
    stop();
    for (const module of MODULES) module.reset();
    saveState({ hintsShown: buildState(step).hintsShown ?? HINT_LINES });
    play(step);
  });
  return true;
}

function stop() {
  running = false;
  current = null;
  offAwaited?.();
  stopAll();
}

// Мгновенно завершает то, что сейчас идёт: реплику, анимацию, сцену.
// Ничего не идёт, шаг ждёт игрока — посылает событие, которого он ждёт.
let skipping = false;

export async function skip() {
  if (skipping) return;
  skipping = true;
  const mark = () => `${runId}/${current?.id}/${sandy.getLineNumber()}`;
  const before = mark();
  let idle = true;

  for (let i = 0; i < SKIP_LIMIT && mark() === before; i++) {
    const skippedLine = sandy.skipLine();
    const skippedTime = fastForward();
    if (!skippedLine && !skippedTime) break;
    idle = false;
    await new Promise((resolve) => { setTimeout(resolve); }); // настоящий таймер, не игровой
  }
  skipping = false;
  if (idle && current?.waitFor) emit(current.waitFor);
}

// ---------- Шаги ----------

async function play(first) {
  const run = runId;
  // После прыжка старый проход должен замереть, а не продолжиться
  const live = (promise) => new Promise((resolve) => {
    Promise.resolve(promise).then((value) => { if (run === runId) resolve(value); });
  });

  running = true;
  let step = first;
  while (step) {
    const jumpTo = await runStep(step, live);
    step = jumpTo ? story.find((item) => item.id === jumpTo) : nextOf(step);
  }
  current = null;
}

// Возвращает id шага, на который увёл shortcut
async function runStep(step, live) {
  const shortcuts = step.shortcuts ?? {};
  current = step;
  spot = step;
  sandy.dropStory(); // недоговорённое прошлым шагом после реакции уже не вернётся
  sandy.endCompute();
  // «welcome back» — не место в сценарии, прогресс не трогает
  if (!step.aside) saveState({ step: step.id, stepDone: false });
  emit(`step:start:${step.id}`);
  // Подписываемся заранее: событие может случиться, пока идут реплики
  const awaited = awaitEvents([step.waitFor, ...Object.keys(shortcuts)].filter(Boolean));
  let ended = null; // каким событием кончился шаг
  const talk = { acted: new Set(), over: false }; // выполненные действия очереди; over — шаг кончился
  const state = buildState(step);
  for (const module of MODULES) module.applyState?.(state);
  if (state.sandy) await live(sandy.showSandy());
  step.onEnter?.(api);

  if (step.mode === 'script') {
    await runScript(step, live);
    if (step.waitFor) await live(awaited);
  } else {
    // Реплики ничего не ждут: шаг кончается по событию, а без waitFor — когда всё сказано
    const talking = runTalk(step, live, talk);
    ended = await live(step.waitFor ? awaited : Promise.race([talking, awaited]));
    // Шаг кончился раньше, чем очередь дошла до действий, — они всё равно выполняются
    talk.over = true;
    for (const line of step.lines ?? []) if (line.action && !talk.acted.has(line)) doAction(line, talk);
  }
  offAwaited?.();

  step.onDone?.(api);
  if (!step.aside) saveState({ stepDone: true });
  emit(`step:done:${step.id}`);
  return shortcuts[ended];
}

// Блокирующий режим: только экскурсия и вербовка этапа 2
async function runScript(step, live) {
  const lines = step.lines ?? [];
  sandy.beginScript();
  for (const [i, line] of lines.entries()) {
    await live(sandy.sayScript({
      ...line,
      spotlight: line.spotlight ?? step.spotlight,
      choice: i === lines.length - 1 ? step.choice : undefined,
      hint: takeHint(),
    }));
  }
  // Между двумя script-шагами подряд затемнение не мигает
  const next = nextOf(step);
  if (next?.mode !== 'script') await live(sandy.endScript({ stay: Boolean(next?.anchor) }));
}

// Обычный режим: Сэнди встаёт к цели шага и идёт по очереди шага (storyQueue), ничего не блокируя.
// Очередь — lines: реплики и действия ({ action(api) }). Реакции на клики её не отменяют — только ставят
// реплику на паузу (sandy.say), поэтому действия выполняются всегда, когда очередь до них дошла.
async function runTalk(step, live, talk) {
  if (step.intro) return;
  const lines = step.lines ?? [];
  const isCurrent = () => current === step && !talk.over;
  // Дальше в очереди есть реплика: эта держится меньше и не гаснет
  const lineAfter = (i) => lines.slice(i + 1).some((line) => !line.action);
  if (lines[0]?.anchor) [spot] = lines;
  await live(sandy.stand(spot));
  for (const [i, line] of lines.entries()) {
    if (!isCurrent()) return;
    if (line.action) {
      doAction(line, talk);
      continue;
    }
    if (line.anchor) spot = line;
    await live(sandy.say(line, { spot, hasNext: () => isCurrent() && lineAfter(i) }));
  }
}

function doAction(line, talk) {
  talk.acted.add(line);
  line.action(api);
}

// Каким всё должно быть к началу шага. Модули получают это через applyState;
// чего в состоянии нет, то не трогают (при прыжке перед этим был reset).
function buildState(step) {
  const state = {
    tabs: {}, map: {}, phone: {}, scout: {}, builder: {}, remote: {}, decrypt: {},
  };
  // «welcome back» показывают поверх того места, куда потом вернутся
  if (step.aside) resumeStep().setup(state);
  step.setup(state);
  return state;
}

// Завершается именем первого из событий; имён нет — никогда
function awaitEvents(names) {
  return new Promise((resolve) => {
    const offs = names.map((name) => on(name, () => {
      offAwaited?.();
      resolve(name);
    }));
    offAwaited = () => {
      offs.forEach((off) => off());
      offAwaited = null;
    };
  });
}

function takeHint() {
  const shown = loadState().hintsShown ?? 0;
  if (shown >= HINT_LINES) return false;
  saveState({ hintsShown: shown + 1 });
  return true;
}

// ---------- Комментарии ----------

on('*', (name, data) => {
  if (!running) return;

  const line = findComment(name);
  if (line) sandy.comment(line, { data });

  // Шаг ждёт одну вкладку, а открыли другую
  const awaited = current?.mode === 'free' ? current.waitFor : null;
  if (awaited?.startsWith('tab:open:') && name.startsWith('tab:open:') && name !== awaited) {
    emit(name.replace('tab:open:', 'tab:early:'));
  }
});

// step у реплики — один шаг или массив; нет поля — подходит всегда. when() — ещё и условие (флаг из сохранения)
const fitsStep = ({ step, when }) => (!step || [step].flat().includes(current?.id)) && (!when || when());

function findComment(name) {
  const key = name in comments ? name : name.replace(/[^:]+$/, '*');
  const fitting = [comments[key] ?? []].flat().filter(fitsStep);
  return pick(fitting, key); // список каждый раз новый — помним по ключу
}

// ---------- Слои карты ----------

// Ушли на другой слой — Сэнди ждёт дома, вернулись — снова у своей цели
on('*', (name) => {
  if (!running || !name.startsWith('map:layer:')) return;
  // Шаг ждал как раз этого: куда встать, решит следующий
  if (current?.mode === 'free' && name !== current.waitFor) sandy.stand(spot, { orHome: true });
});

// Карта открыта, но не на том слое, где идёт шаг
const isAstray = ({ layer }) => Boolean(layer) && map.isOpen() && map.getLayer() !== layer;

// ---------- Удалённый стол ----------

// Стол свернули, развернули или к нему вернулись — Сэнди снова у своей цели, а если её не видно — дома.
// Отключились — нет: туда её уводит реакция remote:disconnect (к карте, откуда возвращаться)
const REMOTE_VIEWS = ['remote:minimize', 'remote:restore', 'remote:reconnect'];
on('*', (name) => {
  if (!running || !REMOTE_VIEWS.includes(name)) return;
  if (current?.mode === 'free' && name !== current.waitFor) sandy.stand(spot, { orHome: true });
});

// Шаг идёт на столе сеснея (remote: true), а стола не видно
const isAway = ({ remote: onRemote }) => Boolean(onRemote) && remote.isAway();

// ---------- Клик по аватару ----------

// 0) особое действие шага (onAvatarClick, если игрок там, где идёт шаг);
// а) печатается — допечатать; б) в очереди шага есть что-то дальше — к нему сразу (sandy.nudge);
// в) иначе — напоминание, что делать (не на том слое / стол не виден — позвать туда)
on('sandy:click', () => {
  if (!running || !current) return;
  const astray = isAstray(current);
  const away = isAway(current);
  if (current.onAvatarClick && !astray && !away) current.onAvatarClick(api);
  else if (sandy.nudge()) return;
  else if (astray) emit(`map:astray:${current.layer}`, { layer: mapTexts.layers[current.layer] });
  else if (away) emit(`remote:astray:${remote.isOff() ? 'off' : 'mini'}`);
  else if (current.objective) sandy.comment(current.objective);
});
