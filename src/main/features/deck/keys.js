'use strict';
// Raccourcis : « Ctrl+Maj+M » -> codes de touches Windows (VK), sans dépendance (testé par scripts/smoke.js)
// noms de touches (français ou anglais, sans tenir compte de la casse) -> codes de touches Windows (VK)
const NAMED = {
  ctrl: 0x11, control: 0x11, maj: 0x10, shift: 0x10, alt: 0x12, altgr: 0xa5, win: 0x5b, super: 0x5b,
  espace: 0x20, space: 0x20, entrée: 0x0d, entree: 0x0d, enter: 0x0d, tab: 0x09, échap: 0x1b, echap: 0x1b, esc: 0x1b, escape: 0x1b,
  retour: 0x08, backspace: 0x08, suppr: 0x2e, delete: 0x2e, inser: 0x2d, insert: 0x2d, début: 0x24, home: 0x24, fin: 0x23, end: 0x23,
  pgpréc: 0x21, pageup: 0x21, pgsuiv: 0x22, pagedown: 0x22, gauche: 0x25, left: 0x25, haut: 0x26, up: 0x26, droite: 0x27, right: 0x27,
  bas: 0x28, down: 0x28, impr: 0x2c, imprécran: 0x2c, printscreen: 0x2c, pause: 0x13,
};
// « Ctrl+Maj+M » -> [0x11, 0x10, 0x4d] ; une touche inconnue -> { bad: 'nom' }
function parseKeys(s) {
  const parts = String(s || '').split('+').map((p) => p.trim()).filter(Boolean);
  if (!parts.length) return { bad: '' };
  const vks = [];
  for (const p of parts) {
    const k = p.toLowerCase();
    let vk = NAMED[k];
    if (vk == null && /^[a-z0-9]$/.test(k)) vk = k.toUpperCase().charCodeAt(0);
    if (vk == null && /^f([1-9]|1\d|2[0-4])$/.test(k)) vk = 0x6f + Number(k.slice(1));
    if (vk == null && /^pavnum[0-9]$/.test(k)) vk = 0x60 + Number(k.slice(-1));
    if (vk == null) return { bad: p };
    vks.push(vk);
  }
  return { vks };
}

// « Ctrl+Maj+M » -> « Control+Shift+M » (raccourci global d'Electron) ; '' si une touche n'y a pas d'équivalent
const ACCEL = { ctrl: 'Control', control: 'Control', maj: 'Shift', shift: 'Shift', alt: 'Alt', win: 'Super', super: 'Super',
  espace: 'Space', space: 'Space', entrée: 'Return', entree: 'Return', enter: 'Return', tab: 'Tab', échap: 'Escape', echap: 'Escape', esc: 'Escape',
  retour: 'Backspace', backspace: 'Backspace', suppr: 'Delete', delete: 'Delete', inser: 'Insert', insert: 'Insert', début: 'Home', home: 'Home',
  fin: 'End', end: 'End', pgpréc: 'PageUp', pageup: 'PageUp', pgsuiv: 'PageDown', pagedown: 'PageDown', gauche: 'Left', left: 'Left',
  haut: 'Up', up: 'Up', droite: 'Right', right: 'Right', bas: 'Down', down: 'Down', impr: 'PrintScreen', printscreen: 'PrintScreen' };
function toAccel(s) {
  const out = [];
  for (const p of String(s || '').split('+').map((x) => x.trim()).filter(Boolean)) {
    const k = p.toLowerCase();
    const a = ACCEL[k] || (/^[a-z0-9]$/.test(k) && k.toUpperCase()) || (/^f([1-9]|1\d|2[0-4])$/.test(k) && k.toUpperCase())
      || (/^pavnum[0-9]$/.test(k) && 'num' + k.slice(-1));
    if (!a) return '';
    out.push(a);
  }
  return out.join('+');
}

module.exports = { parseKeys, toAccel };
