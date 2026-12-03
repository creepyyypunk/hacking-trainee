// Блокнот на доксер-станции, только чтение. Два режима:
// - notepadApp — открыт с панели задач: заметки слева, текст справа (state.note — открытая заметка);
// - docApp — .txt из проводника: только этот файл, заголовок окна — имя файла. Каждый файл — своё окно
//   с id doc:<id> (окна у core.js — по id, приложение — по части до двоеточия).
// Заметки — data/notes.js, документы — data/files.js (DOCS), подписи — remoteTexts.notepad.
// [[BROKEN]] в тексте — красная глитч-плашка «▓▓ ДАННЫЕ УДАЛЕНЫ ▓▓».

import { emit } from '../../bus.js';
import { DOCS, FOLDERS } from '../../data/files.js';
import { BROKEN, getNote, NOTES } from '../../data/notes.js';
import { play } from '../../sound.js';
import { saveState } from '../../store.js';
import { remoteTexts } from '../../story.js';
import { render as renderWin, state } from './core.js';

const TEXT = remoteTexts.notepad;

// Окно документа: doc:<id> ↔ id в DOCS
export const docWin = (id) => `doc:${id}`;
const docOf = (win) => win.slice(4);
// Документ может лежать в любой папке: «Документы», открытая папка главы 4 (прочитай.txt)
export const docName = (id) => Object.values(FOLDERS).flatMap((folder) => folder.items)
  .find((item) => item.kind === 'doc' && item.id === id).name;

// ---------- Заметки (с панели задач) ----------

export const notepadApp = {
  icon: 'notepad',
  title: () => {
    const note = getNote(state.note);
    return note ? `${note.title} — ${TEXT.title}` : TEXT.title;
  },
  size: ({ w, h }) => ({ w: Math.min(720, w - 40), h: Math.min(440, h - 30) }),
  render: renderNotepad,
};

function renderNotepad(body) {
  body.innerHTML = `
    <div class="np">
      <nav class="np-list" aria-label="${TEXT.list}"></nav>
      <article class="np-page"></article>
    </div>`;
  const list = body.querySelector('.np-list');
  const page = body.querySelector('.np-page');

  addText(list, 'p', 'np-group', TEXT.notes);
  for (const note of NOTES) list.append(createItem(note.id, note.title, note.date));

  const open = getNote(state.note);
  if (open) fillPage(page, open);
  else addText(page, 'p', 'np-empty', TEXT.empty);
}

function createItem(id, title, date) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = `np-item ${id === state.note ? 'is-active' : ''}`;
  button.dataset.note = id;
  addText(button, 'span', 'np-item-title', title);
  if (date) addText(button, 'span', 'np-item-date', date);
  button.addEventListener('click', () => openNote(id));
  return button;
}

// Уже открытую — не перерисовываем, но событие шлём: шаг, который её ждёт, не должен застрять.
// notesRead в сохранении — заметки уже читали: дошла до «пошарь в блокноте», а она там уже была (story.js, notes-again)
function openNote(id) {
  saveState({ notesRead: true });
  if (id !== state.note) {
    play('key');
    state.note = id;
    renderWin('notepad');
  }
  emit(`remote:note:${id}`);
}

// ---------- Один документ (из проводника) ----------

export const docApp = {
  icon: 'notepad',
  title: (win) => `${docName(docOf(win))} — ${TEXT.title}`,
  size: ({ w, h }) => ({ w: Math.min(520, w - 40), h: Math.min(360, h - 30) }),
  render(body, win) {
    body.innerHTML = '<article class="np-page np-doc"></article>';
    const id = docOf(win);
    fillPage(body.querySelector('.np-page'), { title: docName(id), text: DOCS[id].text });
  },
};

// ---------- Общее ----------

function fillPage(page, { title, date, text }) {
  addText(page, 'h3', 'np-title', title);
  if (date) addText(page, 'p', 'np-date', date);
  fillText(addText(page, 'div', 'np-text', ''), text);
}

// Текст с битыми кусками
function fillText(el, text) {
  text.split(BROKEN).forEach((part, i) => {
    if (i > 0) {
      const broken = addText(el, 'span', 'np-broken glitch-soft', TEXT.broken);
      broken.dataset.text = TEXT.broken;
    }
    el.append(part);
  });
}

function addText(parent, tag, className, text) {
  const el = document.createElement(tag);
  el.className = className;
  el.textContent = text;
  parent.append(el);
  return el;
}
