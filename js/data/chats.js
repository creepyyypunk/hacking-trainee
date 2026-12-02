// Переписки секретного аккаунта сеснея в Телеграме на его столе (глава 3). Как подменить своими — «Глава 3» в CLAUDE.md.
// Файлы чатов генерирует tools/import-chats.mjs из _raw/simple/ (руками их не правим — перезапусти скрипт).
//
// Чат — js/data/chats/<ник>.json: { id, title, avatarLetter, messages: [{ id, from: 'me'|'them', date, text, media?, broken? }] }
//   date   — «2026-11-09T15:53:00»
//   text   — [[BROKEN]] внутри — удалённый кусок: красная глитч-плашка «▓▓ ДАННЫЕ УДАЛЕНЫ ▓▓»
//   media  — { type: photo|video|voice|videonote|sticker, duration?, src? }: без src — заглушка «не восстановлено из кэша»,
//            src — настоящий файл (assets/chats/<ник>/…)
//   broken — true: всё сообщение не восстановлено, вместо пузыря — смаз (text у такого нет)
// injected.json — сообщения, которые игра ВСТАВЛЯЕТ поверх экспорта (экспорт не правим):
//   { messages: [{ chat: <id чата>, after: <индекс сообщения в его messages, с 0> | 'end', message: { … } }] }
//   у вставки нет date — берётся дата сообщения перед ней; key: true — зашифрованный ключ
//   (note — подпись над шифром, caption — под ним)

// Чаты в списке Телеграма — в этом порядке (имя файла без .json). Тот же порядок — CHATS в tools/import-chats.mjs
const CHAT_FILES = ['шкет', 'вика главный советник', 'вумен максоса', 'пудель'];

const load = async (name) => {
  const response = await fetch(new URL(`./chats/${encodeURIComponent(name)}.json`, import.meta.url));
  if (!response.ok) throw new Error(`${name}.json: ${response.status}`);
  return response.json();
};

// Битый файл не должен ронять игру: чат останется пустым, ошибка — в консоли
const loadChat = (name) => load(name).catch((error) => {
  console.error('Чат не загрузился:', error);
  return { id: name, title: name, avatarLetter: '?', messages: [] };
});

const [chats, injected] = await Promise.all([
  Promise.all(CHAT_FILES.map(loadChat)),
  load('injected').catch((error) => {
    console.error('injected.json не загрузился:', error);
    return { messages: [] };
  }),
]);

for (const { chat: id, after, message } of injected.messages ?? []) {
  const chat = chats.find((item) => item.id === id);
  if (!chat) {
    console.error(`injected.json: нет чата «${id}»`);
    continue;
  }
  const at = after === 'end' ? chat.messages.length : Math.max(0, Math.min(after + 1, chat.messages.length));
  const before = chat.messages[at - 1];
  chat.messages.splice(at, 0, { date: before?.date ?? '', ...message, injected: true });
}

export const CHATS = chats;
export const getChat = (id) => CHATS.find((chat) => chat.id === id) ?? null;

// Сообщение с ключом и его чат
const keyChat = CHATS.find((chat) => chat.messages.some((message) => message.key));
export const KEY_CHAT = keyChat?.id ?? null;
export const KEY_MESSAGE = keyChat?.messages.find((message) => message.key) ?? null;
