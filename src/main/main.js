const { app, BrowserWindow, ipcMain, screen, shell, Menu, Tray, nativeImage, net, Notification, dialog, desktopCapturer, globalShortcut, nativeTheme, powerMonitor } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, execFile } = require('child_process');
const crypto = require('crypto');
const http = require('http');
const native = require('./native');
const { buildNative } = require('./native-build');
const taskbar = require('./taskbar');
const ical = require('./ical');

// version installée : même identifiant que les raccourcis créés par l'installeur (notifications Windows)
app.setAppUserModelId(app.isPackaged ? 'com.aymanmechal.aybar' : 'AyBar');
// Légèreté : pas de correcteur ni de gestion des touches média (laissées à Windows / au lecteur), pas de processus de rendu en réserve
app.commandLine.appendSwitch('disable-features', 'HardwareMediaKeyHandling,MediaSessionService,SpareRendererForSitePerProcess');
// Petite config (8 Go ou moins) : le moteur JavaScript privilégie la mémoire à la vitesse
const LOW_RAM = os.totalmem() <= 8.6 * 1024 ** 3;
if (LOW_RAM) app.commandLine.appendSwitch('js-flags', '--optimize-for-size');
if (!app.requestSingleInstanceLock()) { app.quit(); process.exit(0); }
// « --quit » sans instance en cours (installeur, désinstalleur) : rien à fermer, on ne démarre pas AyBar
if (process.argv.includes('--quit')) { app.exit(0); process.exit(0); }
// « npm start -- --quit » ferme proprement l'instance en cours (barre Windows restaurée)
app.on('second-instance', (_e, argv) => { if (argv.includes('--quit')) app.quit(); });

// Journal simple dans %APPDATA%/aybar/aybar.log
const logFile = () => path.join(app.getPath('userData'), 'aybar.log');
function log(...a) {
  const line = `[${new Date().toISOString()}] ${a.map((x) => (x instanceof Error ? x.stack : typeof x === 'object' ? JSON.stringify(x) : x)).join(' ')}\n`;
  try { fs.appendFileSync(logFile(), line); } catch {}
}
console.error = (...a) => log('ERR', ...a);

const WIN_HEIGHT = 680;              // dock + espace pour les panneaux (zones vides = clic traversant)
const GAP = 6;                       // marge entre le dock et le bord de l'écran (doit suivre --gap du CSS)
const DOCK_H = { small: 40, medium: 46, large: 54 }; // doit suivre --dock-h du CSS

// ---------------- Configuration ----------------
const DEFAULT_CONFIG = {
  position: 'bottom',          // 'bottom' | 'top'
  layout: 'pill',              // 'pill' | 'full'
  style: 'glass',              // 'glass' | 'liquid' | 'solid' | 'midnight' | 'pop' | 'mocha' | 'terminal' | 'clay'
  mode: 'auto',                // 'auto' (suit Windows) | 'light' | 'dark'
  size: 'medium',              // 'small' | 'medium' | 'large'
  accent: '',                  // couleur d'accent ('' = celle du style)
  taskbarMode: 'hide',         // 'hide' | 'autohide' | 'off'
  reserveSpace: true,          // les fenêtres maximisées s'arrêtent au-dessus du dock
  hideOnFullscreen: true,      // caché en plein écran, réapparaît en touchant le bord
  expandOnMax: true,           // une fenêtre maximisée : le dock s'étend sur toute la largeur (plus d'espaces vides)
  autoHide: false,             // masquage automatique (coin droit du dock ou Ctrl+Alt+B), révélé en touchant le bord
  launchAtLogin: false,
  eco: 'auto',                 // mode économie : 'auto' (PC ≤ 8 Go ou sur batterie) | 'on' | 'off'
  city: '',                    // vide = localisation automatique (IP)
  calendars: [],               // [{ name, url, color }] liens iCal secrets (Google, Outlook, iCloud)
  claudeAlert: 80,             // % d'utilisation Claude déclenchant une alerte (0 = jamais)
  claudeDirs: [],              // dossiers de config Claude Code ajoutés à la main
  claudeHidden: [],            // dossiers détectés mais masqués
  claudeNames: {},             // dossier -> nom affiché
  disks: [],                   // lettres affichées ([] = toutes)
  pins: [],                    // apps épinglées dans AyBar : { id, type:'app', path, name } | { id, type:'folder', name, apps:[{ path, name }] }
  hiddenPins: [],              // épingles de la barre Windows retirées depuis AyBar (.lnk)
  pinOrder: [],                // ordre de la rangée d'apps épinglées
  // Ordre par défaut (conventions Windows 11 / macOS) :
  //  gauche  : Démarrer, Recherche, Vue des tâches, apps (comme la barre Windows)
  //  milieu  : infos et outils (météo, Claude, CPU, RAM, disques, focus, lecture, todos)
  //  droite  : zone de notification (notes, ^ langue Wi-Fi son, batterie collée au son), puis calendrier / heure, réglages
  widgets: ['start', 'search', 'taskview', 'apps', 'weather', 'claude', 'cpu', 'ram', 'storage', 'timer', 'media', 'todos', 'notes', 'status', 'battery', 'agenda', 'clock', 'settings'],
  multiDock: true,             // un dock compact sur chaque écran secondaire
  appsPerScreen: true,         // chaque dock montre les fenêtres de son écran (les épingles partout)
  widgetsSecondary: ['start', 'search', 'taskview', 'apps', 'clock'],
};
const STYLES = ['glass', 'liquid', 'solid', 'midnight', 'pop', 'mocha', 'terminal', 'clay'];
const configPath = () => path.join(app.getPath('userData'), 'config.json');
let config = { ...DEFAULT_CONFIG };
function loadConfig() {
  try { config = { ...DEFAULT_CONFIG, ...JSON.parse(fs.readFileSync(configPath(), 'utf8')) }; } catch {}
  if (!DOCK_H[config.size]) config.size = 'medium';
  // White / Black sont devenus le style « Solide » en clair / sombre
  if (config.style === 'white' || config.style === 'black') { config.mode = config.style === 'white' ? 'light' : 'dark'; config.style = 'solid'; }
  if (!STYLES.includes(config.style)) config.style = 'glass';
  if (!['auto', 'light', 'dark'].includes(config.mode)) config.mode = 'auto';
  // Nouveaux widgets : ajoutés une seule fois aux configs existantes (l'utilisateur peut ensuite les retirer)
  const NEW = { claude: 'cpu', timer: 'todos', agenda: 'clock', status: 'agenda', media: 'todos', taskview: 'apps' }; // id -> inséré avant
  config.seenWidgets = config.seenWidgets || [];
  let changed = false;
  for (const [id, before] of Object.entries(NEW)) {
    if (config.seenWidgets.includes(id)) continue;
    config.seenWidgets.push(id); changed = true;
    if (config.widgets.includes(id)) continue;
    const i = config.widgets.indexOf(before);
    config.widgets.splice(i < 0 ? Math.max(config.widgets.length - 1, 0) : i, 0, id);
  }
  // Pomodoro fusionné dans la tuile Minuteur (Focus / Minuteur / Chrono)
  if (config.widgets.includes('pomodoro')) {
    const i = config.widgets.indexOf('pomodoro');
    if (config.widgets.includes('timer')) config.widgets.splice(i, 1); else config.widgets[i] = 'timer';
    changed = true;
  }
  if (!Array.isArray(config.pins)) config.pins = [];
  // La batterie se place juste après le groupe son / Wi-Fi (comme Windows 11 et macOS), une seule fois
  if (!config.seenWidgets.includes('battery@tray')) {
    config.seenWidgets.push('battery@tray', 'battery@right'); changed = true;
    const l = config.widgets, i = l.indexOf('battery');
    if (i >= 0) {
      l.splice(i, 1);
      let at = ['status', 'audio', 'network', 'lang', 'tray'].map((x) => l.indexOf(x)).filter((x) => x >= 0);
      if (at.length) l.splice(Math.max(...at) + 1, 0, 'battery');
      else { at = ['agenda', 'clock', 'settings'].map((x) => l.indexOf(x)).filter((x) => x >= 0); l.splice(at.length ? Math.min(...at) : l.length, 0, 'battery'); }
    }
  }
  // (ancienne règle, gardée pour les configs qui ne l'ont pas encore vue)
  if (!config.seenWidgets.includes('battery@right')) {
    config.seenWidgets.push('battery@right'); changed = true;
    const l = config.widgets, i = l.indexOf('battery');
    if (i >= 0) {
      l.splice(i, 1);
      const at = ['status', 'tray', 'lang', 'audio', 'network', 'notif', 'agenda', 'clock', 'settings'].map((x) => l.indexOf(x)).filter((x) => x >= 0);
      l.splice(at.length ? Math.min(...at) : l.length, 0, 'battery');
    }
  }
  // Les dossiers d'apps vivent maintenant dans la rangée d'apps : l'ancien widget « pins » disparaît
  for (const k of ['widgets', 'widgetsSecondary']) {
    if (Array.isArray(config[k]) && config[k].includes('pins')) { config[k] = config[k].filter((x) => x !== 'pins'); changed = true; }
  }
  if (changed) { try { saveConfig(); } catch {} }
}
function saveConfig() {
  fs.mkdirSync(path.dirname(configPath()), { recursive: true });
  fs.writeFileSync(configPath(), JSON.stringify(config, null, 2));
}

// ---------------- Fenêtre du dock ----------------
let win = null;
let tray = null;
let hwnd = 0;

function placeWindow() {
  if (!win || win.isDestroyed()) return;
  if (parked) return appbarApply();
  let { bounds } = screen.getPrimaryDisplay();
  // AYBAR_TEST_SCREEN=1366x768 : simule un écran plus petit (tests d'affichage)
  const t = /^(\d+)x(\d+)$/.exec(process.env.AYBAR_TEST_SCREEN || '');
  if (t) bounds = { x: bounds.x, y: bounds.y + bounds.height - +t[2], width: +t[1], height: +t[2] };
  const hh = winH(bounds);
  const y = config.position === 'top' ? bounds.y : bounds.y + bounds.height - hh;
  win.setBounds({ x: bounds.x, y, width: bounds.width, height: hh });
  appbarApply();
}
// Hauteur de la fenêtre : jamais plus haute que l'écran (petits écrans, zoom 150 %+) : les panneaux restent entiers
const winH = (b) => Math.max(200, Math.min(WIN_HEIGHT, b.height));

function newDockWindow(query) {
  const w = new BrowserWindow({
    width: 800, height: WIN_HEIGHT,
    frame: false, transparent: true, resizable: false, movable: false,
    minimizable: false, maximizable: false, fullscreenable: false,
    skipTaskbar: true, alwaysOnTop: true, hasShadow: false,
    focusable: false, show: false,
    backgroundColor: '#00000000',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true, nodeIntegration: false, backgroundThrottling: false, spellcheck: false,
    },
  });
  const buf = w.getNativeWindowHandle();
  const h = Number(buf.length >= 8 ? buf.readBigUInt64LE(0) : buf.readUInt32LE(0));
  w.setAlwaysOnTop(true, 'screen-saver');
  w.setIgnoreMouseEvents(true, { forward: true });
  w.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'), query ? { query } : undefined);
  w.once('ready-to-show', () => w.showInactive());
  w.webContents.on('did-finish-load', () => { lastWindowsJson = ''; maxState.delete(w); setTimeout(pollWindows, 300); });
  w.webContents.on('console-message', (e) => { if (e.level !== 'info' && e.level !== 'debug') log('renderer', e.level, e.message, e.sourceId + ':' + e.lineNumber); });
  w.webContents.on('render-process-gone', (_e, d) => log('render-process-gone', d));
  return { w, h };
}

function createWindow() {
  ({ w: win, h: hwnd } = newDockWindow(null));
  placeWindow();
  if (process.env.AYBAR_SNAPSHOT) {
    // Mode test : capture du rendu du dock dans un fichier PNG, puis fermeture propre
    win.webContents.once('did-finish-load', () => setTimeout(async () => {
      if (process.env.AYBAR_SNAPSHOT_JS) { await win.webContents.executeJavaScript(process.env.AYBAR_SNAPSHOT_JS).catch((e) => log('snapshot js', e.message)); await new Promise((r) => setTimeout(r, 600)); }
      const panel = process.env.AYBAR_SNAPSHOT_PANEL;
      if (panel) {
        await win.webContents.executeJavaScript(`AY.togglePanel('${panel.replace(/\W/g, '')}', document.querySelector('.w-${panel.replace(/\W/g, '')}'))`);
        await new Promise((r) => setTimeout(r, 1500));
      }
      if (process.env.AYBAR_SNAPSHOT_JS2) { await win.webContents.executeJavaScript(process.env.AYBAR_SNAPSHOT_JS2).catch((e) => log('snapshot js2', e.message)); await new Promise((r) => setTimeout(r, 700)); }
      const img = await win.webContents.capturePage();
      fs.writeFileSync(process.env.AYBAR_SNAPSHOT, img.toPNG());
      log('snapshot', process.env.AYBAR_SNAPSHOT);
      if (process.env.AYBAR_SNAPSHOT_QUIT !== '0') app.quit();
    }, Number(process.env.AYBAR_SNAPSHOT_DELAY || 5000)));
  }
  if (process.argv.includes('--dev')) win.webContents.openDevTools({ mode: 'detach' });

  // Messages du shell pour l'AppBar (position modifiée, app plein écran ouverte/fermée)
  const WM_APPBAR = 0x0400 + 0x0ab;
  win.hookWindowMessage(WM_APPBAR, (w, l) => {
    const code = Number(w.readBigUInt64LE(0));
    if (code === 1) appbarApply();                                     // ABN_POSCHANGED
    if (code === 2) onFullscreenSignal(Number(l.readBigUInt64LE(0)) !== 0); // ABN_FULLSCREENAPP
  });
}

