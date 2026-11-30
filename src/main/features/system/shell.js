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
// Linux : Super seul ouvre la vue d'ensemble ou le lanceur (GNOME, KDE…), avec la recherche
const LINUX = native.Native.linux;
ipcMain.handle('sys:search', once('search', () => (LINUX ? native.call('key', { vk: 0x5b }) : native.call('combo', { a: 0x5b, b: 0x53 }))));    // Win+S
ipcMain.handle('sys:taskview', once('taskview', () => (LINUX ? native.call('key', { vk: 0x5b }) : native.call('combo', { a: 0x5b, b: 0x09 })))); // Win+Tab
ipcMain.handle('sys:desktop', once('desktop', () => native.call('combo', { a: 0x5b, b: 0x44 })));  // Win+D
ipcMain.handle('sys:notifications', () => native.call('combo', { a: 0x5b, b: 0x4e }));   // Win+N
ipcMain.handle('sys:quicksettings', () => native.call('combo', { a: 0x5b, b: 0x41 }));   // Win+A
ipcMain.handle('sys:open', (_e, target) => {
  if (/^(https?|ms-settings|mailto|ms-screenclip|ms-clock|ms-taskmanager):/i.test(target)) return shell.openExternal(target);
  if (/^shell:/i.test(target)) {
    // dossiers spéciaux de l'Explorateur ; ailleurs seule la corbeille a un équivalent (trash:/// du gestionnaire de fichiers)
    if (process.platform !== 'win32') return /^shell:RecycleBinFolder$/i.test(target) ? shell.openExternal('trash:///') : null;
    return spawn('explorer.exe', [target], { detached: true, stdio: 'ignore' }).unref();
  }
  return shell.openPath(target);
});
ipcMain.handle('sys:quit', () => app.quit());
