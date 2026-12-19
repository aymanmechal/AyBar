'use strict';
const { ipcMain, screen, desktopCapturer, Notification } = require('electron');
const { log } = require('../../core/log');
const cfg = require('../../core/config');
const { config } = cfg;
const S = require('../../core/state');
const native = require('../../platform/native');
const dock = require('../../dock/windows');
const power = require('../../dock/power');
const pinStore = require('./pins');
const bus = require('../../core/bus');

let lastWindowsJson = '';
// Un seul relevé à la fois : sinon les relevés s'empilent dans la file de l'hôte natif (clics en retard)
// et un relevé ancien, ralenti par ses icônes, pourrait renvoyer une liste périmée.
let polling = false, pollAgain = false;
async function pollWindows() {
  if (polling) { pollAgain = true; return; }
  polling = true;
  try { await pollOnce(); } finally { polling = false; }
  if (pollAgain) { pollAgain = false; pollWindows(); }
}
async function pollOnce() {
  if (power.idle()) return;
  try {
    const list = await native.call('windows', { excludePid: process.pid });
    for (const w of list) w.icon = await pinStore.iconFor(pinStore.iconSource(w));
    S.windows = list;
    bus.emit('windows', list);
    if (!config.seededPins && list.length) pinStore.seedPins(list).catch(() => {});
    const json = JSON.stringify(list);
    // Demandes d'attention reçues avant que la fenêtre soit dans la liste : suivies si elle y est, ignorées sinon
    for (const h of pendingFlash) if (list.some((w) => w.hwnd === h)) { flashing.add(h); log('attention', h); } else ignoredFlash.add(h);
    pendingFlash.clear();
    for (const w of list) ignoredFlash.delete(w.hwnd); // fenêtre cachée devenue visible : de nouveau suivie
    for (const w of list) if (flashing.has(w.hwnd)) { if (w.active) flashing.delete(w.hwnd); else w.flash = true; }
    for (const h of flashing) if (!list.some((w) => w.hwnd === h)) flashing.delete(h);
    const json2 = json + [...flashing].join(',');
    if (json2 !== lastWindowsJson) { lastWindowsJson = json2; sendWindows(list); }
  } catch (e) { /* helper occupé */ }
}