function send(channel, data) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, data);
  for (const d of secondary.values()) if (!d.win.isDestroyed()) d.win.webContents.send(channel, data);
}
function sendPrimary(channel, data) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, data);
}
// ---------------- Mode clair / sombre ----------------
// « Auto » suit le mode *système* de Windows (celui de la barre des tâches : SystemUsesLightTheme),
// relu à chaque changement de thème signalé par Windows et toutes les 20 s.
let sysDark = true, sysKnown = false;
function readSysTheme() {
  execFile('reg', ['query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize', '/v', 'SystemUsesLightTheme'], { windowsHide: true }, (_err, out) => {
    const m = /0x([0-9a-f]+)/i.exec(out || '');
    const dark = m ? parseInt(m[1], 16) === 0 : true;
    if (dark !== sysDark || !sysKnown) { sysDark = dark; sysKnown = true; applyScheme(); }
  });
}
const scheme = () => (config.mode === 'light' || config.mode === 'dark' ? config.mode : sysDark ? 'dark' : 'light');
function applyScheme() {
  const sc = scheme();
  if (nativeTheme.themeSource !== sc) nativeTheme.themeSource = sc;   // menus clic droit natifs assortis
  send('scheme', { system: sysDark ? 'dark' : 'light', scheme: sc });
}
ipcMain.handle('scheme:get', () => ({ system: sysDark ? 'dark' : 'light', scheme: scheme() }));

// ---------------- Mode économie ----------------
// Pas de flou ni d'animations, rafraîchissements espacés. « Auto » : petit PC (8 Go ou moins) ou sur batterie.
let ecoOn = false;
const onBattery = () => { try { return powerMonitor.isOnBatteryPower(); } catch { return false; } };
function ecoInfo() {
  const m = config.eco || 'auto';
  const battery = onBattery();
  const on = m === 'on' || (m !== 'off' && (LOW_RAM || battery));
  return { on, mode: m, lowRam: LOW_RAM, battery, ramGo: Math.round(os.totalmem() / 1024 ** 3) };
}
function applyEco() {
  const e = ecoInfo();
  if (e.on !== ecoOn) log(e.on ? 'mode économie activé' : 'mode économie désactivé');
  ecoOn = e.on;
  send('eco', e);
}
ipcMain.handle('eco:get', () => ecoInfo());

const senderWin = (e) => BrowserWindow.fromWebContents(e.sender) || win;

// ---------------- Docks secondaires : un dock compact par écran en plus (comme Windows 11) ----------------
// AYBAR_FAKE_SECONDARY=1 : test sur un seul écran, un dock secondaire simulé en haut de l'écran principal.
const secondary = new Map(); // displayId -> { win, hwnd, display, appbar, away, fsSignal, votes, timer }
const FAKE_SEC = !!process.env.AYBAR_FAKE_SECONDARY;
const WM_APPBAR_MSG = 0x0400 + 0x0ab;
const monKey = (d) => { const p = screen.dipToScreenPoint({ x: d.bounds.x, y: d.bounds.y }); return p.x + ',' + p.y; };
function secondaryDisplays() {
  if (FAKE_SEC) return [{ ...screen.getPrimaryDisplay(), id: 'fake', fake: true }];
  if (config.multiDock === false) return [];
  const pid = screen.getPrimaryDisplay().id;
  return screen.getAllDisplays().filter((d) => d.id !== pid);
}
function syncDocks() {
  placeWindow();
  const want = secondaryDisplays();
  const ids = new Set(want.map((d) => String(d.id)));
  for (const [id, d] of secondary) {
    if (ids.has(id)) continue;
    secondary.delete(id);
    if (d.appbar) native.call('appbar-remove', { hwnd: d.hwnd }).catch(() => {});
    if (!d.win.isDestroyed()) d.win.destroy();
    log('dock secondaire retiré', id);
  }
  for (const disp of want) {
    const id = String(disp.id);
    let d = secondary.get(id);
    if (!d) {
      const { w, h } = newDockWindow({ screen: id, ...(disp.fake ? { pos: 'top' } : {}) });
      d = { win: w, hwnd: h, display: disp, appbar: false, away: false, fsSignal: false, votes: 0, timer: null };
      secondary.set(id, d);
      w.hookWindowMessage(WM_APPBAR_MSG, (wp, lp) => {
        const code = Number(wp.readBigUInt64LE(0));
        if (code === 1) secAppbarApply(d);
        if (code === 2) { d.fsSignal = Number(lp.readBigUInt64LE(0)) !== 0; checkFullscreen(); }
      });
      log('dock secondaire', id, JSON.stringify(disp.bounds));
    }
    d.display = disp;
    const b = disp.bounds;
    const top = disp.fake || config.position === 'top';
    d.win.setBounds({ x: b.x, y: top ? b.y : b.y + b.height - winH(b), width: b.width, height: winH(b) });
    secAppbarApply(d);
  }
}
function secAppbarApply(d) { clearTimeout(d.timer); d.timer = setTimeout(() => secAppbar(d), 200); }
async function secAppbar(d) {
  if (d.display.fake || d.win.isDestroyed()) return;
  try {
    if (!(config.reserveSpace && !d.away)) {
      if (d.appbar) { d.appbar = false; await native.call('appbar-remove', { hwnd: d.hwnd }); }
      return;
    }
    if (!d.appbar) { await native.call('appbar-new', { hwnd: d.hwnd, msg: WM_APPBAR_MSG }); d.appbar = true; }
    const b = d.display.bounds;
    const hh = (DOCK_H[config.size] || 46) + GAP * 2;
    const top = config.position === 'top';
    const r = screen.dipToScreenRect(null, { x: b.x, y: top ? b.y : b.y + b.height - hh, width: b.width, height: hh });
    await native.call('appbar-setpos', { hwnd: d.hwnd, edge: top ? 1 : 3, l: r.x, t: r.y, r: r.x + r.width, b: r.y + r.height });
  } catch (e) { log('appbar écran 2', e.message); }
}
function setSecAway(d, v) {
  if (d.away === v || d.win.isDestroyed()) return;
  d.away = v;
  log(v ? 'plein écran : dock secondaire masqué' : 'plein écran terminé (écran secondaire)');
  d.win.webContents.send('dock:away', v);
  if (v) setTimeout(() => { if (d.away && !d.win.isDestroyed()) d.win.hide(); }, 320);
  else { d.win.showInactive(); d.win.setAlwaysOnTop(true, 'screen-saver'); }
  secAppbarApply(d);
}
// Plein écran sur un écran secondaire : le dock de cet écran s'efface (pas de révélation au bord ici)
async function checkSecondaryFullscreen() {
  if (!secondary.size) return;
  let mon = '', state = 0;
  if (config.hideOnFullscreen) {
    try {
      mon = await native.call('fullscreen-mon', { excludePid: process.pid });
      if (mon) state = Number(await native.call('notifstate'));
    } catch {}
  }
  for (const d of secondary.values()) {
    if (d.display.fake) continue;
    const hit = !!mon && mon === monKey(d.display) && (d.fsSignal || state === 2 || state === 3 || state === 4);
    d.votes = hit ? Math.min(d.votes + 1, 2) : 0;
    if (d.votes >= 2) setSecAway(d, true); else if (!hit) setSecAway(d, false);
  }
}

// ---------------- AppBar : réserve la bande du dock ----------------
// Comme le Dock de macOS : les fenêtres maximisées s'arrêtent au-dessus, le dock ne recouvre jamais leur contenu.
let appbarOn = false;
let appbarTimer = null, appbarLast = '';
// Anti-rebond : chaque SETPOS déclenche un ABN_POSCHANGED chez toutes les AppBars (dont nous)
function appbarApply() { clearTimeout(appbarTimer); appbarTimer = setTimeout(appbarDo, 150); }
async function appbarDo() {
  if (!hwnd) return;
  try {
    const want = config.reserveSpace && !away;
    if (!want) { if (appbarOn) { appbarOn = false; appbarLast = ''; await native.call('appbar-remove', { hwnd }); } return; }
    if (!appbarOn) { await native.call('appbar-new', { hwnd, msg: 0x0400 + 0x0ab }); appbarOn = true; }
    const { bounds } = screen.getPrimaryDisplay();
    const h = (DOCK_H[config.size] || 46) + GAP * 2;
    const top = config.position === 'top';
    const dip = { x: bounds.x, y: top ? bounds.y : bounds.y + bounds.height - h, width: bounds.width, height: h };
    const r = screen.dipToScreenRect(null, dip);
    const got = JSON.stringify(await native.call('appbar-setpos', { hwnd, edge: top ? 1 : 3, l: r.x, t: r.y, r: r.x + r.width, b: r.y + r.height }));
    if (got !== appbarLast) { appbarLast = got; log('espace réservé', got); }
  } catch (e) { log('appbar', e.message); }
}
async function appbarRemove() {
  clearTimeout(appbarTimer);
  if (appbarOn && hwnd) { appbarOn = false; try { await native.call('appbar-remove', { hwnd }); } catch {} }
}

// ---------------- Plein écran : dock caché, révélé en touchant le bord (comme macOS) ----------------
let away = false;        // dock rangé : app plein écran OU masquage automatique
let fsAway = false;      // une app plein écran occupe l'écran principal
let peek = false;        // dock révélé temporairement par la souris
let panelOpen = false;
let edgeTimer = null, edgeSince = 0, leaveSince = 0, edgeArmed = false;
let fsVotes = 0;

function setAway(v) { fsAway = v; syncAway(); }
// Dock rangé : la fenêtre est déplacée hors de l'écran au lieu d'être cachée (après hide()/show(), Electron
// ne transmet plus la souris à une fenêtre traversable : le dock révélé devenait impossible à cliquer).
let parked = false;
function parkDock(on) {
  if (!win || win.isDestroyed() || on === parked) return;
  parked = on;
  if (on) { const b = win.getBounds(); win.setBounds({ x: b.x, y: -30000, width: b.width, height: b.height }); }
  else { placeWindow(); win.showInactive(); win.setAlwaysOnTop(true, 'screen-saver'); applyMouse(win, true); }
  updateSleep();
}

// ---------------- Veille (mode jeu) : dock rangé ou session verrouillée ----------------
// Rien à afficher : le rendu se met en pause, les sondages s'arrêtent, AyBar passe en priorité basse
// (le jeu passe toujours devant) et rend sa mémoire inutilisée au système.
let sleeping = false, locked = false;
const PRIO = os.constants.priority;
function setPrio(pids, p) { for (const pid of pids) { try { if (pid) os.setPriority(pid, p); } catch {} } }
const helperPids = () => [native.proc && native.proc.pid, sys.proc && sys.proc.pid].filter(Boolean);
const electronPids = () => { try { return app.getAppMetrics().map((m) => m.pid); } catch { return []; } };
function updateSleep() {
  const v = parked || locked;
  if (v === sleeping) return;
  sleeping = v;
  log(v ? 'veille : pause du rendu et des sondages' : 'réveil');
  send('power', v);
  setPrio(electronPids(), v ? PRIO.PRIORITY_BELOW_NORMAL : PRIO.PRIORITY_NORMAL);
  if (v) setTimeout(() => { if (sleeping) trimMemory(); }, 1500);
  else { pollWindows(); checkMaximized(); }
}
let trimBusy = false;
async function trimMemory() {
  if (trimBusy) return;
  trimBusy = true;
  try {
    await sys.call('gc', {}, 5000).catch(() => {});
    const pids = [...electronPids(), ...helperPids()];
    await native.call('trim', { pids }, 5000);
  } catch {}
  trimBusy = false;
}
// Un dock secondaire visible a encore besoin de la liste des fenêtres
const idle = () => sleeping && (locked || ![...secondary.values()].some((d) => !d.away && !d.display.fake));
function syncAway() {
  const v = fsAway || !!config.autoHide;
  if (v === away) return;
  away = v;
  log(v ? (fsAway ? 'plein écran : dock masqué' : 'masquage automatique') : 'dock affiché');
  checkMaximized();
  if (v) {
    peek = false;
    sendPrimary('dock:away', true);
    setTimeout(() => { if (away && !peek) parkDock(true); }, 320);
    clearInterval(edgeTimer); edgeSince = leaveSince = 0; edgeArmed = false;
    edgeTimer = setInterval(watchEdge, 90);
    appbarApply(); // libère la bande réservée pendant le plein écran
  } else {
    clearInterval(edgeTimer); edgeTimer = null; peek = false;
    if (win) parkDock(false);
    sendPrimary('dock:away', false);
    appbarApply();
  }
}

function watchEdge() {
  if (!win || !away) return;
  const { bounds } = screen.getPrimaryDisplay();
  const p = screen.getCursorScreenPoint();
  if (p.x < bounds.x || p.x >= bounds.x + bounds.width) { edgeSince = 0; }
  const top = config.position === 'top';
  const dist = top ? p.y - bounds.y : bounds.y + bounds.height - 1 - p.y; // distance au bord
  const now = Date.now();
  if (!peek) {
    if (dist > (DOCK_H[config.size] || 46) + GAP * 2 + 8) edgeArmed = true; // la souris doit d'abord quitter la zone du dock (clic sur le coin qui vient de le masquer)
    if (edgeArmed && dist <= 1 && p.x >= bounds.x && p.x < bounds.x + bounds.width) {
      if (!edgeSince) edgeSince = now;
      if (now - edgeSince >= (fsAway ? 220 : 90)) { // petite pause au bord, pour éviter les apparitions accidentelles
        peek = true; leaveSince = 0;
        log('bord touché : dock révélé');
        parkDock(false);
        sendPrimary('dock:away', false);
      }
    } else edgeSince = 0;
    return;
  }
  const zone = (DOCK_H[config.size] || 46) + GAP * 2 + 24;
  if (dist <= zone || panelOpen) { leaveSince = 0; return; }
  if (!leaveSince) leaveSince = now;
  if (now - leaveSince > 600) {
    peek = false; edgeSince = 0; edgeArmed = false;
    log('souris partie : dock rangé');
    sendPrimary('dock:away', true);
    setTimeout(() => { if (away && !peek) parkDock(true); }, 320);
  }
}

// Signal officiel du shell (le même que celui utilisé par la barre des tâches Windows)
let shellFullscreen = false;
function onFullscreenSignal(on) {
  shellFullscreen = on;
  if (!config.hideOnFullscreen) return;
  if (!on) { fsVotes = 0; return setAway(false); }
  checkFullscreen();
}

