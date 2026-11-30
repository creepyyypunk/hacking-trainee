// Тексты и тайминги загрузки. Здесь можно менять всё, не трогая код в boot.js.

// Фразы в капсуле
export const TEXTS = {
  granted: 'access granted',
  sandyHere: 'Всёё, я тут, газз',
  welcome: 'Добро пожаловать, Бульбик',
  welcomeBack: 'welcome back, бульбик',
};

// Статусы по порядку. ms — сколько держится, logs — какая пачка логов бежит снизу
// (имя из LOGS). Если logs не указано — продолжается предыдущая пачка.
// animated: true — у статуса бегущее многоточие (JS-таймер, шаг DOTS_STEP_MS) и «дыхание» текста (login.css).
export const STATUSES = [
  { text: 'запуск ядра', ms: 2000, logs: 'boot', animated: true },
  { text: 'инициализация запуска', ms: 2000, animated: true },
  { text: 'сборка модулей', ms: 2000, animated: true },
  { text: 'конфигурация всех систем', ms: 2000, animated: true },
  { text: 'подключаем Сэнди', ms: 2000, logs: 'sandy', animated: true },
  { text: 'она опаздывает', ms: 1000 },
  { text: 'ещё чуть-чуть', ms: 1000 },
  { text: 'щаща', ms: 1000 },
  { text: 'ща придёт', ms: 1000 },
  { text: 'она уже тут', ms: 1000 },
];

// Шаг бегущего многоточия в статусах, мс: «» → «.» → «..» → «...» → «»
export const DOTS_STEP_MS = 450;

// Длительность остальных шагов, мс
export const TIMING = {
  blink: 1000,        // точки мигают 3 раза + короткая пауза
  dot: 1000,          // интервал между точками
  decrypt: 700,       // расшифровка «access granted»
  grantedHold: 2000,  // сколько она держится
  checkDraw: 400,     // рисуется галочка
  checkHold: 800,
  sandyHold: 2000,    // «Я тут! Погнали»
  welcomeDecrypt: 1500,
  welcomeHold: 1800,
};

// Случайный интервал между строками логов, мс
export const LOG_INTERVAL = { min: 80, max: 200 };

// Последняя строка — когда Сэнди подключилась
export const LOG_FINAL = '[ OK ] sandy.service connected';

// Личные строки автора. Вставляются по одной в пачку boot, равномерно по времени.
// Строка на экране меньше секунды — лучше писать коротко.
export const LOGS_PERSONAL = [
  // TODO(автор): свои строки, например: '[ OK ] ...',
];

