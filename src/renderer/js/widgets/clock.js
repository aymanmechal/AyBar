// Horloge + Agenda + Calendrier : un seul calendrier pour tout ce qui a une date
// (événements locaux, calendriers iCal, todos avec échéance, réinitialisations des limites Claude).
(() => {
  const { fmt } = AY;
  const KIND = {
    event: { label: 'Événements', color: '#0a84ff', icon: 'calendar' },
    ical: { label: 'Calendriers', color: '#7d7aff', icon: 'calendar' },
    todo: { label: 'Échéances', color: '#ff9f0a', icon: 'check' },
    claude: { label: 'Réinitialisations Claude', color: '#d97757' },
  };
  const CAL_COLORS = ['#7d7aff', '#30d158', '#ff9f0a', '#ff453a', '#bf5af2', '#64d2ff'];
  let remote = { events: [], errors: [] };

  async function loadRemote(force) {
    if (!AY.config || !(AY.config.calendars || []).length) { remote = { events: [], errors: [] }; AY.bus.emit('calendar'); return; }
    try { remote = await window.ay.calendarEvents(force); } catch (e) { console.error('calendrier', e); }
    AY.bus.emit('calendar');
  }
  setTimeout(() => loadRemote(), 2000);
  setInterval(() => loadRemote(), 15 * 60e3);
  AY.bus.on('config', (() => { let prev = ''; return (c) => { const k = JSON.stringify(c.calendars || []); if (k !== prev) { if (prev) loadRemote(true); prev = k; } }; })());

  const local = {
    all: () => AY.store.get('events', []),
    save: (l) => AY.store.set('events', l),
  };

  // Toutes les entrées datées : { key, start, allDay, title, color, kind, sub, ref }
  function collect() {
    const out = [];
    for (const e of local.all()) {
      const d = fmt.fromKey(e.date);
      if (e.time) { const [h, m] = e.time.split(':'); d.setHours(+h, +m); }
      out.push({ key: e.date, start: d.getTime(), allDay: !e.time, title: e.title, color: KIND.event.color, kind: 'event', ref: e, sub: 'AyBar' });
    }
    for (const e of remote.events) {
      const lastKey = fmt.dayKey(e.allDay ? e.end - 1 : Math.max(e.end, e.start));
      const d = new Date(e.start);
      for (let n = 0; n < 60; n++, d.setDate(d.getDate() + 1)) {
        const k = fmt.dayKey(d);
        if (k > lastKey) break;
        out.push({ key: k, start: e.start, end: e.end, allDay: e.allDay || n > 0, title: e.title, color: e.color || KIND.ical.color, kind: 'ical', sub: [e.cal, e.location].filter(Boolean).join(' · ') });
      }
    }
    if (AY.Todos) for (const t of AY.Todos.all()) {
      if (!t.due) continue;
      out.push({ key: t.due, start: AY.Todos.dueTs(t), allDay: !t.time, title: t.text, color: AY.Todos.overdue(t) ? '#ff453a' : KIND.todo.color, kind: 'todo', ref: t, done: t.done, sub: 'Tâche' });
    }
    const accs = (AY.claude && AY.claude.accounts) || [];
    for (const a of accs) {
      const who = accs.length > 1 && AY.claudeLabel ? ` · ${AY.claudeLabel(a)}` : '';
      if (a.weekly && a.weekly.resetsAt) out.push({ key: fmt.dayKey(a.weekly.resetsAt), start: a.weekly.resetsAt, title: `Claude : limite hebdo réinitialisée${who}`, color: KIND.claude.color, kind: 'claude', sub: `${a.weekly.pct}% utilisés` });
    }
    return out;
  }
  AY.calendarItems = collect;

  // Nouvel abonnement iCal : lien vérifié, nom deviné (Google, Outlook, iCloud), couleur suivante de la palette
  AY.newCalendar = (name, url, list) => {
    url = String(url || '').trim();
    if (!/^(https?|webcal):\/\/\S+$/i.test(url)) return { error: 'Le lien doit commencer par https:// ou webcal://' };
    if (list.some((c) => c.url === url)) return { error: 'Ce calendrier est déjà ajouté' };
    const host = (/(google|outlook|live|icloud|apple)/i.exec(url) || [])[1];
    const guess = host ? { google: 'Google', outlook: 'Outlook', live: 'Outlook', icloud: 'iCloud', apple: 'iCloud' }[host.toLowerCase()] : 'Calendrier ' + (list.length + 1);
    return { cal: { name: String(name || '').trim() || guess, url, color: CAL_COLORS[list.length % CAL_COLORS.length] } };
  };

  // Rappel avant les événements avec heure (délai choisi dans les Réglages, 10 min par défaut ; continue pendant la veille)
  // gardé (rechargement du dock, mise à jour, redémarrage) : un rappel n'arrive qu'une fois
  const notified = new Set(AY.store.get('event.notified', []));
  AY.alarm(() => {
    const now = Date.now(), before = AY.config ? AY.config.eventReminder : 10;
    if (!before || AY.secondary) return; // rappel : dock principal seulement
    for (const e of collect()) {
      if (e.allDay || (e.kind !== 'event' && e.kind !== 'ical')) continue;
      const id = e.title + e.start;
      if (e.start - now <= before * 60e3 && e.start > now - 60e3 && !notified.has(id)) {
        notified.add(id);
        AY.store.set('event.notified', [...notified].slice(-200));
        AY.notify(`Dans ${fmt.until(e.start)} · ${fmt.time(e.start)}`, e.title);
      }
    }
  }, 30e3);

  function upcoming() {
    const now = Date.now();
    return collect().filter((e) => (e.kind === 'event' || e.kind === 'ical' || (e.kind === 'todo' && !e.done && !e.allDay)) && !e.allDay && e.start > now - 5 * 60e3 && e.start - now < 7 * 86400e3)
      .sort((a, b) => a.start - b.start)[0];
  }
  const dayShort = (d) => new Date(d).toLocaleDateString('fr-FR', { weekday: 'short' }).replace('.', '').toUpperCase();
  // Petite tuile d'icône d'un élément (comme les logos d'apps du calendrier lumabar)
  const kindTile = (e, size) => (e.kind === 'claude' ? Icons.claudeTile(size)
    : `<span class="k-tile" style="width:${size}px;height:${size}px;background:${e.color}">${Icons.get(KIND[e.kind].icon, Math.round(size * .6))}</span>`);

  // ---------- Panneau calendrier (partagé par Horloge et Agenda) ----------
  function calendarPanel(p, ctx) {
    const now = new Date();
    const today = fmt.dayKey(now);
    let view = new Date(now.getFullYear(), now.getMonth(), 1);
    let sel = today;
    let calView = false; // vue « Calendriers » (abonnements iCal) dans la colonne de droite

    p.innerHTML = `
      <div class="cal-top">
        <span class="cal-month"></span>
        <span class="ph-act">
          <button class="btn small cal-cals" data-cals>Calendriers</button>
          <button class="cal-today" data-nav="0">Aujourd'hui</button>
          <button class="icon-btn" data-nav="-1" title="Mois précédent">${Icons.get('chevL', 17)}</button>
          <button class="icon-btn" data-nav="1" title="Mois suivant">${Icons.get('chevR', 17)}</button>
          <button class="icon-btn" data-close title="Fermer">${Icons.get('x', 17)}</button>
        </span>
      </div>
      <div class="cal-wrap">
        <div class="cal-left">
          <div class="cal-legend">${Object.values(KIND).map((k) => `<span><i style="background:${k.color}"></i>${k.label}</span>`).join('')}</div>
          <div class="cal-dow">${['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'].map((d, i) => `<b class="${i === (now.getDay() + 6) % 7 ? 'now' : ''}">${d}</b>`).join('')}</div>
          <div class="cal-grid"></div>
        </div>
        <div class="cal-right">
          <div class="ag-pane">
            <div class="ag-head"><span class="ag-title"></span><span class="ag-count"></span></div>
            <div class="ag-list" data-keep-scroll></div>
            <form class="ag-add">
              <label class="ag-time">${Icons.get('clock', 13)}<input type="time" name="time"></label>
              <input name="title" placeholder="Nouvel événement" maxlength="120" autocomplete="off">
              <button class="ag-plus" title="Ajouter">${Icons.get('plus', 16)}</button>
            </form>
          </div>
          <div class="cals-pane" hidden></div>
        </div>
      </div>`;
    const grid = p.querySelector('.cal-grid');
    const list = p.querySelector('.ag-list');
    const form = p.querySelector('.ag-add');
    const agPane = p.querySelector('.ag-pane'), calsPane = p.querySelector('.cals-pane');

    let byDay = new Map();
    const index = () => {
      byDay = new Map();
      for (const e of collect()) { if (!byDay.has(e.key)) byDay.set(e.key, []); byDay.get(e.key).push(e); }
      for (const l of byDay.values()) l.sort((a, b) => (b.allDay ? 1 : 0) - (a.allDay ? 1 : 0) || a.start - b.start);
    };

    function drawGrid() {
      const y = view.getFullYear(), m = view.getMonth();
      p.querySelector('.cal-month').textContent = fmt.cap(view.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }));
      const first = (new Date(y, m, 1).getDay() + 6) % 7;
      const days = new Date(y, m + 1, 0).getDate();
      const weeks = Math.ceil((first + days) / 7);
      let html = '';
      for (let i = 0; i < weeks * 7; i++) {
        const d = new Date(y, m, 1 - first + i);
        if (d.getMonth() !== m) { html += '<span class="c-out"></span>'; continue; }
        const k = fmt.dayKey(d);
        const evs = byDay.get(k) || [];
        const main = evs.find((e) => e.kind !== 'claude') || evs[0];
        const top = main ? `<span class="c-ev">${kindTile(main, 20)}${evs.length > 1 ? `<span class="c-more">+${evs.length - 1}</span>` : ''}</span>` : '';
        const dot = main ? `<i class="c-dot" style="background:${main.color}"></i>` : '';
        html += `<button data-day="${k}" class="${k === today ? 'today' : ''} ${k === sel ? 'sel' : ''} ${k < today ? 'past' : ''}">${dot}${top}<span class="c-n num">${d.getDate()}</span></button>`;
      }
      ctx.set(grid, html);
      grid.style.gridTemplateRows = `repeat(${weeks}, 1fr)`;
    }

    // Sélection d'un jour : on ne touche qu'aux classes + à l'agenda (aucun re-rendu de la grille)
    function select(k) {
      sel = k;
      grid.querySelectorAll('.sel').forEach((b) => b.classList.remove('sel'));
      const b = grid.querySelector(`[data-day="${k}"]`);
      if (b) { b.classList.add('sel'); grid._html = grid.innerHTML; }
      drawAgenda();
    }

    function drawAgenda() {
      const items = byDay.get(sel) || [];
      const d = fmt.fromKey(sel);
      p.querySelector('.ag-title').textContent = sel === today ? "Aujourd'hui" : sel === fmt.dayKey(Date.now() + 86400e3) ? 'Demain' : fmt.cap(d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }));
      p.querySelector('.ag-count').textContent = items.length ? `${items.length} élément${items.length > 1 ? 's' : ''}` : '';
      form.title.placeholder = sel === today ? "Nouvel événement" : `Nouvel événement le ${d.getDate()}`;
      ctx.set(list, (items.length ? items.map((e, i) => `
        <div class="ag-ev ${e.done ? 'done' : ''} ${e.allDay ? 'allday' : ''}">
          <span class="ag-t num">${e.allDay ? 'Journée' : fmt.time(e.start)}</span>
          ${e.allDay ? `<span class="ag-bar" style="background:${e.color}"></span>` : kindTile(e, 30)}
          <div class="ag-body"><span class="ag-name ellipsis">${ctx.esc(e.title)}</span>${e.sub ? `<span class="ag-sub ellipsis">${ctx.esc(e.sub)}</span>` : ''}</div>
          ${e.kind === 'event' ? `<button class="icon-btn del" data-del="${i}" title="Supprimer">${Icons.get('trash', 13)}</button>` : ''}
        </div>`).join('') : `<div class="ag-empty">${Icons.get('calendar', 26)}<span>Rien de prévu</span></div>`) +
        (remote.errors.length ? `<p class="small" style="color:var(--warn);padding:0 4px">Synchro impossible : ${remote.errors.map((x) => ctx.esc(x.name)).join(', ')}</p>` : ''));
      list.querySelectorAll('[data-del]').forEach((b) => (b.onclick = () => {
        const ref = items[+b.dataset.del].ref, before = local.all();
        local.save(before.filter((x) => x.id !== ref.id));
        AY.undo(p, 'Événement supprimé', () => local.save(AY.undo.reinsert(local.all(), before, new Set([ref.id]))));
      }));
    }

    // Vue Calendriers : abonnements iCal (Google, Outlook, iCloud…). Ajout : même règle que dans les Réglages (AY.newCalendar)
    function drawCals() {
      const cals = ctx.config.calendars || [];
      calsPane.innerHTML = `<div class="ag-head"><span class="ag-title">Calendriers</span><button class="icon-btn" data-back title="Retour">${Icons.get('chevL', 15)}</button></div>
        <div class="cals-list">${cals.length ? cals.map((c, i) => `<div class="cals-row"><i style="background:${c.color || CAL_COLORS[i % CAL_COLORS.length]}"></i>
          <div class="ag-body"><span class="ag-name ellipsis">${ctx.esc(c.name || 'Calendrier')}</span><span class="ag-sub ellipsis">${ctx.esc(c.url)}</span></div>
          <button class="icon-btn" data-rm="${i}" title="Retirer">${Icons.get('trash', 13)}</button></div>`).join('')
        : '<p class="muted small" style="padding:4px 6px;line-height:1.5">Colle le lien iCal secret d\'un agenda Google, Outlook ou iCloud. Lecture seule, actualisé toutes les 15 min.</p>'}</div>
        <form class="cals-add"><input class="input" name="name" placeholder="Nom (ex. Travail)" maxlength="40"><input class="input" name="url" placeholder="https://…/basic.ics" required><button class="btn primary small">Ajouter</button></form>
        <small class="cal-err"></small>`;
      calsPane.querySelector('[data-back]').onclick = () => toggleCals(false);
      calsPane.querySelectorAll('[data-rm]').forEach((b) => (b.onclick = () => window.ay.setConfig({ calendars: cals.filter((_, i) => i !== +b.dataset.rm) })));
      const f = calsPane.querySelector('.cals-add');
      f.onsubmit = (e) => {
        e.preventDefault();
        const r = AY.newCalendar(f.name.value, f.url.value, cals);
        if (r.error) { f.url.focus(); f.url.style.borderColor = 'var(--bad)'; calsPane.querySelector('.cal-err').textContent = r.error; return; }
        window.ay.setConfig({ calendars: [...cals, r.cal] });
      };
    }
    function toggleCals(on) {
      calView = on;
      agPane.hidden = on; calsPane.hidden = !on;
      p.querySelector('[data-cals]').classList.toggle('on', on);
      if (on) drawCals();
    }

    const refresh = () => { index(); drawGrid(); drawAgenda(); };

    grid.addEventListener('click', (e) => {
      const b = e.target.closest('[data-day]'); if (!b) return;
      if (calView) toggleCals(false);
      select(b.dataset.day);
    });
    p.querySelectorAll('[data-nav]').forEach((b) => (b.onclick = () => {
      const k = +b.dataset.nav;
      if (k === 0) { view = new Date(now.getFullYear(), now.getMonth(), 1); sel = today; drawGrid(); drawAgenda(); return; }
      view = new Date(view.getFullYear(), view.getMonth() + k, 1);
      drawGrid();
    }));
    p.querySelector('[data-cals]').onclick = () => toggleCals(!calView);
    form.querySelector('.ag-time').addEventListener('click', () => { try { form.time.showPicker(); } catch {} });
    form.onsubmit = (e) => {
      e.preventDefault();
      const title = form.title.value.trim(); if (!title) { form.title.focus(); return; }
      local.save([...local.all(), { id: AY.uid(), title, date: sel, time: form.time.value || '', end: '' }]);
      form.title.value = ''; form.time.value = '';
    };

    refresh();
    // Mises à jour en arrière-plan : on garde la saisie en cours, rien ne bouge si rien n'a changé
    const offs = ['calendar', 'store:events', 'store:todos', 'claude'].map((ev) => ctx.bus.on(ev, refresh));
    offs.push(ctx.bus.on('config', () => { if (calView) drawCals(); }));
    return () => offs.forEach((o) => o());
  }

  const PANEL_W = 720;

  // ---------- Tuile Horloge : « SAMEDI / 21 nov. » + « 11:09 / ☀ 12° » (comme lumabar) ----------
  AY.register({
    id: 'clock', name: 'Horloge', category: 'Météo & heure', panelWidth: PANEL_W, tile: true,
    render(el, ctx) {
      el.innerHTML = `<div class="ck-l"><span class="ck-dow"></span><span class="ck-date"></span></div><div class="ck-r"><span class="ck-time num"></span><span class="ck-wx"></span></div>`;
      const dow = el.querySelector('.ck-dow'), date = el.querySelector('.ck-date'), time = el.querySelector('.ck-time'), wx = el.querySelector('.ck-wx');
      const draw = () => {
        const d = new Date();
        dow.textContent = d.toLocaleDateString('fr-FR', { weekday: 'long' }).toUpperCase();
        date.textContent = d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }).replace('.', '');
        time.textContent = fmt.time(d, ctx.config.clockSeconds);
        el.classList.toggle('ck-sec', !!ctx.config.clockSeconds); el.classList.toggle('ck-12', !!ctx.config.clock12h);
        const w = AY.weatherNow && AY.weatherNow(11);
        ctx.set(wx, w ? `${w.icon}<span class="num">${w.temp}°</span>` : '');
        el.dataset.tip = fmt.cap(d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })) + ` · semaine ${fmt.week(d)}`;
      };
      draw();
      // à la minute pile (ou chaque seconde si les secondes sont affichées)
      let iv;
      const step = () => (ctx.config.clockSeconds && !AY.asleep ? 1000 : 60000); // en veille (jeu plein écran) : à la minute
      const tick = () => { draw(); iv = setTimeout(tick, step() - (Date.now() % step()) + 20); };
      const to = setTimeout(tick, step() - (Date.now() % step()) + 20);
      const off = ctx.bus.on('weather', draw);
      const now = () => { clearTimeout(to); clearTimeout(iv); tick(); };
      const offC = ctx.bus.on('config', now); // secondes ou 12 h changés : tout de suite
      const offS = ctx.bus.on('asleep', (v) => { if (!v) now(); }); // au réveil : l'heure juste sans attendre la minute
      return () => { clearTimeout(to); clearTimeout(iv); off(); offC(); offS(); };
    },
    panel: calendarPanel,
  });

  // ---------- Tuile Agenda : bloc date + prochain événement (comme lumabar) ----------
  AY.register({
    id: 'agenda', name: 'Agenda', category: 'Productivité', panelWidth: PANEL_W, tile: true,
    render(el, ctx) {
      el.innerHTML = `<div class="ag-date"><span class="ag-dow"></span><span class="ag-day num"></span></div><span class="ag-lead"></span><div class="t-col ag-info"></div>`;
      const dow = el.querySelector('.ag-dow'), day = el.querySelector('.ag-day'), info = el.querySelector('.ag-info'), lead = el.querySelector('.ag-lead');
      const draw = () => {
        const n = new Date();
        dow.textContent = dayShort(n); day.textContent = n.getDate();
        const nx = upcoming();
        if (!nx) {
          const tk = fmt.dayKey(Date.now());
          const todayCount = collect().filter((e) => e.key === tk && e.kind !== 'claude' && !e.done).length;
          ctx.set(info, `<span class="ag-tt ellipsis">${todayCount ? `${todayCount} élément${todayCount > 1 ? 's' : ''}` : 'Rien de prévu'}</span><span class="t-sub">Agenda</span>`);
          el.classList.add('idle');
          el.dataset.tip = 'Calendrier';
          return;
        }
        el.classList.remove('idle');
        const soon = nx.start - Date.now();
        const isToday = fmt.dayKey(nx.start) === fmt.dayKey(Date.now());
        const when = soon <= 0 ? 'en cours' : `${isToday ? '' : dayShort(nx.start).toLowerCase() + ' '}${fmt.time(nx.start)}${soon < 12 * 3600e3 ? ` · dans ${fmt.until(nx.start)}` : ''}`;
        ctx.set(info, `<span class="ag-tt ellipsis"><span class="ag-mini" style="background:${nx.color}">${Icons.get(KIND[nx.kind].icon, 10)}</span><span class="ellipsis">${ctx.esc(nx.title)}</span></span>
          <span class="t-sub ${soon < 15 * 60e3 ? 'soon' : ''}">${when}</span>`);
        ctx.set(lead, kindTile(nx, 26));
        el.dataset.tip = `${nx.title} · ${fmt.time(nx.start)}`;
      };
      draw();
      const t = setInterval(draw, 30e3);
      const offs = ['calendar', 'store:events', 'store:todos'].map((ev) => ctx.bus.on(ev, draw));
      return () => { clearInterval(t); offs.forEach((o) => o()); };
    },
    panel: calendarPanel,
  });

  const css = document.createElement('style');
  css.textContent = `
    /* tuile horloge */
    .w-clock { min-width: calc(132 * var(--u)); justify-content: space-between !important; gap: 8px; }
    .w-clock.ck-sec { min-width: calc(165 * var(--u)); }   /* largeur minimale pour « 12:59:59 PM » : la tuile ne bouge pas chaque seconde, et le texte n'est jamais coupé */
    .w-clock.ck-12 { min-width: calc(167 * var(--u)); }
    .w-clock.ck-sec.ck-12 { min-width: calc(195 * var(--u)); }
    .w-clock .ck-time { font-variant-numeric: tabular-nums; }
    .ck-l, .ck-r { display: flex; flex-direction: column; justify-content: center; line-height: 1.12; }
    .ck-r { align-items: flex-end; }
    .ck-dow { font-size: 9.5px; font-weight: 800; color: var(--bad); letter-spacing: .03em; }
    .ck-date { font-size: 13px; font-weight: 700; }
    .ck-time { font-size: 15px; font-weight: 700; letter-spacing: -.2px; }
    .ck-wx { display: flex; align-items: center; gap: 3px; font-size: 10.5px; font-weight: 600; color: var(--fg2); min-height: 12px; }
    body[data-size="small"] .ck-time { font-size: 13.5px; } body[data-size="small"] .ck-date { font-size: 11.5px; } body[data-size="small"] .ck-dow { font-size: 8.5px; } body[data-size="small"] .ck-wx { display: none; }
    body[data-size="large"] .ck-time { font-size: 17px; } body[data-size="large"] .ck-date { font-size: 14px; } body[data-size="large"] .ck-dow { font-size: 10.5px; }
    /* tuile agenda */
    .w-agenda { width: calc(186 * var(--u)); padding-left: 4px !important; transition: width .3s var(--ease), background .15s; }
    /* sans événement, l'Agenda collé à l'Horloge se cache (sauf en personnalisation) */
    body:not(.ay-edit) .w-agenda.idle:has(+ .w-clock) { display: none !important; }
    /* Agenda + Horloge = un seul bloc (comme lumabar : prochain événement collé à la date) */
    .w-agenda:not(.idle):has(+ .w-clock) { border-top-right-radius: 3px; border-bottom-right-radius: 3px; margin-right: -2px; }
    .w-agenda:not(.idle) + .w-clock { border-top-left-radius: 3px; border-bottom-left-radius: 3px; }
    .ag-date { width: calc(var(--item-h) - 8px); height: calc(var(--item-h) - 8px); border-radius: calc(var(--tile-r) - 2px); background: var(--hover); display: flex; flex-direction: column; align-items: center; justify-content: center; line-height: 1; flex: none; }
    .ag-dow { font-size: 8px; font-weight: 800; color: var(--bad); letter-spacing: .03em; }
    .ag-day { font-size: 14px; font-weight: 700; margin-top: 1px; }
    /* collé à l'horloge : la date y est déjà, on montre le logo de l'élément à la place */
    .ag-lead { display: none; flex: none; }
    .w-agenda:has(+ .w-clock) .ag-date { display: none; }
    .w-agenda:has(+ .w-clock) .ag-lead { display: flex; }
    .w-agenda:has(+ .w-clock) .ag-mini { display: none; }
    .ag-info { min-width: 0; flex: 1; }
    .ag-tt { min-width: 0; font-size: 12px; font-weight: 700; display: flex; align-items: center; gap: 5px; line-height: 1.2; }
    .ag-mini { width: 14px; height: 14px; border-radius: 4px; display: grid; place-items: center; color: #fff; flex: none; }
    .w-agenda .t-sub.soon { color: var(--warn); font-weight: 600; }
    body[data-size="large"] .ag-tt { font-size: 13px; } body[data-size="large"] .ag-day { font-size: 16px; }

    .k-tile { display: grid; place-items: center; flex: none; border-radius: 28%; color: #fff; box-shadow: inset 0 1px 0 rgba(255,255,255,.22); }

    /* panneau calendrier façon lumabar */
    .panel[data-panel="clock"], .panel[data-panel="agenda"] { overflow: hidden; }
    .cal-top { display: flex; align-items: center; gap: 8px; padding: 18px 16px 4px 20px; }
    .cal-month { font-family: var(--font-num); font-size: 24px; font-weight: 750; letter-spacing: -.6px; }
    .cal-top .ph-act { gap: 4px; }
    .cal-cals { border-radius: 99px; padding: 6px 14px; }
    .cal-cals.on { background: var(--accent); color: var(--accent-fg); }
    .cal-today { color: var(--accent); font-weight: 600; padding: 6px 10px; border-radius: 99px; }
    .cal-today:hover { background: var(--hover); }
    .cal-wrap { display: grid; grid-template-columns: 1fr 260px; gap: 14px; padding: 6px 16px 16px 20px; height: 430px; }
    .cal-left { display: flex; flex-direction: column; min-height: 0; }
    .cal-legend { display: flex; flex-wrap: wrap; gap: 4px 14px; font-size: 11.5px; color: var(--fg2); margin: 2px 0 12px; }
    .cal-legend span { display: inline-flex; align-items: center; gap: 6px; }
    .cal-legend i { width: 7px; height: 7px; border-radius: 50%; }
    .cal-dow { display: grid; grid-template-columns: repeat(7, 1fr); gap: 6px; margin-bottom: 6px; }
    .cal-dow b { text-align: center; font-size: 10.5px; font-weight: 700; color: var(--fg2); padding: 5px 0; border-radius: 99px; background: var(--row); text-transform: uppercase; letter-spacing: .03em; }
    .cal-dow b.now { color: var(--fg); background: var(--hover); }
    .cal-grid { flex: 1; display: grid; grid-template-columns: repeat(7, 1fr); gap: 6px; min-height: 0; }
    .cal-grid button { position: relative; border-radius: 12px; background: var(--row); display: flex; flex-direction: column; align-items: center; justify-content: flex-end; gap: 3px; padding-bottom: 6px; transition: background .12s; }
    .cal-grid button:hover { background: var(--hover); }
    .cal-grid .c-n { font-size: 15px; font-weight: 650; }
    .cal-grid button.past .c-n { color: var(--fg2); font-weight: 500; }
    .cal-grid button.today .c-n { color: var(--accent); font-weight: 800; }
    .cal-grid button.sel { box-shadow: inset 0 0 0 2px var(--accent); }
    .cal-grid .c-ev { display: flex; align-items: center; gap: 3px; }
    .cal-grid .c-more { font-size: 9.5px; font-weight: 700; color: var(--fg2); background: var(--hover); border-radius: 99px; padding: 2px 5px; }
    .cal-grid .c-dot { position: absolute; top: 5px; right: 5px; width: 6px; height: 6px; border-radius: 50%; }
    .cal-grid button.past .k-tile, .cal-grid button.past .brand-tile { opacity: .75; }
    .cal-right { display: flex; flex-direction: column; background: var(--row); border-radius: 16px; padding: 14px 10px 10px; min-height: 0; }
    .ag-pane, .cals-pane { display: flex; flex-direction: column; min-height: 0; flex: 1; }
    .ag-pane[hidden], .cals-pane[hidden] { display: none; }
    .ag-head { display: flex; align-items: center; gap: 8px; padding: 0 4px 10px 6px; }
    .ag-title { font-weight: 750; font-size: 15px; flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .ag-count { font-size: 11.5px; color: var(--fg2); }
    .ag-list { flex: 1; overflow: auto; display: flex; flex-direction: column; gap: 2px; min-height: 0; }
    .ag-ev { display: flex; align-items: center; gap: 9px; padding: 7px 6px; border-radius: 10px; transition: background .12s; }
    .ag-ev:hover { background: var(--hover); }
    .ag-t { width: 42px; font-size: 11.5px; color: var(--fg2); flex: none; }
    .ag-bar { width: 3px; height: 26px; border-radius: 3px; flex: none; margin: 0 13px 0 14px; }
    .ag-body { flex: 1; min-width: 0; display: flex; flex-direction: column; }
    .ag-name { font-weight: 600; font-size: 12.5px; }
    .ag-sub { font-size: 11px; color: var(--fg2); }
    .ag-ev.done .ag-name { text-decoration: line-through; color: var(--fg2); }
    .ag-ev .del { opacity: 0; width: 24px; height: 24px; } .ag-ev:hover .del, .ag-ev:focus-within .del { opacity: 1; }
    .ag-empty { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; color: var(--fg3); padding: 30px 0; }
    .ag-add { display: flex; align-items: center; gap: 4px; margin-top: 8px; padding: 4px; border-radius: 99px; background: var(--hover); }
    .ag-add input { background: none; border: 0; outline: none; font-size: 12px; min-width: 0; }
    .ag-add input[name=title] { flex: 1; padding: 6px 4px; }
    .ag-add input[name=title]::placeholder { color: var(--fg3); }
    .ag-time { display: flex; align-items: center; gap: 4px; padding: 4px 8px; border-radius: 99px; background: var(--row); color: var(--fg2); cursor: pointer; flex: none; }
    .ag-time input { width: 44px; font-size: 11.5px; }
    .ag-time input::-webkit-calendar-picker-indicator { display: none; }
    .ag-plus { width: 28px; height: 28px; border-radius: 50%; background: var(--tile-hover); color: var(--fg); display: grid; place-items: center; flex: none; transition: background .15s; }
    .ag-plus:hover { background: var(--accent); color: var(--accent-fg); }
    .cals-list { flex: 1; overflow: auto; display: flex; flex-direction: column; gap: 2px; }
    .cals-row { display: flex; align-items: center; gap: 9px; padding: 7px 6px; border-radius: 10px; }
    .cals-row > i { width: 10px; height: 10px; border-radius: 50%; flex: none; }
    .cals-add { display: flex; flex-direction: column; gap: 6px; margin-top: 8px; }
  `;
  document.head.appendChild(css);
})();
