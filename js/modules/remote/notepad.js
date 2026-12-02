// Блокнот на доксер-станции: заметки слева, текст справа, только чтение.
// Заметки — data/notes.js, документы из «Документов» — data/files.js (DOCS), подписи — remoteTexts.notepad.
// [[BROKEN]] в тексте — красная глитч-плашка «▓▓ ДАННЫЕ УДАЛЕНЫ ▓▓».

import { emit } from '../../bus.js';
import { DOCS, FOLDERS } from '../../data/files.js';
import { BROKEN, getNote, NOTES } from '../../data/notes.js';
import { play } from '../../sound.js';
import { remoteTexts } from '../../story.js';
import { render as renderWin, state } from './core.js';

const TEXT = remoteTexts.notepad;

const docId = (note) => (note?.startsWith('doc:') ? note.slice(4) : null);
const docName = (id) => FOLDERS.documents.items.find((item) => item.id === id).name;

// Что открыто: { title, date, text } или null
function current() {
  const doc = docId(state.note);
  if (doc) return { title: docName(doc), date: '', text: DOCS[doc].text };
  return getNote(state.note) ?? null;
}

export const notepadApp = {
  icon: 'notepad',
  title: () => (current() ? `${current().title} — ${TEXT.title}` : TEXT.title),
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

  // Открытый из проводника документ — отдельно, над заметками
  const doc = docId(state.note);
  if (doc) {
    addText(list, 'p', 'np-group', TEXT.file);
    list.append(createItem(state.note, docName(doc), ''));
  }
  addText(list, 'p', 'np-group', TEXT.notes);
  for (const note of NOTES) list.append(createItem(note.id, note.title, note.date));

  const open = current();
  if (!open) {
    addText(page, 'p', 'np-empty', TEXT.empty);
    return;
  }
  addText(page, 'h3', 'np-title', open.title);
  if (open.date) addText(page, 'p', 'np-date', open.date);
  fillText(addText(page, 'div', 'np-text', ''), open.text);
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

function openNote(id) {
  if (id === state.note) return;
  play('key');
  state.note = id;
  renderWin('notepad');
  if (!docId(id)) emit(`remote:note:${id}`);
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
