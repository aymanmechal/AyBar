'use strict';
// Pastille des non-lus de Discord : celle qu'il pose sur son bouton de la barre Windows (ITaskbarList3), relayée par le
// helper du coin système (événement « overlay » : image et description). Discord n'écrit pas le nombre dans le titre de
// sa fenêtre, et cette fenêtre est cachée quand il est réduit dans la zone de notification ; la pastille, elle, est
// toujours envoyée.
// Chaque fenêtre de Discord a la sienne (Discord Phoenix et l'app classique peuvent tourner ensemble) : la tuile montre
// la plus forte (« live »). « held » garde la plus forte vue depuis que Discord était au premier plan : une pastille
// que Discord retire sans qu'on l'ait ouvert reste sur la tuile si l'utilisateur le veut (réglage du widget).
const fs = require('fs');
const path = require('path');
const { ipcMain, nativeImage } = require('electron');
const { log } = require('../../core/log');
const bus = require('../../core/bus');
const dock = require('../../dock/windows');

// chemins Windows, aussi en mode simulé hors Windows
const win = path.win32;
const isDiscord = (p) => /^discord(ptb|canary)?\.exe$/i.test(win.basename(String(p || '')));
// valeur d'une pastille : null = aucune ; 0 = messages non lus sans mention (point) ; 1 à 9 ; 10 = « 9+ »
const wins = new Map(); // fenêtre -> { path, png, desc, n }
let live = null, held = null, front = false, timer = null;
const max = (a, b) => (a == null ? b : b == null ? a : Math.max(a, b));

const refs = new Map(); // dossier de Discord -> pastilles de référence
const pixels = (img) => img.resize({ width: 16, height: 16, quality: 'best' }).toBitmap();
function references(exe) {
  const dir = win.dirname(exe);
  if (!refs.has(dir)) {
    let list = [];
    try {
      const mods = path.join(dir, 'modules');
      const core = fs.readdirSync(mods).find((d) => d.startsWith('discord_desktop_core'));
      const badges = path.join(mods, core, 'discord_desktop_core', 'app', 'images', 'badges');
      list = Array.from({ length: 11 }, (_, i) => pixels(nativeImage.createFromPath(path.join(badges, `badge-${i + 1}.ico`))));
    } catch {}
    refs.set(dir, list.every((b) => b.length) ? list : []);
  }
  return refs.get(dir);
}
// App classique (Electron) : l'image comparée à ses propres pastilles (badge-1 à badge-9, « 9+ », point) ; sa description
// est décalée d'un cran (« 0 notifications » pour 1). Les autres (Discord Phoenix…) dessinent leurs pastilles : le nombre
// vient de la description (« 3 notifications »), et sans nombre c'est un point (« Unread messages »).
function decode(o) {
  if (!o.png) return null;
  const list = references(o.path);
  if (!list.length) { const m = /\d+/.exec(o.desc); return m ? Math.min(10, Math.max(1, +m[0])) : 0; }
  const img = pixels(nativeImage.createFromDataURL(o.png));
  let best = 11, min = Infinity;
  list.forEach((ref, i) => {
    let d = 0;
    for (let k = 0; k < img.length; k++) d += Math.abs(img[k] - ref[k]);
    if (d < min) { min = d; best = i + 1; }
  });
  return best === 11 ? 0 : best;
}

function send() { dock.send('discord:badge', { live, held }); }
// l'icône (WM_USER+79) puis sa description (WM_USER+85) arrivent coup sur coup : on attend la paire
function update() {
  for (const [h, o] of wins) {
    const n = decode(o);
    if (n !== o.n) log('discord pastille', win.basename(win.dirname(win.dirname(o.path))), JSON.stringify(o.desc), n);
    o.n = n;
    if (n == null) wins.delete(h);
  }
  live = [...wins.values()].reduce((m, o) => max(m, o.n), null);
  held = front ? live : max(held, live);
  send();
}
function onOverlay(m) {
  if (!isDiscord(m.path)) return;
  wins.set(m.hwnd, { n: wins.has(m.hwnd) ? wins.get(m.hwnd).n : null, path: m.path, png: m.png || '', desc: m.desc || '' });
  clearTimeout(timer);
  timer = setTimeout(update, 80);
}
// Discord au premier plan : il montre lui-même ses non-lus, la pastille gardée repart de la sienne
bus.on('windows', (list) => {
  front = list.some((w) => w.active && isDiscord(w.path));
  if (front && held !== live) { held = live; send(); }
});

ipcMain.handle('discord:badge', () => ({ live, held }));
ipcMain.handle('discord:badge-clear', () => { held = live; send(); });

module.exports = { onOverlay };
