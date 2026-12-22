'use strict';
const { screen, ipcMain } = require('electron');
const { log } = require('../core/log');
const cfg = require('../core/config');
const { config } = cfg;
const S = require('../core/state');
const { GAP, DOCK_H } = require('../core/constants');
const native = require('../platform/native');
const dock = require('./windows');
const power = require('./power');
const appbar = require('./appbar');
const maximize = require('./maximize');
const mouse = require('./mouse');
const bus = require('../core/bus');

function setSecAway(d, v) {
  if (d.away === v || d.win.isDestroyed()) return;
  d.away = v;
  log(v ? (d.fsAway ? 'plein écran : dock secondaire masqué' : 'masquage automatique (écran secondaire)') : 'dock secondaire affiché');
  d.win.webContents.send('dock:away', v);
  // comme parkDock : déplacé hors de l'écran plutôt que hide()/show() (sinon la souris ne passe plus après)
  // au retour, sa place est recalculée d'après son écran (pas d'après la fenêtre rangée, qui a pu changer d'échelle)
  if (v) setTimeout(() => { if (d.away && !d.win.isDestroyed()) { d.win.setBounds({ ...d.win.getBounds(), y: -30000 }); mouse.release(d.win); power.updateSleep(); } }, 320);
  else { dock.placeSecondary(d); d.win.showInactive(); d.win.setAlwaysOnTop(true, 'screen-saver'); mouse.applyMouse(d.win, true); power.updateSleep(); }
  appbar.secAppbarApply(d);
}
// Plein écran sur un écran secondaire : le dock de cet écran s'efface (pas de révélation au bord ici)
async function checkSecondaryFullscreen() {
  if (!S.secondary.size) return syncMainFs(false); // mode cinéma sans barre sur les autres écrans
  syncSecAuto(); // docks secondaires recréés (écran branché, déplacé) : leur verrou est réappliqué
  let mon = '', state = 0, sure = false, covered = [];
  if (config.hideOnFullscreen) {
    try {
      mon = await native.call('fullscreen-mon', { excludePid: process.pid });
      sure = mon.startsWith('* '); mon = mon.replace(/^\* /, ''); // « * » : fenêtre sans cadre, plein écran sûr
      if (mon && !sure) state = Number(await native.call('notifstate'));
      // plein écran sans cadre qui n'a plus le focus (clic sur un autre écran) : il couvre toujours son écran
      covered = await native.call('covered-mons', { excludePid: process.pid });
    } catch {}
  }
  for (const d of S.secondary.values()) {
    if (d.display.fake) continue;
    const key = dock.monKey(d.display);
    const hit = (!!mon && mon === key && (sure || d.fsSignal || state === 2 || state === 3 || state === 4)) || covered.includes(key);
    d.votes = hit ? Math.min(d.votes + 1, 2) : 0;
    if (d.votes >= 2) d.fsAway = true; else if (!hit) d.fsAway = false;
    secSync(d);
  }
  syncMainFs(covered.includes(dock.monKey(screen.getPrimaryDisplay())));
}

// Écran principal en plein écran (jeu, film) depuis plus de 3 s : chaque barre secondaire peut prendre sa barre
// « plein écran » (une barre enregistrée, choisie en personnalisant cette barre). Un plein écran bref (vidéo ouverte par
// erreur) ne change rien ; à la sortie, 2 s de marge (Alt+Tab, clic sur l'autre écran).
const FS_BAR_ON = 3000, FS_BAR_OFF = 2000;
let fsSince = 0, fsOffSince = 0;
function syncMainFs(covered) {
  const on = S.fullscreen || covered, now = Date.now();
  if (on) { fsOffSince = 0; fsSince = fsSince || now; } else { fsSince = 0; fsOffSince = fsOffSince || now; }
  const want = S.mainFs ? !fsOffSince || now - fsOffSince < FS_BAR_OFF : !!fsSince && now - fsSince >= FS_BAR_ON;
  if (want === S.mainFs) return;
  S.mainFs = want;
  log(want ? 'plein écran principal : barres « plein écran » des autres écrans' : 'plein écran principal fini : barres habituelles');
  for (const d of S.secondary.values()) if (!d.win.isDestroyed()) d.win.webContents.send('dock:mainfs', want);
  bus.emit('dock:mainfs', want);
}
bus.on('dock:loaded', (w) => { if (w !== S.win && S.mainFs) w.webContents.send('dock:mainfs', true); });

