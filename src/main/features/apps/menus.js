'use strict';
const { app, ipcMain, shell, dialog, Notification } = require('electron');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const proc = require('../../core/proc');
const { log } = require('../../core/log');
const cfg = require('../../core/config');
const { config } = cfg;
const modes = require('../../core/modes');
const native = require('../../platform/native');
const { readLink } = require('../../platform/shortcut');
const dock = require('../../dock/windows');
const away = require('../../dock/away');
const S = require('../../core/state');
const bus = require('../../core/bus');
const mouse = require('../../dock/mouse');
const ctxMenu = require('../../dock/menu');
const pinStore = require('./pins');
const { canAdmin } = require('./admin');
const { splitArgs, uid, ownsId } = require('../../core/util');
const appsWin = require('./windows');
const WIN = process.platform === 'win32';
// « Ouvrir » au clic droit : même retour qu'un clic sur l'icône si l'app a disparu (sinon rien ne se passe)
async function open(p, name) {
  const r = await pinStore.launchPath(p);
  if (!r) return;
  try { new Notification({ title: 'AyBar', body: r === 'introuvable' ? `${name || 'Cette app'} est introuvable (désinstallée ou déplacée).` : `${WIN ? 'Windows' : 'Le système'} n'a pas pu ouvrir ${name || 'cette app'}.` }).show(); } catch {}
}

// Actions envoyées par le dock (AY.menuActs) : « group » = sous-menu, « checked » = coche ; le choix lui est renvoyé
function actItems(w, acts) {
  const tpl = [];
  for (const [i, a] of acts.entries()) {
    if (a.sep) { tpl.push({ type: 'separator' }); continue; }
    const item = { label: String(a.label), enabled: a.enabled !== false, click: () => w && !w.isDestroyed() && w.webContents.send('dock:cmd', { cmd: 'act', i }) };
    if (typeof a.checked === 'boolean') Object.assign(item, { type: 'checkbox', checked: a.checked });
    const last = tpl[tpl.length - 1];
    if (a.group) {
      if (last && last.label === a.group && last.submenu) last.submenu.push(item);
      else tpl.push({ label: String(a.group), submenu: [item] });
    } else tpl.push(item);
  }
  return tpl;
}

