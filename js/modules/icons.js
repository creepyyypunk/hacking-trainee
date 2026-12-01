// Тонкие линейные иконки узлов, 24×24.

const SHIELD = '<path d="M12 2.5 20 6v5.5c0 5-3.4 8.5-8 10-4.6-1.5-8-5-8-10V6z"/>';

const PATHS = {
  laptop: '<rect x="5" y="5" width="14" height="10" rx="1.5"/><path d="M2.5 19h19l-2-4h-15z"/>',
  router: '<rect x="3" y="13" width="18" height="7" rx="1.5"/><path d="M7 16.5h.01M11 16.5h.01M15.5 13V9.5M12.5 7a4.5 4.5 0 0 1 6 0M10.3 4.3a8 8 0 0 1 10.4 0"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.6 2.6 4 5.6 4 9s-1.4 6.4-4 9c-2.6-2.6-4-5.6-4-9s1.4-6.4 4-9z"/>',
  smartphone: '<rect x="7" y="2.5" width="10" height="19" rx="2"/><path d="M11 18.5h2"/>',
  tablet: '<rect x="4.5" y="2.5" width="15" height="19" rx="2"/><path d="M11 18.5h2"/>',
  server: '<rect x="3.5" y="3.5" width="17" height="7" rx="1.5"/><rect x="3.5" y="13.5" width="17" height="7" rx="1.5"/><path d="M7 7h.01M7 17h.01M11 7h6M11 17h6"/>',
  desktop: '<rect x="2.5" y="3.5" width="19" height="13" rx="1.5"/><path d="M8.5 20.5h7M12 16.5v4"/>',
  tv: '<rect x="2.5" y="7" width="19" height="13" rx="1.5"/><path d="m8 2.5 4 4.5 4-4.5"/>',
  camera: '<rect x="3" y="6" width="13" height="7" rx="1.5"/><path d="M16 8.5 20.5 7v5L16 10.5M8 13l1.5 4.5H4M4 14.5v6"/>',
  printer: '<path d="M7 8V3h10v5M7 17H4.5A1.5 1.5 0 0 1 3 15.5v-6A1.5 1.5 0 0 1 4.5 8h15A1.5 1.5 0 0 1 21 9.5v6a1.5 1.5 0 0 1-1.5 1.5H17"/><rect x="7" y="14" width="10" height="7"/>',
  kettle: '<path d="M6 8h10l2 12H5zM8.5 8a2.5 2.5 0 0 1 5 0M16.5 10.5H20v6h-2.5M6 11 2.5 9M11 5.5V4"/>',
  watch: '<circle cx="12" cy="12" r="5.5"/><path d="M12 9.5V12l1.5 1.5M9 7l.7-4.5h4.6L15 7M9 17l.7 4.5h4.6L15 17"/>',
  speaker: '<rect x="5.5" y="2.5" width="13" height="19" rx="2"/><circle cx="12" cy="14.5" r="3.5"/><path d="M12 6.5h.01"/>',
  vacuum: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="10" r="2.5"/><path d="M4.5 16.5h15"/>',
  gamepad: '<path d="M7 7h10a4.5 4.5 0 0 1 4.5 4.8l-.4 4a2.6 2.6 0 0 1-4.7 1.2L15 15H9l-1.4 2a2.6 2.6 0 0 1-4.7-1.2l-.4-4A4.5 4.5 0 0 1 7 7zM7 9.5v3M5.5 11h3M15.5 10h.01M18 12h.01"/>',
  switch: '<rect x="2.5" y="8" width="19" height="8" rx="1.5"/><path d="M6 12h.01M9.5 12h.01M13 12h.01M16.5 12h2"/>',
  antenna: '<path d="M12 11v10.5M8.5 21.5h7M8.5 13.5a5 5 0 0 1 0-7M15.5 6.5a5 5 0 0 1 0 7M5.7 16.3a9 9 0 0 1 0-12.6M18.3 3.7a9 9 0 0 1 0 12.6"/><circle cx="12" cy="10" r="1"/>',
  bulb: '<path d="M9 17.5h6M10 21h4M8.5 14.5a6 6 0 1 1 7 0c-.5.4-.7 1.2-.7 3H9.2c0-1.8-.2-2.6-.7-3z"/>',
  bowl: '<path d="M4 12h16l2 7.5H2zM8 8.5h.01M12 7h.01M16 8.5h.01"/>',
  toaster: '<rect x="3" y="8" width="18" height="11" rx="3"/><path d="M8 8V4.5h8V8M6 21.5V19M18 21.5V19M17.5 12v3"/>',
  till: '<path d="M6 10V4h7v6M3 21h18v-5l-2-6H5l-2 6zM3 16h18M9 13h.01M12 13h.01M15 13h.01"/>',
  gate: '<path d="M3 21V9h4v12zM7 12l14.5-6v3L7 15"/><path d="M1.5 21h7"/>',
  uplink: '<path d="M9 14.5 4 9.5l5-5M4 9.5h10a6 6 0 0 1 0 12h-3"/>',
  route: '<circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="5.5" r="2.5"/><path d="M16 5.5H9a3.25 3.25 0 0 0 0 6.5h6a3.25 3.25 0 0 1 0 6.5H8"/>',
  shield: `${SHIELD}<path d="m9.5 9.5 5 5M14.5 9.5l-5 5"/>`,
  unlocked: `${SHIELD}<path d="m8.5 12 2.5 2.5 4.5-5"/>`,
};

export function icon(name) {
  return `<svg class="node-icon" viewBox="0 0 24 24" aria-hidden="true">${PATHS[name] ?? PATHS.server}</svg>`;
}