// ---------------- Verrou de chaque barre secondaire : masquage automatique propre à son écran ----------------
// Même comportement que la barre principale : rangée hors de l'écran, révélée en touchant le bord, rangée quand la souris part
const secAuto = (d) => !d.display.fake && !!(config.autoHideScreens || {})[dock.monKey(d.display)];
function secSync(d) {
  if (d.fsTold !== !!d.fsAway) { d.fsTold = !!d.fsAway; bus.emit('dock:secfs', dock.monKey(d.display), d.fsTold); } // mode cinéma
  setSecAway(d, !!d.fsAway || (secAuto(d) && !d.peek));
}
function secZone(d, p) {
  const b = d.display.bounds, top = config.position === 'top';
  return { inX: p.x >= b.x && p.x < b.x + b.width, dist: top ? p.y - b.y : b.y + b.height - 1 - p.y };
}
let secTimer = null;
function syncSecAuto() {
  const p = screen.getCursorScreenPoint(), zone = (DOCK_H[config.size] || 46) + GAP * 2 + 24;
  for (const d of S.secondary.values()) {
    const on = secAuto(d);
    if (on && !d.auto) { const z = secZone(d, p); d.peek = z.inX && z.dist <= zone; d.armed = false; } // cliqué depuis le dock : il reste jusqu'au départ de la souris
    if (!on) d.peek = false;
    d.auto = on;
    secSync(d);
  }
  const any = [...S.secondary.values()].some((d) => d.auto);
  if (any && !secTimer) secTimer = setInterval(watchSecEdges, 90);
  if (!any) { clearInterval(secTimer); secTimer = null; }
}
function watchSecEdges() {
  const p = screen.getCursorScreenPoint(), now = Date.now(), zone = (DOCK_H[config.size] || 46) + GAP * 2 + 24;
  for (const d of S.secondary.values()) {
    if (!d.auto || d.fsAway || d.win.isDestroyed()) continue;
    const { inX, dist } = secZone(d, p);
    if (!d.peek) {
      if (!inX || dist > zone - 16) { d.armed = true; d.edgeSince = 0; continue; }
      if (d.armed && dist <= 1) {
        if (!d.edgeSince) d.edgeSince = now;
        if (now - d.edgeSince >= 90) { d.peek = true; d.leaveSince = 0; log('bord touché : dock secondaire révélé'); secSync(d); }
      } else d.edgeSince = 0;
    } else if ((inX && dist <= zone) || d.panelOpen) d.leaveSince = 0;
    else {
      if (!d.leaveSince) d.leaveSince = now;
      if (now - d.leaveSince > 600) { d.peek = false; d.armed = false; d.edgeSince = 0; secSync(d); }
    }
  }
}

// ---------------- Plein écran : dock caché, révélé en touchant le bord (comme macOS) ----------------
let fsAway = false;
let edgeX = 0;          // position de la souris quand elle a touché le bord
let edgeTimer = null, edgeSince = 0, leaveSince = 0, edgeArmed = false;
let fsVotes = 0;

function setAway(v) {
  if (v !== fsAway) native.call('game-pause', { on: v }).catch(() => {}); // pas de crochet clavier pendant le jeu
  fsAway = v; S.fullscreen = v; syncAway();
}
// Dock rangé : la fenêtre est déplacée hors de l'écran (rien au-dessus d'un jeu plein écran), entièrement
// traversable et sans relais de la souris. Pas de hide()/show() : Electron ne transmet plus la souris ensuite.
// Voir aussi main.js (CalculateNativeWinOcclusion) : sans ce réglage, le dock révélé perdait les appuis de souris.
function parkDock(on) {
  if (!S.win || S.win.isDestroyed() || on === S.parked) return;
  S.parked = on;
  if (on) { const b = S.win.getBounds(); S.win.setBounds({ x: b.x, y: -30000, width: b.width, height: b.height }); mouse.release(S.win); }
  else { dock.placeWindow(); S.win.showInactive(); S.win.setAlwaysOnTop(true, 'screen-saver'); mouse.applyMouse(S.win, true); }
  power.updateSleep();
}

