'use strict';
const { app, ipcMain, Notification } = require('electron');
const { log } = require('../core/log');
const S = require('../core/state');
const paths = require('../core/paths');
const timers = require('../core/timers');
const dock = require('../dock/windows');

// ---------------- Mises à jour automatiques (version installée seulement) ----------------
// Publiées sur GitHub Releases : téléchargées en arrière-plan (jamais pendant un jeu), installées en un clic
// depuis la barre, ou toutes seules à la fermeture d'AyBar. Les réglages et données restent dans %APPDATA%\aybar.
let updater = null;
const UPDATES_ON = (() => { try { return !!require(paths.PKG).aybarUpdates; } catch { return false; } })();
let updateState = { status: 'idle', version: null, progress: 0, error: '', current: app.getVersion(), packaged: app.isPackaged };
function setUpdate(patch) { updateState = { ...updateState, ...patch }; dock.send('update', updateState); }
function initUpdater() {
  if (!app.isPackaged) return;
  // mises à jour coupées tant qu'aucun dépôt de publication n'existe ("aybarUpdates": true dans package.json pour les activer)
  if (!UPDATES_ON) return setUpdate({ status: 'off' });
  try { ({ autoUpdater: updater } = require('electron-updater')); } catch (e) { return log('mises à jour indisponibles', e.message); }
  updater.autoDownload = true;
  updater.autoInstallOnAppQuit = false; // fait à la main dans before-quit (AyBar quitte avec app.exit)
  updater.logger = { info: () => {}, warn: (m) => log('maj', m), error: (m) => log('maj erreur', String(m).slice(0, 300)), debug: () => {} };
  updater.on('checking-for-update', () => setUpdate({ status: 'checking', error: '' }));
  updater.on('update-not-available', () => setUpdate({ status: 'latest', checkedAt: Date.now() }));
  updater.on('update-available', (i) => { log('mise à jour disponible', i.version); setUpdate({ status: 'downloading', version: i.version, progress: 0 }); });
  updater.on('download-progress', (p) => setUpdate({ status: 'downloading', progress: Math.round(p.percent || 0) }));
  updater.on('update-downloaded', (i) => {
    log('mise à jour prête', i.version);
    setUpdate({ status: 'ready', version: i.version, progress: 100, notes: typeof i.releaseNotes === 'string' ? i.releaseNotes.replace(/<[^>]+>/g, '').trim().slice(0, 600) : '' });
    try { new Notification({ title: `AyBar ${i.version} est prête`, body: 'Clique sur Réglages → Mettre à jour, ou elle s\'installera à la prochaine fermeture.', silent: true }).show(); } catch {}
  });
  updater.on('error', (e) => setUpdate({ status: 'error', error: /404|net::|ENOTFOUND|ETIMEDOUT|ECONN/i.test(String(e && e.message)) ? 'Hors ligne ou serveur injoignable' : 'Échec de la vérification' }));
  const tick = () => { if (!S.fullscreen && updateState.status !== 'ready' && updateState.status !== 'downloading') updater.checkForUpdates().catch(() => {}); };
  setTimeout(tick, 30e3);
  timers.every(4 * 3600e3, tick);
}
let installing = false;
function installUpdate() {
  if (!updater || updateState.status !== 'ready') return false;
  installing = true;
  app.quit(); // before-quit restaure la barre Windows puis lance l'installation (silencieuse, AyBar relancée)
  return true;
}
ipcMain.handle('update:get', () => updateState);
ipcMain.handle('update:check', () => { if (!updater) return updateState; updater.checkForUpdates().catch(() => {}); return updateState; });
ipcMain.handle('update:install', () => installUpdate());

function checkUpdates() { if (updater) updater.checkForUpdates().catch(() => {}); }
// À la fermeture : installe la mise à jour téléchargée (silencieuse, AyBar relancée si demandé depuis la barre)
function installOnQuit() {
  if (!updater || updateState.status !== 'ready') return false;
  try { updater.quitAndInstall(true, installing); return true; } catch (e) { log('installation maj', e.message); return false; }
}

Object.assign(module.exports, { initUpdater, installOnQuit, checkUpdates, UPDATES_ON });
