// Son : tuile du volume de sortie, tuile Micro & son, panneau Son (sorties, micro, volume par app, vu-mètres).
(() => {
  const { esc, clamp, slider, sliderHtml } = AY;
  const sys = AY.sys;
  const { volIcon, formIcon, devName, volStep, toggleMute } = sys;

  const iconCache = new Map();
  const appIcon = (p) => { if (!p) return Promise.resolve(null); if (!iconCache.has(p)) iconCache.set(p, window.ay.appIcon(p).catch(() => null)); return iconCache.get(p); };

  // ================= Panneau Son (mélangeur) =================
  let lastFull = null; // dernier état lu : le panneau s'affiche rempli tout de suite, la lecture suivante le met à jour
  function mixerPanel(p, ctx) {
    p.innerHTML = `${ctx.ui.head(Icons.get('sliders', 16), 'Son', '', `<button class="icon-btn" data-open="ms-settings:sound" title="Paramètres son">${Icons.get('settings', 15)}</button>`)}
      <div class="mx">
        <div class="mx-sec"><div class="mx-h">Sortie</div><div class="mx-devs" data-k="outs"></div>${sliderHtml('mx-master', volIcon(null, 18), null)}</div>
        <div class="mx-sec mx-micsec" hidden><div class="mx-h">Micro</div><div class="mx-devs" data-k="mics"></div>${sliderHtml('mx-mic', Icons.get('mic', 17), null)}</div>
        <div class="mx-sec"><div class="mx-h">Apps</div><div class="mx-apps" data-keep-scroll></div></div>
      </div>
      ${ctx.ui.foot('<span class="muted">Molette ou flèches pour ajuster</span>', `<button class="btn small" data-open="ms-settings:apps-volume">Mélangeur Windows</button>`)}`;
    let st = null;
    const master = slider(p.querySelector('.mx-master'), {
      get: () => (st && st.out ? st.out.vol : 0),
      onSet: (v) => { window.ay.audioSet({ target: 'out', vol: v, mute: v > 0 && st && st.out && st.out.mute ? false : null }); if (st && st.out) { st.out.vol = v; if (v > 0) st.out.mute = false; } paintMaster(); },
      onMute: () => { if (!st || !st.out) return; st.out.mute = !st.out.mute; window.ay.audioSet({ target: 'out', mute: st.out.mute }); paintMaster(); },
    });
    const mic = slider(p.querySelector('.mx-mic'), {
      get: () => (st && st.mic ? st.mic.vol : 0),
      onSet: (v) => { window.ay.audioSet({ target: 'mic', vol: v }); if (st && st.mic) st.mic.vol = v; },
      onMute: () => { if (!st || !st.mic) return; st.mic.mute = !st.mic.mute; window.ay.audioSet({ target: 'mic', mute: st.mic.mute }); paintMic(); },
    });
    function paintMaster() {
      if (!st || !st.out) return;
      master.querySelector('.sl-ico').innerHTML = volIcon(st.out, 18);
      master.classList.toggle('muted', !!st.out.mute);
      master.sync(st.out.vol);
    }
    function paintMic() {
      if (!st || !st.mic) return;
      mic.querySelector('.sl-ico').innerHTML = Icons.get(st.mic.mute ? 'micoff' : 'mic', 17);
      mic.classList.toggle('muted', !!st.mic.mute);
      mic.sync(st.mic.vol);
    }
    function devs(kind) {
      const box = p.querySelector(`[data-k="${kind}"]`);
      const l = st[kind] || [];
      const cur = l.find((d) => d.def) || l[0];
      const open = box.classList.contains('open');
      const sig = JSON.stringify(l) + open;
      if (box._sig === sig) return; box._sig = sig;
      box.innerHTML = !l.length ? '' : `<button class="mx-dev cur" data-toggle>${formIcon(cur.form, 15)}<span class="ellipsis">${esc(devName(cur.name))}</span>${l.length > 1 ? `<span class="mx-chev">${Icons.get(open ? 'up' : 'down', 14)}</span>` : ''}</button>
        ${open ? l.filter((d) => !d.def).map((d) => `<button class="mx-dev" data-dev="${esc(d.id)}">${formIcon(d.form, 15)}<span class="ellipsis">${esc(devName(d.name))}</span></button>`).join('') : ''}`;
      const t = box.querySelector('[data-toggle]');
      if (t && l.length > 1) t.onclick = () => { box.classList.toggle('open'); devs(kind); };
      box.querySelectorAll('[data-dev]').forEach((b) => (b.onclick = async () => {
        box.classList.remove('open');
        for (const d of l) d.def = d.id === b.dataset.dev;
        devs(kind);
        gen++; // une lecture lancée avant le clic ne remet pas l'ancien périphérique
        try { await window.ay.audioDevice(b.dataset.dev); } catch (e) { console.warn('sortie audio', e.message); }
        gen++; refresh();
      }));
    }
    const appsBox = p.querySelector('.mx-apps');
    function apps() {
      const list = (st.apps || []).slice().sort((a, b) => (b.active - a.active) || (a.sys - b.sys) || a.name.localeCompare(b.name));
      const keys = list.map((a) => a.key).join('|');
      // pas de nouvel ordre pendant qu'on règle une app : sa ligne ne doit pas bouger sous la souris
      if (appsBox._keys !== keys && !appsBox.querySelector('.sl.drag')) {
        appsBox._keys = keys;
        const old = new Map([...appsBox.children].map((n) => [n.dataset.key, n]));
        appsBox.innerHTML = '';
        if (!list.length) appsBox.innerHTML = '<div class="mx-empty">Tout est calme : aucune app ne joue de son</div>';
        for (const a of list) {
          let row = old.get(a.key);
          if (!row) {
            row = ctx.h(`<div class="mx-app" data-key="${esc(a.key)}">${sliderHtml('mx-sl', a.sys ? Icons.get('bell', 15) : '<img class="mx-ic" draggable="false">', esc(a.name))}</div>`);
            if (!a.sys) appIcon(a.path).then((u) => { const i = row.querySelector('.mx-ic'); if (i && u) i.src = u; });
            const ref = () => (st.apps || []).find((x) => x.key === a.key) || a;
            slider(row.querySelector('.sl'), {
              get: () => ref().vol,
              onSet: (v) => { const r = ref(); r.vol = v; window.ay.audioSet({ target: 'app', key: a.key, vol: v, mute: r.mute && v > 0 ? false : null }); if (v > 0) r.mute = false; paintApp(row, r); },
              onMute: () => { const r = ref(); r.mute = !r.mute; window.ay.audioSet({ target: 'app', key: a.key, mute: r.mute }); paintApp(row, r); },
            });
          }
          appsBox.appendChild(row);
        }
      }
      for (const a of list) { const row = appsBox.querySelector(`[data-key="${CSS.escape(a.key)}"]`); if (row) paintApp(row, a); }
    }
    function paintApp(row, a) {
      const sl = row.querySelector('.sl');
      sl.classList.toggle('muted', !!a.mute);
      sl.classList.toggle('idle', !a.active);
      sl.sync(a.vol);
    }
    // #panel est permanent : « alive » dit si CE panneau est encore affiché (fermé, ou passé à Réseau)
    let alive = true, gen = 0;
    async function refresh() {
      const g = gen;
      let r; try { r = await window.ay.audioFull(); } catch { return; }
      if (!alive || g !== gen || !r) return;
      st = lastFull = r;
      paint();
    }
    function paint() {
      paintMaster(); devs('outs');
      const ms = p.querySelector('.mx-micsec'); ms.hidden = !st.mic;
      if (st.mic) { paintMic(); devs('mics'); }
      apps();
    }
    // vu-mètres en direct
    let peakOn = true;
    async function peaks() {
      if (!peakOn) return;
      try {
        const pk = await window.ay.audioPeaks();
        const set = (el, v) => { if (el) el.style.width = `${clamp(v) * 100}%`; };
        const vol = st && st.out ? (st.out.mute ? 0 : 1) : 1;
        set(master.querySelector('.sl-peak'), pk.master * vol);
        appsBox.querySelectorAll('.mx-app').forEach((r) => set(r.querySelector('.sl-peak'), (pk.apps[r.dataset.key] || 0)));
      } catch {}
      if (peakOn) setTimeout(peaks, 70);
    }
    p.querySelectorAll('[data-open]').forEach((b) => (b.onclick = () => { window.ay.open(b.dataset.open); ctx.closePanel(); }));
    if (lastFull) { st = lastFull; paint(); }
    refresh(); peaks();
    const t = setInterval(refresh, 1500);
    return () => { alive = false; clearInterval(t); peakOn = false; };
  }

  AY.register({
    id: 'audio', icon: 'vol2', name: 'Son (sortie)', category: 'Son et musique', tile: true, panelWidth: 360,
    render(el, ctx) {
      el.innerHTML = `<div class="au-top"><span class="au-ic" aria-label="Couper / rétablir"></span><b class="au-name ellipsis"></b><span class="au-pct num"></span></div>
        <div class="au-bar"><i></i></div>`;
      const ic = el.querySelector('.au-ic'), bar = el.querySelector('.au-bar');
      ic.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); toggleMute('out'); });
      // la barre se règle directement dans le dock
      let drag = false;
      bar.dataset.nodrag = ''; // réglette : on règle le volume, on ne déplace pas le widget
      const setV = (v) => {
        const a = sys.status && sys.status.audio && sys.status.audio.out; if (!a) return;
        v = Math.round(v * 100) / 100;
        if (v === a.vol && !a.mute) return; // même valeur (souris au-delà du bord) : rien à renvoyer
        a.vol = v; a.mute = false; window.ay.audioSet({ target: 'out', vol: a.vol, mute: false }); draw();
      };
      bar.addEventListener('pointerdown', (e) => {
        if (e.button !== 0 || drag) return;
        e.preventDefault(); e.stopPropagation(); drag = true;
        AY.dragBar(bar, e, (ev) => setV(AY.ratioAt(bar, ev)), () => { drag = false; });
      });
      bar.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); });
      el.addEventListener('wheel', (e) => { e.preventDefault(); volStep(e.deltaY < 0 ? 0.02 : -0.02); }, { passive: false });
      const draw = () => {
        const a = sys.status && sys.status.audio && sys.status.audio.out; if (!a) return;
        ctx.set(ic, volIcon(a, 15));
        el.querySelector('.au-name').textContent = devName(a.name).split(' · ')[0] || 'Son';
        el.querySelector('.au-pct').textContent = a.mute ? 'Muet' : `${Math.round(a.vol * 100)}%`;
        el.querySelector('.au-bar i').style.width = `${a.mute ? 0 : a.vol * 100}%`;
        el.classList.toggle('muted', !!a.mute);
      };
      draw(); const stop = sys.use(); const off = ctx.bus.on('sys', draw);
      return () => { off(); stop(); };
    },
    panel: mixerPanel,
  });

  AY.register({
    id: 'mic', icon: 'mic', name: 'Micro & son', category: 'Son et musique', tile: true,
    render(el, ctx) {
      el.innerHTML = `<button class="rb" data-t="mic"></button><button class="rb" data-t="out"></button>`;
      el.querySelectorAll('.rb').forEach((b) => b.addEventListener('click', (e) => { e.preventDefault(); toggleMute(b.dataset.t); }));
      const draw = () => {
        const a = sys.status && sys.status.audio; if (!a) return;
        const [m, o] = el.querySelectorAll('.rb');
        m.hidden = !a.mic;
        if (a.mic) { ctx.set(m, Icons.get(a.mic.mute ? 'micoff' : 'mic', 16)); m.classList.toggle('off', !!a.mic.mute); m.dataset.tip = a.mic.mute ? 'Micro coupé' : 'Couper le micro'; }
        ctx.set(o, Icons.get(a.out && a.out.mute ? 'volx' : 'headphones', 16)); o.classList.toggle('off', !!(a.out && a.out.mute)); o.dataset.tip = a.out && a.out.mute ? 'Son coupé' : 'Couper le son';
      };
      draw(); const stop = sys.use(); const off = ctx.bus.on('sys', draw);
      return () => { off(); stop(); };
    },
  });

  const css = document.createElement('style');
  css.textContent = `
    /* son (tuile) */
    .w-audio { width: calc(168 * var(--u)); flex-direction: column; align-items: stretch !important; justify-content: center !important; gap: 4px !important; }
    .au-top { display: flex; align-items: center; gap: 6px; line-height: 1; }
    .au-ic { display: grid; place-items: center; width: 18px; height: 18px; border-radius: 50%; color: var(--fg2); }
    .au-ic:hover { color: var(--fg); }
    .au-name { flex: 1; min-width: 0; font-size: 11.5px; font-weight: 700; }
    .au-pct { font-size: 11px; color: var(--fg2); font-weight: 600; }
    .au-bar { height: 7px; border-radius: 9px; background: var(--hover); overflow: hidden; cursor: ew-resize; }
    .au-bar i { display: block; height: 100%; background: var(--accent); border-radius: 9px; transition: width .12s; }
    .w-audio.muted .au-bar i { background: var(--fg3); }
    body[data-size="small"] .au-top { display: none; }
    /* micro & son */
    .w-mic { gap: 4px !important; padding: 0 4px !important; }
    .rb { width: calc(var(--item-h) - 8px); height: calc(var(--item-h) - 8px); border-radius: 50%; background: var(--hover); display: grid; place-items: center; transition: background .12s, color .12s; }
    .rb:hover { background: var(--tile-hover); }
    .rb.off { background: color-mix(in srgb, var(--bad) 22%, transparent); color: var(--bad); }
    /* mélangeur */
    .mx { display: flex; flex-direction: column; gap: 12px; padding: 2px 14px 12px; }
    .mx-sec { display: flex; flex-direction: column; gap: 6px; }
    .mx-h { font-size: 11px; font-weight: 700; color: var(--fg2); text-transform: uppercase; letter-spacing: .05em; padding-left: 2px; }
    .mx-devs { display: flex; flex-direction: column; gap: 2px; }
    .mx-dev { display: flex; align-items: center; gap: 8px; padding: 6px 8px; border-radius: 10px; font-size: 12.5px; text-align: left; color: var(--fg2); transition: background .12s; min-width: 0; }
    .mx-dev span.ellipsis { flex: 1; min-width: 0; }
    .mx-dev:hover { background: var(--hover); color: var(--fg); }
    .mx-dev.cur { color: var(--fg); font-weight: 650; }
    .mx-chev { color: var(--fg2); display: grid; }
    .mx-apps { display: flex; flex-direction: column; gap: 6px; max-height: 300px; overflow: auto; }
    .mx-empty { color: var(--fg3); font-size: 12px; padding: 8px 2px; }
  `;
  document.head.appendChild(css);
})();
