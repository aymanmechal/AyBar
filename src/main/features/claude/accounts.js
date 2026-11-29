'use strict';
const { app, shell, net } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const http = require('http');
const { log } = require('../../core/log');
const cfg = require('../../core/config');
const { config } = cfg;
const { norm, renameRetry } = require('../../core/util');
const dock = require('../../dock/windows');

// ---------------- Comptes Claude (connexion OAuth de Claude Code) ----------------
// Chaque compte = un dossier de config Claude Code (CLAUDE_CONFIG_DIR). Le jeton ne quitte jamais ce processus.
const CLIENT_ID = '9d1c250a-e61b-44d9-88ed-5944d1962f5e';
const TOKEN_URLS = ['https://console.anthropic.com/v1/oauth/token', 'https://platform.claude.com/v1/oauth/token'];

function claudeDirs() {
  const found = [];
  const add = (d) => { if (d && !found.some((x) => norm(x) === norm(d))) found.push(path.resolve(d)); };
  add(process.env.CLAUDE_CONFIG_DIR);
  const home = os.homedir();
  add(path.join(home, '.claude'));
  try {
    for (const f of fs.readdirSync(home)) {
      if (/^\.claude[-_.]/i.test(f) && !/\.json/i.test(f) && fs.existsSync(path.join(home, f, '.credentials.json'))) add(path.join(home, f));
    }
  } catch {}
  for (const d of config.claudeDirs || []) add(d);
  const hidden = (config.claudeHidden || []).map(norm);
  const manual = (config.claudeDirs || []).map(norm);
  return found.filter((d) => !hidden.includes(norm(d)) && (manual.includes(norm(d)) || fs.existsSync(path.join(d, '.credentials.json'))));
}

const credFile = (dir) => path.join(dir, '.credentials.json');
function readCred(dir) {
  try { return JSON.parse(fs.readFileSync(credFile(dir), 'utf8')).claudeAiOauth || null; } catch { return null; }
}

// Le fichier appartient à Claude Code : on relit juste avant d'écrire, on ne remplace que claudeAiOauth
// (ses autres clés restent), et l'écriture est atomique (.tmp puis renommage).
// Absent = {} ; illisible (verrouillé, en cours d'écriture) = erreur : on n'écrit rien plutôt que d'effacer ses autres clés
function readCredFile(dir) {
  try { return JSON.parse(fs.readFileSync(credFile(dir), 'utf8')); } catch (e) { if (e.code === 'ENOENT') return {}; throw e; }
}
function writeCredFile(dir, obj) {
  const tmp = credFile(dir) + '.aybar-tmp';
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(tmp, JSON.stringify(obj));
  renameRetry(tmp, credFile(dir));
}

async function refreshToken(dir) {
  const cred = readCredFile(dir).claudeAiOauth;
  if (!cred || !cred.refreshToken) throw new Error('pas de refresh token');
  let lastErr, j;
  for (const url of TOKEN_URLS) {
    try {
      const res = await net.fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'User-Agent': 'AyBar' },
        body: JSON.stringify({ grant_type: 'refresh_token', refresh_token: cred.refreshToken, client_id: CLIENT_ID }),
      });
      const r = await res.json().catch(() => ({}));
      if (!res.ok || !r.access_token) throw new Error(`HTTP ${res.status} ${r.error || ''}`);
      j = r; break; // le serveur a remplacé le refresh token : plus question de réessayer avec l'ancien
    } catch (e) { lastErr = e; }
  }
  if (!j) throw lastErr;
  const fresh = { ...cred, accessToken: j.access_token, refreshToken: j.refresh_token || cred.refreshToken, expiresAt: Date.now() + (j.expires_in || 3600) * 1000 };
  try {
    // Claude Code a pu rafraîchir le jeton pendant la requête : on garde le sien (le nôtre serait refusé ensuite)
    const now = readCredFile(dir);
    if (now.claudeAiOauth && now.claudeAiOauth.refreshToken !== cred.refreshToken) { log('claude : jeton déjà rafraîchi par Claude Code', dir); return now.claudeAiOauth; }
    now.claudeAiOauth = fresh;
    writeCredFile(dir, now); // Claude Code relit ce fichier et profite du nouveau jeton
    log('claude : jeton rafraîchi pour', dir);
  } catch (e) { log('claude : nouveau jeton non enregistré (fichier verrouillé ?)', dir, e.message); }
  return fresh;
}

const profileCache = new Map(); // dir -> { at, data }
async function apiGet(token, p) {
  const res = await net.fetch('https://api.anthropic.com' + p, {
    headers: { Authorization: 'Bearer ' + token, 'anthropic-beta': 'oauth-2025-04-20', 'User-Agent': 'AyBar' },
  });
  if (res.status === 401) { const e = new Error('401'); e.status = 401; throw e; }
  if (res.status === 429) { const e = new Error('429'); e.status = 429; e.retryAfter = (Number(res.headers.get('retry-after')) || 0) * 1000; throw e; }
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return res.json();
}

