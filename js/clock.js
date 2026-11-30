// Игровые часы. ВСЕ таймеры, покадровые циклы и анимации игры идут через этот файл —
// иначе они не ускорятся, не пропустятся и не остановятся при прыжке (см. «Отладчик» в CLAUDE.md).
// CSS-длительности ускоряет переменная --time (base.css): calc(.4s * var(--time)).

const JUMP_MS = 60_000; // на сколько «Пропустить» проматывает время за раз

let speed = 1;
let gameBase = performance.now(); // игровое время в момент realBase
let realBase = gameBase;
let epoch = 0;                    // растёт при stopAll: старые ожидания больше не сработают

const timers = new Set(); // { due, fn, every, handle }
const loops = new Set();  // { step, background, handle }

// Игровое время, мс: при x2 идёт вдвое быстрее настоящего
export const now = () => gameBase + (performance.now() - realBase) * speed;

// ---------- Таймеры ----------

// after и every возвращают функцию остановки
export const after = (ms, fn) => addTimer(ms, fn, null);
export const every = (ms, fn) => addTimer(ms, fn, ms);
export const wait = (ms) => new Promise((resolve) => { after(ms, resolve); });

function addTimer(ms, fn, period) {
  const timer = { due: now() + ms, fn, every: period, handle: 0 };
  timers.add(timer);
  arm(timer);
  return () => stopTimer(timer);
}

function arm(timer) {
  clearTimeout(timer.handle);
  timer.handle = setTimeout(() => fire(timer), Math.max(0, (timer.due - now()) / speed));
}

function fire(timer) {
  if (!timers.has(timer)) return;
  if (timer.every) {
    timer.due = now() + timer.every;
    arm(timer);
  } else {
    stopTimer(timer);
  }
  timer.fn();
}

function stopTimer(timer) {
  clearTimeout(timer.handle);
  timers.delete(timer);
}

// ---------- Покадровые циклы ----------

// step(now) вызывается каждый кадр, пока не вернёт false. Возвращает функцию остановки.
// background — бесконечный фон (покачивание узлов): «Пропустить» его не ждёт.
export function loop(step, { background = false } = {}) {
  const item = { step, background, handle: 0 };
  loops.add(item);
  schedule(item);
  return () => stopLoop(item);
}

function schedule(item) {
  item.handle = requestAnimationFrame(() => {
    runLoop(item);
    if (loops.has(item)) schedule(item);
  });
}

function runLoop(item) {
  if (item.step(now()) === false) stopLoop(item);
}

function stopLoop(item) {
  cancelAnimationFrame(item.handle);
  loops.delete(item);
}

// ---------- Анимации (element.animate) ----------

export function animate(el, keyframes, options) {
  const animation = el.animate(keyframes, options);
  animation.playbackRate = speed;
  return animation;
}

// Промис: анимация доиграла или её отменили. После stopAll не завершится никогда.
export function finished(animation) {
  const era = epoch;
  return new Promise((resolve) => {
    const done = () => { if (era === epoch) resolve(); };
    animation.finished.then(done, done);
  });
}

// Анимации из JS, без CSS-анимаций и переходов
const scripted = () => document.getAnimations()
  .filter((item) => !(item instanceof CSSAnimation) && !(item instanceof CSSTransition));

const isRunning = (animation) => animation.playState === 'running'
  && animation.effect.getComputedTiming().endTime !== Infinity;

// ---------- Управление ----------

export const getSpeed = () => speed;

export function setSpeed(value) {
  const ratio = value / speed;
  gameBase = now();
  realBase = performance.now();
  speed = value;
  timers.forEach((timer) => arm(timer));
  // CSS-анимации пересчитает --time; то, что уже бежит само, — только так
  document.getAnimations()
    .filter((item) => !(item instanceof CSSAnimation) && item.playState === 'running')
    .forEach((item) => item.updatePlaybackRate(item.playbackRate * ratio));
  document.documentElement.style.setProperty('--time', String(1 / value));
}

// Мгновенно завершает всё, что сейчас идёт. Возвращает false, если завершать нечего.
export function fastForward() {
  const dueTimers = [...timers].filter((timer) => !timer.every).sort((a, b) => a.due - b.due);
  const activeLoops = [...loops].filter((item) => !item.background);
  if (!dueTimers.length && !activeLoops.length && !scripted().some(isRunning)) return false;

  gameBase += JUMP_MS;
  document.getAnimations().filter(isRunning).forEach((item) => item.finish());
  // Один мог остановить другой, пока до него дошла очередь
  for (const item of activeLoops) if (loops.has(item)) runLoop(item);
  for (const timer of dueTimers) fire(timer);
  return true;
}

// Останавливает все таймеры, циклы и анимации. Код, который ждал их через await,
// просто никогда не продолжится — прибирают за ним reset() модулей.
export function stopAll() {
  epoch += 1;
  [...timers].forEach(stopTimer);
  [...loops].forEach(stopLoop);
  scripted().forEach((item) => item.cancel());
}

// Сколько всего сейчас живёт (для отладчика: после прыжков числа не должны расти)
export function getStats() {
  return { timers: timers.size, loops: loops.size, animations: scripted().filter(isRunning).length };
}
