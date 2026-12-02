// Мелкие окна стола: «Папка зашифрована», «фото не открывается». Телеграм — telegram.js.

import { FOLDERS, LOCKED } from '../../data/files.js';
import { createSmear } from '../../smear.js';
import { remoteTexts } from '../../story.js';
import { closeApp, state } from './core.js';
import { startScan } from './explorer.js';
import { icon } from './icons.js';

const TEXT = remoteTexts;

// ---------- Папка зашифрована ----------

export const lockedApp = {
  icon: 'lock',
  dialog: true,
  title: () => TEXT.locked.title,
  size: () => ({ w: 380, h: 300 }),
  render(body) {
    body.innerHTML = `
      <div class="lk">
        <div class="lk-icon">${icon('lock')}</div>
        <p class="lk-name"></p>
        <p class="lk-text">${TEXT.locked.text}</p>
        <input class="input lk-input" type="password" placeholder="${TEXT.locked.placeholder}" disabled
          aria-label="${TEXT.locked.placeholder}">
        <div class="lk-actions">
          <button class="rd-action" type="button" disabled>${TEXT.locked.open}</button>
        </div>
        <p class="lk-note">${TEXT.locked.note}</p>
      </div>`;
    body.querySelector('.lk-name').append(createSmear(LOCKED.smear));
    // После провала брутфорса — «Сканировать» и тут
    if (state.scan === 'ready' || state.scan === 'running') {
      const scan = document.createElement('button');
      scan.type = 'button';
      scan.className = 'rd-action is-accent';
      scan.dataset.action = 'scan';
      scan.disabled = state.scan === 'running';
      scan.innerHTML = `${icon('scan')}<span>${TEXT.explorer.scan}</span>`;
      scan.addEventListener('click', startScan);
      body.querySelector('.lk-actions').prepend(scan);
    }
  },
};

// ---------- Фото: не открывается ----------

// Ни одно фото не открывается: вместо просмотра — окно ошибки с именем файла. ОК или ✕ — закрыть
const currentPhoto = () => FOLDERS.photos.items.find((item) => item.id === state.photo) ?? FOLDERS.photos.items[0];

export const viewerApp = {
  icon: 'image',
  dialog: true,
  title: () => TEXT.viewer.title,
  size: () => ({ w: 380, h: 230 }),
  render(body) {
    body.innerHTML = `
      <div class="pv-error">
        <div class="pv-error-icon">${icon('broken')}</div>
        <p class="pv-error-name"></p>
        <p class="pv-error-text">${TEXT.viewer.error}</p>
        <div class="lk-actions">
          <button class="rd-action" type="button" data-action="ok">${TEXT.viewer.ok}</button>
        </div>
      </div>`;
    body.querySelector('.pv-error-name').textContent = currentPhoto().name;
    body.querySelector('[data-action="ok"]').addEventListener('click', () => closeApp('viewer'));
  },
};
