'use strict';
// État d'exécution partagé entre les modules du dock. Seul ce qui est lu par plusieurs modules vit ici ;
// le reste reste privé à son module.
module.exports = {
  win: null,              // fenêtre du dock principal (BrowserWindow)
  hwnd: 0,                // son handle Win32
  secondary: new Map(),   // displayId -> { win, hwnd, display, key (monKey), appbar, away, fsSignal, votes, timer }
  away: false,            // dock rangé : app plein écran OU masquage automatique
  fullscreen: false,      // une app plein écran (film, jeu) occupe l'écran principal
  mainFs: false,          // écran principal en plein écran depuis plus de 3 s (barres « plein écran » des autres écrans, dock/away.js)
  peek: false,            // dock rangé mais révélé temporairement par la souris
  parked: false,          // fenêtre déplacée hors écran
  windows: [],            // dernière liste des fenêtres ouvertes (tous écrans)
  panelOpen: false,       // un panneau est ouvert dans le dock principal
  sleeping: false,        // veille (dock rangé ou session verrouillée) : sondages en pause
  ecoOn: false,           // mode économie actif
};
