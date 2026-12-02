'use strict';
// ESPN (API publique, sans compte ni clé) : adresses et lecture des réponses, sans état ni réseau.
// Hôtes : site.api.espn.com (calendrier, résultats, direct, classement) et site.web.api.espn.com (recherche).
// AYBAR_FOOT_URL remplace les deux (faux serveur des tests, scripts/fake-foot.js).
const API = process.env.AYBAR_FOOT_URL || 'https://site.api.espn.com';
const WEB = process.env.AYBAR_FOOT_URL || 'https://site.web.api.espn.com';
const SOCCER = API + '/apis/site/v2/sports/soccer';
// region=fr : textes et diffuseurs pour la France (ESPN n'en connaît presque aucun : la chaîne s'affiche quand il la donne)
const Q = 'region=fr&lang=fr';

const url = {
  search: (q) => `${WEB}/apis/common/v3/search?query=${encodeURIComponent(q)}&type=team&limit=20&${Q}`,
  // « all » : toutes les compétitions de l'équipe (championnat, coupes d'Europe, coupe nationale, amicaux)
  fixtures: (id) => `${SOCCER}/all/teams/${id}/schedule?fixture=true&${Q}`,
  results: (id) => `${SOCCER}/all/teams/${id}/schedule?${Q}`,
  // tableau d'un jour de la compétition (ESPN compte les jours à l'heure de New York)
  scoreboard: (league, start) => `${SOCCER}/${league}/scoreboard?dates=${new Date(start).toLocaleDateString('en-CA', { timeZone: 'America/New_York' }).replace(/-/g, '')}&${Q}`,
  standings: (league) => `${API}/apis/v2/sports/soccer/${league}/standings?${Q}`,
  // blason réduit à 96 px par le CDN d'ESPN (le fichier d'origine fait 500 px)
  logo: (href) => (/^https:\/\/a\.espncdn\.com\/i\//.test(href) ? `https://a.espncdn.com/combiner/i?img=${new URL(href).pathname}&w=96&h=96` : href),
};

const COMPS = {
  'esp.1': 'Liga', 'esp.copa_del_rey': 'Coupe du Roi', 'esp.super_cup': 'Supercoupe d\'Espagne', 'uefa.champions': 'Ligue des champions',
  'uefa.europa': 'Ligue Europa', 'uefa.europa.conf': 'Ligue Conférence', 'uefa.super_cup': 'Supercoupe d\'Europe', 'fra.1': 'Ligue 1',
  'fra.coupe_de_france': 'Coupe de France', 'eng.1': 'Premier League', 'eng.fa': 'FA Cup', 'ita.1': 'Serie A', 'ger.1': 'Bundesliga',
  'club.friendly': 'Amical', 'fifa.cwc': 'Coupe du monde des clubs', 'esp.2': 'Liga 2', 'fra.2': 'Ligue 2', 'esp.w.1': 'Liga F (féminines)',
  'fra.w.1': 'Première Ligue (féminines)', 'eng.w.1': 'WSL (féminines)',
};
const compName = (league) => COMPS[league.slug] || league.shortName || league.name || league.slug || '';

const logoOf = (t) => (t.logos && t.logos[0] && t.logos[0].href) || t.logo || '';
const scoreOf = (c) => {
  const s = c && c.score;
  if (s == null) return null;
  const v = typeof s === 'object' ? s.value ?? s.displayValue : s;
  return v === '' || v == null || isNaN(+v) ? null : +v;
};

// Résultats de recherche : équipes de foot seulement
function parseSearch(json) {
  return (json.items || []).filter((x) => x.type === 'team' && x.sport === 'soccer').map((x) => ({
    id: String(x.id), name: x.displayName || x.name, abbr: x.abbreviation || '', league: x.defaultLeagueSlug || x.league || '',
    comp: compName({ slug: x.defaultLeagueSlug || x.league || '' }),
    color: /^[0-9a-f]{6}$/i.test(x.color || '') ? x.color : '', logo: logoOf(x), place: x.location || '',
  }));
}

// Un match vu du côté de l'équipe suivie
function parseEvent(ev, teamId, league) {
  const c = ev.competitions && ev.competitions[0];
  if (!c) return null;
  const us = c.competitors.find((x) => String(x.id || x.team.id) === teamId);
  const them = c.competitors.find((x) => x !== us);
  if (!us || !them) return null;
  const st = (c.status || ev.status || {}).type || {};
  const lg = ev.league || league || {};
  const m = {
    id: String(ev.id), league: lg.slug || '', comp: compName(lg), start: Date.parse(ev.date), timeValid: ev.timeValid !== false,
    home: us.homeAway === 'home', opp: { id: String(them.team.id), name: them.team.displayName, short: them.team.shortDisplayName || them.team.displayName, abbr: them.team.abbreviation || '' },
    state: st.state || 'pre', detail: st.shortDetail || '', clock: (c.status || {}).displayClock || '', half: st.name === 'STATUS_HALFTIME',
    tv: [...new Set((c.broadcasts || []).map((b) => (b.media && b.media.shortName) || (b.names || [])[0]).filter(Boolean))],
    venue: (c.venue && c.venue.fullName) || '',
  };
  if (st.state === 'in' || st.state === 'post') {
    m.score = [scoreOf(us), scoreOf(them)];
    if (m.score.some((x) => x == null)) delete m.score;
  }
  if (st.state === 'post' && m.score) {
    const [a, b] = m.score;
    m.result = a > b || (a === b && us.winner) ? 'V' : a < b || (a === b && them.winner) ? 'D' : 'N';
  }
  if (st.name === 'STATUS_POSTPONED' || st.name === 'STATUS_CANCELED') m.off = st.description || 'Reporté';
  // buteurs (tableau du jour) : « Lamine Yamal 2' »
  m.goals = (c.details || []).filter((d) => d.scoringPlay).map((d) => ({
    name: ((d.athletesInvolved || [])[0] || {}).displayName || '', min: (d.clock || {}).displayValue || '',
    ours: String((d.team || {}).id) === teamId, og: !!d.ownGoal, pen: !!d.penaltyKick,
  }));
  return m;
}

const parseSchedule = (json, teamId) => (json.events || []).map((ev) => parseEvent(ev, teamId)).filter(Boolean);

// Match précis dans le tableau du jour de sa compétition (direct : score, minute, buteurs)
function parseScoreboard(json, eventId, teamId) {
  const ev = (json.events || []).find((e) => String(e.id) === eventId);
  return ev ? parseEvent(ev, teamId, (json.leagues || [])[0]) : null;
}

// Classement : le groupe qui contient l'équipe, trié par rang
function parseStandings(json, teamId) {
  const groups = json.children && json.children.length ? json.children : [json];
  for (const g of groups) {
    const entries = (g.standings && g.standings.entries) || [];
    if (!entries.some((e) => String(e.team.id) === teamId)) continue;
    const stat = (e, n) => { const s = e.stats.find((x) => x.name === n); return s ? Number(s.value ?? s.displayValue) : 0; };
    const rows = entries.map((e) => ({ id: String(e.team.id), name: e.team.shortDisplayName || e.team.displayName, rank: stat(e, 'rank'), played: stat(e, 'gamesPlayed'), points: stat(e, 'points'), diff: stat(e, 'pointDifferential') }))
      .sort((a, b) => a.rank - b.rank);
    return { name: g.name || json.name || '', rows };
  }
  return null;
}

module.exports = { url, parseSearch, parseSchedule, parseScoreboard, parseStandings, compName };