// Clic droit sur le dock (fond ou widget) : personnalisation, comme la barre Windows / la barre de menus du Mac
ipcMain.on('menu:dock', (e, { id, index, name, removable, tile, iconOnly, folded, acts = [], bars = [] }) => {
  const w = dock.senderWin(e);
  const cmd = (o) => w && !w.isDestroyed() && w.webContents.send('dock:cmd', o);
  const tpl = actItems(w, acts);
  if (tpl.length) tpl.push({ type: 'separator' });
  tpl.push({ label: 'Personnaliser la barre…', click: () => cmd({ cmd: 'edit' }) });
  if (id && removable) tpl.push({ label: `Retirer « ${name} » du dock`, click: () => cmd({ cmd: 'remove', id, index }) });
  // réglage propre à la barre de ce dock : le dock l'enregistre lui-même (il connaît son écran)
  if (tile) tpl.push({ label: `« ${name} » en icône seule dans cette barre`, type: 'checkbox', checked: !!iconOnly, click: () => cmd({ cmd: 'icon', id, on: !iconOnly }) });
  // réduite toute seule faute de place : la garder en entier (d'autres widgets sont réduits à sa place)
  if (tile && folded && !iconOnly) tpl.push({ label: `Garder « ${name} » en entier`, click: () => cmd({ cmd: 'icon', id, on: false }) });
  // barres enregistrées : remises sur l'écran de ce dock (le dock s'en charge, avec Annuler dans une bulle)
  tpl.push({ label: 'Barres enregistrées', submenu: [
    ...bars.map((b, i) => ({ label: String(b.label), type: 'checkbox', checked: !!b.checked, click: () => cmd({ cmd: 'bar', i }) })),
    ...(bars.length ? [{ type: 'separator' }] : []),
    { label: 'Enregistrer cette barre…', click: () => cmd({ cmd: 'bars', save: true }) },
    ...(bars.length ? [{ label: 'Gérer les barres…', click: () => cmd({ cmd: 'bars' }) }] : []),
  ] });
  if (w === S.win) tpl.push({ label: 'Mode', submenu: modes.menuItems() }); // les modes ne changent que la barre principale
  tpl.push({ type: 'separator' });
  if (w === S.win) tpl.push({ label: 'Masquer automatiquement le dock', type: 'checkbox', checked: !!config.autoHide, accelerator: 'Ctrl+Alt+B', registerAccelerator: false, click: away.toggleAutoHide });
  if (config.reserveSpace !== false && config.layout !== 'full') // sans effet sinon (même condition que dock/maximize)
    tpl.push({ label: 'Barre sur toute la largeur avec une fenêtre agrandie', type: 'checkbox', checked: config.expandOnMax !== false, click: () => cfg.update({ expandOnMax: config.expandOnMax === false }) });
  tpl.push({ type: 'separator' });
  tpl.push({ label: 'Réglages AyBar', click: () => cmd({ cmd: 'settings' }) });
  tpl.push({ label: 'Redémarrer AyBar', click: () => bus.emit('app:restart') });
  if (WIN) {
    tpl.push({ label: 'Gestionnaire des tâches', click: () => spawn('cmd.exe', ['/c', 'start', '', 'taskmgr.exe'], { detached: true, stdio: 'ignore', windowsHide: true }).on('error', () => {}).unref() });
    tpl.push({ label: 'Paramètres de la barre des tâches', click: () => shell.openExternal('ms-settings:taskbar') });
  }
  popupMenu(tpl, w);
});
// Menu du clic droit (dock/menu.js) : sa fenêtre prend le focus. Le dock garde son panneau ouvert pendant le menu,
// puis, comme après une perte de focus, le ferme et rend la main (dock non focusable, clic traversant recalculé).
function popupMenu(tpl, w) {
  if (!w || w.isDestroyed()) return;
  const tell = (on) => { if (!w.isDestroyed()) w.webContents.send('dock:cmd', { cmd: 'menu', on }); };
  const shown = ctxMenu.popup(tpl, () => { tell(false); if (!w.isDestroyed()) mouse.applyMouse(w, true); });
  if (shown) tell(true);
}

