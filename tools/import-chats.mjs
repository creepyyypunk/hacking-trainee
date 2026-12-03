// Перенос настоящих переписок в игру: _raw/simple/*.json → js/data/chats/<id>.json (+ медиа в assets/chats/<id>/).
// Запуск из корня проекта: node tools/import-chats.mjs   (повторный запуск после правок в исходниках — безопасен)
//
// Разметка в исходниках:
//   [[...]] внутри text   — секрет: содержимое удаляется вместе со скобками, на его месте — метка [[BROKEN]]
//                           (в игре — плашка «ДАННЫЕ УДАЛЕНЫ»). Непарная ]] или [[ — секрет до начала / до конца текста.
//   "hide": true          — сообщение битое целиком: в игру уходит только { broken: true, from, date }
//   media без "keep":true — заглушка нужного типа («не восстановлено из кэша»)
//   media с "keep": true  — файл из _raw/<имя исходника>/<src> копируется в assets/chats/<id>/ (фото и видео — через ffmpeg)
// Id сообщений из Телеграма не переносятся: в игре они перенумерованы с 1.
// В конце — проверка: валидность JSON, ни одной [[…]] кроме [[BROKEN]], тексты секретов не утекли.

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const RAW = path.join(ROOT, '_raw');
const SOURCES = path.join(RAW, 'simple');
const OUT = path.join(ROOT, 'js', 'data', 'chats');
const ASSETS = path.join(ROOT, 'assets', 'chats');
const CHATS_JS = path.join(ROOT, 'js', 'data', 'chats.js');

// Порядок — как в списке чатов в игре, сверху вниз.
// source — исходник в _raw/simple/ (его медиа — в _raw/<имя исходника без .json>/);
// id — латиницей: имя файла js/data/chats/<id>.json, папка assets/chats/<id>/, на него ссылается injected.json;
// nick — как чат подписан в игре (title)
const CHATS = [
  { source: 'шкет.json', id: 'shket', nick: 'шкет' },
  { source: 'вика главный советник.json', id: 'vika', nick: 'вика главный советник' },
  { source: 'вумен максоса.json', id: 'mari', nick: 'мари мажорка' },
  { source: 'пудель.json', id: 'pudel', nick: 'пудель' },
];

const BROKEN = '[[BROKEN]]';
const MEDIA_TYPES = ['photo', 'video', 'voice', 'videonote', 'sticker'];
const KEEP_OUT = ['injected.json']; // в js/data/chats/ — не наши файлы, их не трогаем

const errors = [];
const warnings = [];
const missingMedia = [];
const removed = [];
const check = [];
const rel = (file) => path.relative(ROOT, file).replaceAll('\\', '/');

// ---------- 0. _raw/ обязан быть в .gitignore ----------

function checkIgnored() {
  const git = spawnSync('git', ['check-ignore', '-q', '_raw/simple/x.json'], { cwd: ROOT });
  if (git.status === 0) return true;
  if (git.status === 1) return false;
  // git недоступен — смотрим .gitignore сами
  const ignore = fs.existsSync(path.join(ROOT, '.gitignore')) ? fs.readFileSync(path.join(ROOT, '.gitignore'), 'utf8') : '';
  return ignore.split(/\r?\n/).some((line) => ['_raw', '_raw/', '/_raw', '/_raw/'].includes(line.trim()));
}

if (!checkIgnored()) {
  console.error('СТОП: _raw/ не в .gitignore — личные переписки могут попасть в git. Добавь строку «_raw/» и запусти снова.');
  process.exit(1);
}

// ---------- 1. Чтение и разбор исходников ----------

// Позиция в тексте → «строка:столбец»
function lineCol(text, pos) {
  const before = text.slice(0, pos);
  const line = before.split('\n').length;
  return { line, col: pos - before.lastIndexOf('\n') };
}

function parseJson(file) {
  const text = fs.readFileSync(file, 'utf8').replace(/^﻿/, '');
  try {
    return { data: JSON.parse(text), text };
  } catch (error) {
    const pos = Number(error.message.match(/position (\d+)/)?.[1]);
    const where = Number.isFinite(pos) ? lineCol(text, pos) : null;
    const at = where ? `строка ${where.line}, столбец ${where.col}` : 'место не определено';
    // Сам текст строки не печатаем: в исходниках секреты
    errors.push(`${rel(file)}: невалидный JSON — ${at} (${error.message.replace(/\s*\(line.*$/, '')})`);
    return { data: null, text };
  }
}

