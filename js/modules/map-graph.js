// Граф сетевой карты: узлы покачиваются, таскаются мышью и пружинят обратно,
// линии следуют за ними каждый кадр.

import { loop, now } from '../clock.js';
import { GRAPH } from '../map-config.js';
import { createSmear } from '../smear.js';
import { icon } from './icons.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const DRAG_PX = 4; // меньше — это клик
const EDGE = 40;   // ближе к краю окна узел не утащить
const IP_LENGTH = 13;

const random = ([min, max]) => min + Math.random() * (max - min);

// root — контейнер; onSelect(id) — клик по узлу; onFrame() — после каждого кадра
export function createGraph(root, { onSelect, onFrame }) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', 'map-links');
  root.append(svg);

  const nodes = new Map(); // id → узел с физикой
  let links = [];          // { a, b, line }
  let size = { w: root.clientWidth, h: root.clientHeight };

  const observer = new ResizeObserver(() => {
    size = { w: root.clientWidth, h: root.clientHeight };
    nodes.forEach(placeHome);
  });
  observer.observe(root);

  function placeHome(node) {
    node.home = { x: node.data.x * size.w, y: node.data.y * size.h };
  }

  // ---------- Состав ----------

  function clear() {
    nodes.forEach(({ el }) => el.remove());
    nodes.clear();
    svg.replaceChildren();
    links = [];
  }

  // delay — через сколько мс узел проявится; from — id узла, из которого он вылетит на своё место
  function addNode(data, label, { delay = 0, from } = {}) {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = `map-node is-${data.type}`;
    el.classList.toggle('is-small', Boolean(data.small));
    el.dataset.id = data.id;
    el.style.setProperty('--delay', `${delay}ms`);
    el.innerHTML = `
      <span class="node-tile"></span>
      <span class="node-name"></span>
      <span class="node-ip"></span>`;

    const node = {
      data,
      el,
      off: { x: 0, y: 0 }, // насколько утащили от своего места
      vel: { x: 0, y: 0 },
      pos: { x: 0, y: 0 },
      dragging: false,
      moved: false,
      gap: data.small ? GRAPH.linkGapSmall : GRAPH.linkGap,
      sway: [0, 1].map(() => ({
        px: random(GRAPH.swayPx),
        speed: (Math.PI * 2) / random(GRAPH.swayMs),
        phase: Math.random() * Math.PI * 2,
      })),
    };
    nodes.set(data.id, node);
    setLabel(data.id, label);
    placeHome(node);
    const center = nodes.get(from);
    if (center) {
      node.off.x = center.home.x + center.off.x - node.home.x;
      node.off.y = center.home.y + center.off.y - node.home.y;
    }
    makeNodeDraggable(node);
    // После перетаскивания браузер шлёт click — он не должен считаться нажатием
    el.addEventListener('click', () => {
      if (!node.moved) onSelect(data.id);
      node.moved = false;
    });
    root.append(el);
    place(node, now());
    return el;
  }

  function addLink(a, b, delay = 0) {
    if (!nodes.has(a) || !nodes.has(b)) return;
    const line = document.createElementNS(SVG_NS, 'line');
    line.style.setProperty('--delay', `${delay}ms`);
    svg.append(line);
    links.push({ a: nodes.get(a), b: nodes.get(b), line });
  }

  // hidden — узел скрыт: название глитчит; ip: null — вместо адреса смаз
  function setLabel(id, { name, ip, iconName, hidden }) {
    const { el } = nodes.get(id);
    const nameEl = el.querySelector('.node-name');
    el.querySelector('.node-tile').innerHTML = icon(iconName);
    nameEl.textContent = name;
    nameEl.dataset.text = name;
    nameEl.classList.toggle('glitch-soft', hidden);
    el.querySelector('.node-ip').replaceChildren(ip ?? createSmear(IP_LENGTH));
  }

  // ---------- Перетаскивание ----------

  function makeNodeDraggable(node) {
    const { el, off, vel } = node;
    let start = null;

    el.addEventListener('pointerdown', (event) => {
      if (event.button !== 0) return;
      start = { x: event.clientX, y: event.clientY, offX: off.x, offY: off.y };
      node.moved = false;
      el.setPointerCapture(event.pointerId);
    });

    el.addEventListener('pointermove', (event) => {
      if (!start) return;
      const dx = event.clientX - start.x;
      const dy = event.clientY - start.y;
      if (!node.dragging) {
        if (Math.hypot(dx, dy) < DRAG_PX) return;
        node.dragging = true;
        node.moved = true;
        el.classList.add('is-dragging');
      }
      const { home } = node;
      off.x = Math.min(Math.max(home.x + start.offX + dx, EDGE), size.w - EDGE) - home.x;
      off.y = Math.min(Math.max(home.y + start.offY + dy, EDGE), size.h - EDGE) - home.y;
      vel.x = 0;
      vel.y = 0;
    });

    const finish = () => {
      start = null;
      node.dragging = false;
      el.classList.remove('is-dragging');
    };
    el.addEventListener('pointerup', finish);
    el.addEventListener('pointercancel', finish);
  }

  // ---------- Кадры ----------

  function spring(node, dt) {
    if (node.dragging) return;
    for (const axis of ['x', 'y']) {
      const force = -GRAPH.stiffness * node.off[axis] - GRAPH.damping * node.vel[axis];
      node.vel[axis] += force * dt;
      node.off[axis] += node.vel[axis] * dt;
    }
  }

  function place(node, time) {
    const [sx, sy] = node.sway;
    node.pos.x = node.home.x + node.off.x + Math.sin(time * sx.speed + sx.phase) * sx.px;
    node.pos.y = node.home.y + node.off.y + Math.sin(time * sy.speed + sy.phase) * sy.px;
    node.el.style.transform = `translate(${node.pos.x.toFixed(2)}px, ${node.pos.y.toFixed(2)}px)`;
  }

  function placeLink({ a, b, line }) {
    const dx = b.pos.x - a.pos.x;
    const dy = b.pos.y - a.pos.y;
    const length = Math.hypot(dx, dy) || 1;
    // Линия не заходит под плитки узлов
    const gapA = Math.min(a.gap, length / 2);
    const gapB = Math.min(b.gap, length / 2);
    const ux = dx / length;
    const uy = dy / length;
    line.setAttribute('x1', a.pos.x + ux * gapA);
    line.setAttribute('y1', a.pos.y + uy * gapA);
    line.setAttribute('x2', b.pos.x - ux * gapB);
    line.setAttribute('y2', b.pos.y - uy * gapB);
  }

  let last = now();
  const stop = loop((time) => {
    const dt = Math.min(0.033, Math.max(0, time - last) / 1000);
    last = time;
    nodes.forEach((node) => {
      spring(node, dt);
      place(node, time);
    });
    links.forEach(placeLink);
    onFrame?.();
  }, { background: true });

  return {
    clear,
    addNode,
    addLink,
    setLabel,
    ids: () => [...nodes.keys()],
    el: (id) => nodes.get(id)?.el,
    // Место узла без покачивания: рядом с ним стоит карточка
    anchor(id) {
      const node = nodes.get(id);
      return node && { x: node.home.x + node.off.x, y: node.home.y + node.off.y };
    },
    size: () => size,
    destroy() {
      stop();
      observer.disconnect();
    },
  };
}
