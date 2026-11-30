'use strict';
// Démarrage avec la session. Windows : setLoginItemSettings ; version de dev (npm start) : electron a besoin du
// dossier de l'app en argument. Linux : setLoginItemSettings n'y fait rien, on écrit ~/.config/autostart/aybar.desktop (XDG).
const fs = require('fs');
const os = require('os');
const path = require('path');
const { app, ipcMain } = require('electron');
const { log } = require('../core/log');
const cfg = require('../core/config');

const loginOpts = () => (app.isPackaged ? {} : { path: process.execPath, args: [app.getAppPath()] });

const LINUX = process.platform === 'linux';
const AUTOSTART = path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config'), 'autostart', 'aybar.desktop');
// AppImage : le fichier .AppImage lui-même (process.execPath est dans un montage temporaire, différent à chaque lancement)
const quote = (s) => (/^[\w./+-]+$/.test(s) ? s : '"' + s.replace(/(["`$\\])/g, '\\$1') + '"');
const execLine = () => 'Exec=' + [process.env.APPIMAGE || process.execPath, ...(app.isPackaged ? [] : [app.getAppPath()])].map(quote).join(' ');
const readAutostart = () => { try { return fs.readFileSync(AUTOSTART, 'utf8'); } catch { return null; } };

function setLogin(on) {
  try {
    if (!LINUX) return app.setLoginItemSettings({ openAtLogin: on, ...loginOpts() });
    if (!on) return fs.rmSync(AUTOSTART, { force: true });
    fs.mkdirSync(path.dirname(AUTOSTART), { recursive: true });
    fs.writeFileSync(AUTOSTART, ['[Desktop Entry]', 'Type=Application', 'Name=AyBar', 'Comment=Dock pour le bureau', execLine(), 'Icon=aybar', 'Terminal=false', 'X-GNOME-Autostart-enabled=true', ''].join('\n'));
  } catch (e) { log('démarrage avec la session', e.message); }
}
// Linux : entrée présente avec le bon chemin (une AppImage mise à jour change de nom : l'entrée est alors réécrite) ;
// « Hidden » ou « X-GNOME-Autostart-enabled=false » : désactivée dans les réglages de la session
function loginState() {
  if (!LINUX) return app.getLoginItemSettings(loginOpts());
  const t = readAutostart();
  return { openAtLogin: t != null && t.split('\n').includes(execLine()), executableWillLaunchAtLogin: t != null && !/^(Hidden=true|X-GNOME-Autostart-enabled=false)$/m.test(t) };
}

// Réglages : « désactivé » dans le Gestionnaire des tâches → Démarrage (l'entrée existe, Windows ne la lance pas)
ipcMain.handle('login:state', () => {
  const s = loginState();
  return { blocked: !!s.openAtLogin && s.executableWillLaunchAtLogin === false };
});

cfg.events.on('change', (p) => { if ('launchAtLogin' in p) setLogin(!!cfg.config.launchAtLogin); });

module.exports = { setLogin, loginState };