// ---------------- Messages du shell : app qui demande l'attention, fenêtres créées / fermées ----------------
// Même mécanisme que la barre Windows (RegisterShellHookWindow). Une app qui clignote (FlashWindow, nouveau
// message Discord, téléchargement fini...) fait rebondir son icône jusqu'à ce qu'on l'ouvre.
// Seules les fenêtres de la barre comptent : une fenêtre cachée qui clignote en boucle (Bureau à distance, fenêtres
// internes d'une app...) était oubliée à chaque relevé puis signalée de nouveau : un relevé complet et une ligne de
// journal chaque seconde, indéfiniment.
const flashing = new Set();
const pendingFlash = new Set(), ignoredFlash = new Set();
let shellPollT = null;
async function shellHookInit() {
  try {
    const r = await native.call('shellhook', { hwnd: S.hwnd });
    if (!r || !r.ok) return log('shellhook', r);
    S.win.hookWindowMessage(r.msg, (wp, lp) => {
      const code = Number(wp.readBigUInt64LE(0)), h = Number(lp.readBigInt64LE(0));
      if (code === 0x8006) { // HSHELL_FLASH
        if (flashing.has(h) || ignoredFlash.has(h) || pendingFlash.has(h)) return;
        if ((S.windows || []).some((w) => w.hwnd === h)) { flashing.add(h); log('attention', h); } else pendingFlash.add(h);
      } else if (code === 4 || code === 0x8004) flashing.delete(h);                       // fenêtre activée
      else if (code === 2) { flashing.delete(h); ignoredFlash.delete(h); }               // détruite
      else if (code !== 1 && code !== 6) return;                                          // créée / titre changé
      clearTimeout(shellPollT); shellPollT = setTimeout(pollWindows, 60);
    });
    // Explorer redémarré (plantage, mise à jour…) : il a oublié l'espace réservé, le crochet du shell et la barre cachée
    if (r.taskbarCreated) S.win.hookWindowMessage(r.taskbarCreated, () => {
      log('Explorer redémarré ? (message TaskbarCreated)');
      native.call('shellhook', { hwnd: S.hwnd }).catch(() => {});
      bus.emit('explorer:restarted');
    });
  } catch (e) { log('shellhook', e.message); }
}
// Chaque dock reçoit les fenêtres de son écran (option appsPerScreen), comme Windows 11
function sendWindows(list) {
  const split = config.appsPerScreen !== false && [...S.secondary.values()].some((d) => !d.display.fake);
  if (!split) return dock.send('windows', list);
  const byKey = new Map(screen.getAllDisplays().map((d) => [dock.monKey(d), String(d.id)]));
  const of = (w) => byKey.get(w.mon) || String(screen.getPrimaryDisplay().id);
  const pid = String(screen.getPrimaryDisplay().id);
  dock.sendPrimary('windows', list.filter((w) => of(w) === pid));
  for (const [id, d] of S.secondary) if (!d.win.isDestroyed()) d.win.webContents.send('windows', list.filter((w) => of(w) === id));
}
// Aperçus des fenêtres (survol d'une app, comme la barre Windows)
ipcMain.handle('win:thumbs', async (_e, hwnds) => {
  const want = new Set((hwnds || []).map(String));
  const out = {};
  try {
    const srcs = await desktopCapturer.getSources({ types: ['window'], thumbnailSize: { width: 440, height: 280 }, fetchWindowIcons: false });
    for (const s of srcs) {
      const h = (s.id.split(':')[1] || '');
      if (want.has(h) && !s.thumbnail.isEmpty()) out[h] = s.thumbnail.toDataURL();
    }
  } catch (e) { log('aperçus', e.message); }
  return out;
});
ipcMain.handle('win:focus', (_e, h) => native.call('focus', { hwnd: h, toggle: true }).then(pollWindows));
ipcMain.handle('win:raise', (_e, h) => native.call('focus', { hwnd: h, toggle: false }).then(pollWindows));
ipcMain.handle('win:peek', (_e, h) => native.call('peek', { hwnd: h }).then(pollWindows));
// Clic sur une icône : réduit l'app si elle est au premier plan, sinon la ramène (décidé côté natif, état réel)
ipcMain.handle('win:toggle', (_e, hwnds) => native.call('toggle-group', { hwnds }).then((r) => { pollWindows(); return r; }));
ipcMain.handle('win:maximize', (_e, h) => native.call('maximize', { hwnd: h }).then(pollWindows));
// le dock retire tout de suite la fenêtre fermée : relevé renvoyé même inchangé, pour la remettre si elle a refusé.
// Toujours là quelques secondes plus tard : on le dit (sinon la croix semble sans effet) ; forcer reste un choix de l'utilisateur.
async function closeWindow(h) {
  const w = (S.windows || []).find((x) => x.hwnd === h);
  const r = await native.call('close', { hwnd: h }).catch(() => null);
  setTimeout(() => { resetWindows(); pollWindows(); }, 400);
  if (r === 'gone' || r === 'dialog') return;
  setTimeout(() => {
    if (!(S.windows || []).some((x) => x.hwnd === h)) return;
    log('fenêtre pas fermée', r, w && w.path);
    const name = (w && w.title) || 'La fenêtre';
    try { new Notification({ title: 'AyBar', body: `« ${name} » ne s'est pas fermée (une question est peut-être ouverte dans l'app). Pour l'arrêter quand même : clic droit sur son icône, puis « Forcer l'arrêt ».` }).show(); } catch {}
  }, 4000);
}
ipcMain.handle('win:close', (_e, h) => closeWindow(h));
ipcMain.handle('win:minimize', (_e, h) => native.call('minimize', { hwnd: h }).then(pollWindows));

function resetWindows() { lastWindowsJson = ''; }
cfg.events.on('change', (p) => { if ('appsPerScreen' in p || 'multiDock' in p) { resetWindows(); pollWindows(); } });
// un dock rechargé doit recevoir la liste des fenêtres même si elle n'a pas changé
bus.on('dock:loaded', () => { resetWindows(); setTimeout(pollWindows, 300); });
bus.on('wake', () => pollWindows());

Object.assign(module.exports, { pollWindows, shellHookInit, closeWindow });
