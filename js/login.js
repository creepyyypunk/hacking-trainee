// Форма входа и пасхалки ошибок. Что происходит после входа — в boot.js.

import { glitch, shake, wait } from './effects.js';
import { play } from './sound.js';

const LOGIN = 'бульбик';
const PASSWORD_DIGITS = '22112005';

// Фразы зависят от номера неудачной попытки
function loginErrorText(attempt, value) {
  if (attempt <= 2) return `Какая ещё ${value || '…'}, меняй`;
  if (attempt <= 4) return 'Бульбик, это уже не смешно';
  return 'Подсказка: так тебя называет только один человек';
}

function passwordErrorText(attempt) {
  if (attempt <= 2) return 'Так... Не дури)';
  if (attempt <= 4) return 'Ты что, забыла свой день рождения?';
  return 'Формат: дд.мм.гггг. Ну же, ты знаешь эту дату';
}

const $ = (id) => document.getElementById(id);

// Промис завершается, когда логин и пароль верны
export function runLogin() {
  const card = $('shell');
  const form = $('login-form');
  const name = makeField('login-name');
  const pass = makeField('login-pass');

  name.input.focus();
  wait(350).then(() => glitch($('login-title'), 900)); // после появления карточки

  return new Promise((resolve) => {
    let loginFails = 0;
    let passFails = 0;

    function fail(field, text) {
      field.showError(text);
      field.input.focus();
      field.input.select();
      shake(card);
      play('error');
    }

    form.addEventListener('submit', (event) => {
      event.preventDefault();

      const login = name.input.value.trim();
      if (login.toLowerCase() !== LOGIN) {
        loginFails += 1;
        pass.clearError();
        fail(name, loginErrorText(loginFails, login));
        return;
      }

      const digits = pass.input.value.replace(/\D/g, '');
      if (digits !== PASSWORD_DIGITS) {
        passFails += 1;
        fail(pass, passwordErrorText(passFails));
        return;
      }

      // Отключённая форма больше не отправится
      for (const el of form.elements) el.disabled = true;
      resolve();
    });
  });
}

function makeField(id) {
  const input = $(id);
  const error = $(`${id}-error`);

  const field = {
    input,
    showError(text) {
      error.textContent = text;
      input.setAttribute('aria-invalid', 'true');
    },
    clearError() {
      error.textContent = '';
      input.removeAttribute('aria-invalid');
    },
  };

  input.addEventListener('input', (event) => {
    field.clearError();
    if (event.inputType?.startsWith('insert')) play('key');
  });

  return field;
}
