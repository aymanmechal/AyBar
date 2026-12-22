// Mode cinéma : chaque écran allumé, assombri ou noir, tout de suite ou tout seul pendant un plein écran (film, jeu).
// L'état vit dans le processus principal (features/cinema) ; les réglages dans la config (cinema*).
(() => {
  let st = { active: false, fs: false, screens: [] };
  let picked = null; // écran choisi sur le plan
  const got = (s) => { if (s) { st = s; AY.bus.emit('cinema'); } };
  window.ay.cinema().then(got).catch(() => {});
  window.ay.onCinema(got);

  const cfg = () => AY.config || {};
  const LABEL = { on: 'allumé', dim: 'assombri', black: 'noir' };
  const veiled = () => st.screens.filter((s) => s.mode !== 'on');
  const summary = () => {
    const l = veiled();
    return !l.length ? (cfg().cinema ? 'automatique en plein écran' : '') : l.length === 1 ? `${l[0].name.toLowerCase()} ${LABEL[l[0].mode]}` : `${l.length} écrans éteints ou assombris`;
  };

  AY.register({
    id: 'cinema', icon: 'monitorPlay', name: 'Mode cinéma', category: 'Écran', panelWidth: 340,
    render(el, ctx) {
      el.innerHTML = Icons.get('monitorPlay', 17) + '<i class="cn-dot"></i>';
      const draw = () => {
        el.classList.toggle('cn-on', st.active);
        el.classList.toggle('cn-auto', !!cfg().cinema);
        el.dataset.tip = ['Mode cinéma', summary()].filter(Boolean).join(' · ');
        el.setAttribute('aria-label', el.dataset.tip);
      };
      const offs = [ctx.bus.on('cinema', draw), ctx.bus.on('config', draw)];
      draw();
      return () => offs.forEach((f) => f());
    },
    panel(p, ctx) {
      const { ui, esc } = ctx;
      // plan des écrans, à leur vraie place
      const map = (cur) => {
        const b = st.screens.map((s) => s.bounds);
        const x0 = Math.min(...b.map((r) => r.x)), y0 = Math.min(...b.map((r) => r.y));
        const w = Math.max(...b.map((r) => r.x + r.width)) - x0, h = Math.max(...b.map((r) => r.y + r.height)) - y0;
        const k = Math.min(292 / w, 92 / h);
        return `<div class="cn-map" style="width:${Math.round(w * k)}px;height:${Math.round(h * k)}px">${st.screens.map((s, i) => `<button class="cn-s ${s.mode}${s === cur ? ' sel' : ''}" data-pick="${s.id}" aria-pressed="${s === cur}" title="${esc(s.name)} · ${LABEL[s.mode]}"
          style="left:${Math.round((s.bounds.x - x0) * k)}px;top:${Math.round((s.bounds.y - y0) * k)}px;width:${Math.round(s.bounds.width * k)}px;height:${Math.round(s.bounds.height * k)}px;--cn-dim:${s.mode === 'dim' ? s.dim / 100 : 0}"><span><b>${i + 1}</b><small>${LABEL[s.mode]}</small></span></button>`).join('')}</div>`;
      };
      const seg = (attr, val, opts) => `<div class="seg">${opts.map(([v, l]) => `<button ${attr}="${v}" class="${val === v ? 'on' : ''}" aria-pressed="${val === v}">${l}</button>`).join('')}</div>`;
      const MODES = [['on', 'Allumé'], ['dim', 'Assombri'], ['black', 'Noir']];
      let slider = null, shown = 0;
      const draw = () => {
        if (!st.screens.length) { p.innerHTML = ui.head(Icons.get('monitorPlay', 16), 'Mode cinéma') + '<p class="empty">Lecture des écrans…</p>'; return; }
        const c = cfg(), cur = st.screens.find((s) => s.id === picked) || st.screens[1] || st.screens[0];
        // curseur en main : le reste attend qu'il soit lâché
        if (slider && shown === cur.id && document.body.classList.contains('sl-drag')) return;
        shown = cur.id;
        const sw = (key) => `<button class="switch ${c[key] ? 'on' : ''}" data-sw="${key}" role="switch" aria-checked="${!!c[key]}"></button>`;
        const one = st.screens.length === 1;
        p.innerHTML = ui.head(Icons.get('monitorPlay', 16), 'Mode cinéma')
          + map(cur)
          + ui.sec(`${esc(cur.name)}${cur.where ? ` · ${cur.where}` : ''}`,
            ui.row('Maintenant', seg('data-now', cur.mode, MODES))
            + (cur.mode === 'dim' || cur.film === 'dim' ? `<div class="cn-dim">${AY.sliderHtml('cn-sl', Icons.get('moon', 15), 'Assombrir')}</div>` : '')
            + (c.cinema && !one ? ui.row('Pendant un film', seg('data-film', cur.film, MODES), 'Plein écran ailleurs') : ''), cur.size)
          + (one ? '' : `<div class="cn-actions"><button class="btn${st.active ? '' : ' primary'}" data-all>${st.active ? 'Rallumer tous les écrans' : 'Éteindre les autres écrans'}</button></div>`)
          + ui.sec('Réglages',
            (one ? '' : ui.row('Automatique', sw('cinema'), c.hideOnFullscreen === false ? 'Active d\'abord « Masquer en plein écran » (Réglages → Dock)' : 'Film ou jeu en plein écran depuis 3 s'))
            + ui.row('Se servir d\'un écran assombri', sw('cinemaThrough'), 'Les clics passent à travers. Rallume-le d\'ici')
            + ui.row('Rallumer un écran', seg('data-wake', c.cinemaWake, [['click', 'Clic dessus'], ['mouse', 'Souris dessus']])));
        const all = p.querySelector('[data-all]');
        if (all) all.textContent = st.active ? 'Rallumer tous les écrans' : st.screens.slice(1).every((s) => s.film === 'dim') ? 'Assombrir les autres écrans' : 'Éteindre les autres écrans';
        if (all) all.onclick = async () => got(await window.ay.cinemaNow(!st.active));
        const on = (sel, fn) => p.querySelectorAll(`[${sel}]`).forEach((b) => (b.onclick = () => fn(b.getAttribute(sel))));
        on('data-pick', (v) => { picked = +v; draw(); });
        on('data-now', async (v) => got(await window.ay.cinemaScreen(cur.id, v)));
        on('data-film', async (v) => got(await window.ay.cinemaFilm(cur.id, v)));
        on('data-sw', (v) => window.ay.setConfig({ [v]: !cfg()[v] }));
        on('data-wake', (v) => window.ay.setConfig({ cinemaWake: v }));
        const sl = p.querySelector('.cn-sl');
        if (sl) sl.querySelector('[data-mute]').removeAttribute('title');
        slider = sl && AY.slider(sl, { get: () => cur.dim / 100, onSet: (v) => { cur.dim = Math.min(95, Math.max(10, Math.round(v * 100))); window.ay.cinemaDim(cur.id, cur.dim); } });
      };
      draw();
      window.ay.cinema().then(got).catch(() => {});
      const offs = [ctx.bus.on('cinema', draw), ctx.bus.on('config', draw)];
      return () => offs.forEach((f) => f());
    },
  });

  const css = document.createElement('style');
  css.textContent = `
    .w-cinema { position: relative; }
    .w-cinema.cn-on { color: var(--accent); }
    .cn-dot { display: none; position: absolute; bottom: 5px; left: 50%; width: 4px; height: 4px; margin-left: -2px; border-radius: 50%; background: currentColor; opacity: .7; }
    .w-cinema.cn-auto .cn-dot, .w-cinema.cn-on .cn-dot { display: block; }
    .w-cinema.cn-on .cn-dot { background: var(--accent); opacity: 1; }
    .cn-map { position: relative; margin: 6px auto 12px; }
    .cn-s { position: absolute; padding: 2px; color: var(--fg); }
    .cn-s span { display: flex; flex-direction: column; align-items: center; justify-content: center; width: 100%; height: 100%; border-radius: 9px; background: linear-gradient(rgb(0 0 0 / var(--cn-dim)), rgb(0 0 0 / var(--cn-dim))), var(--hover); box-shadow: inset 0 0 0 1px var(--tile-line); }
    .cn-s b { font-size: 17px; } .cn-s small { font-size: 11px; color: var(--fg2); }
    .cn-s.dim span, .cn-s.black span { color: #f3e7dc; } .cn-s.dim small, .cn-s.black small { color: #cbbcae; }
    .cn-s.black span { background: #000; }
    .cn-s.sel span { box-shadow: inset 0 0 0 2px var(--accent); }
    .cn-dim { padding: 4px 10px 8px; }
    .cn-actions { display: flex; margin: 10px 12px; } .cn-actions .btn { flex: 1; }
  `;
  document.head.appendChild(css);
})();