// Plein écran confirmé seulement si : la fenêtre au premier plan couvre l'écran principal (ni maximisée,
// ni superposition comme l'outil Capture) ET Windows la considère plein écran (état de notification
// « occupé / jeu / présentation » ou signal du shell). Il faut 2 vérifications positives d'affilée.
async function checkFullscreen() {
  checkSecondaryFullscreen();
  if (!win || !config.hideOnFullscreen) { if (fsAway) setAway(false); return; }
  try {
    const fsWin = await native.call('fullscreen', { excludePid: process.pid });
    let confirmed = false;
    if (fsWin) {
      const state = Number(await native.call('notifstate'));
      confirmed = shellFullscreen || state === 2 || state === 3 || state === 4;
    }
    if (confirmed) {
      fsVotes = Math.min(fsVotes + 1, 2);
      if (fsVotes >= 2 && !fsAway) { log('plein écran :', fsWin); setAway(true); }
    } else {
      fsVotes = 0;
      if (fsAway) setAway(false);
    }
  } catch {}
}

function toggleAutoHide() {
  config.autoHide = !config.autoHide;
  saveConfig(); send('config', config);
  syncAway();
}

// ---------------- Fenêtre maximisée : le dock devient une barre pleine largeur ----------------
// Le contenu ne bouge pas : seul le fond s'étire jusqu'aux bords (plus de bandes vides autour de la pilule).
// S'étend dès la 1re détection, se rétracte après 2 (pas de clignotement en changeant de fenêtre).
const maxState = new Map(); // BrowserWindow -> { cur, n }
let maxBusy = false, maxTick = 0;
async function checkMaximized() {
  if (!win || maxBusy || idle()) return;
  if (ecoOn && ++maxTick % 2) return; // économie : toutes les 0,5 s au lieu de 0,25 s
  maxBusy = true;
  let mons = [];
  try { if (config.expandOnMax !== false) mons = await native.call('zoomed', { excludePid: process.pid }); }
  catch { maxBusy = false; return; }
  maxBusy = false;
  const docks = [[win, screen.getPrimaryDisplay(), away], ...[...secondary.values()].map((d) => [d.win, d.display, d.away])];
  for (const [w, disp, hidden] of docks) {
    if (!w || w.isDestroyed()) continue;
    const want = !hidden && !disp.fake && config.reserveSpace !== false && mons.includes(monKey(disp));
    const s = maxState.get(w) || { cur: false, n: 0 };
    maxState.set(w, s);
    if (want === s.cur) { s.n = 0; continue; }
    if (want || hidden || config.expandOnMax === false || ++s.n >= 2) { s.cur = want; s.n = 0; w.webContents.send('dock:max', want); }
  }
}

// ---------------- Statistiques système ----------------
let lastCpu = os.cpus();
function cpuUsage() {
  const now = os.cpus();
  let idle = 0, total = 0;
  now.forEach((c, i) => {
    const p = lastCpu[i] || c;
    const t = (k) => c.times[k] - p.times[k];
    const tot = t('user') + t('nice') + t('sys') + t('idle') + t('irq');
    idle += t('idle'); total += tot;
  });
  lastCpu = now;
  return total > 0 ? Math.round((1 - idle / total) * 100) : 0;
}

let diskCache = { at: 0, list: [] };
async function diskInfo() {
  if (Date.now() - diskCache.at < 15e3) return diskCache.list;
  let list = [];
  try {
    list = (await native.call('volumes', {}, 6000)).map((d) => ({ letter: d.letter, label: d.label || '', total: d.total, free: d.free, removable: d.type === 'Removable' }));
  } catch {
    for (const letter of 'CDEFGH') {
      try {
        const s = await fs.promises.statfs(`${letter}:\\`);
        if (s.blocks > 0) list.push({ letter, label: '', total: s.blocks * s.bsize, free: s.bavail * s.bsize });
      } catch {}
    }
  }
  list.sort((a, b) => a.letter.localeCompare(b.letter));
  diskCache = { at: Date.now(), list };
  return list;
}

// ---------------- Applications ----------------
const iconCache = new Map();
// Icône HD via le shell Windows (alpha propre, sans flèche de raccourci). Repli : Electron.
async function iconFor(p) {
  if (!p) return null;
  if (iconCache.has(p)) return iconCache.get(p);
  let url = null;
  try { url = (await native.call('icon', { path: p, size: 64 }, 4000)) || null; } catch {}
  if (!url && !p.startsWith('shell:')) { try { url = (await app.getFileIcon(p, { size: 'large' })).toDataURL(); } catch {} }
  iconCache.set(p, url);
  return url;
}
// Source d'icône d'une fenêtre : les apps du Store passent par leur AppUserModelID
function iconSource(w) {
  if (w.aumid && /ApplicationFrameHost|\\WindowsApps\\/i.test(w.path || '')) return 'shell:AppsFolder\\' + w.aumid;
  return w.path || (w.aumid ? 'shell:AppsFolder\\' + w.aumid : '');
}

const expandEnv = (s) => (s || '').replace(/%([^%]+)%/g, (_, k) => process.env[k] || process.env[k.toUpperCase()] || '');

function pinnedDir() {
  return path.join(process.env.APPDATA || '', 'Microsoft', 'Internet Explorer', 'Quick Launch', 'User Pinned', 'TaskBar');
}

// Cible d'un raccourci (.lnk) ou chemin direct
function targetOf(p) {
  if (!/\.lnk$/i.test(p)) return p;
  try { const d = shell.readShortcutLink(p); return d.target || expandEnv((d.icon || '').replace(/,-?\d+$/, '')) || ''; } catch { return ''; }
}
// Clé de correspondance avec les fenêtres ouvertes (même logique que winKey côté dock)
const matchKey = (p, target) => (/^shell:appsfolder\\/i.test(p) ? 'aumid:' + p.slice(17).toLowerCase() : norm2(target));
const pinKey = (p) => norm2(p);

// Commande PowerShell ponctuelle (hors helper), sortie texte
function psOut(script, timeout = 15000) {
  return new Promise((resolve) => {
    let out = '';
    try {
      script = '[Console]::OutputEncoding=[Text.Encoding]::UTF8\n' + script;   // accents corrects
      const p = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')], { windowsHide: true });
      const t = setTimeout(() => { try { p.kill(); } catch {} resolve(out); }, timeout);
      p.stdout.setEncoding('utf8');
      p.stdout.on('data', (d) => (out += d));
      p.on('close', () => { clearTimeout(t); resolve(out); });
      p.on('error', () => { clearTimeout(t); resolve(''); });
    } catch { resolve(''); }
  });
}

// Apps du Store épinglées dans la barre Windows : elles n'ont pas de .lnk, seulement une entrée
// dans le registre (Taskband\Favorites). On en extrait les AppUserModelID + leur nom (Get-StartApps).
let storePinCache = { at: 0, list: [] };
const startAppNames = new Map();
let startAppsLoading = null;
function loadStartApps() {
  if (!startAppsLoading) startAppsLoading = psOut('[Console]::OutputEncoding=[Text.Encoding]::UTF8; Get-StartApps | ConvertTo-Json -Compress', 20000).then((s) => {
    try { for (const a of [].concat(JSON.parse(s) || [])) if (a && a.AppID) startAppNames.set(String(a.AppID).toLowerCase(), a.Name); } catch {}
  });
  return startAppsLoading;
}
async function storePins() {
  if (Date.now() - storePinCache.at < 60e3) return storePinCache.list;
  const s = await psOut("$v=(Get-ItemProperty 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Taskband' -Name Favorites -EA SilentlyContinue).Favorites; if($v){[Convert]::ToBase64String($v)}");
  const list = [];
  try {
    const txt = Buffer.from(s.trim(), 'base64').toString('utf16le');
    for (const m of txt.matchAll(/[A-Za-z0-9][\w.\-]*_[a-z0-9]{13}![A-Za-z][\w.\-]*/g)) if (!list.includes(m[0])) list.push(m[0]);
  } catch {}
  if (list.length) await loadStartApps();
  storePinCache = { at: Date.now(), list };
  return list;
}
const aumidName = (id) => startAppNames.get(id.toLowerCase()) || id.split('!').pop().replace(/^Microsoft\./i, '').replace(/([a-z])([A-Z])/g, '$1 $2');

// Une seule rangée d'apps épinglées : celles de la barre Windows + celles ajoutées dans AyBar,
// dans l'ordre choisi par l'utilisateur. « Désépingler » marche pour les deux.
async function pinnedApps() {
  let files = [];
  try { files = fs.readdirSync(pinnedDir()).filter((f) => f.toLowerCase().endsWith('.lnk')); } catch {}
  const hidden = new Set((config.hiddenPins || []).map(pinKey));
  const list = [];
  for (const f of files) {
    const lnk = path.join(pinnedDir(), f);
    if (hidden.has(pinKey(lnk))) continue;
    const target = targetOf(lnk);
    list.push({ origin: 'win', name: f.replace(/\.lnk$/i, ''), lnk, target, key: matchKey(lnk, target), pkey: pinKey(lnk) });
  }
  for (const id of await storePins()) {
    const p = 'shell:AppsFolder\\' + id;
    if (hidden.has(pinKey(p))) continue;
    list.push({ origin: 'win', name: aumidName(id), lnk: p, target: '', key: matchKey(p, ''), pkey: pinKey(p) });
  }
  for (const p of config.pins || []) {
    if (p.type !== 'app' || !p.path) continue;
    const target = targetOf(p.path);
    const k = matchKey(p.path, target);
    if (list.some((x) => x.key && x.key === k)) continue; // déjà épinglée dans Windows
    list.push({ origin: 'ay', id: p.id, name: p.name, lnk: p.path, target, key: k, pkey: pinKey(p.path) });
  }
  // Une app rangée dans un dossier n'apparaît plus seule dans la rangée
  const inFolder = folderKeys();
  const out = list.filter((x) => !inFolder.has(x.pkey) && !(x.key && inFolder.has(x.key)));
  for (const f of (config.pins || []).filter((p) => p.type === 'folder')) {
    const apps = [];
    for (const a of f.apps || []) apps.push({ ...a, key: matchKey(a.path, targetOf(a.path)), icon: await iconFor(a.path) });
    out.push({ origin: 'folder', folder: true, id: f.id, name: f.name, color: f.color || '', apps, lnk: 'folder:' + f.id, key: '', pkey: 'folder:' + f.id });
  }
  const order = (config.pinOrder || []).map(pinKey);
  const pos = (x) => { const i = order.indexOf(x.pkey); return i < 0 ? 1e6 : i; };
  out.sort((a, b) => pos(a) - pos(b));
  for (const x of out) if (!x.folder) x.icon = await iconFor(x.lnk);
  lastPinned = out;
  return out;
}

// Désépingle aussi côté Windows quand c'est possible (verbe du shell), sans bloquer
function windowsUnpin(lnk) {
  const q = (s) => s.replace(/'/g, "''");
  const item = /^shell:appsfolder\\/i.test(lnk)
    ? `$f=(New-Object -ComObject Shell.Application).Namespace('shell:AppsFolder').Items()|?{$_.Path -eq '${q(lnk.slice(17))}'}|select -First 1;`
    : `$f=(New-Object -ComObject Shell.Application).Namespace('${q(path.dirname(lnk))}').ParseName('${q(path.basename(lnk))}');`;
  const ps = item + "if($f){$v=$f.Verbs()|?{($_.Name -replace '&','') -match 'pingler de la barre des t|Unpin from taskbar'};if($v){$v.DoIt()}}";
  try {
    spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(ps, 'utf16le').toString('base64')], { windowsHide: true, detached: true, stdio: 'ignore' }).unref();
  } catch {}
}

// Première fois : toutes les apps présentes dans la barre sont épinglées d'office (on désépingle ensuite ce qu'on veut)
async function seedPins(list) {
  config.seededPins = true;
  const have = new Set((await pinnedApps()).map((x) => x.key));
  const add = [];
  for (const w of list) {
    const store = w.aumid && /ApplicationFrameHost|\\WindowsApps\\/i.test(w.path || '');
    const p = store ? 'shell:AppsFolder\\' + w.aumid : w.path;
    if (!p || /ApplicationFrameHost|\\(explorer|electron)\.exe$/i.test(p)) continue;
    const k = matchKey(p, p);
    if (have.has(k)) continue;
    have.add(k);
    add.push({ id: uid(), type: 'app', path: p, name: store ? aumidName(w.aumid) : path.basename(p).replace(/\.exe$/i, '') });
  }
  config.pins = [...(config.pins || []), ...add];
  saveConfig(); send('config', config);
  log('épinglées d\'office', add.map((a) => a.name).join(', '));
}

let lastWindowsJson = '';
async function pollWindows() {
  if (idle()) return;
  try {
    const list = await native.call('windows', { excludePid: process.pid });
    for (const w of list) w.icon = await iconFor(iconSource(w));
    if (!config.seededPins && list.length) seedPins(list).catch(() => {});
    const json = JSON.stringify(list);
    for (const w of list) if (flashing.has(w.hwnd)) { if (w.active) flashing.delete(w.hwnd); else w.flash = true; }
    for (const h of flashing) if (!list.some((w) => w.hwnd === h)) flashing.delete(h);
    const json2 = json + [...flashing].join(',');
    if (json2 !== lastWindowsJson) { lastWindowsJson = json2; sendWindows(list); }
  } catch (e) { /* helper occupé */ }
}

// ---------------- Messages du shell : app qui demande l'attention, fenêtres créées / fermées ----------------
// Même mécanisme que la barre Windows (RegisterShellHookWindow). Une app qui clignote (FlashWindow, nouveau
// message Discord, téléchargement fini...) fait rebondir son icône jusqu'à ce qu'on l'ouvre.
const flashing = new Set();
let shellPollT = null;
async function shellHookInit() {
  try {
    const r = await native.call('shellhook', { hwnd });
    if (!r || !r.ok) return log('shellhook', r);
    win.hookWindowMessage(r.msg, (wp, lp) => {
      const code = Number(wp.readBigUInt64LE(0)), h = Number(lp.readBigInt64LE(0));
      if (code === 0x8006) { if (!flashing.has(h)) { flashing.add(h); log('attention', h); } } // HSHELL_FLASH
      else if (code === 4 || code === 0x8004) flashing.delete(h);                       // fenêtre activée
      else if (code !== 1 && code !== 2) return;                                          // créée / détruite
      clearTimeout(shellPollT); shellPollT = setTimeout(pollWindows, 60);
    });
  } catch (e) { log('shellhook', e.message); }
}
// Chaque dock reçoit les fenêtres de son écran (option appsPerScreen), comme Windows 11
function sendWindows(list) {
  const split = config.appsPerScreen !== false && [...secondary.values()].some((d) => !d.display.fake);
  if (!split) return send('windows', list);
  const byKey = new Map(screen.getAllDisplays().map((d) => [monKey(d), String(d.id)]));
  const of = (w) => byKey.get(w.mon) || String(screen.getPrimaryDisplay().id);
  const pid = String(screen.getPrimaryDisplay().id);
  sendPrimary('windows', list.filter((w) => of(w) === pid));
  for (const [id, d] of secondary) if (!d.win.isDestroyed()) d.win.webContents.send('windows', list.filter((w) => of(w) === id));
}

