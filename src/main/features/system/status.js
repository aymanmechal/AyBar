'use strict';
// Coin système : état léger sondé chaque seconde par le dock (son, langue du clavier, réseau), réglages du son et du clavier.
// Second helper dédié (native.sys) : les appels lents ne retardent jamais la liste des fenêtres.
const { ipcMain } = require('electron');
const proc = require('../../core/proc');
const native = require('../../platform/native');
const S = require('../../core/state');

const sys = native.sys;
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
