// Agenda : un seul calendrier pour tout ce qui a une date (événements AyBar avec répétitions et anniversaires,
// calendriers iCal et iCloud, tâches avec échéance, réinitialisations des limites Claude), ses rappels et sa tuile.
// Moteur sans DOM (répétitions, rappels, .ics, .vcf) : calendar-engine.js (AyCal). Éditeur et vue Calendriers : agenda-edit.js.
(() => {
  const { fmt, esc } = AY;
  const C = window.AyCal;
  Icons.add({
    cake: '<path d="M20 21v-8a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8"/><path d="M4 16s.5-1 2-1 2.5 2 4 2 2.5-2 4-2 2.5 2 4 2 2-1 2-1"/><path d="M2 21h20"/><path d="M7 8v3"/><path d="M12 8v3"/><path d="M17 8v3"/><path d="M7 4h.01"/><path d="M12 4h.01"/><path d="M17 4h.01"/>',
  });
  const KIND = {
    event: { label: 'AyBar', color: '#0a84ff', icon: 'calendar' },
    birthday: { label: 'Anniversaires', color: '#ff6482', icon: 'cake' },
    ical: { label: 'Calendriers', color: '#7d7aff', icon: 'calendar' },
    todo: { label: 'Échéances', color: '#ff9f0a', icon: 'check' },
    claude: { label: 'Claude', color: '#d97757' },
  };
  const today = () => fmt.dayKey(Date.now());

  // ---------- Calendriers en ligne (iCal et iCloud), relus toutes les 15 min et par « Actualiser » ----------
  let remote = { events: [], errors: [], status: [], vcf: '', icloud: { configured: false } };
  let loading = null;
  // Anniversaires des contacts iCloud : en lecture seule, gardés en mémoire seulement ; id sans nom (marqueurs des rappels)
  let contacts = [];
  const bdKey = (b) => b.title.toLowerCase() + b.date.slice(4);
  const hash = (s) => { let h = 5381; for (const ch of s) h = (h * 33 + ch.codePointAt(0)) >>> 0; return h.toString(36); };
  function fromContacts(vcf) {
    const seen = new Set();
    return C.parseVcf(vcf).filter((b) => !seen.has(bdKey(b)) && seen.add(bdKey(b)))
      .map((b) => ({ id: 'contact-' + hash(bdKey(b)), title: b.title, date: b.date, year: b.year, time: '', kind: 'birthday', repeat: null, reminders: [0, 1440], contact: true }));
  }
  function loadRemote(force) {
    loading = (async () => {
      try { remote = await window.ay.calendarEvents(force); contacts = fromContacts(remote.vcf); } catch (e) { console.error('calendrier', e); }
      loading = null;
      AY.bus.emit('calendar');
    })();
    AY.bus.emit('calendar');
    return loading;
  }
  setInterval(() => loadRemote(), 15 * 60e3);
  AY.bus.on('config', (() => { let prev = ''; return (c) => { const k = JSON.stringify(c.calendars || []); if (k !== prev) { if (prev) loadRemote(true); prev = k; } }; })());
  // matchs des équipes de foot « dans l'agenda » (lus avec les calendriers) : relus quand ces équipes, leurs matchs ou l'anti-spoil changent
  window.ay.onFoot((() => { let prev = '[false]'; return (s) => { const k = JSON.stringify([s.noSpoil, ...s.teams.filter((t) => t.agenda).map((t) => [t.id, t.at, !!t.nospoil])]); if (k !== prev) { prev = k; loadRemote(); } }; })());

  const local = {
    all: () => AY.store.get('events', []),
    save: (l) => AY.store.set('events', l),
  };
  // événements AyBar + anniversaires des contacts (sauf ceux déjà créés dans AyBar ou importés : même nom, même date)
  function withContacts() {
    const l = local.all(), have = new Set(l.filter((e) => e.kind === 'birthday').map(bdKey));
    return [...l, ...contacts.filter((b) => !have.has(bdKey(b)))];
  }

  // Entrées datées entre deux jours (clés incluses) : { key, start, allDay, title, color, kind, sub, ref, occ }
  function items(from, to) {
    const out = [];
    for (const ev of withContacts()) {
      const kind = ev.kind === 'birthday' ? 'birthday' : 'event';
      for (const k of C.occurrences(ev, from, to)) {
        const age = C.age(ev, k);
        out.push({ key: k, start: C.startOf(ev, k), allDay: !ev.time, title: C.title(ev), color: KIND[kind].color, kind, ref: ev, occ: k, calUrl: ev.contact ? 'icloud-contacts' : '',
          sub: kind === 'birthday' ? (age > 0 ? `${age} an${age > 1 ? 's' : ''}` : 'Anniversaire') + (ev.contact ? ' · Contacts iCloud' : '') : C.repeatLabel(ev) || 'AyBar' });
      }
    }
    for (const e of remote.events) {
      const lastKey = fmt.dayKey(e.allDay ? e.end - 1 : Math.max(e.end, e.start));
      const d = new Date(e.start);
      for (let n = 0; n < 60; n++, d.setDate(d.getDate() + 1)) {
        const k = fmt.dayKey(d);
        if (k > lastKey || k > to) break;
        if (k >= from) out.push({ key: k, start: e.start, end: e.end, allDay: e.allDay || n > 0, title: e.title, color: e.color || KIND.ical.color, kind: 'ical', href: e.href, calUrl: e.calUrl, sub: [e.cal, e.location].filter(Boolean).join(' · ') });
      }
    }
    if (AY.Todos) for (const t of AY.Todos.all()) {
      if (!t.due || t.due < from || t.due > to) continue;
      out.push({ key: t.due, start: AY.Todos.dueTs(t), allDay: !t.time, title: t.text, color: AY.Todos.overdue(t) ? '#ff453a' : KIND.todo.color, kind: 'todo', ref: t, done: t.done, sub: 'Tâche' });
    }
    const accs = (AY.claude && AY.claude.accounts) || [];
    for (const a of accs) {
      const who = accs.length > 1 && AY.claudeLabel ? ` · ${AY.claudeLabel(a)}` : '';
      const k = a.weekly && a.weekly.resetsAt && fmt.dayKey(a.weekly.resetsAt);
      if (k && k >= from && k <= to) out.push({ key: k, start: a.weekly.resetsAt, title: `Claude : limite hebdo réinitialisée${who}`, color: KIND.claude.color, kind: 'claude', sub: `${a.weekly.pct}% utilisés` });
    }
    return out;
  }
  AY.calendarItems = (from = C.addDays(today(), -31), to = C.addDays(today(), 62)) => items(from, to);

  // Service d'un abonnement iCal, d'après son lien
  AY.calendarService = (url) => {
    const h = (/(google|outlook|live|office|icloud|apple)/i.exec(url) || [])[1];
    return h ? { google: 'Google', icloud: 'iCloud', apple: 'iCloud' }[h.toLowerCase()] || 'Outlook' : 'Lien iCal';
  };
  // Nouvel abonnement iCal : lien au bon format, pas déjà ajouté
  const CAL_COLORS = ['#7d7aff', '#30d158', '#ff9f0a', '#ff453a', '#64d2ff', '#ffd60a'];
  AY.newCalendar = (name, url, list, color) => {
    url = String(url || '').trim();
    if (!/^(https?|webcal):\/\/\S+$/i.test(url)) return { error: 'Le lien doit commencer par https:// ou webcal://' };
    if (list.some((c) => c.url === url)) return { error: 'Ce calendrier est déjà ajouté' };
    const service = AY.calendarService(url);
    const guess = service === 'Lien iCal' ? 'Calendrier ' + (list.length + 1) : service;
    return { cal: { name: String(name || '').trim() || guess, url, color: color || CAL_COLORS[list.length % CAL_COLORS.length] } };
  };

  // ---------- Rappels (dock principal seulement) ----------
  // Marqueurs gardés dans le stockage local : un rappel n'arrive qu'une fois (rechargement, mise à jour, redémarrage),
  // et ceux manqués pendant qu'AyBar était fermé sont montrés au démarrage (7 jours au plus).
  const fired = new Set(AY.store.get('agenda.fired', []));
  function dueReminders(since, now) {
    const before = AY.config ? AY.config.eventReminder : 10;
    const list = C.due(withContacts(), since, now, before);
    // calendriers en ligne : le rappel des Réglages (« Rappel des événements »), avant chaque événement avec heure ;
    // les matchs de foot ont leur propre rappel (widget Foot)
    if (before) for (const e of remote.events) {
      const at = e.start - before * 60e3;
      if (!e.allDay && !e.foot && at > since && at <= now) list.push({ id: `ical:${e.uid || e.title}@${e.start}#${before}`, remote: e, at, min: before });
    }
    for (const s of AY.store.get('agenda.snooze', [])) if (s.at > since && s.at <= now) list.push({ ...s, snoozed: true });
    return list.sort((a, b) => a.at - b.at);
  }
  // Texte d'un rappel : { title, body }
  function reminderText(r, now) {
    if (r.snoozed) return { title: r.title, body: r.body };
    const late = now - r.at > 5 * 60e3;
    if (r.remote) {
      const when = `${dayWord(fmt.dayKey(r.remote.start))} à ${fmt.time(r.remote.start)}`;
      return { title: r.remote.title, body: late ? 'Manqué : ' + when : `Dans ${fmt.until(r.remote.start)} · ${when}` };
    }
    const { ev, key } = r, t = today();
    if (ev.kind === 'birthday') return { title: C.birthdayLine(ev, key, t), body: late && key < t ? 'Rappel manqué' : 'Anniversaire' };
    const when = dayWord(key) + (ev.time ? ' à ' + fmt.time(C.startOf(ev, key)) : '');
    return { title: ev.title, body: late ? 'Manqué : ' + when : fmt.cap(when) };
  }
  const dayWord = (k) => (k === today() ? "aujourd'hui" : k === C.addDays(today(), 1) ? 'demain' : k === C.addDays(today(), -1) ? 'hier'
    : C.fromKey(k).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }));

  function check() {
    if (AY.secondary) return;
    const now = Date.now(), last = AY.store.get('agenda.checked', 0);
    const since = last ? Math.max(last - 60e3, now - 7 * 864e5) : now; // premier lancement : rien à rattraper
    const due = dueReminders(since, now).filter((r) => !fired.has(r.id));
    for (const r of due) {
      fired.add(r.id);
      const t = reminderText(r, now);
      window.ay.calendarRemind(t.title, t.body);
      toast(t, r.remote ? 'ical' : r.ev && r.ev.kind === 'birthday' ? 'birthday' : 'event');
    }
    if (due.length) {
      AY.store.set('agenda.fired', [...fired].slice(-400));
      AY.store.set('agenda.snooze', AY.store.get('agenda.snooze', []).filter((s) => !fired.has(s.id)));
    }
    AY.store.set('agenda.checked', now);
  }

  // Bulle de rappel au-dessus du dock : OK, « Rappeler dans 1 h » ou « Demain » (9 h). Reste jusqu'au clic.
  // Autre source (look : { color, crest, action }, ex. widget Foot, nouveautés) : sa couleur ou son image, sans report ;
  // action { label, run } : bouton principal à côté de « Fermer ». Renvoie la bulle.
  const box = document.createElement('div');
  box.id = 'ag-toasts';
  box.className = 'interactive';
  document.body.appendChild(box);
  function toast(t, kind, look) {
    const n = document.createElement('div');
    n.className = 'ag-toast';
    n.innerHTML = `${look && look.crest ? `<img class="k-tile" src="${esc(look.crest)}" alt="">` : `<span class="k-tile" style="background:${(look && look.color) || KIND[kind].color}">${Icons.get(KIND[kind].icon, 16)}</span>`}
      <div class="ag-body"><b class="ellipsis">${esc(t.title)}</b><span class="ellipsis">${esc(t.body)}</span></div>
      <div class="ag-tact">${look ? (look.action ? `<button class="btn small" data-ok>Fermer</button><button class="btn small primary" data-go>${esc(look.action.label)}</button>` : '<button class="btn small primary" data-ok>Fermer</button>') : '<button class="btn small" data-snooze="1h">Rappeler dans 1 h</button><button class="btn small" data-snooze="tomorrow">Demain</button><button class="btn small primary" data-ok>OK</button>'}</div>`;
    n.onclick = (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.snooze) {
        const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(9, 0, 0, 0);
        const at = b.dataset.snooze === '1h' ? Date.now() + 36e5 : d.getTime();
        AY.store.set('agenda.snooze', [...AY.store.get('agenda.snooze', []), { id: 'snooze:' + AY.uid(), at, title: t.title, body: 'Rappel reporté' }].slice(-50));
      }
      n.remove();
      if (b.dataset.go !== undefined) look.action.run();
    };
    box.appendChild(n);
    while (box.children.length > 3) box.firstChild.remove();
    return n;
  }
  AY.agendaToast = (t, look) => toast(t, 'ical', look);

  // Une seule minuterie, calée sur la minute : rappels + tuile. Premier passage après la lecture des calendriers en ligne.
  function tick() {
    try { check(); } catch (e) { console.error('agenda', e); }
    AY.bus.emit('agenda:tick');
    setTimeout(tick, 60e3 - (Date.now() % 60e3) + 50);
  }
  setTimeout(() => loadRemote().then(tick), 2000);
  // Ouvre le panneau calendrier (tuile Agenda, sinon Horloge), éventuellement sur une vue (« cals » : assistant de connexion)
  let openMode = null;
  AY.calendarOpen = (m) => {
    const el = document.querySelector('.w-agenda') || document.querySelector('.w-clock');
    if (!el) return false;
    openMode = m || null;
    AY.togglePanel(el.dataset.id, el, true);
    return true;
  };
  window.ay.onCalendarShow(() => AY.calendarOpen());

  // ---------- Prochain élément (tuiles Horloge et Agenda) ----------
  // Fenêtre réglée dans Réglages (« Prochain événement » : 0, 12, 72 ou 168 h). Jamais : les limites Claude, les tâches sans
  // heure, et ce qui n'est « pas mis en avant » (l'événement ou son calendrier).
  // Un événement avec heure dans les 12 h, sinon un anniversaire ou une journée aujourd'hui ou demain, sinon le plus proche.
  function upcoming() {
    const hours = AY.config ? AY.config.nextEvent : 72;
    if (!hours) return null;
    const now = Date.now(), t = today(), end = now + hours * 36e5, quiet = new Set((AY.config && AY.config.quietCals) || []);
    const all = items(t, C.addDays(t, Math.ceil(hours / 24))).filter((e) => e.kind !== 'claude' && !e.done && (e.kind !== 'todo' || !e.allDay)
      && !(e.ref && e.ref.quiet) && !quiet.has(e.calUrl) && (e.allDay ? C.fromKey(e.key).getTime() < end : e.start < end));
    const timed = all.filter((e) => !e.allDay && e.start > now - 5 * 60e3).sort((a, b) => a.start - b.start);
    const days = all.filter((e) => e.allDay).sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : (b.kind === 'birthday') - (a.kind === 'birthday')));
    const day = days.find((e) => e.key <= C.addDays(t, 1));
    const at = (e) => (e.allDay ? C.fromKey(e.key).getTime() : e.start);
    return (timed[0] && timed[0].start - now < 12 * 36e5 && timed[0]) || day || [timed[0], days[0]].filter(Boolean).sort((a, b) => at(a) - at(b))[0];
  }
  // texte court du prochain élément : « demain », « 14:00 · dans 2 h »…
  function describe(nx) {
    const soon = nx.start - Date.now();
    const when = nx.allDay ? (nx.key === today() ? "aujourd'hui" : nx.key === C.addDays(today(), 1) ? 'demain' : dayShort(nx.start).toLowerCase())
      : soon <= 0 ? 'en cours' : `${nx.key === today() ? '' : dayShort(nx.start).toLowerCase() + ' '}${fmt.time(nx.start)}${soon < 12 * 36e5 ? ` · dans ${fmt.until(nx.start)}` : ''}`;
    return { soon, when, title: nx.kind === 'birthday' ? C.title(nx.ref, true) : nx.title };
  }
  // pour la tuile Horloge : { title, when, soon, color, far } ; far : après demain, montré sur une ligne (« jeu. · Dentiste »)
  AY.agendaNext = () => {
    const nx = upcoming();
    if (!nx) return null;
    const far = nx.key > C.addDays(today(), 1);
    return { ...describe(nx), color: nx.color, far, day: far ? C.fromKey(nx.key).toLocaleDateString('fr-FR', { weekday: 'short' }) : '' };
  };
  const dayShort = (d) => new Date(d).toLocaleDateString('fr-FR', { weekday: 'short' }).replace('.', '').toUpperCase();
  const kindTile = (e, size) => (e.kind === 'claude' ? Icons.claudeTile(size)
    : `<span class="k-tile" style="width:${size}px;height:${size}px;background:${e.color}">${Icons.get(KIND[e.kind].icon, Math.round(size * .6))}</span>`);
  const dayLabel = (k) => (k === today() ? "Aujourd'hui" : k === C.addDays(today(), 1) ? 'Demain' : fmt.cap(C.fromKey(k).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })));

  // ---------- Panneau ----------
  function calendarPanel(p, ctx) {
    const now = new Date();
    let view = new Date(now.getFullYear(), now.getMonth(), 1);
    let sel = today();
    let mode = 'day'; // day | soon (7 prochains jours) | edit | cals
    let cals = null;  // vue Calendriers ouverte : { update }
    p.innerHTML = `
      <div class="cal-top">
        <span class="cal-month"></span>
        <span class="ph-act">
          <button class="btn small cal-tab" data-mode="soon">À venir</button>
          <button class="btn small cal-tab" data-mode="cals">Calendriers</button>
          <button class="cal-today" data-nav="0">Aujourd'hui</button>
          <button class="icon-btn" data-nav="-1" title="Mois précédent">${Icons.get('chevL', 17)}</button>
          <button class="icon-btn" data-nav="1" title="Mois suivant">${Icons.get('chevR', 17)}</button>
          <button class="icon-btn" data-close title="Fermer">${Icons.get('x', 17)}</button>
        </span>
      </div>
      <div class="cal-wrap">
        <div class="cal-left">
          <div class="cal-legend"></div>
          <div class="cal-dow">${['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'].map((d, i) => `<b class="${i === (now.getDay() + 6) % 7 ? 'now' : ''}">${d}</b>`).join('')}</div>
          <div class="cal-grid"></div>
        </div>
        <div class="cal-right"></div>
      </div>`;
    const grid = p.querySelector('.cal-grid'), right = p.querySelector('.cal-right'), wrap = p.querySelector('.cal-wrap');
    let byDay = new Map();

    function index() {
      const y = view.getFullYear(), m = view.getMonth();
      byDay = new Map();
      for (const e of items(fmt.dayKey(new Date(y, m, 1)), fmt.dayKey(new Date(y, m + 1, 0)))) { if (!byDay.has(e.key)) byDay.set(e.key, []); byDay.get(e.key).push(e); }
      for (const l of byDay.values()) l.sort((a, b) => (b.allDay ? 1 : 0) - (a.allDay ? 1 : 0) || a.start - b.start);
    }

    function drawGrid() {
      const y = view.getFullYear(), m = view.getMonth(), t = today();
      p.querySelector('.cal-month').textContent = fmt.cap(view.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }));
      const first = (new Date(y, m, 1).getDay() + 6) % 7, days = C.daysIn(y, m), weeks = Math.ceil((first + days) / 7);
      let html = '';
      const used = new Map();
      for (let i = 0; i < weeks * 7; i++) {
        const d = new Date(y, m, 1 - first + i);
        if (d.getMonth() !== m) { html += '<span class="c-out"></span>'; continue; }
        const k = fmt.dayKey(d), evs = byDay.get(k) || [];
        const colors = [...new Set(evs.filter((e) => e.kind !== 'birthday').map((e) => e.color))];
        evs.forEach((e) => used.set(e.kind === 'ical' ? e.sub.split(' · ')[0] || KIND.ical.label : KIND[e.kind].label, e.color));
        const bday = evs.some((e) => e.kind === 'birthday');
        const tip = evs.map((e) => e.title).join(' · ');
        html += `<button data-day="${k}" class="${k === t ? 'today' : ''} ${k === sel ? 'sel' : ''} ${k < t ? 'past' : ''} ${bday ? 'bday' : ''}" ${tip ? `title="${esc(tip)}"` : ''}>
          ${bday ? `<span class="c-cake">${Icons.get('cake', 12)}</span>` : ''}<span class="c-n num">${d.getDate()}</span>
          <span class="c-dots">${colors.slice(0, 4).map((c) => `<i style="background:${c}"></i>`).join('')}</span></button>`;
      }
      ctx.set(grid, html);
      grid.style.gridTemplateRows = `repeat(${weeks}, 1fr)`;
      ctx.set(p.querySelector('.cal-legend'), [...used].slice(0, 6).map(([l, c]) => `<span><i style="background:${c}"></i>${esc(l)}</span>`).join('') || '<span class="muted">Aucun élément ce mois-ci</span>');
    }

    // une ligne d'élément (jour ou « À venir »)
    const row = (e, i) => `
      <button class="ag-ev ${e.done ? 'done' : ''} ${e.kind === 'birthday' ? 'is-bday' : ''}" data-i="${i}" ${e.kind === 'event' || e.kind === 'birthday' || e.href ? '' : 'tabindex="-1"'}>
        <span class="ag-t num">${e.allDay ? (e.kind === 'birthday' ? '' : 'Journée') : fmt.time(e.start)}</span>
        ${kindTile(e, 28)}
        <span class="ag-body"><span class="ag-name ellipsis">${esc(e.title)}</span>${e.sub ? `<span class="ag-sub ellipsis">${e.ref && e.ref.repeat ? Icons.get('repeat', 10) + ' ' : ''}${esc(e.sub)}</span>` : ''}</span>
      </button>`;
    function bindRows(list, arr) {
      list.querySelectorAll('[data-i]').forEach((b) => (b.onclick = () => {
        const e = arr[+b.dataset.i];
        if (e.ref && e.ref.contact) setMode('edit', { remote: e });
        else if (e.ref && (e.kind === 'event' || e.kind === 'birthday')) setMode('edit', { ev: e.ref, occ: e.occ });
        else if (e.href) setMode('edit', { remote: e });
      }));
    }
    const syncNote = () => (remote.errors.length ? `<p class="ag-warn">${Icons.get('refresh', 12)} Synchro impossible : ${remote.errors.map((x) => esc(x.name)).join(', ')}. Détails dans Calendriers.</p>` : '');

    function drawDay() {
      const list = byDay.get(sel) || [], d = C.fromKey(sel);
      right.innerHTML = `<div class="ag-head"><span class="ag-title">${dayLabel(sel)}</span><span class="ag-count">${list.length ? `${list.length} élément${list.length > 1 ? 's' : ''}` : ''}</span></div>
        <div class="ag-list" data-keep-scroll></div>
        <form class="ag-add">
          <label class="ag-time" title="Heure (vide : toute la journée)">${Icons.get('clock', 13)}<input type="time" name="time"></label>
          <input name="title" placeholder="${sel === today() ? 'Nouvel événement' : 'Nouvel événement le ' + d.getDate()}" maxlength="120" autocomplete="off">
          <button type="button" class="icon-btn" data-more title="Répétition, anniversaire, rappels">${Icons.get('sliders', 14)}</button>
          <button class="ag-plus" title="Ajouter">${Icons.get('plus', 16)}</button>
        </form>`;
      const box = right.querySelector('.ag-list');
      ctx.set(box, (list.length ? list.map(row).join('') : `<div class="ag-empty">${Icons.get('calendar', 24)}<span>Journée libre</span><small>Écris un titre en bas pour ajouter un événement.</small></div>`)
        + (loading && !remote.events.length && (ctx.config.calendars || []).length ? '<p class="ag-sub" style="padding:6px">Chargement des calendriers…</p>' : '') + syncNote());
      bindRows(box, list);
      const f = right.querySelector('.ag-add');
      f.querySelector('.ag-time').addEventListener('click', () => { try { f.time.showPicker(); } catch {} });
      f.querySelector('[data-more]').onclick = () => setMode('edit', { draft: { title: f.title.value.trim(), date: sel, time: f.time.value } });
      f.onsubmit = (e) => {
        e.preventDefault();
        const title = f.title.value.trim(); if (!title) { f.title.focus(); return; }
        const time = f.time.value || '';
        local.save([...local.all(), { id: AY.uid(), title, date: sel, time, kind: 'event', repeat: null, reminders: C.defaults({ time }, ctx.config.eventReminder) }]);
        f.title.value = ''; f.time.value = '';
      };
    }

    // 7 prochains jours, puis les anniversaires à venir
    function drawSoon() {
      const t = today(), all = items(t, C.addDays(t, 6)).filter((e) => !e.done).sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : (b.allDay - a.allDay) || a.start - b.start));
      let html = '', last = '';
      all.forEach((e, i) => { if (e.key !== last) { html += `<div class="ag-day">${dayLabel(e.key)}</div>`; last = e.key; } html += row(e, i); });
      const bdays = withContacts().filter((e) => e.kind === 'birthday').map((ev) => ({ ev, k: C.next(ev, t) })).filter((x) => x.k).sort((a, b) => (a.k < b.k ? -1 : 1)).slice(0, 12);
      right.innerHTML = `<div class="ag-head"><span class="ag-title">7 prochains jours</span></div>
        <div class="ag-list" data-keep-scroll>${html || `<div class="ag-empty">${Icons.get('calendar', 24)}<span>Rien de prévu cette semaine</span></div>`}
          <div class="ag-day">Anniversaires à venir</div>
          ${bdays.length ? bdays.map(({ ev, k }) => `<div class="ag-bd"><span class="k-tile" style="background:${KIND.birthday.color}">${Icons.get('cake', 13)}</span><span class="ellipsis">${esc(C.birthdayLine(ev, k, t))}</span></div>`).join('')
            : '<p class="ag-sub" style="padding:2px 6px 8px">Aucun anniversaire. Ajoute-en un (bouton réglages à côté du titre) ou importe tes contacts.</p>'}
          <button class="btn small" data-vcf>Importer des anniversaires (.vcf)</button><small class="ag-vcf"></small>
          ${syncNote()}
        </div>`;
      bindRows(right, all);
      right.querySelector('[data-vcf]').onclick = () => AY.agendaImportVcf(right.querySelector('.ag-vcf'));
    }

    function setMode(m, arg) {
      mode = m;
      wrap.classList.toggle('full', m === 'cals');
      p.querySelectorAll('.cal-tab').forEach((b) => b.classList.toggle('on', b.dataset.mode === m));
      if (m === 'day') drawDay();
      else if (m === 'soon') drawSoon();
      else if (m === 'edit') AY.agendaEditor(right, ctx, { ...arg, date: sel, back: () => setMode('day'), reload: () => loadRemote(true) });
      else if (m === 'cals') cals = AY.agendaCalendars(right, ctx, { remote: () => remote, loading: () => !!loading, reload: () => loadRemote(true), back: () => setMode('day') });
    }
    // rafraîchissement en arrière-plan : le formulaire en cours de saisie n'est jamais redessiné
    const refresh = () => { index(); drawGrid(); if (mode === 'day') { const f = right.querySelector('.ag-add'); if (!f || !f.title.value) drawDay(); } else if (mode === 'soon') drawSoon(); else if (mode === 'cals') cals.update(); };

    grid.addEventListener('click', (e) => {
      const b = e.target.closest('[data-day]'); if (!b) return;
      sel = b.dataset.day;
      grid.querySelectorAll('.sel').forEach((x) => x.classList.remove('sel'));
      b.classList.add('sel'); grid._html = grid.innerHTML;
      setMode('day');
    });
    p.querySelectorAll('[data-nav]').forEach((b) => (b.onclick = () => {
      const k = +b.dataset.nav;
      view = k === 0 ? new Date(now.getFullYear(), now.getMonth(), 1) : new Date(view.getFullYear(), view.getMonth() + k, 1);
      if (k === 0) { sel = today(); setMode('day'); }
      index(); drawGrid();
    }));
    p.querySelectorAll('.cal-tab').forEach((b) => (b.onclick = () => setMode(mode === b.dataset.mode ? 'day' : b.dataset.mode)));

    index(); drawGrid(); setMode(openMode || 'day'); openMode = null;
    const offs = ['calendar', 'store:events', 'store:todos', 'claude'].map((ev) => ctx.bus.on(ev, refresh));
    offs.push(ctx.bus.on('config', () => { if (mode === 'cals') cals.update(); }));
    return () => offs.forEach((o) => o());
  }
  AY.calendarPanel = calendarPanel;

  // ---------- Tuile Agenda : bloc date + prochain élément (« Anniv. de Léa · demain »), sinon le nombre d'éléments du jour ----------
  AY.register({
    id: 'agenda', icon: 'calendar', name: 'Agenda', category: 'Productivité', panelWidth: 720, tile: true,
    render(el, ctx) {
      el.innerHTML = `<div class="ag-date"><span class="ag-dow"></span><span class="ag-day num"></span></div><span class="ag-lead"></span><div class="t-col ag-info"></div>`;
      const dow = el.querySelector('.ag-dow'), day = el.querySelector('.ag-day'), info = el.querySelector('.ag-info'), lead = el.querySelector('.ag-lead');
      const draw = () => {
        const n = new Date();
        dow.textContent = dayShort(n); day.textContent = n.getDate();
        const nx = upcoming();
        if (!nx) {
          const tk = today(), count = items(tk, tk).filter((e) => e.kind !== 'claude' && !e.done).length;
          ctx.set(info, `<span class="ag-tt ellipsis">${count ? `${count} élément${count > 1 ? 's' : ''}` : 'Journée libre'}</span><span class="t-sub">Agenda</span>`);
          el.classList.add('idle');
          el.dataset.tip = 'Calendrier';
          return;
        }
        el.classList.remove('idle');
        const { soon, when, title } = describe(nx);
        ctx.set(info, `<span class="ag-tt ellipsis"><span class="ag-mini" style="background:${nx.color}">${Icons.get(KIND[nx.kind].icon, 10)}</span><span class="ellipsis">${esc(title)}</span></span>
          <span class="t-sub ${!nx.allDay && soon < 15 * 60e3 ? 'soon' : ''}">${when}</span>`);
        ctx.set(lead, kindTile(nx, 26));
        el.dataset.tip = `${title} · ${when}`;
      };
      draw();
      const offs = ['calendar', 'store:events', 'store:todos', 'agenda:tick', 'config'].map((ev) => ctx.bus.on(ev, draw));
      return () => offs.forEach((o) => o());
    },
    panel: calendarPanel,
  });
})();
