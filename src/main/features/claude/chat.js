'use strict';
const { app, ipcMain } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const proc = require('../../core/proc');
const { log } = require('../../core/log');
const { norm } = require('../../core/util');
const dock = require('../../dock/windows');
const accounts = require('./accounts');

// ---------------- Mini chat Claude ----------------
// Passe par la CLI Claude Code (`claude -p`) du compte choisi : abonnement de l'utilisateur, aucun jeton manipulé ici.
// Réponse en flux (stream-json) ; la session est reprise (--resume) pour garder le fil de la discussion.
const chats = new Map(); // id -> processus
const CHAT_SYS = 'Tu es Claude, dans le mini chat de la barre des taches AyBar sous Windows. Reponds de facon concise et directe, dans la langue de l utilisateur. Markdown leger autorise.';
function claudeChat(id, { dir, text, session, model }) {
  const env = { ...process.env };
  if (dir && norm(dir) !== norm(path.join(os.homedir(), '.claude'))) env.CLAUDE_CONFIG_DIR = dir; else delete env.CLAUDE_CONFIG_DIR;
  const cwd = path.join(app.getPath('userData'), 'claude-chat');
  try { fs.mkdirSync(cwd, { recursive: true }); } catch {}
  const m = /^[a-z0-9.-]+$/i.test(model || '') ? model : 'sonnet';
  const args = ['-p', '--output-format', 'stream-json', '--verbose', '--include-partial-messages', '--tools', '""', '--setting-sources', '""',
    '--strict-mcp-config', '--disable-slash-commands', '--model', m, '--system-prompt', `"${CHAT_SYS}"`];
  if (session && /^[0-9a-f-]{36}$/i.test(session)) args.push('--resume', session);
  let proc;
  try { proc = spawn('claude', args, { cwd, env, shell: true, windowsHide: true }); } catch (e) { dock.send('claude:chat', { id, type: 'error', text: 'Claude Code introuvable' }); return; }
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
    if (code && !got) { log('claude chat', code, err.slice(0, 300)); dock.send('claude:chat', { id, type: 'error', text: /not found|n.est pas reconnu|introuvable/i.test(err) ? 'Claude Code introuvable (npm i -g @anthropic-ai/claude-code)' : /login|auth|401/i.test(err) ? 'Compte déconnecté : reconnecte-le' : 'Réponse impossible' }); }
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
ipcMain.handle('claude:chatStop', (_e, id) => { const p = chats.get(String(id)); if (p) proc.run('taskkill', ['/pid', String(p.pid), '/t', '/f']); });

Object.assign(module.exports, { claudeChat });
