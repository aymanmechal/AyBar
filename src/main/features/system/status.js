'use strict';
const { ipcMain, screen, desktopCapturer } = require('electron');
const proc = require('../../core/proc');
const { log } = require('../../core/log');
const native = require('../../platform/native');
const dock = require('../../dock/windows');
const S = require('../../core/state');
const bus = require('../../core/bus');
const pins = require('../apps/pins');

// ---------------- Coin système (son, icônes cachées, clavier, réseau, média) ----------------
// Second helper dédié : les appels lents (média, réseau) ne retardent jamais la liste des fenêtres.
const sys = native.sys;
let trayGen = 0, trayList = [];
sys.onEvent = (m) => {
  if (m.event === 'tray') refreshTray();
  if (m.event === 'media-preview') native.call('focus', { hwnd: m.hwnd, toggle: false }).catch(() => {}); // clic sur l'aperçu en direct
};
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
    dock.send('tray', trayList);
  } catch (e) { log('tray', e.message); }
}

// État léger sondé chaque seconde par le dock : son, langue, débit réseau
let netPrev = null, netRates = { rx: 0, tx: 0 }, wifiInfo = null, wifiAt = 0;
function wifiDetails() {
  if (Date.now() - wifiAt < (S.panelOpen ? 30e3 : 300e3)) return; // netsh : toutes les 5 min, 30 s panneau ouvert
  wifiAt = Date.now();
  // netsh directement (pas de PowerShell lancé pour ça), sortie en UTF-8 pour les accents
  proc.run('cmd.exe', ['/d', '/c', 'chcp 65001>nul & netsh wlan show interfaces'], 6000).then(({ out }) => {
    const s = out;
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
// ---------------- Média : sessions de lecture, app source et sa fenêtre ----------------
const BROWSERS = /^(chrome|msedge|firefox|opera|brave|vivaldi|arc)$/;
// Fenêtre de l'app qui joue : même app (exe, AUMID, paquet du Store) et/ou titre qui contient le titre du média
function mediaWindow(s) {
  const app = s.app.toLowerCase().replace(/\.exe$/, '');
  const pkg = app.includes('!') ? app.split('!')[0].split('_')[0] : '';
  const exe = (s.exe || '').toLowerCase();
  const title = (s.title || '').toLowerCase();
  let best = null, score = 0;
  for (const w of S.windows) {
    const p = (w.path || '').toLowerCase(), id = (w.aumid || '').toLowerCase();
    const same = (exe && p === exe) || p.endsWith('\\' + app + '.exe') || (id && (id === app || id.startsWith(app + '.'))) || (pkg && p.includes('\\windowsapps\\' + pkg + '_'));
    const n = (same ? 1 : 0) + (title.length > 2 && (w.title || '').toLowerCase().includes(title) ? 2 : 0);
    if (n > score || (n === score && n && best.minimized && !w.minimized)) { best = w; score = n; }
  }
  return best;
}
ipcMain.handle('media:get', async () => {
  const r = await sys.call('media', {}, 6000).catch(() => null);
  if (!r || !Array.isArray(r.sessions)) return null;
  for (const s of r.sessions) {
    const w = mediaWindow(s);
    const exe = s.exe || (w && w.path) || '';
    s.exe = exe; // aussi pour retrouver la session audio de l'app (volume, muet)
    s.hwnd = w ? w.hwnd : 0;
    s.winTitle = w ? w.title : '';
    s.browser = BROWSERS.test(exe.split(/[\\/]/).pop().replace(/\.exe$/i, '').toLowerCase() || s.app.toLowerCase());
    s.icon = w && w.icon ? w.icon : await pins.iconFor(s.exe || (s.app.includes('!') ? 'shell:AppsFolder\\' + s.app : ''));
  }
  return r;
});
ipcMain.handle('media:cmd', (_e, { cmd, id, pos }) => sys.call('media-cmd', { cmd, id: id || '', pos: Number(pos) || 0 }, 6000).catch(() => null));
// Image fixe de la fenêtre qui joue (pas de pochette, ou aperçu en direct impossible) : capture d'Electron en JPEG.
// Fenêtre réduite : rien (Windows ne la dessine plus), le rendu garde la dernière image.
ipcMain.handle('media:shot', async (_e, { hwnd, w }) => {
  const win = S.windows.find((x) => x.hwnd === hwnd);
  if (!hwnd || (win && win.minimized)) return null;
  const width = Math.max(160, Math.min(960, Math.round(w) || 480));
  try {
    const l = await desktopCapturer.getSources({ types: ['window'], thumbnailSize: { width, height: Math.round(width * 9 / 16) }, fetchWindowIcons: false });
    const s = l.find((x) => x.id.split(':')[1] === String(hwnd));
    return s && !s.thumbnail.isEmpty() ? 'data:image/jpeg;base64,' + s.thumbnail.toJPEG(82).toString('base64') : null;
  } catch (e) { log('media-shot', e.message); return null; }
});
// Aperçu en direct (miniature DWM) posé sur la zone vidéo du panneau : rectangle en px CSS de la fenêtre du dock
let previewOn = false;
ipcMain.handle('media:preview', (e, a) => {
  previewOn = !!(a && a.hwnd);
  if (!previewOn) return sys.call('media-preview', { hwnd: 0 }).catch(() => null);
  const win = dock.senderWin(e);
  const b = win.getContentBounds();
  const dip = { x: b.x + a.x, y: b.y + a.y, width: a.w, height: a.h };
  const r = process.platform === 'win32' ? screen.dipToScreenRect(win, dip) : dip;
  const k = r.width / Math.max(1, a.w);
  return sys.call('media-preview', { hwnd: a.hwnd, x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), r: Math.round((a.r || 0) * k) }).catch(() => null);
});
// dock rechargé sans avoir fermé son panneau : l'aperçu ne doit pas rester à l'écran
bus.on('dock:loaded', () => { if (previewOn) { previewOn = false; sys.call('media-preview', { hwnd: 0 }).catch(() => {}); } });
ipcMain.handle('sys:notifications', () => native.call('combo', { a: 0x5b, b: 0x4e }));   // Win+N
ipcMain.handle('sys:quicksettings', () => native.call('combo', { a: 0x5b, b: 0x41 }));   // Win+A

Object.assign(module.exports, { refreshTray });
