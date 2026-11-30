// Вход: сцены до появления Сэнди. Сценарий запускает их событием intro:play:<имя>,
// о конце они сообщают событием intro:done:<имя>.

import * as boot from './boot.js';
import { emit, on } from './bus.js';
import { crtOn } from './effects.js';
import * as login from './login.js';
import { getScreen, showScreen } from './screens.js';

const SCENES = {
  login: login.runLogin,
  boot: boot.runBoot,

  // Панель и приветствие. Экран уже переключил сценарий
  async welcome() {
    await crtOn(getScreen('desktop'));
    await boot.runWelcome();
  },

  // Повторное открытие: короткая версия
  async back() {
    await boot.runWelcomeBack();
    showScreen('desktop');
    await crtOn(getScreen('desktop'), 700);
  },
};

export function initIntro() {
  login.initLogin();
  for (const [name, run] of Object.entries(SCENES)) {
    on(`intro:play:${name}`, () => run().then(() => emit(`intro:done:${name}`)));
  }
}

export function reset() {
  login.reset();
  boot.reset();
}
