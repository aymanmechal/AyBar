// Mode cinéma (Réglages → Écrans, désactivé par défaut) : l'écran principal est en plein écran depuis 3 s (film, jeu ;
// dock/away.js annonce 'dock:mainfs') -> les autres écrans passent au noir, ou s'assombrissent. Un clic sur un écran noir
// le rallume (ou la souris qui arrive dessus, au choix) jusqu'au prochain plein écran ; la sortie du plein écran rallume tout.
// Une alarme du minuteur rallume aussi (features/alarm). Fenêtres sans focus : le jeu ou le film garde le clavier.
'use strict';
const { app, BrowserWindow, screen } = require('electron');
const { log } = require('../../core/log');
const cfg = require('../../core/config');
const { config } = cfg;
const bus = require('../../core/bus');
const { FAKE_SEC } = require('../../core/constants');

const shades = new Set();
let fsOn = false;

// « réveil » : la page change son titre (pas besoin de pont IPC pour une page sans code AyBar)
const page = (wake) => 'data:text/html;charset=utf-8,' + encodeURIComponent(`<!doctype html><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
<style>html,body{margin:0;height:100%;background:#000;overflow:hidden;font:15px "Segoe UI",sans-serif;user-select:none}
p{position:absolute;inset:auto 0 48%;text-align:center;color:#8a8580;margin:0;animation:f 5s forwards}
@keyframes f{0%,60%{opacity:1}100%{opacity:0}}</style>
<p>${wake === 'mouse' ? 'Passe la souris ici pour rallumer cet écran' : 'Clique pour rallumer cet écran'}</p>
<script>const w=()=>{document.title='wake'};addEventListener('mousedown',w);addEventListener('contextmenu',(e)=>e.preventDefault());
${wake === 'mouse' ? "addEventListener('mousemove',w,{once:true});" : ''}</script>`);

function displays() {
  const p = screen.getPrimaryDisplay();
  if (FAKE_SEC) return [p]; // test sur un seul écran : un voile sur l'écran principal suffit à vérifier
  return screen.getAllDisplays().filter((d) => d.id !== p.id);
}

function cover() {
  for (const d of displays()) {
    const w = new BrowserWindow({ ...d.bounds, frame: false, show: false, focusable: false, skipTaskbar: true, resizable: false, movable: false,
      minimizable: false, maximizable: false, fullscreenable: false, hasShadow: false, backgroundColor: '#000000',
      webPreferences: { sandbox: true, contextIsolation: true, javascript: true, spellcheck: false } });
    w.setAlwaysOnTop(true, 'screen-saver', 1); // au-dessus des barres d'AyBar de cet écran
    w.setBounds(d.bounds);
    if (config.cinemaShade === 'dim') w.setOpacity(0.85);
    w.on('page-title-updated', (e, t) => { e.preventDefault(); if (t === 'wake') { log('mode cinéma : écran rallumé'); w.destroy(); } });
    w.on('closed', () => shades.delete(w));
    w.once('ready-to-show', () => { if (!w.isDestroyed()) w.showInactive(); });
    w.loadURL(page(config.cinemaWake));
    shades.add(w);
  }
  log(`mode cinéma : ${shades.size} écran(s) ${config.cinemaShade === 'dim' ? 'assombri(s)' : 'en noir'}`);
}
function wake() {
  if (!shades.size) return;
  for (const w of [...shades]) if (!w.isDestroyed()) w.destroy();
  shades.clear();
  log('mode cinéma : écrans rallumés');
}
function sync() { if (fsOn && config.cinema) { if (!shades.size) cover(); } else wake(); }

bus.on('dock:mainfs', (v) => { fsOn = v; sync(); });
cfg.events.on('change', (p) => {
  if ('cinema' in p) sync();
  if (('cinemaShade' in p || 'cinemaWake' in p) && shades.size) { wake(); sync(); } // nouveau réglage visible tout de suite
});
// écran débranché : son voile irait sur l'écran principal, par-dessus le film
app.whenReady().then(() => screen.on('display-removed', () => { if (shades.size) { wake(); sync(); } }));

module.exports = { wake };
