'use strict';
// Raccourcis : touche du clavier d'un bouton (b.hotkey, « Ctrl+Alt+M ») qui le lance de partout, même en jeu.
// Raccourcis globaux d'Electron, repris à chaque changement des boutons. Une combinaison déjà prise par une autre
// app (ou par un autre bouton) est notée dans `taken` : l'éditeur le dit.
const { ipcMain, globalShortcut } = require('electron');
const cfg = require('../../core/config');
const { log } = require('../../core/log');
const { toAccel } = require('./keys');

let mine = [];   // combinaisons prises par AyBar pour les boutons
let taken = [];  // ids des boutons dont la touche n'a pas pu être prise

function apply(run) {
  for (const a of mine) globalShortcut.unregister(a);
  mine = []; taken = [];
  for (const b of cfg.config.deckButtons || []) {
    if (!b.hotkey) continue;
    const a = toAccel(b.hotkey);
    let ok = false;
    try { ok = !!a && !mine.includes(a) && globalShortcut.register(a, () => run(b.id)); } catch (e) { log('raccourcis : touche', b.hotkey, e.message); }
    if (ok) mine.push(a); else taken.push(b.id);
  }
  if (mine.length || taken.length) log('raccourcis : touches', mine.length, 'prise(s)', taken.length ? `, ${taken.length} refusée(s)` : '');
}

function init(run) {
  cfg.events.once('loaded', () => apply(run));
  cfg.events.on('change', (p) => { if ('deckButtons' in p) apply(run); });
}
ipcMain.handle('deck:taken', () => taken);

module.exports = { init };
