'use strict';
// Mini WhatsApp : WhatsApp Web dans une petite fenêtre au-dessus du dock, ouverte et cachée par la tuile.
// Chargée au premier clic seulement, puis gardée cachée (les messages et leurs notifications continuent d'arriver).
// Sécurité : session à part (persist:whatsapp, rien de partagé avec AyBar), bac à sable, sans préchargement ni Node ;
// la page ne peut pas quitter web.whatsapp.com (les liens s'ouvrent dans le navigateur) ; permissions : notifications,
// micro (messages vocaux) et presse-papiers seulement.
const { BrowserWindow, ipcMain, screen, session, shell } = require('electron');
const { log } = require('../../core/log');
const dock = require('../../dock/windows');

const URL = 'https://web.whatsapp.com/';
const W = 440, H = 680, GAP = 8;
const ALLOWED = new Set(['notifications', 'media', 'clipboard-sanitized-write', 'clipboard-read', 'fullscreen']);
// WhatsApp Web refuse les navigateurs qu'il ne reconnaît pas : il voit un Chrome normal, de la même version qu'Electron
const UA = `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${process.versions.chrome} Safari/537.36`;

let win = null, state = { loaded: false, shown: false, unread: 0 };
const push = (o) => { state = { ...state, ...o }; dock.send('wa', state); };
const ours = (u) => { try { return new globalThis.URL(u).origin === 'https://web.whatsapp.com'; } catch { return false; } };
const external = (u) => { if (/^https?:\/\//i.test(u)) shell.openExternal(u); };

function create() {
  const ses = session.fromPartition('persist:whatsapp');
  ses.setUserAgent(UA);
  ses.setPermissionRequestHandler((_wc, perm, cb) => cb(ALLOWED.has(perm)));
  ses.setPermissionCheckHandler((_wc, perm) => ALLOWED.has(perm));
  win = new BrowserWindow({
    width: W, height: H, show: false, frame: false, resizable: true, minWidth: 360, minHeight: 480,
    skipTaskbar: true, minimizable: false, maximizable: false, fullscreenable: false, backgroundColor: '#111b21', roundedCorners: true,
    title: 'WhatsApp',
    webPreferences: { session: ses, sandbox: true, contextIsolation: true, nodeIntegration: false, webviewTag: false, spellcheck: true },
  });
  const wc = win.webContents;
  wc.setWindowOpenHandler(({ url }) => { external(url); return { action: 'deny' }; });
  wc.on('will-navigate', (e, url) => { if (!ours(url)) { e.preventDefault(); external(url); } });
  wc.on('will-redirect', (e, url) => { if (!ours(url)) e.preventDefault(); });
  // « (3) WhatsApp » : le nombre de discussions non lues, pour la pastille de la tuile
  win.on('page-title-updated', (_e, t) => { const m = /^\((\d+)\)/.exec(t); push({ unread: m ? +m[1] : 0 }); });
  wc.on('render-process-gone', (_e, d) => { log('whatsapp render-process-gone', d.reason); if (win && !win.isDestroyed()) win.destroy(); });
  win.on('show', () => push({ shown: true }));
  win.on('hide', () => push({ shown: false }));
  win.on('closed', () => { win = null; push({ loaded: false, shown: false, unread: 0 }); });
  win.loadURL(URL).catch((e) => log('whatsapp', e.message));
  push({ loaded: true });
}

// au-dessus de la tuile cliquée (x : centre de la tuile, en pixels d'écran), dans la zone de travail de son écran
function place(x) {
  const pt = Number.isFinite(x) ? { x: Math.round(x), y: screen.getCursorScreenPoint().y } : screen.getCursorScreenPoint();
  const wa = screen.getDisplayNearestPoint(pt).workArea;
  const [w, h] = win.getSize();
  win.setBounds({ x: Math.max(wa.x + GAP, Math.min(pt.x - Math.round(w / 2), wa.x + wa.width - w - GAP)),
    y: Math.max(wa.y + GAP, wa.y + wa.height - h - GAP), width: w, height: Math.min(h, wa.height - 2 * GAP) });
}
function hide() { if (win && win.isVisible()) win.hide(); }

// clic sur la tuile : ouvre ; déjà devant : cache ; ouverte mais derrière une autre fenêtre : la ramène
ipcMain.handle('wa:toggle', (_e, x) => {
  if (!win) create();
  if (win.isVisible() && win.isFocused()) return hide();
  if (!win.isVisible()) place(x);
  win.show();
  win.focus();
});
ipcMain.handle('wa:get', () => state);
// fermer pour de bon : libère la mémoire, plus de notifications
ipcMain.handle('wa:quit', () => { if (win) win.destroy(); });
// se déconnecter : efface la session de ce PC (il faudra rescanner le QR code)
ipcMain.handle('wa:logout', async () => {
  if (win) win.destroy();
  await session.fromPartition('persist:whatsapp').clearStorageData();
  log('whatsapp : session effacée');
});
