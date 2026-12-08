'use strict';
// Sauvegarde : un seul fichier JSON avec les réglages (config.json) et les données du rendu
// (tâches, notes, événements, minuteur… : clés « ay.* » du stockage local). Pour changer de PC ou réinstaller.
// Les barres enregistrées (config.savedBars) en font partie ; une seule barre s'exporte aussi en fichier .aybar.
const fs = require('fs');
const path = require('path');
const { app, ipcMain, dialog } = require('electron');
const { log } = require('../core/log');
const cfg = require('../core/config');
const dock = require('../dock/windows');
const { expandEnv } = require('../core/util');

// propres à ce PC (chemins, disques, comptes Claude) : jamais exportés ni importés.
// Les barres par écran (widgetsScreens) sont exportées : remises telles quelles sur le même PC ; ailleurs leurs clés
// (positions des écrans) ne correspondent à rien et chaque écran secondaire prend widgetsSecondary, comme avant.
const LOCAL = ['installedOnce', 'welcomed', 'seenVersion', 'newsRead', 'launchAtLogin', 'taskbarMode', 'claudeDirs', 'claudeHidden', 'claudeNames', 'claudeMain', 'disks'];
const strip = (c) => Object.fromEntries(Object.entries(c).filter(([k]) => !LOCAL.includes(k)));

ipcMain.handle('data:export', async (e, local) => {
  const day = new Date().toISOString().slice(0, 10);
  const { canceled, filePath } = await dialog.showSaveDialog(dock.senderWin(e), {
    title: 'Exporter mon compte AyBar', defaultPath: `Compte-AyBar-${day}.json`, filters: [{ name: 'Compte AyBar', extensions: ['json'] }] });
  if (canceled || !filePath) return null;
  try { fs.writeFileSync(filePath, JSON.stringify({ aybar: 1, version: app.getVersion(), date: day, config: strip(cfg.config), local }, null, 2)); }
  catch (err) { log('export', err.message); return { error: `Impossible d'écrire le fichier (${err.code || err.message})` }; } // dossier protégé, clé pleine…
  log('données exportées', filePath);
  return { ok: true };
});

// Renvoie les données du rendu à réécrire (le rendu se recharge ensuite), ou un message d'erreur
ipcMain.handle('data:import', async (e) => {
  const { canceled, filePaths } = await dialog.showOpenDialog(dock.senderWin(e), {
    title: 'Importer un compte AyBar', properties: ['openFile'], filters: [{ name: 'Compte AyBar', extensions: ['json'] }] });
  if (canceled || !filePaths[0]) return null;
  let j;
  try { j = JSON.parse(fs.readFileSync(filePaths[0], 'utf8')); } catch { return { error: 'Fichier illisible' }; }
  if (!j || j.aybar !== 1 || !j.config || typeof j.config !== 'object' || Array.isArray(j.config)) return { error: 'Ce fichier n\'est pas un compte AyBar' };
  // remplace réglages, tâches, notes et événements de ce PC : on demande d'abord
  const { response } = await dialog.showMessageBox(dock.senderWin(e), {
    type: 'question', title: 'AyBar · Importer', buttons: ['Remplacer', 'Annuler'], defaultId: 0, cancelId: 1,
    message: 'Remplacer tes réglages, tâches, notes et événements ?', detail: `Par ceux de la sauvegarde${j.date ? ' du ' + j.date.split('-').reverse().join('/') : ''}. Ce qui est sur ce PC sera perdu.` });
  if (response !== 0) return null;
  const mine = Object.fromEntries(LOCAL.filter((k) => k in cfg.config).map((k) => [k, cfg.config[k]]));
  const next = cfg.migrate({ ...strip(j.config), ...mine }).config;   // une sauvegarde d'une ancienne version passe par les mêmes migrations
  const exists = (p) => !p || /^shell:|^[a-z]+:\/\//i.test(p) || fs.existsSync(expandEnv(p));
  // apps absentes de ce PC : retirées (aussi dans les dossiers et sous-dossiers)
  const keep = (l) => l.filter((p) => !p || typeof p !== 'object' || exists(p.path)).map((p) => (p && Array.isArray(p.apps) ? { ...p, apps: keep(p.apps) } : p));
  if (Array.isArray(next.pins)) next.pins = keep(next.pins);
  // mode d'abord : le changement de mode remet la barre enregistrée de ce mode, que la sauvegarde remplace ensuite
  if (next.profile && next.profile !== cfg.config.profile) cfg.update({ profile: next.profile });
  // seulement ce qui change (sinon « démarrage avec Windows » ou la barre Windows seraient réappliqués pour rien)
  cfg.update(Object.fromEntries(Object.entries(next).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(cfg.config[k]))));
  log('données importées', filePaths[0]);
  return { local: j.local && typeof j.local === 'object' ? j.local : {} };
});

// Barres enregistrées (mode personnalisation) : le rendu prépare et relit le fichier .aybar, ici seulement la boîte de dialogue
ipcMain.handle('bars:export', async (e, title, text) => {
  const name = String(title || 'Barre').replace(/[<>:"/\\|?*\x00-\x1f]/g, ' ').trim() || 'Barre';
  const { canceled, filePath } = await dialog.showSaveDialog(dock.senderWin(e), {
    title: 'Exporter une barre AyBar', defaultPath: path.join(app.getPath('documents'), `${name}.aybar`), filters: [{ name: 'Barre AyBar', extensions: ['aybar'] }] });
  if (canceled || !filePath) return null;
  try { fs.writeFileSync(filePath, text); }
  catch (err) { log('barre : export', err.message); return { error: `Impossible d'écrire le fichier (${err.code || err.message})` }; }
  log('barre exportée', filePath);
  return { ok: true, file: path.basename(filePath) };
});
ipcMain.handle('bars:import', async (e) => {
  const { canceled, filePaths } = await dialog.showOpenDialog(dock.senderWin(e), {
    title: 'Importer une barre AyBar', properties: ['openFile'], filters: [{ name: 'Barre AyBar', extensions: ['aybar', 'json'] }] });
  if (canceled || !filePaths[0]) return null;
  const file = path.basename(filePaths[0]);
  try {
    if (fs.statSync(filePaths[0]).size > 256 * 1024) return { error: `« ${file} » est trop gros pour être une barre AyBar.` };
    return { text: fs.readFileSync(filePaths[0], 'utf8'), file };
  } catch (err) { return { error: `Impossible de lire « ${file} » (${err.code || err.message}).` }; }
});
