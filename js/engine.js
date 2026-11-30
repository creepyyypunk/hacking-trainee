// Движок сценария: идёт по шагам story.js, показывает комментарии на события.

import { emit, on, once } from './bus.js';
import { lockTabs, openTab, pulseTab, unlockTabs } from './desktop.js';
import { setMap } from './modules/map.js';
import { beginScript, comment, endScript, sayScript, showSandy } from './sandy.js';
import { loadState, saveState } from './store.js';
import { comments, story } from './story.js';

const HINT_LINES = 2; // на скольких первых репликах висит «клик — дальше»

let startIndex = 0;
let current = null; // текущий шаг
let running = false;

// То, что доступно в onEnter/onDone
const api = { pulseTab, comment, emit };

// ---------- Запуск ----------

// Выбирает, с какого шага начать, и восстанавливает замки вкладок и состояние карты.
// Возвращает true, если сработал прыжок ?step=<id>.
export function prepareStory() {
  const jump = new URLSearchParams(location.search).get('step');
  const jumpIndex = story.findIndex((step) => step.id === jump);
  if (jump && jumpIndex < 0) {
    console.warn(`?step=${jump}: нет такого шага. Есть: ${story.map((step) => step.id).join(', ')}`);
  }

  startIndex = jumpIndex >= 0 ? jumpIndex : savedIndex();
  // Они зависят от всех пройденных шагов, поэтому проигрываем их по порядку
  story.slice(0, startIndex + 1).forEach(applyState);
  return jumpIndex >= 0;
}

function savedIndex() {
  const { step, stepDone } = loadState();
  const index = story.findIndex((item) => item.id === step);
  if (index < 0) return 0;
  return stepDone ? index + 1 : index;
}

export async function startStory() {
  running = true;
  await showSandy();
  for (let i = startIndex; i < story.length; i++) {
    await runStep(story[i], story[i + 1]);
  }
  current = null;
}

// ---------- Шаги ----------

async function runStep(step, nextStep) {
  current = step;
  saveState({ step: step.id, stepDone: false });
  applyState(step);
  // Подписываемся заранее: событие может случиться, пока идут реплики
  const awaited = step.waitFor ? once(step.waitFor) : null;
  if (step.tab) openTab(step.tab);
  step.onEnter?.(api);

  const lines = step.lines ?? [];
  if (step.mode === 'script') {
    beginScript();
    for (const [i, line] of lines.entries()) {
      await sayScript({
        ...line,
        spotlight: line.spotlight ?? step.spotlight,
        choice: i === lines.length - 1 ? step.choice : undefined,
        hint: takeHint(),
      });
    }
    // Между двумя script-шагами подряд затемнение не мигает
    if (nextStep?.mode !== 'script') await endScript();
  } else {
    for (const line of lines) await comment(line);
  }

  await awaited;
  step.onDone?.(api);
  saveState({ stepDone: true });
  emit(`step:done:${step.id}`);
}

function applyState(step) {
  if (step.lockTabs) lockTabs(step.lockTabs);
  if (step.unlockTabs) unlockTabs(step.unlockTabs);
  if (step.map) setMap(step.map);
}

function takeHint() {
  const shown = loadState().hintsShown ?? 0;
  if (shown >= HINT_LINES) return false;
  saveState({ hintsShown: shown + 1 });
  return true;
}

// ---------- Комментарии ----------

on('*', (name) => {
  if (!running) return;

  const line = findComment(name);
  if (line) comment(line);

  // Шаг ждёт одну вкладку, а открыли другую
  const awaited = current?.mode === 'free' ? current.waitFor : null;
  if (awaited?.startsWith('tab:open:') && name.startsWith('tab:open:') && name !== awaited) {
    emit(name.replace('tab:open:', 'tab:early:'));
  }
});

const lastLines = new Map(); // ключ → прошлая реплика: подряд одну и ту же не повторяем

function findComment(name) {
  const key = name in comments ? name : name.replace(/[^:]+$/, '*');
  let fitting = [comments[key] ?? []].flat().filter((line) => !line.step || line.step === current?.id);
  if (fitting.length > 1) fitting = fitting.filter((line) => line !== lastLines.get(key));
  const line = fitting[Math.floor(Math.random() * fitting.length)];
  if (line) lastLines.set(key, line);
  return line;
}