const sources = CHATS.map((chat) => {
  const file = path.join(SOURCES, chat.source);
  if (!fs.existsSync(file)) {
    errors.push(`${rel(file)}: файла нет`);
    return { ...chat, file, messages: null };
  }
  const { data } = parseJson(file);
  const messages = Array.isArray(data) ? data : data?.messages;
  if (data && !Array.isArray(messages)) errors.push(`${rel(file)}: ожидался массив сообщений (или { messages: [...] })`);
  return { ...chat, file, messages: Array.isArray(messages) ? messages : null };
});

if (errors.length) finish();

// ---------- 2. Преобразование ----------

// В экспорте Telegram text бывает массивом кусков
const textOf = (value) => {
  if (value == null) return '';
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) return value.map((part) => (typeof part === 'string' ? part : part?.text ?? '')).join('');
  return String(value);
};

// «2026-11-09 15:53» → «2026-11-09T15:53:00»
function isoDate(value) {
  const m = String(value ?? '').match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})(?::(\d{2}))?/);
  return m ? `${m[1]}T${m[2]}:${m[3] ?? '00'}` : null;
}

// Секреты вырезаются целиком. Непарная ]] — секрет начался раньше (потерялась [[): режем всё от прошлой метки.
// Непарная [[ — режем до конца текста. Соседние метки склеиваются в одну.
function scrub(text) {
  const secrets = [];
  let out = '';
  let buf = '';
  let open = false;
  let secret = '';
  let orphan = false;
  for (const token of text.split(/(\[\[|\]\])/)) {
    if (token === '[[') {
      if (open) secret += token; // вложенная — часть того же секрета
      else {
        out += buf;
        buf = '';
        open = true;
        secret = '';
      }
    } else if (token === ']]') {
      if (open) {
        out += BROKEN;
        secrets.push(secret);
        open = false;
      } else {
        orphan = true;
        secrets.push(buf);
        out += BROKEN;
        buf = '';
      }
    } else if (open) secret += token;
    else buf += token;
  }
  if (open) {
    orphan = true;
    out += BROKEN;
    secrets.push(secret);
  } else out += buf;
  out = out.replace(/\[\[BROKEN\]\](?:\s*\[\[BROKEN\]\])+/g, BROKEN);
  return { text: out, secrets, orphan };
}

const pad = (n) => String(n).padStart(3, '0');
const fmtDur = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

// ffmpeg нужен только для медиа с keep: true
let ffmpeg;
function hasFfmpeg() {
  if (ffmpeg === undefined) {
    const bin = process.env.FFMPEG || 'ffmpeg';
    ffmpeg = spawnSync(bin, ['-version'], { stdio: 'ignore' }).status === 0 ? bin : null;
  }
  return ffmpeg;
}

// Файл свежий — не пересобираем
const upToDate = (src, dst) => fs.existsSync(dst) && fs.statSync(dst).mtimeMs >= fs.statSync(src).mtimeMs;

function runFfmpeg(args, label) {
  const result = spawnSync(hasFfmpeg(), ['-y', '-loglevel', 'error', ...args], { encoding: 'utf8' });
  if (result.status !== 0) {
    warnings.push(`${label}: ffmpeg упал — ${(result.stderr || '').trim().split('\n').at(-1)}`);
    return false;
  }
  return true;
}

const FIT = (max) => `scale=w='min(${max},iw)':h='min(${max},ih)':force_original_aspect_ratio=decrease,scale=trunc(iw/2)*2:trunc(ih/2)*2`;

