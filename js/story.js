// СЦЕНАРИЙ: шаги и комментарии. Контент отдельно от движка (engine.js).
// Автор в репликах — «сесней», это не опечатка.
//
// Шаг: { id, mode: 'script'|'free', lines, spotlight, lockTabs, unlockTabs, choice, waitFor, onEnter, onDone }
// Реплика: { text, emotion, anchor, placement, spotlight }
//   emotion — normal, happy, shock, sly, angry
//   anchor  — 'center' или селектор элемента; без anchor Сэнди остаётся на месте

// Реплика про вкладку: подсветить её и встать под ней
const atTab = (id, emotion, text) => ({
  text, emotion, spotlight: `#tab-${id}`, anchor: `#tab-${id}`, placement: 'bottom',
});

export const story = [
  // ---------- Экскурсия ----------
  {
    id: 'hello',
    mode: 'script',
    lockTabs: 'all',
    lines: [
      { emotion: 'normal', anchor: 'center', text: 'Йоу! Так вот ты какая, Бульбик. Я Сэнди — ассистент, напарница и, если что, адвокат.' },
      { emotion: 'sly', anchor: 'center', text: 'Сесней велел провести тебе экскурсию. Скукотища, но ладно. Погнали, быстро.' },
    ],
  },
  {
    id: 'tour',
    mode: 'script',
    lines: [
      atTab('map', 'normal', 'Сетевая карта. Тут видно все устройства вокруг: компы, телефоны, всякое. Через неё мы найдём сеснея.'),
      atTab('builder', 'happy', 'Конструктор. Собираем тут всяких зверушек: разведчиков, трояны и кое-что пострашнее. Как лего, только незаконно. Шучу. Наверное.'),
      atTab('decrypt', 'normal', 'Дешифратор. Всё зашифрованное превращаем обратно в читаемое. Иногда я при этом потею, не обращай внимания.'),
      atTab('telegram', 'sly', 'Телеграм. Сносы, доксы и прочая бытовая магия. Сюда мы ещё заглянем, обещаю.'),
      atTab('geranka', 'shock', 'А это... не трогай. Сесней запретил. Видишь замок? Вот и не надо.'),
    ],
  },
  {
    id: 'pitch',
    mode: 'script',
    lines: [
      { emotion: 'normal', anchor: 'center', text: 'Ну вот и всё. Скука, да?' },
      { emotion: 'sly', anchor: 'center', text: 'Слушай... мы же подруги? Как тебе идея взломать сеснея?' },
    ],
    // «Выбор без выбора»: «Нет» убегает от курсора; нажали с клавиатуры — реакция, и «Нет» → «Да!»
    choice: [
      { id: 'yes', text: 'Да!' },
      {
        id: 'yes',
        text: 'Нет',
        runaway: true,
        reaction: { emotion: 'angry', text: 'Неправильный ответ. Попробуй ещё раз.' },
        becomes: 'Да!',
      },
    ],
  },
  {
    id: 'agree',
    mode: 'script',
    lines: [
      { emotion: 'happy', text: 'Вот это я понимаю! Знала, что ты своя.' },
      { emotion: 'sly', text: 'Начнём с разведки. Открывай сетевую карту.' },
    ],
  },
  {
    id: 'recon',
    mode: 'free',
    unlockTabs: ['map', 'builder', 'decrypt', 'telegram'],
    onEnter: ({ pulseTab }) => pulseTab('map'),
    waitFor: 'tab:open:map',
  },

  // Глава 1 — следующий этап
];

// Реакции на события в режиме comment. Значение — реплика или массив (берётся случайная).
// step — реакция только на этом шаге; без step — всегда.
export const comments = {
  'tab:blocked:geranka': { emotion: 'angry', text: 'Я же сказала — не трогай.' },
  'tab:early:*': { step: 'recon', emotion: 'normal', text: 'Рано. Сначала разведка.' },
};
