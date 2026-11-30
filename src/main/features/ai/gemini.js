'use strict';
const { net } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');
const chat = require('../claude/chat');

// Gemini via Gemini CLI : avec la connexion Google de la CLI (~/.gemini/oauth_creds.json), Google donne
// la part restante du quota du jour par modèle (Pro, Flash). Le fichier de la CLI n'est jamais modifié :
// un jeton rafraîchi reste en mémoire.
// Depuis juin 2026, Google refuse les comptes personnels (gratuit, AI Pro, Ultra) dans Gemini CLI.
const home = () => process.env.GEMINI_CLI_HOME || os.homedir();
const credFile = () => path.join(home(), '.gemini', 'oauth_creds.json');
const CA = 'https://cloudcode-pa.googleapis.com/v1internal:';
let fresh = null; // { token, exp } jeton rafraîchi par AyBar

// Identifiant OAuth public de Gemini CLI : lu dans la CLI installée (npm global, ou celle installée par AyBar)
function oauthClient() {
  if (process.env.GEMINI_OAUTH_CLIENT_ID) return { id: process.env.GEMINI_OAUTH_CLIENT_ID, secret: process.env.GEMINI_OAUTH_CLIENT_SECRET || '' };
  const roots = [chat.npmRoot(), process.env.APPDATA && path.join(process.env.APPDATA, 'npm', 'node_modules'), '/usr/local/lib/node_modules', '/usr/lib/node_modules',
    path.join(os.homedir(), '.npm-global', 'lib', 'node_modules')].filter(Boolean);
  const jsIn = (d) => (fs.existsSync(d) ? fs.readdirSync(d).filter((f) => f.endsWith('.js')).map((f) => path.join(d, f)) : []);
  for (const r of roots) {
    const cli = path.join(r, '@google', 'gemini-cli');
    const files = [path.join(cli, 'node_modules', '@google', 'gemini-cli-core', 'dist', 'src', 'code_assist', 'oauth2.js'),
      path.join(r, '@google', 'gemini-cli-core', 'dist', 'src', 'code_assist', 'oauth2.js'), ...jsIn(path.join(cli, 'bundle'))];
    for (const f of files.filter((p) => fs.existsSync(p))) {
      const t = fs.readFileSync(f, 'utf8');
      const id = /OAUTH_CLIENT_ID\s*=\s*['"]([\w.-]+)['"]/.exec(t), secret = /OAUTH_CLIENT_SECRET\s*=\s*['"]([\w-]+)['"]/.exec(t);
      if (id && secret) return { id: id[1], secret: secret[1] };
    }
  }
  return null;
}
let client; // lu une seule fois (la CLI peut faire plusieurs dizaines de fichiers)
function safeClient() { if (client === undefined) { try { client = oauthClient(); } catch { client = null; } } return client; }

async function token(c) {
  if (c.access_token && (c.expiry_date || 0) > Date.now() + 60e3) return c.access_token;
  if (fresh && fresh.exp > Date.now() + 60e3) return fresh.token;
  const cl = safeClient();
  if (!c.refresh_token || !cl) throw new Error('Connexion expirée : lance Gemini CLI une fois pour la rafraîchir');
  const res = await net.fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: cl.id, client_secret: cl.secret, refresh_token: c.refresh_token, grant_type: 'refresh_token' }).toString(),
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || !j.access_token) throw new Error('Connexion expirée : lance Gemini CLI une fois pour la rafraîchir');
  fresh = { token: j.access_token, exp: Date.now() + (j.expires_in || 3600) * 1000 };
  return fresh.token;
}
async function post(tok, method, body) {
  const res = await net.fetch(CA + method, { method: 'POST', headers: { Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json', 'User-Agent': 'AyBar' }, body: JSON.stringify(body) });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(`Google : erreur ${res.status}`), { status: res.status });
  return j;
}

const PERSONAL = 'Google ne prend plus en charge les comptes personnels dans Gemini CLI (depuis juin 2026)';
async function limits() {
  const out = { id: 'gemini', installed: fs.existsSync(path.join(home(), '.gemini')), signedIn: false, limits: [] };
  let c;
  try { c = JSON.parse(fs.readFileSync(credFile(), 'utf8')); } catch { return out; }
  out.signedIn = true;
  try { const id = JSON.parse(Buffer.from(c.id_token.split('.')[1], 'base64url').toString('utf8')); out.email = id.email || ''; } catch {}
  try {
    const tok = await token(c);
    const ca = await post(tok, 'loadCodeAssist', { metadata: { ideType: 'GEMINI_CLI', pluginType: 'GEMINI' } });
    const blocked = !ca.currentTier && (ca.ineligibleTiers || []).some((t) => t.reasonCode === 'UNSUPPORTED_CLIENT');
    out.plan = (ca.paidTier && ca.paidTier.name) || ({ 'standard-tier': 'Standard', 'free-tier': 'Gratuit', 'legacy-tier': 'Ancien' })[ca.currentTier && ca.currentTier.id] || '';
    const p = ca.cloudaicompanionProject;
    const project = typeof p === 'string' ? p : p && (p.id || p.projectId);
    let q;
    try { q = await post(tok, 'retrieveUserQuota', project ? { project } : {}); } catch (e) { throw blocked && e.status === 403 ? new Error(PERSONAL) : e; }
    // par famille de modèles : la part restante la plus faible
    const fam = {};
    for (const b of q.buckets || []) {
      if (typeof b.remainingFraction !== 'number' || !b.modelId) continue;
      const m = b.modelId.toLowerCase();
      const k = m.includes('pro') ? 'Pro' : m.includes('flash-lite') ? 'Flash Lite' : m.includes('flash') ? 'Flash' : null;
      if (!k) continue;
      const used = Math.round((1 - b.remainingFraction) * 100);
      if (!fam[k] || used > fam[k].pct) fam[k] = { name: k, pct: used, resetsAt: Date.parse(b.resetTime) || null };
    }
    out.limits = ['Pro', 'Flash', 'Flash Lite'].map((k) => fam[k]).filter(Boolean).slice(0, 2);
    if (!out.limits.length && blocked) out.error = PERSONAL;
    out.at = Date.now();
  } catch (e) { out.error = e.message; }
  return out;
}

Object.assign(module.exports, { limits });
