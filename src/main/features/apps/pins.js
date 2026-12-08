'use strict';
const { app, ipcMain, shell, nativeImage, dialog } = require('electron');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { log } = require('../../core/log');
const cfg = require('../../core/config');
const { config } = cfg;
const S = require('../../core/state');
const { norm2, uid, expandEnv } = require('../../core/util');
const proc = require('../../core/proc');
const native = require('../../platform/native');
const { readLink } = require('../../platform/shortcut');

// ---------------- Applications ----------------
const iconCache = new Map();
// Icône HD via le shell Windows (alpha propre, sans flèche de raccourci). Repli : Electron.
async function iconFor(p, size = 64) {
  if (!p) return null;
  const k = size + '|' + p;
  if (iconCache.has(k)) return iconCache.get(k);
  const job = (async () => {
    let url = null;
    try { url = (await native.call('icon', { path: p, size }, 4000)) || null; } catch {}
    if (!url && !p.startsWith('shell:')) { try { url = (await app.getFileIcon(p, { size: 'large' })).toDataURL(); } catch {} }
    if (!url) setTimeout(() => iconCache.delete(k), 60e3); // échec (hôte occupé au démarrage…) : on réessaie plus tard
    return url;
  })();
  iconCache.set(k, job); // une seule demande à la fois par icône
  return job;
}
// Source d'icône d'une fenêtre : les apps du Store passent par leur AppUserModelID
function iconSource(w) {
  if (w.aumid && /ApplicationFrameHost|\\WindowsApps\\/i.test(w.path || '')) return 'shell:AppsFolder\\' + w.aumid;
  return w.path || (w.aumid ? 'shell:AppsFolder\\' + w.aumid : '');
}


function pinnedDir() {
  return path.join(process.env.APPDATA || '', 'Microsoft', 'Internet Explorer', 'Quick Launch', 'User Pinned', 'TaskBar');
}

// Cible d'un raccourci (.lnk) ou chemin direct (lecture mémorisée, voir platform/shortcut.js)
function targetOf(p) {
  if (!/\.lnk$/i.test(p)) return p;
  const d = readLink(p);
  return d ? d.target || expandEnv((d.icon || '').replace(/,-?\d+$/, '')) || '' : '';
}
// Clé de correspondance avec les fenêtres ouvertes (même logique que winKey côté dock)
const matchKey = (p, target) => (/^shell:appsfolder\\/i.test(p) ? 'aumid:' + p.slice(17).toLowerCase() : norm2(target));
const pinKey = (p) => norm2(p);


// Apps du Store épinglées dans la barre Windows : elles n'ont pas de .lnk, seulement une entrée
// dans le registre (Taskband\Favorites). On en extrait les AppUserModelID + leur nom (Get-StartApps).
let storePinCache = { at: 0, list: [] };
const startAppNames = new Map();
let startAppsLoading = null;
function loadStartApps() {
  if (!startAppsLoading) startAppsLoading = proc.psOut('[Console]::OutputEncoding=[Text.Encoding]::UTF8; Get-StartApps | ConvertTo-Json -Compress', 20000).then((s) => {
    try { for (const a of [].concat(JSON.parse(s) || [])) if (a && a.AppID) startAppNames.set(String(a.AppID).toLowerCase(), a.Name); } catch {}
  });
  return startAppsLoading;
}
async function storePins() {
  if (Date.now() - storePinCache.at < 10 * 60e3) return storePinCache.list;
  // reg.exe (léger) plutôt que PowerShell : réponse en ~50 ms au lieu de plusieurs secondes
  const { out } = await proc.run('reg', ['query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Taskband', '/v', 'Favorites'], 8000);
  const list = [];
  try {
    const hex = (/REG_BINARY\s+([0-9A-F]+)/i.exec(out) || [])[1] || '';
    const txt = Buffer.from(hex, 'hex').toString('utf16le');
    for (const m of txt.matchAll(/[A-Za-z0-9][\w.\-]*_[a-z0-9]{13}![A-Za-z][\w.\-]*/g)) if (!list.includes(m[0])) list.push(m[0]);
  } catch {}
  // noms lisibles (Get-StartApps, lent) chargés en tâche de fond : un nom provisoire en attendant
  if (list.length) loadStartApps();
  storePinCache = { at: Date.now(), list };
  return list;
}
const aumidName = (id) => startAppNames.get(id.toLowerCase()) || id.split('!').pop().replace(/^Microsoft\./i, '').replace(/([a-z])([A-Z])/g, '$1 $2');