function planLabel(cred, prof) {
  const tier = (prof && prof.organization && prof.organization.rate_limit_tier) || cred.rateLimitTier || '';
  const m = /max_(\d+)x/i.exec(tier);
  const sub = (cred.subscriptionType || '').toLowerCase();
  if (m) return `Max ${m[1]}x`;
  const acc = prof && prof.account;
  if (!cred.subscriptionType && acc) { if (acc.has_claude_max) return 'Max'; if (acc.has_claude_pro) return 'Pro'; }
  return { pro: 'Pro', max: 'Max', team: 'Team', enterprise: 'Enterprise', free: 'Free' }[sub] || sub || '';
}

async function accountUsage(dir) {
  const base = { dir, name: (config.claudeNames || {})[dir] || '' };
  let cred = readCred(dir);
  if (!cred || !cred.accessToken) return { ...base, error: 'nocreds' };
  if (cred.expiresAt && cred.expiresAt < Date.now() + 60e3) {
    try { cred = await refreshToken(dir); } catch (e) { log('claude refresh', dir, e.message); return { ...base, error: 'expired', plan: planLabel(cred) }; }
  }
  const run = async (c) => {
    let prof = profileCache.get(dir);
    if (!prof || Date.now() - prof.at > 6 * 3600e3) {
      try { prof = { at: Date.now(), data: await apiGet(c.accessToken, '/api/oauth/profile') }; profileCache.set(dir, prof); } catch (e) { if (e.status === 401) throw e; }
    }
    const j = await apiGet(c.accessToken, '/api/oauth/usage');
    const lim = (o) => (o && typeof o.utilization === 'number' ? { pct: Math.round(o.utilization), resetsAt: o.resets_at ? Date.parse(o.resets_at) : null } : null);
    const p = prof && prof.data;
    return {
      ...base,
      email: (p && p.account && p.account.email) || '',
      displayName: (p && p.account && (p.account.display_name || p.account.full_name)) || '',
      plan: planLabel(c, p),
      subscribedAt: p && p.organization && p.organization.subscription_created_at ? Date.parse(p.organization.subscription_created_at) : null,
      session: lim(j.five_hour),
      weekly: lim(j.seven_day),
      opus: lim(j.seven_day_opus),
      sonnet: lim(j.seven_day_sonnet),
      extra: j.extra_usage && j.extra_usage.is_enabled ? { pct: j.extra_usage.utilization, used: j.extra_usage.used_credits, limit: j.extra_usage.monthly_limit, currency: j.extra_usage.currency } : null,
    };
  };
  try {
    return await run(cred);
  } catch (e) {
    if (e.status === 401) {
      try { return await run(await refreshToken(dir)); } catch (e2) { log('claude', dir, e2.message); return { ...base, error: 'expired', plan: planLabel(cred) }; }
    }
    if (e.status === 429) return { ...base, error: 'ratelimit', retryAfter: e.retryAfter };
    log('claude usage', dir, e.message);
    return { ...base, error: 'network', plan: planLabel(cred) };
  }
}

