// Noyau du rendu : namespace AY (API publique des widgets) + K = AY._ (noyau interne partagé par js/core/*.js).
// Ordre de chargement (index.html) : base, perf, pointer, panel, dock, edit, app, puis les widgets, puis boot.js.
// Voir docs/ARCHITECTURE.md.
window.AY = (() => {
  // État partagé : lu et écrit par les modules via K.xxx (jamais copié dans une variable locale)
  const K = { mounted: new Map(), config: null, mainFs: false, fsPreview: false, openPanel: null, editing: false, wdrag: null, wadd: null, wsup: false, stats: null, eco: { on: false } };
  const registry = new Map();
  // Dock secondaire (autre écran) : sa propre liste de widgets (widgetsScreens[clé de l'écran]), à défaut la liste
  // commune widgetsSecondary ; pos=top seulement pour les tests
  const QS = new URLSearchParams(location.search);
  const SECONDARY = QS.has('screen');
  const SCREEN_KEY = SECONDARY ? QS.get('key') || '' : '';
  const FORCE_POS = QS.get('pos');
  // key '' = écran principal
  const listOf = (c, key) => (key ? (c.widgetsScreens || {})[key] || c.widgetsSecondary || ['start', 'search', 'taskview', 'apps', 'clock', 'settings'] : c.widgets);
  // Barre « plein écran » de cet écran secondaire : barre enregistrée montrée quand l'écran principal est en plein écran
  // depuis plus de 3 s (K.mainFs, envoyé par dock/away.js), choisie en personnalisant la barre (bars.js) ; K.fsPreview : la montrer
  // tout de suite pour la modifier
  const fsBarOf = (c) => (SCREEN_KEY && (K.mainFs || K.fsPreview) && (c.savedBars || []).find((b) => b.id === (c.fsBarScreens || {})[SCREEN_KEY])) || null;
  const widgetsOf = (c) => { const fb = fsBarOf(c); return fb ? fb.widgets : listOf(c, SCREEN_KEY); };
  // Widgets en icône seule, propres à chaque barre, rangés comme les listes de widgets : principal iconWidgets (une par mode),
  // écran secondaire iconWidgetsScreens[clé], à défaut iconWidgetsSecondary
  const iconsOf = (c) => {
    const fb = fsBarOf(c);
    if (fb) return fb.iconWidgets;
    return SCREEN_KEY ? (c.iconWidgetsScreens || {})[SCREEN_KEY] || c.iconWidgetsSecondary || [] : c.iconWidgets || [];
  };
  // Enregistre la liste affichée ('widgets' ou 'iconWidgets') : dans la barre « plein écran » si c'est elle qui est là
  function saveList(kind, list) {
    const c = K.config, fb = fsBarOf(c);
    if (fb) return window.ay.setConfig({ savedBars: c.savedBars.map((b) => (b.id === fb.id ? { ...b, [kind]: list } : b)) });
    const own = kind === 'widgets' ? 'widgetsScreens' : 'iconWidgetsScreens';
    return window.ay.setConfig(SCREEN_KEY ? { [own]: { ...c[own], [SCREEN_KEY]: list } } : { [kind]: list });
  }
  if (SECONDARY) document.documentElement.classList.add('secondary');
  // Hors Windows : widgets marqués `win` non proposés, éléments [data-win] et liens ms-settings: cachés (voir panel.css)
  const WIN = window.ay.platform === 'win32';
  if (!WIN) document.documentElement.classList.add('nowin');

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
  // la carte graphique n'est mesurée que si un widget du dock la demande (needsGpu)
  async function pollStats() {
    const gpu = [...K.mounted.values()].some((m) => (registry.get(m.id) || {}).needsGpu);
    try { K.stats = await window.ay.stats({ gpu }); bus.emit('stats', K.stats); } catch (e) { console.error(e); }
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
    time: (d, sec) => new Date(d).toLocaleTimeString(K.config && K.config.clock12h ? 'en-US' : 'fr-FR', { hour: K.config && K.config.clock12h ? 'numeric' : '2-digit', minute: '2-digit', ...(sec ? { second: '2-digit' } : {}) }),
    // salutation selon l'heure (infobulle de l'horloge, accueil)
    greet(d = new Date()) { const h = new Date(d).getHours(); return h >= 5 && h < 12 ? 'Bonjour' : h >= 12 && h < 18 ? 'Bon après-midi' : 'Bonsoir'; },
    // numéro de semaine ISO (lundi = 1er jour, semaine du premier jeudi = 1)
    week(d) { const t = new Date(d); t.setHours(0, 0, 0, 0); t.setDate(t.getDate() + 3 - ((t.getDay() + 6) % 7)); const y = new Date(t.getFullYear(), 0, 4); return 1 + Math.round(((t - y) / 864e5 - 3 + ((y.getDay() + 6) % 7)) / 7); },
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
    // pour chercher sans tenir compte des accents ni de la casse : « Écran » -> « ecran »
    fold: (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(),
  };
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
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
    const len = +c.getAttribute('stroke-dasharray'), off = len * (1 - Math.min(Math.max(pct, 0), 100) / 100);
    // petit écart (processeur qui varie de 2 %) : posé tout de suite, une animation de 0,7 s redessinerait la barre ~40 fois
    c.style.transition = Math.abs(off - (+c.getAttribute('stroke-dashoffset') || 0)) < len * 0.05 ? 'none' : '';
    c.setAttribute('stroke-dashoffset', off.toFixed(2));
    if (color) c.setAttribute('stroke', color);
  }
  // Widget replié en icône : anneau + valeur au centre (comme Processeur/Mémoire), ou icône qui suit l'état (lecture/pause).
  // Tout passe par des variables CSS sur la tuile : le contenu de la tuile peut être redessiné sans perdre la version repliée.
  const miniIcons = new Map();
  // variable CSS écrite seulement si elle change (le média repasse toutes les 2,5 s avec la même icône)
  const prop = (el, k, v) => { if (v == null) el.style.removeProperty(k); else if (el.style.getPropertyValue(k) !== v) el.style.setProperty(k, v); };
  function mini(el, o) {
    if (o && o.icon && !miniIcons.has(o.icon)) miniIcons.set(o.icon, `url("data:image/svg+xml,${encodeURIComponent(Icons.get(o.icon, 18).replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"'))}")`);
    prop(el, '--mini-ic', o && o.icon ? miniIcons.get(o.icon) : null);
    if (!o || o.pct == null) { delete el.dataset.mini; return; }
    el.dataset.mini = o.text;
    prop(el, '--mp', Math.min(100, Math.max(0, o.pct)).toFixed(1));
    prop(el, '--mc', o.color || 'var(--accent)');
  }
  const levelColor = (p) => (p >= 90 ? 'var(--bad)' : p >= 70 ? 'var(--warn)' : 'var(--good)');
  // Rythme régulier d'une limite : part de sa fenêtre déjà écoulée, en % (2e jour à midi d'une semaine : 21 %),
  // donc l'usage qu'on aurait en consommant pareil tout du long. null sans fenêtre en cours.
  const steady = (resetsAt, win) => (resetsAt > Date.now() && win > 0 ? Math.min(100, Math.max(0, 100 - ((resetsAt - Date.now()) / win) * 100)) : null);

  // ---------- Briques d'interface des panneaux (style « réglages iOS ») ----------
  const ui = {
    // En-tête : icône, titre, badge, boutons à droite (+ fermer)
    head(icon, title, badge = '', actions = '') {
      return `<div class="ph">${icon ? `<span class="ph-ico">${icon}</span>` : ''}<span class="ph-title">${title}</span>${badge ? `<span class="badge-soft">${badge}</span>` : ''}
        <span class="ph-act">${actions}<button class="icon-btn" data-close title="Fermer">${Icons.get('x', 16)}</button></span></div>`;
    },
    sec: (title, body, extra = '') => `<div class="sec">${title ? `<div class="sec-h">${title}${extra ? `<span>${extra}</span>` : ''}</div>` : ''}<div class="sec-b">${body}</div></div>`,
    // interrupteur nommé par le libellé de sa ligne (lecteur d'écran)
    row: (label, value = '', sub = '') => `<div class="li"><span class="li-l">${label}${sub ? `<small>${sub}</small>` : ''}</span><span class="li-r">${
      String(value).includes('aria-label') ? value : String(value).replace('role="switch"', `role="switch" aria-label="${String(label).replace(/<[^>]*>/g, '').replace(/"/g, '&quot;')}"`)}</span></div>`,
    // Ligne avec jauge : libellé, info, pourcentage, barre
    meter(label, info, pct, color, exp = null) {
      return `<div class="li meter"><div class="li-top"><span class="li-l">${label}</span><span class="muted small">${info}</span><b class="pct" style="color:${color || 'var(--fg)'}">${pct}\u202f%</b></div>
        <div class="bar"><i style="width:${Math.min(Math.max(pct, 0), 100)}%;background:${color || 'var(--accent)'}"></i></div>${ui.pace(pct, exp)}</div>`;
    },
    // Sous la jauge d'une limite : barre du rythme régulier (exp, voir steady) et écart avec l'usage réel
    pace(pct, exp) {
      if (exp == null || pct >= 100) return '';
      const d = Math.round(pct - exp);
      const gap = d >= 5 ? `<b class="pace-up">+${d} pts, plus vite que prévu</b>` : d <= -5 ? `<b class="pace-ok">\u2212${-d} pts, tu as de la marge</b>` : '<b class="pace-ok">Pile dans le rythme</b>';
      return `<div class="pace"><div class="pace-bar"><i style="width:${exp.toFixed(1)}%"></i></div><div class="pace-t"><span>Rythme régulier : ${Math.round(exp)}\u202f%</span>${gap}</div></div>`;
    },
    // Petite barre d'une limite dans une tuile ; le trait marque le rythme régulier
    tbar: (pct, color, exp = null) => `<span class="t-bar"><i style="width:${Math.min(Math.max(pct, 0), 100)}%;background:${color}"></i>${exp == null ? '' : `<s style="left:${exp.toFixed(1)}%"></s>`}</span>`,
    foot: (left, right = '') => `<div class="pf"><span>${left}</span>${right}</div>`,
  };
  // Markdown léger (chat Claude, aperçu des notes) : blocs de code, `code`, **gras**, *italique*, listes, titres
  function md(src) {
    const parts = String(src).split(/```[\w-]*\n?/);
    return parts.map((p, i) => {
      if (i % 2) return `<pre><code>${esc(p.replace(/\n$/, ''))}</code></pre>`;
      return esc(p)
        .replace(/`([^`\n]+)`/g, '<code>$1</code>')
        .replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>')
        .replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<i>$2</i>')
        .replace(/^#{1,6} (.+)$/gm, '<b>$1</b>')
        .replace(/^\s*[-*•] (.+)$/gm, '<span class="md-li">$1</span>')
        .replace(/\n/g, '<br>')
        .replace(/(<\/span>)<br>/g, '$1');
    }).join('');
  }

  // ---------- Registre ----------
  function register(def) { if (WIN || !def.win) registry.set(def.id, def); }

  function ctxFor(id) {
    return {
      id, store, bus, fmt, ring, updateRing, mini, levelColor, steady, h, esc, set, ui, Icons, notify, uid,
      get config() { return K.config; },
      get stats() { return K.stats; },
      openPanel: (anchor) => K.togglePanel(id, anchor, true),
      closePanel: () => K.closePanel(),
      keepPanelOnBlur: (reason, on) => K.keepPanelOnBlur(reason, on),
      refreshPanel: () => { if (K.openPanel && K.openPanel.id === id) K.renderPanel(); },
      get panelOpen() { return !!(K.openPanel && K.openPanel.id === id); },
      get panelAnchor() { return K.openPanel && K.openPanel.id === id ? K.openPanel.anchor : null; },
    };
  }
  Object.assign(K, { registry, SECONDARY, SCREEN_KEY, FORCE_POS, listOf, widgetsOf, iconsOf, fsBarOf, saveList, $, h, esc, bus, ctxFor, pollStats });
  // Bandeau « Supprimé · Annuler » (5 s) en bas d'un panneau, après une suppression
  function undo(panel, text, restore) {
    panel.querySelectorAll('.undo-bar').forEach((n) => n.remove());
    const bar = document.createElement('div');
    bar.className = 'undo-bar';
    bar.innerHTML = `<span>${esc(text)}</span><button class="btn small">Annuler</button>`;
    const t = setTimeout(() => bar.remove(), 5000);
    bar.querySelector('button').onclick = () => { clearTimeout(t); bar.remove(); restore(); };
    panel.appendChild(bar);
  }
  // Annuler : remet seulement les éléments supprimés (à leur ancienne place) dans la liste actuelle,
  // sans effacer ce qui a été ajouté ou coché entre-temps
  undo.reinsert = (cur, before, removed) => {
    const have = new Set(cur.map((x) => x.id)), out = [...cur];
    before.forEach((x, i) => { if (removed.has(x.id) && !have.has(x.id)) out.splice(Math.min(i, out.length), 0, x); });
    return out;
  };
  // styles du dock (même liste que STYLES dans core/config.js)
  const STYLES = [['peche', 'Ay'], ['glass', 'Givre'], ['liquid', 'Eau'], ['solid', 'Solide'], ['midnight', 'Nuit'], ['pop', 'Pop'], ['mocha', 'Catppuccin'], ['terminal', 'Terminal'], ['clay', 'Clay']];
  const LAYOUTS = [['pill', 'Centrée'], ['left', 'À gauche'], ['full', 'Pleine largeur']]; // même liste que core/config.js
  const AY = { _: K, STYLES, LAYOUTS, undo, md, register, registry, store, bus, fmt, ring, updateRing, mini, h, esc, set, ui, notify, uid, clamp, levelColor, steady, secondary: SECONDARY, screenKey: SCREEN_KEY, win: WIN };
  // tuile sans panneau qui gère son clic : vrai seulement si l'appui de la souris a commencé sur el (core/pointer)
  AY.pressedOn = (el) => el.contains(K.pressAt);
  Object.defineProperties(AY, {
    config: { get: () => K.config },
    stats: { get: () => K.stats },
    eco: { get: () => K.eco },
    editing: { get: () => K.editing },
    openPanelOpen: { get: () => !!K.openPanel },
    openPanelId: { get: () => K.openPanel && K.openPanel.id },
    scheme: { get: () => document.body.dataset.scheme },
    kbd: { get: () => !!K.kbd },   // dock piloté au clavier (Ctrl+Alt+Espace)
    widgets: { get: () => (K.config ? widgetsOf(K.config) : []) },   // widgets de ce dock (selon l'écran)
  });
  return AY;
})();
