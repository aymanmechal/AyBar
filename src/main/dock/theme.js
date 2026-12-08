'use strict';
const { ipcMain, nativeTheme } = require('electron');
const proc = require('../core/proc');
const cfg = require('../core/config');
const { config } = cfg;
const bus = require('../core/bus');
const dock = require('./windows');
const sun = require('./sun');

// ---------------- Mode clair / sombre ----------------
// « Auto » suit le mode *système* de Windows (celui de la barre des tâches : SystemUsesLightTheme),
// relu à chaque changement de thème signalé par Windows et toutes les 60 s (seulement en Auto).
// « Heures » et « Soleil » : clair le jour, sombre la nuit ; une minuterie bascule à l'heure exacte, recalculée au réveil.
let sysDark = true, sysKnown = false;
function readSysTheme() {
  proc.run('reg', ['query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize', '/v', 'SystemUsesLightTheme'], 8000).then(({ ok, out }) => {
    const m = ok && /0x([0-9a-f]+)/i.exec(out || '');
    if (!m) { if (!sysKnown) { sysKnown = true; applyScheme(); } return; } // lecture ratée : on garde le mode connu
    const dark = parseInt(m[1], 16) === 0;
    if (dark !== sysDark || !sysKnown) { sysDark = dark; sysKnown = true; applyScheme(); }
  });
}
const timed = () => config.mode === 'hours' || config.mode === 'sun';
const minutes = (hhmm) => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };
// Début du jour et de la nuit pour le jour local `day` (Soleil sans position : les heures saisies)
function dayBounds(day) {
  const d = new Date(day); d.setHours(0, 0, 0, 0);
  if (config.mode === 'sun' && config.sunPos) {
    const s = sun.times(d, config.sunPos.lat, config.sunPos.lon);
    return s.polar ? { polar: s.polar, at: d.getTime() } : s;
  }
  return { rise: new Date(d).setMinutes(minutes(config.dayStart)), set: new Date(d).setMinutes(minutes(config.nightStart)) };
}
// Mode d'après l'heure : dernier passage jour / nuit (hier, aujourd'hui ou demain) et heure du suivant
function timedState(now = Date.now()) {
  const list = [];
  for (const k of [-1, 0, 1]) {
    const day = new Date(now); day.setDate(day.getDate() + k);
    const b = dayBounds(day);
    if (b.polar) list.push({ t: b.at, light: b.polar === 'day' });
    else list.push({ t: b.rise, light: true }, { t: b.set, light: false });
  }
  list.sort((a, b) => a.t - b.t);
  const last = list.filter((x) => x.t <= now).pop(), next = list.find((x) => x.t > now);
  return { scheme: last && !last.light ? 'dark' : 'light', next: next ? next.t : now + 3600e3 };
}
const scheme = () => (config.mode === 'light' || config.mode === 'dark' ? config.mode : timed() ? timedState().scheme : sysDark ? 'dark' : 'light');
function info() {
  const r = { system: sysDark ? 'dark' : 'light', scheme: scheme() };
  if (timed()) { const b = dayBounds(Date.now()); Object.assign(r, { rise: b.rise || 0, set: b.set || 0, polar: b.polar || '' }); }
  return r;
}
let timer = null;
function applyScheme() {
  const r = info();
  if (nativeTheme.themeSource !== r.scheme) nativeTheme.themeSource = r.scheme;   // boîtes de dialogue et menu de l'icône (hors Windows) assortis
  dock.send('scheme', r);
  clearTimeout(timer); timer = null;
  // une heure d'attente au plus : horloge changée à la main ou passage à l'heure d'été rattrapés
  if (timed()) timer = setTimeout(applyScheme, Math.min(Math.max(timedState().next - Date.now(), 0) + 1000, 3600e3));
}
ipcMain.handle('scheme:get', info);

cfg.events.on('change', (p) => { if (['mode', 'dayStart', 'nightStart', 'sunPos'].some((k) => k in p)) applyScheme(); });
bus.on('wake', () => { if (timed()) applyScheme(); });

Object.assign(module.exports, { readSysTheme, scheme });
