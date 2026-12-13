'use strict';
// Bouger : rappel doux de se lever après N minutes devant le PC. Le temps assis vient du temps d'inactivité de Windows,
// avec la même règle que le Temps d'écran : 5 min sans souris ni clavier (sauf plein écran : film, jeu), session
// verrouillée ou veille = une pause, et le compteur repart de zéro. Pas de rappel hors des heures actives, ni pendant
// un plein écran (il attend la sortie). move.json : { day: 'AAAA-MM-JJ', breaks: pauses du jour }.
const path = require('path');
const { app, ipcMain, powerMonitor, Notification } = require('electron');
const { log } = require('../../core/log');
const cfg = require('../../core/config');
const { config } = cfg;
const S = require('../../core/state');
const paths = require('../../core/paths');
const timers = require('../../core/timers');
const { writeJson, readJson } = require('../../core/util');
const dock = require('../../dock/windows');
const lueur = require('../lueur');

const STEP = 30e3;
const BREAK_S = 300;
const MIN_SIT = 15 * 60e3;  // une pause compte après au moins 15 min assis
const AGAIN = 20 * 60e3;    // toujours assis après un rappel : un autre 20 min plus tard
const TIPS = [
  'Lève-toi deux minutes : quelques pas, un verre d\'eau.',
  'Petite pause : étire le dos et les épaules, regarde au loin.',
  'Un tour de la pièce ou quelques marches : ton dos te dira merci.',
  'Debout ! Deux minutes de marche suffisent à casser la position assise.',
];
const file = () => path.join(app.getPath('userData'), 'move.json');
const pad = (n) => String(n).padStart(2, '0');
const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

let data = null, since = 0, reminded = 0, lastTick = Date.now(), sent = '';

function day() {
  if (!data) {
    data = readJson(file());
    if (!data || typeof data.breaks !== 'number') data = { day: '', breaks: 0 };
  }
  const k = dayKey(new Date());
  if (data.day !== k) data = { day: k, breaks: 0 };
  return data;
}
const every = () => Math.min(180, Math.max(20, Math.round(config.moveEvery) || 50));
const hour = (v, d) => (Number.isInteger(v) && v >= 0 && v <= 24 ? v : d);
function quiet(d = new Date()) {
  const from = hour(config.moveFrom, 8), to = hour(config.moveTo, 22), h = d.getHours();
  return from <= to ? h < from || h >= to : h < from && h >= to;
}
const state = () => ({ on: config.moveOn !== false, since, every: every(), breaks: day().breaks, quiet: quiet(), reminded });
function push() {
  const s = state(), j = JSON.stringify(s);
  if (j !== sent) { sent = j; dock.send('move', s); }
}
function addBreak() {
  day().breaks++;
  try { writeJson(file(), data); } catch {}
}

function remind(now) {
  reminded = now;
  const min = Math.round((now - since) / 60e3);
  const title = `Bouger · ${min} min assis`, body = TIPS[day().breaks % TIPS.length];
  log('bouger : rappel', min + ' min');
  if (Notification.isSupported()) {
    const n = new Notification({ title, body, icon: paths.TRAY_ICON, silent: true });
    n.on('click', () => dock.sendPrimary('move:show'));
    lueur.notifFrom('aybar:bouger', 'AyBar · Bouger', '3fb27f');
    n.show();
  }
  dock.sendPrimary('move:alert', { title, body });
}

function tick() {
  const now = Date.now(), idle = powerMonitor.getSystemIdleState(BREAK_S);
  const away = idle === 'locked' || (idle === 'idle' && !S.fullscreen) || now - lastTick > BREAK_S * 1000; // écart : veille du PC
  lastTick = now;
  if (away) {
    if (since && now - since - powerMonitor.getSystemIdleTime() * 1000 >= MIN_SIT) addBreak();
    since = 0; reminded = 0;
  } else {
    if (!since) since = now;
    const due = reminded ? reminded + AGAIN : since + every() * 60e3;
    if (config.moveOn !== false && now >= due && !quiet() && !S.fullscreen) remind(now);
  }
  push();
}
timers.every(STEP, tick);

cfg.events.on('change', (p) => { if (['moveOn', 'moveEvery', 'moveFrom', 'moveTo'].some((k) => k in p)) push(); });
ipcMain.handle('move:get', () => state());
// « Je me suis levé » : une pause comptée tout de suite, le temps assis repart de zéro
ipcMain.handle('move:break', () => {
  addBreak();
  since = Date.now(); reminded = 0;
  push();
  return state();
});
