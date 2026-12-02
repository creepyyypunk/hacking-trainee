// Блёстки поверх обоев удалённого стола: canvas 2D, мягкие падающие частицы. Под окнами и панелью задач.
// Цикл — через clock.loop (фоновый): работает скорость отладчика, прыжок его останавливает.
// Пауза, пока стол не на экране или вкладка браузера скрыта. Медленное железо — частиц становится меньше.

import { getSpeed, loop } from '../../clock.js';
import { SPARKLES as S } from '../../remote-config.js';

const COLORS = ['255 255 255', '255 214 232', '255 236 244']; // белый и светло-розовые

// Мягкая точка заранее: рисовать градиент каждый кадр дорого
function makeSprite(rgb) {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const gradient = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gradient.addColorStop(0, `rgb(${rgb} / 1)`);
  gradient.addColorStop(0.25, `rgb(${rgb} / .85)`);
  gradient.addColorStop(0.55, `rgb(${rgb} / .25)`);
  gradient.addColorStop(1, `rgb(${rgb} / 0)`);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);
  return canvas;
}

const between = (min, max) => min + Math.random() * (max - min);

// canvas — на весь экран станции; возвращает { start, stop, destroy }
export function createSparkles(canvas) {
  const ctx = canvas.getContext('2d');
  const sprites = COLORS.map(makeSprite);
  const particles = [];
  let width = 0;
  let height = 0;
  let dpr = 1;
  let quality = 1;     // доля частиц: падает на медленном железе
  let wanted = false;  // стол на экране
  let stopLoop = null;
  let last = null;     // время прошлого кадра (игровое)
  let slow = { frames: 0, real: 0 }; // замер fps: кадров и настоящих мс

  // ---------- Частицы ----------

  function spawn(atTop) {
    const glow = Math.random() < S.glowShare;
    return {
      x: Math.random() * width,
      y: atTop ? -between(4, 40) : Math.random() * height,
      r: between(S.radius[0], S.radius[1]),
      alpha: between(S.alpha[0], S.alpha[1]),
      fall: between(S.fall[0], S.fall[1]),               // px/с
      sway: between(S.sway[0], S.sway[1]),               // амплитуда покачивания, px
      swayRate: between(0.25, 0.7),                     // покачиваний в секунду
      twinkleRate: between(0.4, 1.4),                   // мерцание
      phase: Math.random() * Math.PI * 2,
      sprite: sprites[Math.floor(Math.random() * sprites.length)],
      glow,
      flareAt: glow ? between(0, S.flareEvery[1]) : Infinity, // через сколько секунд вспыхнет
      age: 0,
    };
  }

  // Плотность — от площади: на экране станции 1390×760 выходит ~75
  const target = () => Math.round(Math.max(S.min, Math.min(S.max, width * height * S.density)) * quality);

  function fill() {
    const count = target();
    while (particles.length < count) particles.push(spawn(false));
    particles.length = Math.min(particles.length, count);
  }

  // ---------- Размер ----------

  function resize() {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width) return; // стол спрятан — размеров нет
    dpr = Math.min(window.devicePixelRatio || 1, S.maxDpr);
    width = rect.width;
    height = rect.height;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    // Частицы, которые теперь за краем, — заново
    for (const [i, p] of particles.entries()) if (p.x > width || p.y > height) particles[i] = spawn(false);
    fill();
  }

  const observer = new ResizeObserver(resize);
  observer.observe(canvas);

  // ---------- Кадр ----------

  function step(time) {
    const dt = last === null ? 0 : Math.min((time - last) / 1000, 0.1); // после паузы — без скачка
    last = time;
    measure(dt);

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    for (const [i, p] of particles.entries()) {
      p.age += dt;
      p.y += p.fall * dt;
      if (p.y - p.r * 4 > height) {
        particles[i] = spawn(true); // ушла вниз — новая сверху
        continue;
      }
      draw(p);
    }
    ctx.globalAlpha = 1;
    return true;
  }

  function draw(p) {
    const x = p.x + Math.sin(p.age * p.swayRate * Math.PI * 2 + p.phase) * p.sway;
    const twinkle = 0.65 + 0.35 * Math.sin(p.age * p.twinkleRate * Math.PI * 2 + p.phase * 1.7);
    const size = p.r * 4; // спрайт с мягким краем шире самой точки
    ctx.globalAlpha = p.alpha * twinkle;
    ctx.drawImage(p.sprite, x - size / 2, p.y - size / 2, size, size);

    if (!p.glow) return;
    // Короткое «сияние»: вспышка и тонкий крестик
    const since = p.age - p.flareAt;
    if (since > S.flareMs / 1000) {
      p.flareAt = p.age + between(S.flareEvery[0], S.flareEvery[1]);
      return;
    }
    if (since < 0) return;
    const flare = Math.sin((since / (S.flareMs / 1000)) * Math.PI); // 0 → 1 → 0
    const halo = size * (1.6 + flare * 1.6);
    ctx.globalAlpha = 0.55 * flare;
    ctx.drawImage(p.sprite, x - halo / 2, p.y - halo / 2, halo, halo);
    const ray = p.r * (3 + flare * 5);
    ctx.globalAlpha = 0.7 * flare;
    ctx.fillStyle = '#fff';
    ctx.fillRect(x - ray, p.y - 0.4, ray * 2, 0.8);
    ctx.fillRect(x - 0.4, p.y - ray, 0.8, ray * 2);
  }

  // Средний fps за окно замера ниже порога — частиц меньше
  function measure(dt) {
    if (!dt) return;
    slow.real += (dt * 1000) / getSpeed(); // ускорение отладчика на замер не влияет
    slow.frames += 1;
    if (slow.real < S.fpsWindow) return;
    const fps = (slow.frames * 1000) / slow.real;
    slow = { frames: 0, real: 0 };
    if (fps >= S.fpsMin || quality <= S.minQuality) return;
    quality = Math.max(S.minQuality, quality * S.qualityStep);
    fill();
  }

  // ---------- Пауза ----------

  function sync() {
    const run = wanted && !document.hidden;
    if (run && !stopLoop) {
      last = null;
      slow = { frames: 0, real: 0 };
      resize();
      stopLoop = loop(step, { background: true });
    } else if (!run && stopLoop) {
      stopLoop();
      stopLoop = null;
    }
  }

  document.addEventListener('visibilitychange', sync);

  return {
    start() {
      wanted = true;
      sync();
    },
    stop() {
      wanted = false;
      sync();
    },
    destroy() {
      wanted = false;
      sync();
      observer.disconnect();
      document.removeEventListener('visibilitychange', sync);
    },
    getCount: () => particles.length,
  };
}
