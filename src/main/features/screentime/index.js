'use strict';
const { app, ipcMain, powerMonitor } = require('electron');
const fs = require('fs');
const path = require('path');
const S = require('../../core/state');
const timers = require('../../core/timers');
const native = require('../../platform/native');

// ---------------- Temps d'écran ----------------
// Toutes les 5 s, l'app au premier plan gagne 5 s (jour et heure en cours). Rien n'est compté quand la session
// est verrouillée, ni après 5 min sans souris ni clavier, sauf dock rangé (plein écran : film, jeu).
// screentime.json : { days: { 'AAAA-MM-JJ': { apps: { chemin de l'exe en minuscules: secondes }, hours: [24 x secondes] } } }
const STEP = 5;
const IDLE_S = 300;
const KEEP_DAYS = 30;
const file = () => path.join(app.getPath('userData'), 'screentime.json');
let data = null, dirty = false;

function load() {
  if (data) return data;
  try { data = JSON.parse(fs.readFileSync(file(), 'utf8')); } catch {}
  if (!data || typeof data.days !== 'object') data = { days: {} };
  return data;
}
const pad = (n) => String(n).padStart(2, '0');
const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

async function tick() {
  const idle = powerMonitor.getSystemIdleState(IDLE_S);
  if (idle === 'locked' || (idle === 'idle' && !S.fullscreen)) return; // film ou jeu en plein écran : compté sans souris
  const fg = await native.call('foreground', { excludePid: process.pid }, 3000).catch(() => null);
  if (!fg || !fg.path) return;
  const d = load(), now = new Date(), k = dayKey(now);
  const day = d.days[k] || (d.days[k] = { apps: {}, hours: Array(24).fill(0) });
  const key = fg.path.toLowerCase();
  day.apps[key] = (day.apps[key] || 0) + STEP;
  day.hours[now.getHours()] += STEP;
  dirty = true;
}

// Écriture synchrone : aussi appelée à la fermeture (main.js), où rien d'asynchrone n'aboutit
function save() {
  if (!dirty) return;
  dirty = false;
  const keys = Object.keys(data.days).sort();
  for (const k of keys.slice(0, Math.max(0, keys.length - KEEP_DAYS))) delete data.days[k];
  try { fs.writeFileSync(file(), JSON.stringify(data)); } catch {}
}

function start() {
  load();
  timers.every(STEP * 1000, tick);
  timers.every(60e3, save);
}

ipcMain.handle('screentime:get', () => load());

Object.assign(module.exports, { start, save });
