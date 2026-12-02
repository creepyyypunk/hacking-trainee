// Точка входа.

import { initCards } from './cards.js';
import { initDesktop } from './desktop.js';
import { startStory } from './engine.js';
import { initIntro } from './intro.js';
import { initBuilder } from './modules/builder.js';
import { initMap } from './modules/map.js';
import { initScout } from './modules/scout.js';
import { initSandy } from './sandy.js';
import { handleReset } from './store.js';

// Панель разработчика: на проде без ?dev её код даже не загружается
function isDev() {
  return new URLSearchParams(location.search).has('dev')
    || ['localhost', '127.0.0.1'].includes(location.hostname);
}

async function start() {
  initDesktop();
  initMap(); // до initCards: карточки узлов восстанавливаются вместе с остальными
  initScout();
  initBuilder();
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