// Une seule rangée d'apps épinglées : celles de la barre Windows + celles ajoutées dans AyBar,
// dans l'ordre choisi par l'utilisateur. « Désépingler » marche pour les deux.
async function pinnedApps() {
  let files = [];
  try { files = fs.readdirSync(pinnedDir()).filter((f) => f.toLowerCase().endsWith('.lnk')); } catch {}
  const hidden = new Set((config.hiddenPins || []).map(pinKey));
  const list = [];
  for (const f of files) {
    const lnk = path.join(pinnedDir(), f);
    if (hidden.has(pinKey(lnk))) continue;
    const target = targetOf(lnk);
    list.push({ origin: 'win', name: f.replace(/\.lnk$/i, ''), lnk, target, key: matchKey(lnk, target), pkey: pinKey(lnk) });
  }
  for (const id of await storePins()) {
    const p = 'shell:AppsFolder\\' + id;
    if (hidden.has(pinKey(p))) continue;
    list.push({ origin: 'win', name: aumidName(id), lnk: p, target: '', key: matchKey(p, ''), pkey: pinKey(p) });
  }
  for (const p of config.pins || []) {
    if (p.type !== 'app' || !p.path) continue;
    const target = targetOf(p.path);
    const k = matchKey(p.path, target);
    if (list.some((x) => x.key && x.key === k)) continue; // déjà épinglée dans Windows
    list.push({ origin: 'ay', id: p.id, name: p.name, lnk: p.path, target, key: k, pkey: pinKey(p.path) });
  }
  // Une app rangée dans un dossier n'apparaît plus seule dans la rangée
  const inFolder = folderKeys();
  const out = list.filter((x) => !inFolder.has(x.pkey) && !(x.key && inFolder.has(x.key)));
  for (const f of (config.pins || []).filter((p) => p.type === 'folder')) {
    const apps = [];
    for (const a of f.apps || []) apps.push({ ...a, key: matchKey(a.path, targetOf(a.path)), icon: await iconFor(a.path) });
    out.push({ origin: 'folder', folder: true, id: f.id, name: f.name, color: f.color || '', apps, lnk: 'folder:' + f.id, key: '', pkey: 'folder:' + f.id });
  }
  const order = (config.pinOrder || []).map(pinKey);
  const pos = (x) => { const i = order.indexOf(x.pkey); return i < 0 ? 1e6 : i; };
  out.sort((a, b) => pos(a) - pos(b));
  for (const x of out) if (!x.folder) x.icon = await iconFor(x.lnk);
  lastPinned = out;
  return out;
}

