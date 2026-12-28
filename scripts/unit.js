'use strict';
// Tests sans fenêtre (Node seul, quelques millisecondes) : modules du processus principal avec de faux écrans et un faux
// helper. Rien ne s'ouvre à l'écran. Lancé par `npm run check`, avant le test de fumée.
const assert = require('assert');
const EventEmitter = require('events');
const Module = require('module');
const path = require('path');
const MAIN = path.join(__dirname, '..', 'src', 'main');

// Charge un module de src/main en remplaçant ses dépendances (clé : fin du chemin demandé)
function load(file, mocks) {
  const real = Module._load;
  Module._load = function (req, ...a) {
    const k = Object.keys(mocks).find((m) => req === m || req.endsWith('/' + m));
    return k ? mocks[k] : real.call(this, req, ...a);
  };
  delete require.cache[path.join(MAIN, file)]; // copie neuve, avec ses propres dépendances
  try { return require(path.join(MAIN, file)); } finally { Module._load = real; }
}
const tests = [];
const test = (name, fn) => tests.push([name, fn]);

test('AirPods : vraies annonces décodées (AirPods Pro 2 et Pro 2 USB-C)', () => {
  const { decode } = load('features/system/airpods.js', { native: {}, timers: { every() {} }, config: { config: {} }, log: { log() {} } });
  const all = (h) => { const d = decode(h); return [d.left, d.right, d.case, d.charging.left, d.charging.right, d.charging.case, d.ear.left, d.ear.right]; };
  assert.deepStrictEqual(all('07190114205588F9510004'), [80, 80, 90, true, true, true, false, false]);
  assert.deepStrictEqual(all('07190114202B9A8F010004'), [100, 90, null, false, false, false, true, true]);
  assert.deepStrictEqual(all('07190124200B998F110004'), [90, 90, null, false, false, false, true, true]);
  assert.deepStrictEqual(all('071901242053AA98320005'), [100, 100, 80, false, true, false, true, false]);
  assert.strictEqual(decode('1005011F'), null);
  assert.strictEqual(decode('07190199992B9A8F010004'), null); // autre appareil Apple
});

test('AirPods : pause quand un écouteur est retiré, reprise quand il est remis', async () => {
  let tick, ears = 0x2B, playing = true, on = false;
  const sent = [];
  const config = { get airpodsPause() { return on; } };
  const answers = {
    bt: () => ({ devices: [{ id: 'a', connected: true, vid: 0x4c, pid: 0x2014 }] }),
    airpods: () => [{ data: `0719011420${ears.toString(16).padStart(2, '0')}9A8F010004`, rssi: -50, age: 100 }],
    media: () => ({ current: 's', sessions: [{ id: 's', playing }] }),
    'media-cmd': (a) => { sent.push(a.cmd); playing = !playing; },
  };
  load('features/system/airpods.js', { native: { sys: { call: async (c, a) => answers[c](a) } }, timers: { every: (_ms, f) => { tick = f; } }, config: { config }, log: { log() {} } });
  const step = async (v) => { ears = v; tick(); await new Promise((r) => setTimeout(r, 5)); };
  await step(0x2B); await step(0x21); // option éteinte : rien
  assert.deepStrictEqual([sent.length, playing], [0, true]);
  on = true;
  await step(0x2B); await step(0x2B);
  assert.strictEqual(playing, true);
  await step(0x23); // un seul à l'oreille
  assert.strictEqual(playing, false);
  await step(0x2B);
  assert.deepStrictEqual([sent.length, playing], [2, true]);
  playing = false; await step(0x23); await step(0x2B); // déjà en pause : on n'y touche pas
  assert.deepStrictEqual([sent.length, playing], [2, false]);
});

test('administrateur : app du Store, vrai programme ou non', () => {
  const { fullTrust } = load('features/apps/admin.js', { proc: {} });
  const xml = '<Applications><Application Id="App" Executable="t.exe" EntryPoint="Windows.FullTrustApplication"><Application Id="Calc" EntryPoint="Calc.App"><Application Id="N" uap10:TrustLevel="mediumIL">';
  assert.deepStrictEqual(['App', 'Calc', 'N', 'Absent'].map((id) => fullTrust(xml, id)), [true, false, true, false]);
});

