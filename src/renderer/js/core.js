// Noyau du dock : registre de widgets, panneaux, tooltips, gestion souris/clavier, stockage.
window.AY = (() => {
  // ---------- Légèreté : ne jamais réécrire une valeur identique ----------
  // Chaque écriture dans le DOM force Chromium à recalculer et redessiner la barre (flou compris, côté GPU).
  // Les widgets se rafraîchissent souvent avec les mêmes valeurs : ces gardes rendent ces rafraîchissements gratuits.
  (() => {
    const tc = Object.getOwnPropertyDescriptor(Node.prototype, 'textContent');
    Object.defineProperty(Node.prototype, 'textContent', {
      configurable: true, enumerable: tc.enumerable, get: tc.get,
      set(v) {
        const s = v == null ? '' : String(v), c = this.childNodes;
        if (this.nodeType === 1 && (c.length === 0 ? s === '' : c.length === 1 && c[0].nodeType === 3 && c[0].data === s)) return;
        tc.set.call(this, v);
      },
    });
    const sa = Element.prototype.setAttribute;
    Element.prototype.setAttribute = function (n, v) { if (this.getAttribute(n) !== String(v)) sa.call(this, n, v); };
    const ds = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'dataset');
    const proxies = new WeakMap();
    const trap = {
      get: (t, p) => t[p],
      set: (t, p, v) => { if (t[p] !== String(v)) t[p] = v; return true; },
    };
    Object.defineProperty(HTMLElement.prototype, 'dataset', {
      configurable: true, enumerable: ds.enumerable,
      get() { let p = proxies.get(this); if (!p) { p = new Proxy(ds.get.call(this), trap); proxies.set(this, p); } return p; },
    });
  })();
  // ---------- Veille (mode jeu) : dock rangé ou session verrouillée ----------
  // Toutes les minuteries des widgets sont suspendues ; au réveil, chacune ayant manqué un tour est relancée une fois.
  // Les alarmes (minuteur, Pomodoro, rappels) utilisent AY.alarm et continuent de tourner.
  const rawInterval = window.setInterval.bind(window);
  let asleep = false;
  const missed = new Set();
  window.setInterval = (fn, ms, ...a) => {
    if (typeof fn !== 'function') return rawInterval(fn, ms, ...a);
    const run = () => fn(...a);
    return rawInterval(() => { if (asleep) missed.add(run); else run(); }, ms);
  };
  function setAsleep(v) {
    if (v === asleep) return;
    asleep = v;
    document.body.classList.toggle('ay-sleep', v);
    if (v) return;
    const l = [...missed]; missed.clear();
    l.forEach((f, i) => setTimeout(() => { try { f(); } catch (e) { console.error(e); } }, 30 * i));
  }
  const registry = new Map();
  const mounted = new Map();          // clé (id#n) -> { id, el, cleanup }
  let config = null;
  let openPanel = null;               // { id, anchor, cleanup }
  // Dock secondaire (autre écran) : liste de widgets compacte ; pos=top seulement pour les tests
  const QS = new URLSearchParams(location.search);
  const SECONDARY = QS.has('screen');
  const FORCE_POS = QS.get('pos');
  const widgetsOf = (c) => (SECONDARY ? c.widgetsSecondary || ['start', 'search', 'taskview', 'apps', 'clock'] : c.widgets);
  if (SECONDARY) document.documentElement.classList.add('secondary');

  const $ = (sel, root = document) => root.querySelector(sel);
  const h = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // Remplace le contenu seulement s'il a changé (évite clignotements et animations rejouées)
  const set = (el, html) => { if (el._html !== html) { el._html = html; el.innerHTML = html; } };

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
      return (i >= 3 && n < 10 ? n.toFixed(d) : Math.round(n)).toString().replace('.', ',') + ' ' + u[i];
    },
    pad: (n) => String(n).padStart(2, '0'),
    duration(sec) { sec = Math.max(0, Math.round(sec)); return `${fmt.pad(Math.floor(sec / 60))}:${fmt.pad(sec % 60)}`; },
    // 1:05:09 ou 5:09
    clock(sec) { sec = Math.max(0, Math.ceil(sec)); const h = Math.floor(sec / 3600); return h ? `${h}:${fmt.pad(Math.floor((sec % 3600) / 60))}:${fmt.pad(sec % 60)}` : `${Math.floor(sec / 60)}:${fmt.pad(sec % 60)}`; },
    time: (d) => new Date(d).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
    // « 2h 05 », « 45 min », « 3 j »
    until(ts) {
      const m = Math.max(0, Math.round((ts - Date.now()) / 60000));
      if (m < 60) return `${m} min`;
      if (m < 48 * 60) return `${Math.floor(m / 60)}h${fmt.pad(m % 60)}`;
      return `${Math.round(m / 1440)} j`;
    },
    // « dans 2h05 » ou « lun. 08:00 » si lointain
    reset(ts) {
      if (!ts) return '';
      return ts - Date.now() < 24 * 3600e3 ? fmt.until(ts) : new Date(ts).toLocaleDateString('fr-FR', { weekday: 'short' }).replace('.', '') + ' ' + fmt.time(ts);
    },
    dayKey: (d) => { d = new Date(d); return `${d.getFullYear()}-${fmt.pad(d.getMonth() + 1)}-${fmt.pad(d.getDate())}`; },
    fromKey: (k) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); },
    cap: (s) => s.charAt(0).toUpperCase() + s.slice(1),
  };
  const notify = (title, body) => { try { window.ay.notify(title, body); } catch {} };
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

  // Anneau de progression SVG (la piste et l'arc gardent la même structure pour animer les mises à jour)
  function ring(pct, size = 26, stroke = 3, color = 'var(--accent)') {
    const r = (size - stroke) / 2, c = 2 * Math.PI * r;
    const off = c * (1 - Math.min(Math.max(pct, 0), 100) / 100);
    return `<svg class="ring" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
      <circle cx="${size / 2}" cy="${size / 2}" r="${r}" stroke="var(--ring-bg)" stroke-width="${stroke}" fill="none"/>
      <circle cx="${size / 2}" cy="${size / 2}" r="${r}" stroke="${color}" stroke-width="${stroke}" fill="none"
        stroke-linecap="round" stroke-dasharray="${c.toFixed(2)}" stroke-dashoffset="${off.toFixed(2)}" transform="rotate(-90 ${size / 2} ${size / 2})"/>
    </svg>`;
  }
  // Met à jour un anneau existant sans le recréer (transition CSS fluide)
  function updateRing(svg, pct, color) {
    if (!svg) return;
    const c = svg.querySelectorAll('circle')[1];
    const len = +c.getAttribute('stroke-dasharray');
    c.setAttribute('stroke-dashoffset', (len * (1 - Math.min(Math.max(pct, 0), 100) / 100)).toFixed(2));
    if (color) c.setAttribute('stroke', color);
  }
  const levelColor = (p) => (p >= 90 ? 'var(--bad)' : p >= 70 ? 'var(--warn)' : 'var(--good)');

  // Mini graphique (sparkline)
  function spark(values, w = 260, hgt = 60, color = 'var(--accent)') {
    if (!values.length) return '';
    const step = w / Math.max(values.length - 1, 1);
    const pts = values.map((v, i) => `${(i * step).toFixed(1)},${(hgt - (v / 100) * (hgt - 4) - 2).toFixed(1)}`).join(' ');
    return `<svg class="spark" width="100%" height="${hgt}" viewBox="0 0 ${w} ${hgt}" preserveAspectRatio="none">
      <polyline points="0,${hgt} ${pts} ${w},${hgt}" fill="${color}" fill-opacity=".16" stroke="none"/>
      <polyline points="${pts}" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>
    </svg>`;
  }

  // ---------- Briques d'interface des panneaux (style « réglages iOS ») ----------
  const ui = {
    // En-tête : icône, titre, badge, boutons à droite (+ fermer)
    head(icon, title, badge = '', actions = '') {
      return `<div class="ph">${icon ? `<span class="ph-ico">${icon}</span>` : ''}<span class="ph-title">${title}</span>${badge ? `<span class="badge-soft">${badge}</span>` : ''}
        <span class="ph-act">${actions}<button class="icon-btn" data-close title="Fermer">${Icons.get('x', 16)}</button></span></div>`;
    },
    sec: (title, body, extra = '') => `<div class="sec">${title ? `<div class="sec-h">${title}${extra ? `<span>${extra}</span>` : ''}</div>` : ''}<div class="sec-b">${body}</div></div>`,
    row: (label, value = '', sub = '') => `<div class="li"><span class="li-l">${label}${sub ? `<small>${sub}</small>` : ''}</span><span class="li-r">${value}</span></div>`,
    // Ligne avec jauge : libellé, info, pourcentage, barre
    meter(label, info, pct, color) {
      return `<div class="li meter"><div class="li-top"><span class="li-l">${label}</span><span class="muted small">${info}</span><b class="pct" style="color:${color || 'var(--fg)'}">${pct}%</b></div>
        <div class="bar"><i style="width:${Math.min(Math.max(pct, 0), 100)}%;background:${color || 'var(--accent)'}"></i></div></div>`;
    },
    foot: (left, right = '') => `<div class="pf"><span>${left}</span>${right}</div>`,
  };

  // ---------- Registre ----------
  function register(def) { registry.set(def.id, def); }

  function ctxFor(id) {
    return {
      id, store, bus, fmt, ring, updateRing, spark, levelColor, h, esc, set, ui, Icons, notify, uid,
      get config() { return config; },
      get stats() { return stats; },
      openPanel: (anchor) => togglePanel(id, anchor, true),
      closePanel,
      refreshPanel: () => { if (openPanel && openPanel.id === id) renderPanel(); },
      get panelOpen() { return !!(openPanel && openPanel.id === id); },
      get panelAnchor() { return openPanel && openPanel.id === id ? openPanel.anchor : null; },
    };
  }

  // Montage par réconciliation : un widget déplacé, ajouté ou retiré ne recrée pas les autres
  function mountDock() {
    const dock = $('#dock');
    dock.querySelectorAll('.w-ph').forEach((n) => n.remove());
    const ids = widgetsOf(config).filter((id) => registry.has(id));
    const count = {};
    const keys = ids.map((id) => { count[id] = (count[id] || 0) + 1; return id + '#' + count[id]; });
    const want = new Set(keys);
    for (const [k, m] of mounted) {
      if (want.has(k)) continue;
      try { m.cleanup && m.cleanup(); } catch {}
      if (openPanel && openPanel.anchor && m.el.contains(openPanel.anchor)) closePanel();
      m.el.remove(); mounted.delete(k);
    }
    keys.forEach((k, i) => {
      let m = mounted.get(k);
      if (!m) {
        const id = ids[i], def = registry.get(id);
        const el = h(`<div class="w w-${id} ${def.tile ? 'tile' : 'btn-w'}" data-id="${id}"></div>`);
        if (def.tip) el.dataset.tip = def.tip;
        dock.insertBefore(el, dock.children[i] || null);
        let cleanup = null;
        try { cleanup = def.render(el, ctxFor(id)); } catch (e) { console.error('widget', id, e); }
        if (def.panel) {
          el.classList.add('clickable');
          if (!def.panelManual) el.addEventListener('click', (e) => { if (!e.defaultPrevented) togglePanel(id, el); });
        }
        if (editing) el.classList.add('fresh');
        m = { id, el, cleanup };
        mounted.set(k, m);
      }
      if (dock.children[i] !== m.el) dock.insertBefore(m.el, dock.children[i] || null);
    });
    requestAnimationFrame(fitDock);
  }

  // Si le dock dépasse l'écran (petit écran, zoom Windows 125-150 %, beaucoup d'apps) :
  // 1) on resserre un peu les tuiles (--u), 2) on replie les widgets secondaires en simple icône
  // (comme lumabar / la barre de menus du Mac), 3) en dernier recours on réduit l'ensemble. Jamais de widget coupé.
  const FOLD_ORDER = ['media', 'storage', 'procs', 'worldclock', 'clipboard', 'timer', 'todos', 'weather', 'ram', 'cpu', 'notes', 'claude', 'network', 'audio', 'mic', 'agenda'];
  const foldDone = new Set();
  function foldIcon(id) {
    if (foldDone.has(id)) return;
    foldDone.add(id);
    let svg, color = '';
    if (id === 'claude') { svg = Icons.claude(18, '#000'); color = '#D97757'; }
    else svg = Icons.get((WICON[id] || []).find((x) => Icons.has(x)) || 'grid', 18);
    const url = `url("data:image/svg+xml,${encodeURIComponent(svg.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"'))}")`;
    let st = document.getElementById('ay-fold-css');
    if (!st) { st = document.createElement('style'); st.id = 'ay-fold-css'; document.head.appendChild(st); }
    st.textContent += `.w-${id} { --fold-ic: ${url};${color ? ` --fold-c: ${color};` : ''} }\n`;
  }
  function fitDock() {
    const dock = $('#dock');
    if (!dock) return;
    clearMaxLayout();
    const prev = (dock.getAttribute('style') || '') + [...dock.querySelectorAll('.fold')].map((n) => n.dataset.id).join();
    dock.style.removeProperty('--u'); dock.style.removeProperty('zoom');
    dock.querySelectorAll(':scope > .fold').forEach((n) => n.classList.remove('fold'));
    const base = parseFloat(getComputedStyle(document.body).getPropertyValue('--u')) || 1;
    // le coin droit (verrou) garde sa place
    const avail = window.innerWidth - 2 * (parseFloat(getComputedStyle(document.body).getPropertyValue('--gap')) || 6) - (SECONDARY ? 2 : 14);
    let u = base;
    while (dock.scrollWidth > avail && u > base * 0.86) { u -= base * 0.035; dock.style.setProperty('--u', u + 'px'); }
    if (dock.scrollWidth > avail && !editing) {
      const tiles = [...dock.children].filter((n) => n.classList.contains('tile') && n.dataset.id);
      const rank = (n) => { const i = FOLD_ORDER.indexOf(n.dataset.id); return i < 0 ? FOLD_ORDER.length : i; };
      for (const n of tiles.filter((t) => t.dataset.id !== 'clock').sort((a, b) => rank(a) - rank(b))) {
        if (dock.scrollWidth <= avail) break;
        foldIcon(n.dataset.id);
        n.classList.add('fold');
        if (!n.dataset.tip) n.dataset.tip = (registry.get(n.dataset.id) || {}).name || n.dataset.id;
      }
    }
    if (dock.scrollWidth > avail) dock.style.zoom = String(Math.max(0.5, avail / dock.scrollWidth));
    layoutMax();
    const now = (dock.getAttribute('style') || '') + [...dock.querySelectorAll('.fold')].map((n) => n.dataset.id).join();
    if (now !== prev) requestAnimationFrame(positionPanel);
    reportDockRect();
  }

  // Barre pleine largeur (fenêtre maximisée) : comme la barre de menus du Mac.
  // Groupe de gauche = Windows (Démarrer, Recherche, Vue des tâches, apps), groupe de droite = système
  // (notes, son / Wi-Fi, calendrier, horloge, réglages…), et les widgets du milieu restent centrés sur l'écran.
  const LEFT_IDS = new Set(['start', 'search', 'taskview', 'apps', 'desktop', 'sep']);
  const RIGHT_IDS = new Set(['notes', 'status', 'tray', 'lang', 'audio', 'mic', 'network', 'notif', 'agenda', 'clock', 'settings', 'battery',
    'desktop', 'recycle', 'theme', 'clipboard', 'screenshot', 'worldclock', 'sep']);
  function clearMaxLayout() {
    $('#dock').querySelectorAll('.w.mx-mid, .w.mx-right').forEach((n) => { n.classList.remove('mx-mid', 'mx-right'); n.style.marginLeft = ''; });
  }
  function layoutMax() {
    const dock = $('#dock');
    clearMaxLayout();
    if (document.body.dataset.max !== '1') return;
    const els = [...dock.children].filter((n) => n.dataset.id && n.offsetWidth > 0);
    if (els.length < 2) return;
    let i = 0; while (i < els.length && LEFT_IDS.has(els[i].dataset.id)) i++;
    let j = els.length; while (j > i && RIGHT_IDS.has(els[j - 1].dataset.id)) j--;
    // un séparateur au bord d'un groupe va avec le milieu (il sépare, il ne colle pas au bord)
    while (i > 0 && els[i - 1].dataset.id === 'sep') i--;
    while (j < els.length && els[j].dataset.id === 'sep') j++;
    const right = els[j], mid = els.slice(i, j);
    if (right) { right.classList.add('mx-right'); right.style.marginLeft = 'auto'; }
    if (!mid.length) return;
    // mesures de mise en page (offset*) : insensibles aux animations et au widget en cours de glisser
    const z = parseFloat(dock.style.zoom) || 1;
    const end = (n) => n.offsetLeft + n.offsetWidth;
    const leftEnd = i > 0 ? end(els[i - 1]) : 0;
    const midW = end(mid[mid.length - 1]) - mid[0].offsetLeft;
    const rightW = right ? end(els[els.length - 1]) - right.offsetLeft : 0;
    const inner = dock.clientWidth - (parseFloat(getComputedStyle(dock).paddingRight) || 0);
    const GAPX = 12;
    const center = (innerWidth / 2 - dock.getBoundingClientRect().left) / z;   // centre de l'écran, dans le repère du dock
    let start = center - midW / 2;
    start = Math.min(start, inner - rightW - GAPX - midW);                    // sans mordre sur la droite
    start = Math.max(start, leftEnd + GAPX);                                  // ni sur la gauche
    mid[0].classList.add('mx-mid');
    mid[0].style.marginLeft = Math.max(0, start - mid[0].offsetLeft) + 'px';
  }
  // Position du dock envoyée au processus principal (pour recevoir les fichiers glissés depuis l'Explorateur)
  let lastRect = '';
  function reportDockRect() {
    const d = $('#dock'); if (!d) return;
    const r = d.getBoundingClientRect();
    const v = { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) };
    const s = JSON.stringify(v);
    if (s !== lastRect && v.w > 0) { lastRect = s; window.ay.dockRect(v); }
    // contour de la pilule : point de départ du fond pleine largeur (fenêtre maximisée)
    const bar = $('#dock-bar');
    if (bar && document.body.dataset.max !== '1' && v.w > 0) {
      const b = bar.getBoundingClientRect();
      const rad = getComputedStyle(d).borderTopLeftRadius || '0px';
      bar.style.setProperty('--clip', `inset(${Math.round(r.top - b.top)}px ${Math.round(b.right - r.right)}px ${Math.round(b.bottom - r.bottom)}px ${Math.round(r.left - b.left)}px round ${rad})`);
    }
  }
  window.addEventListener('resize', () => fitDock());
  setInterval(() => { if (!document.hidden) fitDock(); }, 2000);

  // ---------- Panneaux ----------
  function closePanel() {
    if (!openPanel) return;
    try { openPanel.cleanup && openPanel.cleanup(); } catch {}
    const p = $('#panel');
    p.classList.remove('show');
    openPanel.anchor.classList.remove('active');
    const closing = openPanel;
    openPanel = null;
    setTimeout(() => { if (!openPanel) { p.hidden = true; p.innerHTML = ''; } }, 160);
    void closing;
    window.ay.setFocusable(false);
    window.ay.panelState(false);
    updatePointer();
  }

  // Reconstruit le contenu du panneau ouvert sans animation, en gardant le défilement
  function renderPanel() {
    const def = registry.get(openPanel.id);
    const p = $('#panel');
    const scrollers = [...p.querySelectorAll('[data-keep-scroll]')].map((n) => n.scrollTop);
    const top = p.scrollTop;
    try { openPanel.cleanup && openPanel.cleanup(); } catch {}
    p.innerHTML = '';
    p.style.width = (def.panelWidth || 320) + 'px';
    p.dataset.panel = openPanel.id;
    openPanel.cleanup = def.panel(p, ctxFor(openPanel.id));
    p.scrollTop = top;
    p.querySelectorAll('[data-keep-scroll]').forEach((n, i) => { if (scrollers[i] != null) n.scrollTop = scrollers[i]; });
    positionPanel();
  }

  function positionPanel() {
    if (!openPanel || !openPanel.anchor) return;
    const p = $('#panel');
    const a = openPanel.anchor.getBoundingClientRect();
    const w = p.offsetWidth || parseFloat(p.style.width) || 320; // jamais 0 : sinon le panneau déborde de l'écran
    const x = Math.min(Math.max(a.left + a.width / 2 - w / 2, 8), window.innerWidth - w - 8);
    p.style.left = Math.round(x) + 'px';
    p.style.setProperty('--arrow-x', Math.round(a.left + a.width / 2 - x) + 'px');
  }

  // Le dock peut se recalculer après l'ouverture (apps qui arrivent, texte qui change) : le panneau suit son widget
  setInterval(() => { if (openPanel && !document.hidden) positionPanel(); }, 400);

  function togglePanel(id, anchor, forceOpen = false) {
    if (openPanel && openPanel.id === id) {
      if (openPanel.anchor === anchor) { if (!forceOpen) closePanel(); return; }
      // même widget, autre élément (ex. un autre dossier d'apps) : on réutilise le panneau
      openPanel.anchor.classList.remove('active');
      openPanel.anchor = anchor; anchor.classList.add('active');
      renderPanel(); hideTip();
      return;
    }
    const wasOpen = !!openPanel;
    if (openPanel) {
      try { openPanel.cleanup && openPanel.cleanup(); } catch {}
      openPanel.anchor.classList.remove('active');
      openPanel = null;
    }
    const def = registry.get(id);
    if (!def || !def.panel || !anchor) return;
    openPanel = { id, anchor, cleanup: null };
    anchor.classList.add('active');
    const p = $('#panel');
    p.hidden = false;
    renderPanel();
    if (!wasOpen) { p.classList.remove('show'); void p.offsetWidth; }
    requestAnimationFrame(() => { p.classList.add('show'); positionPanel(); });
    window.ay.setFocusable(true);   // permet de taper dans les champs, et blur => fermeture
    window.ay.panelState(true);
    hideTip();
  }

  // ---------- Souris : zones transparentes = clic traversant ----------
  // Le processus principal décide seul (curseur dans une des zones ci-dessous) : un événement souris perdu
  // ne peut plus laisser la fenêtre « pleine » et bloquer les clics sur les autres apps.
  let interactive = false;
  let lastX = -1, lastY = -1;
  function updatePointer(x = lastX, y = lastY) {
    const el = x >= 0 ? document.elementFromPoint(x, y) : null;
    const want = (!!(el && el.closest('.interactive')) || document.body.classList.contains('ay-drag')) && document.body.dataset.away !== '1';
    if (want !== interactive) { interactive = want; window.ay.setInteractive(want); }
    scheduleHits();
  }
  // Zones cliquables envoyées au processus principal (rectangles des éléments .interactive de premier niveau)
  let hitRaf = 0, lastHits = '';
  function scheduleHits() { if (!hitRaf) hitRaf = requestAnimationFrame(reportHits); }
  function reportHits() {
    hitRaf = 0;
    const out = [];
    if (document.body.dataset.away !== '1') for (const el of document.querySelectorAll('.interactive')) {
      if (el.hidden || (el.parentElement && el.parentElement.closest('.interactive'))) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) continue;
      const cs = getComputedStyle(el);
      if (cs.pointerEvents === 'none' || cs.visibility === 'hidden' || cs.display === 'none') continue;
      out.push([Math.floor(r.left), Math.floor(r.top), Math.ceil(r.width) + 1, Math.ceil(r.height) + 1]);
    }
    const s = JSON.stringify(out);
    if (s !== lastHits) { lastHits = s; window.ay.hitRects(out); }
  }
  new MutationObserver(scheduleHits).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['hidden', 'class', 'style'] });
  for (const ev of ['transitionend', 'animationend', 'resize']) window.addEventListener(ev, scheduleHits, true);
  setInterval(scheduleHits, 1000);
  // Glisser : la fenêtre entière capte la souris. Filet de sécurité : bouton relâché sans « pointerup »
  // (élément redessiné pendant le glisser) => on annule tout, la fenêtre redevient traversable.
  let dragOn = false, dragPing = 0;
  new MutationObserver(() => {
    const on = document.body.classList.contains('ay-drag');
    if (on !== dragOn) { dragOn = on; dragPing = Date.now(); window.ay.dragState(on); }
  }).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  document.addEventListener('pointermove', (e) => {
    if (!dragOn) return;
    if ((e.buttons & 1) === 0) return abortDrags(e);
    if (Date.now() - dragPing > 1000) { dragPing = Date.now(); window.ay.dragState(true); }
  }, true);
  function abortDrags(e) {
    for (const n of document.querySelectorAll('.dragging, .wdrag')) {
      try { n.dispatchEvent(new PointerEvent('pointercancel', { pointerId: e ? e.pointerId : 1, bubbles: true })); } catch {}
    }
    document.body.classList.remove('ay-drag');
    document.querySelectorAll('#fd-ghost, #et-ghost').forEach((n) => n.remove());
    updatePointer();
  }

  // ---------- Tooltips ----------
  let tipTimer = null;
  function showTip(el) {
    if (!el.isConnected || document.body.classList.contains('ay-drag') || !el.matches(':hover')) return;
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
      if (!el || openPanel || editing || !el.closest('#dock, #dock-hide') || document.body.classList.contains('ay-drag')) return;
      clearTimeout(tipTimer);
      tipTimer = setTimeout(() => showTip(el), 500);
    });
    document.addEventListener('mouseout', (e) => { if (e.target.closest('[data-tip]')) hideTip(); });
    // infobulle orpheline (élément retiré ou souris partie sans mouseout) : on la ferme
    setInterval(() => { const t = $('#tooltip'); if (!t.hidden && !document.querySelector('#dock [data-tip]:hover, #dock-hide:hover')) hideTip(); }, 400);
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { if (editing) setEdit(false); else closePanel(); }
      if (e.key === 'Enter' && editing && !e.target.closest('input')) setEdit(false);
    });
    // un fichier lâché ailleurs que sur une icône ne doit jamais ouvrir le fichier dans le dock
    document.addEventListener('dragover', (e) => { if (!e.defaultPrevented) { e.preventDefault(); e.dataTransfer.dropEffect = 'none'; } });
    document.addEventListener('drop', (e) => e.preventDefault());
    $('#panel').addEventListener('click', (e) => { if (e.target.closest('[data-close]')) closePanel(); });
    window.addEventListener('blur', () => setTimeout(() => { if (!document.hasFocus()) { closePanel(); if (editing && !wdrag && !wadd) setEdit(false); } }, 50));
    initEdit();
    window.addEventListener('resize', positionPanel);
    window.ay.onDockLeave(() => hideTip()); // la souris a quitté le dock (même sans événement « mouseout »)
    window.ay.onPower((v) => setAsleep(!!v));
    window.ay.onAway((v) => {
      document.body.dataset.away = v ? '1' : '0';
      if (v) { closePanel(); hideTip(); setEdit(false); }
      updatePointer();
    });
    // Fenêtre maximisée sur cet écran : barre pleine largeur, le contenu glisse vers sa nouvelle place (animation FLIP)
    window.ay.onMax((v) => {
      const val = v ? '1' : '0';
      if (document.body.dataset.max === val) return;
      if (v) reportDockRect();
      const els = [...$('#dock').children].filter((n) => n.dataset.id);
      const before = els.map((n) => n.getBoundingClientRect().left);
      document.body.dataset.max = val;
      layoutMax();
      if (!editing && !wdrag) els.forEach((n, i) => {
        const dx = before[i] - n.getBoundingClientRect().left;
        if (Math.abs(dx) > 1) n.animate([{ transform: `translateX(${dx}px)` }, { transform: 'none' }], { duration: 420, easing: 'cubic-bezier(.22, 1, .36, 1)' });
      });
      requestAnimationFrame(() => { fitDock(); positionPanel(); if (!v) reportDockRect(); });
      updatePointer();
    });
    // Coin droit : verrou du dock (fermé = toujours affiché, ouvert = masquage automatique)
    Icons.add({
      lock: '<rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
      unlock: '<rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 9.9-1"/>',
    });
    if (SECONDARY) $('#dock-hide').remove();
    else $('#dock-hide').addEventListener('click', () => {
      hideTip(); closePanel();
      const hide = $('#dock-hide');
      hide.classList.remove('flash'); void hide.offsetWidth; hide.classList.add('flash');
      window.ay.setConfig({ autoHide: !config.autoHide });
    });
  }


  // ---------- Personnaliser le dock (comme l'écran d'accueil de l'iPhone / la barre de menus du Mac) ----------
  // • clic droit sur le dock > « Personnaliser le dock… » (ou Réglages) : les widgets frémissent
  // • glisser un widget : le déplace ; le tirer hors du dock : le retire ; pastille « − » : le retire
  // • galerie au-dessus du dock : cliquer ou glisser un widget dans le dock pour l'ajouter
  // • Alt + glisser : déplace un widget à tout moment, sans passer par ce mode
  const LOCKED = new Set(['settings']);   // toujours présent (accès aux réglages)
  const MULTI = new Set(['sep', 'space']); // peut être ajouté plusieurs fois
  const WICON = {
    start: ['grid'], search: ['search'], taskview: ['taskview'], desktop: ['desktop'], sep: ['minus'], space: ['maximize'], apps: ['grid'],
    weather: ['cloudsun'], cpu: ['cpu'], ram: ['ram'], storage: ['disk'], battery: ['battery'], timer: ['timer'], media: ['music'],
    todos: ['checksq'], notes: ['note'], status: ['sliders'], agenda: ['calendar'], clock: ['clock'], tray: ['up'], lang: ['globe'],
    audio: ['vol2'], mic: ['mic'], network: ['activity'], notif: ['bell'], recycle: ['trash'], theme: ['contrast', 'moon'],
    clipboard: ['clipboard'], worldclock: ['earth', 'globe'], procs: ['gauge'], screenshot: ['scissors'], settings: ['settings'],
  };

  const wIcon = (id, size) => {
    if (id === 'claude') return Icons.claudeTile(size + 4);
    if (id === 'start') return Icons.start(size);
    const n = (WICON[id] || []).find((x) => Icons.has(x)) || 'grid';
    return Icons.get(n, size);
  };
  const listKey = () => (SECONDARY ? 'widgetsSecondary' : 'widgets');
  const dockIds = () => [...$('#dock').children].filter((n) => n.dataset.id).map((n) => n.dataset.id);
  let editing = false, wdrag = null, wadd = null, wsup = false, badgeRaf = 0;
  let tray, badges;

  function saveWidgets(list) {
    if (!list.includes('settings') && widgetsOf(config).includes('settings')) list.push('settings');
    if (list.join(',') !== widgetsOf(config).join(',')) window.ay.setConfig({ [listKey()]: list });
  }
  function removeWidget(index) {
    const l = dockIds(); const id = l[index];
    if (!id || LOCKED.has(id)) return;
    const el = [...$('#dock').children].filter((n) => n.dataset.id)[index];
    if (el) { el.classList.add('w-gone'); }
    setTimeout(() => { l.splice(index, 1); saveWidgets(l); }, el ? 160 : 0);
  }
  function addWidget(id, index) {
    const l = dockIds();
    if (!MULTI.has(id) && l.includes(id)) return;
    if (index == null) { const s = l.indexOf('settings'); index = s < 0 ? l.length : s; }
    l.splice(index, 0, id);
    saveWidgets(l);
  }

  function setEdit(on) {
    on = !!on;
    if (on === editing) return;
    editing = on;
    document.body.classList.toggle('ay-edit', on);
    if (on) {
      closePanel(); hideTip();
      window.ay.setFocusable(true); window.ay.panelState(true);
      renderTray(); tray.hidden = false; void tray.offsetWidth; tray.classList.add('show');
      const loop = () => { placeBadges(); badgeRaf = requestAnimationFrame(loop); }; loop();
    } else {
      tray.classList.remove('show');
      setTimeout(() => { if (!editing) tray.hidden = true; }, 220);
      cancelAnimationFrame(badgeRaf); badges.innerHTML = '';
      $('#dock').querySelectorAll('.w.fresh').forEach((n) => n.classList.remove('fresh'));
      window.ay.setFocusable(false); window.ay.panelState(false);
    }
    updatePointer();
  }

  // pastilles « − » posées sur le coin de chaque widget (calque à part : les widgets réécrivent leur contenu)
  function placeBadges() {
    const ws = [...$('#dock').children].filter((n) => n.dataset.id);
    const seen = new Set();
    ws.forEach((w, i) => {
      if (LOCKED.has(w.dataset.id)) return;
      const k = [...mounted.entries()].find(([, m]) => m.el === w); if (!k) return;
      seen.add(k[0]);
      let b = badges.querySelector(`[data-k="${k[0]}"]`);
      if (!b) {
        b = h(`<button class="w-rm interactive" data-k="${k[0]}" title="Retirer">${Icons.get('minus', 10)}</button>`);
        b.addEventListener('click', (e) => {
          e.stopPropagation();
          const m = mounted.get(b.dataset.k); if (!m) return;
          const idx = [...$('#dock').children].filter((n) => n.dataset.id).indexOf(m.el);
          if (idx >= 0) removeWidget(idx);
        });
        badges.appendChild(b);
      }
      const r = w.getBoundingClientRect();
      b.style.transform = `translate(${Math.round(r.left - 6)}px, ${Math.round(r.top - 6)}px)`;
      b.classList.toggle('hide', !!(wdrag && wdrag.el === w && wdrag.on) || r.width === 0); // widget vide (ex. Média sans lecture) : pas de pastille perdue dans le coin
    });
    badges.querySelectorAll('.w-rm').forEach((b) => { if (!seen.has(b.dataset.k)) b.remove(); });
  }

  function renderTray() {
    const active = new Set(dockIds());
    const all = [...registry.values()].filter((d) => d.id !== 'settings' && (MULTI.has(d.id) || !active.has(d.id)));
    const cats = {};
    for (const d of all) (cats[d.category || 'Autres'] = cats[d.category || 'Autres'] || []).push(d);
    const c = config;
    const seg = (key, opts) => `<div class="seg">${opts.map(([v, l]) => `<button data-k="${key}" data-v="${v}" class="${String(c[key]) === String(v) ? 'on' : ''}">${l}</button>`).join('')}</div>`;
    tray.innerHTML = `<div class="et-head"><div><b>Personnaliser le dock</b><small>Glisse pour déplacer · tire hors du dock ou « − » pour retirer · glisse un widget ici dans le dock pour l'ajouter</small></div>
        <button class="btn et-done">Terminé</button></div>
      <div class="et-gal">${all.length ? Object.entries(cats).map(([cat, l]) => `<div class="et-cat">${esc(cat)}</div>` + l.map((d) => `<button class="et-w" data-add="${d.id}" title="${esc(d.name)}"><span class="et-ic">${wIcon(d.id, 18)}</span><span class="ellipsis">${esc(d.name)}</span></button>`).join('')).join('') : '<p class="muted small">Tous les widgets sont déjà dans le dock.</p>'}</div>
      <div class="et-opts"><span>Taille</span>${seg('size', [['small', 'S'], ['medium', 'M'], ['large', 'L']])}<span>Position</span>${seg('position', [['bottom', 'Bas'], ['top', 'Haut']])}<span>Forme</span>${seg('layout', [['pill', 'Pilule'], ['full', 'Pleine largeur']])}<span>Style</span>${seg('style', [['glass', 'Glass'], ['midnight', 'Midnight'], ['white', 'White'], ['black', 'Black']])}</div>`;
    tray.querySelector('.et-done').onclick = () => setEdit(false);
    tray.querySelectorAll('[data-k]').forEach((b) => (b.onclick = () => window.ay.setConfig({ [b.dataset.k]: b.dataset.v })));
    tray.querySelectorAll('[data-add]').forEach((b) => b.addEventListener('pointerdown', (e) => { if (e.button === 0) { e.preventDefault(); wadd = { id: b.dataset.add, src: b, x0: e.clientX, y0: e.clientY, on: false }; } }));
  }

  function flipDock(move) {
    const dock = $('#dock');
    const before = new Map([...dock.children].map((n) => [n, n.getBoundingClientRect().left]));
    move();
    layoutMax(); // barre pleine largeur : les groupes (gauche / milieu / droite) se recalculent en direct
    for (const [n, x] of before) {
      if (wdrag && n === wdrag.el) continue;
      const d = x - n.getBoundingClientRect().left; if (Math.abs(d) < 0.5) continue;
      const z = parseFloat(dock.style.zoom) || 1;
      n.style.transition = 'none'; n.style.transform = `translateX(${d / z}px)`;
      n.getBoundingClientRect();
      n.style.transition = 'transform .26s var(--ease)'; n.style.transform = '';
      setTimeout(() => { if (!wdrag || wdrag.el !== n) n.style.transition = ''; }, 280);
    }
  }

  function initEdit() {
    const dock = $('#dock');
    tray = h('<div id="edit-tray" class="panel interactive" hidden></div>');
    badges = h('<div id="edit-badges"></div>');
    $('#root').append(tray, badges);

    // Glisser un widget pour le déplacer, directement (comme une icône d'app). Un simple clic ouvre toujours
    // son panneau : le glisser ne démarre qu'après un vrai mouvement. En mode personnalisation (ou Alt), tout le widget
    // Apps se déplace aussi, et on peut retirer un widget en le tirant hors du dock.
    dock.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      const w = e.target.closest('#dock > .w'); if (!w || !w.dataset.id) return;
      const strong = editing || e.altKey;
      if (strong) { e.preventDefault(); e.stopPropagation(); }
      else if (w.dataset.id === 'apps' || e.target.closest('input, textarea, select, [data-nodrag]')) return; // les apps ont leur propre glisser
      wdrag = { el: w, x0: e.clientX, y0: e.clientY, on: false, pid: e.pointerId, strong };
    }, true);
    // en mode personnalisation, les widgets ne réagissent pas aux clics
    for (const ev of ['click', 'auxclick', 'dblclick']) dock.addEventListener(ev, (e) => { if (editing || wsup) { e.preventDefault(); e.stopPropagation(); } }, true);
    dock.addEventListener('contextmenu', (e) => { if (editing) { e.preventDefault(); e.stopPropagation(); } }, true);

    document.addEventListener('pointermove', (e) => {
      if (wdrag) dragWidget(e);
      else if (wadd) dragNew(e);
    });
    const end = (e, cancel) => { if (wdrag) dropWidget(cancel); else if (wadd) dropNew(cancel); };
    document.addEventListener('pointerup', (e) => end(e, false));
    document.addEventListener('pointercancel', (e) => end(e, true));

    // clic droit sur le dock (fond ou widget qui n'a pas son propre menu)
    document.addEventListener('contextmenu', (e) => {
      if (e.defaultPrevented || !e.target.closest('#dock, #dock-bar, #dock-hide') || editing) return;
      e.preventDefault(); hideTip();
      const w = e.target.closest('#dock > .w');
      const id = w && w.dataset.id;
      const index = w ? [...dock.children].filter((n) => n.dataset.id).indexOf(w) : -1;
      window.ay.dockMenu({ id, index, name: id ? (registry.get(id) || {}).name || id : '', removable: !!id && !LOCKED.has(id) });
    });
    window.ay.onDockCmd((c) => {
      if (c.cmd === 'edit') setEdit(true);
      else if (c.cmd === 'remove') removeWidget(c.index);
      else if (c.cmd === 'settings') { const m = [...mounted.values()].find((x) => x.id === 'settings'); if (m) togglePanel('settings', m.el, true); }
    });
  }

  function dragWidget(e) {
    const d = wdrag, dock = $('#dock');
    if (!d.on) {
      if (Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < (d.strong ? 4 : 7)) return;
      d.on = true;
      try { dock.setPointerCapture(d.pid); } catch {}
      closePanel(); hideTip();
      d.z = parseFloat(dock.style.zoom) || 1;
      d.left0 = d.el.getBoundingClientRect().left;
      d.el.classList.add('wdrag');
      document.body.classList.add('ay-drag');
    }
    const dx = e.clientX - d.x0, dy = e.clientY - d.y0;
    const top = config.position === 'top';
    d.removing = d.strong && !LOCKED.has(d.el.dataset.id) && (top ? dy > 56 : dy < -56); // hors personnalisation : on déplace, on ne retire pas par mégarde
    d.el.classList.toggle('w-removing', d.removing);
    if (!d.removing) {
      const r0 = d.el.getBoundingClientRect();
      const c = d.left0 + dx + r0.width / 2;
      for (const n of dock.children) {
        if (n === d.el || !n.dataset.id) continue;
        const r = n.getBoundingClientRect();
        // position « au repos » de n (sans l'animation en cours)
        const L = n.offsetLeft * d.z + dock.getBoundingClientRect().left + dock.clientLeft * d.z, W = r.width;
        if (c >= L && c <= L + W) {
          const ref = c < L + W / 2 ? n : n.nextSibling;
          if (ref !== d.el && d.el.nextSibling !== ref) flipDock(() => dock.insertBefore(d.el, ref));
          break;
        }
      }
    }
    d.el.style.transform = 'none';
    const now = d.el.getBoundingClientRect().left;
    d.el.style.transform = `translate(${(d.left0 + dx - now) / d.z}px, ${(d.removing ? dy : dy * 0.15) / d.z}px)`;
  }
  function dropWidget(cancel) {
    const d = wdrag; wdrag = null;
    if (!d.on) return;
    wsup = true; setTimeout(() => (wsup = false), 0);
    document.body.classList.remove('ay-drag');
    d.el.classList.remove('wdrag', 'w-removing');
    d.el.style.transition = 'transform .3s var(--spring)'; d.el.style.transform = '';
    setTimeout(() => { d.el.style.transition = ''; }, 320);
    if (cancel) { mountDock(); updatePointer(); return; }
    const l = dockIds();
    if (d.removing) { d.el.classList.add('w-gone'); const i = [...$('#dock').children].filter((n) => n.dataset.id).indexOf(d.el); setTimeout(() => { l.splice(i, 1); saveWidgets(l); }, 160); updatePointer(); return; }
    saveWidgets(l);
    updatePointer();
  }

  // glisser un widget de la galerie vers le dock
  function dragNew(e) {
    const a = wadd, dock = $('#dock');
    if (!a.on) {
      if (Math.hypot(e.clientX - a.x0, e.clientY - a.y0) < 4) return;
      a.on = true;
      a.ghost = h(`<div id="et-ghost">${wIcon(a.id, 20)}<span>${esc((registry.get(a.id) || {}).name || a.id)}</span></div>`);
      $('#root').appendChild(a.ghost);
      a.ph = h('<div class="w w-ph"></div>');
      document.body.classList.add('ay-drag');
    }
    a.ghost.style.transform = `translate(${e.clientX - 20}px, ${e.clientY - 20}px)`;
    const r = dock.getBoundingClientRect();
    const near = e.clientY > r.top - 36 && e.clientY < r.bottom + 24 && e.clientX > r.left - 40 && e.clientX < r.right + 40;
    a.ghost.classList.toggle('in', near);
    if (!near) { if (a.ph.isConnected) flipDock(() => a.ph.remove()); return; }
    let ref = null;
    for (const n of dock.children) {
      if (n === a.ph || !n.dataset.id) continue;
      const nr = n.getBoundingClientRect();
      if (e.clientX < nr.left + nr.width / 2) { ref = n; break; }
    }
    if (!a.ph.isConnected || a.ph.nextSibling !== ref) flipDock(() => dock.insertBefore(a.ph, ref));
  }
  function dropNew(cancel) {
    const a = wadd; wadd = null;
    if (!a.on) { if (!cancel) addWidget(a.id); return; }
    document.body.classList.remove('ay-drag');
    a.ghost.remove();
    updatePointer();
    if (cancel || !a.ph.isConnected) { a.ph.remove(); return; }
    const idx = [...$('#dock').children].filter((n) => n.dataset.id || n === a.ph).indexOf(a.ph);
    a.ph.remove();
    addWidget(a.id, idx);
  }

  // ---------- Config / thème ----------
  function applyConfig(c) {
    if (FORCE_POS) c = { ...c, position: FORCE_POS };
    const prevWidgets = config && widgetsOf(config).join(',');
    config = c;
    const b = document.body;
    b.dataset.position = c.position;
    b.dataset.layout = c.layout;
    b.dataset.style = c.style;
    applyScheme();
    b.dataset.size = c.size || 'medium';
    b.dataset.autohide = c.autoHide ? '1' : '0';
    const hide = $('#dock-hide');
    if (hide) {
      hide.dataset.tip = c.autoHide ? 'Déverrouillé : se masque tout seul. Clic pour verrouiller (Ctrl+Alt+B)' : 'Verrouillé : toujours affiché. Clic pour déverrouiller (Ctrl+Alt+B)';
      hide.innerHTML = `<i></i><b>${Icons.get(c.autoHide ? 'unlock' : 'lock', 13)}</b>`;
      hide.setAttribute('aria-label', c.autoHide ? 'Verrouiller le dock' : 'Déverrouiller le dock');
    }
    if (c.accent) b.style.setProperty('--accent', c.accent); else b.style.removeProperty('--accent');
    if (prevWidgets !== widgetsOf(c).join(',')) {
      mountDock();
      if (editing) renderTray();
      // garde le panneau ouvert (ex. Réglages) en le raccrochant au nouvel élément
      if (openPanel) {
        const m = [...mounted.values()].find((x) => x.id === openPanel.id);
        if (!m) closePanel();
        else if (!openPanel.anchor.isConnected) { openPanel.anchor = m.el; m.el.classList.add('active'); }
      }
    }
    bus.emit('config', c);
    if (editing && tray) tray.querySelectorAll('[data-k]').forEach((b) => b.classList.toggle('on', String(c[b.dataset.k]) === b.dataset.v));
    requestAnimationFrame(() => { fitDock(); positionPanel(); });
  }

  // Mode clair / sombre : choisi, ou celui de Windows (« auto »), transmis par le processus principal
  let sysScheme = 'dark';
  let eco = { on: false };
  function applyScheme() {
    const m = config && config.mode;
    const sc = m === 'light' || m === 'dark' ? m : sysScheme;
    if (document.body.dataset.scheme === sc) return;
    // pas de transitions parasites pendant la bascule (couleurs qui « glissent »)
    document.body.classList.add('ay-noanim');
    document.body.dataset.scheme = sc;
    requestAnimationFrame(() => requestAnimationFrame(() => document.body.classList.remove('ay-noanim')));
    bus.emit('scheme', sc);
  }

  async function boot() {
    initEvents();
    try { sysScheme = (await window.ay.getScheme()).system; } catch {}
    window.ay.onScheme((x) => { sysScheme = x.system; applyScheme(); });
    const setEco = (e) => { eco = e || { on: false }; document.body.dataset.eco = eco.on ? '1' : '0'; bus.emit('eco', eco); };
    try { setEco(await window.ay.getEco()); } catch {}
    window.ay.onEco(setEco);
    applyConfig(await window.ay.getConfig());
    window.ay.onConfig(applyConfig);
    pollStats();
    // CPU / RAM : toutes les 3 s dans la barre (6 s en mode économie), toutes les 2 s panneau ouvert (graphiques)
    let statsAt = Date.now();
    setInterval(() => { const now = Date.now(); if (now - statsAt >= (openPanel ? 1900 : eco.on ? 5900 : 2900)) { statsAt = now; pollStats(); } }, 1000);
  }

  return {
    editDock: (on = true) => setEdit(on),
    get editing() { return editing; },
    register, registry, boot, store, bus, fmt, ring, updateRing, spark, h, esc, set, ui, notify, uid, levelColor, closePanel, togglePanel,
    alarm: rawInterval, // minuterie qui continue pendant la veille (alarmes)
    get asleep() { return asleep; },
    get eco() { return eco; },
    get openPanelOpen() { return !!openPanel; },
    refreshPanel: () => openPanel && renderPanel(),
    get openPanelId() { return openPanel && openPanel.id; },
    get config() { return config; },
    get scheme() { return document.body.dataset.scheme; },
    secondary: SECONDARY,
    get stats() { return stats; },
  };
})();