// ---------------- Comptes Claude (connexion OAuth de Claude Code) ----------------
// Chaque compte = un dossier de config Claude Code (CLAUDE_CONFIG_DIR). Le jeton ne quitte jamais ce processus.
const CLIENT_ID = '9d1c250a-e61b-44d9-88ed-5944d1962f5e';
const TOKEN_URLS = ['https://console.anthropic.com/v1/oauth/token', 'https://platform.claude.com/v1/oauth/token'];
const norm = (p) => path.resolve(p).toLowerCase();

function claudeDirs() {
  const found = [];
  const add = (d) => { if (d && !found.some((x) => norm(x) === norm(d))) found.push(path.resolve(d)); };
  add(process.env.CLAUDE_CONFIG_DIR);
  const home = os.homedir();
  add(path.join(home, '.claude'));
  try {
    for (const f of fs.readdirSync(home)) {
      if (/^\.claude[-_.]/i.test(f) && !/\.json/i.test(f) && fs.existsSync(path.join(home, f, '.credentials.json'))) add(path.join(home, f));
    }
  } catch {}
  for (const d of config.claudeDirs || []) add(d);
  const hidden = (config.claudeHidden || []).map(norm);
  const manual = (config.claudeDirs || []).map(norm);
  return found.filter((d) => !hidden.includes(norm(d)) && (manual.includes(norm(d)) || fs.existsSync(path.join(d, '.credentials.json'))));
}

const credFile = (dir) => path.join(dir, '.credentials.json');
function readCred(dir) {
  try { return JSON.parse(fs.readFileSync(credFile(dir), 'utf8')).claudeAiOauth || null; } catch { return null; }
}

async function refreshToken(dir) {
  const raw = JSON.parse(fs.readFileSync(credFile(dir), 'utf8'));
  const cred = raw.claudeAiOauth;
  if (!cred || !cred.refreshToken) throw new Error('pas de refresh token');
  let lastErr;
  for (const url of TOKEN_URLS) {
    try {
      const res = await net.fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'User-Agent': 'AyBar' },
        body: JSON.stringify({ grant_type: 'refresh_token', refresh_token: cred.refreshToken, client_id: CLIENT_ID }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok || !j.access_token) throw new Error(`HTTP ${res.status} ${j.error || ''}`);
      // Écriture atomique : Claude Code relit ce fichier et profite du nouveau jeton
      raw.claudeAiOauth = { ...cred, accessToken: j.access_token, refreshToken: j.refresh_token || cred.refreshToken, expiresAt: Date.now() + (j.expires_in || 3600) * 1000 };
      const tmp = credFile(dir) + '.aybar-tmp';
      fs.writeFileSync(tmp, JSON.stringify(raw));
      fs.renameSync(tmp, credFile(dir));
      log('claude : jeton rafraîchi pour', dir);
      return raw.claudeAiOauth;
    } catch (e) { lastErr = e; }
  }
  throw lastErr;
}

const profileCache = new Map(); // dir -> { at, data }
async function apiGet(token, p) {
  const res = await net.fetch('https://api.anthropic.com' + p, {
    headers: { Authorization: 'Bearer ' + token, 'anthropic-beta': 'oauth-2025-04-20', 'User-Agent': 'AyBar' },
  });
  if (res.status === 401) { const e = new Error('401'); e.status = 401; throw e; }
  if (res.status === 429) { const e = new Error('429'); e.status = 429; e.retryAfter = (Number(res.headers.get('retry-after')) || 0) * 1000; throw e; }
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return res.json();
}

function planLabel(cred, prof) {
  const tier = (prof && prof.organization && prof.organization.rate_limit_tier) || cred.rateLimitTier || '';
  const m = /max_(\d+)x/i.exec(tier);
  const sub = (cred.subscriptionType || '').toLowerCase();
  if (m) return `Max ${m[1]}x`;
  const acc = prof && prof.account;
  if (!cred.subscriptionType && acc) { if (acc.has_claude_max) return 'Max'; if (acc.has_claude_pro) return 'Pro'; }
  return { pro: 'Pro', max: 'Max', team: 'Team', enterprise: 'Enterprise', free: 'Free' }[sub] || sub || '';
}

async function accountUsage(dir) {
  const base = { dir, name: (config.claudeNames || {})[dir] || '' };
  let cred = readCred(dir);
  if (!cred || !cred.accessToken) return { ...base, error: 'nocreds' };
  if (cred.expiresAt && cred.expiresAt < Date.now() + 60e3) {
    try { cred = await refreshToken(dir); } catch (e) { log('claude refresh', dir, e.message); return { ...base, error: 'expired', plan: planLabel(cred) }; }
  }
  const run = async (c) => {
    let prof = profileCache.get(dir);
    if (!prof || Date.now() - prof.at > 6 * 3600e3) {
      try { prof = { at: Date.now(), data: await apiGet(c.accessToken, '/api/oauth/profile') }; profileCache.set(dir, prof); } catch (e) { if (e.status === 401) throw e; }
    }
    const j = await apiGet(c.accessToken, '/api/oauth/usage');
    const lim = (o) => (o && typeof o.utilization === 'number' ? { pct: Math.round(o.utilization), resetsAt: o.resets_at ? Date.parse(o.resets_at) : null } : null);
    const p = prof && prof.data;
    return {
      ...base,
      email: (p && p.account && p.account.email) || '',
      displayName: (p && p.account && (p.account.display_name || p.account.full_name)) || '',
      plan: planLabel(c, p),
      subscribedAt: p && p.organization && p.organization.subscription_created_at ? Date.parse(p.organization.subscription_created_at) : null,
      session: lim(j.five_hour),
      weekly: lim(j.seven_day),
      opus: lim(j.seven_day_opus),
      sonnet: lim(j.seven_day_sonnet),
      extra: j.extra_usage && j.extra_usage.is_enabled ? { pct: j.extra_usage.utilization, used: j.extra_usage.used_credits, limit: j.extra_usage.monthly_limit, currency: j.extra_usage.currency } : null,
    };
  };
  try {
    return await run(cred);
  } catch (e) {
    if (e.status === 401) {
      try { return await run(await refreshToken(dir)); } catch (e2) { log('claude', dir, e2.message); return { ...base, error: 'expired', plan: planLabel(cred) }; }
    }
    if (e.status === 429) return { ...base, error: 'ratelimit', retryAfter: e.retryAfter };
    log('claude usage', dir, e.message);
    return { ...base, error: 'network', plan: planLabel(cred) };
  }
}

// Anthropic limite la fréquence de cet appel : on interroge toutes les 3 min au plus,
// et on recule (Retry-After ou 5 → 30 min) en cas de HTTP 429, en gardant les dernières valeurs.
const claudeCacheFile = () => path.join(app.getPath('userData'), 'claude-cache.json');
let claudeCache = null;
function loadClaudeCache() {
  // dernières valeurs connues (sans jeton) : affichées au démarrage même si Anthropic refuse l'appel
  try { const c = JSON.parse(fs.readFileSync(claudeCacheFile(), 'utf8')); claudeCache = { accounts: c.accounts.map((a) => ({ ...a, stale: true })), at: 0 }; } catch {}
}
let claudeLoading = null;
const CLAUDE_TTL = 3 * 60e3;
const backoff = new Map(); // dir -> { until, step }
async function claudeUsage(force = false) {
  if (claudeCache && Date.now() - claudeCache.at < (force ? 20e3 : CLAUDE_TTL)) return claudeCache;
  if (claudeLoading) return claudeLoading;
  claudeLoading = (async () => {
    const dirs = claudeDirs();
    const prev = new Map(((claudeCache && claudeCache.accounts) || []).map((a) => [a.dir, a]));
    const accounts = await Promise.all(dirs.map(async (d) => {
      const old = prev.get(d);
      const b = backoff.get(d);
      if (b && Date.now() < b.until && old) return old.session ? { ...old, stale: true } : { ...old, retryAt: b.until };
      const r = await accountUsage(d);
      if (r.error === 'ratelimit') {
        const step = Math.min(((b && b.step) || 2.5) * 2, 30);
        backoff.set(d, { until: Date.now() + (r.retryAfter || step * 60e3), step });
        log('claude : limité par Anthropic, nouvel essai dans', Math.round((r.retryAfter || step * 60e3) / 60e3), 'min');
        return old && old.session ? { ...old, stale: true } : { ...r, retryAt: Date.now() + (r.retryAfter || step * 60e3) };
      }
      backoff.delete(d);
      if (r.error === 'network' && old && old.session) return { ...old, stale: true };
      return r;
    }));
    claudeCache = { accounts, at: Date.now() };
    if (accounts.some((a) => a.session && !a.stale)) { try { fs.writeFileSync(claudeCacheFile(), JSON.stringify({ accounts })); } catch {} }
    return claudeCache;
  })().finally(() => { claudeLoading = null; });
  return claudeLoading;
}

// ---------------- Mini chat Claude ----------------
// Passe par la CLI Claude Code (`claude -p`) du compte choisi : abonnement de l'utilisateur, aucun jeton manipulé ici.
// Réponse en flux (stream-json) ; la session est reprise (--resume) pour garder le fil de la discussion.
const chats = new Map(); // id -> processus
const CHAT_SYS = 'Tu es Claude, dans le mini chat de la barre des taches AyBar sous Windows. Reponds de facon concise et directe, dans la langue de l utilisateur. Markdown leger autorise.';
function claudeChat(id, { dir, text, session, model }) {
  const env = { ...process.env };
  if (dir && norm(dir) !== norm(path.join(os.homedir(), '.claude'))) env.CLAUDE_CONFIG_DIR = dir; else delete env.CLAUDE_CONFIG_DIR;
  const cwd = path.join(app.getPath('userData'), 'claude-chat');
  try { fs.mkdirSync(cwd, { recursive: true }); } catch {}
  const m = /^[a-z0-9.-]+$/i.test(model || '') ? model : 'sonnet';
  const args = ['-p', '--output-format', 'stream-json', '--verbose', '--include-partial-messages', '--tools', '""', '--setting-sources', '""',
    '--strict-mcp-config', '--disable-slash-commands', '--model', m, '--system-prompt', `"${CHAT_SYS}"`];
  if (session && /^[0-9a-f-]{36}$/i.test(session)) args.push('--resume', session);
  let proc;
  try { proc = spawn('claude', args, { cwd, env, shell: true, windowsHide: true }); } catch (e) { send('claude:chat', { id, type: 'error', text: 'Claude Code introuvable' }); return; }
  chats.set(id, proc);
  let buf = '', err = '', got = false;
  proc.stdout.setEncoding('utf8');
  proc.stdout.on('data', (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i); buf = buf.slice(i + 1);
      let j; try { j = JSON.parse(line); } catch { continue; }
      if (j.type === 'system' && j.subtype === 'init') send('claude:chat', { id, type: 'session', session: j.session_id, model: j.model });
      else if (j.type === 'stream_event' && j.event && j.event.type === 'content_block_delta' && j.event.delta && j.event.delta.type === 'text_delta') { got = true; send('claude:chat', { id, type: 'delta', text: j.event.delta.text }); }
      else if (j.type === 'rate_limit_event' && j.rate_limit_info) chatLimits(dir, j.rate_limit_info);
      else if (j.type === 'result') send('claude:chat', { id, type: j.is_error ? 'error' : 'done', session: j.session_id, text: j.is_error ? String(j.result || 'Erreur') : '' });
    }
  });
  proc.stderr.on('data', (d) => { err += d; });
  proc.on('close', (code) => {
    chats.delete(id);
    if (code && !got) { log('claude chat', code, err.slice(0, 300)); send('claude:chat', { id, type: 'error', text: /not found|n.est pas reconnu|introuvable/i.test(err) ? 'Claude Code introuvable (npm i -g @anthropic-ai/claude-code)' : /login|auth|401/i.test(err) ? 'Compte déconnecté : reconnecte-le' : 'Réponse impossible' }); }
    send('claude:chat', { id, type: 'end' });
  });
  proc.stdin.end(String(text || ''), 'utf8');
}
// Les réponses de Claude Code donnent l'état des limites en direct : on met à jour le compte sans appel réseau de plus
function chatLimits(dir, info) {
  const w = info.unifiedWindows; if (!w || !claudeCache) return;
  const a = claudeCache.accounts.find((x) => norm(x.dir) === norm(dir)); if (!a || !a.session) return;
  const lim = (o, old) => (o && typeof o.utilization === 'number' ? { pct: Math.round(o.utilization * 100), resetsAt: o.resetsAt ? o.resetsAt * 1000 : old && old.resetsAt } : old);
  a.session = lim(w.five_hour, a.session); a.weekly = lim(w.seven_day, a.weekly); a.stale = false;
  send('claude', claudeCache);
}
ipcMain.handle('claude:chat', (_e, id, o) => claudeChat(String(id), o || {}));
ipcMain.handle('claude:chatStop', (_e, id) => { const p = chats.get(String(id)); if (p) { try { execFile('taskkill', ['/pid', String(p.pid), '/t', '/f'], { windowsHide: true }); } catch {} } });

