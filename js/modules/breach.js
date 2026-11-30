// Мега-проброс и короткий взлом: помехи на весь экран (canvas 2D).
// Сначала «чернила» (код, карта мира, путь) рисуются на отдельный canvas с прозрачным фоном,
// потом он переносится на экран с разъездом RGB, рваными срезами, шумом и вспышками.

import { animate, finished, loop, now } from '../clock.js';
import { CODE_LINES, JUNK } from '../data/breach-code.js';
import { LAND, WATER, WORLD_BOUNDS } from '../data/world.js';
import { decryptText, glitch } from '../effects.js';
import { BREACH, CRACK } from '../map-config.js';

const RED = '229, 72, 77';
const MINT = '124, 224, 195';
const PALE = '201, 203, 206';
const DARK = '7, 8, 9';
const MONO = '"JetBrains Mono", Consolas, monospace';

const rand = (min, max) => min + Math.random() * (max - min);
const randInt = (min, max) => Math.floor(rand(min, max + 1));
const pick = (list) => list[Math.floor(Math.random() * list.length)];
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const smooth = (x) => {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
};

function makeCanvas(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.ceil(width));
  canvas.height = Math.max(1, Math.ceil(height));
  return canvas;
}

// ---------- Слой помех ----------

let active = null; // идущий слой помех

// Убирает слой, если сцену оборвали прыжком
export function resetBreach() {
  active?.dispose();
}