// Anthropic limite la fréquence de cet appel : on interroge toutes les 3 min au plus,
// et on recule (Retry-After ou 5 → 30 min) en cas de HTTP 429, en gardant les dernières valeurs.
const claudeCacheFile = () => path.join(app.getPath('userData'), 'claude-cache.json');
let claudeCache = null;
function loadClaudeCache() {
  // dernières valeurs connues (sans jeton) : affichées au démarrage même si Anthropic refuse l'appel
  try { const c = JSON.parse(fs.readFileSync(claudeCacheFile(), 'utf8')); claudeCache = { accounts: c.accounts.map((a) => ({ ...a, stale: true })), at: 0 }; } catch {}
}
let claudeLoading = null;
const CLAUDE_TTL = 3 * 60e3;
const backoff = new Map(); // dir -> { until, step }
async function claudeUsage(force = false) {
  if (claudeCache && Date.now() - claudeCache.at < (force ? 20e3 : CLAUDE_TTL)) return claudeCache;
  if (claudeLoading) return claudeLoading;
  claudeLoading = (async () => {
    const dirs = claudeDirs();
    const prev = new Map(((claudeCache && claudeCache.accounts) || []).map((a) => [a.dir, a]));
    const accounts = await Promise.all(dirs.map(async (d) => {
      const old = prev.get(d);
      const b = backoff.get(d);
      if (b && Date.now() < b.until && old) return old.session ? { ...old, stale: true } : { ...old, retryAt: b.until };
      const r = await accountUsage(d);
      if (r.error === 'ratelimit') {
        const step = Math.min(((b && b.step) || 2.5) * 2, 30);
        backoff.set(d, { until: Date.now() + (r.retryAfter || step * 60e3), step });
        log('claude : limité par Anthropic, nouvel essai dans', Math.round((r.retryAfter || step * 60e3) / 60e3), 'min');
        return old && old.session ? { ...old, stale: true } : { ...r, retryAt: Date.now() + (r.retryAfter || step * 60e3) };
      }
      backoff.delete(d);
      if (r.error === 'network' && old && old.session) return { ...old, stale: true };
      return r;
    }));
    claudeCache = { accounts, at: Date.now() };
    if (accounts.some((a) => a.session && !a.stale)) { try { fs.writeFileSync(claudeCacheFile(), JSON.stringify({ accounts })); } catch {} }
    return claudeCache;
  })().finally(() => { claudeLoading = null; });
  return claudeLoading;
}
// Connexion d'un compte Claude directement depuis AyBar (OAuth PKCE de Claude Code, retour sur localhost).
// Le navigateur s'ouvre sur claude.ai ; le jeton obtenu est écrit dans <dir>/.credentials.json.
const SCOPES = 'user:profile user:inference user:sessions:claude_code user:mcp_servers user:file_upload user:plugins';
let loginPending = null;
function openClaudeLogin(dir) {
  if (loginPending) { loginPending.replaced = true; try { loginPending.close(); } catch {} loginPending = null; }
  fs.mkdirSync(dir, { recursive: true });
  const b64u = (b) => b.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const verifier = b64u(crypto.randomBytes(32));
  const challenge = b64u(crypto.createHash('sha256').update(verifier).digest());
  const state = b64u(crypto.randomBytes(24));
  return new Promise((resolve) => {
    const page = (ok, msg) => `<!doctype html><meta charset="utf-8"><title>AyBar</title><body style="font:15px system-ui;background:#111;color:#eee;display:grid;place-items:center;height:100vh;margin:0"><div style="text-align:center"><div style="font-size:42px">${ok ? '✓' : '✕'}</div><h2>${msg}</h2><p style="opacity:.6">Tu peux fermer cet onglet.</p></div>`;
    const srv = http.createServer(async (req, res) => {
      const u = new URL(req.url, 'http://localhost');
      if (u.pathname !== '/callback') { res.writeHead(404); return res.end(); }
      const code = u.searchParams.get('code');
      if (!code || u.searchParams.get('state') !== state) { res.writeHead(400, { 'Content-Type': 'text/html' }); res.end(page(false, 'Connexion annulée')); return finish(false); }
      try {
        let j = null, lastErr;
        for (const url of TOKEN_URLS) {
          try {
            const r = await net.fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'User-Agent': 'AyBar' },
              body: JSON.stringify({ grant_type: 'authorization_code', code, state, client_id: CLIENT_ID, redirect_uri: redirect, code_verifier: verifier }) });
            const k = await r.json().catch(() => ({}));
            if (!r.ok || !k.access_token) throw new Error(`HTTP ${r.status} ${k.error || ''} ${k.error_description || ''}`);
            j = k; break;
          } catch (e) { lastErr = e; }
        }
        if (!j) throw lastErr;
        const cred = { ...readCredFile(dir), claudeAiOauth: { accessToken: j.access_token, refreshToken: j.refresh_token, expiresAt: Date.now() + (j.expires_in || 3600) * 1000,
          scopes: (j.scope || SCOPES).split(' '), subscriptionType: null } };
        writeCredFile(dir, cred);
        log('claude : compte connecté dans', dir);
        res.writeHead(200, { 'Content-Type': 'text/html' }); res.end(page(true, 'Compte Claude connecté à AyBar'));
        finish(true);
      } catch (e) {
        log('claude login', e.message);
        res.writeHead(500, { 'Content-Type': 'text/html' }); res.end(page(false, 'Échec de la connexion'));
        finish(false);
      }
    });
    let redirect = '';
    const timer = setTimeout(() => finish(false), 5 * 60e3);
    function finish(ok) {
      clearTimeout(timer);
      setTimeout(() => { try { srv.close(); } catch {} }, 500);
      if (srv.replaced) return resolve(false); // remplacée par une nouvelle connexion : pas de fausse « annulée »
      if (loginPending === srv) loginPending = null;
      if (ok) { backoff.delete(dir); profileCache.delete(dir); claudeCache = null; setTimeout(() => claudeUsage(true).then((d) => dock.send('claude', d)).catch(() => {}), 300); }
      dock.send('claude:login', { dir, ok });
      resolve(ok);
    }
    loginPending = srv;
    srv.listen(0, '127.0.0.1', () => {
      redirect = `http://localhost:${srv.address().port}/callback`;
      const q = new URLSearchParams({ code: 'true', client_id: CLIENT_ID, response_type: 'code', redirect_uri: redirect, scope: SCOPES,
        code_challenge: challenge, code_challenge_method: 'S256', state });
      shell.openExternal('https://claude.ai/oauth/authorize?' + q.toString());
    });
  });
}

const getCache = () => claudeCache;
function resetCache() { claudeCache = null; }

Object.assign(module.exports, { claudeDirs, claudeUsage, loadClaudeCache, openClaudeLogin, getCache, resetCache });
