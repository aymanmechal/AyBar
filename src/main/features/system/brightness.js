'use strict';
const { ipcMain } = require('electron');
const native = require('../../platform/native');

// ---------------- Luminosité des écrans ----------------
// Écran intégré (portable) par WMI, écrans externes par DDC/CI : voir AySys.Brightness (system.ps1).
// DDC/CI est lent (~50 ms par écran) : pendant un glisser, seule la dernière valeur demandée est envoyée.
const want = new Map();
let busy = false;
async function flush() {
  if (busy) return;
  busy = true;
  while (want.size) {
    const [id, value] = want.entries().next().value;
    want.delete(id);
    await native.sys.call('brightness-set', { id, value }, 6000).catch(() => {});
  }
  busy = false;
}
ipcMain.handle('bright:get', () => native.sys.call('brightness', {}, 6000).catch(() => []));
ipcMain.handle('bright:set', (_e, id, value) => { want.set(String(id), Math.round(value)); return flush(); });
