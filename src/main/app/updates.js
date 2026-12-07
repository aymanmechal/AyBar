'use strict';
const { app, ipcMain, Notification, powerMonitor } = require('electron');
const cfg = require('../core/config');
const { config } = cfg;
const { log } = require('../core/log');
const S = require('../core/state');
const paths = require('../core/paths');
const timers = require('../core/timers');
const dock = require('../dock/windows');

// ---------------- Mises à jour automatiques (version installée seulement) ----------------
// Publiées sur GitHub Releases : téléchargées en arrière-plan (jamais pendant un jeu), installées en un clic
// depuis la barre, ou toutes seules à la fermeture d'AyBar. Les réglages et données restent dans %APPDATA%\aybar.
let updater = null;
const PKG = (() => { try { return require(paths.PKG); } catch { return {}; } })();
const UPDATES_ON = !!PKG.aybarUpdates;
// Linux : seule l'AppImage se remplace toute seule (APPIMAGE posé par son lanceur) ; le .deb se met à jour à la main
const DEB = process.platform === 'linux' && !process.env.APPIMAGE;
const RELEASES = PKG.homepage + '/releases/latest';
// news : bulle des nouveautés après une mise à jour (version installée ; AYBAR_TEST_NEWS=1 pour les tests)
// welcome : accueil en trois étapes à l'installation neuve (version installée ; AYBAR_TEST_WELCOME=1 pour les tests).
// Les lancements de développement et de test (npm start, smoke, ui-test, robust-test) ne le montrent jamais.
let updateState = { status: 'idle', version: null, progress: 0, error: '', current: app.getVersion(), packaged: app.isPackaged, home: PKG.homepage, site: PKG.aybarSite,
  news: app.isPackaged || !!process.env.AYBAR_TEST_NEWS, welcome: app.isPackaged || !!process.env.AYBAR_TEST_WELCOME };
function setUpdate(patch) { updateState = { ...updateState, ...patch }; dock.send('update', updateState); }
function initUpdater() {
  if (!app.isPackaged) return;
  // mises à jour coupées tant qu'aucun dépôt de publication n'existe ("aybarUpdates": true dans package.json pour les activer)
  if (!UPDATES_ON) return setUpdate({ status: 'off' });
  if (DEB) return setUpdate({ status: 'off', deb: true, page: RELEASES });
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
    // une seule notification par version (sinon elle revient à chaque démarrage tant que ce n'est pas installé)
    if (config.updNotified !== i.version) {
      cfg.update({ updNotified: i.version });
      try { new Notification({ title: `AyBar ${i.version} est prête`, body: 'Elle s\'installera toute seule quand tu ne seras pas sur le PC, ou tout de suite depuis Réglages → Mettre à jour.', silent: true }).show(); } catch {}
    }
  });
  updater.on('error', (e) => {
    const m = String(e && e.message);
    const error = updateState.status === 'downloading' ? 'Téléchargement échoué · nouvel essai plus tard'
      : /\b404\b|latest\.yml/i.test(m) ? 'Aucune version publiée pour l\'instant'
      : /net::|ENOTFOUND|ETIMEDOUT|ECONN|EAI_AGAIN/i.test(m) ? 'Hors ligne ou serveur injoignable' : 'Échec de la vérification';
    setUpdate({ status: 'error', error });
    manualDone('AyBar · Mises à jour', error);
    if (/Hors ligne/.test(error)) setTimeout(tick, 10 * 60e3); // réseau revenu : l'erreur ne reste pas affichée 4 h
  });
  // téléchargement figé sans erreur (réseau coupé net) : on le dit et la prochaine vérification réessaie
  timers.every(60e3, () => {
    // prête depuis un moment et personne devant le PC (ni jeu, ni vidéo) : installée et AyBar relancé, sans déranger
    if (updateState.status === 'ready' && !S.fullscreen && powerMonitor.getSystemIdleTime() > 20 * 60) { log('maj : installée pendant une absence'); installUpdate(); return; }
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
// À la fermeture : installe la mise à jour téléchargée (silencieuse, AyBar relancée si demandé depuis la barre ou par « Redémarrer »)
function installOnQuit(relaunch) {
  if (!updater || updateState.status !== 'ready') return false;
  try { updater.quitAndInstall(true, installing || relaunch); return true; } catch (e) {
    log('installation maj', e.message);
    if (installing) app.relaunch(); // demandée depuis la barre : AyBar revient, même sans mise à jour
    return false;
  }
}

Object.assign(module.exports, { initUpdater, installOnQuit, checkUpdates, UPDATES_ON, DEB });
