'use strict';
// Média : sessions de lecture de Windows, app source et sa fenêtre, commandes, aperçu en direct (miniature DWM).
// Les appels passent par le helper du coin système (native.sys) : ils ne retardent jamais la liste des fenêtres.
const { ipcMain, screen } = require('electron');
const native = require('../../platform/native');
const dock = require('../../dock/windows');
const S = require('../../core/state');
const bus = require('../../core/bus');
const pins = require('../apps/pins');
const images = require('./images');
require('./spotify');

const sys = native.sys;

const BROWSERS = /^(chrome|msedge|firefox|opera|brave|vivaldi|arc)$/;
// Fenêtre de l'app qui joue : même app (exe, AUMID, paquet du Store) et/ou titre qui contient le titre du média
function mediaWindow(s) {
  const app = s.app.toLowerCase().replace(/\.exe$/, '');
  const pkg = app.includes('!') ? app.split('!')[0].split('_')[0] : '';
  const exe = (s.exe || '').toLowerCase();
  const title = (s.title || '').toLowerCase();
  let best = null, score = 0;
  for (const w of S.windows) {
    const p = (w.path || '').toLowerCase(), id = (w.aumid || '').toLowerCase();
    const same = (exe && p === exe) || p.endsWith('\\' + app + '.exe') || (id && (id === app || id.startsWith(app + '.'))) || (pkg && p.includes('\\windowsapps\\' + pkg + '_'));
    const n = (same ? 1 : 0) + (title.length > 2 && (w.title || '').toLowerCase().includes(title) ? 2 : 0);
    if (n > score || (n === score && n && best.minimized && !w.minimized)) { best = w; score = n; }
  }
  return best;
}
// Twitch : chaîne d'un onglet « <chaîne> - Twitch » (login = nom en minuscules, sans espaces)
function twitchLogin(s, w) {
  const m = s.browser && w && /^(.+?) - Twitch\b/.exec(w.title || '');
  const login = m ? m[1].toLowerCase().replace(/\s+/g, '') : '';
  return /^[a-z0-9_]{3,25}$/.test(login) ? login : '';
}
ipcMain.handle('media:get', async () => {
  const r = await sys.call('media', {}, 6000).catch(() => null);
  if (!r || !Array.isArray(r.sessions)) return null;
  for (const s of r.sessions) {
    const w = mediaWindow(s);
    const exe = s.exe || (w && w.path) || '';
    s.exe = exe; // aussi pour retrouver la session audio de l'app (volume, muet)
    s.hwnd = w ? w.hwnd : 0;
    s.winTitle = w ? w.title : '';
    s.minimized = !!(w && w.minimized);
    s.browser = BROWSERS.test(exe.split(/[\\/]/).pop().replace(/\.exe$/i, '').toLowerCase() || s.app.toLowerCase());
    s.twitch = twitchLogin(s, w);
    // grande icône (128 px) : sans image, le panneau la montre en grand au centre
    s.icon = await pins.iconFor(w ? pins.iconSource(w) : s.exe || (s.app.includes('!') ? 'shell:AppsFolder\\' + s.app : ''), 128);
  }
  images.keepFrames(r.sessions);
  return r;
});
// val : aléatoire ('1' / '0') ou répétition ('none', 'track', 'list')
ipcMain.handle('media:cmd', (_e, { cmd, id, pos, val }) => sys.call('media-cmd', { cmd, id: id || '', pos: Number(pos) || 0, val: String(val || '') }, 6000).catch(() => null));

// Aperçu en direct (miniature DWM) posé sur la zone vidéo du panneau : rectangle en px CSS de la fenêtre du dock
let previewOn = false;
ipcMain.handle('media:preview', (e, a) => {
  previewOn = !!(a && a.hwnd);
  if (!previewOn) return sys.call('media-preview', { hwnd: 0 }).catch(() => null);
  const win = dock.senderWin(e);
  const b = win.getContentBounds();
  const dip = { x: b.x + a.x, y: b.y + a.y, width: a.w, height: a.h };
  const r = process.platform === 'win32' ? screen.dipToScreenRect(win, dip) : dip;
  const k = r.width / Math.max(1, a.w);
  return sys.call('media-preview', { hwnd: a.hwnd, x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), r: Math.round((a.r || 0) * k) }).catch(() => null);
});
// dock rechargé sans avoir fermé son panneau : l'aperçu ne doit pas rester à l'écran
bus.on('dock:loaded', () => {
  if (previewOn) { previewOn = false; sys.call('media-preview', { hwnd: 0 }).catch(() => {}); }
});
// clic sur l'aperçu en direct (événement du helper) : la fenêtre qui joue passe devant
const focusPreview = (hwnd) => native.call('focus', { hwnd, toggle: false }).catch(() => {});

Object.assign(module.exports, { focusPreview });
