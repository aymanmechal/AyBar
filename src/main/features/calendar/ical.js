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
  // mois : « le 2e mardi » (BYDAY=2TU), « le dernier vendredi » (-1FR), tous les mardis (TU), ou des jours (BYMONTHDAY)
  const nth = r.BYDAY ? r.BYDAY.split(',').map((x) => ({ n: +(x.slice(0, -2) || 0), wd: DAYS[x.slice(-2)] })).filter((x) => x.wd != null) : [];
  const monthDays = r.BYMONTHDAY ? r.BYMONTHDAY.split(',').map(Number) : nth.length ? [] : [ev.start.getDate()];
  const dur = (ev.end || ev.start) - ev.start;
  const exdates = new Set(ev.exdates.map((d) => d.getTime()));
  const out = [];
  let n = 0;
  const push = (start) => {
    if (until && start > until) return false;
    if (n >= count) return false;
    n++;
    if (start >= new Date(from.getTime() - dur) && start <= to && !exdates.has(start.getTime())) {
      out.push({ ...ev, start, end: new Date(start.getTime() + dur), rrule: undefined, recur: true });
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
    if (r.FREQ === 'MONTHLY') {
      const y = cur.getFullYear(), m = cur.getMonth(), last = new Date(y, m + 1, 0).getDate();
      const days = monthDays.map((d) => (d < 0 ? last + 1 + d : d)).filter((d) => d >= 1 && d <= last); // le 31 : sauté les mois courts
      for (const { n, wd } of nth) {
        const first = 1 + ((wd - new Date(y, m, 1).getDay() + 7) % 7);
        const all = []; for (let d = first; d <= last; d += 7) all.push(d);
        if (!n) days.push(...all); else if (all[n > 0 ? n - 1 : all.length + n]) days.push(all[n > 0 ? n - 1 : all.length + n]);
      }
      let stop = false;
      for (const d of [...new Set(days)].sort((a, b) => a - b)) {
        const s = new Date(y, m, d, ev.start.getHours(), ev.start.getMinutes(), ev.start.getSeconds());
        if (s < ev.start) continue;
        if (!push(s)) { stop = true; break; }
      }
      if (stop) break;
      cur.setDate(1); cur.setMonth(cur.getMonth() + interval);
      continue;
    }
    if (!push(new Date(cur))) break;
    if (r.FREQ === 'DAILY') cur.setDate(cur.getDate() + interval);
    else if (r.FREQ === 'WEEKLY') cur.setDate(cur.getDate() + 7 * interval);
    else if (r.FREQ === 'YEARLY') cur.setFullYear(cur.getFullYear() + interval);
    else break;
  }
  return out;
}

// Nom donné au calendrier par son service (Google, iCloud, Outlook : X-WR-CALNAME)
function calName(text) {
  const m = /^X-WR-CALNAME:(.*)$/m.exec(unfold(text).join('\n'));
  return m ? unescape(m[1].trim()) : '';
}