function syncAway() {
  const v = fsAway || !!config.autoHide;
  if (v === S.away) return;
  S.away = v;
  log(v ? (fsAway ? 'plein écran : dock masqué' : 'masquage automatique') : 'dock affiché');
  maximize.checkMaximized();
  if (v) {
    // Déverrouillé avec la souris sur le dock : il reste affiché jusqu'à ce qu'elle s'en aille (comme macOS),
    // sinon un 2e clic sur le cadenas tomberait sur l'app derrière et on ne pourrait plus reverrouiller.
    S.peek = !fsAway && cursorOnDock();
    if (!S.peek) {
      dock.sendPrimary('dock:away', true);
      setTimeout(() => { if (S.away && !S.peek) parkDock(true); }, 320);
    }
    clearInterval(edgeTimer); edgeSince = leaveSince = 0; edgeArmed = false;
    edgeTimer = setInterval(watchEdge, 90);
    appbar.appbarApply(); // libère la bande réservée pendant le plein écran
  } else {
    clearInterval(edgeTimer); edgeTimer = null; S.peek = false;
    if (S.win) parkDock(false);
    dock.sendPrimary('dock:away', false);
    appbar.appbarApply();
  }
}

function cursorOnDock() {
  if (!S.win || S.win.isDestroyed() || S.parked) return false;
  const b = S.win.getBounds(), p = screen.getCursorScreenPoint();
  const { bounds } = screen.getPrimaryDisplay();
  const top = config.position === 'top';
  const dist = top ? p.y - bounds.y : bounds.y + bounds.height - 1 - p.y;
  return p.x >= b.x && p.x < b.x + b.width && dist <= (DOCK_H[config.size] || 46) + GAP * 2 + 24;
}

function watchEdge() {
  if (!S.win || !S.away) return;
  const { bounds } = screen.getPrimaryDisplay();
  const p = screen.getCursorScreenPoint();
  if (p.x < bounds.x || p.x >= bounds.x + bounds.width) { edgeSince = 0; }
  const top = config.position === 'top';
  const dist = top ? p.y - bounds.y : bounds.y + bounds.height - 1 - p.y; // distance au bord
  const now = Date.now();
  if (!S.peek) {
    if (dist > (DOCK_H[config.size] || 46) + GAP * 2 + 8) edgeArmed = true; // la souris doit d'abord quitter la zone du dock (clic sur le coin qui vient de le masquer)
    // Jeu plein écran : la caméra des jeux (LoL…) se déplace en touchant le bord. Le dock ne sort que si la souris
    // reste 0,7 s au bord sans glisser le long ; en mode Jeu, il ne sort pas du tout (Ctrl+Alt+Espace reste possible).
    if (fsAway && config.revealInFullscreen === false) return;
    if (edgeArmed && dist <= 1 && p.x >= bounds.x && p.x < bounds.x + bounds.width) {
      if (!edgeSince || (fsAway && Math.abs(p.x - edgeX) > 24)) { edgeSince = now; edgeX = p.x; }
      if (now - edgeSince >= (fsAway ? 700 : 90)) { // petite pause au bord, pour éviter les apparitions accidentelles
        S.peek = true; leaveSince = 0;
        log('bord touché : dock révélé');
        parkDock(false);
        dock.sendPrimary('dock:away', false);
      }
    } else edgeSince = 0;
    return;
  }
  const zone = (DOCK_H[config.size] || 46) + GAP * 2 + 24;
  if (dist <= zone || S.panelOpen || S.kbd) { leaveSince = 0; return; }
  if (!leaveSince) leaveSince = now;
  if (now - leaveSince > 600) {
    S.peek = false; edgeSince = 0; edgeArmed = false;
    log('souris partie : dock rangé');
    dock.sendPrimary('dock:away', true);
    setTimeout(() => { if (S.away && !S.peek) parkDock(true); }, 320);
  }
}

