'use strict';
const { app, Menu, Tray, nativeImage } = require('electron');
const S = require('../core/state');
const paths = require('../core/paths');
const updates = require('./updates');
const modes = require('../core/modes');
const dock = require('../dock/windows');
const troubleshoot = require('./troubleshoot');
const ctxMenu = require('../dock/menu');

// ---------------- Tray ----------------
let tray = null;
function createTray() {
  const img = nativeImage.createFromPath(paths.TRAY_ICON);
  tray = new Tray(img.isEmpty() ? nativeImage.createEmpty() : img);
  tray.setToolTip('AyBar');
  // clic sur l'icône (ou « Réglages AyBar ») : le dock se montre avec ses Réglages ouverts
  const settings = () => { if (S.win && !S.win.isDestroyed()) { require('../dock/away').keyboardFocus(); S.win.webContents.send('dock:cmd', { cmd: 'settings' }); } };
  tray.on('click', settings);
  const items = () => [
    { label: 'Réglages AyBar', click: settings },
    { label: 'Mode', submenu: modes.menuItems() },
    { type: 'separator' },
    { label: 'Replacer la barre', click: () => dock.replaceDocks() },
    { label: 'Redémarrer AyBar', click: troubleshoot.restart },
    { label: 'Recharger le dock', visible: !app.isPackaged, click: () => { if (S.win) S.win.reload(); for (const d of S.secondary.values()) if (!d.win.isDestroyed()) d.win.reload(); } },
    { label: 'Rechercher des mises à jour', visible: app.isPackaged && updates.UPDATES_ON && !updates.DEB, click: updates.checkUpdates },
    { label: 'Outils de développement', visible: !app.isPackaged, click: () => S.win && S.win.webContents.openDevTools({ mode: 'detach' }) },
    { type: 'separator' },
    { label: process.platform === 'win32' ? 'Quitter AyBar (restaure la barre Windows)' : 'Quitter AyBar', click: () => app.quit() },
  ];
  // Windows : le menu d'AyBar (dock/menu.js), au curseur, donc au-dessus de la zone de notification.
  // Ailleurs, Electron ne signale pas le clic droit sur l'icône : menu du système, reconstruit quand le mode change.
  if (process.platform === 'win32') tray.on('right-click', () => ctxMenu.popup(items()));
  else {
    tray.setContextMenu(Menu.buildFromTemplate(items()));
    require('../core/config').events.on('change', (p) => { if ('profile' in p) tray.setContextMenu(Menu.buildFromTemplate(items())); });
  }
}

Object.assign(module.exports, { createTray });
