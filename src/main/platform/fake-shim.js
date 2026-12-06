'use strict';
// Hors Windows (mode simulé ou helper Linux) : quelques API Electron n'existent que sous Windows (messages Win32, conversion
// DIP -> pixels physiques). On les remplace par des équivalents neutres, seulement si elles manquent :
// sous Windows ce fichier ne change rien. À appeler une fois l'app prête (le module screen l'exige).
const fs = require('fs');
const { BrowserWindow, screen } = require('electron');

function install() {
  const P = BrowserWindow.prototype;
  if (typeof P.hookWindowMessage !== 'function') P.hookWindowMessage = () => {};
  if (typeof P.unhookWindowMessage !== 'function') P.unhookWindowMessage = () => {};
  const sf = (w) => { try { return (w ? screen.getDisplayMatching(w.getBounds()) : screen.getPrimaryDisplay()).scaleFactor || 1; } catch { return 1; } };
  if (typeof screen.dipToScreenPoint !== 'function') screen.dipToScreenPoint = (p) => ({ x: Math.round(p.x), y: Math.round(p.y) });
  if (typeof screen.screenToDipPoint !== 'function') screen.screenToDipPoint = (p) => ({ x: p.x, y: p.y });
  if (typeof screen.dipToScreenRect !== 'function') {
    screen.dipToScreenRect = (w, r) => { const s = sf(w); return { x: Math.round(r.x * s), y: Math.round(r.y * s), width: Math.round(r.width * s), height: Math.round(r.height * s) }; };
  }
  if (typeof screen.screenToDipRect !== 'function') {
    screen.screenToDipRect = (w, r) => { const s = sf(w); return { x: r.x / s, y: r.y / s, width: r.width / s, height: r.height / s }; };
  }
  if (process.env.AYBAR_FAKE_SCREENS) fakeScreens(process.env.AYBAR_FAKE_SCREENS);
  // AYBAR_FAKE_CURSOR=fichier.json (tests) : position du curseur { "x": 10, "y": 20 } lue dans ce fichier (écran virtuel sans souris)
  if (process.env.AYBAR_FAKE_CURSOR) {
    const real = screen.getCursorScreenPoint.bind(screen);
    screen.getCursorScreenPoint = () => { try { return JSON.parse(fs.readFileSync(process.env.AYBAR_FAKE_CURSOR, 'utf8')); } catch { return real(); } };
  }
}

// AYBAR_FAKE_SCREENS=fichier.json (tests) : écrans en plus de l'écran réel (le principal), chacun avec son échelle, comme
// sous Windows. { "screens": [{ "id": 901, "at": "left", "w": 1600, "h": 1200, "s": 1.25 }], "fullscreen": "" } : place par
// rapport à l'écran principal (left, right, below, above), définition en pixels physiques. Fichier modifié pendant le test =
// écran branché / débranché (display-added / display-removed). « fullscreen » (clé d'écran) est lu par fake-helper.js.
// Repère DIP comme Windows : chaque écran colle au bord de l'écran principal, à sa propre échelle.
function fakeScreens(file) {
  const real = { getAllDisplays: screen.getAllDisplays.bind(screen), getPrimaryDisplay: screen.getPrimaryDisplay.bind(screen) };
  const read = () => { try { return JSON.parse(fs.readFileSync(file, 'utf8')).screens || []; } catch { return []; } };
  const make = (s, i) => {
    const p = real.getPrimaryDisplay().bounds, w = s.w / s.s, h = s.h / s.s; // écran réel à l'échelle 1 : DIP = physique
    const at = { left: [p.x - w, p.y], right: [p.x + p.width, p.y], below: [p.x, p.y + p.height], above: [p.x, p.y - h] }[s.at];
    const phys = { left: [p.x - s.w, p.y], right: [p.x + p.width, p.y], below: [p.x, p.y + p.height], above: [p.x, p.y - s.h] }[s.at];
    const bounds = { x: at[0], y: at[1], width: w, height: h };
    return { ...real.getPrimaryDisplay(), id: s.id || 901 + i, label: 'Écran simulé ' + (i + 2), bounds, workArea: { ...bounds },
      size: { width: w, height: h }, workAreaSize: { width: w, height: h }, scaleFactor: s.s, internal: false, phys: { x: phys[0], y: phys[1] } };
  };
  let extra = read().map(make);
  const all = () => [...real.getAllDisplays().map((d) => ({ ...d, phys: d.bounds })), ...extra];
  const inside = (b, p) => p.x >= b.x && p.x < b.x + b.width && p.y >= b.y && p.y < b.y + b.height;
  const dist = (b, p) => Math.hypot(Math.max(b.x - p.x, 0, p.x - b.x - b.width), Math.max(b.y - p.y, 0, p.y - b.y - b.height));
  const nearest = (p) => all().reduce((a, d) => (inside(d.bounds, p) ? d : !inside(a.bounds, p) && dist(d.bounds, p) < dist(a.bounds, p) ? d : a));
  const physBox = (d) => ({ ...d.phys, width: d.bounds.width * d.scaleFactor, height: d.bounds.height * d.scaleFactor });
  const toPhys = (p, d) => ({ x: Math.round(d.phys.x + (p.x - d.bounds.x) * d.scaleFactor), y: Math.round(d.phys.y + (p.y - d.bounds.y) * d.scaleFactor) });
  const center = (r) => ({ x: r.x + r.width / 2, y: r.y + r.height / 2 });
  const strip = (d) => { const { phys, ...rest } = d; void phys; return rest; };
  Object.assign(screen, {
    getAllDisplays: () => all().map(strip),
    getDisplayMatching: (r) => strip(nearest(center(r))),
    dipToScreenPoint: (p) => toPhys(p, nearest(p)),
    dipToScreenRect: (w, r) => {
      const d = nearest(center(w ? w.getBounds() : r)), o = toPhys(r, d);
      return { ...o, width: Math.round(r.width * d.scaleFactor), height: Math.round(r.height * d.scaleFactor) };
    },
  });
  // Comme Electron sous Windows : une fenêtre envoyée sur un écran d'une autre échelle voit sa place convertie avec l'échelle
  // de l'écran qu'elle quitte ; Windows corrige ensuite sa taille à l'arrivée, pas sa position (modèle, voir dock/windows.js)
  const setBounds = BrowserWindow.prototype.setBounds;
  BrowserWindow.prototype.setBounds = function (r, ...rest) {
    const from = nearest(center(this.getBounds())), to = nearest(center(r));
    if (from.scaleFactor === to.scaleFactor) return setBounds.call(this, r, ...rest);
    const o = toPhys(r, from), land = all().find((d) => inside(physBox(d), o));
    if (!land) return setBounds.call(this, r, ...rest); // hors de tout écran (dock rangé) : rien à convertir
    return setBounds.call(this, { ...r, x: Math.round(land.bounds.x + (o.x - land.phys.x) / land.scaleFactor), y: Math.round(land.bounds.y + (o.y - land.phys.y) / land.scaleFactor) }, ...rest);
  };
  fs.watchFile(file, { interval: 200 }, () => {
    const before = new Map(extra.map((d) => [d.id, d]));
    extra = read().map(make);
    const now = new Map(extra.map((d) => [d.id, d]));
    for (const [id, d] of before) if (!now.has(id)) screen.emit('display-removed', {}, strip(d));
    for (const [id, d] of now) if (!before.has(id)) screen.emit('display-added', {}, strip(d));
  });
}

module.exports = { install };
