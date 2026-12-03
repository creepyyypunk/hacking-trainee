// Файлы на доксер-станции (проводник главы 2) и то, что из них можно отправить в дешифратор.
// Всё выдумано. Подписи интерфейса — remoteTexts и decryptTexts в story.js.
//
// Папка: { title, parent, items }. Элемент: { id, kind, name, type, size, date, … }
//   kind: folder (id — ключ папки в FOLDERS), locked (зашифрованная папка),
//         game (ярлык), image, video, doc (.txt → Блокнот), download, cache, tdb (cache.tdb), dump (header.dump),
//         json (export.json)
//   Зашифрованная папка (locked) после ключа (глава 4) — обычная папка vault «для_бульбика»: state.remote.vault
//   after: 'scan' — появляется только после скана зашифрованной папки; 'export' — после экспорта чатов (глава 3)
//   decrypt — id в DECRYPT_FILES: файл можно отправить в дешифратор (перетащить или кнопкой), когда это позволяет сюжет
//   dox — файл можно отправить в Докс (вкладка «Телеграм» мастертула, глава 3)
// Клик по файлу — событие remote:<kind>:<id>, реакции Сэнди — в comments (story.js).

import { KEY_MESSAGE } from './chats.js';
import { README_TEXT } from './secrets.js';

// Боковая панель проводника, сверху вниз
export const SIDEBAR = ['root', 'games', 'photos', 'videos', 'downloads', 'documents', 'appdata', 'locked'];

// Путь до домашней папки — в адресной строке перед именами папок
export const HOME_PATH = ['Этот компьютер', 'Локальный диск (C:)', 'Пользователи'];

const game = (id, name) => ({ id, kind: 'game', name, type: 'Ярлык', size: '2 КБ', date: '14.03.2024 21:07' });

// Фото: ни одно не открывается — вместо просмотра окно «файл повреждён или зашифрован» (viewer в remote/apps.js),
// иконка в списке серая и глитчит. Все — про подарок: реакции Сэнди по имени, первая открытая — remote:image:first
const photo = (id, name, type, size, date) => ({ id, kind: 'image', name, type, size, date, broken: true });

