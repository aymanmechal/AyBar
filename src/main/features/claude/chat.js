'use strict';
const { app, ipcMain } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const proc = require('../../core/proc');
const { log } = require('../../core/log');
const { norm, expandEnv } = require('../../core/util');
const dock = require('../../dock/windows');
const accounts = require('./accounts');

// ---------------- Mini chat Claude ----------------
// Passe par la CLI Claude Code (`claude -p`) du compte choisi : abonnement de l'utilisateur, aucun jeton manipulé ici.
// Réponse en flux (stream-json) ; la session est reprise (--resume) pour garder le fil de la discussion.
const chats = new Map(); // id -> processus
const CHAT_SYS = 'Tu es Claude, dans le mini chat de la barre des taches AyBar sous Windows. Reponds de facon concise et directe, dans la langue de l utilisateur. Markdown leger autorise.';
// AyBar tourne en continu : son PATH date de son lancement. Claude Code installé après (ou par l'installeur
// officiel dans ~\.local\bin) serait « introuvable ». On relit le PATH à jour dans le registre, plus les dossiers connus.
// Sert aussi aux autres outils en ligne de commande (Codex pour « Mettre au clair » des notes).
const found = new Map(); // nom -> { file, PATH }
// Outils installés par AyBar (voir features/ai/install.js), sans droits admin : Node portable et préfixe npm
// dans le dossier de données. Cherchés en premier : Node portable en tête du PATH des outils lancés.
const toolsDir = () => path.join(app.getPath('userData'), 'outils');
const WIN = process.platform === 'win32';
const nodeBin = () => (WIN ? path.join(toolsDir(), 'node') : path.join(toolsDir(), 'node', 'bin'));
const npmPrefix = () => path.join(toolsDir(), 'npm');
const npmBin = () => (WIN ? npmPrefix() : path.join(npmPrefix(), 'bin'));
const npmRoot = () => (WIN ? path.join(npmPrefix(), 'node_modules') : path.join(npmPrefix(), 'lib', 'node_modules'));
const NOT_INSTALLED = 'Claude Code n\'est pas installé sur ce PC. Le chat rapide passe par lui (ton abonnement Claude, rien à payer en plus).';
async function findCli(name) {
  const hit = found.get(name);
  if (hit && fs.existsSync(hit.file)) return hit;
  const home = os.homedir(), env = process.env;
  let dirs, exts;
  if (process.platform === 'win32') {
    const reg = async (key) => {
      const r = await proc.run('reg', ['query', key, '/v', 'Path']);
      const m = /Path\s+REG_(?:EXPAND_)?SZ\s+(.*)/i.exec(r.out || '');
      return m ? expandEnv(m[1].trim()) : '';
    };
    const fresh = [await reg('HKLM\\SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Environment'), await reg('HKCU\\Environment')].filter(Boolean).join(';');
    const known = [path.join(home, '.local', 'bin'), env.APPDATA && path.join(env.APPDATA, 'npm'), path.join(home, 'scoop', 'shims'),
      env.LOCALAPPDATA && path.join(env.LOCALAPPDATA, 'Microsoft', 'WinGet', 'Links'), env.LOCALAPPDATA && path.join(env.LOCALAPPDATA, 'Volta', 'bin'),
      path.join(home, '.bun', 'bin'), env.NVM_SYMLINK];
    dirs = [...new Set([nodeBin(), npmBin(), ...fresh.split(';'), ...(env.PATH || '').split(';'), ...known].filter(Boolean))];
    exts = ['.exe', '.cmd'];
  } else {
    dirs = [...new Set([nodeBin(), npmBin(), ...(env.PATH || '').split(':'), path.join(home, '.local', 'bin')].filter(Boolean))];
    exts = [''];
  }
  const PATH = dirs.join(path.delimiter);
  for (const d of dirs) {
    for (const x of exts) {
      const f = path.join(d, name + x);
      if (fs.existsSync(f)) { found.set(name, { file: f, PATH }); log('outil trouvé', f); return found.get(name); }
    }
  }
  return null;
}
// Environnement d'un outil trouvé par findCli : PATH à jour (l'outil npm, ex. claude.cmd, a besoin de node)
function cliEnv(cli) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => k.toUpperCase() !== 'PATH'));
  env.PATH = cli.PATH;
  return env;
}
// Compte Claude choisi : dossier de config Claude Code (celui par défaut, ~/.claude, n'a pas besoin de CLAUDE_CONFIG_DIR)
function claudeEnv(cli, dir) {
  const env = cliEnv(cli);
  if (dir && norm(dir) !== norm(path.join(os.homedir(), '.claude'))) env.CLAUDE_CONFIG_DIR = dir; else delete env.CLAUDE_CONFIG_DIR;
  return env;
}
// Lancement par le shell (claude.cmd, codex.cmd sont des scripts) : une seule ligne de commande, arguments déjà entre guillemets
// Hors Windows : groupe de processus à part, pour pouvoir arrêter le shell et l'outil ensemble (killTree)
const spawnCli = (cli, args, opts) => spawn([`"${cli.file}"`, ...args].join(' '), { shell: true, windowsHide: true, detached: process.platform !== 'win32', ...opts });
// Arrêt d'un outil lancé par spawnCli : tout l'arbre (cmd.exe puis l'outil) sous Windows
function killTree(p) {
  if (process.platform === 'win32') proc.run('taskkill', ['/pid', String(p.pid), '/t', '/f']);
  else try { process.kill(-p.pid); } catch {}
}

