// Карта пульта Гераньки (глава 3, часть 3): точечная карта, как при мега-пробросе, приближенная к региону целей.
// Всё бутафория: координаты выдуманные, «полёт» и «взрывы» — рисунок на canvas.
// Слои: base — точки суши, сетка широт/долгот и точка пуска (перерисовывается при смене размера и целей);
// поверх каждый кадр (только пока идёт полёт) — дуги, маркеры с хвостом и взрывы. Цели — DOM-метки (мигают на CSS).

import { loop, now } from '../clock.js';
import { LAND, WATER } from '../data/world.js';
import { GERANKA_MAP as M } from '../geranka-config.js';

const RED = '229, 72, 77';
const WHITE = '236, 236, 233';
const MONO = '"JetBrains Mono", Consolas, monospace';
const GRID_STEPS = [1, 2, 5, 10, 15, 30, 45];

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const smooth = (t) => t * t * (3 - 2 * t);

// wrap — контейнер карты; labels — подписи на карте ({ launch })
export function createGerankaMap(wrap, labels) {
  wrap.insertAdjacentHTML('beforeend', '<canvas class="gk-canvas" aria-hidden="true"></canvas><div class="gk-marks"></div>');
  const canvas = wrap.querySelector('.gk-canvas');
  const ctx = canvas.getContext('2d');
  const marks = wrap.querySelector('.gk-marks');

  let W = 0;
  let H = 0;
  let dpr = 1;
  let view = null;      // проекция: { latC, lonC, k, scale }
  let base = null;      // готовая подложка
  let targets = [];     // { id, lat, lon, label, hit }
  let fallback = [];    // [широта, долгота] — куда смотреть, пока целей нет
  let flown = new Set(); // к кому уже долетели: их дуги рисуются тонкой линией
  let flights = null;   // идёт полёт: [{ target, start, dur, hit }]
  let blasts = [];      // { x, y, start, sparks }

  const observer = new ResizeObserver(() => layout());
  observer.observe(wrap);

  // ---------- Проекция ----------

  // Регион с запасом; не ближе minSpan градусов по широте
  function computeView() {
    const points = targets.length ? targets.map(({ lat, lon }) => [lat, lon]) : fallback;
    if (!points.length) points.push([55, 40]);
    const lats = points.map(([lat]) => lat);
    const lons = points.map(([, lon]) => lon);
    let south = Math.min(...lats);
    let north = Math.max(...lats);
    let west = Math.min(...lons);
    let east = Math.max(...lons);
    const latC = (south + north) / 2;
    const k = Math.max(0.2, Math.cos((clamp(latC, -80, 80) * Math.PI) / 180));
    const latSpan = Math.max(M.minSpan, (north - south) * (1 + M.pad * 2));
    const lonSpan = Math.max(M.minSpan / k, (east - west) * (1 + M.pad * 2));
    south = latC - latSpan / 2;
    north = latC + latSpan / 2;
    const lonC = (west + east) / 2;
    west = lonC - lonSpan / 2;
    east = lonC + lonSpan / 2;
    // Вписываем в окно целиком: по меньшей стороне — с запасом
    const scale = Math.min(W / ((east - west) * k), H / (north - south));
    return {
      latC, lonC, k, scale,
    };
  }

  const toPx = (lat, lon) => ({
    x: W / 2 + (lon - view.lonC) * view.k * view.scale,
    y: H / 2 - (lat - view.latC) * view.scale,
  });
  const toGeo = (x, y) => ({
    lat: view.latC - (y - H / 2) / view.scale,
    lon: view.lonC + (x - W / 2) / (view.k * view.scale),
  });

  // Точка пуска — в левом нижнем углу карты
  const origin = () => ({ x: W * 0.07, y: H * 0.86 });

  // ---------- Подложка ----------

  function layout() {
    W = wrap.clientWidth;
    H = wrap.clientHeight;
    if (!W || !H) return;
    dpr = Math.min(M.maxDpr, window.devicePixelRatio || 1);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    view = computeView();
    base = drawBase();
    placeMarks();
    draw(now());
  }

  function drawBase() {
    const bmp = document.createElement('canvas');
    bmp.width = canvas.width;
    bmp.height = canvas.height;
    const g = bmp.getContext('2d');
    g.scale(dpr, dpr);

    // Маска суши: контуры в крошечный canvas по сетке точек, читаем пиксели
    const cols = Math.ceil(W / M.dot);
    const rows = Math.ceil(H / M.dot);
    const mask = document.createElement('canvas');
    mask.width = cols;
    mask.height = rows;
    const m = mask.getContext('2d', { willReadFrequently: true });
    const fill = (polygons) => polygons.forEach((points) => {
      m.beginPath();
      points.forEach(([lon, lat]) => {
        const { x, y } = toPx(lat, lon);
        m.lineTo(x / M.dot, y / M.dot);
      });
      m.fill();
    });
    fill(LAND);
    m.globalCompositeOperation = 'destination-out';
    fill(WATER);
    const { data } = m.getImageData(0, 0, cols, rows);

    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        const land = data[(row * cols + col) * 4 + 3] > 110;
        const x = (col + 0.5) * M.dot;
        const y = (row + 0.5) * M.dot;
        g.fillStyle = land ? `rgba(${WHITE}, .3)` : `rgba(${WHITE}, .07)`;
        const size = land ? 1.8 : 1.2;
        g.fillRect(x - size / 2, y - size / 2, size, size);
      }
    }

    drawGrid(g);

    // Точка пуска
    const o = origin();
    g.strokeStyle = `rgba(${WHITE}, .7)`;
    g.lineWidth = 1.2;
    g.beginPath();
    g.arc(o.x, o.y, 5, 0, Math.PI * 2);
    g.stroke();
    g.beginPath();
    g.moveTo(o.x - 10, o.y);
    g.lineTo(o.x + 10, o.y);
    g.moveTo(o.x, o.y - 10);
    g.lineTo(o.x, o.y + 10);
    g.stroke();
    g.font = `10px ${MONO}`;
    g.fillStyle = `rgba(${WHITE}, .6)`;
    g.fillText(labels.launch, o.x + 12, o.y - 8);
    return bmp;
  }

  // Сетка широт и долгот: шаг — чтобы линий было 4–7
  function drawGrid(g) {
    const nw = toGeo(0, 0);
    const se = toGeo(W, H);
    const pickStep = (span) => GRID_STEPS.find((step) => span / step <= 7) ?? 90;
    const latStep = pickStep(nw.lat - se.lat);
    const lonStep = pickStep(se.lon - nw.lon);
    g.strokeStyle = `rgba(${WHITE}, .055)`;
    g.lineWidth = 1;
    g.font = `10px ${MONO}`;
    g.fillStyle = 'rgba(154, 157, 161, .5)';
    for (let lat = Math.ceil(se.lat / latStep) * latStep; lat <= nw.lat; lat += latStep) {
      const { y } = toPx(lat, 0);
      g.beginPath();
      g.moveTo(0, Math.round(y) + 0.5);
      g.lineTo(W, Math.round(y) + 0.5);
      g.stroke();
      g.fillText(`${Math.abs(lat)}°${lat < 0 ? 'S' : 'N'}`, W - 40, y - 4);
    }
    for (let lon = Math.ceil(nw.lon / lonStep) * lonStep; lon <= se.lon; lon += lonStep) {
      const { x } = toPx(0, lon);
      g.beginPath();
      g.moveTo(Math.round(x) + 0.5, 0);
      g.lineTo(Math.round(x) + 0.5, H);
      g.stroke();
      g.fillText(`${Math.abs(lon)}°${lon < 0 ? 'W' : 'E'}`, x + 4, H - 8);
    }
  }

  // ---------- Метки целей ----------

  function placeMarks() {
    marks.replaceChildren();
    for (const target of targets) {
      const { x, y } = toPx(target.lat, target.lon);
      const el = document.createElement('div');
      el.className = `gk-mark ${target.hit ? 'is-hit' : ''}`;
      el.dataset.id = target.id;
      el.style.left = `${x}px`;
      el.style.top = `${y}px`;
      el.innerHTML = '<span class="gk-mark-ping"></span><span class="gk-mark-dot"></span><span class="gk-mark-label"></span>';
      el.querySelector('.gk-mark-label').textContent = target.label;
      marks.append(el);
    }
  }

  function markHit(id) {
    marks.querySelector(`.gk-mark[data-id="${CSS.escape(id)}"]`)?.classList.add('is-hit');
  }

  // ---------- Кадр ----------

  // Дуга от точки пуска к цели: изгиб в одну сторону, «вверх»
  function arcOf(target) {
    const p0 = origin();
    const p1 = toPx(target.lat, target.lon);
    const dx = p1.x - p0.x;
    const dy = p1.y - p0.y;
    const dist = Math.hypot(dx, dy) || 1;
    let nx = -dy / dist;
    let ny = dx / dist;
    if (ny > 0) {
      nx = -nx;
      ny = -ny;
    }
    const c = { x: (p0.x + p1.x) / 2 + nx * dist * M.bend, y: (p0.y + p1.y) / 2 + ny * dist * M.bend };
    return { p0, c, p1 };
  }

  const at = ({ p0, c, p1 }, t) => ({
    x: (1 - t) * (1 - t) * p0.x + 2 * (1 - t) * t * c.x + t * t * p1.x,
    y: (1 - t) * (1 - t) * p0.y + 2 * (1 - t) * t * c.y + t * t * p1.y,
  });

  function strokeArc(arc, from, to, style, width, dash = []) {
    ctx.strokeStyle = style;
    ctx.lineWidth = width;
    ctx.setLineDash(dash);
    ctx.beginPath();
    const steps = 40;
    for (let i = 0; i <= steps; i++) {
      const { x, y } = at(arc, from + ((to - from) * i) / steps);
      if (i) ctx.lineTo(x, y);
      else ctx.moveTo(x, y);
    }
    ctx.stroke();
    ctx.setLineDash([]);
  }

  function draw(time) {
    if (!base) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(base, 0, 0);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Долетели: тонкая линия
    for (const target of targets) {
      if (flown.has(target.id)) strokeArc(arcOf(target), 0, 1, `rgba(${RED}, .28)`, 1);
    }

    if (flights) {
      for (const flight of flights) {
        if (flight.hit) continue;
        const arc = arcOf(flight.target);
        strokeArc(arc, 0, 1, `rgba(${RED}, .35)`, 1, [3, 5]); // пунктир: куда летим
        const raw = (time - flight.start) / flight.dur;
        if (raw <= 0) continue;
        const t = Math.min(1, 0.35 * raw + 0.65 * smooth(Math.min(1, raw)));
        drawTrail(arc, t);
      }
    }
    blasts = blasts.filter((blast) => drawBlast(blast, time));
  }

  // Хвост: от бледного к яркому, голова — белая точка с красным ореолом
  function drawTrail(arc, t) {
    const from = Math.max(0, t - M.trail);
    const steps = 14;
    for (let i = 0; i < steps; i++) {
      const a = at(arc, from + ((t - from) * i) / steps);
      const b = at(arc, from + ((t - from) * (i + 1)) / steps);
      ctx.strokeStyle = `rgba(${RED}, ${((i + 1) / steps) * 0.9})`;
      ctx.lineWidth = 1 + ((i + 1) / steps) * 2;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
    const head = at(arc, t);
    const glow = ctx.createRadialGradient(head.x, head.y, 0, head.x, head.y, 12);
    glow.addColorStop(0, `rgba(${RED}, .55)`);
    glow.addColorStop(1, `rgba(${RED}, 0)`);
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(head.x, head.y, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(head.x, head.y, 2.6, 0, Math.PI * 2);
    ctx.fill();
  }

  // Взрыв: вспышка, кольца, искры. false — догорел
  function drawBlast(blast, time) {
    const age = (time - blast.start) / blast.ms;
    if (age >= 1) return false;
    const { x, y } = blast;
    // Вспышка
    const flash = Math.max(0, 1 - age * 3.2);
    if (flash > 0) {
      const r = 10 + 40 * smooth(Math.min(1, age * 3));
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, `rgba(255, 255, 255, ${flash})`);
      g.addColorStop(0.35, `rgba(255, 196, 160, ${flash * 0.8})`);
      g.addColorStop(1, `rgba(${RED}, 0)`);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    // Кольца
    for (let i = 0; i < M.rings; i++) {
      const local = age * 1.25 - i * 0.14;
      if (local <= 0 || local >= 1) continue;
      ctx.strokeStyle = i ? `rgba(${RED}, ${(1 - local) * 0.7})` : `rgba(255, 255, 255, ${(1 - local) * 0.8})`;
      ctx.lineWidth = 1.6 * (1 - local) + 0.4;
      ctx.beginPath();
      ctx.arc(x, y, 6 + 70 * smooth(local), 0, Math.PI * 2);
      ctx.stroke();
    }
    // Искры: разлетаются и тормозят
    const fly = 1 - (1 - age) ** 3;
    for (const spark of blast.sparks) {
      const d = spark.speed * fly;
      const sx = x + Math.cos(spark.angle) * d;
      const sy = y + Math.sin(spark.angle) * d;
      ctx.fillStyle = `rgba(${spark.hot ? '255, 220, 190' : RED}, ${(1 - age) * 0.95})`;
      ctx.fillRect(sx - spark.size / 2, sy - spark.size / 2, spark.size, spark.size);
    }
    return true;
  }

  function addBlast(target, ms) {
    const { x, y } = toPx(target.lat, target.lon);
    blasts.push({
      x,
      y,
      ms,
      start: now(),
      sparks: Array.from({ length: M.sparks }, () => ({
        angle: Math.random() * Math.PI * 2,
        speed: 18 + Math.random() * 46,
        size: 1.2 + Math.random() * 1.8,
        hot: Math.random() < 0.4,
      })),
    });
  }

  // ---------- Снаружи ----------

  return {
    // list — цели { id, lat, lon, label, hit }; flownIds — к кому уже долетели (итоговый вид)
    setTargets(list, { flownIds = [], fallbackPoints } = {}) {
      targets = list;
      flown = new Set(flownIds);
      if (fallbackPoints) fallback = fallbackPoints;
      layout();
    },

    // Полёт: plan — [{ id, start, dur }] (мс от начала). onHit(id) — долетел; onFrame({ lead, eta }) — каждый кадр:
    // lead — номер ведущего (ещё летящего) полёта, eta — сколько ему осталось. Завершается, когда догорел последний взрыв
    fly(plan, { onHit, onFrame, blastMs }) {
      const t0 = now();
      flights = plan.map(({ id, start, dur }) => ({
        target: targets.find((target) => target.id === id), start: t0 + start, dur, hit: false,
      })).filter(({ target }) => target);
      return new Promise((resolve) => {
        loop((time) => {
          for (const flight of flights) {
            if (!flight.hit && time >= flight.start + flight.dur) {
              flight.hit = true;
              flight.target.hit = true;
              flown.add(flight.target.id);
              addBlast(flight.target, blastMs);
              markHit(flight.target.id);
              onHit(flight.target.id);
            }
          }
          const lead = flights.findIndex(({ hit }) => !hit);
          onFrame({ lead, eta: lead < 0 ? 0 : flights[lead].start + flights[lead].dur - time });
          draw(time);
          if (lead >= 0 || blasts.length) return true;
          flights = null;
          draw(time);
          resolve();
          return false;
        });
      });
    },

    // Точка цели на экране: для эффектов поверх
    pointOf(id) {
      const target = targets.find((item) => item.id === id);
      return target && view ? toPx(target.lat, target.lon) : null;
    },

    destroy() {
      observer.disconnect();
    },
  };
}
