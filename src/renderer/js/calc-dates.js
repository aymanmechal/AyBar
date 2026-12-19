// Dates du widget Calcul : « jusqu'au 25/12 », « entre 01/03 et 15/04 », « aujourd'hui + 90 j », « âge 14/07/1989 ».
// AyCalcDates.evaluate(texte, maintenant) → résultat (comme AyCalc.evaluate) ou null si ce n'est pas un calcul de date.
// Une date seule « 25/12 » reste une division : jour/mois sans année n'est lu comme une date qu'après un mot-clé.
window.AyCalcDates = (() => {
  const DAY = 86400000;
  const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
  const monthOf = (w) => {
    const s = w.toLowerCase().replace(/\.$/, '').replace('fevrier', 'février').replace('aout', 'août').replace('decembre', 'décembre');
    if (s.length < 3) return -1;
    return MONTHS.findIndex((m) => m.startsWith(s));
  };
  // jour à minuit UTC : les écarts restent justes au changement d'heure
  const utc = (y, m, d) => Date.UTC(y, m, d);
  const today = (now) => utc(now.getFullYear(), now.getMonth(), now.getDate());
  const parts = (t) => { const d = new Date(t); return [d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()]; };
  const valid = (y, m, d) => m >= 0 && m < 12 && d >= 1 && d <= new Date(Date.UTC(y, m + 1, 0)).getUTCDate();

  // Une date écrite → minuit UTC ; strict : seulement les formes qui ne peuvent pas être un calcul (année complète, mot)
  // future : jour/mois sans année déjà passé cette année → l'an prochain (« jusqu'au 14/02 »)
  function parseDate(s, now, { strict = false, future = false } = {}) {
    s = s.trim().toLowerCase().replace(/^(le|la|du|au|à|a)\s+/, '');
    const t = today(now);
    const KW = { "aujourd'hui": 0, 'aujourdhui': 0, 'auj': 0, 'today': 0, 'maintenant': 0, 'demain': 1, 'après-demain': 2, 'apres-demain': 2, 'hier': -1, 'avant-hier': -2 };
    if (s in KW) return t + KW[s] * DAY;
    const [cy] = parts(t);
    const fix = (y, m, d, hasYear) => {
      if (!valid(y, m, d)) throw new Error('Date impossible');
      let v = utc(y, m, d);
      if (!hasYear && future && v < t) v = utc(y + 1, m, d);
      return v;
    };
    if (s === 'noël' || s === 'noel') return fix(cy, 11, 25, false);
    if (s === 'nouvel an' || s === 'jour de l\'an') return fix(cy + 1, 0, 1, true);
    let     m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
    if (m) return fix(+m[1], +m[2] - 1, +m[3], true);
    // strict : année sur 4 chiffres (« 1/2/24 » reste une division)
    m = /^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2}|\d{4}))?$/.exec(s);
    if (m && (strict ? m[3] && m[3].length === 4 : true)) {
      const y = m[3] ? (m[3].length === 2 ? 2000 + +m[3] : +m[3]) : cy;
      return fix(y, +m[2] - 1, +m[1], !!m[3]);
    }
    m = /^(\d{1,2})(?:er)?\s+([a-zéû.]+)(?:\s+(\d{4}))?$/.exec(s);
    if (m && monthOf(m[2]) >= 0) return fix(m[3] ? +m[3] : cy, monthOf(m[2]), +m[1], !!m[3]);
    return null;
  }

  const plural = (n, one, many) => `${String(n).replace('.', ',')} ${Math.abs(n) > 1 ? many : one}`;
  const long = (t) => new Date(t).toLocaleDateString('fr-FR', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const short = (t) => new Date(t).toLocaleDateString('fr-FR', { timeZone: 'UTC' });
  // numéro de semaine ISO (lundi premier jour, semaine 1 = celle du premier jeudi)
  function isoWeek(t) {
    const d = new Date(t), wd = (d.getUTCDay() + 6) % 7;
    const thu = t - wd * DAY + 3 * DAY, [y] = parts(thu);
    return 1 + Math.floor((thu - utc(y, 0, 1)) / (7 * DAY));
  }
  const dayOfYear = (t) => 1 + Math.round((t - utc(parts(t)[0], 0, 1)) / DAY);

  // a + n mois, en restant au dernier jour du mois si besoin (31 janv. + 1 mois = 28 ou 29 févr.)
  function addMonths(t, n) {
    const [y, m, d] = parts(t);
    const last = new Date(Date.UTC(y, m + n + 1, 0)).getUTCDate();
    return Date.UTC(y, m + n, Math.min(d, last));
  }
  // écart en années, mois, jours (a ≤ b)
  function ymd(a, b) {
    let [y1, m1, d1] = parts(a);
    const [y2, m2, d2] = parts(b);
    let months = (y2 - y1) * 12 + (m2 - m1);
    if (d2 < d1) months--;
    const mid = addMonths(a, months);
    const days = Math.round((b - mid) / DAY);
    y1 = Math.floor(months / 12);
    return [y1, months % 12, days];
  }
  const ymdText = ([y, m, d]) => [y && plural(y, 'an', 'ans'), m && m + ' mois', (d || (!y && !m)) && plural(d, 'jour', 'jours')].filter(Boolean).join(', ');

  function dateResult(t, t0) {
    return { value: Math.round((t - t0) / DAY), unit: 'date', text: long(t), copy: short(t), noAns: true,
      alts: [{ label: 'Semaine', text: String(isoWeek(t)) }, { label: 'Jour de l\'année', text: String(dayOfYear(t)) },
        ...(t !== t0 ? [{ label: t > t0 ? 'Dans' : 'Il y a', text: plural(Math.abs(Math.round((t - t0) / DAY)), 'jour', 'jours') }] : [])] };
  }
  function spanResult(a, b, signed) {
    const n = Math.round((b - a) / DAY), abs = Math.abs(n);
    const alts = [];
    if (abs >= 7) alts.push({ label: 'Semaines', text: Math.floor(abs / 7) + ' sem.' + (abs % 7 ? ' et ' + abs % 7 + ' j' : '') });
    if (abs >= 28) alts.push({ label: 'Calendrier', text: ymdText(ymd(Math.min(a, b), Math.max(a, b))) });
    alts.push({ label: 'Jours ouvrés', text: String(workdays(Math.min(a, b), Math.max(a, b))) });
    const text = signed && n < 0 ? `il y a ${plural(abs, 'jour', 'jours')}` : plural(signed ? n : abs, 'jour', 'jours');
    return { value: signed ? n : abs, unit: 'jours', text, copy: String(signed ? n : abs), alts };
  }
  // lundi à vendredi entre deux dates (la première comprise, la dernière non), sans les jours fériés
  function workdays(a, b) {
    let n = 0;
    for (let t = a; t < b && n < 100000; t += DAY) { const wd = new Date(t).getUTCDay(); if (wd && wd !== 6) n++; }
    return n;
  }

  const UNIT = { j: 1, jour: 1, jours: 1, sem: 7, semaine: 7, semaines: 7, mois: 'm', an: 'y', ans: 'y', année: 'y', années: 'y' };
  function shift(t, sign, n, u) {
    const k = UNIT[u.toLowerCase().replace(/\.$/, '')];
    if (!k) return null;
    if (k === 'm') return addMonths(t, sign * n);
    if (k === 'y') return addMonths(t, sign * n * 12);
    return t + sign * n * k * DAY;
  }

  function evaluate(input, now = new Date()) {
    const s = String(input || '').trim().replace(/\s+/g, ' ');
    const low = s.toLowerCase();
    const t0 = today(now);
    let m;
    // « jusqu'au 25/12 », « avant noël », « dans combien de jours 14/07 »
    if ((m = /^(?:jusqu'?(?:au|à|a)|avant|dans combien de jours(?: avant)?(?: le| la)?)\s+(.+)$/.exec(low))) {
      const d = parseDate(m[1], now, { future: true });
      if (d == null) throw new Error('Date inconnue : ' + m[1]);
      return spanResult(t0, d, true);
    }
    // « depuis le 01/09/2024 »
    if ((m = /^depuis\s+(.+)$/.exec(low))) {
      const d = parseDate(m[1], now);
      if (d == null) throw new Error('Date inconnue : ' + m[1]);
      return spanResult(d, t0, true);
    }
    // « âge 14/07/1989 », « né le 14/07/1989 »
    if ((m = /^(?:âge|age|née?\s+le)\s+(.+)$/.exec(low))) {
      const d = parseDate(m[1], now);
      if (d == null) throw new Error('Date inconnue : ' + m[1]);
      if (d > t0) throw new Error('Date dans le futur');
      const [y, mo, dd] = ymd(d, t0);
      return { value: y, unit: 'ans', text: plural(y, 'an', 'ans'), copy: String(y), noAns: true,
        alts: [{ label: 'Précis', text: ymdText([y, mo, dd]) }, { label: 'En jours', text: String(Math.round((t0 - d) / DAY)) }] };
    }
    // « entre 01/03 et 15/04 », « du 01/03 au 15/04 »
    if ((m = /^(?:entre|du|de)\s+(.+?)\s+(?:et|au|à|a)\s+(.+)$/.exec(low))) {
      const a = parseDate(m[1], now), b = parseDate(m[2], now);
      if (a != null && b != null) return spanResult(a, b, false);
    }
    // « dans 90 jours », « il y a 3 semaines »
    if ((m = /^(dans|il y a)\s+(\d+)\s*([a-zé.]+)$/.exec(low))) {
      const t = shift(t0, m[1] === 'dans' ? 1 : -1, +m[2], m[3]);
      if (t != null) return dateResult(t, t0);
    }
    // « aujourd'hui + 90 j », « 25/12/2026 - 3 semaines »
    if ((m = /^(.+?)\s*([+-])\s*(\d+)\s*([a-zé.]+)$/.exec(low))) {
      const d = parseDate(m[1], now, { strict: true });
      const t = d != null && shift(d, m[2] === '+' ? 1 : -1, +m[3], m[4]);
      if (t != null && t !== false) return dateResult(t, t0);
    }
    // « 25/12/2026 - 01/01/2026 »
    if ((m = /^(.+?)\s+-\s+(.+)$/.exec(low)) || (m = /^(\d[\d/.]+\d)-(\d[\d/.]+\d)$/.exec(low))) {
      const a = parseDate(m[1], now, { strict: true }), b = parseDate(m[2], now, { strict: true });
      if (a != null && b != null) return spanResult(b, a, false);
    }
    // « semaine » : numéro de la semaine en cours
    if (low === 'semaine' || low === 'n° semaine' || low === 'numéro de semaine') return { value: isoWeek(t0), unit: '', text: 'Semaine ' + isoWeek(t0), copy: String(isoWeek(t0)), noAns: true };
    // date seule, sans ambiguïté : « 14/07/1989 », « demain », « 25 décembre »
    if ((m = /^(?:quel jour\s+)?(.+)$/.exec(low))) {
      const d = parseDate(m[1], now, { strict: true });
      if (d != null) return dateResult(d, t0);
    }
    return null;
  }

  return { evaluate, parseDate };
})();
