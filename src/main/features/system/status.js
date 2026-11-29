'use strict';
const { ipcMain, screen } = require('electron');
const proc = require('../../core/proc');
const { log } = require('../../core/log');
const native = require('../../platform/native');
const dock = require('../../dock/windows');
const S = require('../../core/state');

// ---------------- Coin système (son, icônes cachées, clavier, réseau, média) ----------------
// Second helper dédié : les appels lents (média, réseau) ne retardent jamais la liste des fenêtres.
const sys = native.sys;
let trayGen = 0, trayList = [];
sys.onEvent = (m) => { if (m.event === 'tray') refreshTray(); };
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

// État léger sondé chaque seconde par le dock : son, langue, débit réseau
let netPrev = null, netRates = { rx: 0, tx: 0 }, wifiInfo = null, wifiAt = 0;
function wifiDetails() {
  if (Date.now() - wifiAt < (S.panelOpen ? 30e3 : 300e3)) return; // netsh : toutes les 5 min, 30 s panneau ouvert
  wifiAt = Date.now();
  // netsh directement (pas de PowerShell lancé pour ça), sortie en UTF-8 pour les accents
  proc.run('cmd.exe', ['/d', '/c', 'chcp 65001>nul & netsh wlan show interfaces'], 6000).then(({ out }) => {
    const s = out;
    const g = (re) => { const m = s.match(re); return m ? m[1].trim() : ''; };
    const ssid = g(/^\s*SSID\s*:\s*(.+)$/m);
    wifiInfo = ssid ? { ssid, signal: +g(/^\s*Signal\s*:\s*(\d+)\s*%/m) || 0, band: g(/^\s*(?:Bande|Band)\s*:\s*(.+)$/m), rate: g(/^\s*(?:Débit de réception|Receive rate)[^:]*:\s*(.+)$/m) } : null;
  });
}
ipcMain.handle('sys:status', async () => {
  const [audio, kbd, nets] = await Promise.all([
    sys.call('audio').catch(() => null),
    sys.call('kbd', { excludePid: process.pid }).catch(() => null),
    sys.call('net').catch(() => []),
  ]);
  const up = (nets || []).filter((n) => n.up && n.gw);
  const main = up.find((n) => !n.wifi) || up[0] || null;
  const now = Date.now();
  const tot = up.reduce((a, n) => ({ rx: a.rx + n.rx, tx: a.tx + n.tx }), { rx: 0, tx: 0 });
  if (netPrev && now > netPrev.at) {
    const dt = (now - netPrev.at) / 1000;
    netRates = { rx: Math.max(0, (tot.rx - netPrev.rx) / dt), tx: Math.max(0, (tot.tx - netPrev.tx) / dt) };
  }
  netPrev = { ...tot, at: now };
  if (main && main.wifi) wifiDetails(); else wifiInfo = null;
  return { audio, kbd, net: { main, list: nets, rates: netRates, wifi: main && main.wifi ? wifiInfo : null } };
});
ipcMain.handle('audio:full', () => sys.call('audio-full'));
ipcMain.handle('audio:peaks', () => sys.call('audio-peaks', {}, 1500));
ipcMain.handle('audio:set', (_e, { target, key, vol, mute }) => {
  const a = { vol: vol == null ? -1 : vol, mute: mute == null ? -1 : mute ? 1 : 0 };
  if (target === 'app') return sys.call('audio-app', { key, ...a });
  return sys.call(target === 'mic' ? 'audio-mic' : 'audio-out', a);
});
ipcMain.handle('audio:device', (_e, id) => sys.call('audio-device', { id }));
ipcMain.handle('kbd:set', (_e, hkl) => sys.call('kbd-set', { excludePid: process.pid, hkl: Number(hkl) }));
ipcMain.handle('tray:list', async () => { if (!trayList.length) await refreshTray(); return trayList; });
ipcMain.handle('tray:click', async (_e, { key, button }) => {
  const p = screen.dipToScreenPoint(screen.getCursorScreenPoint());
  const r = await sys.call('tray-click', { key, button, x: Math.round(p.x), y: Math.round(p.y) }).catch((e) => ({ err: String(e) }));
  log('tray-click', button, JSON.stringify(r));
  return r;
});
ipcMain.handle('media:get', () => sys.call('media', {}, 6000).catch(() => null));
ipcMain.handle('media:cmd', (_e, c) => sys.call('media-cmd', { cmd: c }, 6000).catch(() => null));
ipcMain.handle('sys:notifications', () => native.call('combo', { a: 0x5b, b: 0x4e }));   // Win+N
ipcMain.handle('sys:quicksettings', () => native.call('combo', { a: 0x5b, b: 0x41 }));   // Win+A

Object.assign(module.exports, { refreshTray });