// ---------------- Fichiers récents par app (liste de raccourcis du clic droit) ----------------
// Source : le dossier Récents de Windows ; chaque fichier va à l'app qui l'ouvre par défaut, les dossiers à l'Explorateur.
let recentIdx = { at: 0, list: [] };
const assocCache = new Map();
const exeBase = (p) => (p || '').split('\\').pop().toLowerCase();
async function recentFiles() {
  if (Date.now() - recentIdx.at < 15000) return recentIdx.list;
  const dir = path.join(process.env.APPDATA || '', 'Microsoft', 'Windows', 'Recent');
  let ents = [];
  try {
    ents = fs.readdirSync(dir).filter((f) => /\.lnk$/i.test(f)).map((f) => {
      const p = path.join(dir, f);
      try { return { p, m: fs.statSync(p).mtimeMs }; } catch { return null; }
    }).filter(Boolean);
  } catch {}
  ents.sort((a, b) => b.m - a.m);
  const out = [], seen = new Set();
  let t0 = Date.now();
  for (const e of ents.slice(0, 150)) {
    // jamais plus de 30 ms d'affilée : la barre reste réactive pendant la 1re lecture des raccourcis
    if (Date.now() - t0 > 30) { await new Promise((r) => setImmediate(r)); t0 = Date.now(); }
    const t = (readLink(e.p, e.m) || {}).target;
    if (!t || !/^[a-z]:\\/i.test(t) || seen.has(t.toLowerCase())) continue; // disques locaux seulement (jamais de blocage réseau)
    let st; try { st = fs.statSync(t); } catch { continue; }                  // fichier supprimé : ignoré
    seen.add(t.toLowerCase());
    const isDir = st.isDirectory();
    out.push({ file: t, name: path.basename(t) || t, dir: isDir, ext: isDir ? '' : path.extname(t).toLowerCase() });
  }
  const need = [...new Set(out.map((o) => o.ext).filter((x) => x && !assocCache.has(x)))];
  if (need.length) {
    try { const r = await native.call('assoc', { exts: need }); for (const [k, v] of Object.entries(r || {})) assocCache.set(k, exeBase(v)); } catch {}
  }
  for (const o of out) o.handler = o.dir ? 'explorer.exe' : assocCache.get(o.ext) || '';
  recentIdx = { at: Date.now(), list: out };
  return out;
}
// Windows : 1re lecture des récents (et des associations, via l'hôte natif) faite au calme, pas au premier clic droit
if (process.platform === 'win32') setTimeout(() => recentFiles().catch(() => {}), 20000);
const menuIconCache = new Map();
async function menuIcon(file, isDir) {
  const k = isDir ? '<dir>' : path.extname(file).toLowerCase() || file;
  if (!menuIconCache.has(k)) menuIconCache.set(k, app.getFileIcon(file, { size: 'small' }).then((i) => (i.isEmpty() ? undefined : i.resize({ width: 16, height: 16 }))).catch(() => undefined));
  return Promise.race([menuIconCache.get(k), new Promise((r) => setTimeout(r, 400))]);
}
const adminItem = async (p) => ((await canAdmin(p)) ? [{ label: 'Exécuter en tant qu\'administrateur', click: () => pinStore.launchAdmin(p) }] : []);
const BROWSERS = { 'chrome.exe': '--incognito', 'msedge.exe': '--inprivate', 'brave.exe': '--incognito', 'vivaldi.exe': '--incognito', 'opera.exe': '--private', 'firefox.exe': '-private-window' };
async function jumpList(item) {
  const exe = exeBase(item.path) || exeBase(item.target);
  const out = [];
  if (!exe) return out;
  const rec = (await recentFiles()).filter((o) => o.handler && o.handler === exe).slice(0, 8);
  if (rec.length) {
    out.push({ label: exe === 'explorer.exe' ? 'Dossiers récents' : 'Récents', type: 'header' });
    const icons = await Promise.all(rec.map((o) => menuIcon(o.file, o.dir)));
    rec.forEach((o, i) => out.push({ label: o.name.length > 48 ? o.name.slice(0, 46) + '…' : o.name, toolTip: o.file, icon: icons[i], click: () => shell.openPath(o.file) }));
  }
  const exePath = /\.exe$/i.test(item.target || '') ? item.target : /\.exe$/i.test(item.path || '') ? item.path : '';
  const admin = await adminItem(item.lnk || (ownsId(item) ? 'shell:AppsFolder\\' + item.aumid : exePath));
  if (admin.length) out.push(...(out.length ? [{ type: 'separator' }] : []), ...admin);
  if (BROWSERS[exe] && exePath) {
    out.push({ label: 'Nouvelle fenêtre de navigation privée', click: () => spawn(exePath, [BROWSERS[exe]], { detached: true, stdio: 'ignore' }).on('error', () => {}).unref() });
  }
  return out;
}