// Connexion d'un compte Claude directement depuis AyBar (OAuth PKCE de Claude Code, retour sur localhost).
// Le navigateur s'ouvre sur claude.ai ; le jeton obtenu est écrit dans <dir>/.credentials.json.
const SCOPES = 'user:profile user:inference user:sessions:claude_code user:mcp_servers user:file_upload user:plugins';
let loginPending = null;
function openClaudeLogin(dir) {
  if (loginPending) { try { loginPending.close(); } catch {} loginPending = null; }
  fs.mkdirSync(dir, { recursive: true });
  const b64u = (b) => b.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const verifier = b64u(crypto.randomBytes(32));
  const challenge = b64u(crypto.createHash('sha256').update(verifier).digest());
  const state = b64u(crypto.randomBytes(24));
  return new Promise((resolve) => {
    const page = (ok, msg) => `<!doctype html><meta charset="utf-8"><title>AyBar</title><body style="font:15px system-ui;background:#111;color:#eee;display:grid;place-items:center;height:100vh;margin:0"><div style="text-align:center"><div style="font-size:42px">${ok ? '✓' : '✕'}</div><h2>${msg}</h2><p style="opacity:.6">Tu peux fermer cet onglet.</p></div>`;
    const srv = http.createServer(async (req, res) => {
      const u = new URL(req.url, 'http://localhost');
      if (u.pathname !== '/callback') { res.writeHead(404); return res.end(); }
      const code = u.searchParams.get('code');
      if (!code || u.searchParams.get('state') !== state) { res.writeHead(400, { 'Content-Type': 'text/html' }); res.end(page(false, 'Connexion annulée')); return finish(false); }
      try {
        let j = null, lastErr;
        for (const url of TOKEN_URLS) {
          try {
            const r = await net.fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'User-Agent': 'AyBar' },
              body: JSON.stringify({ grant_type: 'authorization_code', code, state, client_id: CLIENT_ID, redirect_uri: redirect, code_verifier: verifier }) });
            const k = await r.json().catch(() => ({}));
            if (!r.ok || !k.access_token) throw new Error(`HTTP ${r.status} ${k.error || ''} ${k.error_description || ''}`);
            j = k; break;
          } catch (e) { lastErr = e; }
        }
        if (!j) throw lastErr;
        const cred = { claudeAiOauth: { accessToken: j.access_token, refreshToken: j.refresh_token, expiresAt: Date.now() + (j.expires_in || 3600) * 1000,
          scopes: (j.scope || SCOPES).split(' '), subscriptionType: null } };
        fs.writeFileSync(credFile(dir), JSON.stringify(cred));
        log('claude : compte connecté dans', dir);
        res.writeHead(200, { 'Content-Type': 'text/html' }); res.end(page(true, 'Compte Claude connecté à AyBar'));
        finish(true);
      } catch (e) {
        log('claude login', e.message);
        res.writeHead(500, { 'Content-Type': 'text/html' }); res.end(page(false, 'Échec de la connexion'));
        finish(false);
      }
    });
    let redirect = '';
    const timer = setTimeout(() => finish(false), 5 * 60e3);
    function finish(ok) {
      clearTimeout(timer);
      setTimeout(() => { try { srv.close(); } catch {} }, 500);
      if (loginPending === srv) loginPending = null;
      if (ok) { backoff.delete(dir); profileCache.delete(dir); claudeCache = null; setTimeout(() => claudeUsage(true).then((d) => send('claude', d)).catch(() => {}), 300); }
      send('claude:login', { dir, ok });
      resolve(ok);
    }
    loginPending = srv;
    srv.listen(0, '127.0.0.1', () => {
      redirect = `http://localhost:${srv.address().port}/callback`;
      const q = new URLSearchParams({ code: 'true', client_id: CLIENT_ID, response_type: 'code', redirect_uri: redirect, scope: SCOPES,
        code_challenge: challenge, code_challenge_method: 'S256', state });
      shell.openExternal('https://claude.ai/oauth/authorize?' + q.toString());
    });
  });
}

// ---------------- Calendriers iCal ----------------
const icalCache = new Map(); // url -> { at, events }
async function calendarEvents(force = false) {
  const from = new Date(Date.now() - 62 * 86400e3), to = new Date(Date.now() + 400 * 86400e3);
  const out = [];
  const errors = [];
  await Promise.all((config.calendars || []).map(async (cal, i) => {
    if (!cal.url) return;
    const url = cal.url.replace(/^webcal:/i, 'https:');
    let entry = icalCache.get(url);
    if (force || !entry || Date.now() - entry.at > 15 * 60e3) {
      try {
        const res = await net.fetch(url, { headers: { 'User-Agent': 'AyBar' } });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        entry = { at: Date.now(), events: ical.parse(await res.text(), from, to) };
        icalCache.set(url, entry);
      } catch (e) {
        log('ical', cal.name, e.message);
        errors.push({ name: cal.name || 'Calendrier ' + (i + 1), error: e.message });
        if (!entry) return;
      }
    }
    for (const ev of entry.events) out.push({ ...ev, cal: cal.name || 'Calendrier', color: cal.color || '' });
  }));
  return { events: out, errors };
}

// ---------------- IPC ----------------
ipcMain.handle('claude:usage', (_e, force) => claudeUsage(!!force));
ipcMain.handle('claude:add', async () => {
  const base = path.join(app.getPath('userData'), 'claude');
  let n = 2; while (fs.existsSync(path.join(base, 'compte-' + n, '.credentials.json')) || (config.claudeDirs || []).some((d) => norm(d) === norm(path.join(base, 'compte-' + n)))) n++;
  const dir = path.join(base, 'compte-' + n);
  // le compte n'apparaît qu'une fois la connexion réussie dans le navigateur
  const ok = await openClaudeLogin(dir);
  if (ok && !(config.claudeDirs || []).some((d) => norm(d) === norm(dir))) { config.claudeDirs = [...(config.claudeDirs || []), dir]; saveConfig(); send('config', config); }
  return ok;
});
ipcMain.handle('claude:login', (_e, dir) => openClaudeLogin(dir));
ipcMain.handle('claude:remove', (_e, dir) => {
  const manual = (config.claudeDirs || []).filter((d) => norm(d) !== norm(dir));
  if (manual.length !== (config.claudeDirs || []).length) config.claudeDirs = manual;
  else config.claudeHidden = [...(config.claudeHidden || []), dir];
  saveConfig(); send('config', config); claudeCache = null;
});
ipcMain.handle('claude:rename', (_e, dir, name) => {
  config.claudeNames = { ...(config.claudeNames || {}), [dir]: String(name || '').slice(0, 30) };
  if (!name) delete config.claudeNames[dir];
  saveConfig(); send('config', config);
  if (claudeCache) for (const a of claudeCache.accounts) if (a.dir === dir) a.name = name || '';
  if (claudeCache) send('claude', claudeCache);
});
ipcMain.handle('calendar:events', (_e, force) => calendarEvents(!!force));
ipcMain.handle('notify', (_e, { title, body }) => {
  if (Notification.isSupported()) new Notification({ title, body, icon: path.join(__dirname, '..', '..', 'assets', 'tray.png') }).show();
});

ipcMain.handle('config:get', () => config);
ipcMain.handle('config:set', async (_e, patch) => {
  const prev = { ...config };
  config = { ...config, ...patch };
  saveConfig();
  if ((patch.position && patch.position !== prev.position) || (patch.size && patch.size !== prev.size) || ('reserveSpace' in patch) || ('multiDock' in patch)) syncDocks();
  if ('appsPerScreen' in patch || 'multiDock' in patch) { lastWindowsJson = ''; pollWindows(); }
  if (patch.taskbarMode && patch.taskbarMode !== prev.taskbarMode) await taskbar.apply(config.taskbarMode).catch(console.error);
  if ('launchAtLogin' in patch) app.setLoginItemSettings({ openAtLogin: !!config.launchAtLogin });
  if ('calendars' in patch) icalCache.clear();
  if ('hideOnFullscreen' in patch && !config.hideOnFullscreen) { setAway(false); for (const d of secondary.values()) setSecAway(d, false); }
  if ('autoHide' in patch) syncAway();
  if ('expandOnMax' in patch || 'reserveSpace' in patch) checkMaximized();
  if ('mode' in patch) applyScheme();
  if ('eco' in patch) applyEco();
  send('config', config);
  return config;
});

// Clic traversant : le dock capte la souris quand le rendu le demande (survol d'un élément), OU quand le curseur
// est au-dessus du dock (indispensable pour recevoir un fichier glissé depuis l'Explorateur : pendant un glisser,
// le rendu ne reçoit plus aucun mouvement de souris).
const mouseState = new Map(); // BrowserWindow -> { r, over, eff, rect, hits, drag, dragT }
const mst = (w) => { if (!mouseState.has(w)) mouseState.set(w, { r: false, over: false, eff: false, rect: null, hits: null, drag: false, dragT: 0 }); return mouseState.get(w); };
// Glisser en cours dans le rendu : honoré tant qu'il donne signe de vie (sinon un glisser « perdu » bloquerait l'écran)
const dragAlive = (s) => s.drag && Date.now() - s.dragT < 4000;
function applyMouse(w, force) {
  if (!w || w.isDestroyed()) return;
  const s = mst(w), want = dragAlive(s) || s.over;
  if (want !== s.eff || force) { s.eff = want; w.setIgnoreMouseEvents(!want, { forward: true }); }
}
const inRect = (p, b, r, m) => p.x >= b.x + r[0] - m && p.x < b.x + r[0] + r[2] + m && p.y >= b.y + r[1] - m && p.y < b.y + r[1] + r[3] + m;
// Filet de sécurité : Windows / Electron peuvent remettre la fenêtre « transparente aux clics » dans notre dos
// (focus, menu, mise en veille...). On réimpose régulièrement l'état voulu : le dock ne peut plus rester mort.
let hoverTick = 0;
function watchDockHover() {
  if (idle()) return;
  const p = screen.getCursorScreenPoint();
  const resync = ++hoverTick % 10 === 0; // ~ toutes les 0,8 s
  for (const w of [win, ...[...secondary.values()].map((d) => d.win)]) {
    if (!w || w.isDestroyed()) continue;
    const s = mst(w);
    if (resync) applyMouse(w, true);
    let over = false;
    if (w.isVisible() && !(w === win && away && !peek)) {
      const b = w.getBounds();
      // zones réellement cliquables (dock, panneau, aperçu, galerie...) ; à défaut, le rectangle du dock
      const hits = s.hits || (s.rect ? [[s.rect.x, s.rect.y, s.rect.w, s.rect.h]] : []);
      over = hits.some((r) => inRect(p, b, r, 2));
      // le rendu vient de signaler un survol : accepté seulement près d'une zone cliquable (jamais « bloqué » ailleurs)
      if (!over && s.r) over = hits.some((r) => inRect(p, b, r, 12));
      // coin droit (verrou du dock) et barre pleine largeur : uniquement la bande du dock, jamais le reste de la fenêtre
      const bandH = (DOCK_H[config.size] || 46) + GAP * 2;
      const top = config.position === 'top' || (w !== win && FAKE_SEC);
      const inBand = top ? p.y >= b.y && p.y < b.y + bandH : p.y >= b.y + b.height - bandH && p.y < b.y + b.height;
      if (!over && inBand && p.x >= b.x && p.x < b.x + b.width) {
        const ms = maxState.get(w);
        over = (w === win && p.x >= b.x + b.width - 44) || !!(ms && ms.cur);
      }
    }
    const left = !over && s.over;
    s.over = over;
    applyMouse(w); // sans effet si rien ne change ; corrige aussitôt un état « plein » injustifié
    if (left) w.webContents.send('dock:leave');
    if (process.env.AYBAR_DEBUG_MOUSE && resync) log('DBGM', JSON.stringify({ p, over, eff: s.eff, r: s.r, drag: s.drag, hits: s.hits, vis: w.isVisible(), away, peek, b: w.getBounds() }));
  }
}
ipcMain.on('dock:rect', (e, r) => { const w = senderWin(e); if (w) mst(w).rect = r; });
ipcMain.on('hit:rects', (e, l) => { const w = senderWin(e); if (w && Array.isArray(l)) mst(w).hits = l.filter((r) => Array.isArray(r) && r.length === 4).slice(0, 40); });
ipcMain.on('drag:state', (e, on) => {
  const w = senderWin(e); if (!w || w.isDestroyed()) return;
  const s = mst(w); s.drag = !!on; s.dragT = Date.now(); applyMouse(w);
});
ipcMain.on('mouse:interactive', (e, on) => {
  const w = senderWin(e); if (!w || w.isDestroyed()) return;
  mst(w).r = !!on;
  // survol signalé par le rendu : appliqué tout de suite (réactivité), le sondage le confirme ou l'annule
  if (on) { const s = mst(w); if (!s.eff) { s.eff = true; w.setIgnoreMouseEvents(false, { forward: true }); } }
});
ipcMain.on('window:focusable', (e, on) => {
  const w = senderWin(e); if (!w || w.isDestroyed()) return;
  w.setFocusable(!!on);
  if (on) w.focus();
  applyMouse(w, true);
});
ipcMain.on('panel:state', (e, open) => { if (senderWin(e) === win) panelOpen = !!open; });

ipcMain.handle('stats', async () => ({
  cpu: cpuUsage(),
  cpuModel: os.cpus()[0]?.model || '',
  cores: os.cpus().length,
  memTotal: os.totalmem(),
  memFree: os.freemem(),
  uptime: os.uptime(),
  disks: await diskInfo(),
}));

ipcMain.handle('apps:pinned', () => pinnedApps());
// Aperçus des fenêtres (survol d'une app, comme la barre Windows)
ipcMain.handle('win:thumbs', async (_e, hwnds) => {
  const want = new Set((hwnds || []).map(String));
  const out = {};
  try {
    const srcs = await desktopCapturer.getSources({ types: ['window'], thumbnailSize: { width: 440, height: 280 }, fetchWindowIcons: false });
    for (const s of srcs) {
      const h = (s.id.split(':')[1] || '');
      if (want.has(h) && !s.thumbnail.isEmpty()) out[h] = s.thumbnail.toDataURL();
    }
  } catch (e) { log('aperçus', e.message); }
  return out;
});
ipcMain.handle('apps:launch', (_e, p) => launchPath(p));
ipcMain.handle('apps:icon', (_e, p) => iconFor(p));
ipcMain.handle('pins:pick', async () => {
  const r = await dialog.showOpenDialog({
    title: 'Choisir une application', defaultPath: path.join(process.env.APPDATA || '', 'Microsoft', 'Windows', 'Start Menu', 'Programs'),
    properties: ['openFile', 'multiSelections'], filters: [{ name: 'Applications', extensions: ['exe', 'lnk', 'url', 'appref-ms', 'bat', 'cmd'] }, { name: 'Tous les fichiers', extensions: ['*'] }],
  });
  if (r.canceled) return [];
  return r.filePaths.map((p) => ({ path: p, name: path.basename(p).replace(/\.(exe|lnk|url|appref-ms|bat|cmd)$/i, '') }));
});

