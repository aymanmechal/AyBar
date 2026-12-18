'use strict';
// Pastille des non-lus de Discord : celle qu'il pose sur son bouton de la barre Windows (ITaskbarList3), relayée par le
// helper du coin système (événement « overlay »). Discord n'écrit pas le nombre dans le titre de sa fenêtre, et cette
// fenêtre est cachée quand il est réduit dans la zone de notification ; la pastille, elle, est toujours envoyée.
// C'est une image : on la compare aux pastilles de Discord (badge-1 à badge-9, « 9+ », point) pour lire le nombre.
const fs = require('fs');
const path = require('path');
const { ipcMain, nativeImage } = require('electron');
const dock = require('../../dock/windows');

const isDiscord = (p) => /^discord(ptb|canary)?\.exe$/i.test(path.basename(String(p || '')));
let count = null; // null : pas de pastille ; 0 : messages non lus sans nombre ; 1 à 9 ; 10 : « 9+ »
const refs = new Map(); // dossier de Discord -> pastilles de référence

const pixels = (img) => img.resize({ width: 16, height: 16, quality: 'best' }).toBitmap();
function references(exe) {
  const dir = path.dirname(exe);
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
// pastille la plus proche ; icônes de Discord introuvables : point (non lus, nombre inconnu)
function decode(png, exe) {
  const img = pixels(nativeImage.createFromDataURL(png));
  let best = 11, min = Infinity;
  references(exe).forEach((ref, i) => {
    let d = 0;
    for (let k = 0; k < img.length; k++) d += Math.abs(img[k] - ref[k]);
    if (d < min) { min = d; best = i + 1; }
  });
  return best === 11 ? 0 : best;
}

function onOverlay(m) {
  if (!isDiscord(m.path)) return;
  count = m.png ? decode(m.png, m.path) : null;
  dock.send('discord:badge', count);
}

ipcMain.handle('discord:badge', () => count);

module.exports = { onOverlay, decode };
