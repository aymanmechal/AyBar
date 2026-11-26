// Diagnostic (AYBAR_PROFILE=1) : mesure le temps passé dans les appels synchrones qui peuvent bloquer
// le processus principal, et les blocages de la boucle d'événements. Résultat dans aybar.log.
'use strict';
const fs = require('fs');
const { shell } = require('electron');
const { log } = require('./log');

function start() {
  const stats = new Map();
  const wrap = (obj, name, label) => {
    const fn = obj[name];
    obj[name] = function (...a) {
      const t = process.hrtime.bigint();
      try { return fn.apply(this, a); } finally {
        const ms = Number(process.hrtime.bigint() - t) / 1e6;
        const s = stats.get(label) || { n: 0, ms: 0, max: 0 };
        s.n++; s.ms += ms; s.max = Math.max(s.max, ms); stats.set(label, s);
      }
    };
  };
  for (const n of ['readFileSync', 'writeFileSync', 'readdirSync', 'statSync', 'existsSync', 'appendFileSync']) wrap(fs, n, 'fs.' + n);
  wrap(shell, 'readShortcutLink', 'shell.readShortcutLink');
  const { app, BrowserWindow, screen, nativeImage, Tray } = require('electron');
  // tout appel Electron synchrone de plus de 150 ms est journalisé avec son nom
  const slow = (obj, label) => {
    for (let p = obj; p && p !== Object.prototype && p !== require('events').prototype; p = Object.getPrototypeOf(p)) {
      for (const n of Object.getOwnPropertyNames(p)) {
        const d = Object.getOwnPropertyDescriptor(p, n);
        if (!d || typeof d.value !== 'function' || n === 'constructor' || !d.writable) continue;
        const fn = d.value;
        try {
          p[n] = function (...a) {
            const t = Date.now();
            try { return fn.apply(this, a); } finally { const ms = Date.now() - t; if (ms > 150) log('PROFILE lent', label + '.' + n, ms, 'ms'); }
          };
        } catch {}
      }
    }
  };
  slow(BrowserWindow.prototype, 'win'); app.whenReady().then(() => slow(screen, 'screen')); slow(app, 'app'); slow(Tray.prototype, 'tray');
  slow(nativeImage, 'nativeImage');
  app.on('browser-window-created', (_e, w) => {
    for (const ev of ['ready-to-show', 'show']) w.on(ev, () => log('PROFILE fenêtre', ev));
    for (const ev of ['dom-ready', 'did-finish-load']) w.webContents.on(ev, () => log('PROFILE page', ev));
  });
  app.on('gpu-info-update', () => log('PROFILE gpu-info-update'));
  // profil CPU du processus principal sur les 12 premières secondes (fichier .cpuprofile à côté du journal)
  try {
    const inspector = require('inspector');
    const ses = new inspector.Session(); ses.connect();
    ses.post('Profiler.enable', () => ses.post('Profiler.start', () => setTimeout(() => ses.post('Profiler.stop', (err, r) => {
      if (!err) fs.writeFileSync(require('path').join(app.getPath('userData'), 'main.cpuprofile'), JSON.stringify(r.profile));
    }), 12000)));
  } catch (e) { log('PROFILE cpu', e.message); }
  let last = Date.now();
  setInterval(() => { const lag = Date.now() - last - 50; if (lag > 300) log('PROFILE boucle bloquée', lag, 'ms'); last = Date.now(); }, 50);
  setTimeout(() => {
    const rows = [...stats].sort((a, b) => b[1].ms - a[1].ms).map(([k, s]) => `${k} x${s.n} ${Math.round(s.ms)} ms (max ${Math.round(s.max)})`);
    log('PROFILE', rows.join(' | '));
  }, 15000);
}
module.exports = { start };
