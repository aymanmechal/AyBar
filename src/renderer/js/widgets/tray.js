// Icônes cachées : la zone de notification de Windows dans un panneau (clic, double clic, clic droit relayés à l'app).
(() => {
  const sys = AY.sys;

  // Beaucoup d'icônes de la zone de notification sont blanches (faites pour la barre Windows sombre) ou noires :
  // on repère les icônes monochromes claires / sombres pour les foncer en thème clair et les éclaircir en thème sombre.
  const tones = new Map();
  function toneOf(src) {
    if (tones.size > 300) tones.clear(); // icônes animées : une image nouvelle à chaque étape
    if (!tones.has(src)) tones.set(src, new Promise((res) => {
      const img = new Image();
      img.onload = () => {
        try {
          const c = document.createElement('canvas'); c.width = c.height = 16;
          const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0, 16, 16);
          const d = g.getImageData(0, 0, 16, 16).data;
          let n = 0, lum = 0, sat = 0;
          for (let i = 0; i < d.length; i += 4) {
            if (d[i + 3] < 128) continue;
            const mx = Math.max(d[i], d[i + 1], d[i + 2]), mn = Math.min(d[i], d[i + 1], d[i + 2]);
            n++; lum += (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / 255; sat += mx ? (mx - mn) / mx : 0;
          }
          if (!n || sat / n > 0.25) return res('');
          res(lum / n > 0.75 ? 'light' : lum / n < 0.22 ? 'dark' : '');
        } catch { res(''); }
      };
      img.onerror = () => res('');
      img.src = src;
    }));
    return tones.get(src);
  }
  // Grille fixe, comme le menu des icônes cachées de Windows 11 : chaque icône garde son bouton (mis à jour sur place),
  // les nouvelles arrivent à la fin, une icône disparue reste (estompée) tant que la souris est dans le panneau.
  const COLS = 6;
  function trayPanel(p, ctx) {
    p.innerHTML = `${ctx.ui.head(Icons.get('up', 16), 'Icônes cachées')}<div class="tr-grid"><div class="tr-empty" hidden>Aucune icône</div></div>
      ${ctx.ui.foot('Clic : ouvrir l\'app · clic droit : son menu')}`;
    const grid = p.querySelector('.tr-grid'), empty = grid.firstChild;
    const nodes = new Map(); // clé de l'icône -> bouton
    let inside = false, menuGen = 0;
    const live = () => ctx.panelOpen && grid.isConnected;

    // clic gauche, double, milieu : relayés à l'app, le panneau se ferme (elle ouvre en général sa fenêtre)
    const go = (key, button) => { ctx.closePanel(); setTimeout(() => window.ay.trayClick(key, button), 60); };
    // clic droit : le menu de l'app prend le focus ; le panneau reste ouvert pendant ce menu, puis se ferme
    // si une fenêtre s'est ouverte, ou si le dock n'a pas retrouvé le focus (clic ailleurs)
    async function menu(key) {
      const me = ++menuGen;
      ctx.keepPanelOnBlur('tray-menu', true);
      const r = await window.ay.trayClick(key, 'right').catch(() => null);
      if (me !== menuGen || !live()) return;
      ctx.keepPanelOnBlur('tray-menu', false);
      if (r && r.menu === 'window') ctx.closePanel();
      else setTimeout(() => { if (live() && !document.hasFocus()) ctx.closePanel(); }, 300);
    }
    function make(key) {
      const b = ctx.h('<button class="tr-ic"><img draggable="false" alt=""></button>');
      let t = null;
      b.addEventListener('click', (e) => { e.preventDefault(); if (e.detail === 2) return; t = setTimeout(() => go(key, 'left'), 220); });
      b.addEventListener('dblclick', () => { clearTimeout(t); go(key, 'double'); });
      b.addEventListener('contextmenu', (e) => { e.preventDefault(); if (!b.classList.contains('gone')) menu(key); });
      b.addEventListener('auxclick', (e) => { if (e.button === 1) go(key, 'middle'); });
      return b;
    }
    function update(b, t) {
      if (b._icon !== t.icon) {
        const src = b._icon = t.icon;
        b.firstChild.src = src;
        toneOf(src).then((tone) => { if (b._icon === src) { b.classList.toggle('ic-light', tone === 'light'); b.classList.toggle('ic-dark', tone === 'dark'); } });
      }
      const tip = t.tip || appName(t);
      if (b.title !== tip) { b.title = tip; b.setAttribute('aria-label', tip); }
    }
    const prune = () => {
      for (const [k, b] of nodes) if (b.classList.contains('gone')) { b.remove(); nodes.delete(k); }
      empty.hidden = nodes.size > 0;
    };
    const draw = () => {
      // fond du panneau clair ou sombre selon le style : on regarde la couleur du texte (sombre = fond clair)
      const [r, g, bl] = (getComputedStyle(grid).color.match(/[\d.]+/g) || [255, 255, 255]).map(Number);
      const light = 0.2126 * r + 0.7152 * g + 0.0722 * bl < 128;
      grid.classList.toggle('on-light', light); grid.classList.toggle('on-dark', !light);
      const keys = new Set();
      for (const t of sys.tray) {
        keys.add(t.key);
        let b = nodes.get(t.key);
        if (!b) { b = make(t.key); nodes.set(t.key, b); grid.appendChild(b); }
        b.classList.remove('gone');
        update(b, t);
      }
      for (const [k, b] of nodes) if (!keys.has(k)) b.classList.add('gone');
      if (!inside) prune();
      empty.hidden = nodes.size > 0;
    };
    const enter = () => { inside = true; }, leave = () => { inside = false; prune(); };
    p.addEventListener('pointerenter', enter);
    p.addEventListener('pointerleave', leave);
    // flèches : d'une icône à l'autre dans la grille
    grid.addEventListener('keydown', (e) => {
      const l = [...grid.querySelectorAll('.tr-ic:not(.gone)')], i = l.indexOf(document.activeElement);
      const d = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: COLS, ArrowUp: -COLS }[e.key];
      if (i < 0 || !d || !l[i + d]) return;
      e.preventDefault(); l[i + d].focus();
    });
    draw();
    window.ay.trayList().then(sys.setTray).catch(() => {});
    const off = ctx.bus.on('tray', draw);
    return () => { off(); p.removeEventListener('pointerenter', enter); p.removeEventListener('pointerleave', leave); };
  }
  const appName = (t) => String(t.path || '').split('\\').pop().replace(/\.exe$/i, '');

  AY.register({
    id: 'tray', icon: 'up', name: 'Icônes cachées', category: 'Système', panelWidth: 300, tip: 'Icônes cachées',
    render(el) { el.innerHTML = Icons.get('up', 17); },
    panel: trayPanel,
  });

  const css = document.createElement('style');
  css.textContent = `
    /* icônes cachées */
    .tr-grid { display: grid; grid-template-columns: repeat(${COLS}, 40px); grid-auto-rows: 40px; gap: 4px; justify-content: center; padding: 2px 12px 10px; }
    .tr-ic { width: 40px; height: 40px; border-radius: 8px; display: grid; place-items: center; transition: background .12s, transform .2s var(--spring), opacity .2s; }
    .tr-ic:hover { background: var(--hover); }
    .tr-ic:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
    .tr-ic.gone { opacity: .3; pointer-events: none; }
    .tr-ic:active { transform: scale(.9); }
    .tr-ic img { width: 20px; height: 20px; object-fit: contain; image-rendering: -webkit-optimize-contrast; }
    .tr-grid.on-light .tr-ic.ic-light img { filter: brightness(0) opacity(.78); }
    .tr-grid.on-dark .tr-ic.ic-dark img { filter: brightness(0) invert(1) opacity(.9); }
    .tr-empty { grid-column: 1 / -1; color: var(--fg3); font-size: 12px; padding: 10px 4px; }
  `;
  document.head.appendChild(css);
})();
