'use strict';
// Raccourcis (widget « Raccourcis », façon Stream Deck) : chaque bouton enchaîne une ou plusieurs étapes
// (app, lien, touches, texte, commande, multimédia, action AyBar), avec une attente possible après chacune.
// Les boutons vivent dans config.deckButtons ; le rendu demande d'exécuter un bouton par son identifiant.
const { ipcMain, shell, dialog, BrowserWindow } = require('electron');
const { spawn } = require('child_process');
const cfg = require('../../core/config');
const { config } = cfg;
const { log } = require('../../core/log');
const { timeout } = require('../../core/util');
const native = require('../../platform/native');
const pins = require('../apps/pins');
const { parseKeys } = require('./keys');
const solo = require('../discord/solo');
const cinema = require('../cinema');
const awake = require('../system/awake');
const away = require('../../dock/away');

// Multimédia : touches du clavier (Windows les envoie au lecteur actif)
const MEDIA = { play: 0xb3, next: 0xb0, prev: 0xb1, volUp: 0xaf, volDown: 0xae, mute: 0xad };

async function toggleMute(target) {
  const a = await native.sys.call('audio');
  const cur = a && a[target];
  if (!cur) return 'aucun périphérique audio';
  await native.sys.call(target === 'mic' ? 'audio-mic' : 'audio-out', { vol: -1, mute: cur.mute ? 0 : 1 });
  return '';
}
const AYBAR = {
  mic: () => toggleMute('mic'),
  sound: () => toggleMute('out'),
  boost: () => { cfg.update({ boost: !config.boost }); return ''; },
  desktop: () => native.call('combo', { a: 0x5b, b: 0x44 }).then(() => ''),
  discordsolo: () => solo.toggle().then(() => ''),
  cinema: () => { cinema.toggle(); return ''; },
  awake: () => { awake.toggle(); return ''; },
  autohide: () => { away.toggleAutoHide(); return ''; },
};

// Touches et texte vont à la fenêtre au premier plan : si c'est le dock (bouton du panneau), on la lui rend d'abord
async function releaseFocus() {
  const w = BrowserWindow.getFocusedWindow();
  if (!w) return;
  w.blur();
  await timeout(150);
}

// Une étape : renvoie '' si c'est parti, sinon ce qui a échoué (montré sous le bouton)
async function runStep(st) {
  const v = String(st.value || '');
  switch (st.type) {
    case 'app': {
      if (!v.trim()) return 'aucune app choisie';
      const r = await pins.launchPath(v.trim());
      return r === 'introuvable' ? `introuvable (${v.trim()}) : corrige le chemin avec Modifier` : r === 'refusé' ? 'Windows a refusé de l\'ouvrir' : '';
    }
    case 'url':
      if (!/^[a-z][a-z0-9+.-]*:/i.test(v.trim()) || /^(file|javascript):/i.test(v.trim())) return 'adresse invalide';
      await shell.openExternal(v.trim());
      return '';
    case 'keys': {
      const k = parseKeys(v);
      if (!k.vks) return k.bad ? `touche inconnue : ${k.bad}` : 'aucune touche';
      await releaseFocus();
      await native.call('keys', { vks: k.vks });
      log('raccourcis : touches', v, k.vks.map((x) => '0x' + x.toString(16)).join('+'));
      return '';
    }
    case 'text':
      if (!v) return 'texte vide';
      await releaseFocus();
      await native.call('type-text', { text: v.slice(0, 2000) });
      log('raccourcis : texte tapé,', Math.min(v.length, 2000), 'caractères');
      return '';
    case 'cmd': {
      if (!v.trim()) return 'commande vide';
      const c = spawn(v, { shell: true, detached: true, stdio: 'ignore', windowsHide: true });
      c.on('error', (e) => log('raccourcis : commande', e.message));
      c.unref();
      log('raccourcis : commande lancée');
      return '';
    }
    case 'media':
      if (!MEDIA[v]) return 'action multimédia inconnue';
      await native.call('key', { vk: MEDIA[v] });
      return '';
    case 'aybar':
      if (!AYBAR[v]) return 'action AyBar inconnue';
      return AYBAR[v]();
    default:
      return 'étape inconnue';
  }
}

// Un bouton à la fois : un double clic ne relance pas la suite pendant qu'elle tourne
const running = new Set();
async function runButton(id) {
  const b = (config.deckButtons || []).find((x) => x.id === id);
  if (!b) return { error: 'bouton introuvable' };
  if (running.has(id)) return { busy: true };
  running.add(id);
  try {
    const steps = (b.steps || []).slice(0, 10);
    log('raccourcis : bouton', JSON.stringify(b.label || ''), steps.map((s) => s.type).join(', '));
    for (let i = 0; i < steps.length; i++) {
      let err;
      try { err = await runStep(steps[i]); } catch (e) { err = e.message; }
      if (err) { log('raccourcis : étape', i + 1, 'en échec :', err); return { error: err, step: i + 1 }; }
      const wait = Math.min(Math.max(Number(steps[i].wait) || 0, 0), 10000);
      if (wait && i < steps.length - 1) await timeout(wait);
    }
    return { ok: true };
  } finally { running.delete(id); }
}

ipcMain.handle('deck:run', (_e, id) => runButton(id));
ipcMain.handle('deck:pick', async (_e, kind) => {
  const r = await dialog.showOpenDialog({
    title: kind === 'folder' ? 'Choisir un dossier' : 'Choisir une app ou un fichier',
    properties: [kind === 'folder' ? 'openDirectory' : 'openFile'],
  });
  return r.canceled ? '' : r.filePaths[0] || '';
});

require('./hotkeys').init(runButton);

Object.assign(module.exports, { runButton });
