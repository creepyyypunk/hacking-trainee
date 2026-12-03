// Настройки: музыка, звуковые эффекты, скорость печати Сэнди. Хранятся в localStorage (сброс прогресса их не трогает).
// Панель — под шестерёнкой в шапке главного экрана, справа от IP. Стили — css/settings.css.
// Громкости применяет микшер (audio.js), скорость печати читает sandy.js (и Сэнди за заслоном) через typingMs().

import { emit } from './bus.js';

const STORAGE_KEY = 'hacking-trainee:settings';
const OLD_SOUND_KEY = 'hacking-trainee:sound'; // прежний выключатель звука: подхватываем один раз

// Печать Сэнди: мс на символ
export const TYPING = { normal: 30, fast: 12 };

const SETTINGS_VERSION = 2; // 2 — эффекты стали громче: ползунок «Звуки» по умолчанию 0.8 (1.0 — максимум)

const defaults = () => ({
  v: SETTINGS_VERSION,
  music: { on: true, volume: 0.35 },
  sfx: { on: true, volume: 0.8 },
  typing: 'normal',
  seen: false, // панель уже открывали: реплика Сэнди «Тут можно меня ускорить» — только в первый раз
});

const settings = load();
const listeners = new Set();

function load() {
  const base = defaults();
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (saved) {
      // Старые настройки с нетронутым ползунком (1.0) — к новому значению по умолчанию
      if (saved.v !== SETTINGS_VERSION && saved.sfx?.volume === 1) saved.sfx.volume = base.sfx.volume;
      return {
        ...base,
        ...saved,
        music: { ...base.music, ...saved.music },
        sfx: { ...base.sfx, ...saved.sfx },
        v: SETTINGS_VERSION,
      };
    }
    if (localStorage.getItem(OLD_SOUND_KEY) === 'off') base.sfx.on = false;
  } catch {
    // хранилище недоступно или битое — настройки по умолчанию
  }
  return base;
}

function save() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // хранилище недоступно — настройки проживут до перезагрузки
  }
}

export const getSettings = () => settings;
export const typingMs = () => TYPING[settings.typing] ?? TYPING.normal;

// fn(settings) — после каждой правки (и во время движения ползунка). Возвращает отписку
export function onSettings(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

// path — 'music.on', 'sfx.volume', 'typing'…; quiet — без события на шине (ползунок ещё едет)
export function setSetting(path, value, { quiet = false } = {}) {
  const keys = path.split('.');
  const last = keys.pop();
  const holder = keys.reduce((obj, key) => obj[key], settings);
  if (holder[last] === value) return;
  holder[last] = value;
  save();
  listeners.forEach((fn) => fn(settings));
  if (!quiet) emit('settings:change', { key: path, value });
}

// ---------- Панель ----------

const GEAR_ICON = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/></svg>`;

const TEXT = {
  title: 'настройки',
  gear: 'Настройки',
  music: 'Музыка',
  sfx: 'Звуки',
  typing: 'Печать Сэнди',
  normal: 'обычная',
  fast: 'быстрая',
};

let button = null;
let panel = null;

export function initSettings() {
  const wrap = document.createElement('div');
  wrap.className = 'settings-wrap';
  wrap.innerHTML = `
    <button class="icon-btn settings-btn" id="settings-btn" type="button" aria-label="${TEXT.gear}"
      aria-haspopup="dialog" aria-expanded="false">${GEAR_ICON}</button>
    <div class="settings" id="settings-panel" role="dialog" aria-label="${TEXT.gear}" hidden>
      <p class="settings-title">${TEXT.title}</p>
      ${audioRow('music', TEXT.music)}
      ${audioRow('sfx', TEXT.sfx)}
      <div class="set-block">
        <span class="set-label">${TEXT.typing}</span>
        <div class="set-seg" role="radiogroup" aria-label="${TEXT.typing}">
          <button type="button" role="radio" data-typing="normal">${TEXT.normal}</button>
          <button type="button" role="radio" data-typing="fast">${TEXT.fast}</button>
        </div>
      </div>
    </div>`;
  document.getElementById('player-ip').after(wrap);
  button = wrap.querySelector('#settings-btn');
  panel = wrap.querySelector('#settings-panel');

  button.addEventListener('click', () => (panel.hidden ? open() : close()));
  for (const key of ['music', 'sfx']) {
    const block = panel.querySelector(`[data-audio="${key}"]`);
    block.querySelector('.set-switch').addEventListener('click', () => setSetting(`${key}.on`, !settings[key].on));
    const range = block.querySelector('.set-range');
    range.addEventListener('input', () => setSetting(`${key}.volume`, range.value / 100, { quiet: true }));
    range.addEventListener('change', () => emit('settings:change', { key: `${key}.volume`, value: range.value / 100 }));
  }
  panel.querySelectorAll('[data-typing]').forEach((item) => {
    item.addEventListener('click', () => setSetting('typing', item.dataset.typing));
  });
  // Клик мимо панели и Esc — закрыть
  document.addEventListener('pointerdown', (event) => {
    if (!panel.hidden && !wrap.contains(event.target)) close();
  }, true);
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !panel.hidden) {
      close();
      button.focus();
    }
  });
  onSettings(paint);
  paint();
}

const audioRow = (key, label) => `
  <div class="set-block" data-audio="${key}">
    <div class="set-line">
      <span class="set-label">${label}</span>
      <span class="set-value"></span>
      <button class="set-switch" type="button" role="switch" aria-label="${label}"><span class="set-knob"></span></button>
    </div>
    <input class="set-range" type="range" min="0" max="100" step="1" aria-label="${label}: громкость">
  </div>`;

function paint() {
  if (!panel) return;
  for (const key of ['music', 'sfx']) {
    const { on, volume } = settings[key];
    const block = panel.querySelector(`[data-audio="${key}"]`);
    block.classList.toggle('is-off', !on);
    block.querySelector('.set-switch').setAttribute('aria-checked', String(on));
    const range = block.querySelector('.set-range');
    range.value = Math.round(volume * 100);
    range.disabled = !on;
    range.style.setProperty('--fill', `${range.value}%`);
    block.querySelector('.set-value').textContent = on ? `${range.value}%` : 'выкл';
  }
  panel.querySelectorAll('[data-typing]').forEach((item) => {
    item.setAttribute('aria-checked', String(item.dataset.typing === settings.typing));
  });
}

function open() {
  panel.hidden = false;
  button.setAttribute('aria-expanded', 'true');
  button.classList.add('is-active');
  emit('settings:open');
  if (!settings.seen) {
    setSetting('seen', true, { quiet: true });
    emit('settings:first');
  }
}

function close() {
  if (!panel || panel.hidden) return;
  panel.hidden = true;
  button.setAttribute('aria-expanded', 'false');
  button.classList.remove('is-active');
  emit('settings:close');
}

// Прыжок отладчиком: панель закрыта. Сами настройки — не состояние игры, их прыжок не трогает
export function reset() {
  close();
}
