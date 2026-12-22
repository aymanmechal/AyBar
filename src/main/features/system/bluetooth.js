'use strict';
// Bluetooth : appareils appairés, recherche, appairage, connexion (panneau Réseau, widget AirPods).
const { ipcMain } = require('electron');
const native = require('../../platform/native');
const bus = require('../../core/bus');
const airpods = require('./airpods');

const sys = native.sys;
let btScanning = false;
// dock rechargé sans avoir fermé son panneau : la recherche s'arrête
bus.on('dock:loaded', () => {
  if (btScanning) { btScanning = false; sys.call('bt-scan', { on: false }).catch(() => {}); }
});
// bt : { radio: 'On' | 'Off' | 'Disabled' | 'absent', devices: [...] } ; null si le helper n'a pas le Bluetooth
// AirPods : `model` et `pods` (batteries, voir airpods.js) en plus
ipcMain.handle('bt:get', async () => {
  const b = await sys.call('bt', {}, 15000);
  if (b && b.radio === 'On') await airpods.attach(b.devices);
  return b;
});
ipcMain.handle('bt:radio', (_e, on) => sys.call('bt-radio', { on: !!on }, 15000));
ipcMain.handle('bt:scan', (_e, on) => { btScanning = !!on; return sys.call('bt-scan', { on: !!on }, 10000); });
ipcMain.handle('bt:pair', (_e, id) => sys.call('bt-pair', { id: String(id) }, 10000));
ipcMain.handle('bt:connect', (_e, { id, on }) => sys.call('bt-connect', { id: String(id), on: !!on }, 25000));
ipcMain.handle('bt:forget', (_e, id) => sys.call('bt-forget', { id: String(id) }, 20000));
