'use strict';
// Foot : équipes suivies (config.footTeams), lues sur ESPN sans compte (espn.js). Cache disque (foot-cache.json) :
// le dernier état reste affiché hors ligne. Réseau : une lecture par équipe toutes les 10 min au plus, le direct toutes
// les 60 s pendant un match. Rappels, « But ! » et score final : notification Windows + bulle du dock principal.
// Anti-spoil (par équipe ou pour toutes) : pas d'alerte « But ! » ni de score final, matchs de l'agenda sans score.
// Les matchs des équipes « dans l'agenda » sont lus par features/calendar comme un calendrier en lecture seule.
const path = require('path');
const { app, ipcMain, net, Notification } = require('electron');
const { log } = require('../../core/log');
const cfg = require('../../core/config');
const { config } = cfg;
const timers = require('../../core/timers');
const paths = require('../../core/paths');
const { writeJson, readJson } = require('../../core/util');
const dock = require('../../dock/windows');
const lueur = require('../lueur');
const espn = require('./espn');

const MIN = 60e3;
const EVERY = 10 * MIN;            // calendrier d'une équipe (et nouvel essai après un échec)
const RESULTS_EVERY = 6 * 60 * MIN; // résultats et classement : sinon relus seulement après un match
const LIVE_SPAN = 3 * 60 * MIN;    // après le coup d'envoi, le direct est suivi jusqu'au score final (au plus 3 h)
const MATCH_LEN = 105 * MIN;       // durée d'un match dans l'agenda

const teams = () => config.footTeams || [];
const noSpoil = (t) => !!(config.footNoSpoil || t.nospoil); // anti-spoil : ni score ni résultat hors du clic « Voir le score »
const cacheFile = () => path.join(app.getPath('userData'), 'foot-cache.json');
let cache = null; // { teams: { id: { fixtures, results, table, tried, at, resultsAt } }, logos: { id: data URL } }
const load = () => { if (!cache) cache = { teams: {}, logos: {}, ...readJson(cacheFile()) }; return cache; };
const save = () => { try { writeJson(cacheFile(), cache); } catch (e) { log('foot : cache', e.message); } };
let problem = null;  // { offline, text, at } : dernière lecture ratée
let busy = false; // un cycle à la fois

function reason(e) {
  if (e.status) return { offline: false, text: `ESPN répond « erreur ${e.status} »` };
  const m = String(e && e.message);
  if (/INTERNET_DISCONNECTED|NETWORK_CHANGED|ADDRESS_UNREACHABLE|NAME_NOT_RESOLVED|CONNECTION_(REFUSED|RESET|CLOSED)|TIMED_OUT|TimeoutError|aborted|ENOTFOUND|ECONNREFUSED/i.test(m)) return { offline: true, text: 'Hors ligne' };
  return { offline: false, text: 'Lecture impossible (' + m.replace(/net::/g, '').slice(0, 60) + ')' };
}
async function getJson(u) {
  const res = await net.fetch(u, { headers: { 'User-Agent': 'AyBar' }, signal: AbortSignal.timeout(20e3) });
  if (!res.ok) throw Object.assign(new Error('HTTP ' + res.status), { status: res.status });
  return res.json();
}
// lecture qui note la panne (une ligne de journal quand elle apparaît ou change) ; null en cas d'échec
async function read(u) {
  try { const j = await getJson(u); problem = null; return j; } catch (e) {
    const r = reason(e);
    if (!problem || problem.text !== r.text) log('foot :', r.text);
    problem = { ...r, at: Date.now() };
    return null;
  }
}

async function crest(t) {
  if (cache.logos[t.id] || !t.logo) return;
  try {
    const res = await net.fetch(espn.url.logo(t.logo), { signal: AbortSignal.timeout(20e3) });
    if (!res.ok) return;
    cache.logos[t.id] = `data:${res.headers.get('content-type') || 'image/png'};base64,${Buffer.from(await res.arrayBuffer()).toString('base64')}`;
  } catch {}
}

async function refreshTeam(t, force) {
  const c = cache.teams[t.id] = cache.teams[t.id] || {};
  const now = Date.now();
  if (!force && now - (c.tried || 0) < EVERY) return false;
  c.tried = now;
  // un match terminé depuis la dernière lecture des résultats : résultats et classement à relire
  const ended = (c.fixtures || []).some((m) => m.start + MATCH_LEN > (c.resultsAt || 0) && m.start + MATCH_LEN <= now);
  const fx = await read(espn.url.fixtures(t.id));
  if (fx) {
    // match commencé : score, minute et buteurs viennent du direct (sinon un but lu ici ne serait jamais signalé)
    const old = new Map((c.fixtures || []).map((m) => [m.id, m]));
    c.fixtures = espn.parseSchedule(fx, t.id).map((m) => (old.has(m.id) && old.get(m.id).state !== 'pre' ? old.get(m.id) : m)).sort((a, b) => a.start - b.start);
    c.at = now;
  }
  if (fx && (force || ended || now - (c.resultsAt || 0) >= RESULTS_EVERY)) {
    const rs = await read(espn.url.results(t.id));
    if (rs) { c.results = espn.parseSchedule(rs, t.id).filter((m) => m.state === 'post').sort((a, b) => b.start - a.start); c.resultsAt = now; }
    const st = t.league && await read(espn.url.standings(t.league));
    if (st) c.table = { league: espn.compName({ slug: t.league }), ...espn.parseStandings(st, t.id) };
  }
  await crest(t);
  return true;
}