// Désépingle aussi côté Windows quand c'est possible (verbe du shell), sans bloquer
function windowsUnpin(lnk) {
  const q = (s) => s.replace(/'/g, "''");
  const item = /^shell:appsfolder\\/i.test(lnk)
    ? `$f=(New-Object -ComObject Shell.Application).Namespace('shell:AppsFolder').Items()|?{$_.Path -eq '${q(lnk.slice(17))}'}|select -First 1;`
    : `$f=(New-Object -ComObject Shell.Application).Namespace('${q(path.dirname(lnk))}').ParseName('${q(path.basename(lnk))}');`;
  const ps = item + "if($f){$v=$f.Verbs()|?{($_.Name -replace '&','') -match 'pingler de la barre des t|Unpin from taskbar'};if($v){$v.DoIt()}}";
  proc.psOut(ps, 20000).catch(() => {});
}

// Première fois : toutes les apps présentes dans la barre sont épinglées d'office (on désépingle ensuite ce qu'on veut)
async function seedPins(list) {
  config.seededPins = true;
  const have = new Set((await pinnedApps()).map((x) => x.key));
  if (list.some((w) => w.aumid)) await loadStartApps();   // vrais noms des apps du Store
  const add = [];
  for (const w of list) {
    const store = w.aumid && /ApplicationFrameHost|\\WindowsApps\\/i.test(w.path || '');
    const p = store ? 'shell:AppsFolder\\' + w.aumid : w.path;
    if (!p || /ApplicationFrameHost|\\(explorer|electron)\.exe$/i.test(p)) continue;
    // fenêtres de passage (installeur d'AyBar encore ouvert, setup téléchargé…) : jamais épinglées d'office
    if (/\\(Temp|Downloads|Téléchargements)\\|setup|install|unins|aybar/i.test(p)) continue;
    const k = matchKey(p, p);
    if (have.has(k)) continue;
    have.add(k);
    add.push({ id: uid(), type: 'app', path: p, name: store ? aumidName(w.aumid) : path.basename(p).replace(/\.exe$/i, '') });
  }
  config.pins = [...(config.pins || []), ...add];
  cfg.save();
  log('épinglées d\'office', add.map((a) => a.name).join(', '));
}
ipcMain.handle('apps:pinned', () => pinnedApps());
ipcMain.handle('apps:launch', (_e, p, admin) => (admin ? launchAdmin(p) : launchPath(p)));
ipcMain.handle('apps:icon', (_e, p) => iconFor(p));
ipcMain.handle('pins:pick', async () => {
  const r = await dialog.showOpenDialog({
    title: 'Choisir une application', defaultPath: path.join(process.env.APPDATA || '', 'Microsoft', 'Windows', 'Start Menu', 'Programs'),
    properties: ['openFile', 'multiSelections'], filters: [{ name: 'Applications', extensions: ['exe', 'lnk', 'url', 'appref-ms', 'bat', 'cmd'] }, { name: 'Tous les fichiers', extensions: ['*'] }],
  });
  if (r.canceled) return [];
  return r.filePaths.map((p) => ({ path: p, name: path.basename(p).replace(APP_EXT, '') }));
});
// ---------- Épingles AyBar (apps et dossiers) ----------
function setPins(pins) { config.pins = pins; cfg.save(); }
const APP_EXT = /\.(exe|lnk|url|appref-ms|bat|cmd)$/i;
// Apps lâchées sur le dock : épinglées avant l'épingle `before` (ou à la fin). Une app déjà épinglée,
// même derrière un autre raccourci (Chrome.lnk du Bureau quand Chrome est épinglé), n'est pas ajoutée deux fois.
async function pinsAdd({ files, before }) {
  const row = await pinnedApps();
  const have = new Set(row.flatMap((x) => (x.folder ? x.apps.map((a) => a.key) : [x.key, x.pkey])).filter(Boolean));
  const added = [];
  for (const p of (files || []).filter((f) => typeof f === 'string' && APP_EXT.test(f))) {
    const k = matchKey(p, targetOf(p));
    if (have.has(k) || have.has(pinKey(p))) continue;
    have.add(k);
    if ((config.hiddenPins || []).some((h) => pinKey(h) === pinKey(p))) config.hiddenPins = config.hiddenPins.filter((h) => pinKey(h) !== pinKey(p));
    else config.pins = [...(config.pins || []), { id: uid(), type: 'app', path: p, name: path.basename(p).replace(APP_EXT, '') }];
    added.push(pinKey(p));
  }
  if (!added.length) return [];
  const keys = row.map((x) => x.pkey);
  const i = before ? keys.indexOf(pinKey(before)) : -1;
  keys.splice(i < 0 ? keys.length : i, 0, ...added);
  config.pinOrder = keys;
  cfg.save();
  log('épinglées par dépôt', added.length);
  return added;
}
ipcMain.handle('pins:add', (_e, o) => pinsAdd(o || {}));
const pinOf = (item) => ({ path: item.lnk || (item.aumid && /ApplicationFrameHost|\\WindowsApps\\/i.test(item.path || '') ? 'shell:AppsFolder\\' + item.aumid : item.path), name: item.name || '' });
function pinMenuItems(item) {
  const pin = pinOf(item);
  if (!pin.path) return [];
  const pins = config.pins || [];
  const folders = pins.filter((p) => p.type === 'folder');
  const out = [];
  if (item.pinned) {
    out.push({ label: 'Désépingler', click: () => unpinApp(item) });
  } else {
    out.push({ label: 'Épingler', click: () => {
      const k = pinKey(pin.path);
      if ((config.hiddenPins || []).some((h) => pinKey(h) === k)) config.hiddenPins = config.hiddenPins.filter((h) => pinKey(h) !== k);
      else config.pins = [...pins, { id: uid(), type: 'app', ...pin }];
      cfg.save();
    } });
  }
  out.push({ label: 'Ajouter à un dossier', submenu: [
    ...folders.map((f) => ({ label: f.name, icon: dotIcon(f.color), click: () => folderAdd({ id: f.id, apps: [pin] }) })),
    ...(folders.length ? [{ type: 'separator' }] : []),
    { label: 'Nouveau dossier', click: () => { const id = uid(); folderAdd({ id, apps: [pin], order: orderReplacing(pin.path, 'folder:' + id) }); openFolderIn(id); } },
  ] });
  return out;
}

// ---------- Dossiers d'apps ----------
const FOLDER_COLORS = [['', 'Aucune'], ['#0a84ff', 'Bleu'], ['#5e5ce6', 'Indigo'], ['#bf5af2', 'Violet'], ['#ff375f', 'Rose'], ['#ff453a', 'Rouge'], ['#ff9f0a', 'Orange'], ['#ffd60a', 'Jaune'], ['#30d158', 'Vert'], ['#64d2ff', 'Cyan'], ['#8e8e93', 'Gris']];
// Pastille de couleur des menus du clic droit (image 16 px dessinée pixel par pixel, comme une icône de fichier)
const dotCache = new Map();
function dotIcon(hex) {
  if (!hex) return undefined;
  if (dotCache.has(hex)) return dotCache.get(hex);
  const SZ = 16, buf = Buffer.alloc(SZ * SZ * 4);
  const r = parseInt(hex.slice(1, 3), 16), g = parseInt(hex.slice(3, 5), 16), b = parseInt(hex.slice(5, 7), 16);
  for (let y = 0; y < SZ; y++) for (let x = 0; x < SZ; x++) {
    const d = Math.hypot(x + 0.5 - SZ / 2, y + 0.5 - SZ / 2);
    const a = Math.max(0, Math.min(1, 6.5 - d)); // bord adouci
    const i = (y * SZ + x) * 4;
    buf[i] = Math.round(b * a); buf[i + 1] = Math.round(g * a); buf[i + 2] = Math.round(r * a); buf[i + 3] = Math.round(255 * a); // BGRA prémultiplié
  }
  const img = nativeImage.createFromBitmap(buf, { width: SZ, height: SZ });
  dotCache.set(hex, img);
  return img;
}
// Clés (raccourci et fenêtre) des apps rangées dans les dossiers
function folderKeys() {
  const s = new Set();
  for (const f of config.pins || []) {
    if (f.type !== 'folder') continue;
    for (const a of f.apps || []) { s.add(pinKey(a.path)); const k = matchKey(a.path, targetOf(a.path)); if (k) s.add(k); }
  }
  return s;
}
// Ordre de la rangée où `key` est remplacée par `by` (le dossier prend la place de l'app)
function orderReplacing(key, by) {
  const keys = lastPinned.map((x) => x.pkey);
  const i = keys.indexOf(pinKey(key));
  if (i >= 0) keys[i] = by; else keys.push(by);
  return keys;
}
// Range des apps dans un dossier (le crée au besoin). Elles quittent la rangée et les autres dossiers.
function folderAdd({ id, apps, order, name }) {
  apps = (apps || []).filter((a) => a && a.path).map((a) => ({ path: a.path, name: a.name || path.basename(a.path).replace(APP_EXT, '') }));
  if (!apps.length) return null;
  const moved = new Set(apps.map((a) => pinKey(a.path)));
  let pins = (config.pins || []).map((p) => (p.type === 'folder' ? { ...p, apps: p.apps.filter((a) => !moved.has(pinKey(a.path))) } : p));
  if (pins.some((p) => p.id === id && p.type === 'folder')) pins = pins.map((p) => (p.id === id ? { ...p, apps: [...p.apps, ...apps] } : p));
  else { id = id || uid(); pins.push({ id, type: 'folder', name: name || 'Dossier', color: '', apps }); }
  config.pins = pins.filter((p) => p.type !== 'folder' || p.apps.length || p.id === id);
  if (Array.isArray(order)) config.pinOrder = order;
  config.pinOrder = (config.pinOrder || []).filter((k) => !moved.has(pinKey(k)));
  cfg.save();
  return id;
}
// Une app sortie d'un dossier revient dans le dock, épinglée (si elle ne l'est plus nulle part)
function backToDock(apps) {
  const hidden = new Set((config.hiddenPins || []).map(pinKey));
  const winPinned = (p) => !hidden.has(pinKey(p)) && (/^shell:appsfolder\\/i.test(p)
    ? storePinCache.list.some((id) => pinKey('shell:AppsFolder\\' + id) === pinKey(p))
    : pinKey(path.dirname(p)) === pinKey(pinnedDir()) && fs.existsSync(p));
  for (const a of apps) {
    const k = matchKey(a.path, targetOf(a.path));
    const ay = (config.pins || []).some((p) => p.type === 'app' && (pinKey(p.path) === pinKey(a.path) || matchKey(p.path, targetOf(p.path)) === k));
    if (!ay && !winPinned(a.path)) config.pins = [...config.pins, { id: uid(), type: 'app', path: a.path, name: a.name }];
  }
}
// before : épingle devant laquelle la ranger ('' : à la fin ; sinon juste après le dossier)
function folderRemoveApp(id, index, before) {
  const f = (config.pins || []).find((p) => p.id === id && p.type === 'folder'); if (!f || !f.apps[index]) return;
  const a = f.apps[index];
  config.pins = config.pins.map((p) => (p.id === id ? { ...p, apps: p.apps.filter((_, i) => i !== index) } : p)).filter((p) => p.type !== 'folder' || p.apps.length);
  backToDock([a]);
  const keys = lastPinned.map((x) => x.pkey).filter((k) => k !== pinKey(a.path));
  const at = typeof before === 'string' && before ? keys.indexOf(pinKey(before)) : -1;
  const i = keys.indexOf('folder:' + id);
  keys.splice(at >= 0 ? at : before === '' || i < 0 ? keys.length : i + 1, 0, pinKey(a.path));
  config.pinOrder = keys;
  cfg.save();
}
function folderDelete(id) {
  const f = (config.pins || []).find((p) => p.id === id && p.type === 'folder'); if (!f) return;
  config.pins = config.pins.filter((p) => p !== f);
  backToDock(f.apps);
  const keys = lastPinned.map((x) => x.pkey); const i = keys.indexOf('folder:' + id);
  keys.splice(i < 0 ? keys.length : i, 1, ...f.apps.map((a) => pinKey(a.path)));
  config.pinOrder = keys;
  cfg.save();
}
let menuSender = null;
const openFolderIn = (id) => setTimeout(() => { const w = menuSender && !menuSender.isDestroyed() ? menuSender : S.win; w && !w.isDestroyed() && w.webContents.send('folder:open', id); }, 50);
ipcMain.handle('folder:add', (_e, o) => folderAdd(o || {}));
ipcMain.handle('folder:removeApp', (_e, { id, index, before }) => folderRemoveApp(id, index, before));
ipcMain.handle('folder:delete', (_e, id) => folderDelete(id));
let lastPinned = [];
ipcMain.handle('apps:unpin', (_e, lnk) => unpinApp({ lnk }));
function unpinApp(item) {
  const k = pinKey(item.lnk);
  const ay = (config.pins || []).find((p) => p.type === 'app' && pinKey(p.path) === k);
  if (ay) config.pins = config.pins.filter((p) => p !== ay);
  else {
    config.hiddenPins = [...(config.hiddenPins || []).filter((h) => pinKey(h) !== k), item.lnk];
    windowsUnpin(item.lnk);
  }
  cfg.save();
}
function launchPath(p) {
  if (!p) return;
  log('lancer', p);
  if (/^shell:/i.test(p)) { spawn('explorer.exe', [p], { detached: true, stdio: 'ignore' }).unref(); return; }
  if (!/^[a-z][a-z0-9+.-]+:\/\//i.test(p) && !fs.existsSync(expandEnv(p))) { log('lancer : introuvable', p); return 'introuvable'; } // app désinstallée ou déplacée
  // renvoie '' si c'est parti, sinon une raison montrée à l'utilisateur
  return shell.openPath(p).then((err) => { if (err) log('lancer : refusé', p, err); return err ? 'refusé' : ''; });
}

// Exécuter en tant qu'administrateur (Ctrl+Maj+clic, comme Windows) : Windows affiche sa demande de confirmation (UAC)
function launchAdmin(p) {
  if (!p || /^shell:/i.test(p) || !/\.(exe|lnk|bat|cmd)$/i.test(p)) return launchPath(p); // app du Store : pas d'élévation possible
  log('lancer en administrateur', p);
  return proc.psOut(`Start-Process -FilePath '${expandEnv(p).replace(/'/g, "''")}' -Verb RunAs`, 60000).catch((e) => log('administrateur refusé ou annulé', e.message));
}

// dock d'où vient le dernier menu clic droit (le dossier s'ouvre dans ce dock)
function setMenuSender(w) { menuSender = w; }

Object.assign(module.exports, { launchAdmin, APP_EXT, pinsAdd, iconFor, iconSource, targetOf, pinnedApps, seedPins, setPins, pinMenuItems, FOLDER_COLORS, dotIcon, folderAdd, folderRemoveApp, folderDelete, openFolderIn, setMenuSender, unpinApp, launchPath });
