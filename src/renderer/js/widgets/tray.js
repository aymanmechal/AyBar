// Icônes cachées : la zone de notification de Windows dans un panneau (clic, double clic, clic droit relayés à l'app).
(() => {
  const { esc } = AY;
  const sys = AY.sys;

  // Beaucoup d'icônes de la zone de notification sont blanches (faites pour la barre Windows sombre) ou noires :
  // on repère les icônes monochromes claires / sombres pour les foncer en thème clair et les éclaircir en thème sombre.
  const tones = new Map();
  function toneOf(src) {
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
  function trayPanel(p, ctx) {
    p.innerHTML = `${ctx.ui.head(Icons.get('up', 16), 'Icônes cachées')}<div class="tr-grid"></div>
      ${ctx.ui.foot('Clic droit : menu de l\'app')}`;
    const grid = p.querySelector('.tr-grid');
    const draw = () => {
      // fond du panneau clair ou sombre selon le style : on regarde la couleur du texte (sombre = fond clair)
      const [r, g, b] = (getComputedStyle(grid).color.match(/[\d.]+/g) || [255, 255, 255]).map(Number);
      const light = 0.2126 * r + 0.7152 * g + 0.0722 * b < 128;
      grid.classList.toggle('on-light', light); grid.classList.toggle('on-dark', !light);
      const l = sys.tray;
      const sig = l.map((t) => t.key + t.icon.length + t.tip).join('|');
      if (grid._sig === sig) return; grid._sig = sig;
      grid.innerHTML = l.length ? '' : '<div class="tr-empty">Aucune icône</div>';
      for (const t of l) {
        const b = ctx.h(`<button class="tr-ic" title="${esc(t.tip)}"><img src="${t.icon}" draggable="false"></button>`);
        toneOf(t.icon).then((tone) => { if (tone) b.classList.add('ic-' + tone); });
        const go = (button) => { ctx.closePanel(); setTimeout(() => window.ay.trayClick(t.key, button), 60); };
        b.addEventListener('click', (e) => { e.preventDefault(); if (e.detail === 2) return; b._t = setTimeout(() => go('left'), 220); });
        b.addEventListener('dblclick', () => { clearTimeout(b._t); go('double'); });
        b.addEventListener('contextmenu', (e) => { e.preventDefault(); go('right'); });
        b.addEventListener('auxclick', (e) => { if (e.button === 1) go('middle'); });
        grid.appendChild(b);
      }
    };
    draw();
    window.ay.trayList().then((l) => { sys.tray = l || []; draw(); }).catch(() => {});
    return ctx.bus.on('tray', draw);
  }

  AY.register({
    id: 'tray', icon: 'up', name: 'Icônes cachées', category: 'Système', panelWidth: 300, tip: 'Icônes cachées',
    render(el) { el.innerHTML = Icons.get('up', 17); },
    panel: trayPanel,
  });

  const css = document.createElement('style');
  css.textContent = `
    /* icônes cachées */
    .tr-grid { display: grid; grid-template-columns: repeat(6, 1fr); gap: 4px; padding: 2px 12px 10px; }
    .tr-ic { aspect-ratio: 1; border-radius: 10px; display: grid; place-items: center; transition: background .12s, transform .2s var(--spring); }
    .tr-ic:hover { background: var(--hover); }
    .tr-ic:active { transform: scale(.9); }
    .tr-ic img { width: 20px; height: 20px; object-fit: contain; image-rendering: -webkit-optimize-contrast; }
    .tr-grid.on-light .tr-ic.ic-light img { filter: brightness(0) opacity(.78); }
    .tr-grid.on-dark .tr-ic.ic-dark img { filter: brightness(0) invert(1) opacity(.9); }
    .tr-empty { grid-column: 1 / -1; color: var(--fg3); font-size: 12px; padding: 10px 4px; }
  `;
  document.head.appendChild(css);
})();