// intensity(t), dim(t) → 0…1; paint(ctx, t) — своё содержимое поверх кода.
// done — время вышло; сам слой убирает remove().
function startFx({ ms, intensity, dim, flashes, codeAlpha, paint, onFrame }) {
  const layer = document.createElement('div');
  const out = document.createElement('canvas');
  layer.className = 'breach';
  layer.append(out);
  document.getElementById('screen-desktop').append(layer);

  const desktop = document.getElementById('desktop-ui');
  const outCtx = out.getContext('2d');
  const ink = makeCanvas(1, 1);
  const inkCtx = ink.getContext('2d');
  const tint = makeCanvas(1, 1); // вполовину меньше: у цветной каймы чёткость не нужна
  const tintCtx = tint.getContext('2d');
  const noises = Array.from({ length: 3 }, makeNoise);

  let quality = 0;
  let W;
  let H;
  let scale;
  let code;

  function resize() {
    W = window.innerWidth;
    H = window.innerHeight;
    scale = Math.min(1, BREACH.maxWidth / W) * BREACH.quality[quality].scale;
    for (const canvas of [out, ink]) {
      canvas.width = Math.ceil(W * scale);
      canvas.height = Math.ceil(H * scale);
    }
    tint.width = Math.ceil(out.width / 2);
    tint.height = Math.ceil(out.height / 2);
    code = makeCode(W, BREACH.quality[quality].code);
  }
  resize();
  window.addEventListener('resize', resize);

  // «Рывок»: набор срезов и сдвигов держится несколько кадров и резко меняется
  let jerk = null;

  function newJerk(t, k) {
    jerk = {
      until: t + rand(35, 120),
      split: k > 0.3 ? (k - 0.3) * rand(4, 22) : 0,
      slices: Array.from({ length: Math.floor(k * k * rand(4, 14)) }, () => ({
        y: rand(0, H),
        h: Math.random() < 0.7 ? rand(2, 18) : rand(18, 80),
        dx: (Math.random() < 0.5 ? -1 : 1) * rand(8, 190) * k,
        red: Math.random() < 0.25,
      })),
      streaks: Array.from({ length: Math.floor(k * rand(0, 5)) }, () => ({
        y: rand(0, H), h: rand(2, 34), row: randInt(0, 120), alpha: rand(0.06, 0.3) * k,
      })),
      flicker: Math.random() < 0.5 ? rand(0, 0.3) * k : 0,
      noise: pick(noises),
      noiseX: randInt(0, 127),
      noiseY: randInt(0, 127),
    };
    // Вместе с помехами дёргается и сам интерфейс под ними
    const jolt = k > 0.55 && Math.random() < 0.6;
    desktop.style.transform = jolt ? `translateX(${rand(-14, 14) * k}px) skewX(${rand(-1.2, 1.2)}deg)` : '';
    desktop.classList.toggle('is-split', k > 0.4 && Math.random() < 0.7);
  }

  function drawInk(t, dt, k) {
    inkCtx.setTransform(1, 0, 0, 1, 0, 0);
    inkCtx.clearRect(0, 0, ink.width, ink.height);
    inkCtx.setTransform(scale, 0, 0, scale, 0, 0);
    drawCode(inkCtx, code, dt, codeAlpha * clamp01(k * 6) * (0.3 + 0.7 * k), H);
    inkCtx.globalAlpha = 1;
    paint?.(inkCtx, t);
  }

  // Плоская цветная копия «чернил», сдвинутая вбок
  function drawFringe(color, dx) {
    tintCtx.globalCompositeOperation = 'copy';
    tintCtx.drawImage(ink, 0, 0, tint.width, tint.height);
    tintCtx.globalCompositeOperation = 'source-in';
    tintCtx.fillStyle = color;
    tintCtx.fillRect(0, 0, tint.width, tint.height);
    outCtx.drawImage(tint, dx * scale, 0, out.width, out.height);
  }

  function drawOut(t, k) {
    const ctx = outCtx;
    const { width, height } = out;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = `rgba(${DARK}, ${dim(t)})`;
    ctx.fillRect(0, 0, width, height);

    if (BREACH.quality[quality].split && jerk.split > 1) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.6;
      drawFringe(`rgb(${RED})`, -jerk.split);
      drawFringe('rgb(70, 190, 215)', jerk.split);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
    }
    ctx.drawImage(ink, 0, 0);

    // Рваные срезы: полоса закрашивается и рисуется заново со сдвигом
    for (const { y, h, dx, red } of jerk.slices) {
      const sy = Math.floor(y * scale);
      const sh = Math.min(Math.ceil(h * scale), height - sy);
      if (sh <= 0) continue;
      ctx.fillStyle = red ? 'rgba(38, 10, 12, .92)' : `rgba(${DARK}, .92)`;
      ctx.fillRect(0, sy, width, sh);
      ctx.drawImage(ink, 0, sy, width, sh, dx * scale, sy, width, sh);
      ctx.fillStyle = `rgba(${red ? RED : PALE}, ${0.35 * k})`;
      ctx.fillRect(0, sy, width, 1);
    }

    // Горизонтальные полосы шума
    ctx.imageSmoothingEnabled = false;
    for (const { y, h, row, alpha } of jerk.streaks) {
      ctx.globalAlpha = alpha;
      ctx.drawImage(jerk.noise, 0, row, 128, 4, 0, y * scale, width, h * scale);
    }
    ctx.imageSmoothingEnabled = true;

    // Зерно на весь экран
    ctx.globalAlpha = (0.035 + 0.11 * k) * clamp01(k * 8);
    ctx.translate(-jerk.noiseX, -jerk.noiseY);
    ctx.fillStyle = ctx.createPattern(jerk.noise, 'repeat');
    ctx.fillRect(0, 0, width + 128, height + 128);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;

    if (jerk.flicker) {
      ctx.fillStyle = `rgba(0, 0, 0, ${jerk.flicker})`;
      ctx.fillRect(0, 0, width, height);
    }

    for (const { at, power } of flashes) {
      const p = (t - at) / 320;
      if (p < 0 || p > 1) continue;
      const alpha = power * (1 - p) ** 2;
      const glow = ctx.createLinearGradient(0, 0, 0, height);
      glow.addColorStop(0, `rgba(${RED}, ${alpha * 0.35})`);
      glow.addColorStop(0.5, `rgba(${RED}, ${alpha})`);
      glow.addColorStop(1, `rgba(${RED}, ${alpha * 0.35})`);
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, width, height);
    }
  }

  // Следим за FPS: кадры долгие — качество ниже
  let slowTotal = 0;
  let slowCount = 0;
  let lastReal = performance.now();

  function watchFps() {
    const real = performance.now(); // настоящее время: скорость игры на кадры не влияет
    const dt = real - lastReal;
    lastReal = real;
    if (dt > 250) return; // вкладка была в фоне
    slowTotal += dt;
    slowCount += 1;
    if (slowCount < 30) return;
    if (slowTotal / slowCount > BREACH.slowFrame && quality < BREACH.quality.length - 1) {
      quality += 1;
      resize();
    }
    slowTotal = 0;
    slowCount = 0;
  }

  const done = new Promise((resolve) => {
    const start = now();
    let last = start;

    loop((time) => {
      const t = time - start;
      const dt = time - last;
      last = time;
      watchFps();
      onFrame?.(t);
      const k = clamp01(intensity(t));
      if (!jerk || t >= jerk.until) newJerk(t, k);
      drawInk(t, Math.min(dt, 50), k);
      drawOut(t, k);
      if (t < ms) return true;
      calm();
      resolve();
      return false;
    });
  });

  function calm() {
    desktop.style.transform = '';
    desktop.classList.remove('is-split');
  }

  function dispose() {
    calm();
    window.removeEventListener('resize', resize);
    layer.remove();
    active = null;
  }
  active = { dispose };

  return {
    layer,
    done,
    async remove(fadeMs) {
      await finished(animate(layer, { opacity: [1, 0] }, { duration: fadeMs, easing: 'ease-out', fill: 'forwards' }));
      dispose();
    },
  };
}