export const FOLDERS = {
  root: {
    title: 'sesnei',
    parent: null,
    items: [
      { id: 'games', kind: 'folder', date: '02.11.2024 19:40' },
      { id: 'photos', kind: 'folder', date: '28.10.2024 13:12' },
      { id: 'videos', kind: 'folder', date: '15.09.2024 22:51' },
      { id: 'downloads', kind: 'folder', date: '01.12.2024 02:13' },
      { id: 'documents', kind: 'folder', date: '30.11.2024 23:58' },
      { id: 'appdata', kind: 'folder', date: '01.12.2024 03:01' },
      { id: 'locked', kind: 'locked', date: '??.??.???? ??:??' },
    ],
  },
  games: {
    title: 'Игры',
    parent: 'root',
    items: [game('sims3', 'Sims 3'), game('sims4', 'Sims 4'), game('minecraft', 'Minecraft'),
      game('winx', 'Клуб Винкс'), game('steam', 'Steam')],
  },
  photos: {
    title: 'Фото',
    parent: 'root',
    items: [
      photo('gift-idea', 'gift_idea_01.jpg', 'Файл «JPG»', '2,4 МБ', '02.10.2024 01:17'),
      photo('gift-ref', 'gift_ref.png', 'Файл «PNG»', '5,8 МБ', '14.10.2024 23:40'),
      photo('gift-2211', 'IMG_gift_2211.jpg', 'Файл «JPG»', '3,1 МБ', '22.10.2024 22:11'),
      photo('gift-final', 'gift_final_FINAL.jpg', 'Файл «JPG»', '2,9 МБ', '09.11.2024 04:02'),
      photo('gift-v2', 'gift_v2_точно_последний.jpg', 'Файл «JPG»', '3,0 МБ', '11.11.2024 03:48'),
    ],
  },
  videos: {
    title: 'Видео',
    parent: 'root',
    items: [
      { id: 'tutorial', kind: 'video', name: 'как_стать_хакером_за_5_минут.mp4', type: 'Файл «MP4»', size: '48 МБ', date: '15.09.2024 22:51' },
      { id: 'lambs', kind: 'video', name: 'смешные барашки и телята (подборка).mp4', type: 'Файл «MP4»', size: '1,3 ГБ', date: '02.07.2024 01:14' },
      { id: 'record', kind: 'video', name: 'запись_экрана_2024-08-19.mp4', type: 'Файл «MP4»', size: '312 МБ', date: '19.08.2024 23:59' },
    ],
  },
  downloads: {
    title: 'Загрузки',
    parent: 'root',
    items: [
      // Глава 3: переписки вторых аккаунтов девочек — в Докс
      { id: 'export', kind: 'json', name: 'export.json', type: 'Файл «JSON»', size: '38 КБ', date: 'только что', after: 'export', dox: 'export' },
      { id: 'header', kind: 'dump', name: 'header.dump', type: 'Файл «DUMP»', size: '4 КБ', date: 'только что', after: 'scan', decrypt: 'header' },
      { id: 'paranoia', kind: 'download', name: 'как_перестать_быть_параноиком.pdf', type: 'Документ PDF', size: '1,1 МБ', date: '01.12.2024 02:13' },
      { id: 'essay', kind: 'download', name: 'реферат_ФИНАЛ_точно_финал_2.docx', type: 'Документ Word', size: '86 КБ', date: '18.11.2024 04:40' },
      { id: 'mods', kind: 'download', name: 'minecraft_mods_(3).zip', type: 'Сжатая ZIP-папка', size: '214 МБ', date: '09.11.2024 17:26' },
      { id: 'hide', kind: 'download', name: '100_способов_спрятать_файл.pdf', type: 'Документ PDF', size: '3,4 МБ', date: '29.10.2024 01:02' },
      { id: 'cat-gif', kind: 'download', name: 'котик в кепке.gif', type: 'Файл «GIF»', size: '740 КБ', date: '21.10.2024 12:48' },
      { id: 'installer', kind: 'download', name: 'setup_ne_virus_chestno.exe', type: 'Приложение', size: '12 МБ', date: '05.10.2024 23:17' },
    ],
  },
  documents: {
    title: 'Документы',
    parent: 'root',
    items: [
      { id: 'todo', kind: 'doc', name: 'todo.txt', type: 'Текстовый документ', size: '1 КБ', date: '30.11.2024 23:58' },
      { id: 'passwords', kind: 'doc', name: 'пароли_НЕ_ОТКРЫВАТЬ.txt', type: 'Текстовый документ', size: '1 КБ', date: '11.11.2024 03:33' },
      { id: 'wifi', kind: 'doc', name: 'wifi.txt', type: 'Текстовый документ', size: '1 КБ', date: '04.02.2023 16:20' },
    ],
  },
  appdata: {
    title: 'AppData',
    parent: 'root',
    items: [{ id: 'telegram', kind: 'folder', date: '01.12.2024 03:01' }],
  },
  telegram: {
    title: 'Telegram',
    parent: 'appdata',
    items: [{ id: 'tdata', kind: 'folder', date: '01.12.2024 03:01' }],
  },
  tdata: {
    title: 'tdata',
    parent: 'telegram',
    items: [{ id: 'cache', kind: 'folder', date: '01.12.2024 03:01' }],
  },
  cache: {
    title: 'cache',
    parent: 'tdata',
    items: [
      // Глава 3: кэш переписок — после входа в Телеграм его можно отправить в дешифратор
      { id: 'tdb', kind: 'tdb', name: 'cache.tdb', type: 'Файл «TDB»', size: '23 МБ', date: '01.12.2024 03:01', decrypt: 'cache' },
      { id: 'map0', kind: 'cache', name: 'map0', type: 'Файл', size: '1 КБ', date: '01.12.2024 03:01' },
      { id: 'map1', kind: 'cache', name: 'map1', type: 'Файл', size: '1 КБ', date: '01.12.2024 03:01' },
      { id: 'media', kind: 'cache', name: 'media_cache.db', type: 'Файл «DB»', size: '64 МБ', date: '01.12.2024 02:58' },
      { id: 'cache-0', kind: 'cache', name: 'cache_0001.bin', type: 'Файл «BIN»', size: '8 МБ', date: '30.11.2024 22:10' },
      { id: 'cache-1', kind: 'cache', name: 'cache_0002.bin', type: 'Файл «BIN»', size: '8 МБ', date: '30.11.2024 22:11' },
    ],
  },
  // Глава 4: бывшая зашифрованная папка, открытая ключом. Вход в неё — только через строку locked в «sesnei»
  vault: {
    title: 'для_бульбика',
    parent: 'root',
    items: [
      { id: 'readme', kind: 'doc', name: 'прочитай.txt', type: 'Текстовый документ', size: '1 КБ', date: '22.11.2024 00:00' },
    ],
  },
};

// Зашифрованная папка: имени нет (на его месте смаз), длина смаза — как у «███████»
export const LOCKED = { id: 'locked', smear: 7, type: 'Папка (зашифрована)', size: '—' };
// Она же, открытая ключом (глава 4): строка-папка, ведёт в FOLDERS.vault
export const VAULT = { id: 'vault', kind: 'folder', date: '22.11.2024 00:00' };

// Документы из «Документов» (и записка из открытой папки) — открываются в Блокноте.
// TODO(автор): тексты — черновики, можно переписать
export const DOCS = {
  // Глава 4: записка в папке «для_бульбика» — текст в secrets.js
  readme: { text: README_TEXT },
  todo: {
    text: [
      '— купить корм коту',
      '— починить роутер (опять)',
      '— спрятать папку получше',
      '— НЕ забыть про 22.11',
      '— выспаться (не получится)',
    ].join('\n'),
  },
  passwords: {
    text: 'Ха-ха. Нет.\n\nНу правда, кто хранит пароли в файле «пароли»?',
  },
  wifi: {
    text: 'Wi‑Fi: sesnei-home\nпароль: в блокноте на рабочем столе\n\n(да, это и есть блокнот на рабочем столе)\n(нет, пароля тут нет)',
  },
};

