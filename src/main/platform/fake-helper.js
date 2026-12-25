'use strict';
// Faux helper (mode simulé) : remplace aybar-native.exe / PowerShell hors de Windows (Linux, macOS) ou avec
// AYBAR_FAKE=1. Même protocole (une ligne JSON par requête / réponse sur stdin / stdout), données inventées
// mais au bon format. Sert à développer et tester l'interface sans Windows : rien n'est réellement modifié.
// Lancé par native.js avec le Node d'Electron (ELECTRON_RUN_AS_NODE=1) : `fake-helper.js helper|system`.
const fs = require('fs');
const readline = require('readline');

const mode = process.argv[2] === 'system' ? 'system' : 'helper';
const out = (o) => process.stdout.write(JSON.stringify(o) + '\n');
const MON = '0,0';
const fsMon = () => {
  if (process.env.AYBAR_FAKE_FULLSCREEN) return MON;
  try { return JSON.parse(fs.readFileSync(process.env.AYBAR_FAKE_SCREENS, 'utf8')).fullscreen || ''; } catch { return ''; }
};

// ---------- État simulé ----------
const wins = [
  { hwnd: 1001, pid: 4001, title: 'Explorateur de fichiers', cls: 'CabinetWClass', path: 'C:\\Windows\\explorer.exe', aumid: '' },
  { hwnd: 1002, pid: 4002, title: 'AyBar — Visual Studio Code', cls: 'Chrome_WidgetWin_1', path: 'C:\\Program Files\\Microsoft VS Code\\Code.exe', aumid: '' },
  { hwnd: 1003, pid: 4003, title: 'GitHub — Google Chrome', cls: 'Chrome_WidgetWin_1', path: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', aumid: '' },
  { hwnd: 1004, pid: 4004, title: 'Spotify', cls: 'Chrome_WidgetWin_0', path: 'C:\\Users\\demo\\AppData\\Roaming\\Spotify\\Spotify.exe', aumid: '' },
  { hwnd: 1005, pid: 4003, title: 'Lofi Girl - radio en direct - YouTube — Google Chrome', cls: 'Chrome_WidgetWin_1', path: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', aumid: '' },
  { hwnd: 1006, pid: 4006, title: 'Lofi Girl - Twitch — Microsoft Edge', cls: 'Chrome_WidgetWin_1', path: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', aumid: '' },
  { hwnd: 1007, pid: 4007, title: 'Discord | #général | AyBar', cls: 'Chrome_WidgetWin_1', path: 'C:\\Users\\demo\\AppData\\Local\\Discord\\app-1.0.9200\\Discord.exe', aumid: '' },
  { hwnd: 1008, pid: 4008, title: 'Vacances 2024.mp4 - Lecteur multimédia VLC', cls: 'Qt5QWindowIcon', path: 'C:\\Program Files\\VideoLAN\\VLC\\vlc.exe', aumid: '', minimized: true },
  { hwnd: 1009, pid: 4009, title: 'Netflix — Mozilla Firefox', cls: 'MozillaWindowClass', path: 'C:\\Program Files\\Mozilla Firefox\\firefox.exe', aumid: '' },
].map((w) => ({ mon: MON, minimized: false, maximized: false, ...w }));
let fg = 1002;
let taskbarState = 2;
const audio = { out: { id: 'out1', name: 'Haut-parleurs (simulés)', form: 1, vol: 0.5, mute: false }, mic: { id: 'mic1', name: 'Micro (simulé)', form: 4, vol: 0.8, mute: false } };
const apps = [
  { key: 'sys', name: 'Sons système', path: '', sys: true, vol: 1, mute: false, active: false },
  { key: 'c:\\users\\demo\\appdata\\roaming\\spotify\\spotify.exe', name: 'Spotify', path: wins[3].path, sys: false, vol: 0.7, mute: false, active: true },
  { key: wins[2].path.toLowerCase(), name: 'Google Chrome', path: wins[2].path, sys: false, vol: 0.4, mute: false, active: true },
  { key: wins[5].path.toLowerCase(), name: 'Microsoft Edge', path: wins[5].path, sys: false, vol: 1, mute: true, active: false },
  { key: wins[6].path.toLowerCase(), name: 'Discord', path: wins[6].path, sys: false, vol: 0.8, mute: false, active: true },
];
const layouts = [{ hkl: '67896332', code: 'FRA', name: 'Français (France)' }, { hkl: '67699721', code: 'ENU', name: 'English (United States)' }];
let curKbd = 0;
// Zone de notification qui bouge comme la vraie : l'ordre d'arrivée tourne à chaque relevé, Discord s'anime,
// l'infobulle de OneDrive change, Teams disparaît et revient toutes les 10 s. Une blanche (faite pour la barre sombre), une noire.
const tray = { n: 0, menu: null };
const dot = (c, r) => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"><circle cx="8" cy="8" r="${r}" fill="${c}"/></svg>`);
function trayIcons() {
  const n = tray.n++;
  const l = [
    { key: 'tray0', tip: 'Steam', path: 'C:\\Program Files (x86)\\Steam\\steam.exe', icon: dot('#ffffff', 7) },
    { key: 'tray1', tip: `OneDrive - Synchronisation de ${n % 9 + 1} fichiers`, path: 'C:\\Program Files\\Microsoft OneDrive\\OneDrive.exe', icon: dot('#111111', 7) },
    { key: 'tray2', tip: 'Discord', path: wins[6].path, icon: dot(n % 2 ? '#2f80ff' : '#5865f2', 5 + (n % 3)) },
  ];
  if (Math.floor(Date.now() / 10000) % 2) l.push({ key: 'tray3', tip: 'Microsoft Teams', path: 'C:\\Program Files\\Teams\\ms-teams.exe', icon: dot('#6264a7', 7) });
  return l.map((_, i) => ({ pid: 5000 + i, ...l[(i + n) % l.length] }));
}
let net = { rx: 1e9, tx: 2e8 };
let bin = { count: 12, size: 48e6 };
// historique du presse-papiers : trois textes (dont un long) et une image
const clip = { enabled: !process.env.AYBAR_FAKE_CLIP_OFF, items: [
  { id: 'c1', at: Date.now() - 20e3, text: 'https://github.com/aymanmechal/AyBar', long: false },
  { id: 'c2', at: Date.now() - 4 * 60e3, img: 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="231" height="130"><rect width="231" height="130" fill="#FBE2D3"/><circle cx="115" cy="65" r="40" fill="#FF6B45"/></svg>'), w: 1920, h: 1080 },
  { id: 'c3', at: Date.now() - 42 * 60e3, text: '12 rue des Lilas\n69003 Lyon', long: false },
  { id: 'c4', at: Date.now() - 26 * 3600e3, text: 'Un très long texte copié hier. '.repeat(700).slice(0, 20000), long: true },
] };
const screens = [{ id: 'wmi', kind: 'internal', name: '', value: 70 }, { id: 'ddc:0', kind: 'external', name: 'DELL U2720Q', value: 45 }];
// Sessions de lecture : une musique (pochette carrée), une vidéo YouTube et un live Twitch (miniatures 16:9),
// une vidéo locale sans image et un onglet Netflix à l'image illisible
const svgArt = (w, h, a, b) => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><defs><linearGradient id="g" x2="1" y2="1"><stop stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="${w}" height="${h}" fill="url(#g)"/></svg>`);
const sessions = [
  { id: 'Spotify.exe', app: 'Spotify.exe', exe: wins[3].path, title: 'Morceau simulé', artist: 'Artiste démo', album: 'Album démo', playing: false, canNext: true, canPrev: true, canSeek: true, pos: 42, dur: 215, art: svgArt(300, 300, '#1db954', '#123'),
    canShuffle: true, shuffle: false, canRepeat: true, repeat: 'none' },
  { id: 'Chrome', app: 'Chrome', exe: wins[2].path, title: 'Lofi Girl - radio en direct', artist: 'Lofi Girl', album: '', playing: true, canNext: false, canPrev: false, canSeek: false, pos: 0, dur: 0, art: svgArt(320, 180, '#f5a3c7', '#3a2a6b') },
  { id: 'MSEdge', app: 'MSEdge', exe: wins[5].path, title: 'Speedrun en direct', artist: 'Twitch', album: '', playing: false, canNext: false, canPrev: false, canSeek: false, pos: 0, dur: 0, art: svgArt(320, 180, '#9146ff', '#1f1033') },
  // sans image : vidéo locale (fenêtre réduite) et onglet Netflix dont la miniature est illisible
  { id: 'vlc.exe', app: 'vlc.exe', exe: wins[7].path, title: 'Vacances 2024', artist: '', album: '', playing: false, canNext: false, canPrev: false, canSeek: true, pos: 75, dur: 600, art: '' },
  { id: 'Firefox', app: '308046B0AF4A39CB', exe: wins[8].path, title: 'Stranger Things', artist: '', album: '', playing: false, canNext: false, canPrev: false, canSeek: true, pos: 300, dur: 3100, art: 'data:image/jpeg;base64,AAAA' },
].map((s) => ({ ...s, at: Date.now() }));
const media = (id) => sessions.find((s) => s.id === id) || sessions[1];
let spotAwake = 0;
// Bluetooth : appareils appairés (classe Bluetooth pour les classiques, apparence pour les LE) et appareils trouvés
// pendant une recherche, qui apparaissent peu à peu
const bt = {
  radio: 'On',
  devices: [
    { id: 'bt-casque', name: 'WH-1000XM4', le: false, major: 4, minor: 6, cat: -1, sub: -1, connected: true, canConnect: true, battery: 80 },
    { id: 'bt-souris', name: 'MX Master 3', le: true, major: -1, minor: -1, cat: 15, sub: 2, connected: true, canConnect: false, battery: 55 },
    { id: 'bt-enceinte', name: 'JBL Flip 5', le: false, major: 4, minor: 5, cat: -1, sub: -1, connected: false, canConnect: true, battery: -1 },
    { id: 'bt-clavier', name: 'Keychron K2', le: false, major: 5, minor: 0x10, cat: -1, sub: -1, connected: false, canConnect: false, battery: -1 },
    { id: 'bt-manette', name: 'Manette Xbox', le: true, major: -1, minor: -1, cat: 15, sub: 4, connected: false, canConnect: false, battery: -1 },
    { id: 'bt-airpods', name: 'AirPods de Léa', le: false, major: 4, minor: 6, cat: -1, sub: -1, connected: true, canConnect: true, battery: -1, vid: 0x4c, pid: 0x2024 },
    { id: 'bt-tel', name: 'Pixel 7', le: false, major: 2, minor: 3, cat: -1, sub: -1, connected: false, canConnect: false, battery: -1 },
  ],
  nearby: [
    { id: 'bt-buds', name: 'Galaxy Buds2', le: false, major: 4, minor: 1, cat: -1, sub: -1, connectable: -1 },
    { id: 'bt-go', name: 'JBL Go 3', le: false, major: 4, minor: 5, cat: -1, sub: -1, connectable: -1 },
    { id: 'bt-anon', name: '', le: true, major: -1, minor: -1, cat: -1, sub: -1, connectable: 0 },
    { id: 'bt-montre', name: 'Galaxy Watch5', le: true, major: -1, minor: -1, cat: 3, sub: -1, connectable: 1 },
  ],
  scanAt: 0, pair: null,
};
const btDev = (id) => bt.devices.find((d) => d.id === id);
const mediaNow = (s) => ({ ...s, pos: s.playing ? s.pos + (Date.now() - s.at) / 1000 : s.pos, at: Date.now() });

// Apps au démarrage : un peu de tout (registre utilisateur et machine, dossier Démarrage, tâches, services), dont des
// entrées que les règles protègent (Windows, pilote, antivirus, anti-triche, AyBar) et deux déjà coupées
const U = 'C:\\Users\\demo\\AppData';
const boot = [
  ['run:user:Steam', 'Steam', '"C:\\Program Files (x86)\\Steam\\steam.exe" -silent', 'C:\\Program Files (x86)\\Steam\\steam.exe', 'run', 'user', true, 'Valve Corporation', 'Steam'],
  ['run:user:Discord', 'Discord', `${U}\\Local\\Discord\\Update.exe --processStart Discord.exe`, `${U}\\Local\\Discord\\Update.exe`, 'run', 'user', true, 'Discord Inc.', 'Update'],
  ['run:user:Spotify', 'Spotify', `"${U}\\Roaming\\Spotify\\Spotify.exe" --autostart --minimized`, `${U}\\Roaming\\Spotify\\Spotify.exe`, 'run', 'user', true, 'Spotify Ltd', 'Spotify'],
  ['run:user:OneDrive', 'OneDrive', '"C:\\Program Files\\Microsoft OneDrive\\OneDrive.exe" /background', 'C:\\Program Files\\Microsoft OneDrive\\OneDrive.exe', 'run', 'user', true, 'Microsoft Corporation', 'Microsoft OneDrive'],
  ['run:user:EpicGamesLauncher', 'EpicGamesLauncher', '"C:\\Program Files (x86)\\Epic Games\\Launcher\\Portal\\Binaries\\Win32\\EpicGamesLauncher.exe" -silent', 'C:\\Program Files (x86)\\Epic Games\\Launcher\\Portal\\Binaries\\Win32\\EpicGamesLauncher.exe', 'run', 'user', false, 'Epic Games, Inc.', 'Epic Games Launcher'],
  ['run:user:com.squirrel.Teams.Teams', 'com.squirrel.Teams.Teams', `${U}\\Local\\Microsoft\\Teams\\Update.exe --processStart "Teams.exe" --process-start-args "--system-initiated"`, `${U}\\Local\\Microsoft\\Teams\\Update.exe`, 'run', 'user', false, 'Microsoft Corporation', 'Microsoft Teams'],
  ['run:user:electron.app.AyBar', 'electron.app.AyBar', `"${U}\\Local\\Programs\\AyBar\\AyBar.exe"`, `${U}\\Local\\Programs\\AyBar\\AyBar.exe`, 'run', 'user', true, 'Ayman', 'AyBar'],
  ['run:machine:SecurityHealth', 'SecurityHealth', '%windir%\\system32\\SecurityHealthSystray.exe', 'C:\\Windows\\system32\\SecurityHealthSystray.exe', 'run', 'machine', true, 'Microsoft Corporation', 'Windows Security notification icon'],
  ['run:machine:RtkAudUService', 'RtkAudUService', '"C:\\Windows\\System32\\DriverStore\\FileRepository\\realtekservice.inf_amd64_1\\RtkAudUService64.exe" -background', 'C:\\Windows\\System32\\DriverStore\\FileRepository\\realtekservice.inf_amd64_1\\RtkAudUService64.exe', 'run', 'machine', true, 'Realtek Semiconductor', 'Realtek HD Audio Universal Service'],
  ['run:machine:LGHUB', 'LGHUB', '"C:\\Program Files\\LGHUB\\lghub.exe" --background', 'C:\\Program Files\\LGHUB\\lghub.exe', 'run', 'machine', true, 'Logitech', 'LGHUB'],
  ['run:machine32:SynTPEnh', 'SynTPEnh', '"C:\\Program Files\\Synaptics\\SynTP\\SynTPEnh.exe"', 'C:\\Program Files\\Synaptics\\SynTP\\SynTPEnh.exe', 'run', 'machine', true, 'Synaptics Incorporated', 'Synaptics TouchPad Enhancements'],
  ['folder:user:Rainmeter.lnk', 'Rainmeter', '"C:\\Program Files\\Rainmeter\\Rainmeter.exe"', 'C:\\Program Files\\Rainmeter\\Rainmeter.exe', 'folder', 'user', true, 'Rainmeter', 'Rainmeter desktop customization tool'],
  ['task:\\GoogleUpdateTaskMachineUA{4C2E1A9B}', 'GoogleUpdateTaskMachineUA{4C2E1A9B}', '"C:\\Program Files (x86)\\Google\\Update\\GoogleUpdate.exe" /ua /installsource scheduler', 'C:\\Program Files (x86)\\Google\\Update\\GoogleUpdate.exe', 'task', '', true, 'Google LLC', 'Google Installer'],
  ['task:\\Adobe Acrobat Update Task', 'Adobe Acrobat Update Task', '"C:\\Program Files (x86)\\Common Files\\Adobe\\ARM\\1.0\\AdobeARM.exe"', 'C:\\Program Files (x86)\\Common Files\\Adobe\\ARM\\1.0\\AdobeARM.exe', 'task', '', true, 'Adobe Inc.', 'Adobe Reader and Acrobat Manager'],
  ['svc:AdobeARMservice', 'Adobe Acrobat Update Service', '"C:\\Program Files (x86)\\Common Files\\Adobe\\ARM\\1.0\\armsvc.exe"', 'C:\\Program Files (x86)\\Common Files\\Adobe\\ARM\\1.0\\armsvc.exe', 'service', 'machine', true, 'Adobe Inc.', 'Adobe Acrobat Update Service', 'auto'],
  ['svc:NVDisplay.ContainerLocalSystem', 'NVIDIA Display Container LS', '"C:\\Program Files\\NVIDIA Corporation\\Display.NvContainer\\NVDisplay.Container.exe" -s NVDisplay.ContainerLocalSystem', 'C:\\Program Files\\NVIDIA Corporation\\Display.NvContainer\\NVDisplay.Container.exe', 'service', 'machine', true, 'NVIDIA Corporation', 'NVIDIA Container', 'auto'],
  ['svc:AvastSvc', 'Avast Antivirus', '"C:\\Program Files\\Avast Software\\Avast\\AvastSvc.exe"', 'C:\\Program Files\\Avast Software\\Avast\\AvastSvc.exe', 'service', 'machine', true, 'Avast Software s.r.o.', 'Avast Service', 'auto'],
  ['svc:vgc', 'Vanguard', '"C:\\Program Files\\Riot Vanguard\\vgc.exe"', 'C:\\Program Files\\Riot Vanguard\\vgc.exe', 'service', 'machine', true, 'Riot Games, Inc.', 'Vanguard user-mode service.', 'delayed'],
].map(([id, name, cmd, path, source, scope, on, company, desc, start]) => ({ id, name, cmd, path, source, scope, on, company, desc, ...(start ? { start } : {}) }));
// processus en cours : chemin, mémoire, secondes de processeur depuis leur lancement
const bootProcs = [
  ['C:\\Program Files (x86)\\Steam\\steam.exe', 182, 95], ['C:\\Program Files (x86)\\Steam\\bin\\cef\\cef.win7x64\\steamwebhelper.exe', 240, 41],
  [wins[6].path, 310, 120], [wins[3].path, 205, 33], ['C:\\Program Files\\Microsoft OneDrive\\OneDrive.exe', 64, 6],
  [`${U}\\Local\\Programs\\AyBar\\AyBar.exe`, 120, 30], ['C:\\Windows\\system32\\SecurityHealthSystray.exe', 9, 0.4],
  ['C:\\Windows\\System32\\DriverStore\\FileRepository\\realtekservice.inf_amd64_1\\RtkAudUService64.exe', 7, 1], ['C:\\Program Files\\LGHUB\\lghub.exe', 96, 22],
  ['C:\\Program Files\\Synaptics\\SynTP\\SynTPEnh.exe', 12, 2], ['C:\\Program Files\\Rainmeter\\Rainmeter.exe', 28, 14],
  ['C:\\Program Files (x86)\\Common Files\\Adobe\\ARM\\1.0\\armsvc.exe', 3, 0.1], ['C:\\Program Files\\NVIDIA Corporation\\Display.NvContainer\\NVDisplay.Container.exe', 40, 9],
  ['C:\\Program Files\\Avast Software\\Avast\\AvastSvc.exe', 150, 70], ['C:\\Program Files\\Riot Vanguard\\vgc.exe', 18, 3],
].map(([path, mb, cpu]) => ({ path, mem: mb * 1048576, cpu }));

const list = () => wins.map((w) => ({ hwnd: w.hwnd, pid: w.pid, mon: w.mon, title: w.title, cls: w.cls, path: w.path, aumid: w.aumid, active: w.hwnd === fg && !w.minimized, minimized: w.minimized }));
const win = (h) => wins.find((w) => w.hwnd === Number(h));
const kbd = () => {
  const cur = layouts[curKbd];
  return { cur: { ...cur, cur: true }, list: layouts.map((l, i) => ({ ...l, cur: i === curKbd })) };
};

const helper = {
  'taskbar-get': () => String(taskbarState),
  'taskbar-set': (a) => { taskbarState = Number(a.state) || 0; },
  'taskbar-show': () => null,
  'taskbar-restore': () => true,
  'taskbar-guard': () => null,
  windows: () => list(),
  foreground: () => { const w = win(fg); return w && !w.minimized ? { path: w.path, aumid: w.aumid, title: w.title } : null; },
  // AYBAR_FAKE_FULLSCREEN=1 (tests) : un jeu sans cadre couvre l'écran principal ; « fullscreen » du fichier
  // AYBAR_FAKE_SCREENS (clé d'écran, voir fake-shim.js) : un jeu couvre cet écran, tant que le fichier le dit
  fullscreen: () => (fsMon() === MON ? '* Jeu simulé' : ''),
  'fullscreen-mon': () => (fsMon() ? '* ' + fsMon() : ''),
  'covered-mons': () => [],
  zoomed: () => [...new Set(wins.filter((w) => w.maximized && !w.minimized).map((w) => w.mon))],
  assoc: (a) => Object.fromEntries((a.exts || []).map((e) => [e, 'C:\\Windows\\System32\\notepad.exe'])),
  peek: () => null,
  shellhook: () => ({ ok: true, msg: 0xC0DE }), // pas de messages shell en simulé (hookWindowMessage neutre)
  focus: (a) => {
    const w = win(a.hwnd); if (!w) return null;
    if (a.toggle && fg === w.hwnd && !w.minimized) w.minimized = true; else { w.minimized = false; fg = w.hwnd; }
    return null;
  },
  minimize: (a) => { const w = win(a.hwnd); if (w) w.minimized = true; return null; },
  'toggle-group': (a) => {
    const g = (a.hwnds || []).map(win).filter(Boolean);
    if (!g.length) return false;
    if (g.some((w) => w.hwnd === fg && !w.minimized)) { g.forEach((w) => { w.minimized = true; }); return false; }
    g.forEach((w) => { w.minimized = false; }); fg = g[0].hwnd; return true;
  },
  maximize: (a) => { const w = win(a.hwnd); if (w) { w.maximized = !w.maximized; w.minimized = false; fg = w.hwnd; } return null; },
  close: (a) => { const i = wins.findIndex((w) => w.hwnd === Number(a.hwnd)); if (i >= 0) wins.splice(i, 1); return i >= 0 ? 'ok' : 'gone'; },
  key: () => null,
  combo: () => null,
  keys: () => null,
  'type-text': () => null,
  'appbar-new': () => true,
  'appbar-setpos': (a) => [a.l, a.t, a.r, a.b],
  'appbar-remove': () => null,
  workarea: () => [0, 0, 1920, 1032],
  notifstate: () => '5',
  volumes: () => [
    { letter: 'C', label: 'Système', total: 512e9, free: 180e9, type: 'Fixed' },
    { letter: 'D', label: 'Données', total: 1e12, free: 640e9, type: 'Fixed' },
  ],
  // icône d'un .exe : carré de couleur avec l'initiale, à la taille demandée (taille réelle vérifiable dans le rendu)
  icon: (a) => {
    const name = String(a.path || '').split('\\').pop();
    if (!/\.exe$/i.test(name)) return '';
    const n = Number(a.size) || 64, hue = [...name].reduce((h, c) => h * 31 + c.charCodeAt(0), 7) % 360;
    return 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${n}" height="${n}" viewBox="0 0 64 64"><rect x="4" y="4" width="56" height="56" rx="14" fill="hsl(${hue} 70% 50%)"/><text x="32" y="44" font-family="sans-serif" font-size="32" font-weight="700" text-anchor="middle" fill="#fff">${name[0].toUpperCase()}</text></svg>`);
  },
  trim: () => null,
  ping: () => 'pong',
};

const system = {
  audio: () => ({ out: { ...audio.out }, mic: { ...audio.mic } }),
  'audio-full': () => ({ out: { ...audio.out }, mic: { ...audio.mic }, outs: [{ id: 'out1', name: audio.out.name, form: 1, def: true }], mics: [{ id: 'mic1', name: audio.mic.name, form: 4, def: true }], apps: apps.map((x) => ({ ...x })) }),
  'audio-peaks': () => ({ master: Math.random() * 0.5, apps: Object.fromEntries(apps.map((x) => [x.key, x.active ? Math.random() * 0.5 : 0])) }),
  'audio-out': (a) => { if (a.vol >= 0) audio.out.vol = Math.min(1, a.vol); if (a.mute >= 0) audio.out.mute = a.mute === 1; return null; },
  'audio-mic': (a) => { if (a.vol >= 0) audio.mic.vol = Math.min(1, a.vol); if (a.mute >= 0) audio.mic.mute = a.mute === 1; return null; },
  'audio-app': (a) => { const x = apps.find((p) => p.key === a.key); if (x) { if (a.vol >= 0) x.vol = Math.min(1, a.vol); if (a.mute >= 0) x.mute = a.mute === 1; } return null; },
  'audio-device': () => null,
  kbd: () => kbd(),
  'kbd-set': (a) => { const i = layouts.findIndex((l) => l.hkl === String(a.hkl)); if (i >= 0) curKbd = i; return null; },
  net: () => {
    net = { rx: net.rx + Math.round(Math.random() * 3e5), tx: net.tx + Math.round(Math.random() * 5e4) };
    return [{ name: 'Ethernet', desc: 'Carte réseau simulée', wifi: false, up: true, speed: 1e9, rx: net.rx, tx: net.tx, ip: '192.168.1.42', gw: '192.168.1.1' }];
  },
  brightness: () => screens.map((s) => ({ ...s })),
  'brightness-set': (a) => { const s = screens.find((x) => x.id === a.id); if (s) s.value = Math.max(0, Math.min(100, Number(a.value) || 0)); return null; },
  'top-procs': (a) => {
    const by = (a && a.by) || 'cpu';
    const l = [['chrome', 'Google Chrome', 4], ['Code', 'Visual Studio Code', 3], ['explorer', 'Explorateur Windows', 1], ['Discord', 'Discord', 2], ['electron', 'AyBar', 1]]
      .map(([name, title, n], i) => ({ name, title, path: '', cpu: Math.round(Math.random() * (12 - i * 2) * 10) / 10 + 0.1, mem: (900 - i * 150) * 1048576, ids: Array.from({ length: n }, (_, j) => 4000 + i * 10 + j),
        ...(by === 'gpu' && { gpu: Math.round(Math.random() * (30 - i * 6) * 10) / 10 }) }));
    return l.sort((x, y) => y[by] - x[by]);
  },
  gpu: () => ({ name: 'Radeon RX 590 Series', util: 20 + Math.round(Math.random() * 300) / 10, vramUsed: Math.round((1.6 + Math.random() * 0.3) * 2 ** 30), vramTotal: 8 * 2 ** 30,
    engines: { '3D': 20 + Math.round(Math.random() * 100) / 10, VideoDecode: 7.1, VideoEncode: 0, Copy: 0.2, 'Compute 0': 0 } }),
  // Everything (voidtools) : quelques fichiers inventés, filtrés par le texte cherché
  everything: (a) => {
    const now = Date.now(), day = 86400e3;
    const all = [['Factures', 'C:\\Users\\toi\\Documents', true, -1, now - 3 * day], ['facture-avril.pdf', 'C:\\Users\\toi\\Documents\\Factures', false, 182044, now - day],
      ['photo-vacances.jpg', 'C:\\Users\\toi\\Pictures', false, 3481203, now - 9 * day], ['notes.txt', 'C:\\Users\\toi\\Desktop', false, 2210, now - 3600e3],
      ['AyBar.exe', 'C:\\Users\\toi\\AppData\\Local\\Programs\\aybar', false, 168001024, now - 2 * day]]
      .map(([name, dir, folder, size, date]) => ({ name, path: dir + '\\' + name, folder, size, date }));
    const words = String(a.q || '').toLowerCase().split(/\s+/).filter(Boolean);
    const items = all.filter((x) => words.every((w) => x.path.toLowerCase().includes(w)))
      .sort((x, y) => (a.recent ? y.date - x.date : x.name.localeCompare(y.name))).slice(0, a.max || 30);
    return { exe: '', total: items.length, items };
  },
  recycle: () => ({ ...bin }),
  startup: () => ({ items: boot.map((x) => ({ ...x })), procs: bootProcs }),
  // service coupé : Manuel ; réactivé : le mode demandé (automatique ou différé)
  'startup-set': (a) => {
    const x = boot.find((b) => b.id === a.id);
    if (!x) throw new Error('Entrée inconnue : ' + a.id);
    x.on = !!a.on;
    if (x.source === 'service') x.start = a.on ? (a.mode === 'delayed' ? 'delayed' : 'auto') : 'manual';
    return null;
  },
  'recycle-empty': () => { bin = { count: 0, size: 0 }; return null; },
  // Discord pose sa pastille (3 mentions) sur son bouton dès que la barre existe, comme avec le vrai helper ;
  // AYBAR_FAKE_BADGE_OFF=ms : il la retire ensuite, comme une fois les messages lus sur le téléphone
  'tray-start': () => {
    if (tray.started) return true;
    tray.started = true;
    const overlay = (png, desc) => out({ event: 'overlay', hwnd: wins[6].hwnd, path: wins[6].path, png, desc });
    setTimeout(() => overlay(dot('#f23f43', 7), '3 notifications'), 200);
    if (process.env.AYBAR_FAKE_BADGE_OFF) setTimeout(() => overlay('', ''), 200 + Number(process.env.AYBAR_FAKE_BADGE_OFF));
    return true;
  },
  'game-pause': () => null,
  tray: () => trayIcons(),
  // clic droit : le menu de l'app reste ouvert 1,2 s ; celui de OneDrive ouvre ensuite une fenêtre, les autres se ferment sans rien
  'tray-click': (a) => {
    if (!trayIcons().some((t) => t.key === a.key)) return 'absent';
    if (a.button === 'right') tray.menu = { key: a.key, at: Date.now() };
    return { ver: 4, cb: 1024, hwnd: 2000, uid: 1 };
  },
  'tray-menu': () => (!tray.menu ? 'self' : Date.now() - tray.menu.at < 1200 ? 'menu' : tray.menu.key === 'tray1' ? 'window' : 'none'),
  media: () => ({ current: 'Chrome', sessions: sessions.map(mediaNow) }),
  'media-cmd': (a) => {
    const s = media(a.id);
    if (a.cmd === 'toggle') { s.pos += s.playing ? (Date.now() - s.at) / 1000 : 0; s.at = Date.now(); s.playing = !s.playing; }
    if (a.cmd === 'seek' && s.canSeek) { s.pos = Math.max(0, Math.min(s.dur, Number(a.pos) || 0)); s.at = Date.now(); }
    if (a.cmd === 'shuffle' && s.canShuffle) s.shuffle = a.val === '1';
    if (a.cmd === 'repeat' && s.canRepeat) s.repeat = ['none', 'track', 'list'].includes(a.val) ? a.val : 'none';
    return null;
  },
  // Spotify : le 1er appel réveille l'accessibilité (rien de trouvé), le suivant actionne « Lire <nom> » et la lecture part
  'spotify-play': (a) => {
    const s = media('Spotify.exe'), name = (a.names || [])[0];
    if (Number(a.hwnd) !== wins[3].hwnd || !name || !spotAwake++) return '';
    Object.assign(s, { playing: true, title: `Premier titre de ${name}`, pos: 0, at: Date.now() });
    return `Lire ${name}`;
  },
  'media-preview': (a) => (Number(a.hwnd) ? { ok: true } : null),
  bt: () => ({ radio: bt.radio, devices: bt.devices.map((d) => ({ ...d, connected: bt.radio === 'On' && d.connected })) }),
  // annonces d'AirPods Pro 2 USB-C : un écouteur dans le boîtier ouvert, puis ceux d'un voisin (signal plus faible)
  airpods: () => [{ data: '071901242053AA98320005', rssi: -48, age: 300 }, { data: '07190124200B338F110004', rssi: -80, age: 900 }],
  'bt-radio': (a) => { bt.radio = a.on ? 'On' : 'Off'; return 'Allowed'; },
  'bt-scan': (a) => {
    if (!a.on) { bt.scanAt = 0; bt.pair = null; return null; }
    if (!bt.scanAt) bt.scanAt = Date.now();
    const p = bt.pair;
    if (p && p.status === 'pending' && Date.now() - p.at > 2000) {
      p.status = p.id === 'bt-go' ? 'AuthenticationFailure' : 'Paired'; // JBL Go 3 : échec simulé (code PIN demandé)
      const i = bt.nearby.findIndex((d) => d.id === p.id);
      if (p.status === 'Paired' && i >= 0) bt.devices.push({ ...bt.nearby.splice(i, 1)[0], connected: true, canConnect: true, battery: -1 });
    }
    const n = Math.floor((Date.now() - bt.scanAt) / 1200);
    return { scanning: true, devices: bt.nearby.slice(0, n).map((d) => ({ ...d })), pair: p && { id: p.id, status: p.status } };
  },
  'bt-pair': (a) => { bt.pair = { id: a.id, status: 'pending', at: Date.now() }; return null; },
  'bt-connect': (a) => {
    const d = btDev(a.id);
    if (!d || !d.canConnect) throw new Error('Pas de sortie audio Bluetooth pour cet appareil');
    d.connected = !!a.on;
    return null;
  },
  'bt-forget': (a) => { const i = bt.devices.findIndex((d) => d.id === a.id); if (i < 0) throw new Error('appareil inconnu'); bt.devices.splice(i, 1); return 'Unpaired'; },
  'clip-history': () => ({ enabled: clip.enabled, items: clip.enabled ? clip.items : [] }),
  'clip-use': (a) => clip.items.some((x) => x.id === a.id),
  'clip-del': (a) => { const n = clip.items.length; clip.items = clip.items.filter((x) => x.id !== a.id); return clip.items.length < n; },
  'clip-enable': () => { clip.enabled = true; return true; },
  gc: () => null,
  ping: () => 'pong',
};

const table = mode === 'system' ? system : helper;
// la vraie fenêtre de la zone de notification signale chaque changement d'icône
if (mode === 'system') setInterval(() => out({ event: 'tray' }), 1000);
readline.createInterface({ input: process.stdin }).on('line', (line) => {
  let req;
  try { req = JSON.parse(line); } catch { return; }
  const fn = table[req.cmd];
  if (!fn) return out({ id: req.id, ok: false, error: 'commande inconnue (simulé) : ' + req.cmd });
  try {
    const r = fn(req.args || {});
    out({ id: req.id, ok: true, result: r === undefined ? null : r });
  } catch (e) { out({ id: req.id, ok: false, error: e.message }); }
}).on('close', () => process.exit(0));
out({ ready: true });
