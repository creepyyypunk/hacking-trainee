// JS-часть эффектов. Стили — в css/effects.css.

import { animate, finished, loop, now, wait } from './clock.js';

// Классы, которые эффекты вешают на время: после прыжка они не должны остаться
const TEMPORARY = ['is-glitching', 'crt-on', 'scanlines', 'scanlines-fade', 'is-slamming'];

export function reset() {
  for (const name of TEMPORARY) {
    document.querySelectorAll(`.${name}`).forEach((el) => el.classList.remove(name));
  }
  document.querySelectorAll('.tear').forEach((el) => el.remove());
}

// 1. Глитч. У элемента должен быть класс .glitch и data-text.
export async function glitch(el, ms = 800) {
  el.classList.add('is-glitching');
  await wait(ms);
  el.classList.remove('is-glitching');
}

// 2. Расшифровка: случайные символы слева направо превращаются в текст.
const GLYPHS = 'АБВГДЖЗИКЛПФЦЧШЭЮЯ0123456789#$%&*<>/\\{}[]=+';
const decryptRuns = new WeakMap(); // элемент → номер запуска: новый отменяет прошлый
const randomGlyph = () => GLYPHS[Math.floor(Math.random() * GLYPHS.length)];

export function decryptText(el, text, ms = 1400) {
  el.classList.add('decrypt');
  const chars = [...text];
  const start = now();
  const run = (decryptRuns.get(el) ?? 0) + 1;
  let lastDraw = -Infinity;
  decryptRuns.set(el, run);

  return new Promise((resolve) => {
    loop((time) => {
      if (decryptRuns.get(el) !== run) {
        resolve();
        return false;
      }
      const progress = Math.min(1, (time - start) / ms);
      if (progress === 1) {
        el.textContent = text;
        resolve();
        return false;
      }
      // Шум меняем ~25 раз в секунду: чаще глаз всё равно не читает
      if (time - lastDraw > 40) {
        lastDraw = time;
        const opened = Math.floor(progress * chars.length);
        el.textContent = chars
          .map((ch, i) => (i < opened || ch === ' ' || ch === '\n' ? ch : randomGlyph()))
          .join('');
      }
      return true;
    });
  });
}

// 3. CRT-включение экрана. Завершается, когда экран раскрылся;
// сканлайны после этого ещё немного уходят сами.
export async function crtOn(screen, ms = 900) {
  const scanMs = ms + 900;
  screen.style.setProperty('--crt-ms', `${ms}ms`);
  screen.style.setProperty('--scanlines-ms', `${scanMs}ms`);
  screen.classList.add('crt-on', 'scanlines', 'scanlines-fade');
  await wait(ms);
  screen.classList.remove('crt-on');
  wait(scanMs - ms).then(() => screen.classList.remove('scanlines', 'scanlines-fade'));
}

// 4. Разрыв: экран рвётся по ломаной линии на две половины.
// showNext вызывается, когда копии уже закрыли экран, — под ними меняем сцену.
export async function tearScreen(screen, showNext, ms = 1000) {
  const line = makeTearLine();
  const reversed = [...line].reverse();
  const layer = document.createElement('div');
  layer.className = 'tear';
  layer.inert = true;

  const top = makeHalf(screen, `0% 0%, 100% 0%, ${toPolygon(reversed)}`, line);
  const bottom = makeHalf(screen, `${toPolygon(line)}, 100% 100%, 0% 100%`, line);
  layer.append(top, bottom);
  document.body.append(layer);
  showNext();

  // Сначала рывки в стороны, потом половины разлетаются
  const fly = (dir) => [
    { offset: 0, transform: 'none' },
    { offset: 0.08, transform: `translateX(${14 * dir}px)` },
    { offset: 0.16, transform: `translateX(${-8 * dir}px)` },
    { offset: 0.24, transform: `translate(${18 * dir}px, ${-5 * dir}px)` },
    { offset: 0.4, transform: `translate(${18 * dir}px, ${-7 * dir}px)`, easing: 'cubic-bezier(.6, 0, .9, .5)' },
    { offset: 1, transform: `translate(${5 * dir}%, ${-115 * dir}%) rotate(${-4 * dir}deg)` },
  ];
  const options = { duration: ms, fill: 'forwards' };
  animate(top, fly(1), options);
  animate(bottom, fly(-1), options);

  await wait(ms);
  layer.remove();
}

// Точки обрыва в процентах экрана, слева направо
function makeTearLine(segments = 16) {
  const points = [];
  for (let i = 0; i <= segments; i++) {
    const x = (i / segments) * 100;
    const slope = (x - 50) * -0.12;
    const jag = (i % 2 ? 1 : -1) * (1 + Math.random() * 4);
    points.push([x, 50 + slope + jag]);
  }
  return points;
}

const toPolygon = (points) => points.map(([x, y]) => `${x}% ${y}%`).join(', ');

function makeHalf(screen, polygon, line) {
  const half = screen.cloneNode(true);
  half.removeAttribute('id');
  half.querySelectorAll('[id]').forEach((el) => el.removeAttribute('id'));
  half.classList.add('tear-half');
  half.style.clipPath = `polygon(${polygon})`;

  const points = line.map(([x, y]) => `${x},${y}`).join(' ');
  half.insertAdjacentHTML(
    'beforeend',
    `<svg class="tear-edge" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
       <polyline points="${points}"/>
     </svg>`,
  );
  return half;
}

// 5. Сканлайны — только CSS: класс .scanlines на экране.

// 6. Штамп: с размаху впечатывается, потом глитчит его текст.
export async function stamp(el, textEl) {
  el.hidden = false;
  el.classList.add('is-slamming');
  await wait(260);
  el.classList.remove('is-slamming');
  shake(el.parentElement, 4, 200);
  await glitch(textEl, 700);
}

// ---------- Вспомогательные анимации ----------

export function fadeIn(el, ms) {
  return finished(animate(el, { opacity: [0, 1] }, { duration: ms, easing: 'ease-out' }));
}

// Остаётся невидимым: прячь элемент через hidden после завершения
export function fadeOut(el, ms) {
  return finished(animate(el, { opacity: [1, 0] }, { duration: ms, easing: 'ease-in', fill: 'forwards' }));
}

// Плавно переводит элемент в новое состояние: change() меняет классы/содержимое,
// а размер, скругление и фон анимируются от старых значений к новым.
export function morph(el, change, ms) {
  const before = boxState(el);
  change();
  const after = boxState(el);
  return finished(animate(el, [before, after], { duration: ms, easing: 'cubic-bezier(.65, 0, .2, 1)' }));
}

function boxState(el) {
  const style = getComputedStyle(el);
  return {
    width: style.width,
    height: style.height,
    borderRadius: style.borderRadius,
    backgroundColor: style.backgroundColor,
    borderColor: style.borderColor,
  };
}

// Тряска (ошибка входа, удар штампа). Новый вызов отменяет предыдущий.
const shakes = new WeakMap();

export function shake(el, px = 8, ms = 380) {
  shakes.get(el)?.cancel();
  const steps = [0, -1, 1, -0.75, 0.75, -0.4, 0.4, 0];
  const animation = animate(
    el,
    steps.map((k) => ({ transform: `translateX(${k * px}px)` })),
    { duration: ms, easing: 'ease-out' },
  );
  shakes.set(el, animation);
}
