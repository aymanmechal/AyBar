'use strict';
// Menu du clic droit d'AyBar, dessiné au style actif (src/renderer/menu.html) à la place des menus gris de Windows.
// Une petite fenêtre sans cadre, créée une fois puis réutilisée : le dock est une bande étroite en bas de l'écran,
// un menu doit pouvoir monter au-dessus. Elle se place près du curseur, reste dans l'écran et prend le focus :
// Échap, clic ailleurs ou perte du focus la ferment.
// Entrées : le gabarit de Menu.buildFromTemplate (label, click, type separator / checkbox / radio, checked, enabled,
// visible, submenu sur un niveau, icon, accelerator, toolTip), plus type 'header' (titre de section) et danger: true.
const { BrowserWindow, ipcMain, screen } = require('electron');
const paths = require('../core/paths');
const { log } = require('../core/log');
const cfg = require('../core/config');
const { config } = cfg;
const native = require('../platform/native');
const theme = require('./theme');

let win = null, ready = null, cur = null; // cur : menu affiché { acts: numéro -> click, onClose }

function create() {
  win = new BrowserWindow({
    width: 240, height: 200, show: false,
    frame: false, transparent: true, resizable: false, movable: false,
    minimizable: false, maximizable: false, fullscreenable: false,
    skipTaskbar: true, alwaysOnTop: true, hasShadow: false, backgroundColor: '#00000000',
    webPreferences: { preload: paths.PRELOAD, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false, spellcheck: false },
  });
  win.setAlwaysOnTop(true, 'screen-saver'); // au-dessus du dock, qui est à ce niveau
  ready = new Promise((r) => win.webContents.once('did-finish-load', r));
  win.loadFile(paths.MENU_HTML);
  win.on('blur', () => { if (cur) log('menu : perte du focus', Date.now() - cur.shownAt, 'ms après affichage'); close(); });
  win.webContents.on('console-message', (e) => { if (e.level !== 'info' && e.level !== 'debug') log('menu', e.level, e.message, e.sourceId + ':' + e.lineNumber); });
  // rendu planté : fenêtre jetée, recréée au prochain clic droit
  win.webContents.on('render-process-gone', (_e, d) => { log('menu render-process-gone', d); close(); if (!win.isDestroyed()) win.destroy(); });
  win.on('closed', () => { win = null; });
}

// Gabarit -> entrées transmissibles au rendu ; chaque action reçoit un numéro
function serialize(tpl, acts) {
  const out = [];
  for (const it of tpl) {
    if (!it || it.visible === false) continue;
    const last = out[out.length - 1];
    if (it.type === 'separator') { if (last && last.type !== 'separator') out.push({ type: 'separator' }); continue; }
    const sub = it.submenu ? serialize(it.submenu, acts) : null;
    if (sub && !sub.length) continue;
    const id = acts.length;
    acts.push(it.click || null);
    out.push({
      id, type: sub ? 'submenu' : it.type || 'normal', label: String(it.label == null ? '' : it.label),
      enabled: it.enabled !== false, checked: !!it.checked, danger: !!it.danger,
      accel: it.accelerator || '', tip: it.toolTip || '', icon: it.icon && !it.icon.isEmpty() ? it.icon.toDataURL() : '', sub,
    });
  }
  while (out.length && out[out.length - 1].type === 'separator') out.pop();
  return out;
}

// Ouvre le menu au curseur ; onClose est appelé à sa fermeture (choix, Échap, clic ailleurs, autre menu).
// Renvoie false si le gabarit est vide (rien n'est ouvert, onClose n'est pas appelé).
function popup(tpl, onClose) {
  close();
  const acts = [], items = serialize(tpl, acts);
  if (!items.some((i) => i.type !== 'separator' && i.type !== 'header')) { log('menu : gabarit vide'); return false; }
  log('menu demandé', items.length, 'entrées');
  if (!win || win.isDestroyed()) create();
  const at = screen.getCursorScreenPoint(), area = screen.getDisplayNearestPoint(at).bounds;
  const me = cur = { acts, onClose };
  ready.then(() => {
    if (cur !== me || !win) { log('menu : remplacé avant le chargement'); return; }
    win.webContents.send('menu:show', { items, at, area, theme: { style: config.style, scheme: theme.scheme(), accent: cfg.accent() } });
  });
  return true;
}

function close() {
  if (!cur) return;
  const c = cur;
  cur = null;
  if (win && !win.isDestroyed() && win.isVisible()) win.hide();
  if (c.onClose) c.onClose();
}

// Le rendu a dessiné et mesuré le menu : la fenêtre prend sa place (coordonnées d'écran) et le focus
ipcMain.on('menu:open', (e, b) => {
  if (!cur || !win || e.sender !== win.webContents) return;
  const r = { x: Math.round(b.x), y: Math.round(b.y), width: Math.round(b.width), height: Math.round(b.height) };
  win.setBounds(r);
  const got = win.getBounds();
  if (got.x !== r.x || got.y !== r.y || got.width !== r.width || got.height !== r.height) win.setBounds(r); // écran d'une autre échelle : 2e essai
  win.show(); win.moveTop(); win.focus(); win.webContents.focus();
  cur.shownAt = Date.now();
  log('menu affiché', JSON.stringify(r), 'visible', win.isVisible(), 'focus', win.isFocused());
  // Windows peut refuser le premier plan : on le redemande comme pour le clavier du dock
  const me = cur;
  setTimeout(() => {
    if (cur !== me || !win || win.isFocused()) return;
    const h = win.getNativeWindowHandle();
    native.call('focus', { hwnd: Number(h.length >= 8 ? h.readBigUInt64LE(0) : h.readUInt32LE(0)), toggle: false }).catch(() => {});
  }, 150);
});
ipcMain.on('menu:pick', (e, id) => {
  if (!cur || !win || e.sender !== win.webContents) return;
  const fn = cur.acts[id];
  close();
  if (fn) setImmediate(() => { try { fn(); } catch (err) { log('menu : action', err.message); } });
});
ipcMain.on('menu:close', (e) => { if (win && e.sender === win.webContents) close(); });

Object.assign(module.exports, { popup, close });
