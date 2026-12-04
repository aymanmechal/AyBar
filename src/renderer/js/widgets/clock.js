// Horloge : jour, date, heure et météo. Son panneau est le calendrier de l'agenda (agenda.js).
(() => {
  const { fmt } = AY;

  // ---------- Tuile Horloge : « SAMEDI / 21 nov. » + « 11:09 / ☀ 12° » ----------
  AY.register({
    id: 'clock', icon: 'clock', name: 'Horloge', category: 'Météo & heure', panelWidth: 720, tile: true,
    render(el, ctx) {
      el.innerHTML = `<div class="ck-l"><span class="ck-dow"></span><span class="ck-date"></span></div><div class="ck-r"><span class="ck-time num"></span><span class="ck-wx"></span></div><div class="ck-nx" hidden></div>`;
      const dow = el.querySelector('.ck-dow'), date = el.querySelector('.ck-date'), time = el.querySelector('.ck-time'), wx = el.querySelector('.ck-wx'), nxEl = el.querySelector('.ck-nx');
      const draw = () => {
        const d = new Date();
        dow.textContent = d.toLocaleDateString('fr-FR', { weekday: 'long' }).toUpperCase();
        date.textContent = d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }).replace('.', '');
        // secondes plus petites et plus pâles : l'heure et les minutes restent ce qu'on lit d'abord
        const hm = fmt.time(d), ampm = hm.match(/\s?[AP]M$/) || [''];
        ctx.set(time, ctx.config.clockSeconds ? `${hm.slice(0, hm.length - ampm[0].length)}<small class="ck-s">:${String(d.getSeconds()).padStart(2, '0')}</small>${ampm[0]}` : hm);
        el.classList.toggle('ck-sec', !!ctx.config.clockSeconds); el.classList.toggle('ck-12', !!ctx.config.clock12h);
        const w = AY.weatherNow && AY.weatherNow(11);
        ctx.set(wx, w ? `${w.icon}<span class="num">${w.temp}°</span>` : '');
        // prochain élément de l'agenda, en petit (sauf si la tuile Agenda est déjà dans la barre) ; après demain, une ligne pâle
        const nx = !(ctx.config.widgets || []).includes('agenda') && AY.agendaNext && AY.agendaNext();
        nxEl.hidden = !nx;
        nxEl.classList.toggle('far', !!nx && nx.far);
        ctx.set(nxEl, !nx ? '' : nx.far ? `<i style="background:${nx.color}"></i><span class="ck-nt ellipsis">${nx.day} · ${AY.esc(nx.title)}</span>`
          : `<i style="background:${nx.color}"></i><span class="ck-nt ellipsis">${AY.esc(nx.title)}</span><span class="ck-nw ellipsis${nx.soon < 15 * 60e3 && nx.soon > -36e5 ? ' soon' : ''}">${nx.when}</span>`);
        el.dataset.tip = `${nx ? `${nx.title} · ${nx.when} · ` : ''}${fmt.greet(d)} · ${d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })} · semaine ${fmt.week(d)}`;
      };
      draw();
      // à la minute pile (ou chaque seconde si les secondes sont affichées)
      let iv;
      const step = () => (ctx.config.clockSeconds && !AY.asleep ? 1000 : 60000); // en veille (jeu plein écran) : à la minute
      const tick = () => { draw(); iv = setTimeout(tick, step() - (Date.now() % step()) + 20); };
      const to = setTimeout(tick, step() - (Date.now() % step()) + 20);
      const off = ctx.bus.on('weather', draw);
      const offA = ['calendar', 'store:events', 'agenda:tick'].map((ev) => ctx.bus.on(ev, draw));
      const now = () => { clearTimeout(to); clearTimeout(iv); tick(); };
      const offC = ctx.bus.on('config', now); // secondes ou 12 h changés : tout de suite
      const offS = ctx.bus.on('asleep', (v) => { if (!v) now(); }); // au réveil : l'heure juste sans attendre la minute
      return () => { clearTimeout(to); clearTimeout(iv); off(); offC(); offS(); offA.forEach((o) => o()); };
    },
    panel: (p, ctx) => AY.calendarPanel(p, ctx), // agenda.js
  });

  const css = document.createElement('style');
  css.textContent = `
    /* tuile horloge */
    .w-clock { min-width: calc(132 * var(--u)); justify-content: space-between !important; gap: 8px; }
    .w-clock.ck-sec { min-width: calc(142 * var(--u)); }   /* largeur minimale pour « MERCREDI » et « 23:59:59 » (secondes en petit) : la tuile ne bouge pas chaque seconde, et le texte n'est jamais coupé */
    .w-clock.ck-12 { min-width: calc(167 * var(--u)); }
    .w-clock.ck-sec.ck-12 { min-width: calc(170 * var(--u)); }
    .w-clock .ck-time { font-variant-numeric: tabular-nums; }
    .ck-s { font-size: .7em; font-weight: 600; color: var(--fg2); letter-spacing: 0; }
    .ck-l, .ck-r { display: flex; flex-direction: column; justify-content: center; line-height: 1.12; }
    .ck-r { align-items: flex-end; }
    .ck-nx { display: grid; grid-template-columns: 3px minmax(0, 1fr); grid-template-rows: auto auto; column-gap: 7px; align-items: center; max-width: calc(130 * var(--u));
      padding-left: 9px; border-left: 1px solid var(--sep); line-height: 1.15; }
    .ck-nx i { grid-row: 1 / 3; align-self: stretch; border-radius: 2px; }
    .ck-nt, .ck-nw { grid-column: 2; min-width: 0; }
    .ck-nt { font-size: 11.5px; font-weight: 600; }
    .ck-nw { font-size: 10.5px; color: var(--fg2); }
    .ck-nx.far { grid-template-rows: auto; }
    .ck-nx.far i { grid-row: 1; height: 12px; align-self: center; }
    .ck-nx.far .ck-nt { font-weight: 500; color: var(--fg2); }
    .ck-nw.soon { color: var(--bad); font-weight: 600; }
    body[data-size="small"] .ck-nw { display: none; }
    .ck-dow { font-size: 9.5px; font-weight: 800; color: var(--bad); letter-spacing: .03em; }
    .ck-date { font-size: 13px; font-weight: 700; }
    .ck-time { font-size: 15px; font-weight: 700; letter-spacing: -.2px; }
    .ck-wx { display: flex; align-items: center; gap: 3px; font-size: 10.5px; font-weight: 600; color: var(--fg2); min-height: 12px; }
    body[data-size="small"] .ck-time { font-size: 13.5px; } body[data-size="small"] .ck-date { font-size: 11.5px; } body[data-size="small"] .ck-dow { font-size: 8.5px; } body[data-size="small"] .ck-wx { display: none; }
    body[data-size="large"] .ck-time { font-size: 17px; } body[data-size="large"] .ck-date { font-size: 14px; } body[data-size="large"] .ck-dow { font-size: 10.5px; }
  `;
  document.head.appendChild(css);
})();
