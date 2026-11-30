'use strict';
const { app, ipcMain, net, shell } = require('electron');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const proc = require('../../core/proc');
const { log } = require('../../core/log');
const dock = require('../../dock/windows');
const chat = require('../claude/chat');

// ---------------- Installation des outils d'IA en un clic, sans droits admin ----------------
// Claude Code : installeur officiel. Gemini CLI et Codex CLI : paquets npm installés dans le dossier de données
// d'AyBar (préfixe npm à part), avec le Node de l'utilisateur s'il est assez récent, sinon un Node portable officiel
// (empreinte SHA-256 vérifiée). Cursor : winget, en portée utilisateur. Progression envoyée au rendu (« ai:install »).
const WIN = process.platform === 'win32';
const NAME = { claude: 'Claude Code', gemini: 'Gemini CLI', codex: 'Codex CLI', cursor: 'Cursor' };
const PKG = { gemini: '@google/gemini-cli', codex: '@openai/codex' };
const NODE_MIN = 20;
const running = new Map(); // id -> promesse de l'installation en cours

const say = (id, o) => dock.send('ai:install', { id, ...o });
const env = (dir) => chat.cliEnv({ PATH: dir + path.delimiter + (process.env.PATH || '') });

async function fetchOk(url) {
  let res;
  try { res = await net.fetch(url); } catch (e) { throw new Error(`Pas de connexion à ${new URL(url).host} (${e.message})`); }
  if (!res.ok) throw new Error(`${new URL(url).host} : erreur ${res.status}`);
  return res;
}
// Téléchargement en mémoire avec progression ; renvoie le contenu et son empreinte SHA-256
async function download(url, onPct) {
  const res = await fetchOk(url);
  const total = Number(res.headers.get('content-length')) || 0;
  const hash = crypto.createHash('sha256'), parts = [];
  let got = 0, last = -1;
  for await (const c of res.body) {
    parts.push(c); hash.update(c); got += c.length;
    const pct = total ? Math.floor((got / total) * 100) : 0;
    if (pct !== last) { last = pct; onPct(pct); }
  }
  return { data: Buffer.concat(parts), sha: hash.digest('hex') };
}

