'use strict';
// AyBar : point d'entrée du processus principal. Démarrage, arrêt, et branchements entre couches UNIQUEMENT.
// Architecture (voir docs/ARCHITECTURE.md) :
//   core/      socle : log, config, état partagé, constantes, utilitaires, minuteries, bus, lancements
//   platform/  pont Windows : hôte natif / PowerShell, barre des tâches Windows
//   dock/      la fenêtre du dock : écrans, AppBar, plein écran, souris, maximisé, thème, veille
//   features/  une fonctionnalité = un dossier (ou un fichier de features/system) qui déclare ses propres canaux IPC
//   app/       réglages, démarrage avec la session, sauvegarde, icône de notification, mises à jour
const path = require('path');
const { app, screen, globalShortcut, nativeTheme, powerMonitor, session, Notification } = require('electron');
const { LOW_RAM } = require('./core/constants');

// ---------- Avant le démarrage d'Electron ----------
// version installée : même identifiant que les raccourcis créés par l'installeur (notifications Windows)
app.setAppUserModelId(app.isPackaged ? 'com.aymanmechal.aybar' : 'AyBar');
// Légèreté : pas de gestion des touches média (laissée à Windows / au lecteur), pas de processus de rendu en réserve.
// CalculateNativeWinOcclusion : le dock rangé hors écran était jugé « masqué » par Chromium ; une fois révélé,
// tous les appuis de souris étaient perdus (seul le relâchement arrivait) => impossible de cliquer ou de reverrouiller.
// La veille du dock est gérée par AyBar lui-même (dock/power).
app.commandLine.appendSwitch('disable-features', 'HardwareMediaKeyHandling,MediaSessionService,SpareRendererForSitePerProcess,CalculateNativeWinOcclusion');
// Petite config (8 Go ou moins) : le moteur JavaScript privilégie la mémoire à la vitesse
if (LOW_RAM) app.commandLine.appendSwitch('js-flags', '--optimize-for-size');
if (!app.requestSingleInstanceLock()) { app.quit(); process.exit(0); }
// « --quit » sans instance en cours (installeur, désinstalleur) : rien à fermer, on ne démarre pas AyBar
if (process.argv.includes('--quit')) { app.exit(0); process.exit(0); }
// « npm start -- --quit » ferme proprement l'instance en cours (barre Windows restaurée)
// Fermeture par un installeur : il ne faut pas lancer en plus la mise à jour déjà téléchargée
let quitByInstaller = false;
app.on('second-instance', (_e, argv) => {
  if (argv.includes('--quit')) { quitByInstaller = true; app.quit(); return; }
  // AyBar relancé depuis le menu Démarrer alors qu'il tourne : on montre le dock et ses Réglages plutôt que rien
  if (S.win && !S.win.isDestroyed()) { require('./dock/away').keyboardFocus(); S.win.webContents.send('dock:cmd', { cmd: 'settings' }); }
});

const { log, resetLog, logFile } = require('./core/log');
if (process.env.AYBAR_PROFILE) require('./core/profile').start();
const cfg = require('./core/config');
const { config } = cfg;
const S = require('./core/state');
const timers = require('./core/timers');
const { timeout } = require('./core/util');
const bus = require('./core/bus');
const native = require('./platform/native');
const { buildNative } = require('./platform/native-build');
const taskbar = require('./platform/taskbar');
const dock = require('./dock/windows');
const theme = require('./dock/theme');
require('./dock/wallpaper');
const power = require('./dock/power');
const appbar = require('./dock/appbar');
const away = require('./dock/away');
const maximize = require('./dock/maximize');
const mouse = require('./dock/mouse');
const appsWin = require('./features/apps/windows');
const menus = require('./features/apps/menus');
const tray = require('./features/system/tray');
const media = require('./features/media');
const claude = require('./features/claude');
const screentime = require('./features/screentime');
const boost = require('./features/system/boost');
const discordBadge = require('./features/discord/badge');
const trayIcon = require('./app/tray');
const updates = require('./app/updates');
// Fonctionnalités qui n'exposent que des canaux IPC : les charger suffit
require('./features/apps/pins');
require('./features/calendar');
require('./features/system/status');
require('./features/system/bluetooth');
require('./features/system/radios');
require('./features/system/stats');
require('./features/system/everything');
require('./features/system/speedtest');
require('./features/system/extras');
require('./features/system/startup');
require('./features/system/shell');
require('./features/system/brightness');
require('./features/system/awake');
require('./features/system/clip');
require('./features/ai');
require('./features/discord');
require('./features/whatsapp');
require('./features/notes');
require('./features/foot');
require('./features/lueur');
require('./features/move');
require('./features/deck');
require('./features/alarm');
require('./features/cinema');
require('./dock/toasts');
require('./app/backup');
require('./app/settings');
require('./app/troubleshoot');
require('./app/feedback');
require('./app/passage');
const { setLogin, loginState } = require('./app/login');

