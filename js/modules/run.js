// Панель хода: заголовок, этапы, полоса и лог. Отправка Разведчика, сборка Химеры, взлом станции.

import { animate, wait } from '../clock.js';
import { glitch } from '../effects.js';
import { play } from '../sound.js';

export function createRun({ idle, stages }) {
  const el = document.createElement('section');
  el.className = 'run';
  el.setAttribute('aria-live', 'polite');
  el.innerHTML = `
    <p class="run-title"><span class="glitch"></span></p>
    <ol class="run-stages"></ol>
    <div class="run-bar"><div class="run-fill"></div></div>
    <ol class="run-log"></ol>`;

  const titleEl = el.querySelector('.run-title .glitch');
  const fillEl = el.querySelector('.run-fill');
  const logEl = el.querySelector('.run-log');
  const stageEls = stages.map((text) => addItem(el.querySelector('.run-stages'), text));

  function addItem(list, text) {
    const item = document.createElement('li');
    item.textContent = text;
    list.append(item);
    return item;
  }

  function setTitle(text) {
    titleEl.dataset.text = text;
    titleEl.textContent = text;
    return titleEl;
  }

  function reset() {
    el.classList.remove('is-failed', 'is-done');
    logEl.replaceChildren();
    fillEl.style.transform = '';
    stageEls.forEach((item) => { item.className = ''; });
    setTitle(idle);
  }

  const log = (text) => addItem(logEl, `› ${text}`);

  // Этап начался; полоса за ms идёт от from до to (доли 0…1)
  function start(index, ms, [from, to]) {
    stageEls[index].className = 'is-active';
    fillEl.style.transform = `scaleX(${to})`;
    animate(fillEl, { transform: [`scaleX(${from})`, `scaleX(${to})`] }, { duration: ms, easing: 'linear' });
    play('dot');
  }

  // Этап целиком: строки лога равномерно
  async function stage(index, lines, ms, range) {
    start(index, ms, range);
    for (const line of lines) {
      log(line);
      await wait(ms / lines.length);
    }
  }

  const pass = (index) => { stageEls[index].className = 'is-passed'; };

  function fail(index, text, ms) {
    stageEls[index].className = 'is-failed';
    el.classList.add('is-failed');
    return glitch(setTitle(text), ms);
  }

  function done(text) {
    el.classList.add('is-done');
    fillEl.style.transform = 'scaleX(1)';
    stageEls.forEach((item) => { item.className = 'is-passed'; });
    return setTitle(text);
  }

  // Доля полосы для этапа index, если все этапы равны
  const range = (index) => [index / stages.length, (index + 1) / stages.length];

  reset();
  return { el, reset, setTitle, log, start, stage, pass, fail, done, range };
}
