'use strict';
// Icônes cachées : liste de la zone de notification de Windows (lue par le helper du coin système) et clics relayés.
const { ipcMain, screen } = require('electron');
const { log } = require('../../core/log');
const native = require('../../platform/native');
const dock = require('../../dock/windows');

const sys = native.sys;
let trayGen = 0, trayList = [];
async function ensureTray() {
  await sys.start();
  if (trayGen !== sys.gen) { trayGen = sys.gen; await sys.call('tray-start').catch((e) => log('tray', e.message)); }
}
async function refreshTray() {
  try {
    await ensureTray();
    const l = await sys.call('tray');
    // on masque ce qu'AyBar affiche déjà (volume, réseau d'Explorer) et AyBar lui-même
    trayList = l.filter((t) => !(/\\explorer\.exe$/i.test(t.path) && (/%|réseau|network|internet|wi-?fi/i.test(t.tip) || !t.tip)) && t.pid !== process.pid && !/aybar/i.test(t.tip));
    dock.send('tray', trayList);
  } catch (e) { log('tray', e.message); }
}

ipcMain.handle('tray:list', async () => { if (!trayList.length) await refreshTray(); return trayList; });
ipcMain.handle('tray:click', async (_e, { key, button }) => {
  const p = screen.dipToScreenPoint(screen.getCursorScreenPoint());
  const r = await sys.call('tray-click', { key, button, x: Math.round(p.x), y: Math.round(p.y) }).catch((e) => ({ err: String(e) }));
  log('tray-click', button, JSON.stringify(r));
  return r;
});

Object.assign(module.exports, { refreshTray });
