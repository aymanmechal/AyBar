// Timeline du jour : la journée en une barre (événements, échéances, resets Claude) et un repère « maintenant »
(() => {
  const { fmt, esc } = AY;
  Icons.add({
    calclock: '<path d="M21 7.5V6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h3.5"/><path d="M16 2v4"/><path d="M8 2v4"/><path d="M3 10h5"/><path d="M17.5 17.5 16 16.3V14"/><circle cx="16" cy="16" r="6"/>',
  });
  const MIN_LEN = 30 * 60e3; // durée affichée d'un élément sans heure de fin
  // Éléments du jour avec heure, triés ; plage affichée : 8 h - 20 h, élargie pour tout montrer
  function today() {
    const k = fmt.dayKey(Date.now());
    const all = (AY.calendarItems ? AY.calendarItems() : []).filter((e) => e.key === k && !e.done);
    const timed = all.filter((e) => !e.allDay).map((e) => ({ ...e, end: e.end > e.start ? e.end : e.start + MIN_LEN })).sort((a, b) => a.start - b.start);
    const d0 = new Date(); d0.setHours(0, 0, 0, 0);
    const hourOf = (t) => (t - d0) / 36e5;
    let h0 = 8, h1 = 20;
    for (const e of timed) { h0 = Math.min(h0, Math.floor(hourOf(e.start))); h1 = Math.max(h1, Math.ceil(hourOf(e.end))); }
    h0 = Math.max(0, Math.min(h0, new Date().getHours())); h1 = Math.min(24, Math.max(h1, new Date().getHours() + 1));
    const from = d0.getTime() + h0 * 36e5, to = d0.getTime() + h1 * 36e5;
    return { timed, allDay: all.filter((e) => e.allDay), h0, h1, from, to, x: (t) => Math.min(100, Math.max(0, ((t - from) / (to - from)) * 100)) };
  }
  const nowItem = (timed) => timed.find((e) => e.start <= Date.now() && e.end > Date.now());
  const nextItem = (timed) => timed.find((e) => e.start > Date.now());
  // barre de la journée : passé grisé, blocs colorés, repère de l'heure actuelle
  const bar = (t, cls) => `<div class="${cls}"><i class="tl-past" style="width:${t.x(Date.now())}%"></i>
      ${t.timed.map((e) => `<i class="tl-ev${e.end <= Date.now() ? ' done' : ''}" style="left:${t.x(e.start)}%;width:${Math.max(t.x(e.end) - t.x(e.start), 1.2)}%;background:${e.color}"></i>`).join('')}
      <i class="tl-now" style="left:${t.x(Date.now())}%"></i></div>`;
  const summary = (t) => {
    const cur = nowItem(t.timed), nx = nextItem(t.timed);
    if (cur) return `<b>${esc(cur.title)}</b> · jusqu'à ${fmt.time(cur.end)}`;
    if (nx) return `<b>${esc(nx.title)}</b> · dans ${fmt.until(nx.start)}`;
    return t.timed.length ? 'Plus rien aujourd\'hui' : 'Journée libre';
  };

  AY.register({
    id: 'timeline', icon: 'calclock', name: 'Timeline du jour', category: 'Productivité', tile: true, panelWidth: 360,
    render(el, ctx) {
      const draw = () => {
        const t = today();
        ctx.set(el, `<div class="t-col tl-col"><span class="t-sub ellipsis">${summary(t)}</span>${bar(t, 'tl-bar')}</div>`);
        el.dataset.tip = `Aujourd'hui · ${t.timed.length} élément${t.timed.length > 1 ? 's' : ''} avec heure` + (t.allDay.length ? ` · ${t.allDay.length} sur la journée` : '');
      };
      draw();
      const t = setInterval(draw, 60e3);
      const offs = ['calendar', 'store:events', 'store:todos', 'claude'].map((ev) => ctx.bus.on(ev, draw));
      return () => { clearInterval(t); offs.forEach((f) => f()); };
    },
    panel(p, ctx) {
      const draw = () => {
        const t = today(), now = Date.now();
        const ticks = [];
        for (let h = t.h0; h <= t.h1; h += t.h1 - t.h0 > 12 ? 3 : 2) ticks.push(`<span style="left:${t.x(t.from + (h - t.h0) * 36e5)}%">${h} h</span>`);
        const rows = [];
        let placed = false;
        const nowRow = `<div class="tl-row tl-nowrow"><span class="tl-t num">${fmt.time(now)}</span><span class="tl-dot"></span><span class="tl-b"><b>Maintenant</b></span></div>`;
        for (const e of t.timed) {
          if (!placed && e.start > now) { rows.push(nowRow); placed = true; }
          const state = e.end <= now ? 'past' : e.start <= now ? 'cur' : '';
          rows.push(`<div class="tl-row ${state}"><span class="tl-t num">${fmt.time(e.start)}</span><span class="tl-dot" style="background:${e.color}"></span>
            <span class="tl-b"><b class="ellipsis">${esc(e.title)}</b><small class="ellipsis">${[e.kind === 'ical' || e.end - e.start !== MIN_LEN ? `${fmt.time(e.start)} – ${fmt.time(e.end)}` : '', e.sub].filter(Boolean).map(esc).join(' · ')}</small></span></div>`);
        }
        if (!placed) rows.push(nowRow);
        const date = fmt.cap(new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }));
        p.innerHTML = ctx.ui.head(Icons.get('calclock', 16), "Aujourd'hui", esc(date))
          + `<div class="tl-big">${bar(t, 'tl-bar tl-bar-big')}<div class="tl-ticks">${ticks.join('')}</div></div>`
          + `<div class="tl-sum small">${summary(t)}</div>`
          + (t.allDay.length ? `<div class="chips tl-all">${t.allDay.map((e) => `<span class="chip"><i style="background:${e.color}"></i>${esc(e.title)}</span>`).join('')}</div>` : '')
          + `<div class="tl-list" data-keep-scroll>${rows.join('')}</div>`
          + `<div class="sy-actions"><button class="btn small" data-act="agenda">${Icons.get('plus', 12)} Ajouter dans l'agenda</button></div>`;
        p.querySelector('[data-act=agenda]').onclick = () => AY.togglePanel('agenda', document.querySelector('.w-agenda:not(.idle)') || document.querySelector('.w-clock') || ctx.panelAnchor, true);
      };
      draw();
      const t = setInterval(draw, 30e3);
      const offs = ['calendar', 'store:events', 'store:todos', 'claude'].map((ev) => ctx.bus.on(ev, draw));
      return () => { clearInterval(t); offs.forEach((f) => f()); };
    },
  });

  const css = document.createElement('style');
  css.textContent = `
    .w-timeline { width: calc(190 * var(--u)); }
    .tl-col { gap: 4px; }
    .tl-col .t-sub b { color: var(--fg); font-weight: 650; }
    .tl-bar { position: relative; height: 6px; border-radius: 6px; background: var(--ring-bg); overflow: hidden; }
    .tl-bar i { position: absolute; top: 0; bottom: 0; display: block; }
    .tl-past { left: 0; background: color-mix(in srgb, var(--fg) 14%, transparent); }
    .tl-ev { border-radius: 3px; min-width: 3px; }
    .tl-ev.done { opacity: .45; }
    .tl-now { width: 2px; margin-left: -1px; background: var(--fg); border-radius: 2px; }
    .tl-big { margin: 2px 14px 0; }
    .tl-bar-big { height: 16px; border-radius: 8px; }
    .tl-bar-big .tl-ev { top: 2px; bottom: 2px; border-radius: 4px; }
    .tl-ticks { position: relative; height: 16px; font-size: 10px; color: var(--fg2); }
    .tl-ticks span { position: absolute; top: 3px; transform: translateX(-50%); white-space: nowrap; }
    .tl-ticks span:first-child { transform: none; } .tl-ticks span:last-child { transform: translateX(-100%); }
    .tl-sum { padding: 6px 14px 8px; color: var(--fg2); } .tl-sum b { color: var(--fg); }
    .tl-all { padding: 0 18px 8px; } .tl-all .chip i { display: inline-block; width: 8px; height: 8px; border-radius: 50%; margin-right: 6px; }
    .tl-list { display: flex; flex-direction: column; margin: 0 10px; max-height: 300px; overflow-y: auto; }
    .tl-row { position: relative; display: grid; grid-template-columns: 42px 14px 1fr; align-items: center; gap: 6px; padding: 6px 4px; border-radius: 10px; }
    .tl-row::before { content: ''; position: absolute; left: 58px; top: 0; bottom: 0; width: 2px; background: var(--sep); }
    .tl-row:first-child::before { top: 50%; } .tl-row:last-child::before { bottom: 50%; }
    .tl-t { font-size: 11.5px; color: var(--fg2); text-align: right; }
    .tl-dot { position: relative; z-index: 1; width: 10px; height: 10px; border-radius: 50%; background: var(--fg2); box-shadow: 0 0 0 3px var(--panel); justify-self: center; }
    .tl-b { display: flex; flex-direction: column; min-width: 0; line-height: 1.25; } .tl-b b { font-size: 12.5px; font-weight: 600; } .tl-b small { font-size: 11px; color: var(--fg2); }
    .tl-row.past { opacity: .5; }
    .tl-row.cur { background: var(--row); }
    .tl-nowrow .tl-dot { background: var(--accent); }
    .tl-nowrow .tl-t, .tl-nowrow b { color: var(--accent); }
  `;
  document.head.appendChild(css);
})();
