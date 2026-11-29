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
  updater.on('update-not-available', () => { setUpdate({ status: 'latest', checkedAt: Date.now() }); manualDone('AyBar est à jour', `Version ${app.getVersion()}`); });
  updater.on('update-available', (i) => {
    log('mise à jour disponible', i.version); progressAt = Date.now();
    setUpdate({ status: 'downloading', version: i.version, progress: 0 });
    manualDone(`AyBar ${i.version} est disponible`, 'Téléchargement en cours, tu seras prévenu quand elle sera prête.');
  });
  updater.on('download-progress', (p) => { progressAt = Date.now(); setUpdate({ status: 'downloading', progress: Math.round(p.percent || 0) }); });
  updater.on('update-downloaded', (i) => {
    log('mise à jour prête', i.version);
    setUpdate({ status: 'ready', version: i.version, progress: 100, notes: typeof i.releaseNotes === 'string' ? i.releaseNotes.replace(/<[^>]+>/g, '').trim().slice(0, 600) : '' });
    try { new Notification({ title: `AyBar ${i.version} est prête`, body: 'Clique sur Réglages → Mettre à jour, ou elle s\'installera à la prochaine fermeture.', silent: true }).show(); } catch {}
  });
  updater.on('error', (e) => {
    const m = String(e && e.message);
    const error = updateState.status === 'downloading' ? 'Téléchargement échoué · nouvel essai plus tard'
      : /\b404\b|latest\.yml/i.test(m) ? 'Aucune version publiée pour l\'instant'
      : /net::|ENOTFOUND|ETIMEDOUT|ECONN|EAI_AGAIN/i.test(m) ? 'Hors ligne ou serveur injoignable' : 'Échec de la vérification';
    setUpdate({ status: 'error', error });
    manualDone('AyBar · Mises à jour', error);
  });
  // téléchargement figé sans erreur (réseau coupé net) : on le dit et la prochaine vérification réessaie
  timers.every(60e3, () => {
    if (updateState.status === 'downloading' && Date.now() - progressAt > 10 * 60e3) { log('maj : téléchargement bloqué'); setUpdate({ status: 'error', error: 'Téléchargement bloqué · nouvel essai plus tard' }); }
  });
  const tick = () => { if (!S.fullscreen && updateState.status !== 'ready' && updateState.status !== 'downloading') updater.checkForUpdates().catch(() => {}); };
  setTimeout(tick, 30e3);
  timers.every(4 * 3600e3, tick);
}
let progressAt = 0;
// « Rechercher des mises à jour » du menu de l'icône : le résultat est montré par une notification
let manual = false;
function manualDone(title, body) {
  if (!manual) return;
  manual = false;
  try { new Notification({ title, body, silent: true }).show(); } catch {}
}
let installing = false;
function installUpdate() {
  if (!updater || updateState.status !== 'ready') return { error: 'Mise à jour plus disponible · clique sur Vérifier' };
  installing = true;
  app.quit(); // before-quit restaure la barre Windows puis lance l'installation (silencieuse, AyBar relancée)
  return { ok: true };
}
ipcMain.handle('update:get', () => updateState);
ipcMain.handle('update:check', () => { if (!updater) return updateState; updater.checkForUpdates().catch(() => {}); return updateState; });
ipcMain.handle('update:install', () => installUpdate());

function checkUpdates() { if (updater) { manual = true; updater.checkForUpdates().catch(() => {}); } }
// À la fermeture : installe la mise à jour téléchargée (silencieuse, AyBar relancée si demandé depuis la barre)
function installOnQuit() {
  if (!updater || updateState.status !== 'ready') return false;
  try { updater.quitAndInstall(true, installing); return true; } catch (e) {
    log('installation maj', e.message);
    if (installing) app.relaunch(); // demandée depuis la barre : AyBar revient, même sans mise à jour
    return false;
  }
}

Object.assign(module.exports, { initUpdater, installOnQuit, checkUpdates, UPDATES_ON });
