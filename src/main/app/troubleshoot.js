'use strict';
// Dépannage (Réglages → Dépannage, icône de notification, clic droit sur le dock) : replacer la barre, redémarrer AyBar,
// ouvrir le journal, copier des infos pour signaler un souci.
const fs = require('fs');
const os = require('os');
const { app, ipcMain, shell, clipboard, screen } = require('electron');
const { log, logFile } = require('../core/log');
const { config } = require('../core/config');
const S = require('../core/state');
const bus = require('../core/bus');
const dock = require('../dock/windows');

// Redémarrage : arrêt normal (barre Windows rendue, espace réservé libéré), puis relance (main.js)
const restart = () => bus.emit('app:restart');

// Infos de diagnostic : version, système, écrans, place du dock et dernières lignes de placement du journal.
// Rien de personnel : ni nom d'utilisateur, ni nom du PC, ni chemin, ni adresse, ni titre de fenêtre.
function diagnostics() {
  const prim = screen.getPrimaryDisplay();
  const box = (b) => `${b.x},${b.y} ${b.width}×${b.height}`;
  const screens = screen.getAllDisplays().map((d, i) => `  ${d.id === prim.id ? 'principal' : 'écran ' + (i + 1)} : ${Math.round(d.bounds.width * d.scaleFactor)}×${Math.round(d.bounds.height * d.scaleFactor)}`
    + ` à ${Math.round(d.scaleFactor * 100)} %${d.displayFrequency ? `, ${d.displayFrequency} Hz` : ''} · zone ${box(d.bounds)} · travail ${box(d.workArea)}`);
  const docks = [['principal', S.win, S.parked], ...[...S.secondary.values()].map((d) => ['écran ' + d.key, d.win, d.away])]
    .filter(([, w]) => w && !w.isDestroyed()).map(([n, w, away]) => `  ${n} : ${box(w.getBounds())}${away ? ' (rangé)' : ''}`);
  let placement = [];
  try { placement = fs.readFileSync(logFile(), 'utf8').split('\n').filter((l) => /dock placé|espace réservé|pas à sa place|place refusée|dock replacé/.test(l)).slice(-8); } catch {}
  return [
    `AyBar ${app.getVersion()}${app.isPackaged ? '' : ' (développement)'} · Electron ${process.versions.electron}`,
    `${os.version()} ${os.release()} · ${os.arch()} · ${Math.round(os.totalmem() / 1024 ** 3)} Go · allumé depuis ${Math.round(os.uptime() / 60)} min · AyBar depuis ${Math.round(process.uptime() / 60)} min`,
    `Réglages : dock ${config.position === 'top' ? 'en haut' : 'en bas'}, taille ${config.size}, espace réservé ${config.reserveSpace ? 'oui' : 'non'}, barre Windows ${config.taskbarMode}, dock sur chaque écran ${config.multiDock ? 'oui' : 'non'}, masquage auto ${config.autoHide ? 'oui' : 'non'}`,
    'Écrans :', ...screens,
    'Docks :', ...docks,
    ...(placement.length ? ['Placement (journal) :', ...placement.map((l) => '  ' + l)] : []),
  ].join('\n');
}

ipcMain.handle('app:restart', () => restart());
ipcMain.handle('dock:replace', () => dock.replaceDocks());
ipcMain.handle('log:open', async () => { const err = await shell.openPath(logFile()); if (err) log('ouvrir le journal', err); return err; });
ipcMain.handle('diag:copy', () => { const t = diagnostics(); clipboard.writeText(t); log('infos de diagnostic copiées'); return t; });

Object.assign(module.exports, { restart, diagnostics });
