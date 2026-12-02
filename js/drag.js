// Перетаскивание через pointer events: карточки и Сэнди.

const THRESHOLD = 4; // px: не больше — это клик, а не перетаскивание

// Не даёт прямоугольнику size уйти за край экрана
export function clampToScreen(pos, size, margin = 8) {
  const maxX = Math.max(margin, window.innerWidth - size.width - margin);
  const maxY = Math.max(margin, window.innerHeight - size.height - margin);
  return {
    x: Math.min(Math.max(pos.x, margin), maxX),
    y: Math.min(Math.max(pos.y, margin), maxY),
  };
}

// handle — за что тащим; getPos() → {x, y}; setPos(pos) двигает; onEnd(pos) — отпустили.
// clamp(pos, size) — где можно стоять; по умолчанию — в пределах экрана (окна стола — в пределах стола)
export function makeDraggable(handle, {
  getPos, getSize, setPos, onStart, onEnd, clamp = clampToScreen,
}) {
  let start = null;
  let dragged = false;

  handle.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || event.target.closest('button')) return;
    const pos = getPos();
    start = { pointerX: event.clientX, pointerY: event.clientY, ...pos };
    dragged = false;
    handle.setPointerCapture(event.pointerId);
  });

  handle.addEventListener('pointermove', (event) => {
    if (!start) return;
    const dx = event.clientX - start.pointerX;
    const dy = event.clientY - start.pointerY;
    if (!dragged) {
      if (Math.hypot(dx, dy) <= THRESHOLD) return;
      dragged = true;
      handle.classList.add('is-dragging');
      onStart?.();
    }
    setPos(clamp({ x: start.x + dx, y: start.y + dy }, getSize()));
  });

  function finish() {
    if (!start) return;
    start = null;
    handle.classList.remove('is-dragging');
    if (dragged) onEnd?.(getPos());
  }
  handle.addEventListener('pointerup', finish);
  handle.addEventListener('pointercancel', finish);

  // После перетаскивания браузер шлёт click — он не должен считаться нажатием
  handle.addEventListener('click', (event) => {
    if (dragged) event.stopImmediatePropagation();
    dragged = false;
  }, true);
}
