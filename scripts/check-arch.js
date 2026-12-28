// Vérifications rapides de l'architecture, sans lancer l'interface :
//  1. chaque canal IPC utilisé par le rendu (preload.js) a un récepteur dans le processus principal, et inversement ;
//  2. chaque appel `module.fonction` entre modules du processus principal vise une fonction réellement exportée ;
//  3. les couches sont respectées (core n'importe rien de métier, platform n'importe ni dock ni features, features pas app) ;
//  4. aucune commande lancée en direct dans le fil principal (voir core/proc.js) ;
//  5. rendu : chaque K.x du noyau est fourni, chaque script de js/core/ et js/widgets/ est chargé par index.html ;
//  6. platform/ journalise avec console.error (pas de core/log) ;
//  7. canaux IPC déclarés seulement dans dock/, features/ et app/ ;
//  8. pas de fichier source de plus de 600 lignes (exceptions justifiées) ;
//  9. le rendu passe toujours par window.ay (preload.js), et chaque window.ay.x existe ;
// 10. un widget n'utilise ni AY._ ni ce qu'un autre widget publie (sauf les services listés) ;
// 11. une icône ajoutée par un fichier n'est utilisée que par lui (sinon : js/icons.js) ;
// 12. chaque feuille de styles/ est chargée par index.html ;
// 13. la version de package.json a ses nouveautés, datées, dans js/changelog.js (Réglages → À propos, release GitHub).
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
//    platform/taskbar.js : à la fin de la session Windows, bloquer est voulu (rien d'asynchrone n'aboutit).
//    platform/linux-helper.js : processus à part (lancé par native.js), jamais dans le fil principal.
const PROC_OK = new Set(['core/proc.js', 'platform/native-build.js', 'platform/taskbar.js', 'platform/linux-helper.js']);
for (const [f, t] of Object.entries(src)) {
  const r = rel(f);
  if (PROC_OK.has(r)) continue;
  if (/\b(execFile|execSync|execFileSync|spawnSync|exec)\(/.test(t.replace(/\/\/.*$/gm, '').replace(/\.exec\(/g, ''))) problems.push(`Processus : ${r} lance une commande en direct (utiliser core/proc.js : run / psOut)`);
  if (r !== 'platform/native.js' && /spawn\(\s*'powershell/i.test(t)) problems.push(`Processus : ${r} lance PowerShell en direct (utiliser core/proc.js : psOut)`);
}

// 5. Rendu : chaque K.x utilisé dans js/core/ est fourni par un module du noyau (Object.assign(K, {...}),
//    K.x = ..., ou l'état initial de base.js), et index.html charge tous les fichiers du noyau et des widgets.
const RENDER = path.join(MAIN, '..', 'renderer');
const coreDir = path.join(RENDER, 'js', 'core');
const coreSrc = Object.fromEntries(fs.readdirSync(coreDir).filter((f) => f.endsWith('.js')).map((f) => [f, fs.readFileSync(path.join(coreDir, f), 'utf8')]));
const provided = new Set();
for (const t of Object.values(coreSrc)) {
  for (const m of t.matchAll(/Object\.assign\(K, \{([^}]*)\}\)/g)) m[1].split(',').map((s) => s.trim().split(':')[0].trim()).filter(Boolean).forEach((n) => provided.add(n));
  for (const m of t.matchAll(/\bK\.(\w+)\s*=[^=]/g)) provided.add(m[1]);
  const init = /const K = \{([^;]*)\};/.exec(t);
  if (init) for (const m of init[1].matchAll(/(\w+):/g)) provided.add(m[1]);
}
for (const [f, t] of Object.entries(coreSrc)) {
  for (const m of new Set([...t.matchAll(/\bK\.(\w+)/g)].map((x) => x[1]))) if (m !== 'xxx' && !provided.has(m)) problems.push(`Rendu : js/core/${f} utilise K.${m}, fourni par aucun module du noyau`);
}
const html = fs.readFileSync(path.join(RENDER, 'index.html'), 'utf8');
for (const f of Object.keys(coreSrc)) if (!html.includes(`js/core/${f}`)) problems.push(`Rendu : js/core/${f} n'est pas chargé dans index.html`);
for (const f of fs.readdirSync(path.join(RENDER, 'js', 'widgets'))) if (!html.includes(`js/widgets/${f}`)) problems.push(`Rendu : js/widgets/${f} n'est pas chargé dans index.html`);

// 6. Journal : platform/ écrit ses erreurs avec console.error (relu par le journal), sans dépendre de core/log
for (const [f, t] of Object.entries(src)) {
  if (rel(f).startsWith('platform/') && /require\('\.\.\/core\/log'\)/.test(t)) problems.push(`Journal : ${rel(f)} importe core/log (platform/ utilise console.error)`);
}

// 7. IPC : déclaré par le module qui possède le canal (dock/, features/, app/), jamais dans core/, platform/ ou main.js
for (const [f, t] of Object.entries(src)) {
  const r = rel(f);
  if (/ipcMain\.(?:handle|on)\(/.test(t) && !/^(dock|features|app)\//.test(r)) problems.push(`IPC : ${r} déclare un canal (le mettre dans le module dock/, features/ ou app/ concerné)`);
}

// 8. Taille : un fichier source dépasse rarement 600 lignes ; au-delà, le découper par responsabilité.
//    Exceptions justifiées dans BIG_OK (aucune aujourd'hui).
const MAX_LINES = 600;
const BIG_OK = new Set([]);
const ROOT = path.join(MAIN, '..', '..');
const allJs = [];
(function walk(d) { for (const f of fs.readdirSync(d)) { const p = path.join(d, f); if (fs.statSync(p).isDirectory()) walk(p); else if (f.endsWith('.js')) allJs.push(p); } })(path.join(ROOT, 'src'));
for (const f of allJs) {
  const r = path.relative(ROOT, f).replace(/\\/g, '/');
  const n = fs.readFileSync(f, 'utf8').split('\n').length;
  if (n > MAX_LINES && !BIG_OK.has(r)) problems.push(`Taille : ${r} fait ${n} lignes (maximum ${MAX_LINES})`);
}

// 9. Rendu : il ne parle au système que par window.ay (preload.js), et chaque window.ay.x existe
const exposed = new Set([...preload.matchAll(/^ {2}(\w+):/gm)].map((m) => m[1]));
const rjs = allJs.filter((f) => f.startsWith(RENDER));
const rsrc = Object.fromEntries(rjs.map((f) => [f, fs.readFileSync(f, 'utf8')]));
const rrel = (f) => path.relative(path.join(RENDER, 'js'), f).replace(/\\/g, '/');
for (const [f, t] of Object.entries(rsrc)) {
  if (/\brequire\(|\bipcRenderer\b|\bprocess\./.test(t)) problems.push(`Rendu : js/${rrel(f)} contourne preload.js (require, ipcRenderer ou process)`);
  for (const m of new Set([...t.matchAll(/window\.ay\.(\w+)/g)].map((x) => x[1]))) if (!exposed.has(m)) problems.push(`Rendu : js/${rrel(f)} appelle window.ay.${m}, absent de preload.js`);
}

// 10. Widgets : ils n'utilisent que l'API publique AY (jamais AY._, le noyau interne) et ne dépendent pas d'un autre widget.
//     Seuls les services ci-dessous sont publiés par un widget pour d'autres widgets.
const SERVICES = {
  Todos: 'todos.js',                                         // tâches (agenda)
  claude: 'claude.js', claudeLabel: 'claude.js',              // limites Claude (horloge, réglages)
  calendarItems: 'agenda.js', newCalendar: 'agenda.js', calendarService: 'agenda.js', // agenda (timeline, assistant, réglages)
  calendarPanel: 'agenda.js', calendarOpen: 'agenda.js', agendaNext: 'agenda.js',                               // panneau calendrier (horloge)
  agendaEditor: 'agenda-edit.js', agendaCalendars: 'agenda-edit.js', agendaImportVcf: 'agenda-edit.js', // éditeur et vue Calendriers (agenda)
  weatherNow: 'weather.js', weatherLocate: 'weather.js',      // météo (horloge, réglages)
  folderPanel: 'apps-folders.js',                             // panneau d'un dossier d'apps (Apps)
  searchPanel: 'everything.js',                               // panneau apps + fichiers (Recherche)
  appRenamePanel: 'apps-rename.js',                           // renommer une app (Apps)
  spotify: 'media-spotify.js', spotifyView: 'media-spotify.js', // mode Spotify du panneau Média (Média)
  speedtestView: 'speedtest.js', speedtestSummary: 'speedtest.js', // test de débit (Réseau)
  settingsNav: 'settings-nav.js',                             // rubriques et recherche (Réglages)
  settingsFeedback: 'settings-feedback.js',                   // rubrique Idées et bugs (Réglages)
  deckEditor: 'deck-edit.js',                                 // éditeur et modèles des boutons (Raccourcis)
  notesDraw: 'notes-draw.js',                                 // onglet Dessin du panneau Notes (Notes)
  timerAlarm: 'timer-alarm.js',                               // sonnerie et réveils (Focus, minuteur & chrono)
  discordBadges: 'discord-badges.js',                         // pastilles de la tuile Discord : quoi, couleurs, taille
  mediaNow: 'media.js', timerNow: 'timer.js',                 // lecture et décompte en cours (En ce moment)
  timerWake: 'timer-wake.js',                                 // réveil lumineux : profils, aube Lueur, son, arrêt
};
const widgets = rjs.filter((f) => rrel(f).startsWith('widgets/'));
const coreFiles = rjs.filter((f) => !rrel(f).startsWith('widgets/'));
const fromCore = new Set();
for (const f of coreFiles) {
  const t = rsrc[f];
  for (const m of t.matchAll(/\bAY\.(\w+)\s*=[^=]/g)) fromCore.add(m[1]);
  for (const m of t.matchAll(/Object\.defineProperty\(AY, '(\w+)'/g)) fromCore.add(m[1]);
  for (const m of t.matchAll(/Object\.assign\(AY, \{([^}]*)\}\)/g)) m[1].replace(/\([^()]*\)/g, '()').split(',').map((s) => s.trim().split(':')[0].trim()).filter(Boolean).forEach((n) => fromCore.add(n));
  for (const m of t.matchAll(/Object\.defineProperties\(AY, \{([\s\S]*?)\n {2}\}\);/g)) for (const x of m[1].matchAll(/^\s+(\w+): \{/gm)) fromCore.add(x[1]);
  const init = /const AY = \{([^}]*)\};/.exec(t);
  if (init) init[1].split(',').map((s) => s.trim().split(':')[0].trim()).filter(Boolean).forEach((n) => fromCore.add(n));
}
const publishedBy = {};
for (const f of widgets) for (const m of rsrc[f].matchAll(/\bAY\.(\w+)\s*=[^=]/g)) publishedBy[m[1]] = rrel(f).slice(8);
for (const f of widgets) {
  const t = rsrc[f], me = rrel(f).slice(8);
  if (/\bAY\._(?!\w)/.test(t)) problems.push(`Widget : widgets/${me} utilise AY._ (noyau interne)`);
  for (const n of new Set([...t.matchAll(/\bAY\.(\w+)/g)].map((m) => m[1]))) {
    if (n === '_' || fromCore.has(n)) continue;
    const owner = publishedBy[n];
    if (!owner) problems.push(`Widget : widgets/${me} lit AY.${n}, publié par personne`);
    else if (owner !== me && SERVICES[n] !== owner) problems.push(`Widget : widgets/${me} dépend de AY.${n} publié par widgets/${owner} (déplacer dans js/core/ ou l'ajouter à SERVICES)`);
  }
}

// 11. Icônes : une icône ajoutée par un fichier (Icons.add) n'est nommée nulle part ailleurs ; une icône partagée va dans js/icons.js
const iconOwner = {};
for (const f of rjs) {
  if (rrel(f) === 'icons.js') continue;
  for (const b of rsrc[f].matchAll(/Icons\.add\(\{([\s\S]*?)\n\s*\}\);/g)) {
    for (const [, n] of b[1].matchAll(/(?:^|[\s,{])(\w+):\s*(?:SPK|'|"|`)/g)) {
      if (iconOwner[n]) problems.push(`Icônes : « ${n} » ajoutée deux fois (js/${iconOwner[n]}, js/${rrel(f)})`);
      iconOwner[n] = rrel(f);
    }
  }
}
for (const [n, owner] of Object.entries(iconOwner)) {
  for (const f of rjs) if (rrel(f) !== owner && new RegExp(`['"\`]${n}['"\`]`).test(rsrc[f])) problems.push(`Icônes : js/${rrel(f)} utilise « ${n} », ajoutée par js/${owner} (la mettre dans js/icons.js)`);
}

// 12. Styles : chaque feuille de styles/ est chargée par index.html (les widgets injectent leur CSS eux-mêmes)
(function walk(d) {
  for (const f of fs.readdirSync(d)) {
    const p = path.join(d, f);
    if (fs.statSync(p).isDirectory()) walk(p);
    else if (f.endsWith('.css') && !html.includes(path.relative(RENDER, p).replace(/\\/g, '/'))) problems.push(`Styles : ${path.relative(RENDER, p)} n'est pas chargé dans index.html`);
  }
})(path.join(RENDER, 'styles'));

// 13. Nouveautés : pas de version publiée sans sa note
{
  const version = require(path.join(ROOT, 'package.json')).version;
  const why = require('./release-notes').missing(version);
  if (why) problems.push(`Nouveautés : ${why} (version ${version} de package.json)`);
}

if (problems.length) { console.log(problems.map((p) => '✗ ' + p).join('\n')); process.exit(1); }
console.log(`✓ architecture OK : ${files.length} fichiers, ${handled.size} canaux IPC, ${Object.keys(exportsOf).length} modules vérifiés`);