// Копирует или пережимает медиа. Возвращает имя файла в assets/chats/<id>/ или null (тогда — заглушка)
function keepMedia(chat, media, n, label) {
  if (!media.src) {
    missingMedia.push(`${label}: ${media.type} — в исходнике нет src`);
    return null;
  }
  const rawDir = path.basename(chat.source, '.json');
  const src = path.join(RAW, rawDir, media.src);
  if (!fs.existsSync(src)) {
    missingMedia.push(`${label}: ${media.type} — нет файла _raw/${rawDir}/${media.src}`);
    return null;
  }
  const dir = path.join(ASSETS, chat.id);
  fs.mkdirSync(dir, { recursive: true });
  const ext = path.extname(src).toLowerCase();
  const base = `${pad(n)}-${media.type}`;

  if (media.type === 'voice' || media.type === 'sticker') { // как есть
    const name = base + ext;
    if (!upToDate(src, path.join(dir, name))) fs.copyFileSync(src, path.join(dir, name));
    return name;
  }
  if (media.type === 'photo') {
    const name = `${base}.jpg`;
    const dst = path.join(dir, name);
    if (upToDate(src, dst)) return name;
    if (!hasFfmpeg()) {
      warnings.push(`${label}: ffmpeg не найден — фото скопировано без сжатия`);
      const raw = base + ext;
      fs.copyFileSync(src, path.join(dir, raw));
      return raw;
    }
    // -q:v 4 ≈ качество 80%
    return runFfmpeg(['-i', src, '-vf', FIT(1280), '-q:v', '4', dst], label) ? name : null;
  }
  // video, videonote
  const name = `${base}.mp4`;
  const dst = path.join(dir, name);
  if (upToDate(src, dst)) return name;
  if (!hasFfmpeg()) {
    missingMedia.push(`${label}: ${media.type} — ffmpeg не найден, видео не пережать (поставь ffmpeg или задай FFMPEG=путь)`);
    return null;
  }
  const ok = runFfmpeg([
    '-i', src, '-vf', FIT(480), '-c:v', 'libx264', '-crf', '28', '-preset', 'veryfast', '-pix_fmt', 'yuv420p',
    '-c:a', 'aac', '-b:a', '96k', '-movflags', '+faststart', dst,
  ], label);
  return ok ? name : null;
}

const produced = new Map(); // ник → Set файлов медиа
const allSecrets = [];      // { chat, n, text } — для проверки утечек
const stats = [];

for (const chat of sources) {
  const files = new Set();
  produced.set(chat.id, files);
  const stat = {
    чат: chat.nick, файл: chat.id, всего: 0, me: 0, them: 0, битых: 0, сСекретом: 0, секретов: 0, медиаЗаглушек: 0, медиаНастоящих: 0,
  };
  const messages = [];
  chat.messages.forEach((raw, index) => {
    const n = messages.length + 1;
    const label = `${chat.source} №${index + 1}${raw?.id != null ? ` (id ${raw.id})` : ''}`;
    if (!raw || typeof raw !== 'object') {
      errors.push(`${label}: не объект`);
      return;
    }
    const from = raw.from === 'me' || raw.from === 'them' ? raw.from : null;
    if (!from) errors.push(`${label}: from должен быть "me" или "them", а не ${JSON.stringify(raw.from)}`);
    const date = isoDate(raw.date);
    if (!date) errors.push(`${label}: непонятная дата ${JSON.stringify(raw.date)}`);
    const message = { id: n, from: from ?? 'them', date: date ?? '' };
    stat.всего++;
    stat[message.from]++;

    // Секреты собираем и у скрытых сообщений: их текст тоже не должен утечь
    const scrubbed = scrub(textOf(raw.text));
    scrubbed.secrets.forEach((text) => allSecrets.push({ chat: chat.source, n: index + 1, text }));

    if (raw.hide === true) {
      if (textOf(raw.text).trim().length >= 4) allSecrets.push({ chat: chat.source, n: index + 1, text: textOf(raw.text) });
      message.broken = true;
      stat.битых++;
      messages.push(message);
      return;
    }
    if (scrubbed.orphan) {
      warnings.push(`${label}: непарные [[ / ]] — обрезал как секрет до начала/конца текста; поправь исходник`);
    }
    if (scrubbed.secrets.length) {
      stat.сСекретом++;
      stat.секретов += scrubbed.secrets.length;
    }
    message.text = scrubbed.text;

    if (raw.media) {
      let type = String(raw.media.type ?? '');
      if (!MEDIA_TYPES.includes(type)) {
        warnings.push(`${label}: неизвестный тип медиа «${type}» — показываю как фото`);
        type = 'photo';
      }
      const media = { type };
      const duration = Number(raw.media.duration);
      if (Number.isFinite(duration) && duration > 0) media.duration = Math.round(duration);
      if (raw.media.keep === true || raw.keep === true) {
        const name = keepMedia(chat, { ...raw.media, type }, n, label);
        if (name) {
          files.add(name);
          media.src = `assets/chats/${chat.id}/${name}`;
        }
      }
      if (media.src) stat.медиаНастоящих++;
      else stat.медиаЗаглушек++;
      message.media = media;
    } else if (!message.text) {
      warnings.push(`${label}: пустое сообщение без медиа`);
    }
    messages.push(message);
  });
  chat.out = {
    id: chat.id,
    title: chat.nick,
    avatarLetter: chat.nick.trim()[0].toUpperCase(),
    messages,
  };
  stats.push(stat);
}

