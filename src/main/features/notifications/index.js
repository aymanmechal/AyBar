'use strict';
// Messages de WhatsApp et de Lien avec le mobile (iPhone, Android), lus dans le centre de notifications de Windows.
// Lecture seule, en mémoire : rien n'est écrit ni envoyé ; seules ces apps sortent de l'hôte natif (commande notifs).
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { ipcMain } = require('electron');
const native = require('../../platform/native');

// famille du paquet (dossier de %LOCALAPPDATA%\Packages) et début de l'AUMID de ses notifications
const APPS = {
  whatsapp: '5319275A.WhatsAppDesktop_cv1g1gvanyjgm',
  phone: 'Microsoft.YourPhone_8wekyb3d8bbwe',
};
const MAX = 30;
const ofApp = (n, family) => String(n.app).toLowerCase().startsWith(family.toLowerCase() + '!');
const installed = (family) => !native.Native.windows || fs.existsSync(path.join(process.env.LOCALAPPDATA || '', 'Packages', family));

// les deux widgets sondent chacun de leur côté : un seul appel à l'hôte toutes les 3 s au plus
let last = null, pending = null;
function read(ask) {
  if (!ask && last && Date.now() - last.at < 3000) return last;
  if (!ask && pending) return pending;
  const call = native.Native.linux ? Promise.resolve(null)
    : native.sys.call('notifs', { apps: Object.values(APPS).map((f) => f + '!'), ask }, ask ? 15000 : 8000);
  const p = call.then((r) => {
    const items = (r && r.items) || [];
    const apps = {};
    for (const [k, family] of Object.entries(APPS)) {
      apps[k] = { installed: installed(family), items: items.filter((n) => ofApp(n, family)).sort((a, b) => b.time - a.time).slice(0, MAX)
        .map((n) => ({ id: n.id, time: n.time, texts: [].concat(n.texts || []).map(String) })) };
    }
    last = { at: Date.now(), access: r ? String(r.access) : 'absent', apps };
    return last;
  }).finally(() => { if (pending === p) pending = null; });
  pending = p;
  return p;
}

ipcMain.handle('notif:get', (_e, ask) => read(!!ask));
// Store : l'app vient au premier plan si elle tourne déjà
ipcMain.handle('notif:open', (_e, key) => {
  if (!Object.hasOwn(APPS, key) || !native.Native.windows) return false;
  spawn('explorer.exe', [`shell:AppsFolder\\${APPS[key]}!App`], { detached: true, stdio: 'ignore' }).unref();
  return true;
});