// npm à côté d'un node (installation officielle et Node portable : même disposition)
function npmCliOf(node) {
  const f = WIN ? path.join(path.dirname(node), 'node_modules', 'npm', 'bin', 'npm-cli.js')
    : path.join(path.dirname(node), '..', 'lib', 'node_modules', 'npm', 'bin', 'npm-cli.js');
  return fs.existsSync(f) ? f : null;
}
async function userNode() {
  const n = await chat.findCli('node');
  if (!n || !npmCliOf(n.file)) return null;
  const v = /^v(\d+)/.exec((await proc.run(n.file, ['--version'])).out || '');
  return v && +v[1] >= NODE_MIN ? n.file : null;
}
// Node portable (dernière version 22) dans le dossier de données ; un seul téléchargement à la fois
let nodeJob = null;
function portableNode(id) {
  const exe = path.join(chat.nodeBin(), WIN ? 'node.exe' : 'node');
  if (fs.existsSync(exe)) return Promise.resolve(exe);
  if (!nodeJob) nodeJob = fetchNode(id, exe).finally(() => { nodeJob = null; });
  return nodeJob;
}
async function fetchNode(id, exe) {
  const base = 'https://nodejs.org/dist/latest-v22.x/';
  const kind = WIN ? `-win-${process.arch}.zip` : `-linux-${process.arch}.tar.xz`;
  say(id, { text: 'Téléchargement de Node.js…', pct: 0 });
  const sums = await (await fetchOk(base + 'SHASUMS256.txt')).text();
  const line = sums.split('\n').map((l) => l.trim().split(/\s+/)).find(([, f]) => f && /^node-v[\d.]+-/.test(f) && f.endsWith(kind));
  if (!line) throw new Error(`Node.js pour ${process.platform} ${process.arch} introuvable sur nodejs.org`);
  const [sum, file] = line;
  const { data, sha } = await download(base + file, (pct) => say(id, { text: `Téléchargement de Node.js… ${pct} %`, pct }));
  if (sha !== sum) throw new Error('Node.js téléchargé abîmé (empreinte SHA-256 différente) : réessaie');
  say(id, { text: 'Décompression de Node.js…' });
  const dir = chat.toolsDir(), tmp = path.join(dir, 'node-tmp'), archive = path.join(dir, file), dest = path.join(dir, 'node');
  fs.rmSync(tmp, { recursive: true, force: true });
  fs.mkdirSync(tmp, { recursive: true });
  fs.writeFileSync(archive, data);
  // tar de Windows (bsdtar, System32) lit aussi les .zip
  const r = await proc.run(WIN ? path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe') : 'tar', ['-xf', archive, '-C', tmp], 300e3);
  fs.rmSync(archive, { force: true });
  if (!r.ok) { fs.rmSync(tmp, { recursive: true, force: true }); throw new Error('Décompression de Node.js impossible : ' + lastLine(r.err)); }
  fs.rmSync(dest, { recursive: true, force: true });
  fs.renameSync(path.join(tmp, file.replace(/\.(zip|tar\.xz)$/, '')), dest);
  fs.rmSync(tmp, { recursive: true, force: true });
  log('ai install', 'Node portable', file);
  return exe;
}
const lastLine = (t) => String(t || '').trim().split('\n').map((l) => l.trim()).filter(Boolean).pop() || 'erreur inconnue';

// Version d'un outil trouvé par findCli, en le lançant (vérifie aussi qu'il démarre avec son Node)
function cliVersion(cli) {
  return new Promise((resolve) => {
    let out = '';
    let p;
    try { p = chat.spawnCli(cli, ['--version'], { env: chat.cliEnv(cli) }); } catch { resolve(''); return; }
    p.stdout.on('data', (d) => { out += d; });
    p.on('error', () => resolve(''));
    p.on('close', (code) => resolve(code ? '' : (/\d+\.\d+\.\d+[\w.-]*/.exec(out) || [''])[0]));
  });
}
// Version d'un paquet installé par AyBar (lue dans son package.json)
function managedVersion(id) {
  try { return JSON.parse(fs.readFileSync(path.join(chat.npmRoot(), PKG[id], 'package.json'), 'utf8')).version; } catch { return ''; }
}

async function installNpm(id) {
  say(id, { text: 'Recherche de Node.js…' });
  const node = (await userNode()) || (await portableNode(id));
  const npm = npmCliOf(node);
  if (!npm) throw new Error('npm introuvable à côté de Node.js');
  say(id, { text: `Installation de ${NAME[id]}… (1 à 2 min)` });
  const r = await proc.run(node, [npm, 'install', '-g', '--prefix', chat.npmPrefix(), '--no-fund', '--no-audit', '--loglevel=error', PKG[id] + '@latest'],
    600e3, env(path.dirname(node)));
  if (!r.ok) {
    log('ai install', id, r.err.slice(-600));
    throw new Error(/ENOTFOUND|EAI_AGAIN|ETIMEDOUT|ECONNRESET|network/i.test(r.err) ? 'Pas de connexion à registry.npmjs.org : vérifie Internet et réessaie'
      : /EACCES|EPERM|EBUSY/i.test(r.err) ? `Fichier bloqué : ferme ${NAME[id]} s'il est ouvert, puis réessaie` : 'Installation impossible : ' + lastLine(r.err));
  }
}
async function installClaude() {
  say('claude', { text: 'Installation de Claude Code… (1 à 3 min)' });
  const r = WIN ? await proc.run('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', 'irm https://claude.ai/install.ps1 | iex'], 600e3)
    : await proc.run('bash', ['-c', 'curl -fsSL https://claude.ai/install.sh | bash'], 600e3);
  if (!r.ok) { log('ai install claude', (r.err || r.out).slice(-600)); throw new Error('Installation impossible : ' + lastLine(r.err || r.out)); }
}
// Cursor : winget en portée utilisateur ; sinon la page de téléchargement officielle
async function installCursor() {
  const page = () => shell.openExternal('https://cursor.com/download');
  if (!WIN) { page(); return { text: 'Page de téléchargement de Cursor ouverte dans le navigateur' }; }
  say('cursor', { text: 'Installation de Cursor avec winget… (2 à 5 min)' });
  const r = await proc.run('winget', ['install', '-e', '--id', 'Anysphere.Cursor', '--scope', 'user', '--silent', '--disable-interactivity',
    '--accept-package-agreements', '--accept-source-agreements'], 900e3);
  if (!r.ok) {
    log('ai install cursor', (r.err || r.out).slice(-600));
    page();
    throw new Error('winget n\'a pas pu installer Cursor : la page de téléchargement est ouverte dans le navigateur');
  }
  const exe = path.join(process.env.LOCALAPPDATA || '', 'Programs', 'cursor', 'Cursor.exe');
  if (fs.existsSync(exe)) shell.openPath(exe);
  return { text: 'Cursor installé : connecte-toi dans la fenêtre de Cursor' };
}