// Événements spontanés du helper du coin système
native.sys.onEvent = (m) => {
  if (m.event === 'tray') tray.refreshTray();
  if (m.event === 'media-preview') media.focusPreview(m.hwnd); // clic sur l'aperçu en direct
  if (m.event === 'overlay') discordBadge.onOverlay(m); // pastille posée sur un bouton de la barre Windows
};

// Barre Windows : main.js l'applique au démarrage, quand l'option change et quand Explorer redémarre, la rend à l'arrêt
cfg.events.on('change', (p, prev) => {
  if (p.taskbarMode && p.taskbarMode !== prev.taskbarMode) taskbar.apply(config.taskbarMode).catch(console.error);
});

// ---------- Démarrage ----------
app.whenReady().then(async () => {
  resetLog();
  log('démarrage', process.versions.electron, app.getVersion());
  process.env.AYBAR_LOG = logFile(); // le helper y écrit s'il doit rendre la barre après un AyBar tué
  cfg.load();
  claude.loadCache();
  boost.init();
  let blockedShown = false; // les deux helpers peuvent échouer : une seule notification
  native.Native.onBlocked = (file, why) => {
    log('helper : démarrage impossible', file, why);
    if (blockedShown) return;
    blockedShown = true;
    try { new Notification({ title: 'AyBar ne peut pas parler à Windows', body: 'PowerShell semble bloqué (antivirus ou règle d\'entreprise). Les apps et Démarrer ne répondront pas.' }).show(); } catch {}
  };
  native.Native.onSlow = (file, cmd, wait, run) => log('appel lent', file, cmd, `attente ${wait} ms`, `traitement ${run} ms`);
  // hôte natif léger (compilé une fois, puis en cache) ; désactivable avec AYBAR_POWERSHELL=1
  if (!native.Native.windows) { require('./platform/fake-shim').install(); log(native.Native.linux ? 'Linux : helper du système (linux-helper.js)' : 'mode simulé : faux helper, aucun appel Windows'); }
  else if (!process.env.AYBAR_POWERSHELL) {
    native.Native.gate = Promise.race([buildNative(path.join(app.getPath('userData'), 'bin'), log), timeout(45000).then(() => null)])
      .then((exe) => { native.Native.exe = exe; log(exe ? 'hôte natif : ' + path.basename(exe) : 'hôte PowerShell'); });
  }
  theme.readSysTheme();
  nativeTheme.on('updated', theme.readSysTheme);
  // filet de sécurité (l'événement « updated » couvre la plupart des bascules) : pas de reg.exe en jeu, dock rangé ou hors mode Auto
  timers.every(60e3, () => { if (!S.sleeping && config.mode === 'auto') theme.readSysTheme(); });
  dock.createWindow();
  // Arrêt, redémarrage ou déconnexion de Windows : « before-quit » n'arrive pas, on rend la barre tout de suite
  S.win.on('session-end', () => { log('fin de session Windows'); screentime.save(); taskbar.restoreSync(); flushData(); });
  // Le rendu du dock a planté trois fois de suite : AyBar ne peut plus rien afficher. On quitte proprement
  // (barre Windows rendue, espace réservé libéré) plutôt que de laisser une bande vide.
  bus.on('dock:dead', () => {
    log('dock perdu : AyBar se ferme');
    try { new Notification({ title: 'AyBar s\'est fermé', body: 'Problème d\'affichage répété. La barre Windows est rendue ; relance AyBar depuis le menu Démarrer.' }).show(); } catch {}
    app.quit();
  });
  bus.on('explorer:restarted', () => taskbar.apply(config.taskbarMode).catch(console.error));
  // « Redémarrer AyBar » (app/troubleshoot) : arrêt normal, barre Windows rendue, puis relance une fois tout fermé
  bus.on('app:restart', () => { log('redémarrage demandé'); restarting = true; app.quit(); });
  trayIcon.createTray();
  // écran changé : docks replacés tout de suite, puis vérifiés une fois que Windows a fini de déplacer les fenêtres
  for (const ev of ['display-metrics-changed', 'display-added', 'display-removed']) screen.on(ev, () => { dock.syncDocks(); dock.checkSoon(ev, 2000); });

  // Win+T / Win+B / Win+Alt+D gardés par le crochet clavier du helper pendant que la barre Windows est cachée
  native.onEvent = (m) => {
    if (m.event === 'winkey') away.keyboardFocus(m.key, true);
    else if (m.event === 'winkeys') log('raccourcis Win : crochet clavier', m.ok ? 'actif' : 'refusé');
  };
  try { await native.start(); } catch (e) { console.error(e); }
  appsWin.shellHookInit();
  dock.syncDocks();
  taskbar.apply(config.taskbarMode).catch(console.error);
  setTimeout(() => dock.checkPlacement('démarrage'), 3000);
  timers.every(10e3, () => { if (!S.sleeping) { dock.checkPlacement('contrôle régulier'); appbar.appbarCheck(); } });
  appsWin.pollWindows();
  timers.every(1500, appsWin.pollWindows); // filet : le crochet du shell signale déjà création, fermeture, activation, titre
  timers.every(1200, away.checkFullscreen);
  timers.every(80, mouse.watchDockHover);
  timers.every(250, maximize.checkMaximized);
  screentime.start();
  if (config.autoHide) setTimeout(away.syncAway, 1500); // masquage automatique gardé d'une session à l'autre
  for (const [keys, fn] of [['Control+Alt+B', away.toggleAutoHide], ['Control+Alt+Space', away.keyboardFocus]]) {
    let ok = false;
    try { ok = globalShortcut.register(keys, fn); } catch (e) { log('raccourci', e.message); }
    if (!ok) {
      log('raccourci déjà pris :', keys);
      // une seule fois par raccourci : l'aide des Réglages l'annonce, il faut savoir qu'il ne marchera pas
      const k = keys.replace('Control', 'Ctrl').replace('Space', 'Espace');
      if (!(config.shortcutWarned || []).includes(k)) {
        cfg.update({ shortcutWarned: [...(config.shortcutWarned || []), k] });
        try { new Notification({ title: `${k} est déjà utilisé`, body: 'Une autre app a pris ce raccourci : il ne fera rien dans AyBar. Le reste marche normalement.', silent: true }).show(); } catch {}
      }
    }
  }
  // Hors Windows (ou si Windows les laisse libres) : les mêmes raccourcis par Electron
  for (const [keys, target] of [['Super+T', 'apps'], ['Super+B', 'tray'], ['Super+Alt+D', 'clock']]) {
    try { log('raccourci', keys, globalShortcut.register(keys, () => away.keyboardFocus(target)) ? 'pris' : 'refusé par le système'); } catch (e) { log('raccourci', keys, e.message); }
  }
  setTimeout(() => menus.recentFiles().catch(() => {}), 4000);
  setTimeout(() => tray.refreshTray(), 1500);
  // Session verrouillée / mise en veille : rien à afficher
  powerMonitor.on('lock-screen', () => power.setLocked(true));
  powerMonitor.on('unlock-screen', () => power.setLocked(false));
  powerMonitor.on('suspend', () => power.setSuspended(true));
  powerMonitor.on('resume', () => power.setSuspended(false));
  // secteur / batterie : le mode économie « auto » suit
  power.applyEco();
  powerMonitor.on('on-battery', power.applyEco);
  powerMonitor.on('on-ac', power.applyEco);
  // Les helpers ne passent jamais devant un jeu ; mémoire de démarrage rendue au système
  const lowPrio = () => power.setPrio(power.helperPids(), power.PRIO.PRIORITY_BELOW_NORMAL);
  setTimeout(() => { lowPrio(); power.trimMemory(); }, 20e3);
  timers.every(10 * 60e3, () => { lowPrio(); if (!S.panelOpen) power.trimMemory(); });
  // Version installée : lancée avec la session dès la 1re fois (désactivable dans les réglages), puis réaffirmé à chaque
  // démarrage (une réinstallation ou un déplacement de l'app ne doit pas le perdre)
  if (app.isPackaged) {
    if (!config.installedOnce) { config.installedOnce = true; config.launchAtLogin = true; cfg.save(); }
    // seulement si l'entrée a disparu : un « Désactivé » choisi dans le Gestionnaire des tâches est respecté
    const cur = loginState();
    if (config.launchAtLogin && !cur.openAtLogin) setLogin(true);
  }
  updates.initUpdater();
});

