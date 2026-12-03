// Движок сценария: идёт по шагам story.js, показывает комментарии на события.
// Прыжок на любой шаг без перезагрузки — goTo(id).

import { emit, on } from './bus.js';
import * as cards from './cards.js';
import {
  after, fastForward, now, stopAll,
} from './clock.js';
import { isDev } from './config.js';
import * as desktop from './desktop.js';
import { ENDGAME_REACTIONS } from './data/endgame.js';
import * as effects from './effects.js';
import * as intro from './intro.js';
import * as blackwall from './modules/blackwall.js';
import * as builder from './modules/builder.js';
import * as decrypt from './modules/decrypt.js';
import * as endgame from './modules/endgame.js';
import * as final from './modules/final.js';
import * as geranka from './modules/geranka.js';
import * as girls from './modules/girls.js';
import * as keygame from './modules/keygame.js';
import * as map from './modules/map.js';
import * as phone from './modules/phone.js';
import * as remote from './modules/remote/desk.js';
import * as scout from './modules/scout.js';
import * as tgtool from './modules/telegram.js';
import * as music from './music.js';
import * as sandy from './sandy.js';
import * as screens from './screens.js';
import * as settings from './settings.js';
import * as sound from './sound.js';
import { loadState, saveState } from './store.js';
import { comments, mapTexts, story } from './story.js';
import { pick } from './text.js';

const HINT_LINES = 2;   // на скольких первых репликах висит «клик — дальше»
const SKIP_LIMIT = 500; // страховка: «Пропустить» не крутится вечно
const QUEUE_GAP = 4000; // реакции с queue: не чаще раза в столько
const QUEUE_RETRY = 300; // Сэнди занята сюжетом — проверить снова через столько

// У модуля есть reset() — исходное состояние — и applyState(state), если ему есть что применять.
// Порядок важен: окно раздела (desktop) открывается, когда состояние карты уже готово.
// Новый раздел — добавить сюда перед desktop. Стол (remote) — тоже до desktop: развернувшись, он закрывает
// вкладку, а вкладка из setup, открываясь, сворачивает стол. Атака девочек (girls) — до всех, кто рисует себя по ней.
// Мини-игра ключа (keygame) — до дешифратора: он рисует её в своём окне.
// Глава 4: плашка финала (final) — после desktop: видна она или нет, решают открытая вкладка и вид стола;
// заслон (blackwall) — поверх всего; эндгейм (endgame, простой без действий) — последним.
// Музыка (music), звук (sound) и панель настроек (settings) — только reset: снять слои заслона и гераньки,
// погасить глитчи и приглушение музыки, закрыть панель.
const MODULES = [
  music, sound, settings, effects, sandy, screens, intro, cards, map, phone, girls, scout, builder, keygame, decrypt, tgtool, geranka, remote,
  desktop, final, blackwall, endgame,
];

let current = null; // текущий шаг
let running = false;
let runId = 0;      // номер прохода: старый после прыжка узнаёт, что его заменили
let offAwaited = null;
let spot = null;    // { anchor, placement } — где Сэнди сейчас место на этом шаге
let queued = [];    // реакции с queue, ждущие своей очереди: { line, data }
let queueTimer = null;
let queueShown = -Infinity; // когда показали последнюю из очереди
let talking = null; // шаг, чья очередь реплик ещё идёт: реакции из очереди её не опережают
// Сюжетная цепочка текущего шага: { step, typed: Set реплик, допечатанных до конца, told }. told — сказана: ВСЕ
// реплики допечатаны и показаны до конца (или шаг уже кончился). Действия игрока её сказанной не делают.
// Напоминания (objective по клику, реакции с remind) звучат только о сказанном — см. isTold
let chain = null;

// То, что доступно в onEnter/onDone/onAvatarClick и в onStart реплики.
// apply(fill) — правка состояния посреди шага: fill(state) заполняет пустой state (как setup), модули применяют
const api = {
  comment: sandy.comment, compute: sandy.compute, isSaying: sandy.isSaying, emit, apply: applyPatch,
};

export const getCurrent = () => current;

// ---------- Запуск ----------

export function startStory() {
  // ?step=<id> — прыжок на шаг, только в режиме разработчика (localhost или ?dev): на проде без ?dev не работает
  const jump = isDev() && new URLSearchParams(location.search).get('step');
  if (jump && goTo(jump)) return;

  // Вход уже пройден — короткая версия, дальше с сохранённого места.
  // Игра пройдена (глава 4) — после неё сразу эндгейм (resumeStep)
  const back = loadState().finished || savedIndex() > 0;
  play(back ? story.find((step) => step.aside) : story[0]);
}

