// Faux ESPN pour les tests du widget Foot (smoke.js) : recherche d'équipes, calendrier et résultats d'une équipe
// (toutes compétitions), tableau du jour d'une compétition (direct), classement, blasons. Mêmes chemins et même forme
// de réponse que site.api.espn.com : AyBar s'y branche par AYBAR_FOOT_URL.
// Scénario (heures relatives au démarrage du serveur) : Barcelona joue en direct contre l'Atlético (coup d'envoi il y a
// 50 min) ; chaque lecture du tableau du jour fait avancer le match : 1–0 à la 50e, puis 2–0 (but de Lewandowski),
// puis score final 2–0. Prochain match : Barcelona – Real Madrid dans 30 min 25 s (rappel « 30 min avant » 25 s après le démarrage).
// Usage : node scripts/fake-foot.js [port]   (ou require : start() dans smoke.js)
'use strict';
const http = require('http');

const TEAMS = {
  83: { name: 'Barcelona', short: 'Barcelona', abbr: 'BAR', color: '990000', league: 'esp.1' },
  86: { name: 'Real Madrid', short: 'Real Madrid', abbr: 'RMA', color: 'ffffff', league: 'esp.1' },
  1068: { name: 'Atlético Madrid', short: 'Atlético', abbr: 'ATM', color: 'cb3524', league: 'esp.1' },
  175: { name: 'RC Lens', short: 'Lens', abbr: 'LENS', color: 'ffd400', league: 'fra.1' },
  90: { name: 'Deportivo', short: 'Deportivo', abbr: 'DEP', color: '0050a0', league: 'esp.1' },
  382: { name: 'Manchester City', short: 'Man City', abbr: 'MNC', color: '6cabdd', league: 'eng.1' },
};
const LEAGUES = { 'esp.1': 'LALIGA', 'uefa.champions': 'UEFA Champions League', 'esp.copa_del_rey': 'Copa del Rey' };
const iso = (t) => new Date(t).toISOString();
const team = (id) => ({ id: String(id), displayName: TEAMS[id].name, shortDisplayName: TEAMS[id].short, abbreviation: TEAMS[id].abbr });
const side = (id, homeAway, score, winner) => ({ id: String(id), homeAway, winner: !!winner, team: team(id), ...(score == null ? {} : { score: { value: score, displayValue: String(score) } }) });
const STATUS = {
  pre: { name: 'STATUS_SCHEDULED', state: 'pre', shortDetail: 'Scheduled' },
  in: { name: 'STATUS_SECOND_HALF', state: 'in', shortDetail: '2nd Half' },
  post: { name: 'STATUS_FULL_TIME', state: 'post', shortDetail: 'FT', completed: true },
};
function event({ id, league, start, home, away, state = 'pre', hs, as, clock = "0'", goals = [] }) {
  return {
    id, date: iso(start), timeValid: true, league: { slug: league, name: LEAGUES[league], shortName: LEAGUES[league] },
    competitions: [{ id, status: { displayClock: clock, type: STATUS[state] }, venue: { fullName: TEAMS[home].name === 'Barcelona' ? 'Spotify Camp Nou' : 'Stade (test)' },
      broadcasts: league === 'uefa.champions' ? [{ market: 'national', names: ['Canal+'], media: { shortName: 'Canal+' } }] : [],
      competitors: [side(home, 'home', state === 'pre' ? null : hs, state === 'post' && hs > as), side(away, 'away', state === 'pre' ? null : as, state === 'post' && as > hs)],
      details: goals.map(([who, min, name]) => ({ scoringPlay: true, clock: { displayValue: min }, team: { id: String(who) }, athletesInvolved: [{ displayName: name }] })) }],
  };
}

