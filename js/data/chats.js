// Переписки секретного аккаунта сеснея в Телеграме на его столе (глава 3). Как подменить своими — «Глава 3» в CLAUDE.md.
// Файлы чатов генерирует tools/import-chats.mjs из _raw/simple/ (руками их не правим — перезапусти скрипт).
//
// Чат — js/data/chats/<id>.json: { id, title, avatarLetter, messages: [{ id, from: 'me'|'them', date, text, media?, broken? }] }
//   date   — «2026-11-09T15:53:00»
//   text   — [[BROKEN]] внутри — удалённый кусок: красная глитч-плашка «▓▓ ДАННЫЕ УДАЛЕНЫ ▓▓»
//   media  — { type: photo|video|voice|videonote|sticker, duration?, src? }: без src — заглушка «не восстановлено из кэша»,
//            src — настоящий файл (assets/chats/<id>/…)
//   broken — true: всё сообщение не восстановлено, вместо пузыря — смаз (text у такого нет)
// injected.json — сообщения, которые игра ВСТАВЛЯЕТ поверх экспорта (экспорт не правим):
//   { messages: [{ chat: <id чата>, after: <индекс сообщения в файле чата, с 0> | 'end', messages: [{ … }, …] }] }
//   (вместо messages можно одно message). after — индекс в исходном файле чата: вставки друг друга не сдвигают,
//   несколько сообщений одной вставки идут подряд по порядку. У вставки нет date — берётся дата сообщения перед ней.
//   key: true — зашифрованный ключ: text — шифр, tail — приписка в той же строке, note — строка над ним, caption — под ним

// Чаты в списке Телеграма — в этом порядке (имя файла без .json, латиницей; подпись чата — title внутри файла).
const CHAT_FILES = ['shket', 'mari', 'vika', 'pudel'];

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

// Индексы after — по исходным файлам: вставляем с конца, чтобы ранние вставки не сдвигали поздние
// (при равном after — последняя по списку первой, тогда по порядку они и лягут)
const inserts = (injected.messages ?? []).map((item, order) => {
  const chat = chats.find(({ id }) => id === item.chat);
  if (!chat) console.error(`injected.json: нет чата «${item.chat}»`);
  const at = item.after === 'end' ? Infinity : item.after + 1;
  return { chat, at, order, messages: item.messages ?? (item.message ? [item.message] : []) };
}).filter(({ chat }) => chat).sort((a, b) => b.at - a.at || b.order - a.order);

for (const { chat, at: wanted, messages } of inserts) {
  const at = Math.max(0, Math.min(wanted, chat.messages.length));
  const date = chat.messages[at - 1]?.date ?? '';
  chat.messages.splice(at, 0, ...messages.map((message) => ({ date, ...message, injected: true })));
}

export const CHATS = chats;
export const getChat = (id) => CHATS.find((chat) => chat.id === id) ?? null;

// Сообщение с ключом и его чат
const keyChat = CHATS.find((chat) => chat.messages.some((message) => message.key));
export const KEY_CHAT = keyChat?.id ?? null;
export const KEY_MESSAGE = keyChat?.messages.find((message) => message.key) ?? null;
