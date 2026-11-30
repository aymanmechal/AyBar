'use strict';
const { screen } = require('electron');
const cfg = require('../core/config');
const { config } = cfg;
const S = require('../core/state');
const native = require('../platform/native');
const dock = require('./windows');
const power = require('./power');

// ---------------- Fenêtre maximisée : le dock devient une barre pleine largeur ----------------
// Le contenu ne bouge pas : seul le fond s'étire jusqu'aux bords (plus de bandes vides autour de la pilule).
// S'étend dès la 1re détection, se rétracte après 2 (pas de clignotement en changeant de fenêtre).
const maxState = new WeakMap(); // BrowserWindow -> { cur, n }
let maxBusy = false, maxTick = 0;
async function checkMaximized() {
  if (!S.win || maxBusy || power.idle()) return;
  if (S.ecoOn && ++maxTick % 2) return; // économie : toutes les 0,5 s au lieu de 0,25 s
  const docks = [[S.win, screen.getPrimaryDisplay(), S.away], ...[...S.secondary.values()].map((d) => [d.win, d.display, d.away])];
  // aucun dock ne peut s'étendre (tous cachés, ou espace non réservé) : pas d'aller-retour avec le helper
  const useful = config.expandOnMax !== false && config.reserveSpace !== false && docks.some(([w, disp, hidden]) => w && !hidden && !disp.fake);
  maxBusy = true;
  let mons = [];
  try { if (useful) mons = await native.call('zoomed', { excludePid: process.pid }); }
  catch { maxBusy = false; return; }
  maxBusy = false;
  for (const [w, disp, hidden] of docks) {
    if (!w || w.isDestroyed()) continue;
    const want = !hidden && !disp.fake && config.reserveSpace !== false && mons.includes(dock.monKey(disp));
    const s = maxState.get(w) || { cur: false, n: 0 };
    maxState.set(w, s);
    if (want === s.cur) { s.n = 0; continue; }
    if (want || hidden || config.expandOnMax === false || ++s.n >= 2) { s.cur = want; s.n = 0; w.webContents.send('dock:max', want); }
  }
}

cfg.events.on('change', (p) => { if ('expandOnMax' in p || 'reserveSpace' in p) checkMaximized(); });

Object.assign(module.exports, { checkMaximized, maxState });
