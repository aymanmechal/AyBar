const { app, BrowserWindow, ipcMain, screen, shell, Menu, Tray, nativeImage } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');
const native = require('./native');
const taskbar = require('./taskbar');

app.setAppUserModelId('AyBar');
if (!app.requestSingleInstanceLock()) { app.quit(); process.exit(0); }

// Journal simple dans %APPDATA%/aybar/aybar.log
const logFile = () => path.join(app.getPath('userData'), 'aybar.log');
function log(...a) {
  const line = `[${new Date().toISOString()}] ${a.map((x) => (x instanceof Error ? x.stack : typeof x === 'object' ? JSON.stringify(x) : x)).join(' ')}\n`;
  try { fs.appendFileSync(logFile(), line); } catch {}
}
console.error = (...a) => log('ERR', ...a);

const WIN_HEIGHT = 620; // dock + espace pour les panneaux (zones vides = clic traversant)

// ---------------- Configuration ----------------
const DEFAULT_CONFIG = {
  position: 'bottom',          // 'bottom' | 'top'
  layout: 'pill',              // 'pill' | 'full'
  style: 'glass',              // 'glass' | 'midnight' | 'white' | 'black'
  taskbarMode: 'hide',         // 'hide' | 'autohide' | 'off'
  hideOnFullscreen: true,
  launchAtLogin: false,
  city: '',                    // vide = localisation automatique (IP)
  widgets: ['start', 'search', 'apps', 'weather', 'cpu', 'ram', 'storage', 'battery', 'pomodoro', 'todos', 'notes', 'clock', 'settings'],
};
const configPath = () => path.join(app.getPath('userData'), 'config.json');
let config = { ...DEFAULT_CONFIG };
function loadConfig() {
  try { config = { ...DEFAULT_CONFIG, ...JSON.parse(fs.readFileSync(configPath(), 'utf8')) }; } catch {}
}
function saveConfig() {
  fs.mkdirSync(path.dirname(configPath()), { recursive: true });
  fs.writeFileSync(configPath(), JSON.stringify(config, null, 2));
}

// ---------------- Fenêtre du dock ----------------
let win = null;
let tray = null;

function placeWindow() {
  if (!win) return;
  const { bounds } = screen.getPrimaryDisplay();
  const y = config.position === 'top' ? bounds.y : bounds.y + bounds.height - WIN_HEIGHT;
  win.setBounds({ x: bounds.x, y, width: bounds.width, height: WIN_HEIGHT });
}

function createWindow() {
  win = new BrowserWindow({
    width: 800, height: WIN_HEIGHT,
    frame: false, transparent: true, resizable: false, movable: false,
    minimizable: false, maximizable: false, fullscreenable: false,
    skipTaskbar: true, alwaysOnTop: true, hasShadow: false,
    focusable: false, show: false,
    backgroundColor: '#00000000',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true, nodeIntegration: false, backgroundThrottling: false,
    },
  });
  win.setAlwaysOnTop(true, 'screen-saver');
  win.setIgnoreMouseEvents(true, { forward: true });
  placeWindow();
  win.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
  win.once('ready-to-show', () => win.showInactive());
  if (process.env.AYBAR_SNAPSHOT) {
    // Mode test : capture du rendu du dock dans un fichier PNG
    win.webContents.once('did-finish-load', () => setTimeout(async () => {
      const panel = process.env.AYBAR_SNAPSHOT_PANEL;
      if (panel) {
        await win.webContents.executeJavaScript(`AY.togglePanel('${panel.replace(/\W/g, '')}', document.querySelector('.w-${panel.replace(/\W/g, '')}'))`);
        await new Promise((r) => setTimeout(r, 1500));
      }
      const img = await win.webContents.capturePage();
      fs.writeFileSync(process.env.AYBAR_SNAPSHOT, img.toPNG());
      log('snapshot', process.env.AYBAR_SNAPSHOT);
    }, Number(process.env.AYBAR_SNAPSHOT_DELAY || 5000)));
  }
  win.webContents.on('console-message', (e) => { if (e.level !== 'info' && e.level !== 'debug') log('renderer', e.level, e.message, e.sourceId + ':' + e.lineNumber); });
  win.webContents.on('render-process-gone', (_e, d) => log('render-process-gone', d));
  if (process.argv.includes('--dev')) win.webContents.openDevTools({ mode: 'detach' });
}

function send(channel, data) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, data);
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

async function diskInfo() {
  const drives = [];
  for (const letter of 'CDEFGH') {
    try {
      const s = await fs.promises.statfs(`${letter}:\\`);
      const total = s.blocks * s.bsize;
      if (total > 0) drives.push({ letter, total, free: s.bavail * s.bsize });
    } catch {}
  }
  return drives;
}

// ---------------- Applications ----------------
const iconCache = new Map();
async function iconFor(p) {
  if (!p) return null;
  if (iconCache.has(p)) return iconCache.get(p);
  let url = null;
  try { url = (await app.getFileIcon(p, { size: 'large' })).toDataURL(); } catch {}
  iconCache.set(p, url);
  return url;
}

function pinnedDir() {
  return path.join(process.env.APPDATA || '', 'Microsoft', 'Internet Explorer', 'Quick Launch', 'User Pinned', 'TaskBar');
}

async function pinnedApps() {
  let files = [];
  try { files = fs.readdirSync(pinnedDir()).filter((f) => f.toLowerCase().endsWith('.lnk')); } catch {}
  const apps = [];
  for (const f of files) {
    const lnk = path.join(pinnedDir(), f);
    let target = '';
    try { target = shell.readShortcutLink(lnk).target || ''; } catch {}
    apps.push({
      name: f.replace(/\.lnk$/i, ''),
      lnk,
      target,
      icon: (await iconFor(target && fs.existsSync(target) ? target : lnk)) || (await iconFor(lnk)),
    });
  }
  return apps;
}