test('mode cinéma : chaque écran, à la main et pendant un film', async () => {
  const events = new EventEmitter(), bus = new EventEmitter(), ipc = {}, open = [];
  const config = { cinema: false, cinemaScreens: {}, cinemaShade: 'black', cinemaDim: 50, cinemaWake: 'click', cinemaThrough: true };
  const displays = [[1, 0], [2, -1920], [3, 1920]].map(([id, x]) => ({ id, scaleFactor: 1, bounds: { x, y: 0, width: 1920, height: 1080 } }));
  class Win extends EventEmitter {
    constructor(o) { super(); this.x = o.x; this.o = 1; open.push(this); }
    setOpacity(v) { this.o = v; }
    setIgnoreMouseEvents(v) { this.pass = v; }
    isDestroyed() { return !open.includes(this); }
    destroy() { open.splice(open.indexOf(this), 1); this.emit('closed'); }
    setAlwaysOnTop() {} setBounds() {} showInactive() {} loadURL() {}
  }
  const screen = Object.assign(new EventEmitter(), { getPrimaryDisplay: () => displays[0], getAllDisplays: () => [...displays] });
  const cfg = { config, events, update(p) { Object.assign(config, p); events.emit('change', p); } };
  const cinema = load('features/cinema/index.js', {
    electron: { app: { whenReady: () => Promise.resolve() }, BrowserWindow: Win, ipcMain: { handle: (k, f) => { ipc[k] = f; } }, screen },
    log: { log() {} }, config: cfg, bus, windows: { monKey: (d) => `${d.bounds.x},0`, send() {} }, constants: { FAKE_SEC: 0 },
  });
  await Promise.resolve();
  const call = (k, ...a) => ipc['cinema:' + k](null, ...a);
  const seen = () => Object.fromEntries(open.map((w) => [displays.find((d) => d.bounds.x === w.x).id, w.o]).sort((a, b) => a[0] - b[0]));

  // ticket #4 : « Assombri » sur un écran assombrit vraiment, sans passer au noir, et les clics traversent
  call('screen', 2, 'dim');
  assert.deepStrictEqual(seen(), { 2: 0.5 });
  assert.strictEqual(open[0].pass, true);
  call('dim', 2, 30); // curseur : visible tout de suite, enregistré une fois lâché
  assert.deepStrictEqual(seen(), { 2: 0.3 });
  await new Promise((r) => setTimeout(r, 450));
  assert.strictEqual(config.cinemaScreens['-1920,0'].dim, 30);
  call('screen', 1, 'black'); // l'écran principal aussi
  assert.deepStrictEqual(seen(), { 1: 1, 2: 0.3 });
  open.find((w) => w.x === 0).emit('page-title-updated', { preventDefault() {} }, 'wake'); // clic dessus
  assert.deepStrictEqual(seen(), { 2: 0.3 });
  call('now', false);
  assert.deepStrictEqual(seen(), {});

  // automatique : chaque autre écran prend son réglage « pendant un film », puis se rallume
  call('film', 2, 'dim');
  cfg.update({ cinema: true });
  bus.emit('dock:mainfs', true);
  assert.deepStrictEqual(seen(), { 2: 0.3, 3: 1 });
  call('screen', 3, 'on'); // rallumé pendant le film : le reste jusqu'à la fin
  cfg.update({ cinemaWake: 'mouse' });
  assert.deepStrictEqual(seen(), { 2: 0.3 });
  cinema.wake(); // alarme
  assert.deepStrictEqual(seen(), {});
  bus.emit('dock:mainfs', false);
  bus.emit('dock:mainfs', true);
  assert.deepStrictEqual(seen(), { 2: 0.3, 3: 1 });
  displays.pop(); screen.emit('display-removed'); // écran débranché
  assert.deepStrictEqual(seen(), { 2: 0.3 });
  bus.emit('dock:mainfs', false);
  assert.deepStrictEqual(seen(), {});

  // les autres écrans d'un coup ; le principal reste allumé
  cinema.toggle();
  assert.deepStrictEqual(seen(), { 2: 0.3 });
  cinema.toggle();
  assert.deepStrictEqual(seen(), {});
});

