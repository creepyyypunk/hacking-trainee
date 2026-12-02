// Линейные иконки удалённого стола, 24×24. Без логотипов: только общие символы.

const LOCK = '<rect x="8.5" y="13" width="7" height="5.5" rx="1"/><path d="M10 13v-1.5a2 2 0 0 1 4 0V13"/>';
const FOLDER = '<path d="M3 7.5A1.5 1.5 0 0 1 4.5 6h4.2l2 2h8.8A1.5 1.5 0 0 1 21 9.5v8a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5z"/>';
const FILE = '<path d="M14 3H6.5A1.5 1.5 0 0 0 5 4.5v15A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5V8z"/><path d="M14 3v5h5"/>';

const PATHS = {
  folder: FOLDER,
  locked: `<path d="M3 7.5A1.5 1.5 0 0 1 4.5 6h4.2l2 2h8.8A1.5 1.5 0 0 1 21 9.5v8a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5z"/>${LOCK}`,
  file: FILE,
  doc: `${FILE}<path d="M8.5 12.5h7M8.5 15.5h7M8.5 9.5h3"/>`,
  image: '<rect x="3.5" y="4.5" width="17" height="15" rx="1.5"/><circle cx="9" cy="10" r="1.6"/><path d="m20.5 16-4.5-4.5-8.5 8"/>',
  // Битая картинка: рамка с трещиной (фото, которые не открываются)
  broken: '<path d="M11 4.5H5A1.5 1.5 0 0 0 3.5 6v12A1.5 1.5 0 0 0 5 19.5h6M13.5 4.5H19A1.5 1.5 0 0 1 20.5 6v12a1.5 1.5 0 0 1-1.5 1.5h-5.5"/><path d="m12.5 4.5-2 4 3 3-2.5 4 1.5 4"/><circle cx="7.5" cy="9" r="1.3"/>',
  video: '<rect x="3" y="5.5" width="13" height="13" rx="1.5"/><path d="m16 10.5 5-3v9l-5-3"/>',
  game: '<path d="M7 7h10a4.5 4.5 0 0 1 4.5 4.8l-.4 4a2.6 2.6 0 0 1-4.7 1.2L15 15H9l-1.4 2a2.6 2.6 0 0 1-4.7-1.2l-.4-4A4.5 4.5 0 0 1 7 7zM7 9.5v3M5.5 11h3M15.5 10h.01M18 12h.01"/>',
  download: `${FILE}<path d="M12 10.5v6M9.5 14l2.5 2.5 2.5-2.5"/>`,
  cache: '<ellipse cx="12" cy="6" rx="7.5" ry="2.8"/><path d="M4.5 6v12c0 1.5 3.4 2.8 7.5 2.8s7.5-1.3 7.5-2.8V6M4.5 12c0 1.5 3.4 2.8 7.5 2.8s7.5-1.3 7.5-2.8"/>',
  dump: `${FILE}<path d="M8.5 12h1.5M12 12h3.5M8.5 15h3.5M14 15h1.5"/>`,
  json: `${FILE}<path d="M10 11.5c-1 0-1 .6-1 1.2s0 1.3-.8 1.3c.8 0 .8.7.8 1.3s0 1.2 1 1.2M14 11.5c1 0 1 .6 1 1.2s0 1.3.8 1.3c-.8 0-.8.7-.8 1.3s0 1.2-1 1.2"/>`,
  bot: '<rect x="5" y="8.5" width="14" height="10.5" rx="3"/><path d="M12 8.5V5.5M12 4.5h.01M9.5 13h.01M14.5 13h.01M9.5 16h5M3 13v2M21 13v2"/>',
  home: '<path d="M4 10.5 12 4l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5.5h-5V20H5a1 1 0 0 1-1-1z"/>',
  explorer: `${FOLDER}<path d="M3 11h18"/>`,
  notepad: '<rect x="5" y="3.5" width="14" height="17" rx="1.5"/><path d="M8.5 8h7M8.5 11.5h7M8.5 15h4"/>',
  telegram: '<path d="M21 4 3 11l6 2.3M21 4l-3.5 16-8.5-6.7M21 4 9 13.3V19l3-3.3"/>',
  wifi: '<path d="M2.5 9a14 14 0 0 1 19 0M5.5 12.5a9.5 9.5 0 0 1 13 0M8.7 16a5 5 0 0 1 6.6 0"/><path d="M12 19.5h.01"/>',
  volume: '<path d="M4 9.5h3.5L12 6v12l-4.5-3.5H4z"/><path d="M15.5 9.5a3.5 3.5 0 0 1 0 5M18 7a7 7 0 0 1 0 10"/>',
  battery: '<rect x="2.5" y="7.5" width="17" height="9" rx="1.5"/><path d="M21.5 10.5v3M5.5 10.5v3M8.5 10.5v3"/>',
  lock: '<rect x="5" y="11" width="14" height="9.5" rx="1.5"/><path d="M8 11V8a4 4 0 0 1 8 0v3M12 14.5v2.5"/>',
  minimize: '<path d="M6 12h12"/>',
  close: '<path d="m7 7 10 10M17 7 7 17"/>',
  up: '<path d="M12 19V5M6 11l6-6 6 6"/>',
  chevron: '<path d="m9.5 6 6 6-6 6"/>',
  prev: '<path d="m14.5 6-6 6 6 6"/>',
  next: '<path d="m9.5 6 6 6-6 6"/>',
  scan: '<path d="M4 8V5.5A1.5 1.5 0 0 1 5.5 4H8M16 4h2.5A1.5 1.5 0 0 1 20 5.5V8M20 16v2.5a1.5 1.5 0 0 1-1.5 1.5H16M8 20H5.5A1.5 1.5 0 0 1 4 18.5V16M4 12h16"/>',
  send: '<path d="M5 12h12M13 7l5 5-5 5"/>',
  play: '<path d="M8 5.5v13l10.5-6.5z"/>',
  sticker: '<path d="M20.5 12.5A8.5 8.5 0 1 1 11.5 3.5c0 4.5 4.5 9 9 9zM20.5 12.5l-9-9"/><path d="M8.5 10.5h.01M9 15a4 4 0 0 0 4.5 1"/>',
  start: '<circle cx="6" cy="6" r="1.6"/><circle cx="12" cy="6" r="1.6"/><circle cx="18" cy="6" r="1.6"/><circle cx="6" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="18" cy="12" r="1.6"/><circle cx="6" cy="18" r="1.6"/><circle cx="12" cy="18" r="1.6"/><circle cx="18" cy="18" r="1.6"/>',
  search: '<circle cx="10.5" cy="10.5" r="6"/><path d="m15 15 5 5"/>',
  cloud: '<path d="M7 18.5h10a4 4 0 0 0 .6-7.95A5.5 5.5 0 0 0 7.1 9.6 4.45 4.45 0 0 0 7 18.5z"/>',
  caret: '<path d="m7 14.5 5-5 5 5"/>',
  maximize: '<rect x="6" y="6" width="12" height="12" rx="1.5"/>',
  unmaximize: '<rect x="5.5" y="8.5" width="10" height="10" rx="1.5"/><path d="M8.5 8.5V7A1.5 1.5 0 0 1 10 5.5h7A1.5 1.5 0 0 1 18.5 7v7a1.5 1.5 0 0 1-1.5 1.5h-1.5"/>',
  power: '<path d="M12 3.5v8M7.2 6.3a7.5 7.5 0 1 0 9.6 0"/>',
  expand: '<rect x="4" y="5" width="16" height="13" rx="1.5"/><path d="M4 8.5h16"/>',
};

export function icon(name, className = 'rd-icon') {
  return `<svg class="${className}" viewBox="0 0 24 24" aria-hidden="true">${PATHS[name] ?? PATHS.file}</svg>`;
}
