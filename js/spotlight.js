// Затемнение с вырезом вокруг цели. Само затемнение — огромная тень вокруг «дырки»,
// поэтому переезд между целями — это обычный CSS-переход её размеров.

const PADDING = 8;
let target = null;

const hole = () => document.getElementById('spotlight');

export function showSpotlight(selector) {
  target = selector ? document.querySelector(selector) : null;
  place();
}

// Как до первого показа
export function resetSpotlight() {
  target = null;
  hole().removeAttribute('style');
  hole().classList.add('is-empty');
}

function place() {
  const el = hole();
  el.classList.toggle('is-empty', !target);

  // Без цели дырка схлопывается в точку там же, где была (в первый раз — в центре)
  const rect = target?.getBoundingClientRect();
  const box = rect
    ? { x: rect.left - PADDING, y: rect.top - PADDING, w: rect.width + PADDING * 2, h: rect.height + PADDING * 2 }
    : collapsed(el.getBoundingClientRect());

  el.style.left = `${box.x}px`;
  el.style.top = `${box.y}px`;
  el.style.width = `${box.w}px`;
  el.style.height = `${box.h}px`;
}

function collapsed({ left, top, width, height }) {
  if (!hole().style.left) return { x: window.innerWidth / 2, y: window.innerHeight / 2, w: 0, h: 0 };
  return { x: left + width / 2, y: top + height / 2, w: 0, h: 0 };
}

window.addEventListener('resize', () => {
  if (target) place();
});
