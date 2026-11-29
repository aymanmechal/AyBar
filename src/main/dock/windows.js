'use strict';
const { app, BrowserWindow, screen } = require('electron');
const fs = require('fs');
const { log } = require('../core/log');
const cfg = require('../core/config');
const { config } = cfg;
const S = require('../core/state');
const { WIN_HEIGHT, FAKE_SEC, WM_APPBAR_MSG } = require('../core/constants');
const native = require('../platform/native');
const paths = require('../core/paths');
const appbar = require('./appbar');
const away = require('./away');
const maximize = require('./maximize');
const bus = require('../core/bus');

// ---------------- Fenêtre du dock ----------------

function placeWindow() {
  if (!S.win || S.win.isDestroyed()) return;
  if (S.parked) return appbar.appbarApply();
  let { bounds } = screen.getPrimaryDisplay();
  // AYBAR_TEST_SCREEN=1366x768 : simule un écran plus petit (tests d'affichage)
  const t = /^(\d+)x(\d+)$/.exec(process.env.AYBAR_TEST_SCREEN || '');
  if (t) bounds = { x: bounds.x, y: bounds.y + bounds.height - +t[2], width: +t[1], height: +t[2] };
  const hh = winH(bounds);
  const y = config.position === 'top' ? bounds.y : bounds.y + bounds.height - hh;
  S.win.setBounds({ x: bounds.x, y, width: bounds.width, height: hh });
  appbar.appbarApply();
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
    // Linux : fenêtre de type « dock » (au-dessus, sans décoration, hors des listes de fenêtres) ; espace réservé par linux-helper.js
    ...(native.Native.linux ? { type: 'dock' } : {}),
    backgroundColor: '#00000000',
    webPreferences: {
      preload: paths.PRELOAD,
      contextIsolation: true, nodeIntegration: false, backgroundThrottling: false, spellcheck: false,
    },
  });
  const buf = w.getNativeWindowHandle();
  const h = Number(buf.length >= 8 ? buf.readBigUInt64LE(0) : buf.readUInt32LE(0));
  w.setAlwaysOnTop(true, 'screen-saver');
  w.setIgnoreMouseEvents(true, { forward: true });
  w.loadFile(paths.RENDERER_INDEX, query ? { query } : undefined);
  w.once('ready-to-show', () => w.showInactive());
  // Hors Windows : « ready-to-show » ne vient pas toujours pour une fenêtre transparente cachée
  if (!native.Native.windows) w.webContents.once('did-finish-load', () => setTimeout(() => { if (!w.isDestroyed() && !w.isVisible()) w.showInactive(); }, 300));
  w.webContents.on('did-finish-load', () => { maximize.maxState.delete(w); bus.emit('dock:loaded', w); });
  w.webContents.on('console-message', (e) => { if (e.level !== 'info' && e.level !== 'debug') log('renderer', e.level, e.message, e.sourceId + ':' + e.lineNumber); });
  // Rendu planté (mémoire, pilote graphique après la veille…) : on recharge, sinon le dock reste vide et invisible
  let crashes = 0, lastCrash = 0;
  w.webContents.on('render-process-gone', (_e, d) => {
    log('render-process-gone', d);
    if (d.reason === 'clean-exit' || w.isDestroyed()) return;
    if (Date.now() - lastCrash > 10 * 60e3) crashes = 0; // seuls les plantages rapprochés comptent
    lastCrash = Date.now();
    bus.emit('dock:gone', w);
    if (++crashes <= 3) setTimeout(() => { if (!w.isDestroyed()) w.reload(); }, 1000);
    else if (w === S.win) bus.emit('dock:dead');
  });
  return { w, h };
}

