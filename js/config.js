// Настройки главного экрана.

export const PLAYER_IP = '192.168.0.77';

export const APP_TITLE = 'HACKING TRAINEE · v1.0 › Бульбик';

// danger — заблокированная вкладка рисуется с красной обводкой и замком
export const TABS = [
  { id: 'map', title: 'Сетевая карта' },
  { id: 'builder', title: 'Конструктор' },
  { id: 'decrypt', title: 'Дешифратор' },
  { id: 'telegram', title: 'Телеграм' },
  { id: 'geranka', title: 'Геранька', danger: true },
];

// Режим разработчика: localhost или ?dev. Панель отладчика и кнопки вроде «решить мгновенно» — только в нём
export const isDev = () => new URLSearchParams(location.search).has('dev')
  || ['localhost', '127.0.0.1'].includes(location.hostname);
