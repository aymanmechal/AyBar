'use strict';
// Sonnerie du minuteur et des réveils, côté Windows : une notification remplacée à chaque tour de sonnerie (une seule
// dans le centre de notifications) et les LED de Lueur si l'option est cochée. Le dock principal décide du rythme et
// joue le son ; un clic sur la notification arrête l'alarme. Elle rallume les écrans du mode cinéma.
const { ipcMain, Notification, powerSaveBlocker } = require('electron');
const paths = require('../../core/paths');
const dock = require('../../dock/windows');
const lueur = require('../lueur');
const cinema = require('../cinema');

// Canal indépendant du minuteur : une aube ne doit pas masquer sa sonnerie.
ipcMain.handle('alarm:dawn', (_e, wake, progress) => {
  if (!wake) return lueur.dawn(null);
  if (wake.light === true && Number.isFinite(progress)) return lueur.dawn(wake, Math.max(0, Math.min(1, progress)));
});

// Contrairement au widget « Garder éveillé », laisse les écrans s'éteindre.
let awakeId = null, owner = null;
function release() {
  if (awakeId !== null) powerSaveBlocker.stop(awakeId);
  awakeId = null;
  if (owner) {
    owner.removeListener('destroyed', release);
    owner.removeListener('render-process-gone', release);
    owner = null;
  }
}
ipcMain.handle('alarm:awake', ({ sender }, on) => {
  if (on !== true) { release(); return; }
  if (sender === owner) return;
  release();
  awakeId = powerSaveBlocker.start('prevent-app-suspension');
  owner = sender;
  owner.once('destroyed', release);
  owner.once('render-process-gone', release);
});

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
