// Точка входа.

import { initCards } from './cards.js';
import { isDev } from './config.js';
import { initDesktop } from './desktop.js';
import { startStory } from './engine.js';
import { initIntro } from './intro.js';
import { initBlackwall } from './modules/blackwall.js';
import { initBuilder } from './modules/builder.js';
import { initDecrypt } from './modules/decrypt.js';
import { initFinal } from './modules/final.js';
import { initGeranka } from './modules/geranka.js';
import { initMap } from './modules/map.js';
import { initPhone } from './modules/phone.js';
import { initRemote } from './modules/remote/desk.js';
import { initScout } from './modules/scout.js';
import { initTelegramTool } from './modules/telegram.js';
import { initMusic } from './music.js';
import { initSandy } from './sandy.js';
import { initSettings } from './settings.js';
import { handleReset, migrateSave } from './store.js';

async function start() {
  migrateSave(); // до всего: карточки и шаг читаются из сохранения
  initDesktop();
  initSettings(); // шестерёнка в шапке: после неё
  initMusic();
  initMap(); // до initCards: карточки узлов восстанавливаются вместе с остальными
  initPhone();
  initScout();
  initBuilder();
  initDecrypt();
  initTelegramTool(); // до initCards: карточки докса восстанавливаются вместе с остальными
  initGeranka();
  initRemote();
  initFinal();     // глава 4: плашка в рабочей области
  initBlackwall(); // глава 4: заслон
  initCards();
  initSandy();
  initIntro();
  if (isDev()) { // на проде без ?dev код панели даже не загружается
    // Отладчик не загрузился — это не повод не запускать игру
    await import('./dev.js').then((dev) => dev.initDev()).catch(console.error);
  }
  startStory();
}

if (!handleReset()) start();
