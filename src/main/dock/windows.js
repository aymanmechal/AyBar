'use strict';
const { app, BrowserWindow, ipcMain, screen } = require('electron');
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
  setDockBounds(S.win, mainHome(), 'principal');
  appbar.appbarApply();
}
// Place du dock principal d'après l'écran principal tel qu'il est maintenant
function mainHome() {
  let { bounds } = screen.getPrimaryDisplay();
  // AYBAR_TEST_SCREEN=1366x768 : simule un écran plus petit (tests d'affichage)
  const t = /^(\d+)x(\d+)$/.exec(process.env.AYBAR_TEST_SCREEN || '');
  if (t) bounds = { x: bounds.x, y: bounds.y + bounds.height - +t[2], width: +t[1], height: +t[2] };
  return homeOf(bounds, config.position === 'top');
}
// Hauteur de la fenêtre : jamais plus haute que l'écran (petits écrans, zoom 150 %+) : les panneaux restent entiers
const winH = (b) => Math.max(200, Math.min(WIN_HEIGHT, b.height));
// Place d'un dock sur son écran (px logiques) : toute la largeur, collé au bord haut ou bas
const homeOf = (b, top) => ({ x: b.x, y: top ? b.y : b.y + b.height - winH(b), width: b.width, height: winH(b) });
// Écrans à échelles différentes (100 % / 125 % / 150 %) : Windows convertit la place demandée avec l'échelle de l'écran
// où la fenêtre se trouve encore, puis la redimensionne en arrivant sur l'autre écran ; la fenêtre finit trop petite ou
// trop grande et le dock décolle du bord. Une fois la fenêtre sur le bon écran, la même demande tombe juste.
const lastPlaced = new Map();
const near = (b, r) => ['x', 'y', 'width', 'height'].every((k) => Math.abs(b[k] - r[k]) <= 1); // arrondi des échelles 125 %, 175 %
function setDockBounds(w, r, name) {
  w.setBounds(r);
  const same = (b) => near(b, r);
  let got = w.getBounds(), again = false;
  if (!same(got)) { again = true; w.setBounds(r); got = w.getBounds(); }
  const disp = screen.getDisplayMatching(r);
  const line = `${JSON.stringify(got)} écran ${JSON.stringify(disp.bounds)} ×${disp.scaleFactor}${same(got) ? '' : ' ⚠ place refusée, demandée ' + JSON.stringify(r)}`;
  if (again || lastPlaced.get(w) !== line) { lastPlaced.set(w, line); log('dock placé', name, line, again ? '(2e essai)' : ''); }
}

