'use strict';
// Presse-papiers : texte lu et écrit par le processus principal (qui n'a pas besoin que le dock ait le focus clavier),
// et historique de Windows (Win+V) pour le widget. AyBar n'enregistre rien : l'historique est lu quand le panneau est ouvert.
const { ipcMain, clipboard } = require('electron');
const native = require('../../platform/native');
const proc = require('../../core/proc');

ipcMain.handle('clip:read', () => clipboard.readText());
ipcMain.handle('clip:write', (_e, text) => { clipboard.writeText(String(text ?? '')); return true; });

// { enabled, items: [{ id, at, text, long } ou { id, at, img, w, h }] }, le plus récent en premier ; null sous Linux
ipcMain.handle('clip:history', () => (native.Native.linux ? null : native.sys.call('clip-history', {}, 15000)));
ipcMain.handle('clip:use', (_e, id) => native.sys.call('clip-use', { id: String(id) }));
ipcMain.handle('clip:del', (_e, id) => native.sys.call('clip-del', { id: String(id) }));
// même valeur que le bouton « Activer » de Win+V
ipcMain.handle('clip:enable', () => (native.Native.windows
  ? proc.run('reg', ['add', 'HKCU\\Software\\Microsoft\\Clipboard', '/v', 'EnableClipboardHistory', '/t', 'REG_DWORD', '/d', '1', '/f'], 8000).then((r) => r.ok)
  : native.sys.call('clip-enable')));
