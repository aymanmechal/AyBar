'use strict';
// Sauvegarde : un seul fichier JSON avec les réglages (config.json) et les données du rendu
// (tâches, notes, événements, minuteur… : clés « ay.* » du stockage local). Pour changer de PC ou réinstaller.
const fs = require('fs');
const { app, ipcMain, dialog } = require('electron');
const { log } = require('../core/log');
const cfg = require('../core/config');
const dock = require('../dock/windows');

const LOCAL = ['installedOnce', 'welcomed']; // propres à ce PC : jamais exportés ni importés
const strip = (c) => Object.fromEntries(Object.entries(c).filter(([k]) => !LOCAL.includes(k)));

ipcMain.handle('data:export', async (e, local) => {
  const day = new Date().toISOString().slice(0, 10);
  const { canceled, filePath } = await dialog.showSaveDialog(dock.senderWin(e), {
    title: 'Exporter les données AyBar', defaultPath: `AyBar-${day}.json`, filters: [{ name: 'Sauvegarde AyBar', extensions: ['json'] }] });
  if (canceled || !filePath) return false;
  fs.writeFileSync(filePath, JSON.stringify({ aybar: 1, version: app.getVersion(), date: day, config: strip(cfg.config), local }, null, 2));
  log('données exportées', filePath);
  return true;
});

// Renvoie les données du rendu à réécrire (le rendu se recharge ensuite), ou un message d'erreur
ipcMain.handle('data:import', async (e) => {
  const { canceled, filePaths } = await dialog.showOpenDialog(dock.senderWin(e), {
    title: 'Importer des données AyBar', properties: ['openFile'], filters: [{ name: 'Sauvegarde AyBar', extensions: ['json'] }] });
  if (canceled || !filePaths[0]) return null;
  let j;
  try { j = JSON.parse(fs.readFileSync(filePaths[0], 'utf8')); } catch { return { error: 'Fichier illisible' }; }
  if (!j || j.aybar !== 1 || typeof j.config !== 'object') return { error: 'Ce fichier n\'est pas une sauvegarde AyBar' };
  cfg.update(strip(j.config));
  log('données importées', filePaths[0]);
  return { local: j.local && typeof j.local === 'object' ? j.local : {} };
});