test('En ce moment : ordre des sujets', () => {
  const box = { window: {} };
  require('vm').runInNewContext(require('fs').readFileSync(path.join(MAIN, '..', 'renderer', 'js', 'now-engine.js'), 'utf8'), box);
  const rank = (s) => [...box.window.AyNow.rank(s, 1000)].join();
  const media = { playing: true }, timer = { left: 300, running: true };
  assert.strictEqual(rank({}), 'idle');
  assert.strictEqual(rank({ media, timer, late: 1 }), 'timer,media,late,idle');
  assert.strictEqual(rank({ media, timer, next: { soon: 5 * 60e3 } }), 'next,timer,media,idle');
  assert.strictEqual(rank({ timer: { left: 40, running: true }, next: { soon: 5 * 60e3 } }), 'timer,next,idle');
  assert.strictEqual(rank({ media, vol: { until: 1500 }, ring: {} }), 'ring,vol,media,idle');
  assert.strictEqual(rank({ media: { playing: false }, vol: { until: 900 }, next: { soon: 3 * 3600e3 }, timer: { left: 9, running: false } }), 'timer,idle');
});

test('En ce moment : phrases d\'ajout rapide', () => {
  const box = { window: {} };
  require('vm').runInNewContext(require('fs').readFileSync(path.join(MAIN, '..', 'renderer', 'js', 'now-engine.js'), 'utf8'), box);
  const now = new Date(2026, 11, 28, 14, 30).getTime(); // un lundi
  const q = (s) => { const r = box.window.AyNow.quick(s, now); return [r.text, r.due, r.time].join('|'); };
  assert.strictEqual(q('Dentiste demain 15h'), 'Dentiste|2026-12-29|15:00');
  assert.strictEqual(q('Appeler maman après-demain à 9h30'), 'Appeler maman|2026-12-30|09:30');
  assert.strictEqual(q('Foot vendredi 20:45'), 'Foot|2027-01-01|20:45');
  assert.strictEqual(q('réunion lundi'), 'réunion|2027-01-04|');
  assert.strictEqual(q('Sortir le plat dans 20 min'), 'Sortir le plat|2026-12-28|14:50');
  assert.strictEqual(q('Loyer le 05/01'), 'Loyer|2027-01-05|');
  assert.strictEqual(q('Poubelles ce soir'), 'Poubelles|2026-12-28|20:00');
  assert.strictEqual(q('Café 16h'), 'Café|2026-12-28|16:00');
  assert.strictEqual(q('Café 8h'), 'Café|2026-12-29|08:00'); // déjà passé : demain
  assert.strictEqual(q('Acheter du pain'), 'Acheter du pain||');
  assert.strictEqual(q('Lire 1984'), 'Lire 1984||');
  assert.strictEqual(q('Payer 31/02'), 'Payer 31/02||');
  assert.strictEqual(q('demain'), 'demain||'); // rien d'autre que la date : gardé tel quel
});

test('accent du fond d\'écran : teinte dominante, texte foncé lisible, gris ignoré', () => {
  const { dominant, luma } = require(path.join(MAIN, 'core', 'color.js'));
  const img = (...parts) => Buffer.from(parts.flatMap(([n, r, g, b]) => Array(n).fill([b, g, r, 255]).flat()));
  const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  const blue = rgb(dominant(img([900, 20, 40, 160], [100, 230, 60, 40])));
  assert.ok(blue[2] > blue[0] && blue[2] > blue[1]);
  const green = rgb(dominant(img([500, 15, 90, 60], [500, 10, 10, 12])));
  assert.ok(green[1] > green[0] && green[1] > green[2]);
  for (const c of [blue, green]) assert.ok(luma(c) > 0.6);
  assert.strictEqual(dominant(img([1000, 128, 128, 130])), '');
  assert.strictEqual(dominant(img([500, 0, 0, 0], [500, 255, 255, 255])), '');
});

(async () => {
  let failed = 0;
  for (const [name, fn] of tests) {
    try { await fn(); console.log('✓ ' + name); } catch (e) { failed++; console.log(`✗ ${name}\n${e.stack}`); }
  }
  process.exit(failed ? 1 : 0);
})();