function savedIndex() {
  const { step, stepDone } = loadState();
  const saved = story.find((item) => item.id === step);
  if (!saved) return 0;
  const target = stepDone ? nextOf(saved) : saved;
  return target ? story.indexOf(target) : story.length;
}

// С какого шага продолжать после «welcome back». Игра пройдена — с шага ending (эндгейм); сценарий пройден —
// с последнего
function resumeStep() {
  const ending = loadState().finished && story.find((step) => step.ending);
  return ending || (story.slice(savedIndex()).find((step) => !step.intro) ?? story.at(-1));
}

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
  queued = [];
  queueTimer = null; // сам таймер остановил stopAll
  queueShown = -Infinity;
  talking = null;
  chain = null;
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
  let fresh = true; // первый шаг после прыжка или запуска: его setup применяется целиком
  while (step) {
    const jumpTo = await runStep(step, live, fresh);
    fresh = false;
    step = jumpTo ? story.find((item) => item.id === jumpTo) : nextOf(step);
  }
  current = null;
}

// Возвращает id шага, на который увёл shortcut
async function runStep(step, live, fresh) {
  const shortcuts = step.shortcuts ?? {};
  current = step;
  spot = step;
  talking = step;
  chain = { step, typed: new Set(), told: false };
  markTyped(); // реплик нет (или шаг входа) — сказано сразу
  sandy.dropStory(); // недоговорённое прошлым шагом после реакции уже не вернётся
  sandy.endCompute();
  // «welcome back» — не место в сценарии, прогресс не трогает
  if (!step.aside) saveState({ step: step.id, stepDone: false });
  emit(`step:start:${step.id}`);
  // Подписываемся заранее: событие может случиться, пока идут реплики
  const awaited = awaitEvents([step.waitFor, ...Object.keys(shortcuts)].filter(Boolean));
  let ended = null; // каким событием кончился шаг
  // Выполненные действия очереди и onStart реплик; over — шаг кончился
  const talk = { acted: new Set(), started: new Set(), over: false };
  const state = buildState(step);
  if (step.stay && !fresh) keepPlace(state);
  for (const module of MODULES) module.applyState?.(state);
  // Сюжетный трек — после applyState: вкладка «Геранька» и заслон уже на месте, их слои музыки сильнее
  music.setTrack('story', step.music);
  if (state.sandy) await live(sandy.showSandy());
  step.onEnter?.(api);

  if (step.mode === 'script') {
    await runScript(step, live, talk);
    if (talking === step) talking = null;
    if (chain?.step === step) chain.told = true;
    if (step.waitFor) await live(awaited);
  } else {
    // Реплики ничего не ждут: шаг кончается по событию, а без waitFor — когда всё сказано
    const said = runTalk(step, live, talk).then(() => {
      if (talking === step) talking = null;
    });
    ended = await live(step.waitFor ? awaited : Promise.race([said, awaited]));
    // Шаг кончился раньше, чем очередь дошла до действий и разблокировок, — они всё равно выполняются, по порядку
    talk.over = true;
    for (const line of step.lines ?? []) {
      if (line.action && !talk.acted.has(line)) doAction(line, talk);
      else startLine(line, talk);
    }
  }
  offAwaited?.();

  step.onDone?.(api);
  if (!step.aside) saveState({ stepDone: true });
  emit(`step:done:${step.id}`);
  return shortcuts[ended];
}