if (errors.length) finish();

// ---------- 3. Запись ----------

// Одно сообщение — одна строка: так файл удобно читать и сравнивать в git
function format(chat) {
  const head = ['id', 'title', 'avatarLetter'].map((key) => `  ${JSON.stringify(key)}: ${JSON.stringify(chat[key])},`);
  const body = chat.messages.map((m) => `    ${JSON.stringify(m)}`).join(',\n');
  return `{\n${head.join('\n')}\n  "messages": [\n${body}\n  ]\n}\n`;
}

fs.mkdirSync(OUT, { recursive: true });
const written = new Set(KEEP_OUT);
for (const chat of sources) {
  const name = `${chat.id}.json`;
  fs.writeFileSync(path.join(OUT, name), format(chat.out), 'utf8');
  written.add(name);
}
// Старые файлы (заглушки, переименованные чаты) — убрать
for (const name of fs.readdirSync(OUT)) {
  if (name.endsWith('.json') && !written.has(name)) {
    const file = path.join(OUT, name);
    fs.rmSync(file, { force: true });
    if (fs.existsSync(file)) errors.push(`${rel(file)}: старый файл не удалился — удали руками`);
    else removed.push(name);
  }
}
// Медиа, которые больше не нужны
if (fs.existsSync(ASSETS)) {
  for (const dir of fs.readdirSync(ASSETS)) {
    const full = path.join(ASSETS, dir);
    if (!fs.statSync(full).isDirectory()) continue;
    const keep = produced.get(dir) ?? new Set();
    for (const name of fs.readdirSync(full)) if (!keep.has(name)) fs.rmSync(path.join(full, name));
    if (!fs.readdirSync(full).length) fs.rmdirSync(full);
  }
  if (!fs.readdirSync(ASSETS).length) fs.rmdirSync(ASSETS);
}

// ---------- 4. Проверка итоговых файлов ----------

const outFiles = fs.readdirSync(OUT).filter((name) => name.endsWith('.json')).map((name) => path.join(OUT, name));
const parsed = new Map();
for (const file of outFiles) {
  const { data, text } = parseJson(file);
  if (!data) continue;
  parsed.set(path.basename(file), data);
  // Любые [[ или ]], кроме метки [[BROKEN]]
  const bad = [];
  const re = /\[\[(?!BROKEN\]\])|(?<!\[\[BROKEN)\]\]/g;
  for (let m = re.exec(text); m; m = re.exec(text)) bad.push(lineCol(text, m.index));
  if (bad.length) errors.push(`${rel(file)}: скобки [[ ]] не только у метки [[BROKEN]] — ${bad.map((p) => `строка ${p.line}:${p.col}`).join(', ')}`);
}
check.push(`JSON валиден: ${parsed.size} из ${outFiles.length} файлов`);