async function claudeChat(id, { dir, text, session, model }) {
  const cli = await findCli('claude');
  if (!cli) {
    dock.send('claude:chat', { id, type: 'error', missing: true, text: NOT_INSTALLED });
    dock.send('claude:chat', { id, type: 'end' });
    return;
  }
  const env = claudeEnv(cli, dir);
  const cwd = path.join(app.getPath('userData'), 'claude-chat');
  try { fs.mkdirSync(cwd, { recursive: true }); } catch {}
  const m = /^[a-z0-9.-]+$/i.test(model || '') ? model : 'sonnet';
  const args = ['-p', '--output-format', 'stream-json', '--verbose', '--include-partial-messages', '--tools', '""', '--setting-sources', '""',
    '--strict-mcp-config', '--disable-slash-commands', '--model', m, '--system-prompt', `"${CHAT_SYS}"`];
  if (session && /^[0-9a-f-]{36}$/i.test(session)) args.push('--resume', session);
  let proc;
  try { proc = spawnCli(cli, args, { cwd, env }); } catch (e) { dock.send('claude:chat', { id, type: 'error', text: 'Claude Code introuvable' }); return; }
  chats.set(id, proc);
  let buf = '', err = '', got = false;
  proc.stdout.setEncoding('utf8');
  proc.stdout.on('data', (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i); buf = buf.slice(i + 1);
      let j; try { j = JSON.parse(line); } catch { continue; }
      if (j.type === 'system' && j.subtype === 'init') dock.send('claude:chat', { id, type: 'session', session: j.session_id, model: j.model });
      else if (j.type === 'stream_event' && j.event && j.event.type === 'content_block_delta' && j.event.delta && j.event.delta.type === 'text_delta') { got = true; dock.send('claude:chat', { id, type: 'delta', text: j.event.delta.text }); }
      else if (j.type === 'rate_limit_event' && j.rate_limit_info) chatLimits(dir, j.rate_limit_info);
      else if (j.type === 'result') dock.send('claude:chat', { id, type: j.is_error ? 'error' : 'done', session: j.session_id, text: j.is_error ? String(j.result || 'Erreur') : '' });
    }
  });
  proc.stderr.on('data', (d) => { err += d; });
  proc.on('close', (code) => {
    chats.delete(id);
    if (code && !got) { log('claude chat', code, err.slice(0, 300)); const missing = /not found|n.est pas reconnu|introuvable/i.test(err);
      dock.send('claude:chat', { id, type: 'error', missing, text: missing ? NOT_INSTALLED : /login|auth|401/i.test(err) ? 'Compte déconnecté : reconnecte-le dans les Réglages' : 'Réponse impossible, réessaie dans un instant' }); }
    dock.send('claude:chat', { id, type: 'end' });
  });
  proc.stdin.end(String(text || ''), 'utf8');
}
// Les réponses de Claude Code donnent l'état des limites en direct : on met à jour le compte sans appel réseau de plus
function chatLimits(dir, info) {
  const claudeCache = accounts.getCache();
  const w = info.unifiedWindows; if (!w || !claudeCache) return;
  const a = claudeCache.accounts.find((x) => norm(x.dir) === norm(dir)); if (!a || !a.session) return;
  const lim = (o, old) => (o && typeof o.utilization === 'number' ? { pct: Math.round(o.utilization * 100), resetsAt: o.resetsAt ? o.resetsAt * 1000 : old && old.resetsAt } : old);
  a.session = lim(w.five_hour, a.session); a.weekly = lim(w.seven_day, a.weekly); a.stale = false;
  dock.send('claude', claudeCache);
}
ipcMain.handle('claude:chat', (_e, id, o) => claudeChat(String(id), o || {}));
ipcMain.handle('claude:chatStop', (_e, id) => { const p = chats.get(String(id)); if (p) killTree(p); });

Object.assign(module.exports, { claudeChat, chatLimits, findCli, cliEnv, claudeEnv, spawnCli, killTree, toolsDir, nodeBin, npmPrefix, npmRoot });