// ---------- Épingles AyBar (apps et dossiers) ----------
function setPins(pins) { config.pins = pins; saveConfig(); send('config', config); }
const pinOf = (item) => ({ path: item.lnk || (item.aumid && /ApplicationFrameHost|\\WindowsApps\\/i.test(item.path || '') ? 'shell:AppsFolder\\' + item.aumid : item.path), name: item.name || '' });
function pinMenuItems(item) {
  const pin = pinOf(item);
  if (!pin.path) return [];
  const pins = config.pins || [];
  const folders = pins.filter((p) => p.type === 'folder');
  const out = [];
  if (item.pinned) {
    out.push({ label: 'Désépingler', click: () => unpinApp(item) });
  } else {
    out.push({ label: 'Épingler', click: () => {
      const k = pinKey(pin.path);
      if ((config.hiddenPins || []).some((h) => pinKey(h) === k)) config.hiddenPins = config.hiddenPins.filter((h) => pinKey(h) !== k);
      else config.pins = [...pins, { id: uid(), type: 'app', ...pin }];
      saveConfig(); send('config', config);
    } });
  }
  out.push({ label: 'Ajouter à un dossier', submenu: [
    ...folders.map((f) => ({ label: f.name, icon: dotIcon(f.color), click: () => folderAdd({ id: f.id, apps: [pin] }) })),
    ...(folders.length ? [{ type: 'separator' }] : []),
    { label: 'Nouveau dossier', click: () => { const id = uid(); folderAdd({ id, apps: [pin], order: orderReplacing(pin.path, 'folder:' + id) }); openFolderIn(id); } },
  ] });
  return out;
}

// ---------- Dossiers d'apps ----------
const FOLDER_COLORS = [['', 'Aucune'], ['#0a84ff', 'Bleu'], ['#5e5ce6', 'Indigo'], ['#bf5af2', 'Violet'], ['#ff375f', 'Rose'], ['#ff453a', 'Rouge'], ['#ff9f0a', 'Orange'], ['#ffd60a', 'Jaune'], ['#30d158', 'Vert'], ['#64d2ff', 'Cyan'], ['#8e8e93', 'Gris']];
// Pastille de couleur pour les menus natifs (Electron ne lit pas le SVG : on dessine les pixels)
const dotCache = new Map();
function dotIcon(hex) {
  if (!hex) return undefined;
  if (dotCache.has(hex)) return dotCache.get(hex);
  const S = 16, buf = Buffer.alloc(S * S * 4);
  const r = parseInt(hex.slice(1, 3), 16), g = parseInt(hex.slice(3, 5), 16), b = parseInt(hex.slice(5, 7), 16);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const d = Math.hypot(x + 0.5 - S / 2, y + 0.5 - S / 2);
    const a = Math.max(0, Math.min(1, 6.5 - d)); // bord adouci
    const i = (y * S + x) * 4;
    buf[i] = Math.round(b * a); buf[i + 1] = Math.round(g * a); buf[i + 2] = Math.round(r * a); buf[i + 3] = Math.round(255 * a); // BGRA prémultiplié
  }
  const img = nativeImage.createFromBitmap(buf, { width: S, height: S });
  dotCache.set(hex, img);
  return img;
}
// Clés (raccourci et fenêtre) des apps rangées dans les dossiers
function folderKeys() {
  const s = new Set();
  for (const f of config.pins || []) {
    if (f.type !== 'folder') continue;
    for (const a of f.apps || []) { s.add(pinKey(a.path)); const k = matchKey(a.path, targetOf(a.path)); if (k) s.add(k); }
  }
  return s;
}
// Ordre de la rangée où `key` est remplacée par `by` (le dossier prend la place de l'app)
function orderReplacing(key, by) {
  const keys = lastPinned.map((x) => x.pkey);
  const i = keys.indexOf(pinKey(key));
  if (i >= 0) keys[i] = by; else keys.push(by);
  return keys;
}
// Range des apps dans un dossier (le crée au besoin). Elles quittent la rangée et les autres dossiers.
function folderAdd({ id, apps, order, name }) {
  apps = (apps || []).filter((a) => a && a.path).map((a) => ({ path: a.path, name: a.name || path.basename(a.path).replace(/\.(exe|lnk)$/i, '') }));
  if (!apps.length) return null;
  const moved = new Set(apps.map((a) => pinKey(a.path)));
  let pins = (config.pins || []).map((p) => (p.type === 'folder' ? { ...p, apps: p.apps.filter((a) => !moved.has(pinKey(a.path))) } : p));
  if (pins.some((p) => p.id === id && p.type === 'folder')) pins = pins.map((p) => (p.id === id ? { ...p, apps: [...p.apps, ...apps] } : p));
  else { id = id || uid(); pins.push({ id, type: 'folder', name: name || 'Dossier', color: '', apps }); }
  config.pins = pins.filter((p) => p.type !== 'folder' || p.apps.length || p.id === id);
  if (Array.isArray(order)) config.pinOrder = order;
  config.pinOrder = (config.pinOrder || []).filter((k) => !moved.has(pinKey(k)));
  saveConfig(); send('config', config);
  return id;
}
// Une app sortie d'un dossier revient dans le dock, épinglée (si elle ne l'est plus nulle part)
function backToDock(apps) {
  const hidden = new Set((config.hiddenPins || []).map(pinKey));
  const winPinned = (p) => !hidden.has(pinKey(p)) && (/^shell:appsfolder\\/i.test(p)
    ? storePinCache.list.some((id) => pinKey('shell:AppsFolder\\' + id) === pinKey(p))
    : pinKey(path.dirname(p)) === pinKey(pinnedDir()) && fs.existsSync(p));
  for (const a of apps) {
    const k = matchKey(a.path, targetOf(a.path));
    const ay = (config.pins || []).some((p) => p.type === 'app' && (pinKey(p.path) === pinKey(a.path) || matchKey(p.path, targetOf(p.path)) === k));
    if (!ay && !winPinned(a.path)) config.pins = [...config.pins, { id: uid(), type: 'app', path: a.path, name: a.name }];
  }
}
function folderRemoveApp(id, index) {
  const f = (config.pins || []).find((p) => p.id === id && p.type === 'folder'); if (!f || !f.apps[index]) return;
  const a = f.apps[index];
  config.pins = config.pins.map((p) => (p.id === id ? { ...p, apps: p.apps.filter((_, i) => i !== index) } : p)).filter((p) => p.type !== 'folder' || p.apps.length);
  backToDock([a]);
  // l'app reprend la place du dossier (juste après lui)
  const keys = lastPinned.map((x) => x.pkey); const i = keys.indexOf('folder:' + id);
  keys.splice(i < 0 ? keys.length : i + 1, 0, pinKey(a.path));
  config.pinOrder = keys;
  saveConfig(); send('config', config);
}
function folderDelete(id) {
  const f = (config.pins || []).find((p) => p.id === id && p.type === 'folder'); if (!f) return;
  config.pins = config.pins.filter((p) => p !== f);
  backToDock(f.apps);
  const keys = lastPinned.map((x) => x.pkey); const i = keys.indexOf('folder:' + id);
  keys.splice(i < 0 ? keys.length : i, 1, ...f.apps.map((a) => pinKey(a.path)));
  config.pinOrder = keys;
  saveConfig(); send('config', config);
}
let menuSender = null;
const openFolderIn = (id) => setTimeout(() => { const w = menuSender && !menuSender.isDestroyed() ? menuSender : win; w && !w.isDestroyed() && w.webContents.send('folder:open', id); }, 50);
ipcMain.handle('folder:add', (_e, o) => folderAdd(o || {}));
ipcMain.handle('folder:removeApp', (_e, { id, index }) => folderRemoveApp(id, index));
ipcMain.handle('folder:delete', (_e, id) => folderDelete(id));
// Clic droit sur le dock (fond ou widget) : personnalisation, comme la barre Windows / la barre de menus du Mac
ipcMain.on('menu:dock', (e, { id, index, name, removable }) => {
  const w = senderWin(e);
  const cmd = (o) => w && !w.isDestroyed() && w.webContents.send('dock:cmd', o);
  const tpl = [{ label: 'Personnaliser le dock…', click: () => cmd({ cmd: 'edit' }) }];
  if (id && removable) tpl.push({ label: `Retirer « ${name} » du dock`, click: () => cmd({ cmd: 'remove', id, index }) });
  tpl.push({ type: 'separator' });
  tpl.push({ label: 'Masquer automatiquement le dock', type: 'checkbox', checked: !!config.autoHide, accelerator: 'Ctrl+Alt+B', registerAccelerator: false, click: toggleAutoHide });
  tpl.push({ label: 'Barre pleine largeur avec une fenêtre maximisée', type: 'checkbox', checked: config.expandOnMax !== false, click: () => { config.expandOnMax = config.expandOnMax === false; saveConfig(); send('config', config); checkMaximized(); } });
  tpl.push({ type: 'separator' });
  tpl.push({ label: 'Réglages AyBar', click: () => cmd({ cmd: 'settings' }) });
  tpl.push({ label: 'Gestionnaire des tâches', click: () => spawn('cmd.exe', ['/c', 'start', '', 'taskmgr.exe'], { detached: true, stdio: 'ignore', windowsHide: true }).on('error', () => {}).unref() });
  tpl.push({ label: 'Paramètres de la barre des tâches', click: () => shell.openExternal('ms-settings:taskbar') });
  popupMenu(Menu.buildFromTemplate(tpl), w);
});
const norm2 = (p) => String(p || '').toLowerCase();
let lastPinned = [];
ipcMain.handle('apps:unpin', (_e, lnk) => unpinApp({ lnk }));
function unpinApp(item) {
  const k = pinKey(item.lnk);
  const ay = (config.pins || []).find((p) => p.type === 'app' && pinKey(p.path) === k);
  if (ay) config.pins = config.pins.filter((p) => p !== ay);
  else {
    config.hiddenPins = [...(config.hiddenPins || []).filter((h) => pinKey(h) !== k), item.lnk];
    windowsUnpin(item.lnk);
  }
  saveConfig(); send('config', config);
}
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
function launchPath(p) {
  if (!p) return;
  if (/^shell:/i.test(p)) { spawn('explorer.exe', [p], { detached: true, stdio: 'ignore' }).unref(); return; }
  return shell.openPath(p);
}
// Menu contextuel natif : Windows ne le ferme (Échap, clic ailleurs) que si sa fenêtre est au premier plan.
// Le dock n'est jamais focusable : il le devient le temps du menu, puis rend la main.
function popupMenu(menu, w) {
  if (!w || w.isDestroyed()) return;
  w.setFocusable(true); w.focus(); applyMouse(w, true);
  menu.popup({ window: w, callback: () => { if (!w.isDestroyed()) { w.setFocusable(false); w.blur(); applyMouse(w, true); } } });
}

// ---------------- Fichiers récents par app (liste de raccourcis du clic droit) ----------------
// Source : le dossier Récents de Windows ; chaque fichier va à l'app qui l'ouvre par défaut, les dossiers à l'Explorateur.
let recentIdx = { at: 0, list: [] };
const assocCache = new Map();
const exeBase = (p) => (p || '').split('\\').pop().toLowerCase();
async function recentFiles() {
  if (Date.now() - recentIdx.at < 15000) return recentIdx.list;
  const dir = path.join(process.env.APPDATA || '', 'Microsoft', 'Windows', 'Recent');
  let ents = [];
  try {
    ents = fs.readdirSync(dir).filter((f) => /\.lnk$/i.test(f)).map((f) => {
      const p = path.join(dir, f);
      try { return { p, m: fs.statSync(p).mtimeMs }; } catch { return null; }
    }).filter(Boolean);
  } catch {}
  ents.sort((a, b) => b.m - a.m);
  const out = [], seen = new Set();
  for (const e of ents.slice(0, 150)) {
    let t = '';
    try { t = shell.readShortcutLink(e.p).target; } catch { continue; }
    if (!t || !/^[a-z]:\\/i.test(t) || seen.has(t.toLowerCase())) continue; // disques locaux seulement (jamais de blocage réseau)
    let st; try { st = fs.statSync(t); } catch { continue; }                  // fichier supprimé : ignoré
    seen.add(t.toLowerCase());
    const isDir = st.isDirectory();
    out.push({ file: t, name: path.basename(t) || t, dir: isDir, ext: isDir ? '' : path.extname(t).toLowerCase() });
  }
  const need = [...new Set(out.map((o) => o.ext).filter((x) => x && !assocCache.has(x)))];
  if (need.length) {
    try { const r = await native.call('assoc', { exts: need }); for (const [k, v] of Object.entries(r || {})) assocCache.set(k, exeBase(v)); } catch {}
  }
  for (const o of out) o.handler = o.dir ? 'explorer.exe' : assocCache.get(o.ext) || '';
  recentIdx = { at: Date.now(), list: out };
  return out;
}
const menuIconCache = new Map();
async function menuIcon(file, isDir) {
  const k = isDir ? '<dir>' : path.extname(file).toLowerCase() || file;
  if (!menuIconCache.has(k)) menuIconCache.set(k, app.getFileIcon(file, { size: 'small' }).then((i) => (i.isEmpty() ? undefined : i.resize({ width: 16, height: 16 }))).catch(() => undefined));
  return Promise.race([menuIconCache.get(k), new Promise((r) => setTimeout(r, 400))]);
}
const BROWSERS = { 'chrome.exe': '--incognito', 'msedge.exe': '--inprivate', 'brave.exe': '--incognito', 'vivaldi.exe': '--incognito', 'opera.exe': '--private', 'firefox.exe': '-private-window' };
async function jumpList(item) {
  const exe = exeBase(item.path) || exeBase(item.target);
  const out = [];
  if (!exe) return out;
  const rec = (await recentFiles()).filter((o) => o.handler && o.handler === exe).slice(0, 8);
  if (rec.length) {
    out.push({ label: exe === 'explorer.exe' ? 'Dossiers récents' : 'Récents', enabled: false });
    const icons = await Promise.all(rec.map((o) => menuIcon(o.file, o.dir)));
    rec.forEach((o, i) => out.push({ label: o.name.length > 48 ? o.name.slice(0, 46) + '…' : o.name, toolTip: o.file, icon: icons[i], click: () => shell.openPath(o.file) }));
  }
  const exePath = /\.exe$/i.test(item.target || '') ? item.target : /\.exe$/i.test(item.path || '') ? item.path : '';
  if (BROWSERS[exe] && exePath) {
    if (out.length) out.push({ type: 'separator' });
    out.push({ label: 'Nouvelle fenêtre de navigation privée', click: () => spawn(exePath, [BROWSERS[exe]], { detached: true, stdio: 'ignore' }).on('error', () => {}).unref() });
  }
  return out;
}