function createWindow() {
  ({ w: S.win, h: S.hwnd } = newDockWindow(null));
  placeWindow();
  if (process.env.AYBAR_SNAPSHOT) {
    // Mode test : capture du rendu du dock dans un fichier PNG, puis fermeture propre
    S.win.webContents.once('did-finish-load', () => setTimeout(async () => {
      if (process.env.AYBAR_SNAPSHOT_JS) { await S.win.webContents.executeJavaScript(process.env.AYBAR_SNAPSHOT_JS).catch((e) => log('snapshot js', e.message)); await new Promise((r) => setTimeout(r, 600)); }
      const panel = process.env.AYBAR_SNAPSHOT_PANEL;
      if (panel) {
        const id = panel.replace(/\W/g, '');
        // widget absent du dock : ajouté pour la capture seulement (config en mémoire, jamais enregistrée)
        await S.win.webContents.executeJavaScript(`if (!document.querySelector('.w-${id}')) { AY._.config.widgets.splice(-1, 0, '${id}'); AY._.mountDock(); }`);
        await new Promise((r) => setTimeout(r, 400));
        await S.win.webContents.executeJavaScript(`AY.togglePanel('${id}', document.querySelector('.w-${id}'))`);
        await new Promise((r) => setTimeout(r, 1500));
      }
      if (process.env.AYBAR_SNAPSHOT_JS2) { await S.win.webContents.executeJavaScript(process.env.AYBAR_SNAPSHOT_JS2).catch((e) => log('snapshot js2', e.message)); await new Promise((r) => setTimeout(r, 700)); }
      const img = await S.win.webContents.capturePage();
      fs.writeFileSync(process.env.AYBAR_SNAPSHOT, img.toPNG());
      log('snapshot', process.env.AYBAR_SNAPSHOT);
      if (process.env.AYBAR_SNAPSHOT_QUIT !== '0') app.quit();
    }, Number(process.env.AYBAR_SNAPSHOT_DELAY || 5000)));
  }
  if (process.argv.includes('--dev')) S.win.webContents.openDevTools({ mode: 'detach' });

  // Messages du shell pour l'AppBar (position modifiée, app plein écran ouverte/fermée)
  const WM_APPBAR = 0x0400 + 0x0ab;
  S.win.hookWindowMessage(WM_APPBAR, (w, l) => {
    const code = Number(w.readBigUInt64LE(0));
    if (code === 1) appbar.appbarApply();                                     // ABN_POSCHANGED
    if (code === 2) away.onFullscreenSignal(Number(l.readBigUInt64LE(0)) !== 0); // ABN_FULLSCREENAPP
  });
}

function send(channel, data) {
  if (S.win && !S.win.isDestroyed()) S.win.webContents.send(channel, data);
  for (const d of S.secondary.values()) if (!d.win.isDestroyed()) d.win.webContents.send(channel, data);
}
function sendPrimary(channel, data) {
  if (S.win && !S.win.isDestroyed()) S.win.webContents.send(channel, data);
}
const senderWin = (e) => BrowserWindow.fromWebContents(e.sender) || S.win;

// ---------------- Docks secondaires : un dock compact par écran en plus (comme Windows 11) ----------------
// AYBAR_FAKE_SECONDARY=1 : test sur un seul écran, un dock secondaire simulé en haut de l'écran principal.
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
  for (const [id, d] of S.secondary) {
    if (ids.has(id)) continue;
    S.secondary.delete(id);
    if (d.appbar) native.call('appbar-remove', { hwnd: d.hwnd }).catch(() => {});
    if (!d.win.isDestroyed()) d.win.destroy();
    log('dock secondaire retiré', id);
  }
  for (const disp of want) {
    const id = String(disp.id);
    let d = S.secondary.get(id);
    if (!d) {
      const { w, h } = newDockWindow({ screen: id, ...(disp.fake ? { pos: 'top' } : {}) });
      d = { win: w, hwnd: h, display: disp, appbar: false, away: false, fsSignal: false, votes: 0, timer: null };
      S.secondary.set(id, d);
      w.hookWindowMessage(WM_APPBAR_MSG, (wp, lp) => {
        const code = Number(wp.readBigUInt64LE(0));
        if (code === 1) appbar.secAppbarApply(d);
        if (code === 2) { d.fsSignal = Number(lp.readBigUInt64LE(0)) !== 0; away.checkFullscreen(); }
      });
      log('dock secondaire', id, JSON.stringify(disp.bounds));
    }
    d.display = disp;
    const b = disp.bounds;
    const top = disp.fake || config.position === 'top';
    const home = { x: b.x, y: top ? b.y : b.y + b.height - winH(b), width: b.width, height: winH(b) };
    if (d.away) d.home = home; else d.win.setBounds(home); // rangé (plein écran) : il revient à la bonne place
    appbar.secAppbarApply(d);
  }
}

// Toute modification de la config est renvoyée aux docks ; certaines demandent de les replacer
cfg.events.on('saved', () => send('config', config));
cfg.events.on('change', (p, prev) => {
  if ((p.position && p.position !== prev.position) || (p.size && p.size !== prev.size) || 'reserveSpace' in p || 'multiDock' in p) syncDocks();
});

Object.assign(module.exports, { placeWindow, winH, newDockWindow, createWindow, send, sendPrimary, senderWin, secondaryDisplays, syncDocks, monKey });