let lastWindowsJson = '';
async function pollWindows() {
  try {
    const list = await native.call('windows', { excludePid: process.pid });
    for (const w of list) w.icon = await iconFor(w.path);
    const json = JSON.stringify(list);
    if (json !== lastWindowsJson) { lastWindowsJson = json; send('windows', list); }
  } catch (e) { /* helper occupé */ }
}

let hiddenForFullscreen = false;
async function pollFullscreen() {
  if (!win || !config.hideOnFullscreen) return;
  try {
    const fs = await native.call('fullscreen', { excludePid: process.pid });
    if (fs && !hiddenForFullscreen) { hiddenForFullscreen = true; win.hide(); log('plein écran détecté : dock masqué —', fs); }
    else if (!fs && hiddenForFullscreen) { hiddenForFullscreen = false; win.showInactive(); }
  } catch {}
}

// ---------------- IPC ----------------
ipcMain.handle('config:get', () => config);
ipcMain.handle('config:set', async (_e, patch) => {
  const prev = { ...config };
  config = { ...config, ...patch };
  saveConfig();
  if (patch.position && patch.position !== prev.position) placeWindow();
  if (patch.taskbarMode && patch.taskbarMode !== prev.taskbarMode) await taskbar.apply(config.taskbarMode).catch(console.error);
  if ('launchAtLogin' in patch) app.setLoginItemSettings({ openAtLogin: !!config.launchAtLogin });
  send('config', config);
  return config;
});

ipcMain.on('mouse:interactive', (_e, on) => {
  if (win) win.setIgnoreMouseEvents(!on, { forward: true });
});
ipcMain.on('window:focusable', (_e, on) => {
  if (!win) return;
  win.setFocusable(!!on);
  if (on) win.focus();
});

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
ipcMain.handle('apps:launch', (_e, p) => shell.openPath(p));
ipcMain.handle('win:focus', (_e, hwnd) => native.call('focus', { hwnd, toggle: true }).then(pollWindows));
ipcMain.handle('win:close', (_e, hwnd) => native.call('close', { hwnd }).then(() => setTimeout(pollWindows, 400)));
ipcMain.handle('win:minimize', (_e, hwnd) => native.call('minimize', { hwnd }).then(pollWindows));

ipcMain.handle('sys:start', () => native.call('key', { vk: 0x5b }));                 // touche Windows
ipcMain.handle('sys:search', () => native.call('combo', { a: 0x5b, b: 0x53 }));      // Win+S
ipcMain.handle('sys:taskview', () => native.call('combo', { a: 0x5b, b: 0x09 }));    // Win+Tab
ipcMain.handle('sys:desktop', () => native.call('combo', { a: 0x5b, b: 0x44 }));     // Win+D
ipcMain.handle('sys:open', (_e, target) => {
  if (/^(https?|ms-settings|mailto):/i.test(target)) return shell.openExternal(target);
  return shell.openPath(target);
});
ipcMain.handle('sys:quit', () => app.quit());

ipcMain.on('menu:app', (_e, item) => {
  const tpl = [];
  if (item.lnk || item.target) tpl.push({ label: 'Nouvelle fenêtre', click: () => shell.openPath(item.lnk || item.target) });
  if (item.hwnd) {
    tpl.push({ label: 'Réduire', click: () => native.call('minimize', { hwnd: item.hwnd }) });
    tpl.push({ label: 'Fermer la fenêtre', click: () => native.call('close', { hwnd: item.hwnd }).then(() => setTimeout(pollWindows, 400)) });
  }
  if (item.path) tpl.push({ label: 'Ouvrir l\'emplacement', click: () => shell.showItemInFolder(item.path) });
  if (tpl.length) Menu.buildFromTemplate(tpl).popup({ window: win });
});

// ---------------- Tray ----------------
function createTray() {
  const img = nativeImage.createFromPath(path.join(__dirname, '..', '..', 'assets', 'tray.png'));
  tray = new Tray(img.isEmpty() ? nativeImage.createEmpty() : img);
  tray.setToolTip('AyBar');
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Recharger le dock', click: () => win && win.reload() },
    { label: 'Outils de développement', click: () => win && win.webContents.openDevTools({ mode: 'detach' }) },
    { type: 'separator' },
    { label: 'Quitter AyBar (restaure la barre Windows)', click: () => app.quit() },
  ]));
}

// ---------------- Cycle de vie ----------------
let timers = [];
app.whenReady().then(async () => {
  try { fs.writeFileSync(logFile(), ''); } catch {}
  log('démarrage', process.versions.electron);
  loadConfig();
  createWindow();
  createTray();
  screen.on('display-metrics-changed', placeWindow);
  screen.on('display-added', placeWindow);
  screen.on('display-removed', placeWindow);

  try { await native.start(); } catch (e) { console.error(e); }
  taskbar.apply(config.taskbarMode).catch(console.error);
  pollWindows();
  timers.push(setInterval(pollWindows, 1000));
  timers.push(setInterval(pollFullscreen, 1500));
});

let quitting = false;
app.on('before-quit', async (e) => {
  if (quitting) return;
  e.preventDefault();
  quitting = true;
  timers.forEach(clearInterval);
  await Promise.race([taskbar.restore(), new Promise((r) => setTimeout(r, 4000))]);
  native.stop();
  app.exit(0);
});
app.on('window-all-closed', () => app.quit());

// Filets de sécurité : on restaure toujours la barre Windows.
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => app.quit());
process.on('uncaughtException', (err) => { log('uncaught', err); });