// ---------------- Glisser un fichier sur une icône : l'ouvrir avec cette app ----------------
function splitArgs(s) { return (String(s || '').match(/"[^"]*"|\S+/g) || []).map((a) => a.replace(/^"|"$/g, '')); }
ipcMain.handle('apps:openWith', async (_e, it) => {
  const files = (it.files || []).filter((f) => typeof f === 'string' && f);
  if (!files.length) return false;
  let cmd = '', args = [];
  for (const src of [it.lnk, it.target, it.path]) {
    if (!src || cmd) continue;
    if (/\.lnk$/i.test(src)) { try { const s = shell.readShortcutLink(src); if (/\.exe$/i.test(s.target || '')) { cmd = s.target; args = splitArgs(s.args); } } catch {} }
    else if (/\.exe$/i.test(src) && !/\\WindowsApps\\/i.test(src)) cmd = src;
  }
  log('ouvrir avec', cmd || '(app par défaut)', files.length + ' fichier(s)');
  const fallback = () => files.forEach((f) => shell.openPath(f));
  if (!cmd || !fs.existsSync(cmd)) { fallback(); return 'default'; } // app du Store : ouverture par défaut
  // l'Explorateur ouvre les dossiers, pas les fichiers
  if (/\\explorer\.exe$/i.test(cmd)) { files.forEach((f) => (fs.existsSync(f) && fs.statSync(f).isDirectory() ? shell.openPath(f) : shell.showItemInFolder(f))); return true; }
  const p = spawn(cmd, [...args, ...files], { detached: true, stdio: 'ignore', cwd: path.dirname(cmd) });
  p.on('error', (e) => { log('ouvrir avec', e.message); fallback(); });
  p.unref();
  return true;
});
ipcMain.handle('file:info', (_e, files) => (files || []).map((f) => { try { return { path: f, dir: fs.statSync(f).isDirectory() }; } catch { return { path: f, dir: false }; } }));
ipcMain.on('menu:pin', (_e, { id, appIndex }) => {
  menuSender = senderWin(_e);
  const pins = config.pins || [];
  const p = pins.find((x) => x.id === id); if (!p) return;
  const tpl = [];
  if (appIndex != null && p.type === 'folder') {
    const a = p.apps[appIndex]; if (!a) return;
    tpl.push({ label: 'Ouvrir', click: () => launchPath(a.path) });
    if (!/^shell:/i.test(a.path)) tpl.push({ label: 'Ouvrir l\'emplacement', click: () => shell.showItemInFolder(targetOf(a.path) || a.path) });
    tpl.push({ type: 'separator' });
    tpl.push({ label: 'Remettre dans le dock', click: () => folderRemoveApp(id, appIndex) });
  } else if (p.type === 'folder') {
    tpl.push({ label: 'Ouvrir le dossier', click: () => openFolderIn(id) });
    tpl.push({ label: 'Renommer…', click: () => openFolderIn(id + '#rename') });
    tpl.push({ label: 'Couleur', submenu: FOLDER_COLORS.map(([c, l]) => ({ label: l, type: 'radio', checked: (p.color || '') === c, icon: dotIcon(c),
      click: () => setPins((config.pins || []).map((x) => (x.id === id ? { ...x, color: c } : x))) })) });
    tpl.push({ label: 'Tout ouvrir', enabled: p.apps.length > 0, click: () => p.apps.forEach((a) => launchPath(a.path)) });
    tpl.push({ type: 'separator' });
    tpl.push({ label: 'Supprimer le dossier (garder les apps)', click: () => folderDelete(id) });
  } else {
    tpl.push({ label: 'Ouvrir', click: () => launchPath(p.path) });
    if (!/^shell:/i.test(p.path)) tpl.push({ label: 'Ouvrir l\'emplacement', click: () => shell.showItemInFolder(p.path) });
    tpl.push({ type: 'separator' });
    tpl.push({ label: 'Désépingler', click: () => setPins(pins.filter((x) => x.id !== id)) });
  }
  const i = pins.indexOf(p);
  popupMenu(Menu.buildFromTemplate(tpl), senderWin(_e));
});
ipcMain.handle('win:focus', (_e, h) => native.call('focus', { hwnd: h, toggle: true }).then(pollWindows));
ipcMain.handle('win:raise', (_e, h) => native.call('focus', { hwnd: h, toggle: false }).then(pollWindows));
ipcMain.handle('win:peek', (_e, h) => native.call('peek', { hwnd: h }).then(pollWindows));
// Clic sur une icône : réduit l'app si elle est au premier plan, sinon la ramène (décidé côté natif, état réel)
ipcMain.handle('win:toggle', (_e, hwnds) => native.call('toggle-group', { hwnds }).then((r) => { pollWindows(); return r; }));
ipcMain.handle('win:maximize', (_e, h) => native.call('maximize', { hwnd: h }).then(pollWindows));
ipcMain.handle('win:close', (_e, h) => native.call('close', { hwnd: h }).then(() => setTimeout(pollWindows, 400)));
ipcMain.handle('win:minimize', (_e, h) => native.call('minimize', { hwnd: h }).then(pollWindows));

ipcMain.handle('sys:start', () => native.call('key', { vk: 0x5b }));                 // touche Windows
ipcMain.handle('sys:search', () => native.call('combo', { a: 0x5b, b: 0x53 }));      // Win+S
ipcMain.handle('sys:taskview', () => native.call('combo', { a: 0x5b, b: 0x09 }));    // Win+Tab
ipcMain.handle('sys:desktop', () => native.call('combo', { a: 0x5b, b: 0x44 }));     // Win+D
ipcMain.handle('sys:open', (_e, target) => {
  if (/^(https?|ms-settings|mailto|ms-screenclip|ms-clock|ms-taskmanager):/i.test(target)) return shell.openExternal(target);
  if (/^shell:/i.test(target)) return spawn('explorer.exe', [target], { detached: true, stdio: 'ignore' }).unref();
  return shell.openPath(target);
});
ipcMain.handle('sys:quit', () => app.quit());

ipcMain.on('menu:app', async (_e, item) => {
  menuSender = senderWin(_e);
  const tpl = [];
  const sep = () => { if (tpl.length && tpl[tpl.length - 1].type !== 'separator') tpl.push({ type: 'separator' }); };
  // Liste de raccourcis façon Windows : fichiers récents de l'app, puis ses tâches
  try { tpl.push(...await jumpList(item)); } catch (e) { log('récents', e.message); }
  sep();
  const hwnds = item.hwnds || (item.hwnd ? [item.hwnd] : []);
  const pids = [...new Set(item.pids || [])].filter((p) => p && p !== process.pid);
  const store = item.aumid && /ApplicationFrameHost|\\WindowsApps\\/i.test(item.path || '');
  const launch = item.lnk || item.target || (store ? 'shell:AppsFolder\\' + item.aumid : item.path);
  if (launch) tpl.push({ label: hwnds.length ? 'Nouvelle fenêtre' : 'Ouvrir', click: () => launchPath(launch) });
  sep();
  tpl.push(...pinMenuItems(item));
  const loc = item.target || item.path;
  if (loc && !/^shell:/i.test(loc) && !/ApplicationFrameHost/i.test(loc)) { sep(); tpl.push({ label: 'Ouvrir l\'emplacement du fichier', click: () => shell.showItemInFolder(loc) }); }
  if (hwnds.length) {
    sep();
    tpl.push({ label: 'Réduire', click: () => native.call('minimize', { hwnd: item.hwnd || hwnds[0] }) });
    tpl.push({ label: hwnds.length > 1 ? `Fermer les ${hwnds.length} fenêtres` : 'Fermer la fenêtre',
      click: async () => { for (const h of hwnds) await native.call('close', { hwnd: h }).catch(() => {}); setTimeout(pollWindows, 400); } });
    // Forcer l'arrêt : tue le processus (jamais l'explorateur, qui porte aussi le bureau et la barre)
    const isShell = /\\explorer\.exe$/i.test(item.path || '');
    if (pids.length && !isShell) {
      tpl.push({ label: 'Forcer l\'arrêt', click: () => {
        for (const pid of pids) spawn('taskkill.exe', ['/PID', String(pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }).on('error', () => {});
        setTimeout(pollWindows, 600); setTimeout(pollWindows, 1500);
      } });
    }
  }
  if (tpl.length) popupMenu(Menu.buildFromTemplate(tpl), senderWin(_e));
});

// ---------------- Coin système (son, icônes cachées, clavier, réseau, média) ----------------
// Second helper dédié : les appels lents (média, réseau) ne retardent jamais la liste des fenêtres.
const sys = new native.Native('system.ps1');
let trayGen = 0, trayList = [];
sys.onEvent = (m) => { if (m.event === 'tray') refreshTray(); };
async function ensureTray() {
  await sys.start();
  if (trayGen !== sys.gen) { trayGen = sys.gen; await sys.call('tray-start').catch((e) => log('tray', e.message)); }
}
async function refreshTray() {
  try {
    await ensureTray();
    const l = await sys.call('tray');
    // on masque ce qu'AyBar affiche déjà (volume, réseau d'Explorer) et AyBar lui-même
    trayList = l.filter((t) => !(/\\explorer\.exe$/i.test(t.path) && (/%|réseau|network|internet|wi-?fi/i.test(t.tip) || !t.tip)) && t.pid !== process.pid && !/aybar/i.test(t.tip));
    send('tray', trayList);
  } catch (e) { log('tray', e.message); }
}

// État léger sondé chaque seconde par le dock : son, langue, débit réseau
let netPrev = null, netRates = { rx: 0, tx: 0 }, wifiInfo = null, wifiAt = 0;
function wifiDetails() {
  if (Date.now() - wifiAt < 30e3) return;
  wifiAt = Date.now();
  // netsh directement (pas de PowerShell lancé pour ça), sortie en UTF-8 pour les accents
  execFile('cmd.exe', ['/d', '/c', 'chcp 65001>nul & netsh wlan show interfaces'], { windowsHide: true, timeout: 6000 }, (_err, s) => {
    s = String(s || '');
    const g = (re) => { const m = s.match(re); return m ? m[1].trim() : ''; };
    const ssid = g(/^\s*SSID\s*:\s*(.+)$/m);
    wifiInfo = ssid ? { ssid, signal: +g(/^\s*Signal\s*:\s*(\d+)\s*%/m) || 0, band: g(/^\s*(?:Bande|Band)\s*:\s*(.+)$/m), rate: g(/^\s*(?:Débit de réception|Receive rate)[^:]*:\s*(.+)$/m) } : null;
  });
}
ipcMain.handle('sys:status', async () => {
  const [audio, kbd, nets] = await Promise.all([
    sys.call('audio').catch(() => null),
    sys.call('kbd', { excludePid: process.pid }).catch(() => null),
    sys.call('net').catch(() => []),
  ]);
  const up = (nets || []).filter((n) => n.up && n.gw);
  const main = up.find((n) => !n.wifi) || up[0] || null;
  const now = Date.now();
  const tot = up.reduce((a, n) => ({ rx: a.rx + n.rx, tx: a.tx + n.tx }), { rx: 0, tx: 0 });
  if (netPrev && now > netPrev.at) {
    const dt = (now - netPrev.at) / 1000;
    netRates = { rx: Math.max(0, (tot.rx - netPrev.rx) / dt), tx: Math.max(0, (tot.tx - netPrev.tx) / dt) };
  }
  netPrev = { ...tot, at: now };
  if (main && main.wifi) wifiDetails(); else wifiInfo = null;
  return { audio, kbd, net: { main, list: nets, rates: netRates, wifi: main && main.wifi ? wifiInfo : null } };
});
ipcMain.handle('audio:full', () => sys.call('audio-full'));
ipcMain.handle('audio:peaks', () => sys.call('audio-peaks', {}, 1500));
ipcMain.handle('audio:set', (_e, { target, key, vol, mute }) => {
  const a = { vol: vol == null ? -1 : vol, mute: mute == null ? -1 : mute ? 1 : 0 };
  if (target === 'app') return sys.call('audio-app', { key, ...a });
  return sys.call(target === 'mic' ? 'audio-mic' : 'audio-out', a);
});
ipcMain.handle('audio:device', (_e, id) => sys.call('audio-device', { id }));
ipcMain.handle('kbd:set', (_e, hkl) => sys.call('kbd-set', { excludePid: process.pid, hkl: Number(hkl) }));
ipcMain.handle('tray:list', async () => { if (!trayList.length) await refreshTray(); return trayList; });
ipcMain.handle('tray:click', async (_e, { key, button }) => {
  const p = screen.dipToScreenPoint(screen.getCursorScreenPoint());
  const r = await sys.call('tray-click', { key, button, x: Math.round(p.x), y: Math.round(p.y) }).catch((e) => ({ err: String(e) }));
  log('tray-click', button, JSON.stringify(r));
  return r;
});
ipcMain.handle('media:get', () => sys.call('media', {}, 6000).catch(() => null));
ipcMain.handle('media:cmd', (_e, c) => sys.call('media-cmd', { cmd: c }, 6000).catch(() => null));
ipcMain.handle('sys:notifications', () => native.call('combo', { a: 0x5b, b: 0x4e }));   // Win+N
ipcMain.handle('sys:quicksettings', () => native.call('combo', { a: 0x5b, b: 0x41 }));   // Win+A

// Wi-Fi / Bluetooth (radios Windows, comme les réglages rapides)
// ---------- Petits widgets : corbeille, thème, processus ----------
ipcMain.handle('extra:recycle', async () => {
  const s = await psOut("$f=(New-Object -ComObject Shell.Application).Namespace(10); $it=@($f.Items()); $sz=0; foreach($i in $it){ try{ $sz+=[double]$i.Size }catch{} }; '{0}|{1}' -f $it.Count,$sz", 15000);
  const [n, sz] = s.trim().split('|');
  return { count: +n || 0, size: +sz || 0 };
});
ipcMain.handle('extra:recycleEmpty', () => psOut('Clear-RecycleBin -Force -ErrorAction SilentlyContinue', 60000));
const THEME_KEY = 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize';
ipcMain.handle('extra:theme', async () => {
  const s = await psOut(`(Get-ItemProperty '${THEME_KEY}').AppsUseLightTheme`, 8000);
  return { light: s.trim() === '1' };
});
ipcMain.handle('extra:setTheme', (_e, light) => {
  const v = light ? 1 : 0;
  // Explorer ne relit le thème qu'après WM_SETTINGCHANGE « ImmersiveColorSet »
  return psOut(`Set-ItemProperty '${THEME_KEY}' AppsUseLightTheme ${v}; Set-ItemProperty '${THEME_KEY}' SystemUsesLightTheme ${v}
Add-Type -Namespace W -Name U -MemberDefinition '[DllImport("user32.dll",CharSet=CharSet.Unicode)] public static extern System.IntPtr SendMessageTimeout(System.IntPtr h,uint m,System.UIntPtr w,string l,uint f,uint t,out System.UIntPtr r);'
$r=[UIntPtr]::Zero; [void][W.U]::SendMessageTimeout([IntPtr]0xffff,0x1A,[UIntPtr]::Zero,'ImmersiveColorSet',2,3000,[ref]$r)`, 15000);
});
ipcMain.handle('extra:top', async (_e, by) => {
  // deux relevés du temps CPU à 1 s d'intervalle, regroupés par application
  const s = await psOut(`$a=@{}; Get-Process | %{ $a[$_.Id]=$_.CPU }; Start-Sleep -Milliseconds 1000
$n=[Environment]::ProcessorCount; Get-Process | ?{ $_.Id -ne 0 -and $_.ProcessName -ne 'Idle' } | %{ $d=0; if($a.ContainsKey($_.Id) -and $_.CPU){ $d=($_.CPU-$a[$_.Id])/$n*100 }; [pscustomobject]@{n=$_.ProcessName;id=$_.Id;c=$d;m=$_.WorkingSet64;p=$_.Path;t=$_.Description} } | group n | %{ [pscustomobject]@{name=$_.Name;title=($_.Group|?{$_.t}|select -First 1).t;cpu=[math]::Round(($_.Group|measure c -Sum).Sum,1);mem=($_.Group|measure m -Sum).Sum;ids=@($_.Group.id);path=($_.Group|?{$_.p}|select -First 1).p} } | sort ${by === 'mem' ? 'mem,cpu' : 'cpu,mem'} -Descending | select -First 8 | ConvertTo-Json -Compress`, 15000);
  try { const j = JSON.parse(s.trim() || '[]'); return Array.isArray(j) ? j : [j]; } catch { return []; }
});
ipcMain.handle('extra:kill', (_e, ids) => {
  const list = (ids || []).map(Number).filter((n) => n > 4 && n !== process.pid);
  if (!list.length) return false;
  return new Promise((r) => execFile('taskkill', ['/F', '/T', ...list.flatMap((i) => ['/PID', String(i)])], { windowsHide: true }, () => r(true)));
});
ipcMain.handle('extra:clipboard', () => native.call('combo', { a: 0x5b, b: 0x56 }));   // Win+V

const RADIO_PS = `Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null=[Windows.Devices.Radios.Radio,Windows.System.Devices,ContentType=WindowsRuntime]
$g=([System.WindowsRuntimeSystemExtensions].GetMethods()|?{$_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation\`1'})[0]
function A($o,$t){$k=$g.MakeGenericMethod($t).Invoke($null,@($o));$null=$k.Wait(5000);$k.Result}
$null=A ([Windows.Devices.Radios.Radio]::RequestAccessAsync()) ([Windows.Devices.Radios.RadioAccessStatus])
$rs=A ([Windows.Devices.Radios.Radio]::GetRadiosAsync()) ([System.Collections.Generic.IReadOnlyList[Windows.Devices.Radios.Radio]])`;
ipcMain.handle('radio:get', async () => {
  const s = await psOut(RADIO_PS + "\n$rs|%{ '{0}|{1}' -f $_.Kind,$_.State }", 12000);
  const out = {};
  for (const l of s.split(/\r?\n/)) { const [k, st] = l.trim().split('|'); if (k && st) out[k.toLowerCase()] = st === 'On'; }
  return out;
});
ipcMain.handle('radio:set', async (_e, { kind, on }) => {
  const k = kind === 'bluetooth' ? 'Bluetooth' : 'WiFi';
  await psOut(RADIO_PS + `\n$rs|?{$_.Kind -eq '${k}'}|%{ $null=A ($_.SetStateAsync('${on ? 'On' : 'Off'}')) ([Windows.Devices.Radios.RadioAccessStatus]) }`, 12000);
  return true;
});

// ---------------- Tray ----------------
function createTray() {
  const img = nativeImage.createFromPath(path.join(__dirname, '..', '..', 'assets', 'tray.png'));
  tray = new Tray(img.isEmpty() ? nativeImage.createEmpty() : img);
  tray.setToolTip('AyBar');
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Recharger le dock', click: () => { if (win) win.reload(); for (const d of secondary.values()) if (!d.win.isDestroyed()) d.win.reload(); } },
    { label: 'Rechercher des mises à jour', visible: app.isPackaged && UPDATES_ON, click: () => updater && updater.checkForUpdates().catch(() => {}) },
    { label: 'Outils de développement', visible: !app.isPackaged, click: () => win && win.webContents.openDevTools({ mode: 'detach' }) },
    { type: 'separator' },
    { label: 'Quitter AyBar (restaure la barre Windows)', click: () => app.quit() },
  ]));
}

