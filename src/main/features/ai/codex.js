'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');

// ChatGPT via Codex CLI : Codex écrit les limites de l'abonnement (fenêtre de 5 h et semaine) dans ses journaux
// de session (~/.codex/sessions/AAAA/MM/JJ/rollout-*.jsonl, événements « token_count »). On lit le dernier relevé :
// pas de réseau, pas de jeton. Une fenêtre dont l'heure de retour est passée repart à 0 %.
const codexHome = () => process.env.CODEX_HOME || path.join(os.homedir(), '.codex');

async function subdirs(d) {
  const l = await fs.promises.readdir(d, { withFileTypes: true }).catch(() => []);
  return l.filter((e) => e.isDirectory()).map((e) => path.join(d, e.name)).sort().reverse();
}
// Journaux des 3 derniers jours d'utilisation, du plus récent au plus ancien
async function recentRollouts() {
  const days = [];
  for (const y of await subdirs(path.join(codexHome(), 'sessions'))) {
    for (const m of await subdirs(y)) {
      for (const d of await subdirs(m)) { days.push(d); if (days.length >= 3) break; }
      if (days.length >= 3) break;
    }
    if (days.length >= 3) break;
  }
  const files = [];
  for (const d of days) {
    for (const f of await fs.promises.readdir(d).catch(() => [])) {
      if (!/^rollout-.*\.jsonl$/.test(f)) continue;
      const p = path.join(d, f);
      const st = await fs.promises.stat(p).catch(() => null);
      if (st) files.push({ p, t: st.mtimeMs, size: st.size });
    }
  }
  return files.sort((a, b) => b.t - a.t);
}
// Dernier relevé de limites d'un journal (seule la fin du fichier est lue)
async function lastLimits(f) {
  const len = Math.min(f.size, 1 << 20);
  const fh = await fs.promises.open(f.p, 'r');
  try {
    const buf = Buffer.alloc(len);
    await fh.read(buf, 0, len, f.size - len);
    const lines = buf.toString('utf8').split('\n');
    for (let i = lines.length - 1; i >= 0; i--) {
      if (!lines[i].includes('"rate_limits"')) continue;
      try {
        const j = JSON.parse(lines[i]);
        const rl = j.payload && j.payload.rate_limits;
        if (rl && (rl.primary || rl.secondary)) return { rl, at: Date.parse(j.timestamp) || f.t };
      } catch {}
    }
  } finally { await fh.close(); }
  return null;
}
function windowOf(w, at) {
  if (!w || typeof w.used_percent !== 'number') return null;
  let resetsAt = null;
  if (typeof w.resets_at === 'number') resetsAt = w.resets_at < 1e12 ? w.resets_at * 1000 : w.resets_at;
  else if (typeof w.resets_at === 'string') resetsAt = Date.parse(w.resets_at) || null;
  else if (typeof w.resets_in_seconds === 'number') resetsAt = at + w.resets_in_seconds * 1000;
  const over = resetsAt && resetsAt < Date.now();
  const minutes = w.window_minutes || 0;
  // nom d'après la durée de la fenêtre (5 h = session, 7 jours = semaine)
  const name = !minutes ? null : minutes <= 600 ? 'Session' : minutes >= 9000 ? 'Semaine' : `${Math.round(minutes / 1440)} jours`;
  return { name, pct: over ? 0 : Math.round(w.used_percent), resetsAt: over ? null : resetsAt, win: minutes * 60e3 };
}
// Formule et adresse : dans le jeton d'identité de auth.json (lu localement, jamais envoyé)
function account() {
  try {
    const a = JSON.parse(fs.readFileSync(path.join(codexHome(), 'auth.json'), 'utf8'));
    const id = a.tokens && a.tokens.id_token;
    if (!id) return { signedIn: !!a.OPENAI_API_KEY, apiKey: !!a.OPENAI_API_KEY };
    const claims = JSON.parse(Buffer.from(id.split('.')[1], 'base64url').toString('utf8'));
    const auth = claims['https://api.openai.com/auth'] || {};
    return { signedIn: true, email: claims.email || '', plan: auth.chatgpt_plan_type || '' };
  } catch { return { signedIn: false }; }
}

async function limits() {
  const out = { id: 'codex', installed: fs.existsSync(codexHome()), limits: [], ...account() };
  for (const f of (await recentRollouts()).slice(0, 8)) {
    const r = await lastLimits(f).catch(() => null);
    if (!r) continue;
    out.at = r.at;
    out.limits = [[windowOf(r.rl.primary, r.at), 'Session'], [windowOf(r.rl.secondary, r.at), 'Semaine']]
      .filter(([l]) => l).map(([l, def]) => ({ ...l, name: l.name || def }));
    if (r.rl.plan_type && !out.plan) out.plan = r.rl.plan_type;
    break;
  }
  return out;
}


Object.assign(module.exports, { limits });
