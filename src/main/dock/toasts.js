'use strict';
// Bulles d'AyBar (rappels, alertes, sonnerie) : n'importe quel dock les demande, ce module choisit le dock qui les montre.
// Réglages → Écrans : un écran choisi, ou « Auto » = l'écran principal, sauf s'il est couvert par un jeu ou une vidéo
// plein écran. Un dock rangé (plein écran, masquage automatique) ne montre rien : le suivant visible prend la bulle.
// Les boutons d'une bulle reviennent au dock qui l'a demandée (c'est lui qui sait quoi faire).
const { ipcMain, webContents } = require('electron');
const { config } = require('../core/config');
const S = require('../core/state');
const dock = require('./windows');
const { log } = require('../core/log');

function target() {
  const main = { key: '', win: S.win, shown: !S.parked && !S.fullscreen };
  const docks = [main, ...[...S.secondary.values()].map((d) => ({ key: d.key, win: d.win, shown: !d.away }))]
    .filter((d) => d.win && !d.win.isDestroyed());
  const want = config.toastScreen === 'auto' || config.toastScreen == null ? '' : config.toastScreen;
  const order = [...docks.filter((d) => d.key === want), ...docks.filter((d) => d.key !== want)];
  const d = order.find((x) => x.shown) || order[0] || {};
  if (d.key) log('bulle sur l\'écran ' + d.key);
  return d.win;
}

// Bulle demandée par le processus principal (sans action) : se retire seule après ms
function show(t, ms) {
  const w = target();
  if (!w) return;
  const id = 'main-' + Date.now();
  w.webContents.send('toast', { id, title: t.title, body: t.body || '', color: t.color || '#0a84ff', icon: t.icon || 'calendar', img: '', keep: false, cls: '',
    buttons: [{ label: 'Fermer', primary: true }], from: 0 });
  if (ms) setTimeout(() => dock.send('toast:close', id), ms);
}

ipcMain.handle('toast:show', (e, t) => {
  const w = target();
  if (w) w.webContents.send('toast', { ...t, from: e.sender.id });
});
ipcMain.handle('toast:act', (_e, { id, i, from }) => {
  const wc = webContents.fromId(from);
  if (wc && !wc.isDestroyed()) wc.send('toast:act', { id, i });
});
ipcMain.handle('toast:close', (_e, id) => dock.send('toast:close', id));

module.exports = { show };
