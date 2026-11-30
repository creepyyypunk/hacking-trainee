// Щит вокруг узла: трескается и рассыпается. SVG кладётся внутрь узла и качается вместе с ним.

import { animate, finished } from '../clock.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const RADIUS = 54; // как у кольца .is-shielded в map.css
const SECTORS = 11;

// Осколки: внутренний треугольник и внешний четырёхугольник на каждый сектор
function makeShards() {
  const jitter = (k) => 1 + (Math.random() - 0.5) * k;
  const rays = Array.from({ length: SECTORS }, (_, i) => {
    const angle = ((i + (Math.random() - 0.5) * 0.5) / SECTORS) * Math.PI * 2;
    const at = (r) => [Math.cos(angle) * r, Math.sin(angle) * r];
    return { inner: at(RADIUS * 0.5 * jitter(0.5)), outer: at(RADIUS * jitter(0.06)) };
  });
  const center = [(Math.random() - 0.5) * 16, (Math.random() - 0.5) * 16];

  return rays.flatMap((ray, i) => {
    const next = rays[(i + 1) % SECTORS];
    return [
      [center, ray.inner, next.inner],
      [ray.inner, ray.outer, next.outer, next.inner],
    ];
  });
}

const midpoint = (points) => [0, 1].map((k) => points.reduce((sum, p) => sum + p[k], 0) / points.length);

export async function breakShield(nodeEl, { crackMs, shatterMs }) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', 'shield');
  svg.setAttribute('viewBox', '-150 -150 300 300');

  const shards = makeShards().map((points) => {
    const polygon = document.createElementNS(SVG_NS, 'polygon');
    polygon.setAttribute('points', points.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' '));
    svg.append(polygon);
    return { polygon, mid: midpoint(points) };
  });
  nodeEl.append(svg);

  // Трещины бегут от центра рывками
  await Promise.all(shards.map(({ polygon, mid }) => {
    const far = Math.hypot(...mid) / RADIUS;
    return finished(animate(
      polygon,
      [{ strokeOpacity: 0, fillOpacity: 0.04 }, { strokeOpacity: 1, fillOpacity: 0.14 }],
      { duration: 90, delay: crackMs * (far * 0.65 + Math.random() * 0.25), easing: 'steps(2)', fill: 'both' },
    ));
  }));

  // Осколки разлетаются и осыпаются
  nodeEl.classList.remove('is-shielded');
  await Promise.all(shards.map(({ polygon, mid: [x, y] }) => {
    const push = 0.7 + Math.random() * 1.1;
    const spin = (Math.random() - 0.5) * 260;
    return finished(animate(
      polygon,
      [
        { transform: 'none', opacity: 1, easing: 'cubic-bezier(.1, .8, .3, 1)' },
        {
          transform: `translate(${x * push}px, ${y * push}px) rotate(${spin * 0.4}deg)`,
          opacity: 0.9, offset: 0.35, easing: 'ease-in',
        },
        {
          transform: `translate(${x * push * 1.2}px, ${y * push + 80 + Math.random() * 40}px) rotate(${spin}deg) scale(.5)`,
          opacity: 0,
        },
      ],
      { duration: shatterMs * (0.75 + Math.random() * 0.25), fill: 'both' },
    ));
  }));
  svg.remove();
}