// Блокирующий режим: только экскурсия и вербовка этапа 2
async function runScript(step, live, talk) {
  const lines = step.lines ?? [];
  sandy.beginScript();
  for (const [i, line] of lines.entries()) {
    await live(sandy.sayScript({
      ...line,
      spotlight: line.spotlight ?? step.spotlight,
      choice: i === lines.length - 1 ? step.choice : undefined,
      hint: takeHint(),
      onStart: () => startLine(line, talk),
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
  if (step.calm) await live(untilCalm(step));
  if (lines[0]?.anchor) [spot] = lines;
  await live(sandy.stand(spot));
  for (const [i, line] of lines.entries()) {
    if (!isCurrent()) return;
    if (line.action) {
      doAction(line, talk);
      continue;
    }
    if (line.anchor) spot = line;
    await live(sandy.say(line, {
      spot,
      hasNext: () => isCurrent() && lineAfter(i),
      onStart: () => startLine(line, talk),
      onTyped: () => markTyped(step, line),
    }));
  }
}

// Реплика шага допечатана до конца. Допечатаны все — цепочка сказана
function markTyped(step = current, line = null) {
  if (chain?.step !== step) return;
  if (line) chain.typed.add(line);
  const lines = step.intro ? [] : (step.lines ?? []).filter((item) => !item.action);
  if (step.mode !== 'script' && lines.every((item) => chain.typed.has(item))) chain.told = true;
}

// Сказано ли то, о чём напоминают: цепочка шага id договорена. Шаг уже пройден (он раньше текущего) — да
function isTold(id) {
  if (!current) return true;
  if (current.id === id) return chain?.step === current && chain.told;
  const at = story.findIndex((step) => step.id === id);
  return at >= 0 && story.indexOf(current) > at;
}

// calm у шага: очередь шага ждёт, пока Сэнди договорит все реакции — и те, что на экране, и те, что ждут своей
// очереди (queue). На это время шаг не держит очередь реакций (talking), иначе они бы ждали его, а он — их
function untilCalm(step) {
  if (talking === step) talking = null;
  return new Promise((resolve) => {
    const check = () => {
      if (current !== step) return;
      if (queued.length || queueTimer || sandy.isReacting() || sandy.isBusy()) {
        after(QUEUE_RETRY, check);
        return;
      }
      if (!talking) talking = step;
      resolve();
    };
    check();
  });
}

function doAction(line, talk) {
  talk.acted.add(line);
  line.action(api);
}

// onStart реплики (разблокировка, о которой она говорит): один раз, с началом печати — даже если потом
// реакция поставит её на паузу и она напечатается заново
function startLine(line, talk) {
  if (!line.onStart || talk.started.has(line)) return;
  talk.started.add(line);
  line.onStart(api);
}

// Правка состояния посреди шага (api.apply). Чего в правке нет, модули не трогают
function applyPatch(fill) {
  const state = emptyState();
  state.sandy = true; // иначе sandy.applyState её спрячет
  fill(state);
  for (const module of MODULES) module.applyState?.(state);
}

// Каким всё должно быть к началу шага. Модули получают это через applyState;
// чего в состоянии нет, то не трогают (при прыжке перед этим был reset).
const emptyState = () => ({
  tabs: {}, map: {}, phone: {}, scout: {}, builder: {}, remote: {}, decrypt: {}, girls: {}, geranka: {}, keygame: {},
  final: {}, blackwall: {}, endgame: {},
});

function buildState(step) {
  const state = emptyState();
  // «welcome back» показывают поверх того места, куда потом вернутся
  if (step.aside) resumeStep().setup(state);
  step.setup(state);
  return state;
}

// stay у шага: при обычном проходе он игрока не переносит — открытая вкладка, вид стола, его окна, папка и чат
// остаются, как были (игрок туда пришёл сам), статусы девочек — тоже. При прыжке setup применяется целиком
function keepPlace(state) {
  delete state.tabs.open;
  for (const key of ['view', 'windows', 'folder', 'note', 'photo', 'chat', 'at']) delete state.remote[key];
  // Как далеко зашла каждая девочка, решает только сам игрок (кому отправил ссылку, кого снёс). Иначе setup шага
  // («первая запустила бота») двигал бы девочку, которой ссылку никто не слал
  delete state.girls.status;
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

  const line = !isHushed(name) && findComment(name);
  if (line === UNTOLD) sandy.showStory(); // напоминание о недоговорённом — вместо него договариваем сюжет
  else if (line?.idle) { if (isQuiet()) sandy.comment(line, { data }); } // только если Сэнди молчит
  else if (line?.queue) enqueue(line, data);
  else if (line) sandy.comment(line, { data });

  // Шаг ждёт одну вкладку, а открыли другую
  const awaited = current?.mode === 'free' ? current.waitFor : null;
  if (awaited?.startsWith('tab:open:') && name.startsWith('tab:open:') && name !== awaited) {
    emit(name.replace('tab:open:', 'tab:early:'));
  }
});

// hush у реплики шага: пока она на экране, эти реакции молчат (реплика как раз объявляет, что элемент открыт).
// Имя события целиком или «префикс:*»
const fitsName = (pattern, name) => pattern === name || (pattern.endsWith('*') && name.startsWith(pattern.slice(0, -1)));
const isHushed = (name) => (current?.lines ?? [])
  .some((line) => line.hush?.some((pattern) => fitsName(pattern, name)) && sandy.isSaying(line));

// step у реплики — один шаг или массив; нет поля — подходит всегда. when() — ещё и условие (флаг из сохранения)
const fitsStep = ({ step, when }) => (!step || [step].flat().includes(current?.id)) && (!when || when());

// Напоминание есть, но то, о чём оно, ещё не договорено (remind у реакции, см. isTold)
const UNTOLD = Symbol('untold');

function findComment(name) {
  if (current?.endgame) return findEndgame(name);
  const key = name in comments ? name : name.replace(/[^:]+$/, '*');
  const fitting = [comments[key] ?? []].flat().filter(fitsStep);
  // remind у реакции — id шага, чью цепочку она повторяет («говорю же — кэш»): звучит, только когда та договорена
  const told = fitting.filter(({ remind }) => !remind || isTold(remind));
  if (fitting.length && !told.length) return UNTOLD;
  return pick(told, key); // список каждый раз новый — помним по ключу
}

// Сэнди молчит, и ей нечего сказать в ближайшее время: ни цепочки шага, ни очереди реакций
const isQuiet = () => !talking && !queued.length && !queueTimer && sandy.isQuiet();

// Эндгейм (endgame у шага): сюжетные реакции молчат, вместо них — data/endgame.js. Ключ ищется с «*» вместо хвоста
// по одному сегменту: map:open:station → map:open:* → map:*. Не нашлось — тишина; пустой массив — тоже тишина
function findEndgame(name) {
  const parts = name.split(':');
  for (let i = parts.length; i > 0; i--) {
    const key = i === parts.length ? name : `${parts.slice(0, i).join(':')}:*`;
    if (key in ENDGAME_REACTIONS) return pick([ENDGAME_REACTIONS[key]].flat(), key);
  }
  return null;
}

// queue у реакции: такие идут по очереди — не чаще раза в QUEUE_GAP и только когда Сэнди не занята: сюжетная
// реплика и реакция, что сейчас на экране, договариваются первыми (новая их не обрывает). Ничего не теряется:
// ждут, пока не придёт их черёд. Та же реакция уже ждёт или на экране — второй раз не встаёт
function enqueue(line, data) {
  if (sandy.isSaying(line) || queued.some((item) => item.line === line)) return;
  queued.push({ line, data });
  drainQueue();
}

function drainQueue() {
  if (queueTimer || !queued.length) return;
  const gap = queueShown + QUEUE_GAP - now();
  if (gap > 0 || talking || sandy.isBusy() || sandy.isReacting()) {
    queueTimer = after(Math.max(gap, QUEUE_RETRY), () => {
      queueTimer = null;
      drainQueue();
    });
    return;
  }
  const { line, data } = queued.shift();
  queueShown = now();
  sandy.comment(line, { data });
  drainQueue();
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

// Глава 4: шаг идёт на главном экране (main: true), а плашки финала не видно — стол или вкладка закрывают
const isOffMain = ({ main }) => Boolean(main) && !final.isShown();

// ---------- Клик по аватару ----------

// 0) особое действие шага (onAvatarClick, если игрок там, где идёт шаг);
// а) печатается — допечатать; б) в очереди шага есть что-то дальше — к нему сразу (sandy.nudge);
// в) иначе — напоминание, что делать (не на том слое / стол не виден / главный экран закрыт — позвать туда).
// objective — тоже напоминание: только когда цепочка шага договорена (isTold), до этого клик её только торопит
on('sandy:click', () => {
  if (!running || !current) return;
  const astray = isAstray(current);
  const away = isAway(current);
  const offMain = isOffMain(current);
  if (current.onAvatarClick && !astray && !away && !offMain) current.onAvatarClick(api);
  else if (sandy.nudge()) return;
  else if (astray) emit(`map:astray:${current.layer}`, { layer: mapTexts.layers[current.layer] });
  else if (away) emit(`remote:astray:${remote.isOff() ? 'off' : 'mini'}`);
  else if (offMain) emit(`main:astray:${final.hiddenBy()}`);
  else if (current.objective && isTold(current.id)) sandy.comment(current.objective);
});