// ---------------- Glisser un fichier sur une icône : l'ouvrir avec cette app ----------------
ipcMain.handle('apps:openWith', async (_e, it) => {
  const files = (it.files || []).filter((f) => typeof f === 'string' && f);
  if (!files.length) return false;
  let cmd = '', args = [];
  for (const src of [it.lnk, it.target, it.path]) {
    if (!src || cmd) continue;
    if (/\.lnk$/i.test(src)) { const s = readLink(src); if (s && /\.exe$/i.test(s.target || '')) { cmd = s.target; args = splitArgs(s.args); } }
    else if (/\.exe$/i.test(src) && !/\\WindowsApps\\/i.test(src)) cmd = src;
  }
  log('ouvrir avec', cmd || '(app par défaut)', files.length + ' fichier(s)');
  // ouverture par défaut, sauf pour les programmes : un programme lâché sur une icône n'est jamais lancé
  const fallback = () => files.filter((f) => !pinStore.APP_EXT.test(f)).forEach((f) => shell.openPath(f));
  if (!cmd || !fs.existsSync(cmd)) { fallback(); return 'default'; } // app du Store : ouverture par défaut
  // l'Explorateur ouvre les dossiers, pas les fichiers
  if (/\\explorer\.exe$/i.test(cmd)) { files.forEach((f) => (fs.existsSync(f) && fs.statSync(f).isDirectory() ? shell.openPath(f) : shell.showItemInFolder(f))); return true; }
  const p = spawn(cmd, [...args, ...files], { detached: true, stdio: 'ignore', cwd: path.dirname(cmd) });
  p.on('error', (e) => { log('ouvrir avec', e.message); fallback(); });
  p.unref();
  return true;
});
ipcMain.handle('file:info', (_e, files) => (files || []).map((f) => { try { return { path: f, dir: fs.statSync(f).isDirectory() }; } catch { return { path: f, dir: false }; } }));
ipcMain.on('menu:pin', async (_e, { id, appIndex, acts = [] }) => {
  log('menu d\'épingle demandé', id);
  pinStore.setMenuSender(dock.senderWin(_e));
  const pins = config.pins || [];
  const found = pinStore.findFolder(id);
  let p = found ? found.f : pins.find((x) => x.id === id); if (!p) return;
  let depth = found ? found.depth : 1;
  // sous-dossier d'un dossier : son propre menu
  if (appIndex != null && found && pinStore.isSub(p.apps[appIndex])) { p = p.apps[appIndex]; id = p.id; depth++; appIndex = null; }
  const tpl = [];
  if (appIndex != null && p.type === 'folder') {
    const a = p.apps[appIndex]; if (!a) return;
    tpl.push({ label: 'Ouvrir', click: () => open(a.path, a.name) }, ...await adminItem(a.path));
    if (!/^shell:/i.test(a.path)) tpl.push({ label: 'Ouvrir l\'emplacement', click: () => shell.showItemInFolder(pinStore.targetOf(a.path) || a.path) });
    tpl.push({ type: 'separator' });
    if (acts.length) tpl.push(...actItems(dock.senderWin(_e), acts), { type: 'separator' }); // app ouverte : Fermer…
    if (depth < pinStore.FOLDER_DEPTH) tpl.push({ label: 'Nouveau dossier avec cette app', click: () => { const nid = uid(); if (pinStore.folderAdd({ id: nid, apps: [a], parent: id, at: a.path })) pinStore.openFolderIn(nid + '#rename'); } });
    tpl.push({ label: 'Remettre dans le dock', click: () => pinStore.folderRemoveApp(id, appIndex) });
    const others = [];
    const walk = (l, pre) => l.filter(pinStore.isSub).forEach((f) => { if (f.id !== id) others.push({ ...f, name: pre + f.name }); walk(f.apps || [], pre + f.name + ' › '); });
    walk(pins, '');
    if (others.length) tpl.push({ label: 'Déplacer vers', submenu: others.map((f) => ({ label: f.name, icon: pinStore.dotIcon(f.color), click: () => pinStore.folderAdd({ id: f.id, apps: [a] }) })) });
    tpl.push({ type: 'separator' }, { label: 'Retirer de la barre', danger: true, click: () => pinStore.folderUnpinApp(id, appIndex) });
  } else if (p.type === 'folder') {
    tpl.push({ label: 'Ouvrir le dossier', click: () => pinStore.openFolderIn(id) });
    tpl.push({ label: 'Renommer…', click: () => pinStore.openFolderIn(id + '#rename') });
    tpl.push({ label: 'Couleur', submenu: pinStore.FOLDER_COLORS.map(([c, l]) => ({ label: l, type: 'radio', checked: (p.color || '') === c, icon: pinStore.dotIcon(c),
      click: () => pinStore.folderUpdate({ id, color: c }) })) });
    const apps = p.apps.filter((a) => !pinStore.isSub(a));
    tpl.push({ label: 'Tout ouvrir', enabled: apps.length > 0, click: () => apps.forEach((a) => open(a.path, a.name)) });
    tpl.push({ type: 'separator' });
    tpl.push({ label: 'Supprimer le dossier (garder les apps)', danger: true, click: () => pinStore.folderDelete(id) });
    tpl.push({ label: 'Supprimer le dossier et ses apps', danger: true, click: () => pinStore.folderDeleteAll(id) });
  } else {
    tpl.push({ label: 'Ouvrir', click: () => open(p.path, p.name) }, ...await adminItem(p.path));
    if (!/^shell:/i.test(p.path)) tpl.push({ label: 'Ouvrir l\'emplacement', click: () => shell.showItemInFolder(p.path) });
    tpl.push({ type: 'separator' });
    tpl.push({ label: 'Désépingler', click: () => pinStore.setPins(pins.filter((x) => x.id !== id)) });
  }
  popupMenu(tpl, dock.senderWin(_e));
});
ipcMain.on('menu:app', async (_e, item) => {
  log('menu d\'app demandé', item.appName || item.name || '');
  pinStore.setMenuSender(dock.senderWin(_e));
  const tpl = [];
  const sep = () => { if (tpl.length && tpl[tpl.length - 1].type !== 'separator') tpl.push({ type: 'separator' }); };
  // Liste de raccourcis façon Windows : fichiers récents de l'app, puis ses tâches
  try { tpl.push(...await jumpList(item)); } catch (e) { log('récents', e.message); }
  sep();
  const hwnds = item.hwnds || (item.hwnd ? [item.hwnd] : []);
  const pids = [...new Set(item.pids || [])].filter((p) => p && p !== process.pid);
  const store = ownsId(item);
  const launch = item.lnk || item.target || (store ? 'shell:AppsFolder\\' + item.aumid : item.path);
  if (launch) tpl.push({ label: hwnds.length ? 'Nouvelle fenêtre' : 'Ouvrir', click: () => open(launch, item.appName || item.name) });
  sep();
  tpl.push(...pinStore.pinMenuItems(item));
  if (item.acts && item.acts.length) tpl.push(...actItems(dock.senderWin(_e), item.acts)); // Renommer…
  const loc = item.target || item.path;
  if (loc && !/^shell:/i.test(loc) && !/ApplicationFrameHost/i.test(loc)) { sep(); tpl.push({ label: 'Ouvrir l\'emplacement du fichier', click: () => shell.showItemInFolder(loc) }); }
  if (hwnds.length) {
    sep();
    tpl.push({ label: 'Réduire', click: () => native.call('minimize', { hwnd: item.hwnd || hwnds[0] }) });
    tpl.push({ label: hwnds.length > 1 ? `Fermer les ${hwnds.length} fenêtres` : 'Fermer la fenêtre',
      click: () => hwnds.forEach((h) => appsWin.closeWindow(h)) });
    // Forcer l'arrêt : tue le processus (jamais l'explorateur, qui porte aussi le bureau et la barre)
    const isShell = /\\explorer\.exe$/i.test(item.path || '');
    if (pids.length && !isShell) {
      tpl.push({ label: 'Forcer l\'arrêt…', danger: true, click: async () => {
        const name = item.name || path.basename(item.path || '', '.exe');
        const { response } = await dialog.showMessageBox({ type: 'warning', buttons: ['Forcer l\'arrêt', 'Annuler'], defaultId: 1, cancelId: 1, noLink: true,
          title: 'AyBar', message: `Forcer l'arrêt de ${name} ?`, detail: 'Le travail non enregistré sera perdu.' });
        if (response !== 0) return;
        if (WIN) proc.run('taskkill.exe', pids.flatMap((pid) => ['/PID', String(pid)]).concat('/T', '/F')).then(() => appsWin.pollWindows());
        else for (const pid of pids) { try { process.kill(pid, 'SIGKILL'); } catch (e) { log('forcer l\'arrêt', pid, e.message); } }
        setTimeout(appsWin.pollWindows, 1500);
      } });
    }
  }
  if (tpl.length) popupMenu(tpl, dock.senderWin(_e));
});

Object.assign(module.exports, { recentFiles });
