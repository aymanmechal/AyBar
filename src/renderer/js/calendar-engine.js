// Moteur de l'agenda, sans DOM : répétitions, anniversaires, rappels, export .ics et import .vcf (contacts).
// Chargé par index.html avant le noyau (window.AyCal) ; testé par scripts/smoke.js, comme calc-engine.js.
// Un événement local : { id, title, date: 'AAAA-MM-JJ', time: 'HH:MM' | '' (toute la journée), kind: 'event' | 'birthday',
//   repeat: null | { freq: 'daily' | 'weekly' | 'monthly' | 'yearly', days: [0..6] (semaine, 0 = dimanche),
//   by: 'day' | 'nth' (mois : même jour ou « le 2e mardi »), n: 1..5 | -1 (dernier), until: 'AAAA-MM-JJ' | '' },
//   reminders: [minutes avant] (toute la journée : avant 9 h le jour même), year: année de naissance | null, skip: [dates retirées] }
window.AyCal = (() => {
  const pad = (n) => String(n).padStart(2, '0');
  const key = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const fromKey = (k) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
  const daysIn = (y, m) => new Date(y, m + 1, 0).getDate();
  const addDays = (k, n) => { const d = fromKey(k); d.setDate(d.getDate() + n); return key(d); };
  const WD = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
  const ICS_WD = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
  const DAY_START = 9; // rappels des événements sur la journée (anniversaires) : à partir de 9 h

  // n-ième jour de semaine wd du mois (n = -1 : le dernier), ou null (pas de 5e mardi ce mois-là)
  function nthWeekday(y, m, wd, n) {
    if (n < 0) { const last = daysIn(y, m), d = last - ((new Date(y, m, last).getDay() - wd + 7) % 7); return new Date(y, m, d); }
    const d = 1 + ((wd - new Date(y, m, 1).getDay() + 7) % 7) + (n - 1) * 7;
    return d <= daysIn(y, m) ? new Date(y, m, d) : null;
  }
  // rang d'une date dans son mois : le 2e mardi, et si c'est aussi le dernier
  const rank = (k) => { const d = fromKey(k); return { n: Math.ceil(d.getDate() / 7), last: d.getDate() + 7 > daysIn(d.getFullYear(), d.getMonth()), wd: d.getDay() }; };
  const ordinal = (n) => (n < 0 ? 'dernier' : n === 1 ? '1er' : n + 'e');

  const rule = (ev) => (ev.kind === 'birthday' ? { freq: 'yearly', until: '' } : ev.repeat || null);

  // Dates des occurrences d'un événement entre from et to (clés incluses)
  function occurrences(ev, from, to) {
    const r = rule(ev), skip = new Set(ev.skip || []), out = [];
    const end = r && r.until && r.until < to ? r.until : to;
    const ok = (k) => k >= from && k <= end && k >= ev.date && !skip.has(k);
    if (!r) return ok(ev.date) ? [ev.date] : [];
    const s = fromKey(ev.date);
    if (r.freq === 'daily' || r.freq === 'weekly') {
      const days = r.freq === 'weekly' && r.days && r.days.length ? r.days : r.freq === 'weekly' ? [s.getDay()] : null;
      for (let k = from > ev.date ? from : ev.date, i = 0; k <= end && i < 800; k = addDays(k, 1), i++) {
        if ((!days || days.includes(fromKey(k).getDay())) && ok(k)) out.push(k);
      }
      return out;
    }
    const f = fromKey(from), e = fromKey(end);
    if (r.freq === 'monthly') {
      const n = r.n || (r.by === 'nth' ? rank(ev.date).n : 0);
      for (let y = f.getFullYear(), m = f.getMonth(); y < e.getFullYear() || (y === e.getFullYear() && m <= e.getMonth()); m === 11 ? (y++, m = 0) : m++) {
        const d = r.by === 'nth' ? nthWeekday(y, m, s.getDay(), n) : s.getDate() <= daysIn(y, m) ? new Date(y, m, s.getDate()) : null;
        if (d && ok(key(d))) out.push(key(d));
      }
      return out;
    }
    if (r.freq === 'yearly') {
      for (let y = f.getFullYear(); y <= e.getFullYear(); y++) {
        // né un 29 février : le 28 les autres années
        const d = new Date(y, s.getMonth(), Math.min(s.getDate(), daysIn(y, s.getMonth())));
        if (ok(key(d))) out.push(key(d));
      }
    }
    return out;
  }
  // prochaine occurrence à partir de la date k (incluse), sur un an et un jour
  const next = (ev, k) => occurrences(ev, k, addDays(k, 366))[0] || null;

  // Heure de début d'une occurrence (toute la journée : minuit)
  function startOf(ev, k) {
    const d = fromKey(k);
    if (ev.time) { const [h, m] = ev.time.split(':'); d.setHours(+h, +m); }
    return d.getTime();
  }
  // Instant d'un rappel « min minutes avant » : avant l'heure, ou avant 9 h le jour même pour un événement sur la journée
  const remindAt = (ev, k, min) => startOf(ev, k) + (ev.time ? 0 : DAY_START * 36e5) - min * 60e3;
  const defaults = (ev, eventReminder) => (ev.kind === 'birthday' ? [0, 1440] : ev.time ? (eventReminder ? [eventReminder] : []) : [0]);
  // rappels enregistrés, ou ceux par défaut (les événements créés avant les rappels multiples : le réglage « Rappel des événements »)
  const reminders = (ev, eventReminder) => (Array.isArray(ev.reminders) ? ev.reminders : ev.kind === 'birthday' ? [0, 1440] : ev.time && eventReminder ? [eventReminder] : []);

  // Rappels arrivés à échéance dans ]since, now] : [{ id, ev, key, min, at }] ; id stable (marqueur « déjà rappelé »)
  function due(events, since, now, eventReminder) {
    const out = [], from = key(new Date(since)), to = key(new Date(now + 8 * 864e5));
    for (const ev of events) {
      const mins = reminders(ev, eventReminder);
      if (!mins.length) continue;
      for (const k of occurrences(ev, from, to)) {
        for (const min of mins) {
          const at = remindAt(ev, k, min);
          if (at > since && at <= now) out.push({ id: `${ev.id}@${k}#${min}`, ev, key: k, min, at });
        }
      }
    }
    return out.sort((a, b) => a.at - b.at);
  }

  const elide = (name) => (/^[aeiouyàâéèêëîïôöùûü]/i.test(name) ? "d'" : 'de ') + name;
  const age = (ev, k) => (ev.kind === 'birthday' && ev.year ? +k.slice(0, 4) - ev.year : null);
  // « Anniversaire de Léa », « Anniv. d'Inès » (court : tuile du dock)
  const title = (ev, short) => (ev.kind === 'birthday' ? `${short ? 'Anniv.' : 'Anniversaire'} ${elide(ev.title)}` : ev.title);
  // Phrase d'un anniversaire pour le jour k vu depuis le jour today : « Léa a 25 ans aujourd'hui », « Léa aura 25 ans demain »
  function birthdayLine(ev, k, today) {
    const a = age(ev, k), when = k === today ? "aujourd'hui" : k === addDays(today, 1) ? 'demain' : 'le ' + fromKey(k).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' });
    if (a == null || a < 1) return k === today ? `C'est l'anniversaire ${elide(ev.title)} aujourd'hui` : `Anniversaire ${elide(ev.title)} ${when}`;
    return `${ev.title} ${k === today ? 'a' : k < today ? 'a eu' : 'aura'} ${a} an${a > 1 ? 's' : ''} ${when}`;
  }

  // Répétition en clair : « Chaque mois, le 2e mardi », « Chaque semaine : lun., jeu. », « … jusqu'au 30 juin 2027 »
  function repeatLabel(ev) {
    const r = rule(ev);
    if (!r) return '';
    let s = { daily: 'Chaque jour', yearly: 'Chaque année' }[r.freq] || '';
    if (r.freq === 'weekly') {
      const days = r.days && r.days.length ? r.days : [fromKey(ev.date).getDay()];
      s = days.length === 7 ? 'Chaque jour' : 'Chaque semaine : ' + [1, 2, 3, 4, 5, 6, 0].filter((d) => days.includes(d)).map((d) => WD[d].slice(0, 3) + '.').join(', ');
    }
    if (r.freq === 'monthly') {
      const d = fromKey(ev.date);
      s = r.by === 'nth' ? `Chaque mois, le ${ordinal(r.n || rank(ev.date).n)} ${WD[d.getDay()]}` : `Chaque mois, le ${d.getDate() === 1 ? '1er' : d.getDate()}`;
    }
    if (r.until) s += ' jusqu\'au ' + fromKey(r.until).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
    return s;
  }
  // « 1 jour avant » ; sur la journée : « le jour même à 9 h », « la veille à 9 h »
  function reminderLabel(min, allDay) {
    if (allDay) return min === 0 ? 'Le jour même à 9 h' : min === 1440 ? 'La veille à 9 h' : min === 10080 ? 'Une semaine avant' : `${Math.round(min / 1440)} jours avant`;
    return min === 0 ? "À l'heure" : min < 60 ? `${min} min avant` : min < 1440 ? `${min / 60} h avant` : min === 1440 ? '1 jour avant' : min === 10080 ? '1 semaine avant' : `${Math.round(min / 1440)} jours avant`;
  }

  // ---------- Export .ics (iCalendar, RFC 5545) ----------
  const icsText = (s) => String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
  // lignes de 75 octets au plus, suite précédée d'une espace
  function fold(line) {
    const out = [];
    let cur = '', bytes = 0;
    for (const ch of line) {
      const c = ch.codePointAt(0), b = c < 0x80 ? 1 : c < 0x800 ? 2 : c < 0x10000 ? 3 : 4;
      if (bytes + b > (out.length ? 74 : 75)) { out.push(cur); cur = ''; bytes = 0; }
      cur += ch; bytes += b;
    }
    out.push(cur);
    return out.join('\r\n ');
  }
  const icsDate = (k) => k.replace(/-/g, '');
  const icsDur = (min) => { const neg = min < 0, m = Math.abs(min); return `${neg ? '-' : ''}P${m % 1440 ? `T${Math.floor(m / 60) ? Math.floor(m / 60) + 'H' : ''}${m % 60 ? (m % 60) + 'M' : ''}` : `${m / 1440}D`}`; };
  function rrule(ev) {
    const r = rule(ev);
    if (!r) return '';
    const p = ['FREQ=' + r.freq.toUpperCase()];
    if (r.freq === 'weekly' && r.days && r.days.length) p.push('BYDAY=' + r.days.map((d) => ICS_WD[d]).join(','));
    if (r.freq === 'monthly') p.push(r.by === 'nth' ? `BYDAY=${r.n || rank(ev.date).n}${ICS_WD[fromKey(ev.date).getDay()]}` : 'BYMONTHDAY=' + fromKey(ev.date).getDate());
    if (r.until) p.push('UNTIL=' + icsDate(r.until) + (ev.time ? 'T235959' : ''));
    return p.join(';');
  }
  // un VEVENT (heures « flottantes » : l'heure locale de chaque appareil), avec ses rappels (VALARM)
  function vevent(ev, now) {
    const st = new Date(now);
    const stamp = `${st.getUTCFullYear()}${pad(st.getUTCMonth() + 1)}${pad(st.getUTCDate())}T${pad(st.getUTCHours())}${pad(st.getUTCMinutes())}00Z`;
    const l = ['BEGIN:VEVENT', `UID:${ev.id}@aybar`, `DTSTAMP:${stamp}`, 'SUMMARY:' + icsText(title(ev))];
    if (ev.time) {
      const t = ev.time.replace(':', '') + '00';
      l.push(`DTSTART:${icsDate(ev.date)}T${t}`, 'DURATION:PT1H');
    } else l.push(`DTSTART;VALUE=DATE:${icsDate(ev.date)}`, `DTEND;VALUE=DATE:${icsDate(addDays(ev.date, 1))}`);
    const rr = rrule(ev);
    if (rr) l.push('RRULE:' + rr);
    if (ev.skip && ev.skip.length) l.push((ev.time ? 'EXDATE:' : 'EXDATE;VALUE=DATE:') + ev.skip.map((k) => icsDate(k) + (ev.time ? 'T' + ev.time.replace(':', '') + '00' : '')).join(','));
    if (ev.kind === 'birthday' && ev.year) l.push('DESCRIPTION:' + icsText(`Né(e) en ${ev.year}`));
    for (const min of reminders(ev, 0)) {
      l.push('BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + icsText(title(ev)), 'TRIGGER:' + icsDur(ev.time ? -min : DAY_START * 60 - min), 'END:VALARM');
    }
    l.push('END:VEVENT');
    return l;
  }
  const toICS = (events, now = Date.now(), name = 'AyBar') =>
    ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//AyBar//Agenda//FR', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:' + icsText(name),
      ...events.flatMap((ev) => vevent(ev, now)), 'END:VCALENDAR'].map(fold).join('\r\n') + '\r\n';

  // ---------- Import .vcf (contacts exportés de Google ou iCloud) : anniversaires ----------
  // BDAY:1990-05-14, BDAY:19900514, BDAY:--0514 (sans année), BDAY;X-APPLE-OMIT-YEAR=1604:1604-05-14
  function parseVcf(text) {
    const out = [];
    let c = null;
    for (const line of String(text).replace(/\r\n/g, '\n').replace(/\n[ \t]/g, '').split('\n')) {
      const i = line.indexOf(':');
      const head = (i < 0 ? line : line.slice(0, i)).replace(/^item\d+\./i, '').toUpperCase(), v = i < 0 ? '' : line.slice(i + 1).trim();
      const name = head.split(';')[0];
      if (name === 'BEGIN' && /^VCARD$/i.test(v)) c = {};
      else if (name === 'END' && c) {
        const who = c.fn || c.n;
        if (who && c.bday) out.push({ title: who, ...c.bday });
        c = null;
      } else if (!c) continue;
      else if (name === 'FN') c.fn = v.replace(/\\([,;\\])/g, '$1');
      else if (name === 'N') c.n = v.split(';').slice(0, 2).reverse().filter(Boolean).join(' ').replace(/\\([,;\\])/g, '$1');
      else if (name === 'BDAY') {
        const m = /^(\d{4}|--)-?(\d{2})-?(\d{2})/.exec(v);
        if (!m) continue;
        const omit = /X-APPLE-OMIT-YEAR=(\d{4})/i.exec(head);
        const y = m[1] === '--' || (omit && omit[1] === m[1]) ? null : +m[1];
        c.bday = { date: `${y || 2000}-${m[2]}-${m[3]}`, year: y };
      }
    }
    return out;
  }

  return { key, fromKey, addDays, daysIn, nthWeekday, rank, ordinal, occurrences, next, startOf, remindAt, defaults, reminders, due, age, title, birthdayLine, repeatLabel, reminderLabel, toICS, vevent, parseVcf, WD };
})();
