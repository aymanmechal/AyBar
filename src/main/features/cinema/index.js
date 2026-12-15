// Mode cinéma (widget « Mode cinéma ») : les écrans autres que le principal passent au noir, ou s'assombrissent.
// Automatique : l'écran principal est en plein écran depuis 3 s (film, jeu ; dock/away.js annonce 'dock:mainfs'), jusqu'à
// la sortie du plein écran. Ou à la demande depuis le widget, jusqu'à « Rallumer ». Un clic sur un écran voilé le rallume
// (ou la souris qui arrive dessus, au choix). Assombris et « utilisables » : les clics passent à travers le voile, on le
// retire depuis le widget. Une alarme du minuteur rallume tout (features/alarm). Fenêtres sans focus : le jeu garde le clavier.
'use strict';
const { app, BrowserWindow, ipcMain, screen } = require('electron');
const { log } = require('../../core/log');
const cfg = require('../../core/config');
const { config } = cfg;
const bus = require('../../core/bus');
const dock = require('../../dock/windows');
const { FAKE_SEC } = require('../../core/constants');

const shades = new Set();
let fsOn = false, manual = false;

const through = () => config.cinemaShade === 'dim' && !!config.cinemaThrough;
const opacity = () => (config.cinemaShade === 'dim' ? (config.cinemaDim || 85) / 100 : 1);
const state = () => ({ active: shades.size > 0, manual, fs: fsOn });
const push = () => dock.send('cinema', state());

// « réveil » : la page change son titre (pas besoin de pont IPC pour une page sans code AyBar)
const page = (wake, pass) => 'data:text/html;charset=utf-8,' + encodeURIComponent(`<!doctype html><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
<style>html,body{margin:0;height:100%;background:#000;overflow:hidden;font:15px "Segoe UI",sans-serif;user-select:none}
p{position:absolute;inset:auto 0 48%;text-align:center;color:#8a8580;margin:0;animation:f 5s forwards}
@keyframes f{0%,60%{opacity:1}100%{opacity:0}}</style>
${pass ? '' : `<p>${wake === 'mouse' ? 'Passe la souris ici pour rallumer cet écran' : 'Clique pour rallumer cet écran'}</p>
<script>const w=()=>{document.title='wake'};addEventListener('mousedown',w);addEventListener('contextmenu',(e)=>e.preventDefault());
${wake === 'mouse' ? "addEventListener('mousemove',w,{once:true});" : ''}</script>`}`);

function displays() {
  const p = screen.getPrimaryDisplay();
  if (FAKE_SEC) return [p]; // test sur un seul écran : un voile sur l'écran principal suffit à vérifier
  return screen.getAllDisplays().filter((d) => d.id !== p.id);
}

function cover() {
  const pass = through();
  for (const d of displays()) {
    const w = new BrowserWindow({ ...d.bounds, frame: false, show: false, focusable: false, skipTaskbar: true, resizable: false, movable: false,
      minimizable: false, maximizable: false, fullscreenable: false, hasShadow: false, backgroundColor: '#000000',
      webPreferences: { sandbox: true, contextIsolation: true, javascript: true, spellcheck: false } });
    w.setAlwaysOnTop(true, 'screen-saver', 1); // au-dessus des barres d'AyBar de cet écran
    w.setBounds(d.bounds);
    w.setOpacity(opacity());
    if (pass) w.setIgnoreMouseEvents(true);
    w.on('page-title-updated', (e, t) => {
      e.preventDefault();
      if (t !== 'wake') return;
      log('mode cinéma : écran rallumé');
      w.destroy();
    });
    w.on('closed', () => { shades.delete(w); if (!shades.size) { manual = false; push(); } });
    w.once('ready-to-show', () => { if (!w.isDestroyed()) w.showInactive(); });
    w.loadURL(page(config.cinemaWake, pass));
    shades.add(w);
  }
  log(`mode cinéma : ${shades.size} écran(s) ${config.cinemaShade === 'dim' ? `assombri(s)${pass ? ', utilisables' : ''}` : 'en noir'}`);
  push();
}
function wake() {
  if (!shades.size) return;
  for (const w of [...shades]) if (!w.isDestroyed()) w.destroy();
  shades.clear();
  manual = false;
  log('mode cinéma : écrans rallumés');
  push();
}
function sync() { if (manual || (fsOn && config.cinema)) { if (!shades.size) cover(); } else wake(); }

ipcMain.handle('cinema:get', state);
// depuis le widget : voiler les autres écrans tout de suite (true) ou les rallumer (false)
ipcMain.handle('cinema:now', (_e, on) => {
  if (on) { manual = true; sync(); } else wake();
  return state();
});

bus.on('dock:mainfs', (v) => {
  fsOn = v;
  if (!v && manual) { push(); return; } // voilé à la main : reste voilé après un film
  sync(); push();
});
cfg.events.on('change', (p) => {
  if ('cinema' in p && !manual) sync();
  if ('cinemaDim' in p) for (const w of shades) if (!w.isDestroyed()) w.setOpacity(opacity());
  // nouveau réglage visible tout de suite
  if (('cinemaShade' in p || 'cinemaWake' in p || 'cinemaThrough' in p) && shades.size) {
    const m = manual;
    wake(); manual = m; sync();
  }
});
// écran débranché : son voile irait sur l'écran principal, par-dessus le film
app.whenReady().then(() => screen.on('display-removed', () => {
  if (!shades.size) return;
  const m = manual;
  wake(); manual = m; sync();
}));

// bouton Raccourcis : voiler ou rallumer
const toggle = () => { if (state().active) wake(); else { manual = true; sync(); } };

module.exports = { wake, toggle };
