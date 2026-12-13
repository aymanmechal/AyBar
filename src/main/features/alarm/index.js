'use strict';
// Sonnerie du minuteur et des réveils, côté Windows : une notification remplacée à chaque tour de sonnerie (une seule
// dans le centre de notifications) et les LED de Lueur si l'option est cochée. Le dock principal décide du rythme et
// joue le son ; un clic sur la notification arrête l'alarme. Elle rallume les écrans du mode cinéma.
const { ipcMain, Notification } = require('electron');
const paths = require('../../core/paths');
const dock = require('../../dock/windows');
const lueur = require('../lueur');
const cinema = require('../cinema');

let shown = null;
function hide() { if (shown) { try { shown.close(); } catch {} shown = null; } }

ipcMain.handle('alarm:ring', (_e, { title, body, lueur: glow }) => {
  lueur.alarmGlow(!!glow);
  cinema.wake(); // une alarme doit se voir, même en mode cinéma
  if (!Notification.isSupported()) return;
  hide();
  shown = new Notification({ title: String(title || 'AyBar'), body: String(body || ''), icon: paths.TRAY_ICON, silent: true });
  shown.on('click', () => dock.sendPrimary('alarm:clicked'));
  lueur.notifFrom('aybar:alarme', 'AyBar · Alarme', 'ff6b45');
  shown.show();
});
ipcMain.handle('alarm:stop', () => { hide(); lueur.alarmGlow(false); });