// ---------- Дешифратор ----------

// Файлы, которые можно отправить в дешифратор. Модуль общий на всю игру: новые файлы — сюда.
// log — строки анализа; result — [подпись, значение, danger] — итог; key — после анализа поле ключа
// restore — после анализа «восстановить?» и кнопка: { question, log, done } (глава 3, кэш Телеграма)
// instant — анализ не нужен: итог виден сразу, как файл загружен; decode — кнопка «Расшифровать» (ключ из чата):
// { log } — строки расшифровки (глава 3: её прерывает первое сообщение девочки, строк хватает с запасом)
// и { layers: { log, result } } — анализ слоёв перед мини-игрой (глава 3, часть 4)
// Когда файл можно достать на станции — AVAILABLE в modules/decrypt.js
export const DECRYPT_FILES = {
  header: {
    name: 'header.dump',
    size: '4 КБ',
    source: 'DOXER-STATION · Загрузки',
    log: [
      'чтение заголовка … 4096 байт',
      'сигнатура контейнера … найдена',
      'алгоритм … AES-256',
      'режим … XTS',
      'итерации ключа … 500 000',
      'поиск ключа на устройстве …',
      'реестр … пусто',
      'хранилище учётных данных … пусто',
      'ключ на устройстве … не найден',
    ],
    result: [
      ['шифрование', 'AES-256'],
      ['требуется', 'ключ'],
      ['формат ключа', 'XXXX-XXXX-XXXX-XXXX'],
      ['ключ на устройстве', 'не найден', true],
    ],
    key: true,
  },
  // Глава 3: кэш Телеграма из AppData — из него восстанавливаются переписки секретного аккаунта
  cache: {
    name: 'cache.tdb',
    size: '23 МБ',
    source: 'DOXER-STATION · AppData/Telegram',
    log: [
      'чтение файла … 23 МБ',
      'сигнатура … TDB, кэш Telegram Desktop',
      'шифрование кэша … локальный ключ',
      'локальный ключ … найден в tdata',
      'индекс сообщений … повреждён частично',
      'аккаунт … sesnei_secret',
      'чатов в кэше … 4',
    ],
    result: [
      ['тип', 'кэш Telegram'],
      ['аккаунт', 'sesnei_secret'],
      ['чатов', '4'],
      ['целостность', 'частично повреждён', true],
    ],
    restore: {
      question: 'кэш Telegram · восстановить историю?',
      log: [
        'распаковка индекса …',
        'сборка чатов … 1 / 4',
        'сборка чатов … 2 / 4',
        'сборка чатов … 3 / 4',
        'сборка чатов … 4 / 4',
        'битые блоки … пропущены',
        'синхронизация с клиентом …',
        'история восстановлена',
      ],
      done: 'история восстановлена · откройте Телеграм',
    },
  },
  // Глава 3: зашифрованный ключ из переписки (сообщение — data/chats/injected.json)
  key: {
    name: 'key.enc',
    size: '1 КБ',
    source: 'Телеграм · переписка',
    instant: true,
    log: [],
    result: [
      ['тип', 'ключ, зашифрован'],
      ['источник', 'Телеграм · sesnei_secret'],
      ['содержимое', KEY_MESSAGE?.text ?? '—'],
      // Приписка к шифру («— от папки») или строка над ним — без тире и двоеточия по краям
      ['подпись', (() => {
        const text = (KEY_MESSAGE?.tail || KEY_MESSAGE?.note || '').replace(/^[\s—–-]+|[\s:]+$/g, '');
        return text ? `«${text}»` : '—';
      })()],
    ],
    decode: {
      log: [
        'чтение шифра … 64 символа',
        'подбор схемы … XOR + base64',
        'XOR-слой … снят',
        'base64 … раскодирован',
        'перестановка блоков … 1 / 8',
        'перестановка блоков … 2 / 8',
        'перестановка блоков … 3 / 8',
        'перестановка блоков … 4 / 8',
        'перестановка блоков … 5 / 8',
        'перестановка блоков … 6 / 8',
        'перестановка блоков … 7 / 8',
        'перестановка блоков … 8 / 8',
        'сборка ключа …',
      ],
      // Глава 3, часть 4: «Расшифровать» после гераньки — короткий анализ, итог — и мини-игра (modules/keygame.js)
      layers: {
        log: [
          'повторный разбор шифра …',
          'внешний слой … защищён',
          'обнаружено слоёв … 3',
          'автоматический обход … отказ',
        ],
        result: 'многослойное шифрование · требуется ручной обход',
      },
    },
  },
};
