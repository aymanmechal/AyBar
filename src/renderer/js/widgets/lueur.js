// Lueur : les LED RGB de l'utilisateur, par l'API locale de son app Lueur (lue par le processus principal, features/lueur).
// Tuile : ampoule et petite bande aux couleurs des LED en ce moment. Panneau : aperçu en direct des bandes autour de
// l'écran, marche / arrêt, mode (écran, couleur, éteint), ambiance, Ciné automatique, source, couleur, luminosité,
// interrupteur et rôle de chaque appareil, notifications lumineuses ; Lueur fermé : le lancer.
(() => {
  const { esc } = AY;
  const NAME = 'Lueur'; // nom affiché de l'app
  const RELEASES = 'https://github.com/aymanmechal/Lueur/releases/latest';
  Icons.add({
    lueur: 'M176,232a8,8,0,0,1-8,8H88a8,8,0,0,1,0-16h80A8,8,0,0,1,176,232Zm40-128a87.55,87.55,0,0,1-33.64,69.21A16.24,16.24,0,0,0,176,186v6a16,16,0,0,1-16,16H96a16,16,0,0,1-16-16v-6a16,16,0,0,0-6.23-12.66A87.59,87.59,0,0,1,40,104.49C39.74,56.83,78.26,17.14,125.88,16A88,88,0,0,1,216,104Zm-16,0a72,72,0,0,0-73.74-72c-39,.92-70.47,33.39-70.26,72.39a71.65,71.65,0,0,0,27.64,56.3A32,32,0,0,1,96,186v6h64v-6a32.15,32.15,0,0,1,12.47-25.35A71.65,71.65,0,0,0,200,104Zm-16.11-9.34a57.6,57.6,0,0,0-46.56-46.55,8,8,0,0,0-2.66,15.78c16.57,2.79,30.63,16.85,33.44,33.45A8,8,0,0,0,176,104a9,9,0,0,0,1.35-.11A8,8,0,0,0,183.89,94.66Z', // Phosphor
  });
  const PROFILES = [['leger', 'Léger'], ['equilibre', 'Équilibré'], ['cine', 'Ciné']];
  const MODES = [['ambilight', 'Écran'], ['static', 'Couleur'], ['off', 'Éteint']];
  // rôle « off » de Lueur : il laisse l'appareil comme il est (dernière couleur), il ne l'éteint pas
  const ROLES = [['sync', 'Écran'], ['color', 'Couleur'], ['off', 'Lueur n\'y touche pas']];
  const SWATCHES = ['ff6b45', 'ff2d55', 'ffb020', 'ffe14d', '4ade80', '00e5ff', '3a7bff', 'a855f7', 'ffffff'];
  const TYPE_ICON = { mouse: 'mouse', keyboard: 'keyboard', gamepad: 'gamepad', dram: 'ram', motherboard: 'cpu', gpu: 'cpu', cooler: 'wind',
    headset: 'headphones', speaker: 'speaker', ledstrip: 'desktop', case: 'desktop', light: 'lueur' };
  let st = { up: false, installed: null, status: null, devices: [], preview: null }, err = '';
  const set = (s) => { st = s; AY.bus.emit('lueur'); };
  window.ay.onLueur(set);
  const lit = () => st.up && st.status.mode !== 'off';
  const label = (list, k) => (list.find((p) => p[0] === k) || [])[1] || '';
  const summary = () => {
    if (!st.up) return st.installed === false ? 'Non installé' : 'Non lancé';
    const s = st.status;
    if (s.mode === 'off') return 'Éteint';
    if (s.mode === 'static') return 'Couleur fixe';
    if (s.mode === 'manual') return 'Piloté par une app';
    return s.auto && s.video ? 'Ciné (vidéo en plein écran)' : label(PROFILES, s.active) || 'Écran';
  };
  const cmd = async (c, v) => { err = await window.ay.lueurCmd(c, v).catch(() => 'Erreur inattendue'); AY.bus.emit('lueur'); };
  const launch = (open) => window.ay.lueurLaunch(open).then((ok) => { err = ok ? '' : `${NAME} est introuvable sur ce PC.`; AY.bus.emit('lueur'); });

  // « rrggbbrrggbb… » -> ['rgb(…)', …] : la teinte de chaque LED à pleine intensité (sur un écran sombre, les LED sont
  // presque noires et l'aperçu ne montrerait rien) ; une LED éteinte reste sombre
  const cols = (h) => (h ? h.match(/.{6}/g).map((c) => {
    const v = [0, 2, 4].map((i) => parseInt(c.slice(i, i + 2), 16)), m = Math.max(...v);
    return m < 3 ? 'rgb(40, 40, 40)' : `rgb(${v.map((x) => Math.round(x * 255 / m)).join(', ')})`;
  }) : []);
  const grad = (dir, c) => (c.length ? `linear-gradient(${dir}, ${c.length === 1 ? `${c[0]}, ${c[0]}` : c.join(', ')})` : 'none');
  const sample = (c, n) => (c.length <= n ? c : Array.from({ length: n }, (_, i) => c[Math.floor((i + 0.5) * c.length / n)]));
  // bande autour d'un écran (LED 0 en bas à gauche) : gauche de bas en haut, haut de gauche à droite, droite de haut en bas
  function sides(pv) {
    const c = cols(pv && (pv.outer || pv.inner || pv.all));
    const nl = Math.round(c.length * 14 / 54), nt = Math.round(c.length * 26 / 54);
    return { l: grad('to top', c.slice(0, nl)), t: grad('to right', c.slice(nl, nl + nt)), r: grad('to bottom', c.slice(nl + nt)), c };
  }

  AY.register({
    id: 'lueur', icon: 'lueur', name: NAME, category: 'Apps', panelWidth: 340, win: true,
    actions: () => [
      { label: lit() ? 'Éteindre les LED' : 'Allumer les LED', enabled: st.up, run: () => cmd('toggle') },
      { label: st.up ? `Ouvrir ${NAME}` : `Lancer ${NAME}`, enabled: st.installed !== false, run: () => launch(st.up) },
    ],
    render(el, ctx) {
      el.innerHTML = Icons.get('lueur', 17) + '<i class="lu-bar"></i><i class="lu-warn"></i>';
      const bar = el.querySelector('.lu-bar');
      const draw = () => {
        el.classList.toggle('lu-on', lit());
        el.classList.toggle('lu-down', !st.up);
        el.classList.toggle('lu-bad', st.up && !st.status.openrgb);
        const c = lit() ? sample(cols(st.preview && (st.preview.outer || st.preview.all)), 8) : [];
        bar.style.background = c.length ? grad('to right', c) : '';
        el.dataset.tip = `${NAME} · ${summary()}${lit() ? ` · ${st.status.brightness} %` : ''}${st.up && !st.status.openrgb ? ' · OpenRGB non connecté' : ''}`;
      };
      const off = ctx.bus.on('lueur', draw);
      window.ay.lueur(false).then(set).catch(() => {});
      draw();
      return off;
    },
    panel(p, ctx) {
      const { ui } = ctx;
      const seg = (attr, list) => `<div class="seg lu-seg">${list.map(([k, l]) => `<button data-${attr}="${k}">${l}</button>`).join('')}</div>`;
      p.innerHTML = ui.head(Icons.get('lueur', 16), esc(NAME), '', `<button class="icon-btn" data-open title="Ouvrir ${esc(NAME)}">${Icons.get('external', 15)}</button>`)
        + `<div class="lu-down-box"></div>
          <div class="lu-main">
            <div class="lu-hero">
              <div class="lu-scr"><i class="lu-s lu-l"></i><i class="lu-s lu-t"></i><i class="lu-s lu-r"></i>
                <div class="lu-mid"><button class="lu-pw" data-pw>${Icons.get('power', 20)}</button><b></b><span class="muted small"></span></div>
              </div>
            </div>
            <div class="lu-modes">${seg('mode', MODES)}</div>
            <div class="lu-amb">${ui.sec('Ambiance', `<div class="lu-pad">${seg('pr', PROFILES)}</div>`)}
              ${ui.row('Ciné tout seul en plein écran', '<button class="switch" data-auto role="switch"></button>', '<span class="lu-auto-sub"></span>')}
              ${ui.row('Source', seg('src', [['pc', 'Écran du PC'], ['tiktok', 'Vidéo TikTok']]))}</div>
            <div class="lu-col">${ui.sec('Couleur', `<div class="lu-sw">${SWATCHES.map((c) => `<button data-c="${c}" style="--c:#${c}" aria-label="#${c}"></button>`).join('')}
              <label class="lu-pick" title="Autre couleur">${Icons.get('drop', 14)}<input type="color"></label></div>`)}</div>
            <div class="lu-sl-row">${AY.sliderHtml('lu-sl', Icons.get('sun', 16), 'Luminosité')}</div>
            <div class="lu-devs"></div>
            <div class="lu-notif"></div>
          </div>
          <p class="lu-err"></p>
          <div class="lu-foot"></div>`;
      const q = (s) => p.querySelector(s);
      const sl = q('.lu-sl');
      sl.querySelector('[data-mute]').removeAttribute('title');
      AY.slider(sl, { get: () => (st.status ? st.status.brightness / 100 : 0), onSet: (v) => cmd('brightness', Math.round(v * 100)) });
      q('.lu-pick input').addEventListener('input', (e) => cmd('color', e.target.value.slice(1)));
      // #panel est permanent : l'écouteur part avec le panneau, sinon chaque ouverture en ajoutait un (Lueur lancé 6 fois)
      const ac = new AbortController();
      p.addEventListener('click', (e) => {
        const b = e.target.closest('button');
        if (!b || !p.contains(b)) return;
        const d = b.dataset;
        if ('open' in d) { launch(true); ctx.closePanel(); } else if ('pw' in d) cmd('toggle');
        else if (d.mode) cmd('mode', d.mode);
        else if (d.pr) cmd('profile', d.pr);
        else if (d.src) cmd('source', d.src);
        else if ('auto' in d) cmd('auto', !st.status.auto);
        else if ('notif' in d) cmd('notif', !st.status.notif);
        else if (d.c) cmd('color', d.c);
        else if ('devon' in d) { const k = b.closest('[data-key]').dataset.key, x = st.devices.find((v) => v.key === k); if (x) cmd('device-on', { key: k, on: !x.on }); }
        else if (d.role) cmd('device', { key: b.closest('[data-key]').dataset.key, role: d.role });
        else if (d.launch) launch(d.launch === 'open');
        else if ('get' in d) { window.ay.open(RELEASES); ctx.closePanel(); }
      }, { signal: ac.signal });
      // luminosité d'un appareil : le % suit le curseur, Lueur reçoit la valeur au lâcher
      p.addEventListener('input', (e) => { const r = e.target.closest('.lu-db input'); if (r) r.nextElementSibling.textContent = r.value + ' %'; }, { signal: ac.signal });
      p.addEventListener('change', (e) => {
        const r = e.target.closest('.lu-db input');
        if (r) cmd('device-bright', { key: r.closest('[data-key]').dataset.key, v: +r.value });
      }, { signal: ac.signal });
      const scr = { l: q('.lu-l'), t: q('.lu-t'), r: q('.lu-r'), box: q('.lu-scr') };
      const paint = (pv) => {
        const s = sides(lit() ? pv : null);
        scr.l.style.background = s.l; scr.t.style.background = s.t; scr.r.style.background = s.r;
        scr.box.classList.toggle('dark', !s.c.length);
      };
      const on = (sel, attr, v) => p.querySelectorAll(sel).forEach((b) => { const x = b.dataset[attr] === v; b.classList.toggle('on', x); b.setAttribute('aria-pressed', x); });
      const draw = () => {
        q('.lu-main').hidden = !st.up;
        q('[data-open]').hidden = st.installed === false;
        ctx.set(q('.lu-down-box'), st.up ? '' : st.installed === false
          ? `<p class="empty">${esc(NAME)} n'est pas installé sur ce PC.</p><div class="lu-acts"><button class="btn small" data-get>Télécharger ${esc(NAME)}</button></div>`
          : `<p class="empty">${esc(NAME)} n'est pas lancé.</p><div class="lu-acts"><button class="btn small primary" data-launch="start">Lancer ${esc(NAME)}</button><button class="btn small" data-launch="open">Ouvrir la fenêtre</button></div>`);
        q('.lu-err').textContent = err;
        if (!st.up) { ctx.set(q('.lu-foot'), ''); return; }
        const s = st.status;
        paint(st.preview);
        q('.lu-hero').classList.toggle('on', lit());
        q('[data-pw]').setAttribute('aria-label', lit() ? 'Éteindre les LED' : 'Allumer les LED');
        q('[data-pw]').title = q('[data-pw]').getAttribute('aria-label');
        q('.lu-mid b').textContent = lit() ? summary() : 'Éteint';
        q('.lu-mid span').textContent = lit() ? `${s.brightness} %` : '';
        on('[data-mode]', 'mode', s.mode);
        q('.lu-amb').hidden = s.mode !== 'ambilight';
        q('.lu-col').hidden = s.mode !== 'static';
        on('[data-pr]', 'pr', s.profile);
        on('[data-src]', 'src', s.source);
        q('[data-auto]').classList.toggle('on', s.auto); q('[data-auto]').setAttribute('aria-checked', s.auto);
        q('.lu-auto-sub').textContent = s.auto && s.video ? 'Vidéo en plein écran : Ciné en ce moment' : 'Films et séries en plein écran';
        on('[data-c]', 'c', s.color);
        if (document.activeElement !== q('.lu-pick input')) q('.lu-pick input').value = '#' + s.color;
        q('.lu-pick').style.setProperty('--c', '#' + s.color);
        sl.sync(s.brightness / 100);
        const devName = (d) => d.name.charAt(0).toUpperCase() + d.name.slice(1);
        const devSub = (d) => [`${d.n} LED`, d.role === 'effects' ? 'effets seulement' : '',
          !d.on ? 'Éteint' : d.dark ? (d.from ? `Éteint jusqu'à ${d.from}` : 'Éteint par ses horaires') : ''].filter(Boolean).join(' · ');
        ctx.set(q('.lu-devs'), st.devices.length ? ui.sec('Appareils', st.devices.map((d) => `<div class="li lu-dev${d.on ? '' : ' lu-dev-off'}" data-key="${esc(d.key)}">
            <span class="lu-dev-ic">${Icons.get(TYPE_ICON[d.type] || 'lueur', 16)}</span>
            <span class="li-l ellipsis">${esc(devName(d))}<small>${esc(devSub(d))}</small></span>
            <button class="switch ${d.on ? 'on' : ''}" data-devon role="switch" aria-checked="${d.on}" aria-label="${d.on ? 'Éteindre' : 'Allumer'} ${esc(devName(d))}" title="${d.on ? 'Éteindre' : 'Allumer'}"></button>
            ${d.on ? `<div class="lu-roles"><div class="seg lu-seg small">${ROLES.map(([k, l]) => `<button data-role="${k}" class="${d.role === k ? 'on' : ''}" aria-pressed="${d.role === k}">${l}</button>`).join('')}</div>
              <label class="lu-db">${Icons.get('sun', 14)}<input type="range" min="0" max="100" step="5" value="${d.bright}" aria-label="Luminosité de ${esc(devName(d))}"><b>${d.bright} %</b></label></div>` : ''}</div>`).join(''), String(st.devices.length)) : '');
        ctx.set(q('.lu-notif'), ui.row('Notifications lumineuses', `<button class="switch ${s.notif ? 'on' : ''}" data-notif role="switch" aria-checked="${s.notif}"></button>`,
          s.notifApps.length ? s.notifApps.map((a) => `<i class="lu-nd" style="background:#${a.color || 'ff6b45'}"></i>${esc(a.label)}`).join(' ') : 'Une app qui t\'écrit fait respirer tes LED'));
        ctx.set(q('.lu-foot'), ui.foot(esc([s.openrgb ? 'OpenRGB connecté' : '⚠ OpenRGB non connecté', `${s.leds} LED`, lit() && s.fps ? `${s.fps} i/s` : '', `processeur ${String(s.cpu).replace('.', ',')} %`].filter(Boolean).join(' · ')),
          s.update ? `<button class="btn small" data-open title="Ouvrir ${esc(NAME)} pour l'installer">Mise à jour ${esc(s.update)}</button>` : `<span class="muted small">v${esc(s.version)}</span>`));
        q('.lu-foot').classList.toggle('bad', !s.openrgb);
      };
      err = '';
      draw();
      window.ay.lueur(true).then(set).catch(() => {});
      // aperçu en direct tant que le panneau est ouvert
      let alive = true;
      const live = async () => {
        if (!alive) return;
        if (!AY.asleep && lit()) { const pv = await window.ay.lueurPreview().catch(() => null); if (alive && pv) paint(pv); }
        setTimeout(live, 700);
      };
      setTimeout(live, 700);
      const off = ctx.bus.on('lueur', draw);
      return () => { alive = false; off(); ac.abort(); };
    },
  });

  const css = document.createElement('style');
  css.textContent = `
    .w-lueur { position: relative; }
    .w-lueur.lu-down { opacity: .6; }
    .lu-bar { display: none; position: absolute; bottom: 4px; left: 50%; width: 18px; height: 3px; margin-left: -9px; border-radius: 3px; }
    .w-lueur.lu-on .lu-bar { display: block; }
    .w-lueur.lu-on .lu-bar[style=""], .w-lueur.lu-on .lu-bar:not([style]) { background: var(--accent); }
    .lu-warn { display: none; position: absolute; top: 5px; right: 5px; width: 6px; height: 6px; border-radius: 50%; background: var(--bad); }
    .w-lueur.lu-bad .lu-warn { display: block; }
    .lu-hero { padding: 6px 18px 4px; }
    .lu-scr { position: relative; height: 128px; margin: 8px 6px 6px; border-radius: 12px; background: var(--row); box-shadow: inset 0 0 0 1px var(--sep); display: grid; place-items: center; }
    .lu-s { position: absolute; border-radius: 4px; transition: opacity .3s; }
    .lu-s::after { content: ''; position: absolute; inset: -4px; background: inherit; filter: blur(9px); opacity: .85; border-radius: inherit; }
    .lu-l { left: -7px; top: 6px; bottom: 6px; width: 4px; } .lu-r { right: -7px; top: 6px; bottom: 6px; width: 4px; } .lu-t { top: -7px; left: 6px; right: 6px; height: 4px; }
    .lu-scr.dark .lu-s { opacity: 0; }
    .lu-mid { display: flex; flex-direction: column; align-items: center; gap: 4px; text-align: center; }
    .lu-mid b { font-size: 14px; } .lu-mid span:empty { display: none; }
    .lu-pw { width: 44px; height: 44px; border-radius: 14px; display: grid; place-items: center; background: var(--hover); color: var(--fg2); transition: background .2s, color .2s; margin-bottom: 4px; }
    .lu-hero.on .lu-pw { background: var(--accent); color: var(--accent-fg); }
    .lu-modes { display: flex; padding: 6px 18px 2px; } .lu-modes .seg { flex: 1; } .lu-modes .seg button { flex: 1; }
    .lu-pad { padding: 0 18px 6px; display: flex; } .lu-pad .seg { flex: 1; } .lu-pad .seg button { flex: 1; }
    .lu-amb .li .seg button, .lu-seg.small button { padding: 4px 8px; font-size: 11.5px; }
    .lu-sw { display: flex; flex-wrap: wrap; gap: 8px; padding: 0 18px 8px; align-items: center; }
    .lu-sw button, .lu-pick { width: 26px; height: 26px; border-radius: 50%; background: var(--c); box-shadow: inset 0 0 0 1px rgba(0,0,0,.18); transition: scale var(--t-fast) var(--ease); }
    .lu-sw button:hover { scale: 1.1; }
    .lu-sw button.on { box-shadow: 0 0 0 2px var(--panel), 0 0 0 4px var(--fg); }
    .lu-pick { position: relative; display: grid; place-items: center; color: #fff; cursor: pointer; overflow: hidden; }
    .lu-pick svg { filter: drop-shadow(0 1px 1px rgba(0,0,0,.5)); }
    .lu-pick input { position: absolute; inset: 0; opacity: 0; cursor: pointer; }
    .lu-sl-row { margin: 8px 18px 4px; }
    .lu-dev { gap: 10px; flex-wrap: wrap; } .lu-roles { flex-basis: 100%; padding-left: 26px; } .lu-db { display: flex; align-items: center; gap: 8px; margin-top: 6px; color: var(--fg2); } .lu-db input { flex: 1; accent-color: var(--accent); } .lu-db b { width: 38px; text-align: right; font-size: 11.5px; font-weight: 600; } .lu-dev-off .li-l, .lu-dev-off .lu-dev-ic { opacity: .6; } .lu-dev .li-l { flex: 1; min-width: 0; } .lu-dev .li-l small { display: block; color: var(--fg3); font-size: 11px; }
    .lu-dev-ic { color: var(--fg2); display: grid; place-items: center; flex: none; }
    .lu-nd { display: inline-block; width: 7px; height: 7px; border-radius: 50%; margin: 0 3px 0 2px; }
    .lu-acts { display: flex; gap: 8px; justify-content: center; margin: 0 10px 12px; }
    .lu-err { margin: 6px 18px 0; color: var(--bad); font-size: 12px; }
    .lu-err:empty { display: none; }
    .lu-foot.bad .pf > span { color: var(--bad); }
  `;
  document.head.appendChild(css);
})();