// Fenêtre créée directement à sa place : elle naît sur son écran, à son échelle, avant le chargement du rendu
function newDockWindow(query, bounds) {
  const w = new BrowserWindow({
    ...bounds,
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
  for (const ev of ['move', 'resize']) w.on(ev, () => checkSoon('fenêtre déplacée'));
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


// AYBAR_SNAPSHOT_SCALE=2 (captures du site) : rendu net à cette échelle, quelle que soit celle de l'écran, fond transparent
async function captureScaled(wc, scale) {
  const d = wc.debugger;
  d.attach('1.3');
  try {
    await d.sendCommand('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } });
    const [width, height] = await wc.executeJavaScript('[innerWidth, innerHeight]');
    const r = await d.sendCommand('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width, height, scale } });
    return Buffer.from(r.data, 'base64');
  } finally { d.detach(); }
}

function createWindow() {
  ({ w: S.win, h: S.hwnd } = newDockWindow(null, homeOf(screen.getPrimaryDisplay().bounds, config.position === 'top')));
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
      // même script dans chaque dock secondaire, l'un après l'autre ; son résultat est écrit dans le journal
      if (process.env.AYBAR_SNAPSHOT_SEC_JS) {
        for (const d of S.secondary.values()) log('snapshot écran', d.key, JSON.stringify(await d.win.webContents.executeJavaScript(process.env.AYBAR_SNAPSHOT_SEC_JS).catch((e) => 'échec : ' + e.message)));
      }
      // la capture échoue parfois sous un écran virtuel (UnknownVizError) : un 2e essai un peu plus tard
      const scale = Number(process.env.AYBAR_SNAPSHOT_SCALE || 0);
      if (scale) fs.writeFileSync(process.env.AYBAR_SNAPSHOT, await captureScaled(S.win.webContents, scale));
      else {
        const img = await S.win.webContents.capturePage().catch(() => new Promise((r) => setTimeout(r, 1500)).then(() => S.win.webContents.capturePage()));
        fs.writeFileSync(process.env.AYBAR_SNAPSHOT, img.toPNG());
      }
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
// AYBAR_FAKE_SECONDARY=1 (ou 2) : test sur un seul écran, docks secondaires simulés en haut de l'écran principal.
// Chacun a une place inventée (`virt` : à gauche, puis à droite de l'écran principal) qui lui donne sa clé et son repère.
// Clé d'un écran : position physique de son coin haut gauche (« 1920,0 ») ; elle survit au redémarrage et au rebranchement
// tant que la disposition des écrans ne change pas (les fenêtres par écran et l'espace réservé l'utilisent aussi).
const monKey = (d) => { const p = d.virt || screen.dipToScreenPoint({ x: d.bounds.x, y: d.bounds.y }); return p.x + ',' + p.y; };
function secondaryDisplays() {
  if (FAKE_SEC) {
    const p = screen.getPrimaryDisplay(), b = p.bounds;
    const virt = [{ x: -1280, y: 0, width: 1280, height: 1024 }, { x: b.width, y: 0, width: b.width, height: b.height }];
    return virt.slice(0, FAKE_SEC).map((v, i) => ({ ...p, id: i ? 'fake' + (i + 1) : 'fake', fake: true, virt: v }));
  }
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
    const key = monKey(disp);
    const query = { screen: id, key, ...(disp.fake ? { pos: 'top' } : {}) };
    if (d && d.key !== key) { d.key = key; d.win.loadFile(paths.RENDERER_INDEX, { query }); } // écran déplacé : il prend la barre de sa nouvelle place
    if (!d) {
      const { w, h } = newDockWindow(query, secHome(disp));
      d = { win: w, hwnd: h, display: disp, key, appbar: false, away: false, fsSignal: false, votes: 0, timer: null };
      S.secondary.set(id, d);
      w.hookWindowMessage(WM_APPBAR_MSG, (wp, lp) => {
        const code = Number(wp.readBigUInt64LE(0));
        if (code === 1) appbar.secAppbarApply(d);
        if (code === 2) { d.fsSignal = Number(lp.readBigUInt64LE(0)) !== 0; away.checkFullscreen(); }
      });
      log('dock secondaire', id, key, JSON.stringify(disp.bounds), '×' + disp.scaleFactor);
    }
    d.display = disp;
    if (!d.away) placeSecondary(d); // rangé (plein écran) : replacé d'après son écran à son retour (voir setSecAway)
    appbar.secAppbarApply(d);
  }
}
const secHome = (disp) => homeOf(disp.bounds, disp.fake || config.position === 'top');
function placeSecondary(d) { setDockBounds(d.win, secHome(d.display), 'écran ' + d.key); }

// ---------------- Garde : chaque dock reste collé à son bord ----------------
// Au démarrage de Windows, l'écran change encore après le lancement d'AyBar (définition provisoire, échelle appliquée
// après coup, écran qui se réveille) et Windows déplace ensuite lui-même les fenêtres (changement d'échelle, fenêtres
// remises à leur ancienne place quand un écran revient). Placer le dock une fois par événement ne suffit pas : sa place
// réelle est comparée à la place voulue après tout déplacement subi, après un changement d'écran, au réveil et toutes
// les 10 s (main.js), et il est replacé s'il a bougé.
function misplaced() {
  const out = [];
  if (S.win && !S.win.isDestroyed() && !S.parked) {
    const b = S.win.getBounds(), r = mainHome();
    if (!near(b, r)) out.push({ name: 'principal', b, r });
  }
  const disps = new Map(secondaryDisplays().map((x) => [String(x.id), x]));
  for (const [id, d] of S.secondary) {
    const disp = disps.get(id);
    if (!disp || d.away || d.win.isDestroyed()) continue;
    const b = d.win.getBounds(), r = secHome(disp);
    if (!near(b, r)) out.push({ name: 'écran ' + d.key, b, r });
  }
  return out;
}
let refused = '', checkTimer = null;
function checkPlacement(why) {
  clearTimeout(checkTimer);
  const bad = misplaced(), key = JSON.stringify(bad);
  if (!bad.length) { refused = ''; return true; }
  // même écart qu'au dernier essai : Windows refuse cette place, pas de lutte sans fin (nouvel essai dès que quelque chose bouge)
  if (key === refused) return false;
  log('dock pas à sa place (' + why + ') :', bad.map((x) => `${x.name} ${JSON.stringify(x.b)} au lieu de ${JSON.stringify(x.r)}`).join(' · '));
  syncDocks();
  const after = misplaced();
  refused = after.length ? JSON.stringify(after) : '';
  log(after.length ? 'dock : place refusée ' + refused : 'dock replacé');
  return !after.length;
}
function checkSoon(why, ms = 400) { clearTimeout(checkTimer); checkTimer = setTimeout(() => checkPlacement(why), ms); }
// « Replacer la barre » (Réglages → Dépannage) : tout est recalculé, même une place déjà refusée
function replaceDocks() {
  refused = '';
  log('replacer la barre : demandé');
  syncDocks();
  return checkPlacement('demande');
}
bus.on('wake', () => checkSoon('réveil', 2000));
bus.on('explorer:restarted', () => checkSoon('Explorer redémarré', 3000));

// Écrans branchés, pour « Barre d'un autre écran » (mode personnalisation, onglet Barres) : nom, repère par rapport à l'écran principal, définition.
// Écran 2, 3… de gauche à droite. key '' = écran principal (liste `widgets`), sinon clé de la liste dans `widgetsScreens`.
ipcMain.handle('screens:list', (e) => {
  const me = senderWin(e), prim = screen.getPrimaryDisplay(), pb = prim.bounds;
  const box = (d) => d.virt || d.bounds;
  const size = (d) => `${Math.round(box(d).width * (d.scaleFactor || 1))}×${Math.round(box(d).height * (d.scaleFactor || 1))}`;
  const where = (d) => {
    const b = box(d), dx = b.x + b.width / 2 - (pb.x + pb.width / 2), dy = b.y + b.height / 2 - (pb.y + pb.height / 2);
    return Math.abs(dx) >= Math.abs(dy) ? (dx < 0 ? 'à gauche' : 'à droite') : (dy < 0 ? 'au-dessus' : 'en dessous');
  };
  const secs = [...S.secondary.values()].filter((d) => !d.win.isDestroyed()).sort((a, b) => box(a.display).x - box(b.display).x || box(a.display).y - box(b.display).y);
  return [{ key: '', name: 'Écran principal', where: '', size: size(prim), mine: me === S.win },
    ...secs.map((d, i) => ({ key: d.key, name: `Écran ${i + 2}`, where: where(d.display), size: size(d.display), mine: me === d.win }))];
});

// Toute modification de la config est renvoyée aux docks ; certaines demandent de les replacer
cfg.events.on('saved', () => send('config', config));
cfg.events.on('change', (p, prev) => {
  if ((p.position && p.position !== prev.position) || (p.size && p.size !== prev.size) || 'reserveSpace' in p || 'multiDock' in p) syncDocks();
});

Object.assign(module.exports, { placeWindow, placeSecondary, createWindow, send, sendPrimary, senderWin, syncDocks, monKey, checkPlacement, checkSoon, replaceDocks });