// Тексты секретов (от 4 символов) не должны встречаться в игре открытым текстом — например, имя спрятано в одном
// сообщении, а в другом написано как есть. Печатаем только где (номер сообщения в исходнике = id в игре), без текста
const LETTER = /[\p{L}\p{N}]/u;
const leaks = new Map(); // «где секрет» → [«где нашёлся»]
for (const chat of sources) {
  const messages = parsed.get(`${chat.id}.json`)?.messages ?? [];
  for (const message of messages) {
    const lower = (message.text ?? '').toLowerCase();
    if (!lower) continue;
    for (const secret of allSecrets) {
      const needle = secret.text.trim().toLowerCase();
      if (needle.length < 4) continue;
      for (let at = lower.indexOf(needle); at >= 0; at = lower.indexOf(needle, at + 1)) {
        const whole = !LETTER.test(lower[at - 1] ?? ' ') && !LETTER.test(lower[at + needle.length] ?? ' ');
        const key = `${secret.chat} №${secret.n}`;
        if (!leaks.has(key)) leaks.set(key, new Set());
        leaks.get(key).add(`${chat.source} №${message.id}${whole ? '' : ' (внутри слова — скорее всего, не утечка)'}`);
      }
    }
  }
}
for (const [where, found] of leaks) {
  warnings.push(`секрет из ${where} открытым текстом в: ${[...found].join('; ')}`);
}

// injected.json ссылается на существующий чат
const injected = parsed.get('injected.json');
for (const item of injected?.messages ?? []) {
  const target = sources.find((chat) => chat.id === item.chat);
  if (!target) {
    errors.push(`injected.json: нет чата «${item.chat}» (есть: ${sources.map((c) => c.id).join(', ')})`);
    continue;
  }
  const count = target.out.messages.length;
  if (item.after !== 'end' && !(Number.isInteger(item.after) && item.after >= 0 && item.after < count)) {
    errors.push(`injected.json: after = ${JSON.stringify(item.after)} — в чате ${item.chat} индексы 0…${count - 1} (или "end")`);
  } else {
    const at = item.after === 'end' ? count - 1 : item.after;
    const m = target.out.messages[at];
    check.push(`injected.json: вставка в ${item.chat} после №${m.id} (индекс ${at}, ${Math.round((100 * (at + 1)) / count)}% от начала, ${m.date.replace('T', ' ').slice(0, 16)})`);
  }
}
// Порядок в chats.js совпадает с CHATS
const listed = fs.readFileSync(CHATS_JS, 'utf8').match(/CHAT_FILES\s*=\s*\[([^\]]*)\]/)?.[1]
  ?.match(/'([^']*)'|"([^"]*)"/g)?.map((s) => s.slice(1, -1)) ?? [];
const expected = sources.map((chat) => chat.id);
if (JSON.stringify(listed) !== JSON.stringify(expected)) {
  errors.push(`js/data/chats.js: CHAT_FILES = ${JSON.stringify(listed)}, а должно быть ${JSON.stringify(expected)}`);
}
// Настоящие медиа на месте
for (const chat of sources) {
  for (const m of chat.out.messages) {
    if (m.media?.src && !fs.existsSync(path.join(ROOT, m.media.src))) errors.push(`${chat.id}: нет файла ${m.media.src}`);
  }
}

finish();

function finish() {
  if (stats.length) {
    console.log('\nСообщений по чатам (в порядке списка):');
    console.table(stats.map((s) => ({ ...s, медиаЗаглушек: s.медиаЗаглушек, медиаНастоящих: s.медиаНастоящих })));
    console.log(`Итого: ${stats.reduce((sum, s) => sum + s.всего, 0)} сообщений`);
  }
  if (removed.length) console.log(`Удалены старые файлы: ${removed.join(', ')}`);
  for (const line of check) console.log(`✓ ${line}`);
  if (missingMedia.length) {
    console.log('\nМедиа с keep: true, которые показаны заглушкой:');
    missingMedia.forEach((line) => console.log(`  - ${line}`));
  }
  if (warnings.length) {
    console.log('\nПредупреждения:');
    warnings.forEach((line) => console.log(`  ! ${line}`));
  }
  if (errors.length) {
    console.log('\nОШИБКИ:');
    errors.forEach((line) => console.log(`  ✗ ${line}`));
    process.exit(1);
  }
  console.log('✓ В итоговых файлах нет [[…]] кроме [[BROKEN]]');
  console.log('\nГотово.');
  process.exit(0);
}