function start({ port = 0 } = {}) {
  const t0 = Date.now(), MIN = 60e3, DAY = 864e5;
  const seen = [];
  let polls = 0; // lectures du tableau du jour : le direct avance d'une étape à chaque fois
  const live = () => {
    const k = polls;
    const goals = [[83, "12'", 'Lamine Yamal']];
    if (k < 2) return { state: 'in', hs: 1, as: 0, clock: "50'", goals };
    goals.push([83, "52'", 'Robert Lewandowski']);
    return k < 3 ? { state: 'in', hs: 2, as: 0, clock: "52'", goals } : { state: 'post', hs: 2, as: 0, clock: "90'+4'", goals };
  };
  const LIVE = { id: '9001', league: 'esp.1', start: t0 - 50 * MIN, home: 83, away: 1068 };
  const fixtures = {
    83: () => [
      ...(live().state === 'post' ? [] : [event({ ...LIVE, ...live() })]),
      event({ id: '9002', league: 'esp.1', start: t0 + 30 * MIN + 25e3, home: 83, away: 86 }),
      event({ id: '9003', league: 'uefa.champions', start: t0 + 3 * DAY, home: 83, away: 382 }),
      event({ id: '9004', league: 'esp.copa_del_rey', start: t0 + 9 * DAY, home: 90, away: 83 }),
    ],
    86: () => [event({ id: '9002', league: 'esp.1', start: t0 + 30 * MIN + 25e3, home: 83, away: 86 })],
    175: () => [],
  };
  const results = {
    83: () => [
      ...(live().state === 'post' ? [event({ ...LIVE, ...live() })] : []),
      event({ id: '8001', league: 'esp.1', start: t0 - 3 * DAY, home: 90, away: 83, state: 'post', hs: 1, as: 5 }),
      event({ id: '8002', league: 'uefa.champions', start: t0 - 7 * DAY, home: 83, away: 382, state: 'post', hs: 2, as: 2 }),
      event({ id: '8003', league: 'esp.1', start: t0 - 10 * DAY, home: 83, away: 86, state: 'post', hs: 1, as: 2 }),
    ],
    86: () => [], 175: () => [],
  };
  const standings = (league) => {
    const ids = Object.keys(TEAMS).filter((id) => TEAMS[id].league === league);
    return { name: LEAGUES[league], children: [{ name: '2026-27 ' + LEAGUES[league], standings: { entries: ids.map((id, i) => ({ team: team(id),
      stats: [['rank', i + 1], ['points', 40 - i * 4], ['gamesPlayed', 14], ['pointDifferential', 20 - i * 6]].map(([name, value]) => ({ name, value })) })) } }] };
  };
  const crest = (id) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M3 2h18v10c0 5-4 8-9 10C7 20 3 17 3 12z" fill="#${TEAMS[id].color}" stroke="#141414"/></svg>`;

  const server = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x'), p = u.pathname;
    seen.push(p);
    const json = (o) => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
    let m;
    if (p === '/apis/common/v3/search') {
      const q = (u.searchParams.get('query') || '').toLowerCase();
      const items = Object.entries(TEAMS).filter(([, t]) => t.name.toLowerCase().includes(q)).map(([id, t]) => ({
        id, type: 'team', sport: 'soccer', displayName: t.name, abbreviation: t.abbr, defaultLeagueSlug: t.league, color: t.color, location: t.name,
        logos: [{ href: `http://127.0.0.1:${server.address().port}/logo/${id}.svg` }] }));
      if ('barcelona'.includes(q)) items.push({ id: '2', type: 'team', sport: 'basketball', displayName: 'FC Barcelona Basquet' });
      return json({ items });
    }
    if ((m = /^\/apis\/site\/v2\/sports\/soccer\/all\/teams\/(\d+)\/schedule$/.exec(p))) {
      const list = (u.searchParams.get('fixture') === 'true' ? fixtures : results)[m[1]];
      return json({ events: list ? list() : [] });
    }
    if ((m = /^\/apis\/site\/v2\/sports\/soccer\/([\w.]+)\/scoreboard$/.exec(p))) {
      const ev = m[1] === 'esp.1' ? [event({ ...LIVE, ...live() })] : [];
      polls++;
      return json({ leagues: [{ slug: m[1], name: LEAGUES[m[1]] }], events: ev });
    }
    if ((m = /^\/apis\/v2\/sports\/soccer\/([\w.]+)\/standings$/.exec(p))) return json(standings(m[1]));
    if ((m = /^\/logo\/(\d+)\.svg$/.exec(p)) && TEAMS[m[1]]) { res.writeHead(200, { 'Content-Type': 'image/svg+xml' }); return res.end(crest(m[1])); }
    res.writeHead(404); res.end('{}');
  });
  return new Promise((done) => server.listen(port, '127.0.0.1', () => {
    done({ url: `http://127.0.0.1:${server.address().port}`, seen, polls: () => polls, t0, close: () => server.close() });
  }));
}

module.exports = { start };
if (require.main === module) start({ port: +process.argv[2] || 0 }).then((s) => console.log(`faux ESPN : AYBAR_FOOT_URL=${s.url}`));
