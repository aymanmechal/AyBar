// Mode cinéma (widget « Mode cinéma ») : chaque écran est allumé, assombri (voile transparent) ou noir.
//  - à la main : un écran au choix (principal compris), ou les autres écrans d'un coup (« Lancer maintenant ») ;
//  - automatique (config.cinema) : un écran est en plein écran depuis 3 s (film, jeu ; dock/away.js) -> chacun des autres
//    prend son réglage « pendant un film » (config.cinemaScreens), jusqu'à la sortie du plein écran.
// Un clic sur un écran voilé le rallume (ou la souris qui arrive dessus, au choix). Assombri et « utilisable » : les clics
// passent à travers le voile, on le retire depuis le widget. Une alarme du minuteur rallume tout (features/alarm).
// Voiles sans focus : le jeu garde le clavier.
'use strict';
const { app, BrowserWindow, ipcMain, screen } = require('electron');
const { log } = require('../../core/log');
const cfg = require('../../core/config');
const { config } = cfg;
const bus = require('../../core/bus');
const dock = require('../../dock/windows');
const { FAKE_SEC } = require('../../core/constants');

const MODES = ['on', 'dim', 'black'];
const FS_ON = 3000, FS_OFF = 2000; // écrans secondaires : même marge que l'écran principal (dock/away.js)
const veils = new Map();  // id de l'écran -> { w: fenêtre, sig: ce qui oblige à la recréer }
const manual = new Map(); // id de l'écran -> { mode, wake } choisi à la main ; « on » : rallumé pendant un film, oublié à la fin
const fs = new Set();     // écrans en plein écran (clés)
const fsTimers = new Map();
const drafts = new Map(); // clé de l'écran -> intensité en cours de réglage (curseur), enregistrée une fois lâchée

const isMain = (d) => d.id === screen.getPrimaryDisplay().id;
// réglages d'un écran ; sans réglage : le principal reste allumé, les autres prennent cinemaShade / cinemaDim
function prefs(d) {
  const p = (config.cinemaScreens || {})[dock.monKey(d)] || {};
  return {
    film: MODES.includes(p.film) ? p.film : isMain(d) && !FAKE_SEC ? 'on' : config.cinemaShade === 'dim' ? 'dim' : 'black',
    dim: Math.min(95, Math.max(10, drafts.get(dock.monKey(d)) || Number(p.dim) || Number(config.cinemaDim) || 70)),
  };
}
const film = (d) => (config.cinema && fs.size && (FAKE_SEC || !fs.has(dock.monKey(d))) ? prefs(d).film : 'on');
const modeOf = (d) => (manual.has(d.id) ? manual.get(d.id).mode : film(d));

// écrans, le principal d'abord, puis de gauche à droite
function list() {
  const prim = screen.getPrimaryDisplay(), pb = prim.bounds;
  const others = screen.getAllDisplays().filter((d) => d.id !== prim.id).sort((a, b) => a.bounds.x - b.bounds.x || a.bounds.y - b.bounds.y);
  const where = (b) => { const dx = b.x + b.width / 2 - (pb.x + pb.width / 2), dy = b.y + b.height / 2 - (pb.y + pb.height / 2);
    return Math.abs(dx) >= Math.abs(dy) ? (dx < 0 ? 'à gauche' : 'à droite') : (dy < 0 ? 'au-dessus' : 'en dessous'); };
  return [prim, ...others].map((d, i) => ({ id: d.id, name: i ? `Écran ${i + 1}` : 'Écran principal', where: i ? where(d.bounds) : '', bounds: d.bounds,
    size: `${Math.round(d.bounds.width * d.scaleFactor)}×${Math.round(d.bounds.height * d.scaleFactor)}`, mode: modeOf(d), ...prefs(d) }));
}
const state = () => ({ active: veils.size > 0, fs: fs.size > 0, screens: list() });
const push = () => dock.send('cinema', state());

// « réveil » : la page change son titre (pas besoin de pont IPC pour une page sans code AyBar)
const page = (wake, pass, black) => 'data:text/html;charset=utf-8,' + encodeURIComponent(`<!doctype html><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
<style>html,body{margin:0;height:100%;background:#000;overflow:hidden;font:15px "Segoe UI",sans-serif;user-select:none;${black ? 'cursor:none' : ''}}
p{position:absolute;inset:auto 0 48%;text-align:center;color:#8a8580;margin:0;animation:f 5s forwards}
@keyframes f{0%,60%{opacity:1}100%{opacity:0}}</style>
${pass ? '' : `<p>${wake === 'mouse' ? 'Passe la souris ici pour rallumer cet écran' : 'Clique pour rallumer cet écran'}</p>
<script>const w=()=>{document.title='wake'};addEventListener('mousedown',w);addEventListener('contextmenu',(e)=>e.preventDefault());
${wake === 'mouse' ? "addEventListener('mousemove',w,{once:true});" : ''}</script>`}`);

