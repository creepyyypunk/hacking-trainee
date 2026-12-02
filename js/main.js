// Точка входа.

import { initCards } from './cards.js';
import { initDesktop } from './desktop.js';
import { startStory } from './engine.js';
import { initIntro } from './intro.js';
import { initBuilder } from './modules/builder.js';
import { initDecrypt } from './modules/decrypt.js';
import { initGeranka } from './modules/geranka.js';
import { initMap } from './modules/map.js';
import { initPhone } from './modules/phone.js';
import { initRemote } from './modules/remote/desk.js';
import { initScout } from './modules/scout.js';
import { initTelegramTool } from './modules/telegram.js';
import { initSandy } from './sandy.js';
import { handleReset, migrateSave } from './store.js';

// Панель разработчика: на проде без ?dev её код даже не загружается
function isDev() {
  return new URLSearchParams(location.search).has('dev')
    || ['localhost', '127.0.0.1'].includes(location.hostname);
}

async function start() {
  migrateSave(); // до всего: карточки и шаг читаются из сохранения
  initDesktop();
  initMap(); // до initCards: карточки узлов восстанавливаются вместе с остальными
  initPhone();
  initScout();
  initBuilder();
  initDecrypt();
  initTelegramTool(); // до initCards: карточки докса восстанавливаются вместе с остальными
  initGeranka();
  initRemote();
  initCards();
  initSandy();
  initIntro();
  if (isDev()) {
    // Отладчик не загрузился — это не повод не запускать игру
    await import('./dev.js').then((dev) => dev.initDev()).catch(console.error);
  }
  startStory();
}

if (!handleReset()) start();
