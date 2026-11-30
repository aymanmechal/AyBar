'use strict';
const { app, ipcMain, powerMonitor } = require('electron');
const os = require('os');
const { log } = require('../core/log');
const cfg = require('../core/config');
const { config } = cfg;
const S = require('../core/state');
const { LOW_RAM } = require('../core/constants');
const native = require('../platform/native');
const dock = require('./windows');
const maximize = require('./maximize');
const bus = require('../core/bus');

// ---------------- Mode économie ----------------
// Pas de flou ni d'animations, rafraîchissements espacés. « Auto » : petit PC (8 Go ou moins) ou sur batterie.
const onBattery = () => { try { return powerMonitor.isOnBatteryPower(); } catch { return false; } };
function ecoInfo() {
  const m = config.eco || 'auto';
  const battery = onBattery();
  const on = m === 'on' || (m !== 'off' && (LOW_RAM || battery));
  return { on, mode: m, lowRam: LOW_RAM, battery, ramGo: Math.round(os.totalmem() / 1024 ** 3) };
}
function applyEco() {
  const e = ecoInfo();
  if (e.on !== S.ecoOn) log(e.on ? 'mode économie activé' : 'mode économie désactivé');
  S.ecoOn = e.on;
  dock.send('eco', e);
}
ipcMain.handle('eco:get', () => ecoInfo());
// ---------------- Veille (mode jeu) : dock rangé ou session verrouillée ----------------
// Rien à afficher : le rendu se met en pause, les sondages s'arrêtent, AyBar passe en priorité basse
// (le jeu passe toujours devant) et rend sa mémoire inutilisée au système.
let locked = false, suspended = false;
const PRIO = os.constants.priority;
function setPrio(pids, p) { for (const pid of pids) { try { if (pid) os.setPriority(pid, p); } catch {} } }
const helperPids = () => [native.proc && native.proc.pid, native.sys.proc && native.sys.proc.pid].filter(Boolean);
const electronPids = () => { try { return app.getAppMetrics().map((m) => m.pid); } catch { return []; } };
// Chaque dock dort seul : un dock rangé hors de l'écran (principal en plein écran, secondaire masqué) se met en pause,
// les docks encore visibles sur les autres écrans continuent de se mettre à jour (minuteur, horloge…).
function sendSleep() {
  const off = locked || suspended;
  if (S.win && !S.win.isDestroyed()) S.win.webContents.send('power', !!S.parked || off);
  for (const d of S.secondary.values()) if (!d.win.isDestroyed()) d.win.webContents.send('power', !!d.away || off);
}
function updateSleep() {
  sendSleep();
  const v = S.parked || locked || suspended;
  if (v === S.sleeping) return;
  S.sleeping = v;
  log(v ? 'veille : pause du rendu et des sondages' : 'réveil');
  setPrio(electronPids(), v ? PRIO.PRIORITY_BELOW_NORMAL : PRIO.PRIORITY_NORMAL);
  // mémoire rendue au système, mais pas à chaque petit rangement (dock sorti puis rerangé en jeu)
  if (v) setTimeout(() => { if (S.sleeping && Date.now() - trimAt > 5 * 60e3) { trimAt = Date.now(); trimMemory(); } }, 1500);
  else { bus.emit('wake'); maximize.checkMaximized(); }
}
let trimBusy = false, trimAt = 0;
async function trimMemory() {
  if (trimBusy) return;
  trimBusy = true;
  try {
    await native.sys.call('gc', {}, 5000).catch(() => {});
    const pids = [...electronPids(), ...helperPids()];
    await native.call('trim', { pids }, 5000);
  } catch {}
  trimBusy = false;
}
// Un dock secondaire visible a encore besoin de la liste des fenêtres
const idle = () => S.sleeping && (locked || suspended || ![...S.secondary.values()].some((d) => !d.away && !d.display.fake));

function setLocked(v) { locked = v; updateSleep(); }
// Veille de Windows : au réveil, la session peut être encore verrouillée (Win+L puis couvercle fermé)
function setSuspended(v) {
  suspended = v;
  if (!v) { try { if (powerMonitor.getSystemIdleState(1) === 'locked') locked = true; } catch {} }
  updateSleep();
}
cfg.events.on('change', (p) => { if ('eco' in p) applyEco(); });

Object.assign(module.exports, { ecoInfo, applyEco, updateSleep, trimMemory, idle, setPrio, helperPids, setLocked, setSuspended, PRIO });
