'use strict';
const { screen } = require('electron');
const { log } = require('../core/log');
const cfg = require('../core/config');
const { config } = cfg;
const S = require('../core/state');
const { GAP, DOCK_H, WM_APPBAR_MSG } = require('../core/constants');
const native = require('../platform/native');
const bus = require('../core/bus');

// Bande réservée d'un écran, en pixels physiques : la hauteur du dock à l'échelle de cet écran, comptée depuis son bord
// (même hauteur logique sur chaque écran, sans pixel d'arrondi qui déborde de l'écran)
function bandOf(disp) {
  const r = screen.dipToScreenRect(null, disp.bounds), hh = Math.round(((DOCK_H[config.size] || 46) + GAP * 2) * disp.scaleFactor);
  const top = config.position === 'top';
  return { edge: top ? 1 : 3, l: r.x, t: top ? r.y : r.y + r.height - hh, r: r.x + r.width, b: top ? r.y + hh : r.y + r.height };
}
function secAppbarApply(d) { clearTimeout(d.timer); d.timer = setTimeout(() => secAppbar(d), 200); }
async function secAppbar(d) {
  if (d.display.fake || d.win.isDestroyed()) return;
  try {
    if (!(config.reserveSpace && !d.away)) {
      if (d.appbar) { d.appbar = false; await native.call('appbar-remove', { hwnd: d.hwnd }); }
      return;
    }
    if (!d.appbar) d.appbar = (await native.call('appbar-new', { hwnd: d.hwnd, msg: WM_APPBAR_MSG })) === true;
    if (!d.appbar) return; // Explorer pas prêt : réessayé au prochain changement
    const got = JSON.stringify(await native.call('appbar-setpos', { hwnd: d.hwnd, ...bandOf(d.display) }));
    if (got !== d.appbarLast) { d.appbarLast = got; log('espace réservé écran', d.key, got); }
  } catch (e) { log('appbar écran 2', e.message); }
}
// ---------------- AppBar : réserve la bande du dock ----------------
// Comme le Dock de macOS : les fenêtres maximisées s'arrêtent au-dessus, le dock ne recouvre jamais leur contenu.
let appbarOn = false;
let appbarTimer = null, appbarLast = '';
// Anti-rebond : chaque SETPOS déclenche un ABN_POSCHANGED chez toutes les AppBars (dont nous)
function appbarApply() { clearTimeout(appbarTimer); appbarTimer = setTimeout(appbarDo, 150); }
async function appbarDo() {
  if (!S.hwnd) return;
  try {
    const want = config.reserveSpace && !S.away;
    if (!want) { if (appbarOn) { appbarOn = false; appbarLast = ''; await native.call('appbar-remove', { hwnd: S.hwnd }); } return; }
    if (!appbarOn) appbarOn = (await native.call('appbar-new', { hwnd: S.hwnd, msg: 0x0400 + 0x0ab })) === true;
    if (!appbarOn) { log('espace réservé refusé, nouvel essai dans 5 s'); clearTimeout(appbarTimer); appbarTimer = setTimeout(appbarDo, 5000); return; }
    const got = JSON.stringify(await native.call('appbar-setpos', { hwnd: S.hwnd, ...bandOf(screen.getPrimaryDisplay()) }));
    if (got !== appbarLast) { appbarLast = got; log('espace réservé', got); }
  } catch (e) { log('appbar', e.message); }
}
// Explorer redémarré : il a oublié toutes les AppBars, on les redéclare
bus.on('explorer:restarted', () => {
  appbarOn = false; appbarLast = ''; appbarApply();
  for (const d of S.secondary.values()) { d.appbar = false; secAppbarApply(d); }
});
// Filet : bande réservée perdue sans message d'Explorer (Explorer relancé avant que le crochet du shell soit posé,
// au démarrage de Windows) : la zone de travail de l'écran va jusqu'au bord du dock, on redéclare l'AppBar.
function appbarCheck() {
  if (native.fake || !appbarOn || !config.reserveSpace || S.away || S.parked) return;
  const d = screen.getPrimaryDisplay(), wa = d.workArea, b = d.bounds;
  const free = config.position === 'top' ? wa.y === b.y : wa.y + wa.height === b.y + b.height;
  if (!free) return;
  log('espace réservé perdu : redéclaré');
  appbarOn = false; appbarLast = ''; appbarApply();
}
async function appbarRemove() {
  clearTimeout(appbarTimer);
  if (appbarOn && S.hwnd) { appbarOn = false; try { await native.call('appbar-remove', { hwnd: S.hwnd }); } catch {} }
}

Object.assign(module.exports, { appbarApply, appbarCheck, appbarRemove, secAppbarApply });
