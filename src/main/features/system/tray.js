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
// Après un clic droit relayé : suit le menu de l'app jusqu'à sa fermeture.
// « window » : une fenêtre a pris le premier plan (entrée du menu choisie, clic ailleurs) ; « self » : AyBar a repris le focus ;
// « none » : menu fermé sans rien ouvrir (Échap) : le dock reprend le focus, le panneau reste ouvert.
let menuGen = 0;
async function followMenu(w, pid) {
  const me = ++menuGen, t0 = Date.now();
  let seen = false;
  while (Date.now() - t0 < 120e3) {
    await new Promise((r) => setTimeout(r, 150));
    if (me !== menuGen) return 'replaced';
    const s = await sys.call('tray-menu', { pid, excludePid: process.pid }).catch(() => 'none');
    if (s === 'menu') { seen = true; continue; }
    if (!seen && Date.now() - t0 < 3000) continue; // menu pas encore ouvert (app lente)
    if (s === 'none' && !w.isDestroyed()) {
      const b = w.getNativeWindowHandle();
      await native.call('focus', { hwnd: Number(b.length >= 8 ? b.readBigUInt64LE(0) : b.readUInt32LE(0)), toggle: false }).catch(() => {});
      w.focus(); w.webContents.focus();
    }
    return s;
  }
  return 'none';
}
ipcMain.handle('tray:click', async (e, { key, button }) => {
  const p = screen.dipToScreenPoint(screen.getCursorScreenPoint());
  const r = await sys.call('tray-click', { key, button, x: Math.round(p.x), y: Math.round(p.y) }).catch((err) => ({ err: String(err) }));
  log('tray-click', button, JSON.stringify(r));
  if (button !== 'right' || !r || typeof r !== 'object' || r.err) return r;
  const t = trayList.find((x) => x.key === key);
  const menu = await followMenu(dock.senderWin(e), t ? t.pid : 0);
  log('tray-click menu', menu);
  return { ...r, menu };
});

Object.assign(module.exports, { refreshTray });
