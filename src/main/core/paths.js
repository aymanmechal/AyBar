'use strict';
// Chemins du projet, en un seul endroit (les modules ne calculent jamais de chemin relatif à __dirname)
const path = require('path');

const MAIN = path.join(__dirname, '..');
const ROOT = path.join(MAIN, '..', '..');
module.exports = {
  ROOT,
  MAIN,
  PLATFORM: path.join(MAIN, 'platform'),
  PRELOAD: path.join(MAIN, 'preload.js'),
  RENDERER_INDEX: path.join(ROOT, 'src', 'renderer', 'index.html'),
  ASSETS: path.join(ROOT, 'assets'),
  TRAY_ICON: path.join(ROOT, 'assets', 'tray.png'),
  PKG: path.join(ROOT, 'package.json'),
};
