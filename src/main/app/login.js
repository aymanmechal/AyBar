'use strict';
// Démarrage avec Windows. Version de dev (npm start) : electron.exe a besoin du dossier de l'app en argument.
const { app, ipcMain } = require('electron');
const { log } = require('../core/log');

const loginOpts = () => (app.isPackaged ? {} : { path: process.execPath, args: [app.getAppPath()] });
function setLogin(on) { try { app.setLoginItemSettings({ openAtLogin: on, ...loginOpts() }); } catch (e) { log('démarrage avec Windows', e.message); } }
const loginState = () => app.getLoginItemSettings(loginOpts());

// Réglages : « désactivé » dans le Gestionnaire des tâches → Démarrage (l'entrée existe, Windows ne la lance pas)
ipcMain.handle('login:state', () => {
  const s = loginState();
  return { blocked: !!s.openAtLogin && s.executableWillLaunchAtLogin === false };
});

module.exports = { setLogin, loginState };