function parse(text, from, to) {
  const events = [];
  let ev = null;
  for (const line of unfold(text)) {
    if (line === 'BEGIN:VEVENT') { ev = { exdates: [] }; continue; }
    if (line === 'END:VEVENT') {
      if (ev && ev.start && ev.status !== 'CANCELLED') {
        if (!ev.end && ev.dur) ev.end = new Date(ev.start.getTime() + ev.dur);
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
      case 'DURATION': { const m = /^P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(value.trim()); if (m) ev.dur = (((+(m[1] || 0) * 7 + +(m[2] || 0)) * 24 + +(m[3] || 0)) * 60 + +(m[4] || 0)) * 60e3 + +(m[5] || 0) * 1e3; break; }
      case 'EXDATE': value.split(',').forEach((v) => { const d = parseDate(v, params); if (d) ev.exdates.push(d.date); }); break;
    }
  }
  return events.map((e) => ({
    title: e.title || '(sans titre)', location: e.location || '', allDay: !!e.allDay,
    start: e.start.getTime(), end: e.end.getTime(), uid: e.uid || '', recur: !!e.recur,
  }));
}

// Modifie le titre, le jour et l'heure d'un événement simple (sans répétition) dans son fichier .ics, sans toucher au reste
// (lieu, notes, alarmes, invités). p : { title, date: 'AAAA-MM-JJ', time: 'HH:MM' | '' (toute la journée) }.
// Renvoie le nouveau texte, ou null si l'événement se répète ou n'est pas trouvé.
function edit(text, p, now = new Date()) {
  const lines = unfold(text);
  const a = lines.findIndex((l, i) => l === 'BEGIN:VEVENT' && !lines.slice(i, lines.indexOf('END:VEVENT', i)).some((x) => /^RECURRENCE-ID[;:]/.test(x)));
  const b = lines.indexOf('END:VEVENT', a);
  if (a < 0 || b < 0) return null;
  const ev = lines.slice(a + 1, b);
  if (ev.some((l) => /^(RRULE|RDATE)[;:]/.test(l))) return null;
  // durée gardée : celle d'avant si l'heure reste précisée, 1 h sinon ; un jour entier sur plusieurs jours garde son nombre de jours
  const [old] = parse(lines.slice(a, b + 1).join('\n'), new Date(0), new Date(8.64e15));
  const dur = old ? old.end - old.start : 0;
  const d = p.date.replace(/-/g, ''), pad = (n) => String(n).padStart(2, '0');
  const z = (t) => `${t.getUTCFullYear()}${pad(t.getUTCMonth() + 1)}${pad(t.getUTCDate())}T${pad(t.getUTCHours())}${pad(t.getUTCMinutes())}${pad(t.getUTCSeconds())}Z`;
  let when;
  if (p.time) {
    const min = old && !old.allDay && dur > 0 ? Math.round(dur / 60e3) : 60;
    when = [`DTSTART:${d}T${p.time.replace(':', '')}00`, `DURATION:PT${min}M`];
  } else {
    const days = old && old.allDay ? Math.max(1, Math.round(dur / 864e5)) : 1;
    const end = new Date(+p.date.slice(0, 4), +p.date.slice(5, 7) - 1, +p.date.slice(8, 10) + days);
    when = [`DTSTART;VALUE=DATE:${d}`, `DTEND;VALUE=DATE:${end.getFullYear()}${pad(end.getMonth() + 1)}${pad(end.getDate())}`];
  }
  const seq = ev.map((l) => /^SEQUENCE:(\d+)/.exec(l)).find(Boolean);
  const title = String(p.title).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
  // les lignes des alarmes (DURATION, SUMMARY…) restent : seules celles de l'événement lui-même sont remplacées
  const inAlarm = []; let depth = 0;
  const own = ev.filter((l) => { if (/^BEGIN:/.test(l)) depth++; if (/^END:/.test(l)) depth--; const sub = depth > 0 || /^END:/.test(l); if (sub) inAlarm.push(l); return !sub; });
  const keep = own.filter((l) => !/^(DTSTART|DTEND|DURATION|SUMMARY|SEQUENCE|DTSTAMP|LAST-MODIFIED)[;:]/.test(l));
  const out = [...keep, 'SUMMARY:' + title, ...when, `DTSTAMP:${z(now)}`, `LAST-MODIFIED:${z(now)}`, `SEQUENCE:${seq ? +seq[1] + 1 : 1}`, ...inAlarm];
  return [...lines.slice(0, a + 1), ...out, ...lines.slice(b)].map(foldLine).join('\r\n');
}
// lignes de 75 octets au plus, la suite commence par une espace
function foldLine(line) {
  const out = []; let cur = '', bytes = 0;
  for (const ch of line) {
    const n = Buffer.byteLength(ch);
    if (bytes + n > (out.length ? 74 : 75)) { out.push(cur); cur = ''; bytes = 0; }
    cur += ch; bytes += n;
  }
  out.push(cur);
  return out.join('\r\n ');
}

module.exports = { parse, calName, edit };
