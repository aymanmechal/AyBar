// Gestion de la barre des tâches Windows : masquage au lancement, restauration à la fermeture.
const fs = require('fs');
const path = require('path');
const { app } = require('electron');
const native = require('./native');

const ABS_AUTOHIDE = 1;
const ABS_ALWAYSONTOP = 2;

const stateFile = () => path.join(app.getPath('userData'), 'taskbar-original.json');

let mode = 'off';        // 'hide' | 'autohide' | 'off'
let guardTimer = null;

async function readOriginal() {
  // Si un fichier existe déjà, c'est qu'on a crashé : il contient le VRAI état d'origine.
  try { return JSON.parse(fs.readFileSync(stateFile(), 'utf8')).state; } catch {}
  const state = Number(await native.call('taskbar-get'));
  fs.writeFileSync(stateFile(), JSON.stringify({ state }));
  return state;
}

async function apply(newMode) {
  mode = newMode;
  clearInterval(guardTimer);
  if (mode === 'off') return restore();
  await readOriginal();
  await native.call('taskbar-set', { state: ABS_AUTOHIDE });
  if (mode === 'hide') {
    await native.call('taskbar-show', { show: false });
    // Explorer réaffiche parfois la barre (redémarrage d'explorer, changement d'écran...)
    guardTimer = setInterval(() => native.call('taskbar-show', { show: false }).catch(() => {}), 4000);
  } else {
    await native.call('taskbar-show', { show: true });
  }
}

async function restore() {
  clearInterval(guardTimer);
  let original = ABS_ALWAYSONTOP;
  try { original = JSON.parse(fs.readFileSync(stateFile(), 'utf8')).state; } catch {}
  try {
    await native.call('taskbar-set', { state: original });
    await native.call('taskbar-show', { show: true });
  } catch (e) { console.error('restore taskbar', e); }
  try { fs.unlinkSync(stateFile()); } catch {}
}

module.exports = { apply, restore };
