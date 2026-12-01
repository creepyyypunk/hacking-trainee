// «Глитч-смаз»: единый вид всех скрытых данных — размытая дёргающаяся каша вместо значения.
// Движется только в CSS (.smear в effects.css), таймеров нет: останавливать при прыжке нечего.

const GLYPHS = '#$%&@§¤¬≠≡±ΞΨ01▚▞▛▜╳╱╲┼╬<>*';
const SLIDE = 12; // слои длиннее видимого и ездят под ним: за счёт этого символы «меняются»

const junk = (length) => Array.from(
  { length },
  () => GLYPHS[Math.floor(Math.random() * GLYPHS.length)],
).join('');

// length — примерно сколько символов скрыто
export function createSmear(length) {
  const size = Math.min(26, Math.max(4, length));
  const el = document.createElement('span');
  el.className = 'smear';
  el.setAttribute('role', 'img');
  el.setAttribute('aria-label', 'данные скрыты');
  el.style.setProperty('--len', size);
  // У каждого смаза свой ритм
  el.style.setProperty('--shift', `${-Math.round(Math.random() * 6000)}ms`);
  for (const name of ['fog', 'cut', 'cut']) {
    const layer = document.createElement('span');
    layer.className = `smear-${name}`;
    layer.textContent = junk(size + SLIDE);
    el.append(layer);
  }
  return el;
}

// Значение, часть которого замазана блоками █: «3C:7C:██:42»
export function fillSmeared(el, text) {
  const parts = text.split(/(█+)/).filter(Boolean);
  el.replaceChildren(...parts.map((part) => (part[0] === '█' ? createSmear(part.length) : part)));
}
