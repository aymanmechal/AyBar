'use strict';
// Constantes partagées. Les tailles doivent suivre les variables CSS du rendu (--gap, --dock-h).
const os = require('os');

module.exports = {
  WIN_HEIGHT: 680,                              // dock + espace pour les panneaux (zones vides = clic traversant)
  GAP: 6,                                       // marge entre le dock et le bord de l'écran (--gap)
  DOCK_H: { small: 40, medium: 46, large: 54 }, // hauteur du dock (--dock-h)
  LOW_RAM: os.totalmem() <= 8.6 * 1024 ** 3,    // petite config : mode économie automatique
  FAKE_SEC: Number(process.env.AYBAR_FAKE_SECONDARY) || 0, // test : nombre de docks secondaires simulés sur l'écran principal (1 ou 2)
  WM_APPBAR_MSG: 0x0400 + 0x0ab,                // message privé de l'AppBar (positions, plein écran)
};
