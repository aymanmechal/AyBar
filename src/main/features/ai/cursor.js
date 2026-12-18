'use strict';
const { app, net } = require('electron');
const fs = require('fs');
const path = require('path');

// Cursor : l'app garde sa session dans sa base locale (state.vscdb, clé cursorAuth/accessToken).
// Avec ce jeton, cursor.com donne l'usage du forfait sur le mois de facturation. Lecture seule, jamais modifié.
const dbPath = () => process.env.CURSOR_STATE_DB || path.join(app.getPath('appData'), 'Cursor', 'User', 'globalStorage', 'state.vscdb');
const jwt = (t) => JSON.parse(Buffer.from(t.split('.')[1], 'base64url').toString('utf8'));

function readToken(file) {
  const { DatabaseSync } = require('node:sqlite');
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    const row = db.prepare("SELECT value FROM ItemTable WHERE key = 'cursorAuth/accessToken'").get();
    const v = row && row.value;
    return v == null ? '' : (typeof v === 'string' ? v : Buffer.from(v).toString('utf8')).replace(/\0/g, '').trim();
  } finally { db.close(); }
}

async function api(cookie, p) {
  const res = await net.fetch('https://cursor.com' + p, { headers: { Cookie: cookie, Accept: 'application/json', 'User-Agent': 'AyBar' } });
  if (res.status === 401 || res.status === 403) throw Object.assign(new Error('Session Cursor expirée : ouvre Cursor pour te reconnecter'), { auth: true });
  if (!res.ok) throw new Error(`cursor.com : erreur ${res.status}`);
  return res.json();
}

async function limits() {
  const file = dbPath();
  const out = { id: 'cursor', installed: fs.existsSync(file), signedIn: false, limits: [] };
  if (!out.installed) return out;
  let token;
  try { token = readToken(file); } catch (e) { return { ...out, error: 'Base de Cursor illisible : ' + e.message }; }
  if (!token) return out;
  if (token.startsWith('cursor-safe-storage:')) return { ...out, signedIn: true, error: 'Session de Cursor chiffrée : lecture impossible pour l\'instant' };
  let claims;
  try { claims = jwt(token); } catch { return { ...out, error: 'Session de Cursor illisible' }; }
  out.signedIn = true;
  if (claims.exp && claims.exp * 1000 < Date.now() + 60e3) return { ...out, error: 'Session Cursor expirée : ouvre Cursor pour te reconnecter' };
  const user = String(claims.sub || '').split('|').pop();
  const cookie = `WorkosCursorSessionToken=${user}%3A%3A${token}`;
  try {
    const [s, me] = await Promise.all([api(cookie, '/api/usage-summary'), api(cookie, '/api/auth/me').catch(() => ({}))]);
    out.email = me.email || '';
    out.plan = s.membershipType || '';
    const u = s.individualUsage || {};
    const pl = u.plan || u.overall || (s.teamUsage && s.teamUsage.pooled) || {};
    const pct = typeof (u.plan && u.plan.totalPercentUsed) === 'number' ? u.plan.totalPercentUsed
      : pl.limit > 0 ? (pl.used / pl.limit) * 100 : 0;
    const end = Date.parse(s.billingCycleEnd) || null;
    const start = Date.parse(s.billingCycleStart) || (end && new Date(end).setMonth(new Date(end).getMonth() - 1));
    out.limits.push({ name: 'Mois', pct: Math.round(Math.min(100, pct)), resetsAt: end && end > Date.now() ? end : null, win: end - start,
      used: pl.limit > 0 ? `${(pl.used / 100).toFixed(2)} $ / ${(pl.limit / 100).toFixed(2)} $` : '' });
    if (u.onDemand && u.onDemand.used > 0) out.extra = `À la demande : ${(u.onDemand.used / 100).toFixed(2)} $` + (u.onDemand.limit ? ` / ${(u.onDemand.limit / 100).toFixed(2)} $` : '');
    out.at = Date.now();
  } catch (e) { out.error = e.message; }
  return out;
}

Object.assign(module.exports, { limits });
