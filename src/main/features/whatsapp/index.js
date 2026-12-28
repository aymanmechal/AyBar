'use strict';
// Mini WhatsApp : WhatsApp Web dans une fenêtre au-dessus du dock, ouverte et cachée par la tuile.
// Deux vues dans une fenêtre sans cadre : la barre d'AyBar en haut (wa.html : glisser, épingler, cacher) et la page.
// WhatsApp Web demande 748 px de large, sinon il défile de côté : la page est réduite (zoom) pour toujours les avoir.
// Chargée au premier clic seulement, puis gardée cachée (les messages et leurs notifications continuent d'arriver).
// Sécurité : session à part (persist:whatsapp, rien de partagé avec AyBar), bac à sable, sans préchargement ni Node ;
// la page ne peut pas quitter web.whatsapp.com (les liens s'ouvrent dans le navigateur) ; permissions : notifications,
// micro (messages vocaux) et presse-papiers seulement.
const { BaseWindow, WebContentsView, ipcMain, screen, session, shell } = require('electron');
const paths = require('../../core/paths');
const { log } = require('../../core/log');
const cfg = require('../../core/config');
const { config } = cfg;
const dock = require('../../dock/windows');
const theme = require('../../dock/theme');
const lueur = require('../lueur');

// Notifications de WhatsApp Web : Windows les montre au nom d'AyBar. La page signale chacune (console) pour que Lueur
// les fasse respirer en vert WhatsApp, comme l'appli WhatsApp, et non dans la couleur d'AyBar.
const WA_APP = '5319275A.WhatsAppDesktop_cv1g1gvanyjgm!App'; // identifiant Windows de l'appli WhatsApp (sa règle dans Lueur)
const MARK = 'aybar:wa-notif';
const SPY = `(() => {
  if (window.__ayNotif || !window.Notification) return;
  window.__ayNotif = true;
  const N = window.Notification, say = () => console.debug('${MARK}');
  window.Notification = class extends N { constructor(t, o) { say(); super(t, o); } };
  const sw = window.ServiceWorkerRegistration && ServiceWorkerRegistration.prototype, show = sw && sw.showNotification;
  if (show) sw.showNotification = function (...a) { say(); return show.apply(this, a); };
})()`;

const URL = 'https://web.whatsapp.com/';
const W = 640, H = 740, BAR = 40, GAP = 8, NEED = 780; // NEED : largeur de page voulue par WhatsApp, plus une marge
const ALLOWED = new Set(['notifications', 'media', 'clipboard-sanitized-write', 'clipboard-read', 'fullscreen']);
// WhatsApp Web refuse les navigateurs qu'il ne reconnaît pas : il voit un Chrome normal, de la même version qu'Electron
const UA = `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${process.versions.chrome} Safari/537.36`;

