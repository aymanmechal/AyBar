// Tuile « Système » : ^ · langue · réseau · son · notifications, comme le coin de la barre Windows.
// État et actions communes : js/core/sys.js ; panneaux : ceux des widgets tray.js, network.js et sound.js.
(() => {
  const sys = AY.sys;
  const { nextLayout, volStep, toggleMute, netKind, speed, volIcon, devName } = sys;

  // ================= Tuile « Système » : ^ · FRA · réseau · son · notifications =================
  // Comme le coin de la barre Windows, en une seule tuile compacte. Chaque icône ouvre le panneau du widget
  // correspondant (Icônes cachées, Réseau, Son), pris dans le registre.
  const PANELS = { tray: 'tray', net: 'network', sound: 'audio' };
  let seg = 'sound';
  const segDef = () => AY.registry.get(PANELS[seg]);
  AY.register({
    id: 'status', icon: 'sliders', name: 'Système (son, réseau, langue…)', category: 'Système', tile: true,
    get panelWidth() { return segDef().panelWidth; },
    render(el, ctx) {
      el.innerHTML = `<button class="ss" data-seg="tray" data-tip="Icônes cachées">${Icons.get('up', 15)}</button>
        <button class="ss ss-lang num" data-act="lang"></button>
        <button class="ss" data-seg="net"></button>
        <button class="ss" data-seg="sound"></button>
        <button class="ss" data-act="notif" data-tip="Notifications">${Icons.get('bell', 15)}</button>`;
      const lang = el.querySelector('.ss-lang'), net = el.querySelector('[data-seg=net]'), snd = el.querySelector('[data-seg=sound]');
      el.querySelectorAll('[data-seg]').forEach((b) => b.addEventListener('click', (e) => {
        e.preventDefault(); seg = b.dataset.seg;
        ctx.panelAnchor === b ? ctx.closePanel() : ctx.openPanel(b);
      }));
      lang.addEventListener('click', (e) => { e.preventDefault(); nextLayout(); });
      el.querySelector('[data-act=notif]').addEventListener('click', (e) => { e.preventDefault(); ctx.closePanel(); window.ay.notifications(); });
      snd.addEventListener('wheel', (e) => { e.preventDefault(); volStep(e.deltaY < 0 ? 0.02 : -0.02); }, { passive: false });
      snd.addEventListener('auxclick', (e) => { if (e.button === 1) { e.preventDefault(); toggleMute('out'); } });
      const draw = () => {
        const st = sys.status; if (!st) return;
        const k = st.kbd && st.kbd.cur;
        lang.textContent = k ? k.code : '';
        lang.dataset.tip = k ? `${k.name}${st.kbd.list.length > 1 ? ' · clic pour changer' : ''}` : 'Langue';
        lang.hidden = !k;
        const nk = netKind(st);
        ctx.set(net, nk.icon); net.dataset.tip = `${nk.label} · ↓ ${speed(st.net.rates.rx)}  ↑ ${speed(st.net.rates.tx)}`;
        net.classList.toggle('off', !!nk.off);
        const a = st.audio && st.audio.out;
        ctx.set(snd, volIcon(a, 16));
        snd.dataset.tip = a ? `${devName(a.name)} · ${a.mute ? 'coupé' : Math.round(a.vol * 100) + '\u202f%'}` : 'Son';
      };
      draw();
      const stop = sys.use();
      const off = ctx.bus.on('sys', draw);
      return () => { off(); stop(); };
    },
    panel(p, ctx) { const a = ctx.panelAnchor; if (a && a.dataset.seg) seg = a.dataset.seg; return segDef().panel(p, ctx); },
  });

  const css = document.createElement('style');
  css.textContent = `
    /* tuile Système */
    .w-status { padding: 0 3px !important; gap: 0 !important; }
    .w-status.clickable:active { transform: none; }
    .ss { height: calc(var(--item-h) - 6px); min-width: calc(var(--item-h) - 8px); padding: 0 5px; border-radius: calc(var(--tile-r) - 3px); display: grid; place-items: center; color: var(--fg); transition: background .12s, color .12s; }
    .ss:hover, .ss.active { background: var(--hover); }
    .ss.off { color: var(--fg3); }
    .ss-lang { font-size: 11px; font-weight: 750; letter-spacing: .02em; min-width: calc(30 * var(--u)); }
    .ss[hidden] { display: none; }
  `;
  document.head.appendChild(css);
})();
