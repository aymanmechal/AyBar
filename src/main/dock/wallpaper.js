'use strict';
// Accent « Fond d'écran » : couleur dominante de l'image que Windows garde du fond d'écran (TranscodedWallpaper).
// Lue seulement si l'accent est sur « wallpaper », et décodée seulement quand le fichier a changé. Le résultat va dans
// config.accentWall : tous les docks le reçoivent avec la config, et il est là dès le lancement suivant.
const fs = require('fs');
const path = require('path');
const { nativeImage, nativeTheme } = require('electron');
const cfg = require('../core/config');
const { config } = cfg;
const { log } = require('../core/log');
const { dominant } = require('../core/color');
const S = require('../core/state');
const timers = require('../core/timers');

const FILE = process.env.AYBAR_FAKE_WALLPAPER
  || (process.platform === 'win32' ? path.join(process.env.APPDATA || '', 'Microsoft', 'Windows', 'Themes', 'TranscodedWallpaper') : '');
let seen = '', busy = false;
async function read() {
  if (config.accent !== 'wallpaper' || !FILE || busy) return;
  busy = true;
  try {
    const st = await fs.promises.stat(FILE), key = st.mtimeMs + ':' + st.size;
    if (key !== seen) {
      const img = nativeImage.createFromBuffer(await fs.promises.readFile(FILE));
      if (!img.isEmpty()) { // vide : fichier en cours d'écriture, relu au tour suivant
        seen = key;
        const color = dominant(img.resize({ width: 64, height: 40 }).toBitmap());
        log('fond d\'écran : accent', color || 'aucune couleur franche');
        if (color !== config.accentWall) cfg.update({ accentWall: color });
      }
    }
  } catch (e) { if (e.code !== 'ENOENT') log('fond d\'écran illisible', e.message); }
  busy = false;
}
cfg.events.on('loaded', read);
cfg.events.on('change', (p) => { if ('accent' in p) read(); });
nativeTheme.on('updated', read);
timers.every(60e3, () => { if (!S.sleeping) read(); });
