'use strict';
const { app, Menu, Tray, nativeImage } = require('electron');
const S = require('../core/state');
const paths = require('../core/paths');
const updates = require('./updates');
const modes = require('../core/modes');

// ---------------- Tray ----------------
let tray = null;
function createTray() {
  const img = nativeImage.createFromPath(paths.TRAY_ICON);
  tray = new Tray(img.isEmpty() ? nativeImage.createEmpty() : img);
  tray.setToolTip('AyBar');
  // menu reconstruit à chaque ouverture : le mode coché reste juste
  const build = () => Menu.buildFromTemplate([
    { label: 'Mode', submenu: modes.menuItems() },
    { type: 'separator' },
    { label: 'Recharger le dock', click: () => { if (S.win) S.win.reload(); for (const d of S.secondary.values()) if (!d.win.isDestroyed()) d.win.reload(); } },
    { label: 'Rechercher des mises à jour', visible: app.isPackaged && updates.UPDATES_ON, click: updates.checkUpdates },
    { label: 'Outils de développement', visible: !app.isPackaged, click: () => S.win && S.win.webContents.openDevTools({ mode: 'detach' }) },
    { type: 'separator' },
    { label: 'Quitter AyBar (restaure la barre Windows)', click: () => app.quit() },
  ]);
  tray.setContextMenu(build());
  require('../core/config').events.on('change', (p) => { if ('profile' in p) tray.setContextMenu(build()); });
}

Object.assign(module.exports, { createTray });
