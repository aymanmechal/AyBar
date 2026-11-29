'use strict';
// Presse-papiers (texte) pour le widget Extraits : lu et écrit par le processus principal,
// qui n'a pas besoin que le dock ait le focus clavier.
const { ipcMain, clipboard } = require('electron');

ipcMain.handle('clip:read', () => clipboard.readText());
ipcMain.handle('clip:write', (_e, text) => { clipboard.writeText(String(text ?? '')); return true; });
