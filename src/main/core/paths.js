'use strict';
// Chemins du projet, en un seul endroit. Seul platform/ calcule les siens (__dirname) : ses scripts sont
// sortis de l'archive app.asar (app.asar.unpacked).
const path = require('path');

const MAIN = path.join(__dirname, '..');
const ROOT = path.join(MAIN, '..', '..');
module.exports = {
  PRELOAD: path.join(MAIN, 'preload.js'),
  RENDERER_INDEX: path.join(ROOT, 'src', 'renderer', 'index.html'),
  MENU_HTML: path.join(ROOT, 'src', 'renderer', 'menu.html'),
  WA_HTML: path.join(ROOT, 'src', 'renderer', 'wa.html'),
  TRAY_ICON: path.join(ROOT, 'assets', 'tray.png'),
  PKG: path.join(ROOT, 'package.json'),
};
