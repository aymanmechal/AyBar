'use strict';
const { app, ipcMain, shell, Notification } = require('electron');
const { spawn } = require('child_process');
const native = require('../../platform/native');
const paths = require('../../core/paths');

ipcMain.handle('notify', (_e, { title, body }) => {
  if (Notification.isSupported()) new Notification({ title, body, icon: paths.TRAY_ICON }).show();
});
// une seule touche en attente par bouton : au 1er lancement (hôte natif en compilation), trois clics sur Démarrer
// partiraient d'un coup et le menu s'ouvrirait puis se refermerait
const waiting = new Set();
const once = (name, fn) => () => {
  if (waiting.has(name)) return null;
  waiting.add(name);
  return fn().finally(() => waiting.delete(name));
};
ipcMain.handle('sys:start', once('start', () => native.call('key', { vk: 0x5b })));                 // touche Windows
ipcMain.handle('sys:search', once('search', () => native.call('combo', { a: 0x5b, b: 0x53 })));    // Win+S
ipcMain.handle('sys:taskview', once('taskview', () => native.call('combo', { a: 0x5b, b: 0x09 }))); // Win+Tab
ipcMain.handle('sys:desktop', once('desktop', () => native.call('combo', { a: 0x5b, b: 0x44 })));  // Win+D
ipcMain.handle('sys:open', (_e, target) => {
  if (/^(https?|ms-settings|mailto|ms-screenclip|ms-clock|ms-taskmanager):/i.test(target)) return shell.openExternal(target);
  if (/^shell:/i.test(target)) return spawn('explorer.exe', [target], { detached: true, stdio: 'ignore' }).unref();
  return shell.openPath(target);
});
ipcMain.handle('sys:quit', () => app.quit());