// ---------------- Mises à jour automatiques (version installée seulement) ----------------
// Publiées sur GitHub Releases : téléchargées en arrière-plan (jamais pendant un jeu), installées en un clic
// depuis la barre, ou toutes seules à la fermeture d'AyBar. Les réglages et données restent dans %APPDATA%\aybar.
let updater = null;
const UPDATES_ON = (() => { try { return !!require('../../package.json').aybarUpdates; } catch { return false; } })();
let updateState = { status: 'idle', version: null, progress: 0, error: '', current: app.getVersion(), packaged: app.isPackaged };
function setUpdate(patch) { updateState = { ...updateState, ...patch }; send('update', updateState); }
function initUpdater() {
  if (!app.isPackaged) return;
  // mises à jour coupées tant qu'aucun dépôt de publication n'existe ("aybarUpdates": true dans package.json pour les activer)
  if (!UPDATES_ON) return setUpdate({ status: 'off' });
  try { ({ autoUpdater: updater } = require('electron-updater')); } catch (e) { return log('mises à jour indisponibles', e.message); }
  updater.autoDownload = true;
  updater.autoInstallOnAppQuit = false; // fait à la main dans before-quit (AyBar quitte avec app.exit)
  updater.logger = { info: () => {}, warn: (m) => log('maj', m), error: (m) => log('maj erreur', String(m).slice(0, 300)), debug: () => {} };
  updater.on('checking-for-update', () => setUpdate({ status: 'checking', error: '' }));
  updater.on('update-not-available', () => setUpdate({ status: 'latest', checkedAt: Date.now() }));
  updater.on('update-available', (i) => { log('mise à jour disponible', i.version); setUpdate({ status: 'downloading', version: i.version, progress: 0 }); });
  updater.on('download-progress', (p) => setUpdate({ status: 'downloading', progress: Math.round(p.percent || 0) }));
  updater.on('update-downloaded', (i) => {
    log('mise à jour prête', i.version);
    setUpdate({ status: 'ready', version: i.version, progress: 100, notes: typeof i.releaseNotes === 'string' ? i.releaseNotes.replace(/<[^>]+>/g, '').trim().slice(0, 600) : '' });
    try { new Notification({ title: `AyBar ${i.version} est prête`, body: 'Clique sur Réglages → Mettre à jour, ou elle s\'installera à la prochaine fermeture.', silent: true }).show(); } catch {}
  });
  updater.on('error', (e) => setUpdate({ status: 'error', error: /404|net::|ENOTFOUND|ETIMEDOUT|ECONN/i.test(String(e && e.message)) ? 'Hors ligne ou serveur injoignable' : 'Échec de la vérification' }));
  const check = () => { if (!sleeping && updateState.status !== 'ready' && updateState.status !== 'downloading') updater.checkForUpdates().catch(() => {}); };
  setTimeout(check, 30e3);
  timers.push(setInterval(check, 4 * 3600e3));
}
let installing = false;
function installUpdate() {
  if (!updater || updateState.status !== 'ready') return false;
  installing = true;
  app.quit(); // before-quit restaure la barre Windows puis lance l'installation (silencieuse, AyBar relancée)
  return true;
}
ipcMain.handle('update:get', () => updateState);
ipcMain.handle('update:check', () => { if (!updater) return updateState; updater.checkForUpdates().catch(() => {}); return updateState; });
ipcMain.handle('update:install', () => installUpdate());

// ---------------- Cycle de vie ----------------
let timers = [];
app.whenReady().then(async () => {
  try { fs.writeFileSync(logFile(), ''); } catch {}
  log('démarrage', process.versions.electron);
  loadConfig();
  loadClaudeCache();
  // hôte natif léger (compilé une fois, puis en cache) ; désactivable avec AYBAR_POWERSHELL=1
  if (!process.env.AYBAR_POWERSHELL) {
    native.Native.gate = Promise.race([buildNative(path.join(app.getPath('userData'), 'bin'), log), new Promise((r) => setTimeout(() => r(null), 45000))])
      .then((exe) => { native.Native.exe = exe; log(exe ? 'hôte natif : ' + path.basename(exe) : 'hôte PowerShell'); });
  }
  readSysTheme();
  nativeTheme.on('updated', readSysTheme);
  setInterval(readSysTheme, 20e3);
  createWindow();
  createTray();
  screen.on('display-metrics-changed', syncDocks);
  screen.on('display-added', syncDocks);
  screen.on('display-removed', syncDocks);

  try { await native.start(); } catch (e) { console.error(e); }
  shellHookInit();
  syncDocks();
  taskbar.apply(config.taskbarMode).catch(console.error);
  pollWindows();
  timers.push(setInterval(pollWindows, 1000));
  timers.push(setInterval(checkFullscreen, 1200));
  timers.push(setInterval(watchDockHover, 80));
  timers.push(setInterval(checkMaximized, 250));
  if (config.autoHide) setTimeout(syncAway, 1500); // masquage automatique gardé d'une session à l'autre
  try { if (!globalShortcut.register('Control+Alt+B', toggleAutoHide)) log('raccourci Ctrl+Alt+B déjà pris'); } catch (e) { log('raccourci', e.message); }
  setTimeout(() => recentFiles().catch(() => {}), 4000);
  setTimeout(() => refreshTray(), 1500);
  // Session verrouillée / mise en veille : rien à afficher
  powerMonitor.on('lock-screen', () => { locked = true; updateSleep(); });
  powerMonitor.on('unlock-screen', () => { locked = false; updateSleep(); });
  powerMonitor.on('suspend', () => { locked = true; updateSleep(); });
  powerMonitor.on('resume', () => { locked = false; updateSleep(); });
  // secteur / batterie : le mode économie « auto » suit
  applyEco();
  powerMonitor.on('on-battery', applyEco);
  powerMonitor.on('on-ac', applyEco);
  // Les helpers ne passent jamais devant un jeu ; mémoire de démarrage rendue au système
  setTimeout(() => { setPrio(helperPids(), PRIO.PRIORITY_BELOW_NORMAL); trimMemory(); }, 20e3);
  timers.push(setInterval(() => { setPrio(helperPids(), PRIO.PRIORITY_BELOW_NORMAL); if (!panelOpen) trimMemory(); }, 10 * 60e3));
  // Version installée : lancée avec Windows dès la 1re fois (désactivable dans les réglages), puis réaffirmé à chaque
  // démarrage (une réinstallation ou un déplacement de l'app ne doit pas le perdre)
  if (app.isPackaged) {
    if (!config.installedOnce) { config.installedOnce = true; config.launchAtLogin = true; saveConfig(); send('config', config); }
    try { app.setLoginItemSettings({ openAtLogin: !!config.launchAtLogin }); } catch {}
  }
  initUpdater();
});

let quitting = false;
app.on('before-quit', async (e) => {
  if (quitting) return;
  e.preventDefault();
  quitting = true;
  timers.forEach(clearInterval);
  clearInterval(edgeTimer);
  try { globalShortcut.unregisterAll(); } catch {}
  await Promise.race([appbarRemove(), new Promise((r) => setTimeout(r, 1500))]);
  for (const d of secondary.values()) if (d.appbar) await Promise.race([native.call('appbar-remove', { hwnd: d.hwnd }).catch(() => {}), new Promise((r) => setTimeout(r, 800))]);
  await Promise.race([taskbar.restore(), new Promise((r) => setTimeout(r, 4000))]);
  native.stop();
  sys.stop();
  // mise à jour téléchargée : installation silencieuse maintenant (AyBar relancée si demandé depuis la barre)
  if (updater && updateState.status === 'ready') {
    try { updater.quitAndInstall(true, installing); return; } catch (e) { log('installation maj', e.message); }
  }
  app.exit(0);
});
app.on('window-all-closed', () => app.quit());

// Filets de sécurité : on restaure toujours la barre Windows.
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => app.quit());
process.on('uncaughtException', (err) => { log('uncaught', err); });
