'use strict';
const { ipcMain, screen } = require('electron');
const cfg = require('../core/config');
const { config } = cfg;
const S = require('../core/state');
const bus = require('../core/bus');
const { GAP, DOCK_H, FAKE_SEC } = require('../core/constants');
const dock = require('./windows');
const power = require('./power');
const maximize = require('./maximize');

// Clic traversant : le dock capte la souris quand le rendu le demande (survol d'un élément), OU quand le curseur
// est au-dessus du dock (indispensable pour recevoir un fichier glissé depuis l'Explorateur : pendant un glisser,
// le rendu ne reçoit plus aucun mouvement de souris).
const mouseState = new WeakMap(); // BrowserWindow -> { r, over, eff, rect, hits, drag, dragT }
const mst = (w) => { if (!mouseState.has(w)) mouseState.set(w, { r: false, over: false, eff: false, rect: null, hits: null, drag: false, dragT: 0 }); return mouseState.get(w); };
// Glisser en cours dans le rendu : honoré tant qu'il donne signe de vie (sinon un glisser « perdu » bloquerait l'écran)
const dragAlive = (s) => s.drag && Date.now() - s.dragT < 4000;
// Dock principal rangé : traversable sans relais de la souris (pas de crochet souris pendant un jeu)
const isParked = (w) => (w === S.win ? S.parked : [...S.secondary.values()].some((d) => d.win === w && d.away));
function applyMouse(w, force) {
  if (!w || w.isDestroyed()) return;
  const s = mst(w), parked = isParked(w), want = !parked && (dragAlive(s) || s.over);
  if (want !== s.eff || parked !== !!s.parked || force) {
    s.eff = want; s.parked = parked;
    w.setIgnoreMouseEvents(!want, { forward: !parked });
  }
}
function release(w) {
  if (!w || w.isDestroyed()) return;
  const s = mst(w); s.over = s.r = s.drag = false;
  applyMouse(w, true);
}
// Rendu planté : ses zones cliquables n'existent plus, la fenêtre redevient traversable jusqu'au rechargement
bus.on('dock:gone', (w) => { mouseState.delete(w); release(w); });
const inRect = (p, b, r, m) => p.x >= b.x + r[0] - m && p.x < b.x + r[0] + r[2] + m && p.y >= b.y + r[1] - m && p.y < b.y + r[1] + r[3] + m;
// Filet de sécurité : Windows / Electron peuvent remettre la fenêtre « transparente aux clics » dans notre dos
// (focus, menu, mise en veille...). On réimpose régulièrement l'état voulu : le dock ne peut plus rester mort.
let hoverTick = 0;
function watchDockHover() {
  if (power.idle()) return;
  const p = screen.getCursorScreenPoint();
  const resync = ++hoverTick % 10 === 0; // ~ toutes les 0,8 s
  for (const w of [S.win, ...[...S.secondary.values()].map((d) => d.win)]) {
    if (!w || w.isDestroyed()) continue;
    const s = mst(w);
    if (resync) applyMouse(w, true);
    let over = false;
    if (w.isVisible() && !(w === S.win && S.away && !S.peek)) {
      const b = w.getBounds();
      // zones réellement cliquables (dock, panneau, aperçu, galerie...) ; à défaut, le rectangle du dock
      const hits = s.hits || (s.rect ? [[s.rect.x, s.rect.y, s.rect.w, s.rect.h]] : []);
      over = hits.some((r) => inRect(p, b, r, 2));
      // le rendu vient de signaler un survol : accepté seulement près d'une zone cliquable (jamais « bloqué » ailleurs)
      if (!over && s.r) over = hits.some((r) => inRect(p, b, r, 12));
      // coin droit (verrou du dock) et barre pleine largeur : uniquement la bande du dock, jamais le reste de la fenêtre
      const bandH = (DOCK_H[config.size] || 46) + GAP * 2;
      const top = config.position === 'top' || (w !== S.win && FAKE_SEC);
      const inBand = top ? p.y >= b.y && p.y < b.y + bandH : p.y >= b.y + b.height - bandH && p.y < b.y + b.height;
      if (!over && inBand && p.x >= b.x && p.x < b.x + b.width) {
        const ms = maximize.maxState.get(w);
        over = (w === S.win && p.x >= b.x + b.width - 44) || !!(ms && ms.cur);
      }
    }
    const left = !over && s.over;
    s.over = over;
    applyMouse(w); // sans effet si rien ne change ; corrige aussitôt un état « plein » injustifié
    if (left) w.webContents.send('dock:leave');
  }
}
ipcMain.on('dock:rect', (e, r) => { const w = dock.senderWin(e); if (w) mst(w).rect = r; });
ipcMain.on('hit:rects', (e, l) => { const w = dock.senderWin(e); if (w && Array.isArray(l)) mst(w).hits = l.filter((r) => Array.isArray(r) && r.length === 4).slice(0, 40); });
ipcMain.on('drag:state', (e, on) => {
  const w = dock.senderWin(e); if (!w || w.isDestroyed()) return;
  const s = mst(w); s.drag = !!on; s.dragT = Date.now(); applyMouse(w);
});
ipcMain.on('mouse:interactive', (e, on) => {
  const w = dock.senderWin(e); if (!w || w.isDestroyed() || isParked(w)) return;
  mst(w).r = !!on;
  // survol signalé par le rendu : appliqué tout de suite (réactivité), le sondage le confirme ou l'annule
  if (on) { const s = mst(w); if (!s.eff) { s.eff = true; w.setIgnoreMouseEvents(false, { forward: true }); } }
});
ipcMain.on('window:focusable', (e, on) => {
  const w = dock.senderWin(e); if (!w || w.isDestroyed()) return;
  w.setFocusable(!!on);
  if (on) w.focus();
  applyMouse(w, true);
});
ipcMain.on('panel:state', (e, open) => {
  const w = dock.senderWin(e);
  if (w === S.win) S.panelOpen = !!open;
  for (const d of S.secondary.values()) if (d.win === w) d.panelOpen = !!open; // dock secondaire déverrouillé : reste affiché panneau ouvert
});

Object.assign(module.exports, { applyMouse, release, watchDockHover, mst });
