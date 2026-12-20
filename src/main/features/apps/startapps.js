'use strict';
// Apps à chercher dans la Recherche : épinglées dans AyBar (dossiers compris), raccourcis (.lnk) des deux dossiers
// « Programs » du menu Démarrer et apps du Store (Get-StartApps, qui sert aussi aux noms des apps du Store épinglées). Get-StartApps est lent (1 à 3 s de PowerShell) :
// liste chargée à la demande, relue en tâche de fond au plus toutes les 10 min.
const fs = require('fs');
const path = require('path');
const proc = require('../../core/proc');
const { config } = require('../../core/config');

let list = [], at = 0, job = null;
const names = new Map();
const DIRS = [process.env.APPDATA, process.env.ProgramData].filter(Boolean).map((d) => path.join(d, 'Microsoft', 'Windows', 'Start Menu', 'Programs'));

async function shortcuts() {
  const out = [];
  for (const d of DIRS) {
    const files = await fs.promises.readdir(d, { recursive: true }).catch(() => []);
    for (const f of files) if (/\.lnk$/i.test(f)) out.push({ name: path.basename(f, path.extname(f)), path: path.join(d, f) });
  }
  return out;
}
async function load() {
  const [s, lnk] = await Promise.all([proc.psOut('[Console]::OutputEncoding=[Text.Encoding]::UTF8; Get-StartApps | ConvertTo-Json -Compress', 20000).catch(() => ''), shortcuts()]);
  let store = [];
  try { store = [].concat(JSON.parse(s) || []).filter((a) => a && a.AppID && a.Name); } catch {}
  if (store.length) { names.clear(); for (const a of store) names.set(String(a.AppID).toLowerCase(), String(a.Name)); }
  list = [...lnk, ...store.filter((a) => !/\\/.test(a.AppID)).map((a) => ({ name: String(a.Name), path: 'shell:AppsFolder\\' + a.AppID }))];
  at = Date.now();
}
const pinned = (l = config.pins || []) => l.flatMap((p) => (p.type === 'folder' ? pinned(p.apps || []) : p.type === 'app' && p.path ? [{ name: p.name || path.basename(p.path), path: p.path }] : []));
// [{ name, path }], épinglées d'abord : liste en mémoire tout de suite si elle existe (relue derrière si elle date), sinon attendue
async function startApps() {
  if (!job && Date.now() - at > 10 * 60e3) job = load().finally(() => { job = null; });
  if (job && !list.length) await job;
  return [...pinned(), ...list];
}
const startAppName = (id) => names.get(String(id).toLowerCase());

module.exports = { startApps, startAppName };