async function install(id) {
  const t = Date.now();
  try {
    let end = null;
    if (PKG[id]) await installNpm(id);
    else if (id === 'claude') await installClaude();
    else if (id === 'cursor') end = await installCursor();
    else throw new Error('Outil inconnu');
    if (!end) {
      say(id, { text: 'Vérification…' });
      const cli = await chat.findCli(PKG[id] ? id : 'claude');
      const version = cli && (await cliVersion(cli));
      if (!version) throw new Error(`${NAME[id]} est installé mais ne démarre pas`);
      end = { text: `${NAME[id]} ${version} installé`, version, file: cli.file };
    }
    log('ai install', id, 'ok', `${((Date.now() - t) / 1000).toFixed(1)} s`, end.file || '');
    say(id, { done: true, ...end, secs: Math.round((Date.now() - t) / 1000) });
    return { ok: true, ...end };
  } catch (e) {
    log('ai install', id, 'échec :', e.message);
    say(id, { done: true, error: e.message });
    return { ok: false, error: e.message };
  }
}

// Dernière version publiée sur npm (au plus une demande par heure et par paquet)
const latest = {};
async function latestVersion(pkg) {
  const c = latest[pkg];
  if (c && Date.now() - c.t < 3600e3) return c.v;
  const v = await fetchOk(`https://registry.npmjs.org/${pkg.replace('/', '%2f')}/latest`).then((r) => r.json()).then((j) => j.version || '').catch(() => '');
  latest[pkg] = { t: Date.now(), v };
  return v;
}
const newer = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return false; };

// État d'un outil : installé ? par AyBar (donc à jour par AyBar) ? version plus récente sur npm ?
async function tool(id) {
  if (id === 'cursor') return { installed: WIN && fs.existsSync(path.join(process.env.LOCALAPPDATA || '', 'Programs', 'cursor', 'Cursor.exe')), installing: running.has(id) };
  const cli = await chat.findCli(id);
  const out = { installed: !!cli, installing: running.has(id) };
  if (cli && PKG[id] && cli.file.startsWith(chat.npmPrefix())) {
    out.version = managedVersion(id);
    const v = await latestVersion(PKG[id]);
    if (v && out.version && newer(v, out.version)) out.update = v;
  }
  return out;
}

// Connexion après installation. Codex : `codex login` sans fenêtre (il ouvre lui-même le navigateur et se termine
// une fois connecté). Gemini : la connexion Google se fait au premier lancement, dans un terminal.
const logins = new Map();
async function login(id) {
  const cli = await chat.findCli(id);
  if (!cli) return { error: `${NAME[id]} n'est pas installé` };
  if (id === 'codex') {
    if (logins.has(id)) chat.killTree(logins.get(id));
    const p = chat.spawnCli(cli, ['login'], { env: chat.cliEnv(cli) });
    logins.set(id, p);
    let out = '';
    const grab = (d) => { out += d; const m = /https:\/\/auth\.openai\.com\/\S+/.exec(out); if (m) say(id, { login: true, text: 'Connexion dans le navigateur…', url: m[0] }); };
    p.stdout.on('data', grab); p.stderr.on('data', grab);
    say(id, { login: true, text: 'Connexion dans le navigateur…' });
    p.on('close', (code) => {
      if (logins.get(id) === p) logins.delete(id);
      say(id, { done: true, login: true, ...(code ? { error: 'Connexion non terminée' } : { text: 'Connecté' }) });
    });
    return { ok: true };
  }
  if (WIN) {
    spawn('cmd.exe', ['/c', 'start', NAME[id], 'cmd.exe', '/k', cli.file], { env: chat.cliEnv(cli), cwd: os.homedir(), detached: true, stdio: 'ignore', windowsHide: true })
      .on('error', () => {}).unref();
    return { ok: true };
  }
  const term = spawn('x-terminal-emulator', ['-e', cli.file], { env: chat.cliEnv(cli), cwd: os.homedir(), detached: true, stdio: 'ignore' });
  term.on('error', () => say(id, { done: true, login: true, error: `Ouvre un terminal et tape : ${cli.file}` }));
  term.unref();
  return { ok: true };
}

app.on('will-quit', () => { for (const p of logins.values()) chat.killTree(p); });

ipcMain.handle('ai:install', (_e, id) => {
  id = String(id);
  if (!running.has(id)) running.set(id, install(id).finally(() => running.delete(id)));
  return running.get(id);
});
ipcMain.handle('ai:tool', (_e, id) => tool(String(id)));
ipcMain.handle('ai:login', (_e, id) => login(String(id)));