function open(d, wake, pass, black) {
  const w = new BrowserWindow({ ...d.bounds, frame: false, show: false, focusable: false, skipTaskbar: true, resizable: false, movable: false,
    minimizable: false, maximizable: false, fullscreenable: false, hasShadow: false, backgroundColor: '#000000',
    webPreferences: { sandbox: true, contextIsolation: true, javascript: true, spellcheck: false } });
  w.setAlwaysOnTop(true, 'screen-saver', 1); // au-dessus des barres d'AyBar de cet écran
  w.setBounds(d.bounds);
  if (pass) w.setIgnoreMouseEvents(true);
  w.on('page-title-updated', (e, t) => {
    e.preventDefault();
    if (t !== 'wake') return;
    log('mode cinéma : écran rallumé');
    set(d, 'on'); render();
  });
  w.on('closed', () => { if (veils.has(d.id) && veils.get(d.id).w === w) { veils.delete(d.id); push(); } });
  w.once('ready-to-show', () => { if (!w.isDestroyed()) w.showInactive(); });
  w.loadURL(page(wake, pass, black));
  return w;
}
function drop(id) {
  const v = veils.get(id);
  veils.delete(id);
  if (v && !v.w.isDestroyed()) v.w.destroy();
}
// Choix à la main. « on » n'est retenu que s'il contredit le mode automatique
function set(d, mode, wake = 'click') { if (mode === 'on' && film(d) === 'on') manual.delete(d.id); else manual.set(d.id, { mode, wake }); }

// Met chaque écran dans son état voulu, puis prévient les barres
function render() {
  const all = screen.getAllDisplays(), keys = all.map(dock.monKey);
  for (const k of [...fs]) if (!keys.includes(k)) fs.delete(k);
  for (const [id, m] of [...manual]) { const d = all.find((x) => x.id === id); if (!d || (m.mode === 'on' && film(d) === 'on')) manual.delete(id); }
  for (const id of [...veils.keys()]) if (!all.some((d) => d.id === id)) drop(id); // écran débranché : son voile irait par-dessus le film
  for (const d of all) {
    const mode = modeOf(d), cur = veils.get(d.id);
    if (mode === 'on') { if (cur) { drop(d.id); log('mode cinéma : allumé,', isMain(d) ? 'principal' : 'autre'); } continue; }
    const black = mode === 'black', pass = !black && !!config.cinemaThrough;
    const sig = [mode, pass, manual.has(d.id) ? manual.get(d.id).wake : config.cinemaWake].join();
    if (!cur || cur.sig !== sig) {
      drop(d.id);
      veils.set(d.id, { w: open(d, sig.split(',')[2], pass, black), sig });
      log(`mode cinéma : ${black ? 'noir' : `assombri à ${prefs(d).dim} %${pass ? ', utilisable' : ''}`},`, isMain(d) ? 'principal' : 'autre');
    }
    const { w } = veils.get(d.id);
    w.setOpacity(black ? 1 : prefs(d).dim / 100);
  }
  push();
}

// tout rallumer (widget, alarme, bouton Raccourcis)
function wake() { for (const d of screen.getAllDisplays()) set(d, 'on'); render(); }
// voiler les autres écrans tout de suite, chacun comme pendant un film (test sur un seul écran : lui-même)
function now() {
  const others = screen.getAllDisplays().filter((d) => FAKE_SEC || !isMain(d));
  const some = others.some((d) => prefs(d).film !== 'on');
  for (const d of others) set(d, some ? prefs(d).film : config.cinemaShade === 'dim' ? 'dim' : 'black', config.cinemaWake);
  render();
}
const toggle = () => (veils.size ? wake() : now());

const find = (id) => screen.getAllDisplays().find((d) => d.id === +id);
ipcMain.handle('cinema:get', state);
ipcMain.handle('cinema:now', (_e, on) => { if (on) now(); else wake(); return state(); });
// un écran : allumé, assombri ou noir, tout de suite
ipcMain.handle('cinema:screen', (_e, id, mode) => { const d = find(id); if (d && MODES.includes(mode)) { set(d, mode); render(); } return state(); });
// réglages d'un écran, visibles tout de suite s'il est voilé
const save = (d, patch) => cfg.update({ cinemaScreens: { ...config.cinemaScreens, [dock.monKey(d)]: { ...prefs(d), ...patch } } });
ipcMain.handle('cinema:film', (_e, id, mode) => { const d = find(id); if (d && MODES.includes(mode)) save(d, { film: mode }); return state(); });
let saveT = null;
ipcMain.handle('cinema:dim', (_e, id, v) => {
  const d = find(id), key = d && dock.monKey(d);
  if (!d) return;
  drafts.set(key, Math.round(Math.min(95, Math.max(10, Number(v) || 0))));
  if (modeOf(d) === 'dim' && veils.has(d.id)) veils.get(d.id).w.setOpacity(prefs(d).dim / 100);
  clearTimeout(saveT);
  saveT = setTimeout(() => { for (const x of screen.getAllDisplays()) if (drafts.has(dock.monKey(x))) save(x, {}); drafts.clear(); }, 400);
});

function fullscreen(key, on) { if (on) fs.add(key); else fs.delete(key); render(); }
bus.on('dock:mainfs', (on) => fullscreen(dock.monKey(screen.getPrimaryDisplay()), on)); // déjà temporisé
bus.on('dock:secfs', (key, on) => { clearTimeout(fsTimers.get(key)); fsTimers.set(key, setTimeout(() => fullscreen(key, on), on ? FS_ON : FS_OFF)); });
cfg.events.on('change', (p) => { if (Object.keys(p).some((k) => k.startsWith('cinema'))) render(); });
app.whenReady().then(() => {
  screen.on('display-removed', render);
  screen.on('display-metrics-changed', (_e, d) => { const v = veils.get(d.id); if (v) v.w.setBounds(d.bounds); push(); });
});

module.exports = { wake, toggle };
