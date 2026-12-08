// Lueur : les LED RGB de l'utilisateur, par l'API locale de son app Lueur (lue par le processus principal, features/lueur).
// Tuile : ampoule, allumée quand Lueur éclaire. Panneau : marche / arrêt, ambiance, luminosité, effets à jouer ou
// arrêter, ouvrir Lueur ; Lueur fermé : le lancer.
(() => {
  const { esc } = AY;
  const NAME = 'Lueur'; // nom affiché de l'app
  const RELEASES = 'https://github.com/aymanmechal/Lueur/releases/latest';
  Icons.add({
    lueur: 'M176,232a8,8,0,0,1-8,8H88a8,8,0,0,1,0-16h80A8,8,0,0,1,176,232Zm40-128a87.55,87.55,0,0,1-33.64,69.21A16.24,16.24,0,0,0,176,186v6a16,16,0,0,1-16,16H96a16,16,0,0,1-16-16v-6a16,16,0,0,0-6.23-12.66A87.59,87.59,0,0,1,40,104.49C39.74,56.83,78.26,17.14,125.88,16A88,88,0,0,1,216,104Zm-16,0a72,72,0,0,0-73.74-72c-39,.92-70.47,33.39-70.26,72.39a71.65,71.65,0,0,0,27.64,56.3A32,32,0,0,1,96,186v6h64v-6a32.15,32.15,0,0,1,12.47-25.35A71.65,71.65,0,0,0,200,104Zm-16.11-9.34a57.6,57.6,0,0,0-46.56-46.55,8,8,0,0,0-2.66,15.78c16.57,2.79,30.63,16.85,33.44,33.45A8,8,0,0,0,176,104a9,9,0,0,0,1.35-.11A8,8,0,0,0,183.89,94.66Z', // Phosphor
  });
  const PROFILES = [['leger', 'Léger'], ['equilibre', 'Équilibré'], ['cine', 'Ciné']];
  const MODES = { static: 'Couleur fixe', manual: 'Effets seulement' };
  let st = { up: false, installed: null, status: null, effects: [] }, err = '';
  const set = (s) => { st = s; AY.bus.emit('lueur'); };
  window.ay.onLueur(set);
  const lit = () => st.up && st.status.mode !== 'off';
  const profile = (k) => (PROFILES.find((p) => p[0] === k) || [])[1] || '';
  const summary = () => (!st.up ? (st.installed === false ? 'Non installé' : 'Non lancé') : !lit() ? 'Éteint'
    : MODES[st.status.mode] || profile(st.status.active) || 'Allumé');
  const cmd = async (c, v) => { err = await window.ay.lueurCmd(c, v).catch(() => 'Erreur inattendue'); AY.bus.emit('lueur'); };
  const launch = (open) => window.ay.lueurLaunch(open).then((ok) => { err = ok ? '' : `${NAME} est introuvable sur ce PC.`; AY.bus.emit('lueur'); });
  const playing = (fx) => st.status && st.status.playing.find((p) => p.name === fx.name);

  AY.register({
    id: 'lueur', icon: 'lueur', name: NAME, category: 'Apps', panelWidth: 320, win: true,
    actions: () => [
      { label: lit() ? 'Éteindre les LED' : 'Allumer les LED', enabled: st.up, run: () => cmd('toggle') },
      { label: st.up ? `Ouvrir ${NAME}` : `Lancer ${NAME}`, enabled: st.installed !== false, run: () => launch(st.up) },
    ],
    render(el, ctx) {
      el.innerHTML = Icons.get('lueur', 17) + '<i class="lu-dot"></i>';
      const draw = () => {
        el.classList.toggle('lu-on', lit());
        el.classList.toggle('lu-down', !st.up);
        el.dataset.tip = `${NAME} · ${summary()}`;
      };
      const off = ctx.bus.on('lueur', draw);
      window.ay.lueur(false).then(set).catch(() => {});
      draw();
      return off;
    },
    panel(p, ctx) {
      p.innerHTML = ctx.ui.head(Icons.get('lueur', 16), esc(NAME), '', `<button class="icon-btn" data-open title="Ouvrir ${esc(NAME)}">${Icons.get('external', 15)}</button>`)
        + `<div class="lu-down-box"></div>
          <div class="lu-main">
            <div class="lu-state"><button class="lu-pw" data-pw></button><div><b></b><span class="muted small"></span></div></div>
            <div class="sec"><div class="sec-h">Ambiance</div><div class="chips lu-chips">${PROFILES.map(([k, l]) => `<button class="chip" data-pr="${k}">${l}</button>`).join('')}</div></div>
            <div class="lu-sl-row">${AY.sliderHtml('lu-sl', Icons.get('sun', 16), 'Luminosité')}</div>
            <div class="sec"><div class="sec-h">Effets</div><div class="lu-fxs"></div></div>
          </div>
          <p class="lu-err"></p>`;
      const q = (s) => p.querySelector(s);
      q('[data-open]').onclick = () => { launch(true); ctx.closePanel(); };
      q('[data-pw]').onclick = () => cmd('toggle');
      p.querySelectorAll('[data-pr]').forEach((b) => (b.onclick = () => cmd('profile', b.dataset.pr)));
      const sl = q('.lu-sl');
      sl.querySelector('[data-mute]').removeAttribute('title');
      AY.slider(sl, { get: () => (st.status ? st.status.brightness / 100 : 0), onSet: (v) => cmd('brightness', Math.round(v * 100)) });
      q('.lu-fxs').onclick = (e) => {
        const b = e.target.closest('[data-fx]');
        const fx = b && st.effects[+b.dataset.fx];
        if (!fx) return;
        const pl = playing(fx);
        if (pl) cmd('stop', pl.channel); else cmd('play', fx.name);
      };
      q('.lu-down-box').onclick = (e) => {
        const b = e.target.closest('[data-launch]');
        if (b) launch(b.dataset.launch === 'open');
        else if (e.target.closest('[data-get]')) { window.ay.open(RELEASES); ctx.closePanel(); }
      };
      const draw = () => {
        q('.lu-main').hidden = !st.up;
        q('[data-open]').hidden = st.installed === false;
        ctx.set(q('.lu-down-box'), st.up ? '' : st.installed === false
          ? `<p class="empty">${esc(NAME)} n'est pas installé sur ce PC.</p><div class="lu-acts"><button class="btn small" data-get>Télécharger ${esc(NAME)}</button></div>`
          : `<p class="empty">${esc(NAME)} n'est pas lancé.</p><div class="lu-acts"><button class="btn small primary" data-launch="start">Lancer ${esc(NAME)}</button><button class="btn small" data-launch="open">Ouvrir la fenêtre</button></div>`);
        q('.lu-err').textContent = err;
        if (!st.up) return;
        const s = st.status;
        q('.lu-state').classList.toggle('on', lit());
        q('[data-pw]').innerHTML = Icons.get('power', 20);
        q('[data-pw]').setAttribute('aria-label', lit() ? 'Éteindre les LED' : 'Allumer les LED');
        q('[data-pw]').title = q('[data-pw]').getAttribute('aria-label');
        q('.lu-state b').textContent = lit() ? 'Allumé' : 'Éteint';
        q('.lu-state span').textContent = [lit() ? summary() : '', s.openrgb ? '' : 'OpenRGB non connecté', s.version ? 'v' + s.version : ''].filter(Boolean).join(' · ');
        p.querySelectorAll('[data-pr]').forEach((b) => {
          const on = s.mode === 'ambilight' && s.profile === b.dataset.pr;
          b.classList.toggle('on', on); b.setAttribute('aria-pressed', on);
        });
        sl.sync(s.brightness / 100);
        ctx.set(q('.lu-fxs'), st.effects.length ? st.effects.map((fx, i) => {
          const on = !!playing(fx);
          return `<div class="lu-fx ${on ? 'on' : ''}"><span class="ellipsis" title="${esc(fx.description)}">${esc(fx.label)}</span>
            <button class="icon-btn" data-fx="${i}" title="${on ? 'Arrêter' : 'Jouer'}" aria-label="${on ? 'Arrêter' : 'Jouer'} ${esc(fx.label)}">${Icons.get(on ? 'stop' : 'play', 15)}</button></div>`;
        }).join('') : '<p class="empty">Aucun effet enregistré.</p>');
      };
      err = '';
      draw();
      window.ay.lueur(true).then(set).catch(() => {});
      return ctx.bus.on('lueur', draw);
    },
  });

  const css = document.createElement('style');
  css.textContent = `
    .w-lueur { position: relative; }
    .w-lueur.lu-on { color: var(--accent); }
    .w-lueur.lu-down { opacity: .6; }
    .lu-dot { display: none; position: absolute; bottom: 5px; left: 50%; width: 4px; height: 4px; margin-left: -2px; border-radius: 50%; background: var(--accent); }
    .w-lueur.lu-on .lu-dot { display: block; }
    .lu-state { display: flex; align-items: center; gap: 14px; padding: 12px 14px; margin: 4px 10px 6px; background: var(--row); border-radius: 14px; }
    .lu-pw { width: 46px; height: 46px; border-radius: 14px; display: grid; place-items: center; background: var(--hover); color: var(--fg2); flex: none; transition: background .2s, color .2s; }
    .lu-state.on .lu-pw { background: var(--accent); color: var(--accent-fg); }
    .lu-state b { display: block; font-size: 15px; } .lu-state span.small { display: block; margin-top: 2px; }
    .lu-chips { padding: 0 2px 4px; }
    .lu-sl-row { margin: 2px 10px 8px; }
    .lu-fxs { max-height: 240px; overflow-y: auto; }
    .lu-fx { display: flex; align-items: center; gap: 8px; padding: 4px 6px 4px 12px; border-radius: 10px; }
    .lu-fx:hover { background: var(--hover); }
    .lu-fx > span { flex: 1; min-width: 0; }
    .lu-fx.on > span { color: var(--accent); font-weight: 600; }
    .lu-acts { display: flex; gap: 8px; justify-content: center; margin: 0 10px 12px; }
    .lu-err { margin: 0 14px 10px; color: var(--bad); font-size: 12px; }
    .lu-err:empty { display: none; }
  `;
  document.head.appendChild(css);
})();
