// Mode cinéma : les autres écrans passent au noir ou s'assombrissent, tout seuls pendant un plein écran (film, jeu)
// ou tout de suite. L'état vit dans le processus principal (features/cinema) ; les réglages dans la config (cinema*).
(() => {
  let st = { active: false, manual: false, fs: false, screens: [] };
  let screens = 0;
  const load = () => window.ay.screens().then((l) => { screens = l.length; AY.bus.emit('cinema'); }).catch(() => {});
  window.ay.cinema().then((s) => { st = s; AY.bus.emit('cinema'); }).catch(() => {});
  window.ay.onCinema((s) => { st = s; AY.bus.emit('cinema'); });
  load();

  const cfg = () => AY.config || {};
  const veil = () => (cfg().cinemaShade === 'dim' ? (cfg().cinemaThrough ? 'assombris, utilisables' : 'assombris') : 'en noir');

  AY.register({
    id: 'cinema', icon: 'monitorPlay', name: 'Mode cinéma', category: 'Écran', panelWidth: 320,
    render(el, ctx) {
      el.innerHTML = Icons.get('monitorPlay', 17) + '<i class="cn-dot"></i>';
      const draw = () => {
        const offs = (st.screens || []).filter((s) => s.off).length;
        el.classList.toggle('cn-on', st.active || offs > 0);
        el.classList.toggle('cn-auto', !!cfg().cinema);
        el.dataset.tip = offs && !st.active ? `Mode cinéma · ${offs} écran${offs > 1 ? 's' : ''} éteint${offs > 1 ? 's' : ''}` : st.active ? `Mode cinéma · autres écrans ${veil()}` : cfg().cinema ? 'Mode cinéma · automatique en plein écran' : 'Mode cinéma';
        el.setAttribute('aria-label', el.dataset.tip);
      };
      const offs = [ctx.bus.on('cinema', draw), ctx.bus.on('config', draw)];
      draw();
      return () => offs.forEach((f) => f());
    },
    panel(p, ctx) {
      const { ui } = ctx;
      const draw = () => {
        const c = cfg(), dim = c.cinemaShade === 'dim', pass = dim && c.cinemaThrough;
        const seg = (key, opts) => `<div class="seg">${opts.map(([v, l]) => `<button data-k="${key}" data-v="${v}" class="${String(c[key]) === String(v) ? 'on' : ''}">${l}</button>`).join('')}</div>`;
        const sw = (key) => `<button class="switch ${c[key] ? 'on' : ''}" data-sw="${key}" role="switch" aria-checked="${!!c[key]}"></button>`;
        const until = st.manual ? 'Jusqu\'à ce que tu les rallumes' : 'Jusqu\'à la fin du plein écran';
        const how = st.active ? until + (pass ? '' : c.cinemaWake === 'mouse' ? ', ou souris dessus' : ', ou clic dessus')
          : c.cinema ? 'Ils s\'éteignent tout seuls pendant un film ou un jeu en plein écran' : 'Assombris-les maintenant, ou laisse le mode automatique s\'en charger';
        p.innerHTML = ui.head(Icons.get('monitorPlay', 16), 'Mode cinéma')
          + `<div class="cn-state${st.active ? ' on' : ''}"><span class="cn-ico">${Icons.get('monitorPlay', 26)}</span><div><b>${st.active ? `Autres écrans ${veil()}` : 'Autres écrans allumés'}</b><span class="muted small">${how}</span></div></div>`
          + (screens === 1 ? '<p class="muted small cn-note">Un seul écran branché : le mode cinéma agit sur les autres écrans.</p>' : '')
          + `<div class="cn-scr">${(st.screens || []).map((s) => `<div class="li${s.off ? ' off' : ''}"><span class="li-l"><b>${ctx.esc(s.name)}</b><small>${[s.where, s.size].filter(Boolean).join(' · ')}${s.off ? ' · éteint' : ''}</small></span>
              <button class="btn small${s.off ? ' primary' : ''}" data-scr="${s.id}" data-off="${s.off ? 1 : 0}">${s.off ? 'Rallumer' : 'Éteindre'}</button></div>`).join('')}</div>
            <p class="muted small cn-note">Un écran éteint passe au noir. Clique dessus pour le rallumer. Une alarme rallume tout.</p>`
          + `<div class="cn-actions"><button class="btn${st.active ? '' : ' primary'}" data-now>${st.active ? 'Rallumer les écrans' : (dim ? 'Assombrir maintenant' : 'Éteindre maintenant')}</button></div>`
          + ui.sec('Réglages',
            ui.row('Automatique en plein écran', sw('cinema'), c.hideOnFullscreen === false ? 'Active d\'abord « Masquer en plein écran » (Réglages → Dock)' : 'Film ou jeu en plein écran depuis 3 s') +
            ui.row('Autres écrans', seg('cinemaShade', [['black', 'Noirs'], ['dim', 'Assombris']])) +
            (dim ? ui.row('Assombrir', seg('cinemaDim', [[50, 'Un peu'], [70, 'Moyen'], [85, 'Beaucoup']])) +
              ui.row('Les utiliser quand même', sw('cinemaThrough'), 'Les clics passent à travers. Rallume-les ici') : '') +
            (pass ? '' : ui.row('Les rallumer', seg('cinemaWake', [['click', 'Clic dessus'], ['mouse', 'Souris dessus']]))));
        p.querySelectorAll('[data-scr]').forEach((b) => (b.onclick = async () => { st = await window.ay.cinemaScreen(+b.dataset.scr, b.dataset.off !== '1'); AY.bus.emit('cinema'); }));
        p.querySelector('[data-now]').onclick = async () => { st = await window.ay.cinemaNow(!st.active); AY.bus.emit('cinema'); };
        p.querySelectorAll('[data-sw]').forEach((b) => (b.onclick = () => window.ay.setConfig({ [b.dataset.sw]: !c[b.dataset.sw] })));
        p.querySelectorAll('[data-k]').forEach((b) => (b.onclick = () => {
          const v = b.dataset.k === 'cinemaDim' ? +b.dataset.v : b.dataset.v;
          window.ay.setConfig({ [b.dataset.k]: v });
        }));
      };
      draw();
      load();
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
    .cn-state { display: flex; align-items: center; gap: 14px; padding: 14px; margin: 4px 10px 6px; background: var(--row); border-radius: 14px; }
    .cn-ico { width: 52px; height: 52px; border-radius: 14px; display: grid; place-items: center; background: var(--hover); color: var(--fg2); flex: none; transition: background .2s, color .2s; }
    .cn-state.on .cn-ico { background: #111; color: var(--accent); }
    .cn-state b { display: block; font-size: 15px; } .cn-state span.small { display: block; margin-top: 2px; }
    .cn-note { margin: 0 14px 6px; }
    .cn-scr { margin: 4px 10px 6px; display: flex; flex-direction: column; }
    .cn-scr .li { display: flex; align-items: center; justify-content: space-between; }
    .cn-scr .li-l { display: flex; flex-direction: column; } .cn-scr small { color: var(--fg2); font-size: 11.5px; }
    .cn-scr .li.off b { color: var(--accent); }
    .cn-actions { display: flex; margin: 0 10px 8px; } .cn-actions .btn { flex: 1; }
  `;
  document.head.appendChild(css);
})();