// Signal officiel du shell (le même que celui utilisé par la barre des tâches Windows)
let shellFullscreen = false;
let lastWhy = '';
function onFullscreenSignal(on) {
  shellFullscreen = on;
  if (!config.hideOnFullscreen) return;
  if (!on) { fsVotes = 0; return setAway(false); }
  checkFullscreen();
}

// Plein écran confirmé seulement si : la fenêtre au premier plan couvre l'écran principal (ni maximisée,
// ni superposition comme l'outil Capture) ET Windows la considère plein écran (état de notification
// « occupé / jeu / présentation » ou signal du shell). Il faut 2 vérifications positives d'affilée.
let fsBusy = false;
async function checkFullscreen() {
  if (fsBusy) return;
  fsBusy = true;
  try { await checkFullscreenOnce(); } finally { fsBusy = false; }
}
async function checkFullscreenOnce() {
  checkSecondaryFullscreen();
  if (!S.win || !config.hideOnFullscreen) { if (fsAway) setAway(false); return; }
  try {
    const fsWin = await native.call('fullscreen', { excludePid: process.pid });
    let confirmed = false;
    if (fsWin) {
      const state = Number(await native.call('notifstate'));
      // Windows ne signale pas toujours le plein écran d'un navigateur (état 0) : une fenêtre sans cadre qui
      // couvre tout l'écran suffit
      confirmed = fsWin.startsWith('* ') || shellFullscreen || state === 2 || state === 3 || state === 4;
      // journal : pourquoi une fenêtre qui couvre l'écran n'est pas (ou est) prise pour du plein écran
      const why = `${fsWin} · état ${state} · signal ${shellFullscreen}`;
      if (why !== lastWhy) { lastWhy = why; log('écran couvert :', why, confirmed ? '' : '(ignoré)'); }
    } else lastWhy = '';
    if (confirmed) {
      fsVotes = Math.min(fsVotes + 1, 2);
      if (fsVotes >= 2 && !fsAway) { log('plein écran :', fsWin); setAway(true); }
    } else {
      fsVotes = 0;
      if (fsAway) setAway(false);
    }
  } catch {}
}

// Ctrl+Alt+Espace : le dock prend le clavier (←/→ pour choisir un widget, Entrée pour l'ouvrir, Échap pour sortir)
function keyboardFocus(target, fromHook) {
  if (!S.win || S.win.isDestroyed()) return;
  // touche reçue par le helper (crochet clavier) : c'est lui qui a le droit de passer une fenêtre devant
  if (fromHook && S.hwnd) native.call('focus', { hwnd: S.hwnd, toggle: false }).catch(() => {});
  if (S.away && !S.peek) { S.peek = true; leaveSince = 0; parkDock(false); dock.sendPrimary('dock:away', false); }
  S.kbd = true;
  // focus() met la fenêtre devant ; webContents.focus() donne aussi le clavier à la page (sinon les touches n'arrivent pas sous Windows)
  S.win.setFocusable(true); S.win.focus(); S.win.webContents.focus(); mouse.applyMouse(S.win, true);
  dock.sendPrimary('dock:keyboard', typeof target === 'string' ? target : '');
  log('dock au clavier', target || '');
}
ipcMain.on('dock:keyboard-off', () => { S.kbd = false; log('dock au clavier : fini'); });

function toggleAutoHide() {
  config.autoHide = !config.autoHide;
  cfg.save();
  syncAway();
}

function stop() { clearInterval(edgeTimer); edgeTimer = null; clearInterval(secTimer); secTimer = null; }
cfg.events.on('change', (p) => {
  if ('hideOnFullscreen' in p && !config.hideOnFullscreen) { setAway(false); for (const d of S.secondary.values()) { d.fsAway = false; secSync(d); } }
  if ('autoHideScreens' in p) syncSecAuto();
  if ('autoHide' in p) syncAway();
});

Object.assign(module.exports, { syncAway, onFullscreenSignal, checkFullscreen, toggleAutoHide, keyboardFocus, stop });