// Tâches, notes, événements (stockage local du dock) : écrits sur le disque tout de suite, Chromium le fait en différé
const flushData = () => { try { session.defaultSession.flushStorageData(); } catch (e) { console.error('flush', e); } };

// ---------- Arrêt : on rend TOUJOURS la barre Windows ----------
let quitting = false, restarting = false;
app.on('before-quit', async (e) => {
  if (quitting) return;
  e.preventDefault();
  quitting = true;
  timers.stopAll();
  screentime.save();
  away.stop();
  try { globalShortcut.unregisterAll(); } catch {}
  await Promise.race([appbar.appbarRemove(), timeout(1500)]);
  for (const d of S.secondary.values()) if (d.appbar) await Promise.race([native.call('appbar-remove', { hwnd: d.hwnd }).catch(() => {}), timeout(800)]);
  await Promise.race([taskbar.restore(), timeout(4000)]);
  if (taskbar.pending()) { log('barre Windows pas encore rendue : nouvel essai'); taskbar.restoreSync(); } // PC lent, helper occupé
  flushData();
  await Promise.race([boost.off(), timeout(8000)]);   // plan, mode Jeu et apps de fond rendus
  native.stop();
  native.sys.stop();
  require('./core/proc').stop();
  if (!quitByInstaller && updates.installOnQuit(restarting)) return;
  if (restarting) app.relaunch();
  app.exit(0);
});
app.on('window-all-closed', () => app.quit());

// Filets de sécurité : on restaure toujours la barre Windows.
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => app.quit());
process.on('uncaughtException', (err) => { log('uncaught', err); });
