// Parseur iCal minimal (VEVENT + RRULE simples), sans dépendance.
// Les heures avec TZID sont interprétées comme heure locale (suffisant pour un usage courant).

function unfold(text) {
  return text.replace(/\r\n/g, '\n').replace(/\n[ \t]/g, '').split('\n');
}

function unescape(v) {
  return v.replace(/\\n/gi, '\n').replace(/\\([,;\\])/g, '$1');
}

function parseDate(value, params) {
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/.exec(value.trim());
  if (!m) return null;
  const [, y, mo, d, h, mi, s, z] = m;
  if (!h || /VALUE=DATE(?!-)/.test(params)) return { date: new Date(+y, +mo - 1, +d), allDay: true };
  const date = z ? new Date(Date.UTC(+y, +mo - 1, +d, +h, +mi, +(s || 0))) : new Date(+y, +mo - 1, +d, +h, +mi, +(s || 0));
  return { date, allDay: false };
}

const DAYS = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 };

// Développe un événement récurrent dans l'intervalle [from, to]
function expand(ev, from, to) {
  if (!ev.rrule) return ev.start <= to && (ev.end || ev.start) >= from ? [ev] : [];
  const r = Object.fromEntries(ev.rrule.split(';').map((p) => p.split('=')));
  const interval = +(r.INTERVAL || 1);
  const count = r.COUNT ? +r.COUNT : Infinity;
  const until = r.UNTIL ? (parseDate(r.UNTIL, '') || {}).date : null;
  const byDay = r.BYDAY ? r.BYDAY.split(',').map((x) => DAYS[x.slice(-2)]).filter((x) => x != null) : null;
  const dur = (ev.end || ev.start) - ev.start;
  const exdates = new Set(ev.exdates.map((d) => d.getTime()));
  const out = [];
  let n = 0;
  const push = (start) => {
    if (until && start > until) return false;
    if (n >= count) return false;
    n++;
    if (start >= new Date(from.getTime() - dur) && start <= to && !exdates.has(start.getTime())) {
      out.push({ ...ev, start, end: new Date(start.getTime() + dur), rrule: undefined });
    }
    return true;
  };
  const cur = new Date(ev.start);
  for (let guard = 0; guard < 3000 && cur <= to; guard++) {
    if (r.FREQ === 'WEEKLY' && byDay) {
      // semaine commençant au jour de l'événement
      const weekStart = new Date(cur); weekStart.setDate(cur.getDate() - cur.getDay());
      let stop = false;
      for (const wd of [...byDay].sort()) {
        const d = new Date(weekStart); d.setDate(weekStart.getDate() + wd);
        if (d < ev.start) continue;
        if (!push(d)) { stop = true; break; }
      }
      if (stop) break;
      cur.setDate(cur.getDate() + 7 * interval);
      continue;
    }
    if (!push(new Date(cur))) break;
    if (r.FREQ === 'DAILY') cur.setDate(cur.getDate() + interval);
    else if (r.FREQ === 'WEEKLY') cur.setDate(cur.getDate() + 7 * interval);
    else if (r.FREQ === 'MONTHLY') cur.setMonth(cur.getMonth() + interval);
    else if (r.FREQ === 'YEARLY') cur.setFullYear(cur.getFullYear() + interval);
    else break;
  }
  return out;
}

function parse(text, from, to) {
  const events = [];
  let ev = null;
  for (const line of unfold(text)) {
    if (line === 'BEGIN:VEVENT') { ev = { exdates: [] }; continue; }
    if (line === 'END:VEVENT') {
      if (ev && ev.start && ev.status !== 'CANCELLED') {
        if (!ev.end) ev.end = ev.allDay ? new Date(ev.start.getTime() + 86400e3) : ev.start;
        events.push(...expand(ev, from, to));
      }
      ev = null; continue;
    }
    if (!ev) continue;
    const idx = line.indexOf(':');
    if (idx < 0) continue;
    const head = line.slice(0, idx), value = line.slice(idx + 1);
    const [name, ...rest] = head.split(';');
    const params = rest.join(';');
    switch (name) {
      case 'SUMMARY': ev.title = unescape(value); break;
      case 'LOCATION': ev.location = unescape(value); break;
      case 'UID': ev.uid = value; break;
      case 'STATUS': ev.status = value; break;
      case 'RRULE': ev.rrule = value; break;
      case 'DTSTART': { const d = parseDate(value, params); if (d) { ev.start = d.date; ev.allDay = d.allDay; } break; }
      case 'DTEND': { const d = parseDate(value, params); if (d) ev.end = d.date; break; }
      case 'EXDATE': value.split(',').forEach((v) => { const d = parseDate(v, params); if (d) ev.exdates.push(d.date); }); break;
    }
  }
  return events.map((e) => ({
    title: e.title || '(sans titre)', location: e.location || '', allDay: !!e.allDay,
    start: e.start.getTime(), end: e.end.getTime(), uid: e.uid || '',
  }));
}

module.exports = { parse };
