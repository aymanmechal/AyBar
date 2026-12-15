'use strict';
// Garder éveillé : l'écran ne s'éteint pas et le PC ne se met pas en veille (comme PowerToys Awake),
// pour une durée choisie ou sans limite. Pas gardé d'un lancement à l'autre : AyBar fermé = veille normale.
const { ipcMain, powerSaveBlocker } = require('electron');
const { log } = require('../../core/log');
const dock = require('../../dock/windows');

let blocker = null, timer = null;
let state = { on: false, minutes: 0, from: 0, until: 0 };   // until = 0 : sans limite

function stop() {
  clearTimeout(timer); timer = null;
  if (blocker !== null && powerSaveBlocker.isStarted(blocker)) powerSaveBlocker.stop(blocker);
  blocker = null;
  if (state.on) log('éveil : arrêté');
  state = { on: false, minutes: 0, from: 0, until: 0 };
}

// minutes > 0 : durée ; -1 : sans limite ; 0 : arrêt
function set(minutes) {
  const m = Number(minutes) || 0;
  stop();
  if (m) {
    // prevent-display-sleep empêche aussi la veille du PC (ES_DISPLAY_REQUIRED | ES_SYSTEM_REQUIRED)
    blocker = powerSaveBlocker.start('prevent-display-sleep');
    state = { on: true, minutes: m, from: Date.now(), until: m > 0 ? Date.now() + m * 60e3 : 0 };
    if (m > 0) timer = setTimeout(() => { stop(); dock.send('awake', state); }, m * 60e3);
    log('éveil : activé', m > 0 ? m + ' min' : 'sans limite', powerSaveBlocker.isStarted(blocker) ? '(bloqueur actif)' : '(bloqueur refusé)');
  }
  dock.send('awake', state);
  return state;
}

ipcMain.handle('awake:get', () => state);
ipcMain.handle('awake:set', (_e, minutes) => set(minutes));

// bouton Raccourcis : sans limite, ou retour à la veille normale
module.exports = { toggle: () => set(state.on ? 0 : -1) };
