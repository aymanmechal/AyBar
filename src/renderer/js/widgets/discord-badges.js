// Pastilles de la tuile Discord : lesquelles montrer et comment (forme, couleur, taille, gardées ou non), réglées dans
// la page « Pastilles » du panneau Discord et gardées sur ce PC (store « discord.badges »). Dessine aussi les pastilles
// (tuile du dock, aperçu de la page) pour discord.js.
(() => {
  const KEY = 'discord.badges';
  // notif : couleur des mentions et messages privés ; dot : messages sans mention ; vocal : en vocal.
  // keep : la pastille reste tant que Discord n'a pas été ouvert, même s'il la retire avant ; pop : petit rebond à l'arrivée.
  const DEF = { mentions: true, number: true, notif: '#f23f43', unread: false, ring: false, dot: 'auto', voice: true, guess: true, vocal: '#23a55a',
    size: 'm', keep: true, pop: true };
  // « auto » : couleur du texte du thème (sombre sur fond clair, claire sur fond sombre)
  const SWATCHES = ['auto', '#f23f43', '#ff6b45', '#f0b232', '#23a55a', '#00a8fc', '#5865f2', '#eb459e', '#ffffff'];
  const get = () => ({ ...DEF, ...AY.store.get(KEY, {}) });
  const set = (o) => AY.store.set(KEY, { ...get(), ...o }); // discord.js redessine sur « store:discord.badges »
  // autre dock (autre écran) : même stockage, il redessine aussi
  window.addEventListener('storage', (e) => { if (e.key === 'ay.' + KEY) AY.bus.emit('store:' + KEY, get()); });

  // texte posé sur la pastille : blanc s'il ressort assez, sinon encre (jamais de blanc sur le corail)
  const lum = (hex) => {
    const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  };
  const paint = (c) => (c === 'auto' ? 'var(--fg)' : c);
  const ink = (c) => (c === 'auto' ? 'var(--panel)' : 1.05 / (lum(c) + 0.05) >= 3 ? '#fff' : '#1a1410');
  const K = { s: 0.8, m: 1, l: 1.25 };
  function style(el, s = get()) {
    el.style.setProperty('--dcm', paint(s.notif)); el.style.setProperty('--dcm-t', ink(s.notif));
    el.style.setProperty('--dcu', paint(s.dot));
    el.style.setProperty('--dcv', paint(s.vocal)); el.style.setProperty('--dcv-t', ink(s.vocal));
    el.style.setProperty('--k', K[s.size] || 1);
  }

  // Pastilles d'une tuile : u = non-lus montrés ({ n } : 0 = sans mention, 1 à 9, 10 = « 9+ ») ; v = vocal ('', 'on',
  // 'mic' micro coupé, 'deaf' sourdine). cls : classes de l'icône, qui y découpent la place de chaque pastille.
  function marks(u, v, pop = {}, s = get()) {
    let cls = '', html = '';
    if (u) {
      const num = u.n && s.number, shape = num ? (u.n >= 10 ? 'n2' : 'n') : !u.n && s.ring ? 'r' : 'd';
      cls += ' cut-' + (shape === 'r' ? 'd' : shape);
      html += `<i class="dcb-b ${shape} ${u.n ? 'm' : 'u'}${pop.b ? ' dcb-pop' : ''}">${num ? (u.n >= 10 ? '9+' : u.n) : ''}</i>`;
    }
    if (v) {
      cls += v === 'on' ? ' cut-v' : ' cut-vo';
      html += `<i class="dcb-v${v === 'on' ? '' : ' off'}${pop.v ? ' dcb-pop' : ''}">${v === 'mic' ? Icons.get('micoff', 11) : v === 'deaf' ? Icons.get('headoff', 11) : ''}</i>`;
    }
    return { cls, html };
  }
  // Légende (ligne « Pastilles » du panneau) : ce qui est montré, avec sa couleur
  const legend = (s = get()) => [[s.mentions, s.notif, 'Mentions'], [s.unread, s.dot, 'Sans mention'], [s.voice, s.vocal, 'Vocal']]
    .filter(([on]) => on).map(([, c, t]) => `<span class="dcb-lg"><i style="background:${paint(c)}"></i>${t}</span>`).join('') || 'Aucune pastille sur la tuile';

  // ---------- Page « Pastilles » (panneau Discord) ----------
  const sw = (k, label) => `<button class="switch" data-k="${k}" role="switch" aria-label="${label}"></button>`;
  const seg = (k, opts) => `<div class="seg dcb-seg">${opts.map(([v, l]) => `<button data-set="${k}" data-v="${v}">${l}</button>`).join('')}</div>`;
  const colors = (k) => `<div class="dcb-sw">${SWATCHES.map((c) => `<button data-col="${k}" data-c="${c}" class="${c === 'auto' ? 'auto' : ''}" style="--c:${paint(c)}"
      title="${c === 'auto' ? 'Automatique : couleur du texte' : c}" aria-label="${c === 'auto' ? 'Automatique' : c}"></button>`).join('')}
      <label class="dcb-pick" title="Autre couleur">${Icons.get('drop', 11)}<input type="color" data-pick="${k}" aria-label="Autre couleur"></label></div>`;
  const PREVIEW = [['mentions', { n: 3 }, '', 'Mention ou MP'], ['unread', { n: 0 }, '', 'Sans mention'], ['voice', null, 'on', 'En vocal']];

  function page(p, ctx, o) {
    const { row, sec } = ctx.ui;
    p.innerHTML = `<div class="ph"><button class="icon-btn" data-back title="Retour à Discord">${Icons.get('chevL', 17)}</button><span class="ph-title">Pastilles</span>
        <span class="ph-act"><button class="icon-btn" data-close title="Fermer">${Icons.get('x', 16)}</button></span></div>
      <div class="dcb-prev"></div>`
      + sec('Mentions et messages privés', row('Afficher', sw('mentions', 'Pastille des mentions et messages privés'))
        + `<div data-dep="mentions">${row('Forme', seg('number', [['1', 'Chiffre'], ['', 'Point']]))}${row('Couleur', colors('notif'))}</div>`)
      + sec('Messages sans mention', row('Afficher', sw('unread', 'Pastille des messages sans mention'), 'Salons de tes serveurs qui ne te citent pas')
        + `<div data-dep="unread">${row('Forme', seg('ring', [['', 'Point'], ['1', 'Anneau']]))}${row('Couleur', colors('dot'))}</div>`)
      + sec('En vocal', row('Afficher', sw('voice', 'Pastille du vocal'), 'Quand tu es dans un salon vocal')
        + `<div data-dep="voice">${row('Deviner l\'appel au son', sw('guess', 'Deviner l\'appel au son'), 'Sans connexion vocale : son continu depuis 15 s')}${row('Couleur', colors('vocal'))}</div>`)
      + sec('Toutes les pastilles', row('Taille', seg('size', [['s', 'Petite'], ['m', 'Normale'], ['l', 'Grande']]))
        + row('Garder jusqu\'à ce que tu ouvres Discord', sw('keep', 'Garder les pastilles jusqu\'à ce que tu ouvres Discord'), 'Même si Discord la retire avant')
        + row('Animer à l\'arrivée', sw('pop', 'Animer les pastilles à l\'arrivée'), 'Un petit rebond quand une pastille apparaît'))
      + ctx.ui.foot('', '<button class="btn small" data-reset>Remettre par défaut</button>');
    const q = (x) => p.querySelector(x);
    // état affiché mis à jour sur place : rien ne saute, le focus et le nuancier ouvert restent
    const val = (x) => (x === true ? '1' : x === false ? '' : String(x));
    const sync = () => {
      const s = get();
      const prev = q('.dcb-prev');
      prev.innerHTML = PREVIEW.map(([k, u, v, t]) => {
        const m = s[k] ? marks(u, v, {}, s) : { cls: '', html: '' };
        return `<div class="dcb-pv${s[k] ? '' : ' hid'}"><span class="dcb-ic${m.cls}">${o.logo(34)}${m.html}</span><small>${s[k] ? t : 'Masquée'}</small></div>`;
      }).join('');
      style(prev, s);
      p.querySelectorAll('[data-k]').forEach((b) => { b.classList.toggle('on', !!s[b.dataset.k]); b.setAttribute('aria-checked', String(!!s[b.dataset.k])); });
      p.querySelectorAll('[data-set]').forEach((b) => b.classList.toggle('on', val(s[b.dataset.set]) === b.dataset.v));
      p.querySelectorAll('[data-dep]').forEach((d) => {
        d.classList.toggle('dcb-off', !s[d.dataset.dep]);
        d.querySelectorAll('button, input').forEach((b) => { b.disabled = !s[d.dataset.dep]; });
      });
      p.querySelectorAll('.dcb-sw').forEach((box) => {
        const input = box.querySelector('input'), c = s[input.dataset.pick], other = !SWATCHES.includes(c);
        box.querySelectorAll('[data-col]').forEach((b) => b.classList.toggle('on', b.dataset.c === c));
        const pick = box.querySelector('.dcb-pick');
        pick.classList.toggle('on', other);
        if (other) pick.style.setProperty('--c', c); else pick.style.removeProperty('--c');
        if (document.activeElement !== input) input.value = /^#[0-9a-f]{6}$/i.test(c) ? c : '#808080';
      });
    };
    p.onclick = (e) => {
      const b = e.target.closest('button');
      if (!b || b.disabled) return;
      if (b.matches('[data-back]')) return o.back();
      if (b.dataset.k) set({ [b.dataset.k]: !get()[b.dataset.k] });
      else if (b.dataset.set) set({ [b.dataset.set]: b.dataset.set === 'size' ? b.dataset.v : b.dataset.v === '1' });
      else if (b.dataset.col) set({ [b.dataset.col]: b.dataset.c });
      else if (b.matches('[data-reset]')) AY.store.set(KEY, {});
      else return;
      sync();
    };
    p.oninput = (e) => { const k = e.target.dataset.pick; if (k) { set({ [k]: e.target.value }); sync(); } };
    sync();
    if (AY.kbd) q('[data-back]').focus();
    return () => { p.onclick = null; p.oninput = null; };
  }

  AY.discordBadges = { get, style, marks, legend, page };

  const css = document.createElement('style');
  css.textContent = `
    /* Pastilles : rondes, posées sur un coin de l'icône, qui est découpée autour (2 px d'air, quel que soit le fond) */
    .dcb-b, .dcb-v { position: absolute; box-sizing: border-box; border-radius: 50%; font-style: normal; text-align: center; pointer-events: none; }
    .dcb-b { --bc: var(--dcm, #f23f43); background: var(--bc); color: var(--dcm-t, #fff); }
    .dcb-b.u { --bc: var(--dcu, var(--fg)); }
    .dcb-b.n, .dcb-b.n2 { top: -4px; right: -5px; width: calc(16px * var(--k, 1)); height: calc(16px * var(--k, 1));
      font: 700 calc(10px * var(--k, 1)) / calc(16px * var(--k, 1)) var(--font-num); font-variant-numeric: tabular-nums; letter-spacing: -.02em; }
    .dcb-b.n2 { width: calc(18px * var(--k, 1)); height: calc(18px * var(--k, 1)); font-size: calc(9px * var(--k, 1)); line-height: calc(18px * var(--k, 1)); }
    .dcb-b.d, .dcb-b.r { top: -2px; right: -3px; width: calc(10px * var(--k, 1)); height: calc(10px * var(--k, 1)); }
    .dcb-b.r { background: none; box-shadow: inset 0 0 0 calc(2.5px * var(--k, 1)) var(--bc); }
    .dcb-v { left: -3px; bottom: -3px; width: calc(10px * var(--k, 1)); height: calc(10px * var(--k, 1)); background: var(--dcv, #23a55a); color: var(--dcv-t, #fff); }
    /* micro ou casque coupé : même couleur (toujours en vocal), avec l'icône barrée dedans */
    .dcb-v.off { left: -5px; bottom: -5px; width: calc(16px * var(--k, 1)); height: calc(16px * var(--k, 1)); display: grid; place-items: center; }
    .dcb-v.off svg { width: calc(11px * var(--k, 1)); height: calc(11px * var(--k, 1)); }
    .dcb-pop { animation: dcb-pop .5s var(--spring) both; }
    .dcb-b.dcb-pop { transform-origin: 70% 30%; } .dcb-v.dcb-pop { transform-origin: 30% 70%; }
    @keyframes dcb-pop { from { scale: .2; opacity: 0; } 55% { scale: 1.25; opacity: 1; } to { scale: 1; } }
    /* découpes (centre et rayon de chaque pastille + 2 px), combinées : haut droite (h1) et bas gauche (h2) */
    :is(.cut-n, .cut-n2, .cut-d, .cut-v, .cut-vo) { --h1: linear-gradient(#000 0 0); --h2: linear-gradient(#000 0 0); }
    :is(.cut-n, .cut-n2, .cut-d, .cut-v, .cut-vo) > :first-child { mask: var(--h1), var(--h2); mask-composite: intersect; }
    .cut-n { --h1: radial-gradient(circle at calc(100% + 5px - 8px * var(--k, 1)) calc(8px * var(--k, 1) - 4px), #0000 calc(8px * var(--k, 1) + 2px), #000 calc(8px * var(--k, 1) + 2.5px)); }
    .cut-n2 { --h1: radial-gradient(circle at calc(100% + 5px - 9px * var(--k, 1)) calc(9px * var(--k, 1) - 4px), #0000 calc(9px * var(--k, 1) + 2px), #000 calc(9px * var(--k, 1) + 2.5px)); }
    .cut-d { --h1: radial-gradient(circle at calc(100% + 3px - 5px * var(--k, 1)) calc(5px * var(--k, 1) - 2px), #0000 calc(5px * var(--k, 1) + 2px), #000 calc(5px * var(--k, 1) + 2.5px)); }
    .cut-v { --h2: radial-gradient(circle at calc(5px * var(--k, 1) - 3px) calc(100% + 3px - 5px * var(--k, 1)), #0000 calc(5px * var(--k, 1) + 2px), #000 calc(5px * var(--k, 1) + 2.5px)); }
    .cut-vo { --h2: radial-gradient(circle at calc(8px * var(--k, 1) - 5px) calc(100% + 5px - 8px * var(--k, 1)), #0000 calc(8px * var(--k, 1) + 2px), #000 calc(8px * var(--k, 1) + 2.5px)); }

    .dcb-lg { display: inline-flex; align-items: center; gap: 5px; margin-right: 10px; }
    .dcb-lg i { width: 8px; height: 8px; border-radius: 50%; box-shadow: inset 0 0 0 1px rgba(0,0,0,.12); }

    /* Page : aperçu des trois pastilles, puis les réglages */
    .dcb-prev { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin: 0 12px 4px; padding: 16px 8px 12px; border: 1px solid var(--sep); border-radius: var(--r-panel); background: var(--row); }
    .dcb-pv { display: flex; flex-direction: column; align-items: center; gap: 9px; }
    .dcb-pv small { font-size: 11.5px; color: var(--fg2); }
    .dcb-pv.hid .dcb-ic { opacity: .35; filter: grayscale(1); }
    .dcb-pv.hid small { color: var(--fg3); }
    .dcb-ic { position: relative; display: grid; }
    .dcb-ic .dc-logo { border-radius: 10px; }
    .dcb-off .li { opacity: .45; }
    .dcb-seg button { padding: 5px 11px; }
    .dcb-sw { display: flex; align-items: center; gap: 6px; }
    .dcb-sw button, .dcb-pick { position: relative; flex: none; width: 20px; height: 20px; border-radius: 50%; background: var(--c); box-shadow: inset 0 0 0 1px rgba(0,0,0,.16); transition: scale var(--t-fast) var(--ease); }
    .dcb-sw button:hover, .dcb-pick:hover { scale: 1.12; }
    .dcb-sw .auto { background: linear-gradient(135deg, var(--fg) 50%, var(--panel) 50%); box-shadow: inset 0 0 0 1px var(--fg3); }
    .dcb-sw .on { box-shadow: 0 0 0 2px var(--row), 0 0 0 3.5px var(--fg); }
    .dcb-pick { display: grid; place-items: center; overflow: hidden; color: #fff; background: conic-gradient(#f23f43, #f0b232, #23a55a, #00a8fc, #5865f2, #eb459e, #f23f43); }
    .dcb-pick svg { filter: drop-shadow(0 0 1px rgba(0,0,0,.6)); }
    .dcb-pick.on { background: var(--c); box-shadow: 0 0 0 2px var(--row), 0 0 0 3.5px var(--fg); }
    .dcb-pick input { position: absolute; inset: 0; width: 100%; height: 100%; padding: 0; border: 0; opacity: 0; cursor: pointer; }
  `;
  document.head.appendChild(css);
})();
