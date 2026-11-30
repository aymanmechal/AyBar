// Coin système : icônes cachées (^), langue du clavier, réseau, son + mélangeur, micro,
// média en cours, notifications. Tout passe par le helper system.ps1 (main.js).
(() => {
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));

  // ---------- Icônes (Lucide, ISC) ----------
  const SPK = '<path d="M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z"/>';
  Icons.add({
    vol0: SPK, vol1: SPK + '<path d="M16 9a5 5 0 0 1 0 6"/>', vol2: SPK + '<path d="M16 9a5 5 0 0 1 0 6"/><path d="M19.364 18.364a9 9 0 0 0 0-12.728"/>',
    volx: SPK + '<line x1="22" x2="16" y1="9" y2="15"/><line x1="16" x2="22" y1="9" y2="15"/>',
    mic: '<path d="M12 19v3"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><rect x="9" y="2" width="6" height="13" rx="3"/>',
    micoff: '<line x1="2" x2="22" y1="2" y2="22"/><path d="M18.89 13.23A7.12 7.12 0 0 0 19 12v-2"/><path d="M5 10v2a7 7 0 0 0 12 5"/><path d="M15 9.34V5a3 3 0 0 0-5.68-1.33"/><path d="M9 9v3a3 3 0 0 0 5.12 2.12"/><line x1="12" x2="12" y1="19" y2="22"/>',
    headphones: '<path d="M3 14h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a9 9 0 0 1 18 0v7a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3"/>',
    speaker: '<rect width="16" height="20" x="4" y="2" rx="2"/><path d="M12 6h.01"/><circle cx="12" cy="14" r="4"/><path d="M12 14h.01"/>',
    ethernet: '<path d="m15 20 3-3h2a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h2l3 3z"/><path d="M6 8v1"/><path d="M10 8v1"/><path d="M14 8v1"/><path d="M18 8v1"/>',
    wifioff: '<path d="M12 20h.01"/><path d="M8.5 16.429a5 5 0 0 1 7 0"/><path d="M5 12.859a10 10 0 0 1 5.17-2.69"/><path d="M19 12.859a10 10 0 0 0-2.007-1.523"/><path d="M2 8.82a15 15 0 0 1 4.177-2.643"/><path d="M22 8.82a15 15 0 0 0-11.288-3.764"/><path d="m2 2 20 20"/>',
    bluetooth: '<path d="m7 7 10 10-5 5V2l5 5L7 17"/>',
    arrowDown: '<path d="M12 5v14"/><path d="m19 12-7 7-7-7"/>', arrowUp: '<path d="m5 12 7-7 7 7"/><path d="M12 19V5"/>',
    skipBack: '<polygon points="19 20 9 12 19 4 19 20"/><line x1="5" x2="5" y1="19" y2="5"/>',
    music: '<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>',
    image: '<rect width="18" height="18" x="3" y="3" rx="2" ry="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/>',
    monitorPlay: '<path d="M10 7.75a.75.75 0 0 1 1.142-.638l3.664 2.249a.75.75 0 0 1 0 1.278l-3.664 2.25a.75.75 0 0 1-1.142-.64z"/><path d="M12 17v4"/><path d="M8 21h8"/><rect x="2" y="3" width="20" height="14" rx="2"/>',
    globe: '<circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/>',
    sliders: '<line x1="4" x2="4" y1="21" y2="14"/><line x1="4" x2="4" y1="10" y2="3"/><line x1="12" x2="12" y1="21" y2="12"/><line x1="12" x2="12" y1="8" y2="3"/><line x1="20" x2="20" y1="21" y2="16"/><line x1="20" x2="20" y1="12" y2="3"/><line x1="2" x2="6" y1="14" y2="14"/><line x1="10" x2="14" y1="8" y2="8"/><line x1="18" x2="22" y1="16" y2="16"/>',
    plane: '<path d="M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z"/>',
  });
  // Wi-Fi avec force du signal (arcs inactifs estompés)
  const wifiIcon = (level, size = 16) => {
    const arc = (d, on) => `<path d="${d}" opacity="${on ? 1 : 0.28}"/>`;
    return `<svg class="ico" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
      <path d="M12 20h.01"/>${arc('M8.5 16.429a5 5 0 0 1 7 0', level >= 1)}${arc('M5 12.859a10 10 0 0 1 14 0', level >= 2)}${arc('M2 8.82a15 15 0 0 1 20 0', level >= 3)}</svg>`;
  };
  const volIcon = (a, size = 16) => Icons.get(!a || a.mute || a.vol < 0.005 ? 'volx' : a.vol < 0.34 ? 'vol0' : a.vol < 0.67 ? 'vol1' : 'vol2', size);
  const formIcon = (f, size = 16) => Icons.get(f === 3 || f === 5 ? 'headphones' : f === 4 ? 'mic' : f === 2 || f === 9 ? 'desktop' : 'speaker', size); // casque / HDMI / haut-parleurs
  const devName = (n) => String(n || '').replace(/\s*\((.*)\)\s*$/, (m, inner) => (inner.length < 28 ? ` · ${inner}` : '')).trim();
  const speed = (bps) => {
    if (bps < 1000) return `${Math.round(bps)} o/s`;
    if (bps < 1e6) return `${(bps / 1e3).toFixed(bps < 1e4 ? 1 : 0).replace('.', ',')} Ko/s`;
    return `${(bps / 1e6).toFixed(bps < 1e7 ? 1 : 0).replace('.', ',')} Mo/s`;
  };

  // ---------- État partagé ----------
  const S = AY.sys = { status: null, hist: { rx: [], tx: [] }, tray: [], media: null };
  let users = 0, pollT = null;
  let polling = false; // pas de relevé empilé si l'hôte natif est lent
  async function poll() {
    if (document.body.dataset.away === '1' || polling) return;
    polling = true;
    try {
      const st = await window.ay.sysStatus();
      S.status = st;
      const r = (st.net && st.net.rates) || { rx: 0, tx: 0 };
      S.hist.rx.push(r.rx); S.hist.tx.push(r.tx);
      if (S.hist.rx.length > 40) { S.hist.rx.shift(); S.hist.tx.shift(); }
      AY.bus.emit('sys', st);
    } catch (e) { /* helper en cours de démarrage */ }
    polling = false;
  }
  // son, langue, réseau : chaque seconde (toutes les 2 s en mode économie, sauf panneau ouvert)
  let tick = 0;
  const use = () => { if (!users++) { poll(); pollT = setInterval(() => { if (!AY.eco.on || AY.openPanelOpen || ++tick % 2) poll(); }, 1000); } return () => { if (!--users) clearInterval(pollT); }; };
  // ordre stable d'un lancement à l'autre : par application, puis par infobulle
  const exe = (t) => String(t.path || '').split('\\').pop().toLowerCase();
  const setTray = (l) => {
    S.tray = (l || []).slice().sort((a, b) => exe(a).localeCompare(exe(b)) || String(a.tip).localeCompare(String(b.tip)));
    AY.bus.emit('tray', S.tray);
  };
  window.ay.onTray(setTray);
  window.ay.trayList().then(setTray).catch(() => {});

  // ---------- Curseur (son) : glisser, molette, clavier ----------
  // onSet est limité (~25/s) ; la valeur affichée suit le doigt sans attendre Windows.
  function slider(sl, { get, onSet, onMute }) {
    let drag = false, last = 0, pending = null, hold = 0;
    const fill = sl.querySelector('.sl-fill'), pct = sl.querySelector('.sl-pct');
    const show = (v) => { fill.style.width = `${v * 100}%`; if (pct) pct.textContent = `${Math.round(v * 100)}\u202f%`; };
    const flush = () => { if (pending != null) { onSet(pending); pending = null; last = performance.now(); } };
    const set = (v, now) => {
      v = clamp(Math.round(v * 100) / 100);
      show(v); sl._v = v; hold = performance.now() + 900;
      pending = v;
      if (now || performance.now() - last > 40) flush(); else setTimeout(flush, 45);
    };
    const at = (e) => { const r = sl.getBoundingClientRect(); return (e.clientX - r.left) / r.width; };
    sl.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      if (e.target.closest('[data-mute]')) { e.preventDefault(); onMute && onMute(); return; }
      drag = true; sl.setPointerCapture(e.pointerId); sl.classList.add('drag'); set(at(e));
    });
    sl.addEventListener('pointermove', (e) => { if (drag) set(at(e)); });
    const end = () => { if (!drag) return; drag = false; sl.classList.remove('drag'); flush(); };
    sl.addEventListener('pointerup', end); sl.addEventListener('pointercancel', end);
    sl.addEventListener('wheel', (e) => { e.preventDefault(); e.stopPropagation(); set((sl._v ?? get()) + (e.deltaY < 0 ? 0.02 : -0.02), true); }, { passive: false });
    sl.addEventListener('keydown', (e) => {
      const d = { ArrowRight: 0.02, ArrowUp: 0.02, ArrowLeft: -0.02, ArrowDown: -0.02, PageUp: 0.1, PageDown: -0.1 }[e.key];
      if (d) { e.preventDefault(); set((sl._v ?? get()) + d, true); }
    });
    sl.tabIndex = 0;
    // valeur venue de Windows (ignorée pendant qu'on manipule le curseur)
    sl.sync = (v) => { if (drag || performance.now() < hold) return; sl._v = v; show(v); };
    sl.sync(get());
    return sl;
  }
  const sliderHtml = (cls, icon, label) => `<div class="sl ${cls}" role="slider">
    <div class="sl-fill"></div><div class="sl-peak"></div>
    <button class="sl-ico" data-mute title="Couper / rétablir">${icon}</button>
    ${label != null ? `<span class="sl-name ellipsis">${label}</span>` : ''}<span class="sl-pct num"></span></div>`;
  Object.assign(AY, { slider, sliderHtml });   // aussi pour la luminosité (display.js)

  const iconCache = new Map();
  const appIcon = (p) => { if (!p) return Promise.resolve(null); if (!iconCache.has(p)) iconCache.set(p, window.ay.appIcon(p).catch(() => null)); return iconCache.get(p); };

  // ================= Panneau Son (mélangeur) =================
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
      if (appsBox._keys !== keys) {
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
      if (!alive || g !== gen) return;
      st = r;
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
    refresh(); peaks();
    const t = setInterval(refresh, 1500);
    return () => { alive = false; clearInterval(t); peakOn = false; };
  }

  // ================= Panneau Réseau =================
  function chart(rx, tx, w, h) {
    const max = Math.max(32e3, ...rx, ...tx) * 1.15;
    const line = (a) => a.map((v, i) => `${i ? 'L' : 'M'}${((i / Math.max(a.length - 1, 1)) * w).toFixed(1)},${(h - 2 - (v / max) * (h - 4)).toFixed(1)}`).join('');
    const area = (a) => `${line(a)}L${w},${h}L0,${h}Z`;
    return `<svg width="100%" height="${h}" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" class="nt-chart">
      <defs><linearGradient id="nt-g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:var(--net-rx)" stop-opacity=".35"/><stop offset="1" style="stop-color:var(--net-rx)" stop-opacity="0"/></linearGradient></defs>
      ${rx.length > 1 ? `<path d="${area(rx)}" fill="url(#nt-g)"/><path d="${line(rx)}" fill="none" style="stroke:var(--net-rx)" stroke-width="2" vector-effect="non-scaling-stroke"/><path d="${line(tx)}" fill="none" stroke="#bf5af2" stroke-width="2" vector-effect="non-scaling-stroke"/>` : ''}</svg>`;
  }
  const netKind = (st) => {
    const n = st && st.net;
    if (!n || !n.main) return { icon: Icons.get('wifioff', 16), label: 'Hors ligne', off: true };
    if (n.main.wifi) { const s = n.wifi ? n.wifi.signal : 80; return { icon: wifiIcon(s >= 70 ? 3 : s >= 40 ? 2 : 1, 16), label: n.wifi ? n.wifi.ssid : 'Wi-Fi', wifi: true }; }
    return { icon: Icons.get('ethernet', 16), label: 'Ethernet' };
  };
  // Le panneau Réseau a trois vues : réseau, Bluetooth (appareils appairés), ajout d'un appareil Bluetooth
  function netPanel(p, ctx) {
    let stop = null;
    const show = (view) => {
      if (stop) stop();
      stop = view(p, ctx, show);
      if (AY._.kbd) { const f = p.querySelector('[data-back], button'); if (f) f.focus(); }
    };
    show(netMain);
    return () => stop();
  }
  function netMain(p, ctx, show) {
    p.innerHTML = `${ctx.ui.head(Icons.get('globe', 16), 'Réseau')}
      <div class="nt">
        <div class="nt-card"><span class="nt-big"></span><div class="nt-who"><b class="ellipsis"></b><small></small></div><span class="nt-sig num"></span></div>
        <div class="nt-live"><div class="nt-rates"><span class="nt-down">${Icons.get('arrowDown', 13)}<b class="num"></b></span><span class="nt-up"><b class="num"></b>${Icons.get('arrowUp', 13)}</span></div><div class="nt-ch"></div></div>
        <div class="nt-toggles"><button class="qt" data-radio="wifi">${wifiIcon(3, 17)}<span>Wi-Fi</span></button><button class="qt" data-bt hidden>${Icons.get('bluetooth', 17)}<span>Bluetooth</span></button><button class="qt" data-open="ms-settings:network-airplanemode">${Icons.get('plane', 17)}<span>Avion</span></button></div>
        <button class="nt-bt" hidden><span class="nt-bt-ic">${Icons.get('bluetooth', 16)}</span><span class="nt-bt-t"><b>Appareils Bluetooth</b><small class="ellipsis"></small></span>${Icons.get('chevR', 16)}</button>
        <div class="nt-rows"></div>
      </div>
      ${ctx.ui.foot('', `<button class="btn small" data-quick data-win>Réglages rapides</button><button class="btn small" data-open="ms-settings:network">Paramètres réseau</button>`)}`;
    const draw = () => {
      const st = S.status; if (!st) return;
      const n = st.net, k = netKind(st), m = n.main;
      p.querySelector('.nt-big').innerHTML = k.wifi ? wifiIcon(3, 22) : k.off ? Icons.get('wifioff', 22) : Icons.get('ethernet', 22);
      p.querySelector('.nt-big').classList.toggle('off', !!k.off);
      p.querySelector('.nt-who b').textContent = k.label;
      p.querySelector('.nt-who small').textContent = m ? `Connecté${m.speed ? ` · ${m.speed >= 1e9 ? (m.speed / 1e9).toFixed(1).replace('.', ',') + ' Gb/s' : Math.round(m.speed / 1e6) + ' Mb/s'}` : ''}` : 'Aucune connexion';
      p.querySelector('.nt-sig').textContent = n.wifi && n.wifi.signal ? `${n.wifi.signal}\u202f%` : '';
      p.querySelector('.nt-down b').textContent = speed(n.rates.rx);
      p.querySelector('.nt-up b').textContent = speed(n.rates.tx);
      p.querySelector('.nt-ch').innerHTML = chart(S.hist.rx, S.hist.tx, 300, 54);
      const rows = [];
      if (m) {
        rows.push(['Adresse IP', m.ip], ['Passerelle', m.gw]);
        if (n.wifi && n.wifi.band) rows.push(['Bande', n.wifi.band]);
        rows.push(['Carte', m.desc]);
      }
      ctx.set(p.querySelector('.nt-rows'), rows.map(([a, b]) => `<div class="nt-row"><span>${a}</span><b class="ellipsis">${esc(b || '—')}</b></div>`).join(''));
    };
    // radio Wi-Fi : lue à l'ouverture, basculée au clic
    // cachée jusqu'à la première lecture : un clic avant elle enverrait toujours « allumer »
    p.querySelectorAll('[data-radio]').forEach((b) => (b.hidden = true));
    let closed = false;
    const radios = async () => {
      try {
        const r = await window.ay.radios();
        if (closed) return;
        p.querySelectorAll('[data-radio]').forEach((b) => {
          const v = r[b.dataset.radio];
          b.hidden = v == null; b.classList.toggle('on', v === 'On'); b.disabled = v === 'Disabled';
          if (v === 'Disabled') b.title = 'Désactivé par un interrupteur ou le pilote';
        });
      } catch {}
    };
    p.querySelectorAll('[data-radio]').forEach((b) => (b.onclick = async () => {
      if (b.classList.contains('busy')) return; // un double clic lancerait deux bascules dans le désordre
      const on = !b.classList.contains('on'); b.classList.toggle('on', on); b.classList.add('busy');
      const res = await window.ay.setRadio(b.dataset.radio, on).catch(() => '');
      if (res && res !== 'Allowed') { b.title = 'Refusé par Windows'; console.warn('radio', b.dataset.radio, res); }
      b.classList.remove('busy'); radios();
    }));
    // Bluetooth : bouton (radio) et ligne « Appareils Bluetooth » vers la vue des appareils, cachés sans adaptateur
    const btTile = p.querySelector('[data-bt]'), btRow = p.querySelector('.nt-bt');
    const drawBt = () => {
      const b = bt.last, has = !!b && b.radio !== 'absent';
      btTile.hidden = btRow.hidden = !has;
      if (!has) return;
      btTile.classList.toggle('on', b.radio === 'On'); btTile.disabled = b.radio === 'Disabled';
      btRow.querySelector('small').textContent = btSummary(b);
    };
    const loadBt = async () => { await btLoad(); if (!closed) drawBt(); };
    btTile.onclick = async () => {
      if (btTile.classList.contains('busy')) return;
      btTile.classList.add('busy');
      await btSetRadio(!btTile.classList.contains('on'));
      btTile.classList.remove('busy');
      if (!closed) drawBt();
    };
    btRow.onclick = () => show(btView);
    p.querySelectorAll('[data-open]').forEach((b) => (b.onclick = () => { window.ay.open(b.dataset.open); ctx.closePanel(); }));
    p.querySelector('[data-quick]').onclick = () => { ctx.closePanel(); setTimeout(() => window.ay.quickSettings(), 120); };
    draw(); radios(); drawBt(); loadBt();
    const btT = setInterval(loadBt, 5000);
    const stop = use();
    const off = ctx.bus.on('sys', draw);
    return () => { closed = true; clearInterval(btT); off(); stop(); };
  }

  // ================= Bluetooth =================
  Icons.add({
    mouse: '<rect x="5" y="2" width="14" height="20" rx="7"/><path d="M12 6v4"/>',
    keyboard: '<path d="M10 8h.01"/><path d="M12 12h.01"/><path d="M14 8h.01"/><path d="M16 12h.01"/><path d="M18 8h.01"/><path d="M6 8h.01"/><path d="M7 16h10"/><path d="M8 12h.01"/><rect width="20" height="16" x="2" y="4" rx="2"/>',
    gamepad: '<line x1="6" x2="10" y1="11" y2="11"/><line x1="8" x2="8" y1="9" y2="13"/><line x1="15" x2="15.01" y1="12" y2="12"/><line x1="18" x2="18.01" y1="10" y2="10"/><path d="M17.32 5H6.68a4 4 0 0 0-3.978 3.59c-.006.052-.01.101-.017.152C2.604 9.416 2 14.456 2 16a3 3 0 0 0 3 3c1 0 1.5-.5 2-1l1.414-1.414A2 2 0 0 1 9.828 16h4.344a2 2 0 0 1 1.414.586L17 18c.5.5 1 1 2 1a3 3 0 0 0 3-3c0-1.545-.604-6.584-.685-7.258-.007-.05-.011-.1-.017-.151A4 4 0 0 0 17.32 5z"/>',
    phone: '<rect width="14" height="20" x="5" y="2" rx="2" ry="2"/><path d="M12 18h.01"/>',
    watch: '<circle cx="12" cy="12" r="6"/><polyline points="12 10 12 12 13 13"/><path d="m16.13 7.66-.81-4.05a2 2 0 0 0-2-1.61h-2.68a2 2 0 0 0-2 1.61l-.78 4.05"/><path d="m7.88 16.36.8 4a2 2 0 0 0 2 1.61h2.72a2 2 0 0 0 2-1.61l.81-4.05"/>',
  });
  const BT_KINDS = {
    headphones: ['headphones', 'Casque'], speaker: ['speaker', 'Enceinte'], mouse: ['mouse', 'Souris'], keyboard: ['keyboard', 'Clavier'],
    gamepad: ['gamepad', 'Manette'], phone: ['phone', 'Téléphone'], computer: ['desktop', 'Ordinateur'], watch: ['watch', 'Montre'], other: ['bluetooth', 'Appareil'],
  };
  // Type d'appareil : icône donnée par BlueZ (Linux), sinon classe Bluetooth (appareils classiques) ou apparence (Bluetooth LE)
  function btKind(d) {
    const ic = d.icon || '';
    if (ic) return /headset|headphone/.test(ic) ? 'headphones' : /audio|speaker/.test(ic) ? 'speaker' : /mouse|tablet/.test(ic) ? 'mouse' : /keyboard/.test(ic) ? 'keyboard'
      : /gaming|joystick/.test(ic) ? 'gamepad' : /phone/.test(ic) ? 'phone' : /computer/.test(ic) ? 'computer' : 'other';
    if (d.major === 4) return [1, 2, 6].includes(d.minor) ? 'headphones' : 'speaker';               // audio : casque, mains libres, écouteurs / le reste
    if (d.major === 5) return d.minor & 0x10 ? 'keyboard' : d.minor & 0x20 ? 'mouse' : [1, 2].includes(d.minor & 0xf) ? 'gamepad' : 'other';
    if (d.cat === 15) return d.sub === 1 ? 'keyboard' : d.sub === 2 ? 'mouse' : d.sub === 3 || d.sub === 4 ? 'gamepad' : 'other';
    return { 1: 'computer', 2: 'phone', 7: 'watch' }[d.major] || { 1: 'phone', 2: 'computer', 3: 'watch', 33: 'speaker', 37: 'headphones' }[d.cat] || 'other';
  }
  const btIcon = (d, size) => Icons.get(BT_KINDS[btKind(d)][0], size);
  const battery = (v) => `<span class="bt-bat" title="Batterie"><i style="width:${clamp(v / 100) * 100}%"></i></span>${v}\u202f%`;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  // dernière réponse du helper, partagée par les vues : { radio: 'On' | 'Off' | 'Disabled' | 'absent', devices: [...] } ou null
  const bt = { last: null };
  async function btLoad() {
    try { bt.last = await window.ay.bt(); } catch (e) { console.warn('bluetooth', e.message); }
    return bt.last;
  }
  async function btSetRadio(on) {
    const res = await window.ay.btRadio(on).catch((e) => e.message);
    if (res !== 'Allowed') console.warn('bluetooth radio', res);
    // Windows met un instant à appliquer : on relit jusqu'à voir le nouvel état (3 s au plus)
    for (let i = 0; i < 6; i++) { const b = await btLoad(); if (!b || (b.radio === 'On') === on) break; await sleep(500); }
    return res;
  }
  function btSummary(b) {
    if (b.radio === 'Disabled') return 'Coupé par le PC (interrupteur ou pilote)';
    if (b.radio !== 'On') return 'Désactivé';
    const on = b.devices.filter((d) => d.connected);
    return !on.length ? 'Aucun appareil connecté' : on.length === 1 ? `${on[0].name} · connecté` : `${on.length} appareils connectés`;
  }
  // en-tête des vues Bluetooth : retour, titre, actions à droite
  const btHead = (title, actions = '') => `<div class="ph"><button class="icon-btn" data-back title="Retour">${Icons.get('chevL', 17)}</button><span class="ph-title">${title}</span>
    <span class="ph-act">${actions}<button class="icon-btn" data-close title="Fermer">${Icons.get('x', 16)}</button></span></div>`;
  const btFoot = (ctx) => ctx.ui.foot('', '<button class="btn small" data-open="ms-settings:bluetooth">Paramètres Bluetooth</button>');

  // Vue « Bluetooth » : interrupteur, appareils appairés (connecter, déconnecter, oublier), ajout
  function btView(p, ctx, show) {
    p.innerHTML = `${btHead('Bluetooth', '<button class="switch" role="switch" aria-label="Bluetooth"></button>')}
      <div class="bt"><div class="bt-off" hidden></div>
        <div class="bt-sec"><div class="mx-h">Mes appareils</div><div class="bt-list"></div></div>
        <button class="bt-add">${Icons.get('plus', 15)}<span>Ajouter un appareil</span></button></div>
      ${btFoot(ctx)}`;
    const sw = p.querySelector('.switch'), list = p.querySelector('.bt-list'), msg = p.querySelector('.bt-off');
    let alive = true;
    const rowUi = {}; // id -> { busy: texte, ask: confirmation « Oublier », err: message }
    const ui = (id) => (rowUi[id] = rowUi[id] || {});
    const row = (d) => {
      const u = rowUi[d.id] || {};
      if (u.ask) {
        return `<div class="bt-row ask" data-id="${esc(d.id)}"><span class="bt-t"><b class="ellipsis">Oublier « ${esc(d.name)} » ?</b><small>Il faudra l'appairer à nouveau.</small></span>
          <span class="bt-act"><button class="btn small" data-act="cancel">Annuler</button><button class="btn small danger" data-act="forget">Oublier</button></span></div>`;
      }
      const state = u.busy || (d.connected ? `Connecté${d.battery >= 0 ? ` · ${battery(d.battery)}` : ''}` : 'Non connecté');
      return `<div class="bt-row${d.connected ? ' on' : ''}${u.busy ? ' busy' : ''}" data-id="${esc(d.id)}">
        <span class="bt-ic">${btIcon(d, 18)}</span>
        <span class="bt-t"><b class="ellipsis">${esc(d.name || 'Appareil sans nom')}</b><small>${state}</small>${u.err ? `<em class="bt-err">${esc(u.err)}</em>` : ''}</span>
        <span class="bt-act">${d.canConnect ? `<button class="btn small" data-act="connect"${u.busy ? ' disabled' : ''}>${d.connected ? 'Déconnecter' : 'Connecter'}</button>` : ''}
          <button class="icon-btn" data-act="ask" title="Oublier cet appareil"${u.busy ? ' disabled' : ''}>${Icons.get('trash', 14)}</button></span></div>`;
    };
    let sig = '';
    const draw = () => {
      const b = bt.last;
      const radio = b ? b.radio : 'absent';
      sw.hidden = radio === 'absent';
      sw.classList.toggle('on', radio === 'On'); sw.setAttribute('aria-checked', String(radio === 'On')); sw.disabled = radio === 'Disabled';
      const on = radio === 'On';
      msg.hidden = on;
      p.querySelector('.bt-sec').hidden = p.querySelector('.bt-add').hidden = !on;
      if (!on) {
        const [t, s] = !b ? ['Bluetooth indisponible', 'AyBar n\'a pas pu lire l\'état du Bluetooth.']
          : radio === 'absent' ? ['Pas de Bluetooth sur ce PC', 'Aucun adaptateur Bluetooth n\'a été trouvé.']
            : radio === 'Disabled' ? ['Bluetooth coupé', 'Il est coupé par un interrupteur du PC ou par le pilote.']
              : ['Bluetooth désactivé', 'Active-le pour voir et connecter tes appareils.'];
        msg.innerHTML = `<span class="bt-big">${Icons.get('bluetooth', 22)}</span><b>${t}</b><small>${s}</small>`;
        return;
      }
      // appareils connectés d'abord, puis par nom
      const l = [...b.devices].sort((x, y) => (y.connected - x.connected) || String(x.name).localeCompare(String(y.name)));
      const html = l.length ? l.map(row).join('') : '<div class="mx-empty">Aucun appareil appairé. Ajoute ton casque, ta souris ou ta manette ci-dessous.</div>';
      if (html !== sig) { sig = html; list.innerHTML = html; } // pas de reconstruction sans changement (clic en cours)
    };
    const find = (id) => bt.last && bt.last.devices.find((d) => d.id === id);
    const refresh = async () => { await btLoad(); if (alive) draw(); };
    async function connect(d) {
      const want = !d.connected, u = ui(d.id);
      u.busy = want ? 'Connexion…' : 'Déconnexion…'; u.err = ''; draw();
      let failed = false;
      try { await window.ay.btConnect(d.id, want); } catch (e) { failed = true; console.warn('bluetooth connect', e.message); }
      // Windows met quelques secondes à changer l'état : relectures rapprochées (15 s au plus)
      for (let i = 0; i < 15 && alive && !failed; i++) {
        await sleep(1000); await btLoad();
        const x = find(d.id);
        if (!x || x.connected === want) break;
      }
      const x = find(d.id);
      u.busy = '';
      if (failed || (x && x.connected !== want)) u.err = want ? 'Pas de réponse : allume l\'appareil et rapproche-le du PC.' : 'Windows n\'a pas pu le déconnecter.';
      if (alive) draw();
    }
    async function forget(d) {
      const u = ui(d.id);
      u.ask = false; u.busy = 'Suppression…'; u.err = ''; draw();
      const res = await window.ay.btForget(d.id).catch((e) => e.message);
      u.busy = '';
      if (!/^(Unpaired|AlreadyUnpaired)$/.test(res)) { u.err = 'Windows a refusé de l\'oublier.'; console.warn('bluetooth forget', res); }
      await refresh();
    }
    list.addEventListener('click', (e) => {
      const b = e.target.closest('[data-act]'), r = e.target.closest('.bt-row');
      const d = r && find(r.dataset.id);
      if (!b || !d) return;
      const u = ui(d.id), act = b.dataset.act;
      if (act === 'connect') connect(d);
      else if (act === 'ask' || act === 'cancel') { u.ask = act === 'ask'; u.err = ''; draw(); }
      else if (act === 'forget') forget(d);
    });
    sw.onclick = async () => {
      if (sw.classList.contains('busy')) return;
      sw.classList.add('busy'); sw.classList.toggle('on');
      await btSetRadio(sw.classList.contains('on'));
      sw.classList.remove('busy');
      if (alive) draw();
    };
    p.querySelector('[data-back]').onclick = () => show(netMain);
    p.querySelector('.bt-add').onclick = () => show(btAddView);
    p.querySelectorAll('[data-open]').forEach((b) => (b.onclick = () => { window.ay.open(b.dataset.open); ctx.closePanel(); }));
    draw(); refresh();
    const t = setInterval(refresh, 4000);
    return () => { alive = false; clearInterval(t); };
  }

  // Vue « Ajouter un appareil » : recherche des appareils à proximité, appairage simple ;
  // si Windows demande un code ou une confirmation, l'appairage se termine dans ses Paramètres.
  const PAIR_ASK = /Authentication|RequiredHandler|ProtectionLevel|PairingCanceled|RejectedByHandler/;
  function btAddView(p, ctx, show) {
    p.innerHTML = `${btHead('Ajouter un appareil')}
      <div class="bt"><div class="bt-scan"><span class="bt-spin">${Icons.get('refresh', 14)}</span><span>Recherche d'appareils à proximité…</span></div>
        <small class="bt-hint">Mets l'appareil en mode appairage : en général, maintiens son bouton Bluetooth ou d'allumage quelques secondes.</small>
        <div class="bt-list"></div></div>
      ${btFoot(ctx)}`;
    const list = p.querySelector('.bt-list'), scan = p.querySelector('.bt-scan');
    let alive = true, res = null, err = '', pairAt = 0, done = '';
    const t0 = Date.now();
    let sig = '';
    const draw = () => {
      const pair = res && res.pair;
      scan.hidden = !!err;
      // Bluetooth LE : beaucoup d'objets sans nom ou non connectables (balises) ; Windows ne les montre pas non plus
      const l = ((res && res.devices) || []).filter((d) => d.name && d.connectable !== 0);
      let html = err ? `<div class="bt-msg">${esc(err)}</div>` : '';
      html += l.map((d) => {
        const mine = pair && pair.id === d.id;
        const st = !mine ? '' : pair.status === 'pending' ? (Date.now() - pairAt > 45e3 ? 'timeout' : 'pending') : pair.status;
        const ok = /^(Paired|AlreadyPaired)$/.test(st);
        const note = !mine || st === 'pending' || ok ? ''
          : st === 'timeout' || PAIR_ASK.test(st) ? 'L\'appareil demande une confirmation ou un code : termine l\'appairage dans les Paramètres Bluetooth.'
            : `Appairage impossible (${st}). Vérifie que l'appareil est bien en mode appairage.`;
        const btn = st === 'pending' ? `<button class="btn small" disabled><span class="bt-spin">${Icons.get('refresh', 12)}</span>Appairage…</button>`
          : ok ? `<span class="bt-ok">${Icons.get('check', 14)}Appairé</span>`
            : `<button class="btn small primary" data-pair${pair && pair.status === 'pending' ? ' disabled' : ''}>Appairer</button>`;
        return `<div class="bt-row" data-id="${esc(d.id)}"><span class="bt-ic">${btIcon(d, 18)}</span>
          <span class="bt-t"><b class="ellipsis">${esc(d.name)}</b><small>${BT_KINDS[btKind(d)][1]}</small>${note ? `<em class="bt-err">${esc(note)}${PAIR_ASK.test(st) || st === 'timeout' ? ` <button class="bt-link" data-open="ms-settings:bluetooth">Ouvrir</button>` : ''}</em>` : ''}</span>
          <span class="bt-act">${btn}</span></div>`;
      }).join('');
      if (!l.length && !err) html += Date.now() - t0 > 12e3 ? '<div class="mx-empty">Aucun appareil trouvé pour l\'instant. La recherche continue.</div>' : '';
      if (html !== sig) { sig = html; list.innerHTML = html; }
      // appairé : retour à la liste des appareils
      if (pair && /^(Paired|AlreadyPaired)$/.test(pair.status) && done !== pair.id) { done = pair.id; setTimeout(() => { if (alive) show(btView); }, 1500); }
    };
    const poll = async () => {
      try { res = await window.ay.btScan(true); err = ''; } catch (e) { err = 'Recherche impossible : vérifie que le Bluetooth est activé.'; console.warn('bluetooth scan', e.message); }
      if (alive) draw();
    };
    list.addEventListener('click', async (e) => {
      const o = e.target.closest('[data-open]');
      if (o) { window.ay.open(o.dataset.open); ctx.closePanel(); return; }
      const b = e.target.closest('[data-pair]'), r = e.target.closest('.bt-row');
      if (!b || !r) return;
      b.disabled = true;
      pairAt = Date.now();
      try { await window.ay.btPair(r.dataset.id); } catch (er) { console.warn('bluetooth pair', er.message); }
      poll();
    });
    p.querySelector('[data-back]').onclick = () => show(btView);
    p.querySelectorAll('.pf [data-open]').forEach((b) => (b.onclick = () => { window.ay.open(b.dataset.open); ctx.closePanel(); }));
    poll();
    const t = setInterval(poll, 1500);
    return () => { alive = false; clearInterval(t); window.ay.btScan(false).catch(() => {}); };
  }

  // ================= Panneau Icônes cachées =================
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
      const l = S.tray;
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
    window.ay.trayList().then((l) => { S.tray = l || []; draw(); }).catch(() => {});
    return ctx.bus.on('tray', draw);
  }

  // ================= Média : plusieurs sources (une par app / onglet qui joue) =================
  // S.media = la source suivie : celle choisie par l'utilisateur tant qu'elle existe, sinon celle qui joue
  // (de préférence celle déjà affichée), sinon la source courante de Windows. S.mediaList = toutes les sources.
  let mediaPick = '';
  // source qu'on vient de mettre en pause depuis AyBar : le widget la garde un moment (un second clic la relance)
  let mediaHold = { id: '', until: 0 };
  // position demandée à l'instant : Windows met parfois quelques secondes à renvoyer la nouvelle
  let seekHold = { id: '', pos: 0, at: 0 };
  const artRatio = new Map(); // image -> largeur / hauteur (chargée une fois)
  const ratioOf = (url) => {
    if (!url) return 1;
    if (!artRatio.has(url)) {
      artRatio.set(url, 1);
      const im = new Image();
      im.onload = () => { artRatio.set(url, im.naturalWidth / Math.max(1, im.naturalHeight)); AY.bus.emit('media', S.media); };
      im.src = url;
    }
    return artRatio.get(url);
  };
  // vidéo (YouTube, Twitch…) : miniature large, ou onglet de navigateur d'un site vidéo
  const isVideo = (m) => !!m && (ratioOf(m.art) > 1.25 || (m.browser && /youtube|twitch|vimeo|dailymotion/i.test(m.winTitle || '')));
  const appLabel = (id) => {
    const s = String(id || '').toLowerCase();
    if (s.includes('spotify')) return 'Spotify';
    if (s.includes('chrome')) return 'Google Chrome';
    if (s.includes('msedge')) return 'Microsoft Edge';
    if (s.includes('firefox') || s === '308046b0af4a39cb') return 'Firefox';
    if (s.includes('zunemusic') || s.includes('media')) return 'Lecteur multimédia';
    if (s.includes('zunevideo')) return 'Films et TV';
    return String(id || '').replace(/\.exe$/i, '').split(/[!\\]/).pop();
  };
  const appImg = (m, size) => (m.icon ? `<img src="${m.icon}" draggable="false" alt="">` : Icons.get('music', size));
  const artHtml = (m, size) => (m.art ? `<img src="${m.art}" draggable="false" alt="">` : m.icon ? `<img class="md-ico" src="${m.icon}" draggable="false" alt="">` : Icons.get('music', size));
  const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  const posOf = (m) => clamp(m.playing && m.at ? m.pos + (Date.now() - m.at) / 1000 : m.pos, 0, m.dur > 0 ? m.dur : Infinity);
  const canSeek = (m) => !!(m && m.canSeek && m.dur > 1);
  const mediaView = () => (AY._.config && AY._.config.mediaView === 'image' ? 'image' : 'video');
  function setMediaView(v) {
    AY._.config.mediaView = v; // tout de suite à l'écran, la config suit
    window.ay.setConfig({ mediaView: v });
    AY.bus.emit('media', S.media);
  }

  let mediaUsers = 0, mediaT = null;
  async function pollMedia() {
    try {
      const r = await window.ay.media();
      const list = ((r && r.sessions) || []).filter((m) => m.title || m.artist);
      if (mediaPick && !list.some((m) => m.id === mediaPick)) mediaPick = '';
      const now = Date.now();
      for (const x of list) if (x.id === seekHold.id && now - seekHold.at < 3000) { x.pos = seekHold.pos + (x.playing ? (now - seekHold.at) / 1000 : 0); x.at = now; }
      const cur = r && r.current;
      const shown = S.media && S.media.id, held = now < mediaHold.until && mediaHold.id;
      const m = list.find((x) => x.id === mediaPick) || list.find((x) => x.id === held) || list.find((x) => x.playing && x.id === shown)
        || list.find((x) => x.playing && x.id === cur) || list.find((x) => x.playing) || list.find((x) => x.id === cur) || list[0] || null;
      const key = (x) => JSON.stringify(x && { ...x, pos: 0, at: 0 });
      const prev = key(S.mediaList) + (S.media && S.media.id);
      S.mediaList = list;
      S.media = m;
      if (key(list) + (m && m.id) !== prev || m) AY.bus.emit('media', S.media);
    } catch {}
  }
  const useMedia = () => { if (!mediaUsers++) { pollMedia(); mediaT = setInterval(pollMedia, 2500); } return () => { if (!--mediaUsers) clearInterval(mediaT); }; };
  // commande sur une source (la suivie par défaut) ; lecture/pause et position appliquées tout de suite à l'écran
  async function mediaDo(cmd, m = S.media, pos = 0) {
    if (!m) return;
    if (cmd === 'toggle') { m.pos = posOf(m); m.at = Date.now(); m.playing = !m.playing; if (m === S.media) mediaHold = { id: m.id, until: Date.now() + 60e3 }; AY.bus.emit('media', S.media); }
    if (cmd === 'seek') { pos = clamp(pos, 0, m.dur); m.pos = pos; m.at = Date.now(); seekHold = { id: m.id, pos, at: m.at }; AY.bus.emit('media', S.media); }
    await window.ay.mediaCmd(cmd, m.id, pos);
    setTimeout(pollMedia, 300);
  }
  function mediaFollow(id) { mediaPick = id; S.media = (S.mediaList || []).find((x) => x.id === id) || S.media; AY.bus.emit('media', S.media); }

  // ---------- Son de l'app qui joue : sa session audio (même exe, sinon même nom) ----------
  const fileOf = (p) => String(p || '').split(/[\\/]/).pop().toLowerCase();
  function audioOf(m, apps) {
    if (!m || !apps) return null;
    const l = apps.filter((a) => !a.sys), ex = String(m.exe || '').toLowerCase(), name = appLabel(m.app).toLowerCase();
    return (ex && (l.find((a) => String(a.path).toLowerCase() === ex) || l.find((a) => fileOf(a.path) === fileOf(ex))))
      || l.find((a) => String(a.name).toLowerCase() === name) || null;
  }
  // état du mélangeur partagé par la tuile (molette) et le panneau, relu au plus une fois par « age » ms
  let mixAt = 0, mixP = null;
  const readMixer = (age) => {
    if (!mixP || Date.now() - mixAt > age) { mixAt = Date.now(); mixP = window.ay.audioFull().then((r) => (S.mix = r)).catch(() => S.mix || null); }
    return mixP;
  };
  const mediaAudio = () => audioOf(S.media, S.mix && S.mix.apps);
  function setAppAudio(a, { vol = null, mute = null }) {
    if (vol != null) { a.vol = clamp(Math.round(vol * 100) / 100); if (a.vol > 0 && a.mute && mute == null) mute = false; }
    if (mute != null) a.mute = mute;
    window.ay.audioSet({ target: 'app', key: a.key, vol: vol == null ? null : a.vol, mute });
    AY.bus.emit('media-audio', a);
  }
  const audioTip = (a) => `${a.name} · ${a.mute ? 'son coupé' : Math.round(a.vol * 100) + '\u202f%'}`;

  // clic droit sur la tuile : lecture, piste, aperçu, choix de la source
  const mediaActions = () => {
    const m = S.media; if (!m) return [];
    const acts = [
      { label: m.playing ? 'Pause' : 'Lecture', run: () => mediaDo('toggle') },
      { label: 'Suivant', enabled: !!m.canNext, run: () => mediaDo('next') },
      { label: 'Précédent', enabled: !!m.canPrev, run: () => mediaDo('prev') },
      { label: 'Aperçu vidéo en direct', checked: mediaView() === 'video', run: () => setMediaView(mediaView() === 'video' ? 'image' : 'video') },
    ];
    const list = S.mediaList || [];
    if (list.length > 1) for (const x of list) acts.push({ group: 'Source', label: `${x.title || appLabel(x.app)} · ${appLabel(x.app)}`, checked: x.id === m.id, run: () => mediaFollow(x.id) });
    return acts;
  };

  // Image fixe des fenêtres : hwnd -> image, gardée tant que la fenêtre joue (fenêtre réduite : la dernière connue)
  const shots = new Map();
  const twitchShots = new Map(); // chaîne Twitch -> aperçu officiel du live

  // ================= Panneau Média =================
  // Zone d'image : en mode « vidéo », aperçu en direct de la fenêtre qui joue (Windows) ; dessous, et en mode « image » :
  // l'aperçu du live Twitch, la pochette ou une image fixe de la fenêtre, sinon la grande icône de l'app sur un fond flou.
  // Fenêtre réduite (plus d'aperçu en direct possible) : la dernière image de la fenêtre, avec un badge pour la ramener.
  function mediaPanel(p, ctx) {
    if (!S.media) { ctx.closePanel(); return null; }
    const viewSeg = `<span class="md-view" role="group" aria-label="Affichage de la zone d'image">
      <button data-view="image" title="Image : pochette ou image fixe" aria-label="Image">${Icons.get('image', 14)}</button>
      <button data-view="video" title="Vidéo : aperçu en direct de la fenêtre" aria-label="Vidéo">${Icons.get('monitorPlay', 14)}</button></span>`;
    p.innerHTML = `${ctx.ui.head(Icons.get('music', 16), 'Lecture en cours', '', viewSeg)}<div class="md-p">
      <div class="md-stage"><div class="md-art"></div><span class="md-app"></span><span class="md-min">Réduite · clic pour l'afficher</span></div>
      <div class="md-info"><b class="ellipsis"></b><span class="ellipsis"></span></div>
      <div class="md-seek" aria-label="Position dans la piste" aria-keyshortcuts="ArrowLeft ArrowRight"><div class="md-prog"><i></i></div><span class="md-at num" hidden></span></div>
      <div class="md-times num"><span></span><span></span></div>
      <div class="md-ctl"><button data-c="prev" aria-label="Précédent" title="Précédent">${Icons.get('skipBack', 20)}</button><button data-c="toggle" class="md-play" aria-keyshortcuts="Space"></button><button data-c="next" aria-label="Suivant" title="Suivant">${Icons.get('skip', 20)}</button></div>
      <div class="md-vol" hidden>${sliderHtml('md-sl', volIcon(null, 17), '')}</div></div>
      <div class="md-none" hidden>${Icons.get('music', 26)}<b>Rien ne joue</b><span>Lance une musique ou une vidéo : elle s'affichera ici</span></div>
      <div class="md-srcs" hidden><div class="sec-h">Sources</div><div class="md-list"></div></div>`;
    const $ = (s) => p.querySelector(s);
    const stage = $('.md-stage'), art = $('.md-art'), list = $('.md-list'), seek = $('.md-seek'), info = $('.md-info');
    const [tA, tB] = p.querySelectorAll('.md-times span');
    let shown = '', rowsKey = '', title = '', live = false;
    let drag = null, hover = null; // position visée en glissant / survolée (secondes)

    // ---- volume de l'app qui joue ----
    let aud = null;
    const vol = slider($('.md-sl'), {
      get: () => (aud ? aud.vol : 0),
      onSet: (v) => { if (aud) { setAppAudio(aud, { vol: v }); } },
      onMute: () => { if (aud) setAppAudio(aud, { mute: !aud.mute }); },
    });
    vol.setAttribute('aria-keyshortcuts', 'ArrowUp ArrowDown M');
    const drawVol = () => {
      aud = mediaAudio();
      $('.md-vol').hidden = !aud || !S.media;
      if (!aud) return;
      vol.setAttribute('aria-label', `Volume de ${aud.name}`);
      vol.querySelector('.sl-name').textContent = aud.name;
      vol.querySelector('.sl-ico').innerHTML = volIcon(aud, 17);
      vol.querySelector('.sl-ico').title = aud.mute ? 'Rétablir le son (M)' : 'Couper le son (M)';
      vol.classList.toggle('muted', !!aud.mute);
      vol.sync(aud.vol);
    };

    const drawProg = () => {
      const m = S.media; if (!m) return;
      const show = m.dur > 1, pos = drag ?? posOf(m);
      seek.style.visibility = $('.md-times').style.visibility = show ? '' : 'hidden';
      seek.classList.toggle('can', canSeek(m));
      seek.classList.toggle('drag', drag != null);
      $('.md-prog i').style.width = `${show ? clamp(pos / m.dur) * 100 : 0}%`;
      tA.textContent = show ? clock(pos) : '';
      // au survol : temps restant à la place de la durée
      tB.textContent = !show ? '' : hover != null || drag != null ? `−${clock(Math.max(0, m.dur - pos))}` : clock(m.dur);
      if (canSeek(m)) {
        seek.setAttribute('role', 'slider'); seek.tabIndex = 0;
        seek.setAttribute('aria-valuemin', 0); seek.setAttribute('aria-valuemax', Math.round(m.dur)); seek.setAttribute('aria-valuenow', Math.round(pos));
        seek.setAttribute('aria-valuetext', `${clock(pos)} sur ${clock(m.dur)}`);
      } else { seek.removeAttribute('role'); seek.removeAttribute('tabindex'); }
      const at = $('.md-at'), t = drag ?? hover;
      at.hidden = t == null || !canSeek(m);
      if (!at.hidden) { at.textContent = clock(t); at.style.left = `${clamp(t / m.dur) * 100}%`; }
    };

    // image sous l'aperçu : vidéo réduite ou en mode Vidéo = dernière image de la fenêtre, sinon la pochette d'abord
    const useFrame = (m) => !!m.hwnd && (isVideo(m) || !m.art) && (mediaView() === 'video' || m.minimized);
    // nouvelle image en fondu par-dessus l'ancienne, une fois décodée (jamais de passage par le noir)
    let artKey = '';
    const paintArt = (m, wide) => {
      const src = twitchShots.get(m.twitch) || (useFrame(m) && shots.get(m.hwnd)) || m.art || '';
      // miniature 4:3 à bandes noires (YouTube) : remplit la zone 16:9 au lieu d'y être réduite
      const fill = wide && !!src && src === m.art && ratioOf(src) > 1.25 && ratioOf(src) < 1.45;
      const key = [wide, fill, src || m.icon || ''].join('|');
      if (key === artKey) return;
      const first = !artKey;
      artKey = key;
      art.classList.toggle('tint', !src && !!m.icon);
      const lay = document.createElement('div');
      lay.className = `md-lay${first ? '' : ' x'}${fill ? ' fill' : ''}`;
      lay.innerHTML = src ? (wide ? `<img class="md-blur" src="${src}" alt="">` : '') + `<img src="${src}" draggable="false" alt="">`
        : m.icon ? `<img class="md-blur" src="${m.icon}" alt=""><img class="md-ico" src="${m.icon}" draggable="false" alt="">`
          : Icons.get('music', 40);
      if (first) { art.replaceChildren(lay); return; }
      const im = lay.querySelector('img:not(.md-blur)');
      (im ? im.decode().catch(() => {}) : Promise.resolve()).then(() => {
        if (artKey !== key) return;
        art.append(lay);
        setTimeout(() => { while (lay.previousSibling) lay.previousSibling.remove(); }, 500);
      });
    };

    const draw = () => {
      const m = S.media;
      $('.md-none').hidden = !!m;
      $('.md-p').hidden = !m;
      $('.md-view').hidden = !m;
      if (!m) { $('.md-srcs').hidden = true; rowsKey = ''; shown = ''; return; }
      const view = mediaView();
      p.querySelectorAll('[data-view]').forEach((b) => { const on = b.dataset.view === view; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
      // musique avec pochette (Spotify…) : toujours la pochette en carré, jamais la fenêtre de l'app
      const music = !isVideo(m) && !!m.art;
      live = view === 'video' && !!m.hwnd && !m.minimized && !music;
      // 16:9 pour l'aperçu en direct, une vidéo, une image fixe ou une icône ; carré pour une pochette de musique
      const wide = (view === 'video' && !!m.hwnd && !music) || isVideo(m) || !m.art;
      stage.classList.toggle('video', wide);
      stage.classList.toggle('open', !!m.hwnd);
      stage.classList.toggle('min', !!(m.hwnd && m.minimized && wide));
      p.querySelector('.md-p').classList.toggle('paused', !m.playing);
      paintArt(m, wide);
      const look = m.id + (m.icon || '').length;
      if (look !== shown) { shown = look; ctx.set(p.querySelector('.md-stage .md-app'), appImg(m, 13)); }
      stage.title = m.hwnd ? `${m.minimized ? 'Afficher' : 'Ouvrir'} ${appLabel(m.app)}` : '';
      p.querySelector('.md-stage .md-app').title = appLabel(m.app);
      if (m.title !== title) {
        // changement de morceau : le texte arrive en fondu
        if (title) { info.classList.remove('in'); void info.offsetWidth; info.classList.add('in'); }
        title = m.title;
      }
      $('.md-info b').textContent = m.title || 'Lecture en cours';
      $('.md-info span').textContent = [m.artist, appLabel(m.app)].filter(Boolean).join(' · ');
      const play = $('.md-play');
      play.innerHTML = Icons.get(m.playing ? 'pauseFill' : 'playFill', 24);
      play.setAttribute('aria-label', m.playing ? 'Pause' : 'Lecture');
      play.title = `${m.playing ? 'Pause' : 'Lecture'} (Espace)`;
      $('[data-c=next]').disabled = !m.canNext;
      $('[data-c=prev]').disabled = !m.canPrev;
      drawProg();
      drawVol();
      // sources (dès qu'il y en a plusieurs) : choisir celle que suit le widget, lecture / pause de chacune
      const all = S.mediaList || [];
      $('.md-srcs').hidden = all.length < 2;
      const rk = all.map((x) => [x.id, x.title, x.playing, (x.art || '').length, (x.icon || '').length].join('|')).join('/') + m.id;
      if (rk === rowsKey) return;
      rowsKey = rk;
      list.innerHTML = all.map((x) => `<div class="md-src${x.id === m.id ? ' cur' : ''}${x.playing ? ' on' : ''}" data-id="${AY.esc(x.id)}" role="button" tabindex="0" aria-current="${x.id === m.id}">
          <span class="md-sart">${artHtml(x, 16)}<span class="md-app">${appImg(x, 10)}</span></span>
          <span class="md-st"><b class="ellipsis">${AY.esc(x.title || appLabel(x.app))}</b><small class="ellipsis">${x.playing ? '<i class="md-eq"><i></i><i></i><i></i></i>' : ''}${AY.esc(appLabel(x.app))}${x.playing ? '' : ' · en pause'}</small></span>
          <button class="md-spp" aria-label="${x.playing ? 'Pause' : 'Lecture'} : ${AY.esc(x.title || appLabel(x.app))}">${Icons.get(x.playing ? 'pauseFill' : 'playFill', 14)}</button></div>`).join('');
    };
    p.querySelectorAll('[data-c]').forEach((b) => (b.onclick = () => mediaDo(b.dataset.c)));
    p.querySelectorAll('[data-view]').forEach((b) => (b.onclick = () => { if (mediaView() !== b.dataset.view) setMediaView(b.dataset.view); }));
    list.addEventListener('click', (e) => {
      const row = e.target.closest('.md-src'); if (!row) return;
      const x = (S.mediaList || []).find((s) => s.id === row.dataset.id); if (!x) return;
      if (e.target.closest('.md-spp')) mediaDo('toggle', x); else mediaFollow(x.id);
    });
    list.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target.classList.contains('md-src')) { e.preventDefault(); mediaFollow(e.target.dataset.id); } });
    // un clic sur l'image ramène la fenêtre qui joue
    stage.addEventListener('click', () => { const m = S.media; if (m && m.hwnd) window.ay.raiseWindow(m.hwnd); });

    // ---- barre de progression : clic ou glisser pour se déplacer (si la source le permet) ----
    const timeAt = (e) => { const r = seek.getBoundingClientRect(); return clamp((e.clientX - r.left) / r.width) * S.media.dur; };
    seek.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || !canSeek(S.media)) return;
      e.preventDefault(); seek.setPointerCapture(e.pointerId); drag = timeAt(e); drawProg();
    });
    seek.addEventListener('pointermove', (e) => {
      if (!S.media || !(S.media.dur > 1)) return;
      const t = timeAt(e);
      if (drag != null) drag = t; else hover = t;
      drawProg();
    });
    const drop = () => { if (drag == null) return; const t = drag; drag = null; mediaDo('seek', S.media, t); drawProg(); };
    seek.addEventListener('pointerup', drop);
    seek.addEventListener('pointercancel', () => { drag = null; drawProg(); });
    seek.addEventListener('pointerleave', () => { hover = null; drawProg(); });

    // ---- clavier : Espace = lecture/pause, ←/→ = -10/+10 s, ↑/↓ = volume de l'app, M = muet ----
    const onKey = (e) => {
      const m = S.media;
      if (!m || e.defaultPrevented || e.ctrlKey || e.altKey || e.metaKey || !e.target.closest || e.target.closest('input, textarea, .sl')) return;
      const k = e.key;
      if (k === ' ') { if (e.target.closest('button')) return; mediaDo('toggle'); }
      else if ((k === 'ArrowLeft' || k === 'ArrowRight') && canSeek(m)) mediaDo('seek', m, posOf(m) + (k === 'ArrowLeft' ? -10 : 10));
      else if ((k === 'ArrowUp' || k === 'ArrowDown') && aud) setAppAudio(aud, { vol: aud.vol + (k === 'ArrowUp' ? 0.05 : -0.05) });
      else if ((k === 'm' || k === 'M') && aud) setAppAudio(aud, { mute: !aud.mute });
      else return;
      e.preventDefault();
    };
    document.addEventListener('keydown', onKey);

    // Aperçu en direct de la fenêtre qui joue (Windows : miniature DWM posée sur la zone 16:9, qui suit le panneau).
    // L'image fixe reste dessous : elle reprend la place si la fenêtre est réduite, fermée ou l'aperçu refusé.
    let pvKey = '', pvAt = 0, pvBusy = false;
    const preview = async () => {
      const m = S.media;
      const on = !!(m && live && p.classList.contains('show') && !document.hidden);
      if (!on) {
        if (pvKey) { pvKey = ''; stage.classList.remove('live'); window.ay.mediaPreview(null); }
        return;
      }
      const r = stage.getBoundingClientRect();
      const key = [m.hwnd, r.left, r.top, r.width, r.height, window.screenX, window.screenY].map(Math.round).join(',');
      if (pvBusy || (key === pvKey && Date.now() - pvAt < 1200)) return;
      pvBusy = true; pvKey = key; pvAt = Date.now();
      try {
        const res = await window.ay.mediaPreview({ hwnd: m.hwnd, x: r.left, y: r.top, w: r.width, h: r.height, r: parseFloat(getComputedStyle(stage).borderTopLeftRadius) || 0 });
        if (pvKey) stage.classList.toggle('live', !!(res && res.ok));
      } catch {} finally { pvBusy = false; }
    };
    // un clic dans le panneau active le dock, qui repasse devant l'aperçu : on le reposera au prochain tour
    const raise = () => { pvAt = 0; };
    p.addEventListener('pointerdown', raise);

    // image fixe de la fenêtre (pas de pochette, ou vidéo) : tout de suite, puis toutes les 10 s (panneau ouvert seulement)
    let alive = true, shotBusy = false;
    const takeShot = async () => {
      const m = S.media;
      if (!m || !m.hwnd || (m.art && !useFrame(m)) || twitchShots.has(m.twitch) || shotBusy || document.hidden) return;
      shotBusy = true;
      try {
        const url = await window.ay.mediaShot(m.hwnd, Math.round(stage.clientWidth * devicePixelRatio));
        if (url && alive) {
          for (const h of shots.keys()) if (!(S.mediaList || []).some((x) => x.hwnd === h)) shots.delete(h);
          shots.set(m.hwnd, url); draw();
        }
      } catch {} finally { shotBusy = false; }
    };
    // live Twitch : aperçu officiel relu toutes les 60 s (chaîne hors ligne : rien)
    const takeTwitch = async () => {
      const m = S.media;
      if (!m || !m.twitch || document.hidden) return;
      const url = await window.ay.mediaTwitch(m.twitch).catch(() => null);
      if (!alive) return;
      if (url) twitchShots.set(m.twitch, url); else twitchShots.delete(m.twitch);
      draw();
    };
    // son de l'app : relu toutes les 1,5 s, vu-mètre en direct dans la réglette
    const audio = async () => { await readMixer(1400); if (alive) drawVol(); };
    const peaks = async () => {
      if (!alive) return;
      if (aud && !aud.mute) {
        try { const pk = await window.ay.audioPeaks(); vol.querySelector('.sl-peak').style.width = `${clamp((pk && pk.apps[aud.key]) || 0) * 100}%`; } catch {}
      } else vol.querySelector('.sl-peak').style.width = '0';
      if (alive) setTimeout(peaks, 100);
    };
    draw(); audio(); takeTwitch(); takeShot(); peaks();
    // source, fenêtre réduite / restaurée ou mode changés : image fixe tout de suite
    const stateOf = () => { const m = S.media; return m ? [m.id, m.minimized, mediaView()].join('|') : ''; };
    let lastState = stateOf(), lastTw = S.media && S.media.twitch;
    const onMedia = () => {
      draw();
      const st = stateOf(), tw = S.media && S.media.twitch;
      if (tw !== lastTw) { lastTw = tw; takeTwitch(); }
      if (st !== lastState) { lastState = st; takeShot(); }
    };
    const t = setInterval(() => { if (drag == null) drawProg(); }, 1000);
    const pv = setInterval(preview, 300);
    const ta = setInterval(audio, 1500);
    const ts = setInterval(takeShot, 10e3);
    const tt = setInterval(takeTwitch, 60e3);
    const offs = [
      ctx.bus.on('media', onMedia),
      ctx.bus.on('media-audio', drawVol),
      ctx.bus.on('config', onMedia),
    ];
    return () => {
      alive = false;
      [t, pv, ta, ts, tt].forEach(clearInterval); offs.forEach((f) => f());
      document.removeEventListener('keydown', onKey);
      p.removeEventListener('pointerdown', raise);
      if (pvKey) { pvKey = ''; window.ay.mediaPreview(null); }
      setTimeout(() => AY.bus.emit('media', S.media), 0); // la tuile « Rien ne joue » se range une fois le panneau fermé
    };
  }

  // ---------- Langue : clic = disposition suivante ----------
  async function nextLayout() {
    const k = S.status && S.status.kbd; if (!k || k.list.length < 2) return;
    const i = k.list.findIndex((x) => x.hkl === k.cur.hkl);
    const nx = k.list[(i + 1) % k.list.length];
    k.cur = nx; AY.bus.emit('sys', S.status);
    await window.ay.setKeyboard(nx.hkl);
    setTimeout(poll, 250);
  }
  const volStep = (d) => {
    const a = S.status && S.status.audio && S.status.audio.out; if (!a) return;
    a.vol = clamp(Math.round((a.vol + d) * 50) / 50); if (a.vol > 0) a.mute = false;
    window.ay.audioSet({ target: 'out', vol: a.vol, mute: a.vol > 0 ? false : null });
    AY.bus.emit('sys', S.status);
  };
  const toggleMute = (target) => {
    const a = S.status && S.status.audio && S.status.audio[target === 'mic' ? 'mic' : 'out']; if (!a) return;
    a.mute = !a.mute; window.ay.audioSet({ target, mute: a.mute }); AY.bus.emit('sys', S.status);
  };

  // ================= Tuile « Système » : ^ · FRA · réseau · son · notifications =================
  // Comme le coin de la barre Windows, en une seule tuile compacte. Chaque icône ouvre son panneau.
  const PANELS = { tray: [trayPanel, 300], net: [netPanel, 340], sound: [mixerPanel, 360] };
  let seg = 'sound';
  AY.register({
    id: 'status', name: 'Système (son, réseau, langue…)', category: 'Système', tile: true,
    get panelWidth() { return PANELS[seg][1]; },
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
        const st = S.status; if (!st) return;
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
      const stop = use();
      const off = ctx.bus.on('sys', draw);
      return () => { off(); stop(); };
    },
    panel(p, ctx) { const a = ctx.panelAnchor; if (a && a.dataset.seg) seg = a.dataset.seg; return PANELS[seg][0](p, ctx); },
  });

  // ================= Tuiles séparées =================
  AY.register({
    id: 'tray', name: 'Icônes cachées', category: 'Système', panelWidth: 300, tip: 'Icônes cachées',
    render(el) { el.innerHTML = Icons.get('up', 17); },
    panel: trayPanel,
  });

  AY.register({
    id: 'lang', name: 'Langue du clavier', category: 'Système', tile: true,
    render(el, ctx) {
      el.innerHTML = '<b class="lg-code num"></b>';
      el.classList.add('clickable');
      el.addEventListener('click', nextLayout);
      const draw = () => { const k = S.status && S.status.kbd; if (!k) return; el.querySelector('.lg-code').textContent = k.cur.code; el.dataset.tip = `${k.cur.name}${k.list.length > 1 ? ' · clic pour changer' : ''}`; };
      draw(); const stop = use(); const off = ctx.bus.on('sys', draw);
      return () => { off(); stop(); };
    },
  });

  AY.register({
    id: 'audio', name: 'Son (sortie)', category: 'Système', tile: true, panelWidth: 360,
    render(el, ctx) {
      el.innerHTML = `<div class="au-top"><span class="au-ic" aria-label="Couper / rétablir"></span><b class="au-name ellipsis"></b><span class="au-pct num"></span></div>
        <div class="au-bar"><i></i></div>`;
      const ic = el.querySelector('.au-ic'), bar = el.querySelector('.au-bar');
      ic.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); toggleMute('out'); });
      // la barre se règle directement dans le dock
      let drag = false;
      bar.dataset.nodrag = ''; // réglette : on règle le volume, on ne déplace pas le widget
      const at = (e) => { const r = bar.getBoundingClientRect(); return clamp((e.clientX - r.left) / r.width); };
      const setV = (v) => { const a = S.status && S.status.audio && S.status.audio.out; if (!a) return; a.vol = Math.round(v * 100) / 100; a.mute = false; window.ay.audioSet({ target: 'out', vol: a.vol, mute: false }); draw(); };
      bar.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); drag = true; bar.setPointerCapture(e.pointerId); setV(at(e)); });
      bar.addEventListener('pointermove', (e) => { if (drag) setV(at(e)); });
      bar.addEventListener('pointerup', (e) => { drag = false; e.stopPropagation(); });
      bar.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); });
      el.addEventListener('wheel', (e) => { e.preventDefault(); volStep(e.deltaY < 0 ? 0.02 : -0.02); }, { passive: false });
      const draw = () => {
        const a = S.status && S.status.audio && S.status.audio.out; if (!a) return;
        ctx.set(ic, volIcon(a, 15));
        el.querySelector('.au-name').textContent = devName(a.name).split(' · ')[0] || 'Son';
        el.querySelector('.au-pct').textContent = a.mute ? 'Muet' : `${Math.round(a.vol * 100)}%`;
        el.querySelector('.au-bar i').style.width = `${a.mute ? 0 : a.vol * 100}%`;
        el.classList.toggle('muted', !!a.mute);
      };
      draw(); const stop = use(); const off = ctx.bus.on('sys', draw);
      return () => { off(); stop(); };
    },
    panel: mixerPanel,
  });

  AY.register({
    id: 'mic', name: 'Micro & son', category: 'Système', tile: true,
    render(el, ctx) {
      el.innerHTML = `<button class="rb" data-t="mic"></button><button class="rb" data-t="out"></button>`;
      el.querySelectorAll('.rb').forEach((b) => b.addEventListener('click', (e) => { e.preventDefault(); toggleMute(b.dataset.t); }));
      const draw = () => {
        const a = S.status && S.status.audio; if (!a) return;
        const [m, o] = el.querySelectorAll('.rb');
        m.hidden = !a.mic;
        if (a.mic) { ctx.set(m, Icons.get(a.mic.mute ? 'micoff' : 'mic', 16)); m.classList.toggle('off', !!a.mic.mute); m.dataset.tip = a.mic.mute ? 'Micro coupé' : 'Couper le micro'; }
        ctx.set(o, Icons.get(a.out && a.out.mute ? 'volx' : 'headphones', 16)); o.classList.toggle('off', !!(a.out && a.out.mute)); o.dataset.tip = a.out && a.out.mute ? 'Son coupé' : 'Couper le son';
      };
      draw(); const stop = use(); const off = ctx.bus.on('sys', draw);
      return () => { off(); stop(); };
    },
  });

  AY.register({
    id: 'network', name: 'Réseau (débit)', category: 'Système', tile: true, panelWidth: 340,
    render(el, ctx) {
      el.innerHTML = `<div class="nw-r"><span class="nw-d">${Icons.get('arrowDown', 12)}<b class="num"></b></span><span class="nw-u"><b class="num"></b>${Icons.get('arrowUp', 12)}</span></div><div class="nw-ch"></div>`;
      const draw = () => {
        const st = S.status; if (!st) return;
        el.querySelector('.nw-d b').textContent = speed(st.net.rates.rx);
        el.querySelector('.nw-u b').textContent = speed(st.net.rates.tx);
        el.querySelector('.nw-ch').innerHTML = chart(S.hist.rx.slice(-24), S.hist.tx.slice(-24), 120, 12);
        el.dataset.tip = netKind(st).label;
      };
      draw(); const stop = use(); const off = ctx.bus.on('sys', draw);
      return () => { off(); stop(); };
    },
    panel: netPanel,
  });

  AY.register({
    id: 'media', name: 'Lecture en cours', category: 'Système', tile: true, panelWidth: 300,
    actions: mediaActions,
    render(el, ctx) {
      el.innerHTML = `<span class="me-art"><span class="me-img"></span><span class="me-app"></span></span><div class="me-t"><b class="ellipsis"></b><span class="ellipsis"></span></div><button class="me-pp"></button><i class="me-bar"><i></i></i>`;
      const pp = el.querySelector('.me-pp'), bar = el.querySelector('.me-bar');
      pp.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); mediaDo('toggle'); });
      // replié en icône : l'icône est lecture/pause et un clic met en pause ou relance (le panneau reste au clic sur la tuile entière)
      el.addEventListener('click', (e) => {
        if (!el.classList.contains('fold') || !S.media) return;
        e.preventDefault(); mediaDo('toggle');
      });
      // molette : volume de l'app qui joue (sinon volume général) ; clic du milieu : couper / rétablir cette app
      const tip = (text) => { el.dataset.tip = text; AY._.showTip(el); };
      el.addEventListener('wheel', async (e) => {
        e.preventDefault();
        const d = e.deltaY < 0 ? 0.02 : -0.02;
        await readMixer(5000);
        const a = mediaAudio();
        if (a) { setAppAudio(a, { vol: a.vol + d }); tip(audioTip(a)); return; }
        volStep(d);
        const o = S.status && S.status.audio && S.status.audio.out;
        if (o) tip(`Volume · ${Math.round(o.vol * 100)}\u202f%`);
      }, { passive: false });
      el.addEventListener('auxclick', async (e) => {
        if (e.button !== 1) return;
        e.preventDefault();
        await readMixer(5000);
        const a = mediaAudio();
        if (a) { setAppAudio(a, { mute: !a.mute }); tip(audioTip(a)); } else toggleMute('out');
      });
      const drawBar = () => {
        const m = S.media;
        bar.hidden = !m || !(m.dur > 1);
        if (!bar.hidden) bar.firstChild.style.width = `${clamp(posOf(m) / m.dur) * 100}%`;
      };
      const draw = () => {
        const m = S.media;
        // plus rien ne joue, panneau ouvert : la tuile reste (le panneau y est accroché) et le dit
        el.classList.toggle('none', !m && !ctx.panelOpen);
        el.classList.toggle('idle', !m);
        ctx.mini(el, m && { icon: m.playing ? 'pauseFill' : 'playFill' });
        drawBar();
        pp.hidden = !m;
        if (!m) {
          ctx.set(el.querySelector('.me-img'), Icons.get('music', 15)); ctx.set(el.querySelector('.me-app'), '');
          el.querySelector('.me-t b').textContent = 'Rien ne joue'; el.querySelector('.me-t span').textContent = '';
          return;
        }
        el.classList.toggle('playing', !!m.playing);
        ctx.set(el.querySelector('.me-img'), artHtml(m, 15));
        ctx.set(el.querySelector('.me-app'), m.icon && m.art ? appImg(m, 9) : '');
        el.querySelector('.me-t b').textContent = m.title || 'Lecture';
        el.querySelector('.me-t span').textContent = m.artist || appLabel(m.app);
        ctx.set(pp, Icons.get(m.playing ? 'pauseFill' : 'playFill', 13));
        pp.setAttribute('aria-label', m.playing ? 'Pause' : 'Lecture');
        const n = (S.mediaList || []).length, a = mediaAudio();
        el.dataset.tip = [m.title, m.artist, appLabel(m.app)].filter(Boolean).join(' · ') + (n > 1 ? ` · ${n} sources` : '') + (a && a.mute ? ' · son coupé' : '');
      };
      draw();
      const t = setInterval(() => { if (S.media && S.media.playing && !document.hidden) drawBar(); }, 1000);
      const stop = useMedia(); const offs = [ctx.bus.on('media', draw), ctx.bus.on('media-audio', draw)];
      return () => { offs.forEach((f) => f()); stop(); clearInterval(t); };
    },
    panel: mediaPanel,
  });

  AY.register({
    id: 'notif', name: 'Notifications', category: 'Système', tip: AY.win ? 'Notifications (Win+N)' : 'Notifications',
    render(el) { el.innerHTML = Icons.get('bell', 17); el.classList.add('clickable'); el.addEventListener('click', () => window.ay.notifications()); },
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
    /* langue seule */
    .w-lang { width: calc(48 * var(--u)); justify-content: center !important; }
    .lg-code { font-size: 13px; font-weight: 800; letter-spacing: .03em; }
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
    .rb[hidden] { display: none; }
    /* réseau (tuile) */
    .w-network { width: calc(128 * var(--u)); flex-direction: column; align-items: stretch !important; justify-content: center !important; gap: 2px !important; }
    .nw-r { display: flex; justify-content: space-between; font-size: 10.5px; font-weight: 700; line-height: 1; }
    .nw-r span { display: inline-flex; align-items: center; gap: 2px; }
    .nw-d svg { color: var(--net-rx); } .nw-u svg { color: #bf5af2; }
    .nw-ch { height: 12px; }
    /* média */
    .w-media { width: calc(176 * var(--u)); padding-left: 4px !important; gap: 7px !important; }
    .w-media.none { display: none !important; }
    .me-art { position: relative; width: calc(var(--item-h) - 8px); height: calc(var(--item-h) - 8px); flex: none; }
    .me-img { width: 100%; height: 100%; border-radius: calc(var(--tile-r) - 3px); overflow: hidden; display: grid; place-items: center; background: var(--hover); color: var(--fg2); transition: transform .35s var(--spring), filter .3s; }
    .me-img img { width: 100%; height: 100%; object-fit: cover; }
    .w-media:not(.playing) .me-img { transform: scale(.88); filter: saturate(.6); }
    .me-app:empty { display: none; }
    .me-app, .md-app { position: absolute; right: -3px; bottom: -3px; width: 14px; height: 14px; border-radius: 5px; display: grid; place-items: center; overflow: hidden;
      background: var(--panel); color: var(--fg2); box-shadow: 0 0 0 1.5px var(--tile, var(--panel)), 0 1px 3px rgba(0,0,0,.3); }
    .me-app img, .md-app img { width: 100%; height: 100%; object-fit: contain; }
    .me-t { flex: 1; min-width: 0; display: flex; flex-direction: column; line-height: 1.2; }
    .me-t b { font-size: 11.5px; } .me-t span { font-size: 10.5px; color: var(--fg2); }
    .me-pp { width: 24px; height: 24px; border-radius: 50%; background: var(--hover); display: grid; place-items: center; flex: none; }
    .me-pp:hover { background: var(--tile-hover); }
    .me-pp[hidden] { display: none; }
    .me-img .md-ico { width: 72%; height: 72%; object-fit: contain; }
    .w-media.idle .me-t b { color: var(--fg2); font-weight: 600; }
    /* fine barre de progression en bas de la tuile */
    .me-bar { position: absolute; left: 10px; right: 10px; bottom: 2px; height: 2px; border-radius: 2px; background: var(--hover); overflow: hidden; pointer-events: none; }
    .me-bar[hidden] { display: none; }
    .me-bar i { display: block; height: 100%; width: 0; background: var(--fg2); border-radius: 2px; transition: width 1s linear; }
    .w-media.playing .me-bar i { background: var(--accent); }
    /* curseurs (son) */
    .sl { position: relative; height: 34px; border-radius: 12px; background: var(--row); overflow: hidden; cursor: ew-resize; outline: none; touch-action: none; user-select: none; box-shadow: inset 0 0 0 1px var(--tile-line); }
    .sl:focus-visible { box-shadow: 0 0 0 2px var(--accent); }
    .sl-fill { position: absolute; inset: 0 auto 0 0; background: var(--accent); border-radius: 12px 0 0 12px; transition: width .08s linear; }
    .sl.drag .sl-fill { transition: none; }
    .sl.muted .sl-fill { background: var(--fg3); }
    .sl-peak { position: absolute; left: 0; bottom: 0; height: 3px; width: 0; background: rgba(255,255,255,.85); border-radius: 3px; transition: width .07s linear; mix-blend-mode: screen; }
    .sl.muted .sl-peak { opacity: 0; }
    .sl-ico { position: absolute; left: 4px; top: 4px; width: 26px; height: 26px; border-radius: 9px; display: grid; place-items: center; color: #fff; z-index: 1; cursor: pointer; }
    .sl-ico:hover { background: rgba(0,0,0,.18); }
    .sl-ico img { width: 18px; height: 18px; object-fit: contain; pointer-events: none; }
    .sl-name { position: absolute; left: 36px; right: 52px; top: 0; bottom: 0; display: flex; align-items: center; font-size: 12px; font-weight: 650; color: #fff; z-index: 1; pointer-events: none; text-shadow: 0 1px 2px rgba(0,0,0,.35); }
    .sl-pct { position: absolute; right: 10px; top: 0; bottom: 0; display: flex; align-items: center; font-size: 12px; font-weight: 700; z-index: 1; pointer-events: none; }
    .sl.idle .sl-name { opacity: .75; }
    body[data-scheme="light"] .sl-ico, body[data-scheme="light"] .sl-name { color: var(--fg); text-shadow: none; }
    /* mélangeur */
    .mx { display: flex; flex-direction: column; gap: 12px; padding: 2px 14px 12px; }
    .mx-sec { display: flex; flex-direction: column; gap: 6px; }
    .mx-sec[hidden] { display: none; }
    .mx-h { font-size: 11px; font-weight: 700; color: var(--fg2); text-transform: uppercase; letter-spacing: .05em; padding-left: 2px; }
    .mx-devs { display: flex; flex-direction: column; gap: 2px; }
    .mx-dev { display: flex; align-items: center; gap: 8px; padding: 6px 8px; border-radius: 10px; font-size: 12.5px; text-align: left; color: var(--fg2); transition: background .12s; min-width: 0; }
    .mx-dev span.ellipsis { flex: 1; min-width: 0; }
    .mx-dev:hover { background: var(--hover); color: var(--fg); }
    .mx-dev.cur { color: var(--fg); font-weight: 650; }
    .mx-chev { color: var(--fg2); display: grid; }
    .mx-apps { display: flex; flex-direction: column; gap: 6px; max-height: 300px; overflow: auto; }
    .mx-empty { color: var(--fg3); font-size: 12px; padding: 8px 2px; }
    /* réseau (panneau) */
    .nt { display: flex; flex-direction: column; gap: 10px; padding: 2px 14px 12px; }
    .nt-card { display: flex; align-items: center; gap: 10px; padding: 10px 12px; border-radius: 14px; background: var(--row); box-shadow: inset 0 0 0 1px var(--tile-line); }
    .nt-big { width: 38px; height: 38px; border-radius: 11px; background: var(--accent); color: var(--accent-fg); display: grid; place-items: center; flex: none; }
    .nt-big.off { background: var(--hover); color: var(--fg2); }
    .nt-who { flex: 1; min-width: 0; display: flex; flex-direction: column; } .nt-who b { font-size: 14px; } .nt-who small { font-size: 11.5px; color: var(--fg2); }
    .nt-sig { font-size: 12px; color: var(--fg2); font-weight: 650; }
    .nt-live { padding: 8px 10px 4px; border-radius: 14px; background: var(--row); box-shadow: inset 0 0 0 1px var(--tile-line); }
    .nt-rates { display: flex; justify-content: space-between; font-size: 13px; font-weight: 700; }
    .nt-rates span { display: inline-flex; align-items: center; gap: 4px; }
    .nt-down svg { color: var(--net-rx); } .nt-up svg { color: #bf5af2; }
    .nt-ch { margin-top: 4px; }
    .nt-toggles { display: flex; gap: 6px; }
    .qt { flex: 1; display: flex; flex-direction: column; align-items: center; gap: 4px; padding: 9px 4px 7px; border-radius: 14px; background: var(--row); font-size: 11px; font-weight: 600; color: var(--fg2); transition: background .15s, color .15s; box-shadow: inset 0 0 0 1px var(--tile-line); }
    .qt:hover { background: var(--hover); color: var(--fg); }
    .qt.on { background: var(--accent); color: var(--accent-fg); box-shadow: none; }
    .qt.busy { opacity: .6; }
    .qt[disabled] { opacity: .4; pointer-events: none; }
    .qt[hidden] { display: none; }
    .nt-rows { display: flex; flex-direction: column; }
    .nt-row { display: flex; justify-content: space-between; gap: 12px; padding: 5px 2px; font-size: 12px; } .nt-row span { color: var(--fg2); flex: none; } .nt-row b { font-weight: 600; min-width: 0; text-align: right; }
    .nt-bt { display: flex; align-items: center; gap: 10px; padding: 8px 10px 8px 8px; border-radius: 14px; background: var(--row); box-shadow: inset 0 0 0 1px var(--tile-line); text-align: left; color: var(--fg); transition: background .15s; }
    .nt-bt:hover { background: var(--hover); }
    .nt-bt[hidden] { display: none; }
    .nt-bt > svg { color: var(--fg2); flex: none; }
    .nt-bt-ic { width: 30px; height: 30px; border-radius: 9px; display: grid; place-items: center; background: var(--hover); color: var(--accent); flex: none; }
    .nt-bt-t { flex: 1; min-width: 0; display: flex; flex-direction: column; } .nt-bt-t b { font-size: 12.5px; font-weight: 650; } .nt-bt-t small { font-size: 11.5px; color: var(--fg2); }
    /* Bluetooth (vues du panneau Réseau) */
    .bt { display: flex; flex-direction: column; gap: 10px; padding: 2px 14px 6px; }
    .bt [hidden], .ph .switch[hidden] { display: none !important; }
    .ph .switch { margin-right: 4px; }
    .ph .switch[disabled] { opacity: .4; pointer-events: none; }
    .ph .switch.busy { opacity: .6; }
    .bt-sec { display: flex; flex-direction: column; gap: 6px; }
    .bt-list { display: flex; flex-direction: column; gap: 4px; max-height: 300px; overflow: auto; }
    .bt-row { display: flex; align-items: center; gap: 10px; padding: 8px 8px 8px 8px; border-radius: 12px; background: var(--row); box-shadow: inset 0 0 0 1px var(--tile-line); min-width: 0; }
    .bt-ic { width: 34px; height: 34px; border-radius: 10px; display: grid; place-items: center; background: var(--hover); color: var(--fg2); flex: none; transition: background .15s, color .15s; }
    .bt-row.on .bt-ic { background: var(--accent); color: var(--accent-fg); }
    .bt-t { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 1px; }
    .bt-t b { font-size: 12.5px; font-weight: 650; }
    .bt-t small { font-size: 11.5px; color: var(--fg2); display: flex; align-items: center; gap: 4px; white-space: nowrap; overflow: hidden; }
    .bt-row.on .bt-t small { color: var(--good); }
    .bt-row.busy .bt-t small { color: var(--fg2); }
    .bt-err { font-style: normal; font-size: 11px; color: var(--bad); line-height: 1.3; }
    .bt-link { color: var(--accent); font-weight: 650; font-size: 11px; text-decoration: underline; }
    .bt-act { display: flex; align-items: center; gap: 2px; flex: none; }
    .bt-act .icon-btn { width: 26px; height: 26px; }
    .bt-act .icon-btn:hover { color: var(--bad); }
    .bt-row.ask small { white-space: normal; }
    .bt-row.ask { box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--bad) 45%, transparent); }
    .bt-bat { position: relative; display: inline-block; width: 16px; height: 8px; border: 1.3px solid currentColor; border-radius: 2px; margin-right: 1px; }
    .bt-bat::after { content: ""; position: absolute; right: -3.5px; top: 1.5px; width: 2px; height: 3px; border-radius: 0 1px 1px 0; background: currentColor; }
    .bt-bat i { position: absolute; left: 1px; top: 1px; bottom: 1px; max-width: calc(100% - 2px); border-radius: 1px; background: currentColor; }
    .bt-add { display: flex; align-items: center; justify-content: center; gap: 6px; padding: 9px; border-radius: 12px; font-size: 12.5px; font-weight: 650; color: var(--accent); background: var(--row); box-shadow: inset 0 0 0 1px var(--tile-line); transition: background .15s; }
    .bt-add:hover { background: var(--hover); }
    .bt-off { display: flex; flex-direction: column; align-items: center; gap: 4px; padding: 18px 12px; border-radius: 14px; background: var(--row); text-align: center; }
    .bt-off b { font-size: 13.5px; margin-top: 4px; } .bt-off small { font-size: 12px; color: var(--fg2); }
    .bt-big { width: 44px; height: 44px; border-radius: 13px; display: grid; place-items: center; background: var(--hover); color: var(--fg2); }
    .bt-scan { display: flex; align-items: center; gap: 8px; font-size: 12.5px; font-weight: 600; }
    .bt-spin { display: inline-grid; color: var(--accent); animation: spin 1s linear infinite; }
    .btn .bt-spin { color: inherit; margin-right: 4px; vertical-align: -2px; }
    .bt-hint { font-size: 11.5px; color: var(--fg2); line-height: 1.35; margin-top: -4px; }
    .bt-msg { font-size: 12px; color: var(--bad); padding: 4px 2px; }
    .bt-ok { display: inline-flex; align-items: center; gap: 4px; font-size: 12px; font-weight: 650; color: var(--good); padding: 0 6px; }
    /* icônes cachées */
    .tr-grid { display: grid; grid-template-columns: repeat(6, 1fr); gap: 4px; padding: 2px 12px 10px; }
    .tr-ic { aspect-ratio: 1; border-radius: 10px; display: grid; place-items: center; transition: background .12s, transform .2s var(--spring); }
    .tr-ic:hover { background: var(--hover); }
    .tr-ic:active { transform: scale(.9); }
    .tr-ic img { width: 20px; height: 20px; object-fit: contain; image-rendering: -webkit-optimize-contrast; }
    .tr-grid.on-light .tr-ic.ic-light img { filter: brightness(0) opacity(.78); }
    .tr-grid.on-dark .tr-ic.ic-dark img { filter: brightness(0) invert(1) opacity(.9); }
    .tr-empty { grid-column: 1 / -1; color: var(--fg3); font-size: 12px; padding: 10px 4px; }
    /* média (panneau) */
    .md-p { padding: 2px 16px 14px; display: flex; flex-direction: column; gap: 10px; }
    .md-p[hidden], .md-none[hidden], .md-vol[hidden], .md-view[hidden] { display: none; }
    .md-stage { position: relative; width: 100%; aspect-ratio: 1; transition: transform .45s var(--spring); }
    .md-stage.open { cursor: pointer; }
    .md-p.paused .md-stage:not(.video) { transform: scale(.9); }
    .md-art { position: absolute; inset: 0; border-radius: 14px; overflow: hidden; background: var(--row); display: grid; place-items: center; color: var(--fg3);
      box-shadow: 0 10px 28px rgba(0,0,0,.28), inset 0 0 0 1px var(--tile-line); transition: box-shadow .45s var(--ease); }
    body[data-scheme="light"] .md-art { box-shadow: 0 10px 26px rgba(0,0,0,.14), inset 0 0 0 1px var(--tile-line); }
    .md-p.paused .md-art { box-shadow: 0 4px 12px rgba(0,0,0,.18); }
    .md-lay { grid-area: 1 / 1; width: 100%; height: 100%; display: grid; place-items: center; overflow: hidden; }
    .md-lay > * { grid-area: 1 / 1; }
    .md-lay.x { animation: md-fade .4s var(--ease) both; }
    .md-art img { width: 100%; height: 100%; object-fit: cover; animation: md-in .45s var(--ease) both; }
    .md-art .md-lay.x img { animation: none; }
    .md-stage .md-app { right: 8px; bottom: 8px; width: 26px; height: 26px; border-radius: 8px; padding: 3px; box-shadow: 0 2px 8px rgba(0,0,0,.35); }
    /* 16:9 : aperçu en direct par-dessus (Windows), image entière sur fond flou */
    .md-stage.video { aspect-ratio: 16 / 9; }
    .md-stage.video .md-art { border-radius: 12px; background: #000; }
    .md-stage.video .md-art img:not(.md-blur) { object-fit: contain; }
    .md-stage.video .md-lay.fill img:not(.md-blur) { object-fit: cover; }
    /* fenêtre réduite : badge discret sur la dernière image */
    .md-min { position: absolute; left: 8px; top: 8px; padding: 3px 8px; border-radius: 999px; font-size: 10.5px; font-weight: 600; color: #fff;
      background: rgba(0,0,0,.55); backdrop-filter: blur(8px); opacity: 0; transition: opacity .3s var(--ease); pointer-events: none; }
    .md-stage.min .md-min { opacity: 1; }
    .md-art .md-blur { object-fit: cover; filter: blur(18px) brightness(.55); transform: scale(1.2); }
    /* pas d'image : grande icône de l'app sur un fond flou teinté de ses couleurs */
    .md-art.tint .md-blur { filter: blur(26px) saturate(1.6) brightness(.7); transform: scale(2.4); }
    .md-art .md-ico, .md-stage.video .md-art .md-ico { width: 34%; height: 34%; object-fit: contain; filter: drop-shadow(0 6px 16px rgba(0,0,0,.4)); }
    .md-stage .md-art.tint ~ .md-app { display: none; }
    .md-info { display: flex; flex-direction: column; min-width: 0; } .md-info b { font-size: 15px; } .md-info span { font-size: 12.5px; color: var(--fg2); }
    .md-info.in { animation: md-in .45s var(--ease) both; }
    @keyframes md-in { from { opacity: 0; transform: translateY(3px); } }
    .md-art img.md-blur { animation-name: md-fade; }
    @keyframes md-fade { from { opacity: 0; } }
    /* progression : clic ou glisser pour se déplacer (zone de clic plus haute que la barre) */
    .md-seek { position: relative; padding: 6px 0; margin: -6px 0; outline: none; touch-action: none; }
    .md-seek.can { cursor: pointer; }
    .md-seek:focus-visible .md-prog { box-shadow: 0 0 0 2px var(--accent); }
    .md-prog { height: 4px; border-radius: 4px; background: var(--hover); overflow: hidden; transition: height .15s var(--ease); }
    .md-prog i { display: block; height: 100%; background: var(--fg); transition: width 1s linear; }
    .md-seek.can:hover .md-prog, .md-seek.drag .md-prog { height: 6px; margin-top: -1px; margin-bottom: -1px; }
    .md-seek.can:hover .md-prog i, .md-seek.drag .md-prog i { background: var(--accent); }
    .md-seek.drag .md-prog i { transition: none; }
    .md-at { position: absolute; bottom: 14px; transform: translateX(-50%); padding: 2px 6px; border-radius: 6px; font-size: 10.5px; font-weight: 650; background: var(--fg); color: #fff; pointer-events: none; white-space: nowrap; }
    body[data-scheme="dark"] .md-at { color: #111; }
    .md-at[hidden] { display: none; }
    .md-times { display: flex; justify-content: space-between; font-size: 10.5px; color: var(--fg2); margin-top: -6px; }
    .md-ctl { display: flex; justify-content: center; align-items: center; gap: 18px; }
    .md-ctl button { width: 40px; height: 40px; border-radius: 50%; display: grid; place-items: center; transition: background .12s, opacity .12s; }
    .md-ctl button:hover { background: var(--hover); }
    .md-ctl button:disabled { opacity: .35; pointer-events: none; }
    .md-ctl .md-play { width: 50px; height: 50px; background: var(--fg); color: #fff; }
    body[data-scheme="dark"] .md-ctl .md-play { color: #111; }
    .md-ctl .md-play:hover { background: var(--fg); transform: scale(1.04); }
    /* son de l'app qui joue */
    .md-vol .sl { height: 32px; }
    /* image / vidéo (en-tête) */
    .md-view { display: inline-flex; padding: 2px; gap: 2px; border-radius: 9px; background: var(--row); box-shadow: inset 0 0 0 1px var(--tile-line); margin-right: 4px; }
    .md-view button { width: 26px; height: 22px; border-radius: 7px; display: grid; place-items: center; color: var(--fg3); transition: background .12s, color .12s; }
    .md-view button:hover { color: var(--fg); }
    .md-view button.on { background: var(--hover); color: var(--fg); }
    /* plus rien ne joue */
    .md-none { display: flex; flex-direction: column; align-items: center; gap: 6px; padding: 18px 20px 26px; text-align: center; color: var(--fg3); }
    .md-none b { color: var(--fg); font-size: 14px; } .md-none span { font-size: 12px; color: var(--fg2); }
    /* sources */
    .md-srcs { padding: 0 8px 10px; }
    .md-srcs .sec-h { padding: 4px 8px 6px; }
    .md-list { display: flex; flex-direction: column; gap: 2px; }
    .md-src { display: flex; align-items: center; gap: 10px; padding: 6px 8px; border-radius: 12px; cursor: pointer; transition: background .12s; min-width: 0; }
    .md-src:hover { background: var(--hover); }
    .md-src.cur { background: var(--row); box-shadow: inset 0 0 0 1px var(--tile-line); }
    .md-src:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
    .md-sart { position: relative; width: 34px; height: 34px; flex: none; border-radius: 8px; background: var(--hover); color: var(--fg3); display: grid; place-items: center; }
    .md-sart > img { width: 100%; height: 100%; object-fit: cover; border-radius: 8px; }
    .md-sart > .md-ico { width: 70%; height: 70%; object-fit: contain; border-radius: 0; }
    .md-sart > .md-ico + .md-app { display: none; }
    .md-sart .md-app { width: 15px; height: 15px; border-radius: 5px; right: -4px; bottom: -4px; box-shadow: 0 0 0 1.5px var(--panel), 0 1px 3px rgba(0,0,0,.3); }
    .md-st { flex: 1; min-width: 0; display: flex; flex-direction: column; line-height: 1.25; }
    .md-st b { font-size: 12.5px; font-weight: 650; } .md-st small { font-size: 11px; color: var(--fg2); display: flex; align-items: center; gap: 5px; }
    .md-src.cur .md-st b { color: var(--accent); }
    body[data-scheme="light"] .md-src.cur .md-st b { color: var(--brand-light); }
    .md-spp { width: 28px; height: 28px; border-radius: 50%; display: grid; place-items: center; flex: none; background: var(--hover); color: var(--fg); transition: background .12s, transform .2s var(--spring); }
    .md-spp:hover { background: var(--tile-hover); } .md-spp:active { transform: scale(.9); }
    /* petit égaliseur : la source joue */
    .md-eq { display: inline-flex; align-items: flex-end; gap: 1.5px; height: 9px; flex: none; }
    .md-eq i { width: 2px; height: 100%; border-radius: 1px; background: var(--good); animation: md-eq 1s ease-in-out infinite; transform-origin: bottom; }
    .md-eq i:nth-child(2) { animation-delay: -.4s; } .md-eq i:nth-child(3) { animation-delay: -.7s; }
    @keyframes md-eq { 0%, 100% { transform: scaleY(.3); } 50% { transform: scaleY(1); } }
    @media (prefers-reduced-motion: reduce) { .md-eq i { animation: none; } .md-stage, .me-img, .md-prog, .md-prog i, .me-bar i { transition: none; } .md-art img, .md-lay.x, .md-info.in { animation: none; } .md-min { transition: none; } }
  `;
  document.head.appendChild(css);
})();
