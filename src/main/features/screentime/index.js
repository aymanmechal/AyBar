'use strict';
const { app, ipcMain, powerMonitor } = require('electron');
const path = require('path');
const { writeJson, readJson } = require('../../core/util');
const { config } = require('../../core/config');
const S = require('../../core/state');
const timers = require('../../core/timers');
const native = require('../../platform/native');

// ---------------- Temps d'écran ----------------
// Toutes les 5 s, l'app au premier plan gagne 5 s (jour et heure en cours). Rien n'est compté quand la session
// est verrouillée, ni après 5 min sans souris ni clavier, sauf dock rangé (plein écran : film, jeu).
// screentime.json : { days: { 'AAAA-MM-JJ': jour civil } }, un jour civil :
//   apps  : { chemin de l'exe en minuscules: secondes }    hours : [24 x secondes]
//   night : [6 x { exe: secondes }] apps de minuit à 6 h, heure par heure (pour finir la journée après minuit)
//   first : { heure: minute de la première seconde comptée dans cette heure }
//   pick  : { heure: prises en main (déverrouillage ou sortie de veille) }
// Les jours enregistrés avant night/first/pick (versions ≤ 1.0.21) restent des jours civils entiers.
const STEP = 5;
const IDLE_S = 300;
const KEEP_DAYS = 30;
const NIGHT_H = 6; // « Ma journée se termine à » : de minuit à 6 h
const file = () => path.join(app.getPath('userData'), 'screentime.json');
let data = null, dirty = false, lastPick = 0;

function load() {
  if (data) return data;
  data = readJson(file());
  if (!data || typeof data.days !== 'object') data = { days: {} };
  return data;
}
const pad = (n) => String(n).padStart(2, '0');
const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const nextKey = (k) => { const [y, m, d] = k.split('-').map(Number); return dayKey(new Date(y, m - 1, d + 1, 12)); };
const dayEnd = () => Math.min(NIGHT_H, Math.max(0, Math.round(config.screenDayEnd) || 0));
function today(now) {
  const d = load(), k = dayKey(now);
  return d.days[k] || (d.days[k] = { apps: {}, hours: Array(24).fill(0), night: [...Array(NIGHT_H)].map(() => ({})), first: {}, pick: {} });
}

async function tick() {
  const idle = powerMonitor.getSystemIdleState(IDLE_S);
  if (idle === 'locked' || (idle === 'idle' && !S.fullscreen)) return; // film ou jeu en plein écran : compté sans souris
  const fg = await native.call('foreground', { excludePid: process.pid }, 3000).catch(() => null);
  if (!fg || !fg.path) return;
  const now = new Date(), h = now.getHours(), day = today(now);
  const key = fg.path.toLowerCase();
  day.apps[key] = (day.apps[key] || 0) + STEP;
  if (day.first && !day.hours[h]) day.first[h] = now.getMinutes();
  day.hours[h] += STEP;
  if (day.night && h < NIGHT_H) day.night[h][key] = (day.night[h][key] || 0) + STEP;
  dirty = true;
}

// Prise en main : déverrouillage ou sortie de veille (les deux arrivent souvent ensemble : une seule en 60 s)
function pickup() {
  const now = new Date();
  if (now - lastPick < 60e3) return;
  lastPick = now;
  const day = today(now);
  if (!day.pick) return;
  day.pick[now.getHours()] = (day.pick[now.getHours()] || 0) + 1;
  dirty = true;
}

// Journée de l'utilisateur : du jour civil k à `end` h jusqu'au lendemain `end` h.
// hours est dans l'ordre de la journée : hours[0] = heure `end`. first : « HH:MM ». pick : null si pas mesuré.
function userDay(k, end) {
  const d = load(), own = d.days[k], next = d.days[nextKey(k)];
  const out = { apps: {}, hours: Array(24).fill(0), first: null, pick: null };
  const add = (apps, sign = 1) => { for (const [a, s] of Object.entries(apps)) out.apps[a] = (out.apps[a] || 0) + sign * s; };
  const parts = [];
  if (own) {
    const split = end && own.night;
    add(own.apps);
    if (split) for (let h = 0; h < end; h++) add(own.night[h], -1);
    for (let h = 0; h < 24; h++) if (!split || h >= end) parts.push([own, h]);
  }
  if (end && next && next.night) {
    for (let h = 0; h < end; h++) { add(next.night[h]); parts.push([next, h]); }
  }
  for (const [day, h] of parts) {
    const i = (h - end + 24) % 24;
    out.hours[i] += day.hours[h] || 0;
    if (day.first && day.first[h] != null && day.hours[h]) {
      const at = i * 60 + day.first[h];
      if (out.first == null || at < out.first.at) out.first = { at, text: `${pad(h)}:${pad(day.first[h])}` };
    }
    if (day.pick) out.pick = (out.pick || 0) + (day.pick[h] || 0);
  }
  for (const a of Object.keys(out.apps)) if (out.apps[a] <= 0) delete out.apps[a];
  out.first = out.first && out.first.text;
  return out;
}

function report() {
  const d = load(), end = dayEnd(), now = new Date();
  const keys = Object.keys(d.days).sort();
  const todayKey = dayKey(new Date(now - end * 3600e3));
  const days = {};
  for (const k of new Set([...keys, todayKey])) {
    if (k > todayKey) continue;
    const u = userDay(k, end);
    if (u.hours.some(Boolean) || u.pick) days[k] = u;
  }
  // jours de la semaine passée avec au moins 15 min entre minuit et 4 h (pour proposer de finir la journée à 4 h)
  const late = keys.slice(-7).filter((k) => d.days[k].hours.slice(0, 4).reduce((a, b) => a + b, 0) >= 900).length;
  return { end, today: todayKey, days, late };
}

// Écriture synchrone : aussi appelée à la fermeture (main.js), où rien d'asynchrone n'aboutit
function save() {
  if (!dirty) return;
  dirty = false;
  const keys = Object.keys(data.days).sort();
  for (const k of keys.slice(0, Math.max(0, keys.length - KEEP_DAYS))) delete data.days[k];
  try { writeJson(file(), data); } catch {}
}

function start() {
  load();
  timers.every(STEP * 1000, tick);
  timers.every(60e3, save);
  powerMonitor.on('unlock-screen', pickup);
  powerMonitor.on('resume', pickup);
}

ipcMain.handle('screentime:get', () => report());

Object.assign(module.exports, { start, save });
