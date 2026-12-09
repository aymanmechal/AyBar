'use strict';
// Petits utilitaires sans état
const fs = require('fs');
const path = require('path');

const norm = (p) => path.resolve(p).toLowerCase();          // chemin comparable
const norm2 = (p) => String(p || '').toLowerCase();        // texte comparable
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const expandEnv = (s) => (s || '').replace(/%([^%]+)%/g, (_, k) => process.env[k] || process.env[k.toUpperCase()] || '');
const timeout = (ms) => new Promise((r) => setTimeout(r, ms));
// Appli web installée (Chrome, Edge, Brave… : AppUserModelID « Chrome._crx_<id> »)
const isWebApp = (aumid) => /\._crx_/i.test(aumid || '');
// Fenêtre qui a sa propre identité Windows : app du Store ou appli web installée.
// Elle se range sous son AppUserModelID, pas sous l'exécutable qui l'héberge (ApplicationFrameHost, chrome.exe…).
const ownsId = (w) => !!(w && w.aumid) && (/ApplicationFrameHost|\\WindowsApps\\/i.test(w.path || '') || isWebApp(w.aumid));
// Arguments d'une ligne de commande : un argument peut contenir un morceau entre guillemets (--profile-directory="Profile 1")
const splitArgs = (s) => (String(s || '').match(/(?:[^\s"]+|"[^"]*")+/g) || []).map((a) => a.replace(/"/g, ''));

// Renommage qui réessaie : sous Windows, l'antivirus ou l'indexeur tient parfois le fichier une fraction de seconde (EPERM, EBUSY)
function renameRetry(from, to) {
  for (let i = 0; ; i++) {
    try { return fs.renameSync(from, to); } catch (e) {
      if (i >= 4 || !['EPERM', 'EBUSY', 'EACCES'].includes(e.code)) { try { fs.unlinkSync(from); } catch {} throw e; }
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100);
    }
  }
}

// Fichiers JSON de données : jamais à moitié écrits (coupure de courant, plantage pendant l'écriture).
// On écrit un .tmp puis on le renomme ; la version précédente reste en .bak.
function writeJson(file, obj, pretty) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file + '.tmp', JSON.stringify(obj, null, pretty ? 2 : 0));
  try { fs.copyFileSync(file, file + '.bak'); } catch {}
  renameRetry(file + '.tmp', file);
}
// Lecture : fichier abîmé -> mis de côté en .<date>.corrupt (jamais écrasé), et la copie .bak est utilisée
function readJson(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) {
    if (e.code === 'ENOENT') return null;
    try { fs.renameSync(file, `${file}.${Date.now()}.corrupt`); } catch {}
    console.warn('fichier abîmé, copie de secours utilisée :', file);
  }
  try { return JSON.parse(fs.readFileSync(file + '.bak', 'utf8')); } catch { return null; }
}

module.exports = { norm, norm2, uid, expandEnv, timeout, isWebApp, ownsId, splitArgs, writeJson, readJson, renameRetry };
