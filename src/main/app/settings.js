'use strict';
// Réglages lus et enregistrés par le rendu. Chaque module réagit lui-même aux options qui le concernent
// (cfg.events 'change') : rien à ajouter ici.
const { ipcMain } = require('electron');
const cfg = require('../core/config');

ipcMain.handle('config:get', () => cfg.config);
ipcMain.handle('config:set', (_e, patch) => cfg.update(patch || {}));