// Логи. Строки идут сверху вниз; кончились — пачка начинается заново.
// Подстановки: {n} — номер повтора, {hex} — случайный hex, {ms} — случайное число 1–99.
// К строкам, которые не начинаются с «[», добавляется метка времени, как в dmesg.
export const LOGS = {
  // Точки, access granted, галочка
  auth: [
    'BIOS-provided physical RAM map: 0x{hex}',
    'secureboot: Secure boot enabled',
    'tpm_tis: 2.0 TPM (device-id 0x{hex})',
    'Command line: root=/dev/trainee ro quiet splash',
    'random: crng init done',
    'ACPI: Core revision 20230628',
    'clocksource: tsc mask 0x{hex}',
    'smp: Bringing up secondary CPUs ...',
    'smpboot: Total of 8 processors activated',
    'pci 0000:00:{ms}.0: BAR 0 [mem 0x{hex}]',
    'pci 0000:00:{ms}.0: enabling Extended Tags',
    'pam_unix(login:auth): request received',
    'keyring: loading trusted keys',
    'keyring: key 0x{hex} accepted',
    'audit: type=1100 op=PAM:authentication',
    'audit: type=1101 op=PAM:accounting',
    'auth: checking identity ...',
    'auth: challenge 0x{hex}',
    'auth: response verified in {ms} ms',
    'auth: user matches record #1 of 1',
    'integrity: Loaded X.509 cert 0x{hex}',
    'integrity: measuring boot aggregate',
    'ima: No architecture policies found',
    '[ OK ] Reached target Secure Entry',
    'session: allocating slot 0x{hex}',
    'session: entropy pool 4096 bits',
    'session: token sealed in {ms} ms',
    'crypto: sha256 self-test passed',
    'crypto: aes-xts self-test passed',
    '[ OK ] Started Entropy Daemon',
    'loop{n}: detected capacity change',
    'EXT4-fs (sda2): mounted filesystem 0x{hex}',
    'EXT4-fs (sda2): recovery not needed',
    'usb 1-{n}: new high-speed device',
    'usb 1-{n}: device descriptor read, ok',
    'input: keyboard as /devices/input{n}',
    '[ OK ] Finished Load Session Keys',
    'logind: new session c{n}',
    'logind: seat0 attached',
    '[ OK ] Started User Login Management',
    'dbus: bus 0x{hex} ready',
    'polkit: loaded {ms} rules',
    'audit: type=1103 op=PAM:setcred',
    'audit: type=1105 op=PAM:session_open',
    'vault: unsealing store 0x{hex}',
    'vault: {ms} entries decrypted',
    '[ OK ] Mounted Encrypted Vault',
    'tty1: switching to graphical',
    'watchdog: hard LOCKUP detector enabled',
    'hwmon: temperature {ms} C, fans idle',
    'battery: online, {ms}% charged',
    'rtc_cmos: setting system clock',
    'thermal: zone0 registered',
    'nvme0: {ms} queues allocated',
    'nvme0n1: p1 p2 p3',
    'xhci_hcd: USB bus {n} registered',
    'hid: pointer device 0x{hex}',
    '[ OK ] Reached target Paths',
    '[ OK ] Reached target Timers',
    'acl: policy 0x{hex} accepted',
    'acl: granting level 1',
    'acl: granting level 2',
    'acl: granting level 3',
    'session: handshake complete in {ms} ms',
    'session: c1 state=active',
    '[ OK ] Started Session c1 of user bulbik',
    'efivars: registered 0x{hex}',
    'initcall: {ms} calls completed',
    'bootloader: handing over to kernel',
    'bootloader: jump to 0x{hex}',
  ],

  // «запуск ядра» … «конфигурация всех систем»
  boot: [
    'Linux version 6.8.0-trainee (gcc 13.2.0)',
    'KERNEL supported cpus: all of them',
    'x86/fpu: Supporting XSAVE feature 0x{hex}',
    'Memory: 16243{ms}K available',
    'rcu: Hierarchical RCU implementation',
    'NR_IRQS: 524544, nr_irqs: 2048',
    'Calibrating delay loop ... done in {ms} ms',
    'devtmpfs: initialized',
    'cpuidle: using governor menu',
    'PCI: Using configuration type 1',
    'SCSI subsystem initialized',
    'NET: Registered PF_INET protocol family',
    'NET: Registered PF_UNIX protocol family',
    'Unpacking initramfs ... {ms} MB',
    'Freeing initrd memory: 48{ms}K',
    'systemd[1]: Hostname set to <trainee>',
    '[ OK ] Created slice system.slice',
    '[ OK ] Listening on Journal Socket',
    '[ OK ] Reached target Local File Systems',
    'Starting Load Kernel Modules ...',
    '[ OK ] Finished Load Kernel Modules',
    'module netmap: loading from /lib/trainee',
    'module netmap: {ms} symbols resolved',
    'module builder: loading from /lib/trainee',
    'module builder: {ms} symbols resolved',
    'module decrypt: loading from /lib/trainee',
    'module decrypt: {ms} symbols resolved',
    'module telegram: loading from /lib/trainee',
    'module telegram: {ms} symbols resolved',
    '[ OK ] Started Module Loader',
    'ld: linking 0x{hex}',
    'ld: linking 0x{hex}',
    'ld: done in {ms} ms, 0 warnings',
    'Starting Network Manager ...',
    'eth0: link up, full duplex',
    'dhcp: lease acquired in {ms} ms',
    '[ OK ] Started Network Manager',
    '[ OK ] Reached target Network',
    'Starting Interface Compositor ...',
    'drm: initialized, fb0 primary device',
    'compositor: theme "graphite" loaded',
    'compositor: first frame in {ms} ms',
    '[ OK ] Started Interface Compositor',
    'config: reading /etc/trainee.conf',
    'config: {ms} keys parsed',
    'config: applying profile 0x{hex}',
    'udevd: {ms} rules loaded',
    'udevd: settling ... done',
    '[ OK ] Finished Coldplug All Devices',
    'Starting Sound Service ...',
    'snd_hda: codec 0x{hex} configured',
    '[ OK ] Started Sound Service',
    'cron: {ms} jobs scheduled',
    'fsck: clean, {ms}42 files',
    'swapon: /dev/trainee-swap active',
    '[ OK ] Reached target Swap',
    '[ OK ] Reached target Basic System',
    'watchdog: all systems nominal',
    'systemd[1]: waiting for last unit ...',
    '[ OK ] Reached target Multi-User System',
  ],

  // С «подключаем Сэнди» и пока она опаздывает
  sandy: [
    'Starting sandy.service ...',
    'sandy.service: waiting for dependency (кофе)',
    'sandy.service: retry {n} ...',
    'sandy.service: start-pre timed out',
    'sandy.service: ping {ms}00 ms',
    'sandy.service: waiting for dependency (кофе)',
    'sandy.service: no response, retry {n} ...',
    'кофе.socket: brewing, {ms}%',
    'sandy.service: holdoff time over, retry {n} ...',
    'sandy.service: scheduled restart job',
    'sandy.service: «уже выхожу»',
    'sandy.service: location unchanged',
    'sandy.service: dependency (кофе) not ready',
    'sandy.service: retry {n} ...',
    'systemd[1]: sandy.service is late, as usual',
    'sandy.service: waiting for dependency (кофе)',
    'sandy.service: retry {n} ...',
    'кофе.socket: pouring ...',
    'sandy.service: signal found, strength {ms}%',
    'sandy.service: waiting for elevator ...',
    'sandy.service: retry {n} ...',
    'A start job is running for sandy ({ms}s / no limit)',
  ],
};
