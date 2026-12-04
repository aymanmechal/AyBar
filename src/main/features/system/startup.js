'use strict';
// Apps au démarrage : liste complète (clés Run, dossiers Démarrage, tâches planifiées, services tiers ; Linux : autostart XDG),
// classée par startup-rules.js. Couper est réversible : même mécanisme que le Gestionnaire des tâches (StartupApproved),
// tâche planifiée désactivée, service passé en Manuel (son mode d'origine est gardé dans la config : startupOff).
// Ce qui demande l'administrateur ouvre la fenêtre UAC de Windows, seulement au moment du changement.
const { ipcMain } = require('electron');
const native = require('../../platform/native');
const proc = require('../../core/proc');
const cfg = require('../../core/config');
const { log } = require('../../core/log');
const rules = require('./startup-rules');

const ENV = { windir: process.env.WINDIR || process.env.SystemRoot || 'C:\\Windows', self: process.execPath };
let last = new Map(); // id -> entrée du dernier relevé (état et mode de démarrage d'un service avant de le couper)

async function list() {
  const svcs = Object.keys(cfg.config.startupOff || {}).map((id) => id.slice(4));
  const r = rules.build(await native.sys.call('startup', { svcs }, 30000), ENV);
  last = new Map(r.items.map((x) => [x.id, x]));
  return r;
}

// Commande relancée en administrateur (fenêtre UAC) ; vrai si elle a abouti
const psq = (s) => "'" + String(s).replace(/'/g, "''") + "'";
async function elevated({ exe, args }) {
  const out = await proc.psOut(`$p = Start-Process -FilePath ${psq(exe)} -ArgumentList ${psq(args)} -Verb RunAs -WindowStyle Hidden -Wait -PassThru; $p.ExitCode`, 180000);
  return out.trim() === '0';
}

async function set(id, on, expert) {
  const before = last.get(id);
  if (!before) throw new Error('Cette entrée a disparu entre-temps');
  if (before.protect && !on && !expert) throw new Error(`${before.name} est nécessaire (${before.label})`);
  const off = cfg.config.startupOff || {};
  const r = await native.sys.call('startup-set', { id, on, mode: off[id] || 'auto' }, 30000);
  let refused = false;
  if (r && r.admin) refused = !(await elevated(r.admin));
  const now = await list();
  const after = now.items.find((x) => x.id === id);
  if (!after || after.on !== on) {
    log('démarrage', id, on ? 'activer' : 'couper', refused ? 'administrateur refusé' : 'sans effet');
    throw new Error(refused ? 'Autorisation administrateur refusée, rien n\'a changé' : 'Windows n\'a pas appliqué le changement');
  }
  if (id.startsWith('svc:')) {
    if (on) delete off[id];
    else off[id] = before.start === 'delayed' ? 'delayed' : 'auto';
    cfg.update({ startupOff: { ...off } });
  }
  log('démarrage', on ? 'activé' : 'coupé', id);
  return now;
}

ipcMain.handle('startup:list', () => list());
ipcMain.handle('startup:set', (_e, { id, on, expert }) => set(String(id), !!on, !!expert));
