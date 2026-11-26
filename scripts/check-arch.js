// Vérifications rapides de l'architecture, sans lancer l'interface :
//  1. chaque canal IPC utilisé par le rendu (preload.js) a un récepteur dans le processus principal, et inversement ;
//  2. chaque appel `module.fonction` entre modules du processus principal vise une fonction réellement exportée ;
//  3. les couches sont respectées (core n'importe rien de métier, platform n'importe ni dock ni features) ;
//  4. aucune commande lancée en direct dans le fil principal (voir core/proc.js).
// Usage : node scripts/check-arch.js   (code de sortie 1 en cas de problème)
'use strict';
const fs = require('fs');
const path = require('path');

const MAIN = path.join(__dirname, '..', 'src', 'main');
const files = [];
(function walk(d) { for (const f of fs.readdirSync(d)) { const p = path.join(d, f); if (fs.statSync(p).isDirectory()) walk(p); else if (f.endsWith('.js')) files.push(p); } })(MAIN);
const rel = (p) => path.relative(MAIN, p).replace(/\\/g, '/');
const src = Object.fromEntries(files.map((f) => [f, fs.readFileSync(f, 'utf8')]));
const problems = [];

// 1. Canaux IPC
const preload = src[path.join(MAIN, 'preload.js')];
const used = new Set([...preload.matchAll(/(?:invoke|send|on)\('([\w:.-]+)'/g)].map((m) => m[1]));
const handled = new Set();
const sent = new Set();
for (const [f, t] of Object.entries(src)) {
  if (f.endsWith('preload.js')) continue;
  for (const m of t.matchAll(/ipcMain\.(?:handle|on)\('([\w:.-]+)'/g)) handled.add(m[1]);
  for (const m of t.matchAll(/(?:send|sendPrimary|webContents\.send)\('([\w:.-]+)'/g)) sent.add(m[1]);
}
const invoked = new Set([...preload.matchAll(/(?:invoke|ipcRenderer\.send)\('([\w:.-]+)'/g)].map((m) => m[1]));
const listened = new Set([...preload.matchAll(/\bon\('([\w:.-]+)'/g)].map((m) => m[1]));
for (const c of invoked) if (!handled.has(c)) problems.push(`IPC : « ${c} » appelé par le rendu mais aucun ipcMain ne le traite`);
for (const c of handled) if (!invoked.has(c)) problems.push(`IPC : « ${c} » traité mais jamais appelé par preload.js`);
for (const c of listened) if (!sent.has(c)) problems.push(`IPC : le rendu écoute « ${c} » mais rien ne l'envoie`);
void used;

// 2. Appels entre modules
const exportsOf = {};
for (const [f, t] of Object.entries(src)) {
  const m = /Object\.assign\(module\.exports, \{ ([^}]*) \}\)/.exec(t);
  if (m) exportsOf[f] = new Set(m[1].split(',').map((s) => s.trim()).filter(Boolean));
}
for (const [f, t] of Object.entries(src)) {
  for (const [, ns, req] of t.matchAll(/const (\w+) = require\('(\.[^']+)'\);/g)) {
    let target = path.join(path.dirname(f), req);
    target = fs.existsSync(target + '.js') ? target + '.js' : path.join(target, 'index.js');
    const ex = exportsOf[target];
    if (!ex) continue;
    for (const [, name] of t.matchAll(new RegExp(`(?<![\\w.])${ns}\\.(\\w+)`, 'g'))) {
      if (!ex.has(name)) problems.push(`${rel(f)} : ${ns}.${name} n'est pas exporté par ${rel(target)}`);
    }
  }
}

// 3. Couches
const LAYER = (p) => rel(p).split('/')[0].replace(/\.js$/, '');
const allowed = { core: ['core'], platform: ['core', 'platform'], dock: ['core', 'platform', 'dock'], features: ['core', 'platform', 'dock', 'features'], app: ['core', 'platform', 'dock', 'app'] };
for (const [f, t] of Object.entries(src)) {
  const from = LAYER(f);
  if (!allowed[from]) continue;
  for (const [, req] of t.matchAll(/require\('(\.[^']+)'\)/g)) {
    const to = LAYER(path.join(path.dirname(f), req));
    if (!allowed[from].includes(to)) problems.push(`Couche : ${rel(f)} (${from}) ne doit pas importer ${req} (${to})`);
  }
}

// 4. Lancements de processus : sous Windows, créer un processus peut bloquer le fil principal plusieurs secondes.
//    Les commandes dont on attend la sortie passent par core/proc.js (worker) ; spawn() direct seulement pour
//    lancer une app détachée ou un hôte permanent (platform/native.js).
const PROC_OK = new Set(['core/proc.js', 'platform/native-build.js']);
for (const [f, t] of Object.entries(src)) {
  const r = rel(f);
  if (PROC_OK.has(r)) continue;
  if (/\b(execFile|execSync|execFileSync|spawnSync|exec)\(/.test(t.replace(/\/\/.*$/gm, '').replace(/\.exec\(/g, ''))) problems.push(`Processus : ${r} lance une commande en direct (utiliser core/proc.js : run / psOut)`);
  if (r !== 'platform/native.js' && /spawn\(\s*'powershell/i.test(t)) problems.push(`Processus : ${r} lance PowerShell en direct (utiliser core/proc.js : psOut)`);
}

if (problems.length) { console.log(problems.map((p) => '✗ ' + p).join('\n')); process.exit(1); }
console.log(`✓ architecture OK : ${files.length} fichiers, ${handled.size} canaux IPC, ${Object.keys(exportsOf).length} modules vérifiés`);
