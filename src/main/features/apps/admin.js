'use strict';
// « Exécuter en tant qu'administrateur » : quelles apps le permettent. Programmes et raccourcis : oui. Apps du Store :
// seulement celles qui sont de vrais programmes (Terminal, Spotify…), d'après leur manifeste, comme le menu Démarrer.
const fs = require('fs');
const path = require('path');
const proc = require('../../core/proc');

const PACKAGES = 'HKCU\\Software\\Classes\\Local Settings\\Software\\Microsoft\\Windows\\CurrentVersion\\AppModel\\Repository\\Packages';
const store = new Map(); // AUMID -> promesse : vrai programme ou non

// manifeste d'un paquet : l'application `id` tourne-t-elle comme un programme classique ?
function fullTrust(xml, id) {
  const app = [...xml.matchAll(/<Application\b[^>]*>/g)].map((m) => m[0]).find((t) => new RegExp(`\\sId="${id.replace(/[^\w.]/g, '')}"`, 'i').test(t));
  return !!app && /EntryPoint="Windows\.FullTrustApplication"|TrustLevel="mediumIL"|RuntimeBehavior="(packagedClassicApp|win32App)"/i.test(app);
}
async function storeAdmin(aumid) {
  const [family, id] = aumid.split('!');
  const [name, hash] = family.split(/_(?=[^_]*$)/);
  if (!id || !hash) return false;
  const { out } = await proc.run('reg', ['query', PACKAGES, '/f', name + '_', '/k'], 5000);
  const key = String(out || '').split(/\r?\n/).map((l) => l.trim()).find((l) => { const k = l.split('\\').pop().toLowerCase(); return k.startsWith(name.toLowerCase() + '_') && k.endsWith('__' + hash.toLowerCase()); });
  if (!key) return false;
  const v = await proc.run('reg', ['query', key, '/v', 'PackageRootFolder'], 5000);
  const dir = (/PackageRootFolder\s+REG_SZ\s+(.+)/.exec(v.out || '') || [])[1];
  if (!dir) return false;
  return fullTrust(await fs.promises.readFile(path.join(dir.trim(), 'AppxManifest.xml'), 'utf8'), id);
}

const aumidOf = (p) => (/^shell:AppsFolder\\([^\\]+![^\\]+)$/i.exec(p || '') || [])[1];
// p : chemin de l'app (.exe, .lnk, .bat, .cmd ou shell:AppsFolder\…)
async function canAdmin(p) {
  if (process.platform !== 'win32' || !p) return false;
  const id = aumidOf(p);
  if (!id) return /\.(exe|lnk|bat|cmd)$/i.test(p) && !/\\WindowsApps\\/i.test(p);
  if (!store.has(id)) store.set(id, storeAdmin(id).catch(() => false));
  return store.get(id);
}

module.exports = { canAdmin, fullTrust };
