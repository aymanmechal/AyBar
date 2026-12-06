'use strict';
const { ipcMain, nativeTheme } = require('electron');
const proc = require('../core/proc');
const cfg = require('../core/config');
const { config } = cfg;
const dock = require('./windows');

// ---------------- Mode clair / sombre ----------------
// « Auto » suit le mode *système* de Windows (celui de la barre des tâches : SystemUsesLightTheme),
// relu à chaque changement de thème signalé par Windows et toutes les 60 s (jamais quand le thème est forcé).
let sysDark = true, sysKnown = false;
function readSysTheme() {
  proc.run('reg', ['query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize', '/v', 'SystemUsesLightTheme'], 8000).then(({ ok, out }) => {
    const m = ok && /0x([0-9a-f]+)/i.exec(out || '');
    if (!m) { if (!sysKnown) { sysKnown = true; applyScheme(); } return; } // lecture ratée : on garde le mode connu
    const dark = parseInt(m[1], 16) === 0;
    if (dark !== sysDark || !sysKnown) { sysDark = dark; sysKnown = true; applyScheme(); }
  });
}
const scheme = () => (config.mode === 'light' || config.mode === 'dark' ? config.mode : sysDark ? 'dark' : 'light');
function applyScheme() {
  const sc = scheme();
  if (nativeTheme.themeSource !== sc) nativeTheme.themeSource = sc;   // boîtes de dialogue et menu de l'icône (hors Windows) assortis
  dock.send('scheme', { system: sysDark ? 'dark' : 'light', scheme: sc });
}
ipcMain.handle('scheme:get', () => ({ system: sysDark ? 'dark' : 'light', scheme: scheme() }));

cfg.events.on('change', (p) => { if ('mode' in p) applyScheme(); });

Object.assign(module.exports, { readSysTheme, scheme });