function makeNoise() {
  const canvas = makeCanvas(128, 128);
  const ctx = canvas.getContext('2d');
  const image = ctx.createImageData(128, 128);
  for (let i = 0; i < image.data.length; i += 4) {
    const value = Math.random() * 255;
    image.data.set([value, value, value, Math.random() < 0.5 ? 255 : 40], i);
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}

// ---------- Поток «кода» ----------
// Колонки заранее нарисованы в bitmap и просто прокручиваются; за кадр меняется одна строка одной колонки:
// каждая правка bitmap дорого стоит на слабом железе.

const CODE_W = 320;
const CODE_ROW = 14;
const CODE_ROWS = 40;

const hex = () => Math.floor(Math.random() * 0xffff).toString(16).padStart(4, '0');
const junk = () => Array.from({ length: randInt(2, 7) }, () => pick(JUNK)).join('');

const codeLine = () => pick(CODE_LINES)
  .replaceAll('{hex}', hex)
  .replaceAll('{n}', () => randInt(0, 255))
  .replaceAll('{junk}', junk);

function makeCode(W, density) {
  const count = Math.max(2, Math.round((W / CODE_W) * 1.4 * density));
  return Array.from({ length: count }, (_, i) => {
    const canvas = makeCanvas(CODE_W, CODE_ROW * CODE_ROWS);
    const ctx = canvas.getContext('2d');
    ctx.font = `10px ${MONO}`;
    ctx.textBaseline = 'middle';
    ctx.fillStyle = pick([`rgb(${RED})`, `rgb(${RED})`, `rgb(${PALE})`, `rgb(${PALE})`, `rgb(${MINT})`]);
    const column = {
      canvas,
      ctx,
      x: ((i + rand(-0.25, 0.25)) / count) * W,
      speed: rand(260, 900) * (Math.random() < 0.8 ? -1 : 1), // px/с, чаще вверх
      offset: rand(0, canvas.height),
      alpha: rand(0.35, 1),
    };
    for (let row = 0; row < CODE_ROWS; row++) drawCodeRow(column, row);
    return column;
  });
}

function drawCodeRow({ ctx }, row) {
  ctx.clearRect(0, row * CODE_ROW, CODE_W, CODE_ROW);
  ctx.globalAlpha = rand(0.3, 1);
  ctx.fillText(codeLine(), 4, (row + 0.5) * CODE_ROW);
}

function drawCode(ctx, columns, dt, alpha, H) {
  drawCodeRow(pick(columns), randInt(0, CODE_ROWS - 1));
  for (const column of columns) {
    const { canvas } = column;
    column.offset = (column.offset + (column.speed * dt) / 1000 + canvas.height) % canvas.height;
    ctx.globalAlpha = alpha * column.alpha;
    for (let y = column.offset - canvas.height; y < H; y += canvas.height) {
      ctx.drawImage(canvas, column.x, Math.round(y));
    }
  }
}

// ---------- Карта мира ----------

const COLS = 150;
const LAT_STRETCH = 1.2; // чтобы карта не выглядела сплющенной
const { west, east, north, south } = WORLD_BOUNDS;
const ROWS = Math.round((COLS * (north - south) * LAT_STRETCH) / (east - west));

// Долгота/широта → доли карты 0…1
const project = ([lon, lat]) => ({ x: (lon - west) / (east - west), y: (north - lat) / (north - south) });

// Точки суши: растрируем контуры в крошечный canvas и читаем пиксели
function landDots() {
  const canvas = makeCanvas(COLS, ROWS);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const fill = (polygons) => polygons.forEach((points) => {
    ctx.beginPath();
    points.forEach((point) => {
      const { x, y } = project(point);
      ctx.lineTo(x * COLS, y * ROWS);
    });
    ctx.fill();
  });
  fill(LAND);
  ctx.globalCompositeOperation = 'destination-out';
  fill(WATER);

  const { data } = ctx.getImageData(0, 0, COLS, ROWS);
  const dots = [];
  for (let row = 0; row < ROWS; row++) {
    for (let col = 0; col < COLS; col++) {
      if (data[(row * COLS + col) * 4 + 3] > 110) dots.push({ x: (col + 0.5) / COLS, y: (row + 0.5) / ROWS });
    }
  }
  return dots;
}

// Карта, вписанная в прямоугольник окна
function fitWorld(rect) {
  const ratio = COLS / ROWS;
  const w = Math.min(rect.width * 0.94, rect.height * 0.92 * ratio);
  const h = w / ratio;
  return { x: rect.left + (rect.width - w) / 2, y: rect.top + (rect.height - h) / 2, w, h };
}

function drawWorldBitmap(dots, w, h) {
  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = 'rgba(154, 157, 161, .42)';
  const size = Math.max(1.5, (w / COLS) * 0.3);
  for (const { x, y } of dots) ctx.fillRect(x * w - size / 2, y * h - size / 2, size, size);
  return canvas;
}

// ---------- Путь ----------

// Узлы маршрута [долгота, широта]. Настоящие города стоят слишком близко — точки разведены условно.
const MAIN_POINTS = [[31, 52], [24, 46], [25, 56], [88, 61], [47, 60], [43, 51], [37, 55.7]];

// Адреса только из зарезервированных диапазонов: ничьи
const FAKE_NETS = [
  () => `10.${randInt(0, 255)}`,
  () => `100.${randInt(64, 127)}`,
  () => `172.${randInt(16, 31)}`,
  () => `198.${randInt(18, 19)}`,
];
const fakeIp = () => `${pick(FAKE_NETS)()}.${randInt(0, 255)}.${randInt(1, 254)}`;

function buildRoute(titles, dots, map) {
  const toPx = ({ x, y }) => ({ x: map.x + x * map.w, y: map.y + y * map.h });
  // Для промежуточных точек — без Арктики и самого юга
  const pool = dots.filter(({ y }) => y > 0.1 && y < 0.82).map(toPx);

  const points = [{ ...toPx(project(MAIN_POINTS[0])), name: titles[0], at: BREACH.intro * 0.6 }];
  for (let hop = 1; hop < titles.length; hop++) {
    const extra = randInt(...BREACH.extraHops);
    for (let i = 1; i <= extra; i++) {
      const at = BREACH.intro + BREACH.hop * (hop - 1 + i / (extra + 1));
      points.push({ ...farFrom(points.at(-1), pool), ip: fakeIp(), at });
    }
    points.push({ ...toPx(project(MAIN_POINTS[hop])), name: titles[hop], at: BREACH.intro + BREACH.hop * hop });
  }

  const segments = points.slice(1).map((to, i) => ({
    from: points[i].at, to: to.at, path: curve(points[i], to, 0.22),
  }));

  const branches = points.flatMap((point) => Array.from({ length: randInt(...BREACH.branches) }, () => ({
    at: point.at + rand(0, 260),
    path: curve(point, nearTo(point, pool), 0.35),
    red: Math.random() < 0.3,
  })));

  return { points, segments, branches };
}

const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

// Не слишком близко к прошлой точке, иначе путь топчется на месте
function farFrom(from, pool) {
  let best = pick(pool);
  for (let i = 0; i < 12 && distance(best, from) < 120; i++) best = pick(pool);
  return best;
}

function nearTo(from, pool) {
  for (let i = 0; i < 24; i++) {
    const point = pick(pool);
    const far = distance(point, from);
    if (far > 30 && far < 190) return point;
  }
  return { x: from.x + rand(-110, 110), y: from.y + rand(-70, 70) };
}

// Дуга с изгибом в случайную сторону, сразу разбитая на отрезки
function curve(a, b, bend) {
  const k = rand(-bend, bend);
  const cx = (a.x + b.x) / 2 - (b.y - a.y) * k;
  const cy = (a.y + b.y) / 2 + (b.x - a.x) * k;
  return Array.from({ length: 17 }, (_, i) => {
    const t = i / 16;
    const u = 1 - t;
    return { x: u * u * a.x + 2 * u * t * cx + t * t * b.x, y: u * u * a.y + 2 * u * t * cy + t * t * b.y };
  });
}

// Рисует первую часть ломаной (progress 0…1), возвращает её конец
function strokePart(ctx, path, progress) {
  const exact = clamp01(progress) * (path.length - 1);
  const whole = Math.floor(exact);
  let tip = path[whole];
  ctx.beginPath();
  ctx.moveTo(path[0].x, path[0].y);
  for (let i = 1; i <= whole; i++) ctx.lineTo(path[i].x, path[i].y);
  if (whole < path.length - 1) {
    const next = path[whole + 1];
    tip = { x: tip.x + (next.x - tip.x) * (exact - whole), y: tip.y + (next.y - tip.y) * (exact - whole) };
    ctx.lineTo(tip.x, tip.y);
  }
  ctx.stroke();
  return tip;
}

function drawDot(ctx, { x, y }, radius, fill) {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();
}

function drawRoute(ctx, { points, segments, branches }, t) {
  ctx.lineWidth = 1;
  for (const { at, path, red } of branches) {
    const age = (t - at) / BREACH.branchLife;
    if (age <= 0 || age >= 1) continue;
    const color = red ? RED : PALE;
    const pulse = 0.6 + 0.4 * Math.sin(t / 45 + at);
    ctx.strokeStyle = `rgba(${color}, ${(1 - age) * 0.45 * pulse})`;
    const tip = strokePart(ctx, path, smooth(age * 2.6));
    drawDot(ctx, tip, 2, `rgba(${color}, ${(1 - age) * 0.8 * pulse})`);
  }

  let head = points[0];
  for (const { from, to, path } of segments) {
    if (t < from) break;
    const age = t - to;
    ctx.lineWidth = age < 0 ? 2 : 1.4;
    ctx.strokeStyle = `rgba(${MINT}, ${age < 0 ? 0.95 : 0.22 + 0.6 * Math.exp(-age / 1100)})`;
    head = strokePart(ctx, path, smooth((t - from) / (to - from)));
  }

  ctx.textBaseline = 'middle';
  for (const point of points) {
    const age = t - point.at;
    if (age < 0) break;
    const main = Boolean(point.name);
    drawDot(ctx, point, main ? 4 : 2.5, `rgba(${MINT}, ${main ? 1 : 0.7})`);

    const ring = age / 750;
    if (ring < 1) {
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = `rgba(${MINT}, ${(1 - ring) * 0.8})`;
      ctx.beginPath();
      ctx.arc(point.x, point.y, 4 + ring * (main ? 38 : 18), 0, Math.PI * 2);
      ctx.stroke();
    }

    const alpha = 1 - age / (main ? BREACH.labelLife : BREACH.ipLife);
    if (alpha <= 0) continue;
    ctx.font = main ? `500 13px ${MONO}` : `10px ${MONO}`;
    ctx.fillStyle = `rgba(${main ? MINT : PALE}, ${Math.min(1, alpha * 1.6)})`;
    ctx.fillText(point.name ?? point.ip, point.x + 12, point.y - 10);
  }

  if (t >= points[0].at) {
    drawDot(ctx, head, 9, `rgba(${MINT}, .18)`);
    drawDot(ctx, head, 3.5, '#fff');
  }
}

// ---------- Сцены ----------

// rect — окно карты; titleEl — заголовок окна; titles — названия узлов по порядку.
// onHop(title) — путь дошёл до узла; onCover() — экран полностью тёмный, можно менять слой.
export async function runBreach({ rect, titleEl, titles, onHop, onCover }) {
  const ms = BREACH.intro + BREACH.hop * (titles.length - 1) + BREACH.outro;
  const coverAt = ms - BREACH.cover;
  const hopAt = (i) => BREACH.intro + BREACH.hop * i;

  const dots = landDots();
  const map = fitWorld(rect);
  const world = drawWorldBitmap(dots, map.w, map.h);
  const route = buildRoute(titles, dots, map);

  // Волны: тихий фон, медленные накаты, удар на каждом узле и нарастание к финалу
  function intensity(t) {
    let k = 0.16 + 0.1 * Math.sin(t / 310) + 0.12 * Math.max(0, Math.sin(t / 830 + 1));
    k += 0.6 * Math.exp(-Math.abs(t - 350) / 220); // первый удар
    for (let i = 1; i < titles.length; i++) {
      const after = t - hopAt(i);
      if (after >= -120) k += (i % 2 ? 0.45 : 0.75) * Math.exp(-Math.max(0, after) / 260);
    }
    k += smooth((t - coverAt + 700) / 700);
    return k * smooth(t / 250);
  }

  // Заголовок поверх помех — на том же месте, что и заголовок окна
  const title = document.createElement('p');
  const { left, top, height } = titleEl.getBoundingClientRect();
  title.className = 'breach-title glitch';
  title.style.left = `${left}px`;
  title.style.top = `${top + height / 2}px`;

  function setTitle(text) {
    title.dataset.text = text;
    decryptText(title, text, 380);
    glitch(title, 520);
  }

  let hop = 0;
  let covered = false;
  const fx = startFx({
    ms,
    intensity,
    dim: (t) => (t >= coverAt ? 1 : 0.8 * smooth(t / 600)),
    flashes: BREACH.flashes,
    codeAlpha: 0.46,
    paint(ctx, t) {
      if (t >= coverAt) {
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
        return;
      }
      ctx.globalAlpha = smooth((t - 300) / 600);
      ctx.drawImage(world, map.x, map.y);
      ctx.globalAlpha = 1;
      drawRoute(ctx, route, t);
    },
    onFrame(t) {
      while (hop < titles.length - 1 && t >= hopAt(hop + 1)) {
        hop += 1;
        setTitle(titles[hop]);
        onHop(titles[hop]);
      }
      if (!covered && t >= coverAt) {
        covered = true;
        title.remove();
        onCover();
      }
    },
  });

  fx.layer.append(title);
  setTitle(titles[0]);
  titleEl.style.visibility = 'hidden';
  await fx.done;
  titleEl.style.visibility = '';
  await fx.remove(BREACH.fade);
}

// Короткий взлом: без карты и темноты, слабее
export async function runGlitch(ms) {
  const fx = startFx({
    ms,
    intensity(t) {
      const waves = 0.34 + 0.22 * Math.max(0, Math.sin(t / 190)) + 0.4 * Math.exp(-Math.abs(t - ms * 0.6) / 260);
      return Math.min(0.8, waves) * smooth(t / 200) * smooth((ms - t) / 500);
    },
    dim: (t) => 0.3 * smooth(t / 300) * smooth((ms - t) / 600),
    flashes: CRACK.flashes,
    codeAlpha: 0.22,
  });
  await fx.done;
  await fx.remove(200);
}
