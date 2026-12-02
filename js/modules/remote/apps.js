// Мелкие окна стола: «Папка зашифрована», просмотр фото, заглушка Телеграма (глава 3).

import { emit } from '../../bus.js';
import { FOLDERS, LOCKED } from '../../data/files.js';
import { createSmear } from '../../smear.js';
import { play } from '../../sound.js';
import { remoteTexts } from '../../story.js';
import { render as renderWin, state } from './core.js';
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

// ---------- Просмотр фото ----------

const photos = () => FOLDERS.photos.items;
const currentPhoto = () => photos().find((item) => item.id === state.photo) ?? photos()[0];

export const viewerApp = {
  icon: 'image',
  title: () => `${currentPhoto().name} — ${TEXT.viewer.title}`,
  size: ({ w, h }) => ({ w: Math.min(640, w - 40), h: Math.min(460, h - 30) }),
  render(body) {
    const item = currentPhoto();
    body.innerHTML = `
      <div class="pv">
        <div class="pv-frame"></div>
        <div class="pv-bar">
          <button class="rw-btn" type="button" data-step="-1" aria-label="${TEXT.viewer.prev}">${icon('prev')}</button>
          <span class="pv-count"></span>
          <button class="rw-btn" type="button" data-step="1" aria-label="${TEXT.viewer.next}">${icon('next')}</button>
        </div>
      </div>`;
    const frame = body.querySelector('.pv-frame');
    if (item.src) {
      const img = document.createElement('img');
      img.src = item.src;
      img.alt = item.name;
      frame.append(img);
    } else {
      // TODO(автор): фото — src в data/files.js
      frame.classList.add('is-placeholder');
      frame.innerHTML = `${icon('image')}<span></span>`;
      frame.querySelector('span').textContent = `${item.name} · ${TEXT.viewer.placeholder}`;
    }
    const index = photos().indexOf(item);
    body.querySelector('.pv-count').textContent = `${index + 1} / ${photos().length}`;
    body.querySelectorAll('[data-step]').forEach((button) => {
      button.addEventListener('click', () => {
        const next = photos().at((index + Number(button.dataset.step)) % photos().length);
        state.photo = next.id;
        play('key');
        renderWin('viewer');
        emit(`remote:image:${next.id}`, { name: next.name });
      });
    });
  },
};

// ---------- Телеграм: заглушка до главы 3 ----------

export const telegramApp = {
  icon: 'telegram',
  title: () => TEXT.telegram.title,
  size: ({ w, h }) => ({ w: Math.min(420, w - 40), h: Math.min(420, h - 30) }),
  // TODO: глава 3 — вход в аккаунт, переписки
  render(body) {
    body.innerHTML = `
      <div class="tg">
        <div class="tg-logo">${icon('telegram')}</div>
        <p class="tg-title">${TEXT.telegram.title}</p>
        <p class="tg-text">${TEXT.telegram.login}</p>
        <input class="input" type="text" placeholder="${TEXT.telegram.phone}" disabled aria-label="${TEXT.telegram.phone}">
        <button class="rd-action is-accent" type="button" disabled>${TEXT.telegram.next}</button>
      </div>`;
  },
};
