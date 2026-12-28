// Moteur du widget En ce moment (sans DOM ni réseau, testé par scripts/unit.js) :
// AyNow.rank(état, maintenant) : ce qui mérite d'être montré, le plus important d'abord ;
// AyNow.quick(texte, maintenant) : « Dentiste demain 15h » -> { text, due: 'AAAA-MM-JJ' | null, time: 'HH:MM' | '' }.
window.AyNow = (() => {
  const MIN = 60e3;
  // s : { ring, vol: { until }, timer: { left (s), running }, next: { soon (ms) }, media: { playing }, late (tâches en retard) }
  function rank(s, now) {
    const l = [];
    const add = (kind, score) => l.push({ kind, score });
    if (s.ring) add('ring', 100);
    if (s.vol && now < s.vol.until) add('vol', 90);
    if (s.timer && s.timer.running) add('timer', s.timer.left <= 60 ? 80 : 60);
    if (s.next && s.next.soon > -5 * MIN && s.next.soon <= 60 * MIN) add('next', s.next.soon <= 10 * MIN ? 70 : 40);
    if (s.media && s.media.playing) add('media', 50);
    if (s.timer && !s.timer.running) add('timer', 35);
    if (s.late) add('late', 30);
    add('idle', 0);
    return l.sort((a, b) => b.score - a.score).map((x) => x.kind);
  }

  const pad = (n) => String(n).padStart(2, '0');
  const key = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const DAYS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
  // bords de mots : \b ne connaît pas les accents
  const word = (re) => new RegExp(`(^|\\s)(?:${re})(?=$|[\\s,.;!])`, 'i');
  function quick(src, now) {
    let text = ` ${src} `, due = null, time = '';
    const day = (n) => { const d = new Date(now); d.setDate(d.getDate() + n); return d; };
    const take = (re, fn) => { const m = word(re).exec(text); if (!m || fn(m) === false) return false; text = text.replace(m[0], ' '); return true; };
    if (take('dans (\\d{1,3}) ?(min|minutes?|h|heures?|j|jours?)', (m) => {
      const n = +m[2], u = m[3][0].toLowerCase();
      if (u === 'j') { due = key(day(n)); return; }
      const d = new Date(now + n * (u === 'h' ? 60 : 1) * MIN);
      due = key(d); time = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
    })) return done();
    take('après[- ]demain', () => { due = key(day(2)); }) || take('demain', () => { due = key(day(1)); })
      || take('ce soir', () => { due = key(day(0)); time = '20:00'; }) || take("aujourd['’]hui", () => { due = key(day(0)); })
      || take(`(?:ce |le )?(${DAYS.join('|')})(?: prochain)?`, (m) => { due = key(day((DAYS.indexOf(m[2].toLowerCase()) - new Date(now).getDay() + 7) % 7 || 7)); })
      || take('(?:le )?(\\d{1,2})/(\\d{1,2})', (m) => {
        const today = day(0), at = (y) => new Date(y, +m[3] - 1, +m[2]);
        let d = at(today.getFullYear());
        if (d.getMonth() !== +m[3] - 1 || d.getDate() !== +m[2]) return false; // 31/02 : ce n'est pas une date
        if (key(d) < key(today)) d = at(today.getFullYear() + 1);
        due = key(d);
      });
    take('(?:à |vers )?(\\d{1,2}) ?(?:h|:) ?(\\d{2})?', (m) => {
      if (+m[2] > 23 || +(m[3] || 0) > 59) return false;
      time = `${pad(+m[2])}:${m[3] || '00'}`;
    }) || take('(?:à )?midi', () => { time = '12:00'; });
    // une heure seule : aujourd'hui, ou demain si elle est déjà passée
    if (time && !due) { const t = day(0); due = key(time > `${pad(t.getHours())}:${pad(t.getMinutes())}` ? t : day(1)); }
    return done();
    function done() {
      const clean = text.replace(/\s+/g, ' ').replace(/\s+([,.;!])/g, '$1').trim();
      return clean ? { text: clean, due, time } : { text: src.trim(), due: null, time: '' };
    }
  }
  return { rank, quick };
})();