let win = null, bar = null, page = null, placed = false;
let state = { loaded: false, shown: false, unread: 0, pinned: false };
function push(o) {
  state = { ...state, ...o };
  dock.send('wa', state);
  if (bar && !bar.webContents.isDestroyed()) bar.webContents.send('wa', { ...state, theme: { style: config.style, scheme: theme.scheme(), accent: cfg.accent() } });
}
const ours = (u) => { try { return new globalThis.URL(u).origin === 'https://web.whatsapp.com'; } catch { return false; } };
const external = (u) => { if (/^https?:\/\//i.test(u)) shell.openExternal(u); };

function layout() {
  const [w, h] = win.getContentSize();
  bar.setBounds({ x: 0, y: 0, width: w, height: BAR });
  page.setBounds({ x: 0, y: BAR, width: w, height: Math.max(0, h - BAR) });
  page.webContents.setZoomFactor(Math.min(1, w / NEED));
}

function create() {
  const ses = session.fromPartition('persist:whatsapp');
  ses.setUserAgent(UA);
  ses.setPermissionRequestHandler((_wc, perm, cb) => cb(ALLOWED.has(perm)));
  ses.setPermissionCheckHandler((_wc, perm) => ALLOWED.has(perm));
  win = new BaseWindow({
    width: W, height: H, show: false, frame: false, resizable: true, minWidth: 520, minHeight: 480,
    skipTaskbar: true, minimizable: false, maximizable: false, fullscreenable: false, backgroundColor: '#111b21', title: 'WhatsApp',
  });
  bar = new WebContentsView({ webPreferences: { preload: paths.PRELOAD, contextIsolation: true, nodeIntegration: false, spellcheck: false } });
  page = new WebContentsView({ webPreferences: { session: ses, sandbox: true, contextIsolation: true, nodeIntegration: false, spellcheck: true } });
  win.contentView.addChildView(page);
  win.contentView.addChildView(bar);
  bar.webContents.loadFile(paths.WA_HTML);
  bar.webContents.on('did-finish-load', () => push({}));
  const wc = page.webContents;
  wc.setWindowOpenHandler(({ url }) => { external(url); return { action: 'deny' }; });
  wc.on('will-navigate', (e, url) => { if (!ours(url)) { e.preventDefault(); external(url); } });
  wc.on('will-redirect', (e, url) => { if (!ours(url)) e.preventDefault(); });
  // « (3) WhatsApp » : le nombre de discussions non lues, pour la pastille de la tuile
  wc.on('page-title-updated', (_e, t) => { const m = /^\((\d+)\)/.exec(t); push({ unread: m ? +m[1] : 0 }); });
  wc.on('did-finish-load', layout); // le zoom se perd à chaque chargement
  wc.on('dom-ready', () => wc.executeJavaScript(SPY).catch(() => {}));
  wc.on('console-message', (e) => { if (e.message === MARK) lueur.notifFrom(WA_APP, 'WhatsApp', '25d366'); });
  wc.on('render-process-gone', (_e, d) => { log('whatsapp render-process-gone', d.reason); quit(); });
  win.on('resize', layout);
  win.on('show', () => push({ shown: true }));
  win.on('hide', () => push({ shown: false }));
  win.on('closed', () => { win = bar = page = null; placed = false; push({ loaded: false, shown: false, unread: 0, pinned: false }); });
  layout();
  wc.loadURL(URL).catch((e) => log('whatsapp', e.message));
  push({ loaded: true });
}
function quit() {
  if (!win) return;
  for (const v of [bar, page]) if (!v.webContents.isDestroyed()) v.webContents.close();
  win.destroy();
}

// première ouverture : au-dessus de la tuile cliquée (x : son centre en pixels d'écran) ; ensuite, là où on l'a laissée
function place(x) {
  const pt = Number.isFinite(x) ? { x: Math.round(x), y: screen.getCursorScreenPoint().y } : screen.getCursorScreenPoint();
  const wa = screen.getDisplayNearestPoint(pt).workArea;
  const w = Math.min(W, wa.width - 2 * GAP), h = Math.min(H, wa.height - 2 * GAP);
  win.setBounds({ x: Math.max(wa.x + GAP, Math.min(pt.x - Math.round(w / 2), wa.x + wa.width - w - GAP)), y: wa.y + wa.height - h - GAP, width: w, height: h });
  placed = true;
}

// clic sur la tuile : ouvre ; déjà devant : cache ; ouverte mais derrière une autre fenêtre : la ramène
ipcMain.handle('wa:toggle', (_e, x) => {
  if (!win) create();
  if (win.isVisible() && win.isFocused()) return win.hide();
  if (!placed) place(x);
  win.show();
  win.focus();
  page.webContents.focus();
});
ipcMain.handle('wa:get', () => state);
// barre de la fenêtre : épingler au-dessus des autres fenêtres, cacher
ipcMain.handle('wa:cmd', (_e, c) => {
  if (!win) return;
  if (c === 'hide') win.hide();
  else if (c === 'pin') { win.setAlwaysOnTop(!state.pinned); push({ pinned: !state.pinned }); }
  else if (c === 'reload') page.webContents.reload();
});
// fermer pour de bon : libère la mémoire, plus de notifications
ipcMain.handle('wa:quit', () => quit());
// se déconnecter : efface la session de ce PC (il faudra rescanner le QR code)
ipcMain.handle('wa:logout', async () => {
  quit();
  await session.fromPartition('persist:whatsapp').clearStorageData();
  log('whatsapp : session effacée');
});
