'use strict';
const { screen } = require('electron');
const { log } = require('../core/log');
const cfg = require('../core/config');
const { config } = cfg;
const S = require('../core/state');
const { GAP, DOCK_H, WM_APPBAR_MSG } = require('../core/constants');
const native = require('../platform/native');
const bus = require('../core/bus');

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
    const b = d.display.bounds;
    const hh = (DOCK_H[config.size] || 46) + GAP * 2;
    const top = config.position === 'top';
    const r = screen.dipToScreenRect(null, { x: b.x, y: top ? b.y : b.y + b.height - hh, width: b.width, height: hh });
    await native.call('appbar-setpos', { hwnd: d.hwnd, edge: top ? 1 : 3, l: r.x, t: r.y, r: r.x + r.width, b: r.y + r.height });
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
    const { bounds } = screen.getPrimaryDisplay();
    const h = (DOCK_H[config.size] || 46) + GAP * 2;
    const top = config.position === 'top';
    const dip = { x: bounds.x, y: top ? bounds.y : bounds.y + bounds.height - h, width: bounds.width, height: h };
    const r = screen.dipToScreenRect(null, dip);
    const got = JSON.stringify(await native.call('appbar-setpos', { hwnd: S.hwnd, edge: top ? 1 : 3, l: r.x, t: r.y, r: r.x + r.width, b: r.y + r.height }));
    if (got !== appbarLast) { appbarLast = got; log('espace réservé', got); }
  } catch (e) { log('appbar', e.message); }
}
// Explorer redémarré : il a oublié toutes les AppBars, on les redéclare
bus.on('explorer:restarted', () => {
  appbarOn = false; appbarLast = ''; appbarApply();
  for (const d of S.secondary.values()) { d.appbar = false; secAppbarApply(d); }
});
async function appbarRemove() {
  clearTimeout(appbarTimer);
  if (appbarOn && S.hwnd) { appbarOn = false; try { await native.call('appbar-remove', { hwnd: S.hwnd }); } catch {} }
}

Object.assign(module.exports, { appbarApply, appbarDo, appbarRemove, secAppbarApply, secAppbar });
