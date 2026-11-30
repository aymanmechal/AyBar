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
let claudeExe = null;
const NOT_INSTALLED = 'Claude Code n\'est pas installé sur ce PC. Le chat rapide passe par lui (ton abonnement Claude, rien à payer en plus).';
async function findClaude() {
  if (process.platform !== 'win32') return { file: 'claude', PATH: process.env.PATH };
  if (claudeExe && fs.existsSync(claudeExe.file)) return claudeExe;
  const reg = async (key) => {
    const r = await proc.run('reg', ['query', key, '/v', 'Path']);
    const m = /Path\s+REG_(?:EXPAND_)?SZ\s+(.*)/i.exec(r.out || '');
    return m ? expandEnv(m[1].trim()) : '';
  };
  const fresh = [await reg('HKLM\\SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Environment'), await reg('HKCU\\Environment')].filter(Boolean).join(';');
  const home = os.homedir(), env = process.env;
  const known = [path.join(home, '.local', 'bin'), env.APPDATA && path.join(env.APPDATA, 'npm'), path.join(home, 'scoop', 'shims'),
    env.LOCALAPPDATA && path.join(env.LOCALAPPDATA, 'Microsoft', 'WinGet', 'Links'), env.LOCALAPPDATA && path.join(env.LOCALAPPDATA, 'Volta', 'bin'),
    path.join(home, '.bun', 'bin'), env.NVM_SYMLINK];
  const PATH = [...new Set([...fresh.split(';'), ...(env.PATH || '').split(';'), ...known].filter(Boolean))].join(';');
  for (const d of PATH.split(';')) {
    for (const n of ['claude.exe', 'claude.cmd']) {
      const f = path.join(d, n);
      if (fs.existsSync(f)) { claudeExe = { file: f, PATH }; log('claude chat : trouvé', f); return claudeExe; }
    }
  }
  return null;
}
async function claudeChat(id, { dir, text, session, model }) {
  const found = await findClaude();
  if (!found) {
    dock.send('claude:chat', { id, type: 'error', missing: true, text: NOT_INSTALLED });
    dock.send('claude:chat', { id, type: 'end' });
    return;
  }
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => k.toUpperCase() !== 'PATH'));
  env.PATH = found.PATH; // PATH à jour : l'outil npm (claude.cmd) a besoin de node
  if (dir && norm(dir) !== norm(path.join(os.homedir(), '.claude'))) env.CLAUDE_CONFIG_DIR = dir; else delete env.CLAUDE_CONFIG_DIR;
  const cwd = path.join(app.getPath('userData'), 'claude-chat');
  try { fs.mkdirSync(cwd, { recursive: true }); } catch {}
  const m = /^[a-z0-9.-]+$/i.test(model || '') ? model : 'sonnet';
  const args = ['-p', '--output-format', 'stream-json', '--verbose', '--include-partial-messages', '--tools', '""', '--setting-sources', '""',
    '--strict-mcp-config', '--disable-slash-commands', '--model', m, '--system-prompt', `"${CHAT_SYS}"`];
  if (session && /^[0-9a-f-]{36}$/i.test(session)) args.push('--resume', session);
  let proc;
  try { proc = spawn(found.file === 'claude' ? 'claude' : `"${found.file}"`, args, { cwd, env, shell: true, windowsHide: true }); } catch (e) { dock.send('claude:chat', { id, type: 'error', text: 'Claude Code introuvable' }); return; }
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
      dock.send('claude:chat', { id, type: 'error', missing: missing && process.platform === 'win32', text: missing ? NOT_INSTALLED : /login|auth|401/i.test(err) ? 'Compte déconnecté : reconnecte-le dans les Réglages' : 'Réponse impossible, réessaie dans un instant' }); }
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
// installeur officiel de Claude Code, dans une fenêtre PowerShell visible (l'utilisateur suit et se connecte ensuite)
ipcMain.handle('claude:install', () => {
  claudeExe = null;
  const ps = "Write-Host 'Installation de Claude Code...'; irm https://claude.ai/install.ps1 | iex; Write-Host ''; Write-Host 'Fini. Tu peux fermer cette fenetre et reposer ta question dans AyBar.'";
  spawn('cmd.exe', ['/c', 'start', '', 'powershell.exe', '-NoExit', '-EncodedCommand', Buffer.from(ps, 'utf16le').toString('base64')], { detached: true, stdio: 'ignore', windowsHide: true }).on('error', () => {}).unref();
});
ipcMain.handle('claude:chatStop', (_e, id) => { const p = chats.get(String(id)); if (p) proc.run('taskkill', ['/pid', String(p.pid), '/t', '/f']); });

Object.assign(module.exports, { claudeChat });