// ---------- Direct, rappels, alertes ----------
const fired = new Set();
let lastCheck = Date.now(); // pas de rattrapage au démarrage : un rappel de match manqué ne sert plus à rien
const line = (t, m, hide) => {
  const a = [t.name, m.opp.name], s = hide ? [] : m.score || [];
  return m.home ? `${a[0]}${s.length ? ` ${s[0]}–${s[1]} ` : ' – '}${a[1]}` : `${a[1]}${s.length ? ` ${s[1]}–${s[0]} ` : ' – '}${a[0]}`;
};
const hhmm = (ts) => new Date(ts).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
function alert(key, t, title, body) {
  if (fired.has(key)) return;
  fired.add(key);
  log('foot : alerte', key.split(':')[0]);
  if (Notification.isSupported()) {
    const n = new Notification({ title, body, icon: paths.TRAY_ICON });
    n.on('click', () => dock.sendPrimary('foot:show'));
    lueur.notifFrom('aybar:foot', 'AyBar · Foot', t.color || '');
    n.show();
  }
  dock.sendPrimary('foot:alert', { title, body, color: t.color, crest: cache.logos[t.id] || '' });
}

async function pollLive() {
  const now = Date.now(), boards = new Map(); // tableau du jour lu une fois, même si les deux équipes du match sont suivies
  let any = false;
  for (const t of teams()) {
    const c = cache.teams[t.id];
    for (const m of (c && c.fixtures) || []) {
      if (m.state === 'post' || m.off || !m.timeValid || m.start > now || now > m.start + LIVE_SPAN) continue;
      const u = espn.url.scoreboard(m.league, m.start);
      if (!boards.has(u)) boards.set(u, await read(u));
      const live = boards.get(u) && espn.parseScoreboard(boards.get(u), m.id, t.id);
      if (!live) continue;
      any = true;
      const prev = { ...m };
      Object.assign(m, live);
      if (t.goals && !noSpoil(t) && prev.score && m.score && m.score[0] + m.score[1] > prev.score[0] + prev.score[1]) {
        const g = m.goals[m.goals.length - 1];
        alert(`goal:${m.id}:${m.score.join('-')}`, t, `But ! ${line(t, m)}`, [g && g.min, g && g.name].filter(Boolean).join(' · ') || m.clock);
      }
      if (t.final && !noSpoil(t) && prev.state === 'in' && m.state === 'post') alert(`final:${m.id}`, t, `Score final : ${line(t, m)}`, m.comp);
      if (m.state === 'post') c.tried = 0; // résultats et classement à relire
    }
  }
  return any;
}

function reminders(now) {
  for (const t of teams()) {
    if (!t.remind) continue;
    for (const m of (cache.teams[t.id] && cache.teams[t.id].fixtures) || []) {
      const at = m.start - t.remind * MIN;
      if (m.state !== 'pre' || m.off || !m.timeValid || at <= lastCheck || at > now) continue;
      alert(`remind:${m.id}`, t, `${line(t, m)} dans ${t.remind} min`, [m.comp, hhmm(m.start), m.venue].filter(Boolean).join(' · '));
    }
  }
  lastCheck = now;
}

// ---------- Cycle (chaque minute) ----------
let again = false;
async function cycle(force) {
  if (busy) { again = true; return; }
  busy = true;
  load();
  let changed = false;
  try {
    for (const t of teams()) if (await refreshTeam(t, force)) changed = true;
    if (await pollLive()) changed = true;
    reminders(Date.now());
  } catch (e) { log('foot', e.message); }
  busy = false;
  if (changed) { save(); push(); }
  if (again) { again = false; cycle(); }
}

function state() {
  load();
  return {
    problem,
    noSpoil: !!config.footNoSpoil,
    teams: teams().map((t) => {
      const c = cache.teams[t.id] || {};
      return { ...t, crest: cache.logos[t.id] || '', at: c.at || 0, fixtures: (c.fixtures || []).slice(0, 8), results: (c.results || []).slice(0, 5), table: c.table || null };
    }),
  };
}
const push = () => dock.send('foot', state());

// Matchs pour l'agenda (lecture seule, couleur de l'équipe) : même forme que les événements iCal
function agendaEvents() {
  load();
  const out = new Map();
  for (const t of teams()) {
    if (!t.agenda) continue;
    const c = cache.teams[t.id] || {};
    for (const m of [...(c.results || []), ...(c.fixtures || [])]) {
      if (out.has(m.id) || m.off) continue;
      const day = new Date(m.start); day.setHours(0, 0, 0, 0);
      out.set(m.id, { uid: 'foot-' + m.id, title: line(t, m, noSpoil(t)), start: m.timeValid ? m.start : day.getTime(), end: m.timeValid ? m.start + MATCH_LEN : day.getTime() + 864e5,
        allDay: !m.timeValid, location: m.comp, cal: t.name, color: t.color ? '#' + t.color : '', foot: true });
    }
  }
  return [...out.values()];
}

ipcMain.handle('foot:state', () => state());
ipcMain.handle('foot:refresh', async () => { await cycle(true); return state(); });
ipcMain.handle('foot:search', async (_e, q) => {
  q = String(q || '').trim();
  if (q.length < 2) return { items: [] };
  try { return { items: espn.parseSearch(await getJson(espn.url.search(q))) }; } catch (e) { return { error: reason(e).text }; }
});
// équipe retirée : son cache part avec elle ; équipe ajoutée : lue tout de suite
cfg.events.on('change', (p) => {
  if (!('footTeams' in p) && !('footNoSpoil' in p)) return;
  load();
  const ids = new Set(teams().map((t) => t.id));
  for (const id of Object.keys(cache.teams)) if (!ids.has(id)) { delete cache.teams[id]; delete cache.logos[id]; }
  save();
  push();
  cycle();
});
timers.every(MIN, () => cycle());
setTimeout(() => cycle(), 3000);

Object.assign(module.exports, { agendaEvents });
