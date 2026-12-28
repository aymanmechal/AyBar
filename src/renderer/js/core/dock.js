// Le dock : montage des widgets, ajustement à la largeur de l'écran (repli en icônes), mise en page
// pleine largeur (fenêtre maximisée), position envoyée au processus principal.
(() => {
  const K = AY._;
  const { $, h, widgetsOf, iconsOf } = K;
  // icône d'un widget : celle déclarée par le widget (AY.register({ icon })), sinon une grille
  const iconOf = (id) => { const n = (K.registry.get(id) || {}).icon; return n && Icons.has(n) ? n : 'grid'; };

  const wIcon = (id, size) => {
    if (id === 'claude') return Icons.claudeTile(size + 4);
    if (id === 'start' && window.ay.platform === 'win32') return Icons.start(size);
    return Icons.get(iconOf(id), size);
  };
  // Montage par réconciliation : un widget déplacé, ajouté ou retiré ne recrée pas les autres
  function mountDock() {
    const dock = $('#dock');
    dock.querySelectorAll('.w-ph').forEach((n) => n.remove());
    const ids = widgetsOf(K.config).filter((id) => K.registry.has(id));
    const count = {};
    const keys = ids.map((id) => { count[id] = (count[id] || 0) + 1; return id + '#' + count[id]; });
    const want = new Set(keys);
    for (const [k, m] of K.mounted) {
      if (want.has(k)) continue;
      try { m.cleanup && m.cleanup(); } catch {}
      sizeObs.unobserve(m.el);
      if (K.openPanel && K.openPanel.anchor && m.el.contains(K.openPanel.anchor)) K.closePanel();
      m.el.remove(); K.mounted.delete(k);
    }
    keys.forEach((k, i) => {
      let m = K.mounted.get(k);
      if (!m) {
        const id = ids[i], def = K.registry.get(id);
        const el = h(`<div class="w w-${id} ${def.tile ? 'tile' : 'btn-w'}" data-id="${id}"></div>`);
        if (def.tip) el.dataset.tip = def.tip;
        if (id !== 'apps' && id !== 'sep') { el.setAttribute('role', 'button'); el.setAttribute('aria-label', def.name || id); } // lu par le Narrateur
        dock.insertBefore(el, dock.children[i] || null);
        let cleanup = null;
        try { cleanup = def.render(el, K.ctxFor(id)); } catch (e) { console.error('widget', id, e); }
        if (def.panel) {
          el.classList.add('clickable');
          // clic à la souris : seulement si l'appui a commencé sur la tuile (un relâchement venu d'ailleurs, d'une réglette
          // ou du panneau, n'ouvre rien) ; clavier et clics simulés (detail 0) passent toujours
          if (!def.panelManual) el.addEventListener('click', (e) => { if (!e.defaultPrevented && (e.detail === 0 || el.contains(K.pressAt))) K.togglePanel(id, el); });
        }
        if (K.editing) el.classList.add('fresh');
        sizeObs.observe(el);
        m = { id, el, cleanup };
        K.mounted.set(k, m);
      }
      if (dock.children[i] !== m.el) dock.insertBefore(m.el, dock.children[i] || null);
    });
    requestAnimationFrame(fitDock);
  }

  // Si le dock dépasse l'écran (petit écran, zoom Windows 125-150 %, beaucoup d'apps) :
  // 1) on resserre un peu les tuiles (--u), 2) on replie les widgets secondaires en simple icône
  // (comme la barre de menus du Mac), 3) en dernier recours on réduit l'ensemble. Jamais de widget coupé.
  const FOLD_ORDER = ['media', 'now', 'storage', 'procs', 'worldclock', 'clipboard', 'timeline', 'screentime', 'cursor', 'gemini', 'chatgpt', 'brightness', 'timer', 'todos', 'weather', 'ram', 'cpu', 'notes', 'claude', 'network', 'audio', 'mic', 'agenda'];
  const foldDone = new Set();
  function foldIcon(id) {
    if (foldDone.has(id)) return;
    foldDone.add(id);
    let svg, color = '';
    if (id === 'claude') { svg = Icons.claude(18, '#000'); color = '#D97757'; }
    else svg = Icons.get(iconOf(id), 18);
    const url = `url("data:image/svg+xml,${encodeURIComponent(svg.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"'))}")`;
    let st = document.getElementById('ay-fold-css');
    if (!st) { st = document.createElement('style'); st.id = 'ay-fold-css'; document.head.appendChild(st); }
    st.textContent += `.w-${id} { --fold-ic: ${url};${color ? ` --fold-c: ${color};` : ''} }\n`;
  }
  const availW = () => window.innerWidth - 2 * (parseFloat(getComputedStyle(document.body).getPropertyValue('--gap')) || 6) - 14;
  // Rien à refaire si le dock tient sans réduction (cas courant) : évite de défaire et refaire la mise en page toutes les 2 s
  function needsFit() {
    const dock = $('#dock');
    if (!dock) return false;
    const shrunk = dock.style.getPropertyValue('--u') || dock.style.getPropertyValue('--lbl-w') || dock.style.zoom || dock.querySelector(':scope > .fold:not([data-pin-fold])');
    if (document.body.dataset.max === '1') return true; // barre pleine largeur : fitDock mesure son contenu
    return !!shrunk || dock.scrollWidth > availW();
  }
  function fitDock() {
    const dock = $('#dock');
    if (!dock) return;
    clearMaxLayout();
    const prev = (dock.getAttribute('style') || '') + dock.className + [...dock.querySelectorAll('.fold')].map((n) => n.dataset.id).join();
    dock.style.removeProperty('--u'); dock.style.removeProperty('zoom'); dock.style.removeProperty('--lbl-w'); dock.classList.remove('lbl-off');
    dock.querySelectorAll(':scope > .fold').forEach((n) => { n.classList.remove('fold'); delete n.dataset.pinFold; });
    // widgets que l'utilisateur veut toujours en icône seule dans cette barre (pied du panneau ou clic droit)
    const iconOnly = new Set(K.config ? iconsOf(K.config) : []);
    for (const n of dock.children) {
      if (!n.classList.contains('tile') || !iconOnly.has(n.dataset.id)) continue;
      foldIcon(n.dataset.id); n.classList.add('fold'); n.dataset.pinFold = '1';
      if (!n.dataset.tip) n.dataset.tip = (K.registry.get(n.dataset.id) || {}).name || n.dataset.id;
    }
    const base = parseFloat(getComputedStyle(document.body).getPropertyValue('--u')) || 1;
    // le coin droit (verrou) garde sa place
    // Barre pleine largeur : le dock fait 100 % de l'écran, on compare donc la largeur de son contenu à la sienne
    const full = document.body.dataset.max === '1';
    const avail = full ? dock.clientWidth : availW();
    const used = () => {
      if (!full) return dock.scrollWidth;
      const last = dock.lastElementChild;
      return last ? last.offsetLeft + last.offsetWidth + (parseFloat(getComputedStyle(dock).paddingRight) || 0) : 0;
    };
    // noms des fenêtres (choisis par l'utilisateur) : raccourcis d'abord ; cachés seulement si replier les widgets ne suffit pas
    const labels = document.body.classList.contains('app-labels');
    if (labels) for (const w of [3.4, 2.8]) { if (used() <= avail) break; dock.style.setProperty('--lbl-w', w); }
    let u = base;
    while (used() > avail && u > base * 0.86) { u -= base * 0.035; dock.style.setProperty('--u', u + 'px'); }
    if (used() > avail && !K.editing) {
      const tiles = [...dock.children].filter((n) => n.classList.contains('tile') && n.dataset.id);
      const rank = (n) => { const i = FOLD_ORDER.indexOf(n.dataset.id); return i < 0 ? FOLD_ORDER.length : i; };
      // « Normal » choisi à la main : jamais replié pour faire de la place (on replie les autres, puis on réduit)
      const keep = new Set(keptNormal());
      for (const n of tiles.filter((t) => t.dataset.id !== 'clock' && !t.classList.contains('fold') && !keep.has(t.dataset.id)).sort((a, b) => rank(a) - rank(b))) {
        if (used() <= avail) break;
        foldIcon(n.dataset.id);
        n.classList.add('fold');
        if (!n.dataset.tip) n.dataset.tip = (K.registry.get(n.dataset.id) || {}).name || n.dataset.id;
      }
    }
    if (labels && used() > avail) dock.classList.add('lbl-off');
    if (used() > avail) dock.style.zoom = String(Math.max(0.5, avail / used()));
    layoutMax();
    const now = (dock.getAttribute('style') || '') + dock.className + [...dock.querySelectorAll('.fold')].map((n) => n.dataset.id).join();
    if (now !== prev) requestAnimationFrame(() => { K.positionPanel(); if (K.placeViewFoot) K.placeViewFoot(); });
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
  // Tuile qui peut passer en icône seule (l'horloge reste lisible)
  const iconable = (w) => !!w && w.classList.contains('tile') && !!w.dataset.id && w.dataset.id !== 'clock';
  // Widgets remis en « Normal » à la main dans cette barre (mémoire locale, une liste par écran)
  const NORMAL_KEY = 'dock.normal.' + (K.SCREEN_KEY || 'main');
  const keptNormal = () => { const l = AY.store.get(NORMAL_KEY, []); return Array.isArray(l) ? l : []; };
  // Tuile repliée faute de place (et pas par choix) : le pied du panneau le dit
  const autoFolded = (w) => !!w && w.classList.contains('fold') && !w.dataset.pinFold;
  // Icône seule dans cette barre seulement (les autres écrans gardent leur réglage)
  function setIconOnly(id, on) {
    const keep = keptNormal().filter((x) => x !== id);
    if (!on) keep.push(id);
    AY.store.set(NORMAL_KEY, keep);
    const l = iconsOf(K.config).filter((x) => x !== id);
    if (on) l.push(id);
    if (l.join() !== iconsOf(K.config).join()) K.saveList('iconWidgets', l);
    else requestAnimationFrame(fitDock); // config inchangée : la barre se recalcule quand même
  }
  window.addEventListener('resize', () => fitDock());
  // un widget change de largeur (app lancée ou fermée, titre…) : le groupe du milieu de la barre pleine largeur est recentré
  // avant l'affichage (sinon il se décale, puis revient au centre au tour suivant) ; le reste de l'ajustement à la frame suivante
  let fitQueued = false;
  const sizeObs = new ResizeObserver(() => {
    layoutMax();
    if (fitQueued) return;
    fitQueued = true;
    requestAnimationFrame(() => { fitQueued = false; if (needsFit()) fitDock(); });
  });
  setInterval(() => { if (!document.hidden && needsFit()) fitDock(); else reportDockRect(); }, 2000);
  Object.assign(K, { mountDock, fitDock, layoutMax, reportDockRect, wIcon, iconable, setIconOnly, autoFolded });
})();
