'use strict';
// Hors Windows (mode simulé ou helper Linux) : quelques API Electron n'existent que sous Windows (messages Win32, conversion
// DIP -> pixels physiques). On les remplace par des équivalents neutres, seulement si elles manquent :
// sous Windows ce fichier ne change rien. À appeler une fois l'app prête (le module screen l'exige).
const { BrowserWindow, screen } = require('electron');

function install() {
  const P = BrowserWindow.prototype;
  if (typeof P.hookWindowMessage !== 'function') P.hookWindowMessage = () => {};
  if (typeof P.unhookWindowMessage !== 'function') P.unhookWindowMessage = () => {};
  const sf = (w) => { try { return (w ? screen.getDisplayMatching(w.getBounds()) : screen.getPrimaryDisplay()).scaleFactor || 1; } catch { return 1; } };
  if (typeof screen.dipToScreenPoint !== 'function') screen.dipToScreenPoint = (p) => ({ x: Math.round(p.x), y: Math.round(p.y) });
  if (typeof screen.screenToDipPoint !== 'function') screen.screenToDipPoint = (p) => ({ x: p.x, y: p.y });
  if (typeof screen.dipToScreenRect !== 'function') {
    screen.dipToScreenRect = (w, r) => { const s = sf(w); return { x: Math.round(r.x * s), y: Math.round(r.y * s), width: Math.round(r.width * s), height: Math.round(r.height * s) }; };
  }
  if (typeof screen.screenToDipRect !== 'function') {
    screen.screenToDipRect = (w, r) => { const s = sf(w); return { x: r.x / s, y: r.y / s, width: r.width / s, height: r.height / s }; };
  }
}

module.exports = { install };
