// Noyau du dock : registre de widgets, panneaux, tooltips, gestion souris/clavier, stockage.
window.AY = (() => {
  const registry = new Map();
  const mounted = new Map();          // id -> { el, cleanup }
  let config = null;
  let openPanel = null;               // { id, anchor, cleanup }

  const $ = (sel, root = document) => root.querySelector(sel);
  const h = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // ---------- Stockage local (todos, notes...) ----------
  const store = {
    get(key, def) { try { const v = localStorage.getItem('ay.' + key); return v == null ? def : JSON.parse(v); } catch { return def; } },
    set(key, val) { localStorage.setItem('ay.' + key, JSON.stringify(val)); bus.emit('store:' + key, val); },
  };

  // ---------- Petit bus d'événements entre widgets ----------
  const bus = (() => {
    const m = new Map();
    return {
      on(ev, cb) { if (!m.has(ev)) m.set(ev, new Set()); m.get(ev).add(cb); return () => m.get(ev).delete(cb); },
      emit(ev, data) { (m.get(ev) || []).forEach((cb) => { try { cb(data); } catch (e) { console.error(e); } }); },
    };
  })();

  // ---------- Statistiques système partagées (un seul polling) ----------
  let stats = null;
  async function pollStats() {
    try { stats = await window.ay.stats(); bus.emit('stats', stats); } catch (e) { console.error(e); }
  }

  // ---------- Formatage ----------
  const fmt = {
    bytes(n, d = 1) {
      const u = ['o', 'Ko', 'Mo', 'Go', 'To']; let i = 0;
      while (n >= 1024 && i < u.length - 1) { n /= 1024; i++; }
      return n.toFixed(i >= 3 ? d : 0) + ' ' + u[i];
    },
    pad: (n) => String(n).padStart(2, '0'),
    duration(sec) { sec = Math.max(0, Math.round(sec)); return `${fmt.pad(Math.floor(sec / 60))}:${fmt.pad(sec % 60)}`; },
  };

  // Anneau de progression SVG
  function ring(pct, size = 26, stroke = 3, color = 'var(--accent)') {
    const r = (size - stroke) / 2, c = 2 * Math.PI * r;
    const off = c * (1 - Math.min(Math.max(pct, 0), 100) / 100);
    return `<svg class="ring" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
      <circle cx="${size / 2}" cy="${size / 2}" r="${r}" stroke="var(--ring-bg)" stroke-width="${stroke}" fill="none"/>
      <circle cx="${size / 2}" cy="${size / 2}" r="${r}" stroke="${color}" stroke-width="${stroke}" fill="none"
        stroke-linecap="round" stroke-dasharray="${c}" stroke-dashoffset="${off}" transform="rotate(-90 ${size / 2} ${size / 2})"/>
    </svg>`;
  }
  const levelColor = (p) => (p >= 85 ? 'var(--bad)' : p >= 65 ? 'var(--warn)' : 'var(--good)');

  // Mini graphique (sparkline)
  function spark(values, w = 260, hgt = 60, color = 'var(--accent)') {
    if (!values.length) return '';
    const max = 100;
    const step = w / Math.max(values.length - 1, 1);
    const pts = values.map((v, i) => `${(i * step).toFixed(1)},${(hgt - (v / max) * (hgt - 4) - 2).toFixed(1)}`).join(' ');
    return `<svg class="spark" width="${w}" height="${hgt}" viewBox="0 0 ${w} ${hgt}">
      <polyline points="0,${hgt} ${pts} ${w},${hgt}" fill="${color}" fill-opacity=".14" stroke="none"/>
      <polyline points="${pts}" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round"/>
    </svg>`;
  }

  // ---------- Registre ----------
  function register(def) { registry.set(def.id, def); }

  function ctxFor(id) {
    return {
      id, store, bus, fmt, ring, spark, levelColor, h, esc, Icons,
      get config() { return config; },
      get stats() { return stats; },
      openPanel: (anchor) => togglePanel(id, anchor, true),
      closePanel,
      refreshPanel: () => { if (openPanel && openPanel.id === id) renderPanel(); },
    };
  }

  function mountDock() {
    const dock = $('#dock');
    for (const { cleanup } of mounted.values()) { try { cleanup && cleanup(); } catch {} }
    mounted.clear();
    dock.innerHTML = '';
    for (const id of config.widgets) {
      const def = registry.get(id);
      if (!def) continue;
      const el = h(`<div class="w w-${id}" data-id="${id}"></div>`);
      if (def.tip) el.dataset.tip = def.tip;
      dock.appendChild(el);
      let cleanup = null;
      try { cleanup = def.render(el, ctxFor(id)); } catch (e) { console.error('widget', id, e); }
      if (def.panel) {
        el.classList.add('clickable');
        el.addEventListener('click', (e) => { if (!e.defaultPrevented) togglePanel(id, el); });
      }
      mounted.set(id, { el, cleanup });
    }
  }

  // ---------- Panneaux ----------
  function closePanel() {
    if (!openPanel) return;
    try { openPanel.cleanup && openPanel.cleanup(); } catch {}
    const p = $('#panel');
    p.classList.remove('show');
    p.hidden = true;
    p.innerHTML = '';
    openPanel.anchor.classList.remove('active');
    openPanel = null;
    window.ay.setFocusable(false);
    updatePointer();
  }

  function renderPanel() {
    const def = registry.get(openPanel.id);
    const p = $('#panel');
    try { openPanel.cleanup && openPanel.cleanup(); } catch {}
    p.innerHTML = '';
    p.style.width = (def.panelWidth || 320) + 'px';
    openPanel.cleanup = def.panel(p, ctxFor(openPanel.id));
    positionPanel();
  }

  function positionPanel() {
    if (!openPanel) return;
    const p = $('#panel');
    const a = openPanel.anchor.getBoundingClientRect();
    const w = p.offsetWidth;
    const x = Math.min(Math.max(a.left + a.width / 2 - w / 2, 10), window.innerWidth - w - 10);
    p.style.left = x + 'px';
  }

  function togglePanel(id, anchor, forceOpen = false) {
    if (openPanel && openPanel.id === id && !forceOpen) return closePanel();
    if (openPanel) closePanel();
    const def = registry.get(id);
    if (!def || !def.panel) return;
    openPanel = { id, anchor, cleanup: null };
    anchor.classList.add('active');
    const p = $('#panel');
    p.hidden = false;
    renderPanel();
    requestAnimationFrame(() => p.classList.add('show'));
    window.ay.setFocusable(true);   // permet de taper dans les champs, et blur => fermeture
    hideTip();
  }

  // ---------- Souris : zones transparentes = clic traversant ----------
  let interactive = false;
  let lastX = -1, lastY = -1;
  function updatePointer(x = lastX, y = lastY) {
    const el = x >= 0 ? document.elementFromPoint(x, y) : null;
    const want = !!(el && el.closest('.interactive'));
    if (want !== interactive) { interactive = want; window.ay.setInteractive(want); }
  }

  // ---------- Tooltips ----------
  let tipTimer = null;
  function showTip(el) {
    const tip = $('#tooltip');
    tip.textContent = el.dataset.tip;
    tip.hidden = false;
    const r = el.getBoundingClientRect();
    const top = config.position === 'top';
    tip.style.left = Math.max(6, Math.min(r.left + r.width / 2 - tip.offsetWidth / 2, innerWidth - tip.offsetWidth - 6)) + 'px';
    tip.style.top = (top ? r.bottom + 10 : r.top - tip.offsetHeight - 10) + 'px';
    tip.classList.add('show');
  }
  function hideTip() { clearTimeout(tipTimer); const t = $('#tooltip'); t.classList.remove('show'); t.hidden = true; }

  function initEvents() {
    document.addEventListener('mousemove', (e) => { lastX = e.clientX; lastY = e.clientY; updatePointer(e.clientX, e.clientY); });
    document.addEventListener('mouseleave', () => { lastX = lastY = -1; updatePointer(); });
    document.addEventListener('mouseover', (e) => {
      const el = e.target.closest('[data-tip]');
      if (!el || openPanel) return;
      clearTimeout(tipTimer);
      tipTimer = setTimeout(() => showTip(el), 450);
    });
    document.addEventListener('mouseout', (e) => { if (e.target.closest('[data-tip]')) hideTip(); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closePanel(); });
    window.addEventListener('blur', () => setTimeout(() => { if (!document.hasFocus()) closePanel(); }, 50));
    window.addEventListener('resize', positionPanel);
  }

  // ---------- Config / thème ----------
  function applyConfig(c) {
    const prevWidgets = config && config.widgets.join(',');
    config = c;
    const b = document.body;
    b.dataset.position = c.position;
    b.dataset.layout = c.layout;
    b.dataset.style = c.style;
    if (prevWidgets !== c.widgets.join(',')) {
      mountDock();
      // garde le panneau ouvert (ex. Réglages) en le raccrochant au nouvel élément
      if (openPanel) {
        const m = mounted.get(openPanel.id);
        if (m) { openPanel.anchor = m.el; m.el.classList.add('active'); } else closePanel();
      }
    }
    bus.emit('config', c);
    positionPanel();
  }

  async function boot() {
    initEvents();
    applyConfig(await window.ay.getConfig());
    window.ay.onConfig(applyConfig);
    pollStats();
    setInterval(pollStats, 2000);
  }

  return { register, registry, boot, store, bus, fmt, ring, spark, h, esc, closePanel, togglePanel, get config() { return config; } };
})();
