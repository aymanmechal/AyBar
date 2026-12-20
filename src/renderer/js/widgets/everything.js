// Everything (voidtools) : chercher n'importe quel fichier ou dossier du PC depuis le dock, dès la première lettre.
// Everything doit être installé et lancé : AyBar l'interroge (features/system/everything.js) sans rien indexer lui-même,
// et propose de l'installer (installeur officiel de voidtools). Le même panneau sert au widget Recherche (AY.searchPanel).
// Entrée ou clic : ouvrir ; Ctrl+Entrée, Ctrl+clic ou bouton dossier : ouvrir l'emplacement.
(() => {
  const { esc, fmt } = AY;
  const EXAMPLES = ['facture ext:pdf', '*.mp4', 'folder:photos'];
  const icons = new Map(); // par extension ; exe, lnk, ico et url : par fichier (chacun a la sienne) ; dossiers : une seule
  const iconKey = (x) => (x.folder ? ':dossier' : /\.(exe|lnk|ico|url)$/i.test(x.name) ? x.path.toLowerCase() : (/\.[^.]+$/.exec(x.name) || [':fichier'])[0].toLowerCase());
  const last = {}; // texte cherché, retrouvé à la prochaine ouverture (un par panneau)

  // mots cherchés surlignés dans le nom (sans la syntaxe d'Everything : ext:, *, ?)
  const words = (q) => q.split(/\s+/).filter((w) => w && !/[:*?<>|"]/.test(w));
  function mark(s, ws) {
    if (!ws.length) return esc(s);
    const re = new RegExp(ws.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'gi');
    let out = '', i = 0;
    for (const m of s.matchAll(re)) { out += esc(s.slice(i, m.index)) + '<mark>' + esc(m[0]) + '</mark>'; i = m.index + m[0].length; }
    return out + esc(s.slice(i));
  }
  // « 14:02 », « hier », « lundi », « 3 mars », « 3 mars 2024 »
  function when(ts) {
    if (!ts) return '';
    const d = new Date(ts), now = new Date();
    const days = Math.round((new Date(now.toDateString()) - new Date(d.toDateString())) / 864e5);
    if (days === 0) return fmt.time(ts);
    if (days === 1) return 'hier';
    if (days > 1 && days < 7) return d.toLocaleDateString('fr-FR', { weekday: 'long' });
    return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', ...(d.getFullYear() !== now.getFullYear() && { year: 'numeric' }) });
  }

  // apps du menu Démarrer qui correspondent : tous les mots dans le nom, début du nom d'abord (sans accents)
  const fold = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  function findApps(apps, q) {
    if (/[:*?\\/]/.test(q)) return []; // syntaxe d'Everything : des fichiers seulement
    const ws = fold(q).split(/\s+/).filter(Boolean), seen = new Set();
    return apps.map((a) => {
      const n = fold(a.name), i = n.indexOf(ws[0]);
      return [!ws.every((w) => n.includes(w)) || /desinstall|uninstall/.test(n) ? 9 : i === 0 ? 0 : /[\s\-_.(]/.test(n[i - 1]) ? 1 : 2, a];
    }).filter(([s]) => s < 9).sort((x, y) => x[0] - y[0] || x[1].name.length - y[1].name.length)
      .map(([, a]) => a).filter((a) => !seen.has(a.name.toLowerCase()) && seen.add(a.name.toLowerCase())).slice(0, 5);
  }
  const INSTALL_ERR = {
    refus: 'Installation annulée : Windows n’a pas reçu l’autorisation.',
    signature: 'Le fichier téléchargé n’est pas signé par voidtools : rien n’a été installé.',
    réseau: 'Pas de connexion à voidtools.com.',
    introuvable: 'L’installeur d’Everything n’a pas été trouvé sur voidtools.com.',
  };

  // Panneau de recherche (widget Everything ; widget Recherche avec { apps: true } : apps du menu Démarrer en plus)
  function searchPanel(p, ctx, opts = {}) {
    const recent = () => ctx.store.get('everything.sort', 'name') === 'recent';
    const what = opts.apps ? 'Chercher une app ou un fichier…' : 'Chercher un fichier ou un dossier…';
    p.innerHTML = ctx.ui.head(Icons.get(opts.apps ? 'search' : 'fileSearch', 16), opts.apps ? 'Recherche' : 'Everything', '',
      `<div class="seg ev-sort" role="group" aria-label="Tri des fichiers"><button data-s="name">Nom</button><button data-s="recent">Récents</button></div>`)
      + `<div class="ev-field"><input class="input ev-in" spellcheck="false" autocomplete="off" placeholder="${what}" aria-label="${what.slice(0, -1)}"></div>
        <div class="ev-list" role="listbox"></div>
        <div class="ev-foot"><span class="muted small ev-count"></span><span class="ev-btns">${opts.apps ? '<button class="btn small ev-win">Recherche Windows</button>' : ''}<button class="btn small ev-all" hidden>Tout voir dans Everything</button></span></div>`;
    const $ = (s) => p.querySelector(s);
    const inp = $('.ev-in'), list = $('.ev-list'), count = $('.ev-count'), all = $('.ev-all');
    let items = [], sel = 0, seq = 0, timer = 0, retry = [], apps = [];
    const alive = () => p.isConnected;
    if (opts.apps) window.ay.searchApps().then((l) => { apps = l || []; if (alive() && inp.value.trim()) search(); }).catch(() => {});

    const sortBtns = () => p.querySelectorAll('[data-s]').forEach((b) => { const on = (b.dataset.s === 'recent') === recent(); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
    p.querySelectorAll('[data-s]').forEach((b) => (b.onclick = () => { ctx.store.set('everything.sort', b.dataset.s); sortBtns(); search(); inp.focus(); }));
    sortBtns();

    const note = (text, label, run) => ({ text, label, run });
    const hint = () => {
      items = []; all.hidden = true; count.textContent = '';
      list.innerHTML = `<div class="ev-msg"><p>${opts.apps ? 'Tape le nom d’une app ou d’un fichier : les fichiers viennent d’Everything, dès la première lettre.'
        : 'Tape un nom : Everything cherche dans tous tes disques dès la première lettre.'}</p>
        <div class="ev-ex">${EXAMPLES.map((x) => `<button class="ev-x" data-ex="${esc(x)}">${esc(x)}</button>`).join('')}</div></div>`;
      list.querySelectorAll('[data-ex]').forEach((b) => (b.onclick = () => { inp.value = b.dataset.ex; search(); inp.focus(); }));
    };
    const open = (x, reveal) => {
      if (!x) return;
      if (x.app) window.ay.launch(x.path);
      else if (reveal) window.ay.everythingReveal(x.path);
      else window.ay.open(x.path);
      ctx.closePanel();
    };
    const rows = () => list.querySelectorAll('.ev-r');
    const select = (i) => {
      sel = Math.max(0, Math.min(items.length - 1, i));
      rows().forEach((r, j) => r.setAttribute('aria-selected', j === sel));
      const r = rows()[sel];
      if (r) r.scrollIntoView({ block: 'nearest' });
    };
    const icon = (x, slot) => {
      const k = x.app ? x.path.toLowerCase() : iconKey(x);
      const same = (y) => y && (y.app ? y.path.toLowerCase() : iconKey(y)) === k;
      if (icons.get(k)) { slot.innerHTML = `<img src="${icons.get(k)}" alt="">`; return; }
      if (icons.has(k)) return;
      icons.set(k, '');
      window.ay.appIcon(x.path).then((u) => {
        if (!u) { icons.delete(k); return; }
        icons.set(k, u);
        rows().forEach((r, j) => { if (same(items[j])) r.querySelector('.ev-i').innerHTML = `<img src="${u}" alt="">`; });
      }).catch(() => icons.delete(k));
    };
    const row = (x, i, ws) => {
      const dir = x.app ? 'Application' : x.path.slice(0, Math.max(0, x.path.length - x.name.length - 1));
      return `<div class="ev-r" role="option" data-i="${i}" title="${esc(x.app ? x.name : x.path)}">
        <span class="ev-i">${Icons.get(x.app ? 'grid' : x.folder ? 'folder' : 'note', 16)}</span>
        <span class="ev-n"><b class="ellipsis">${mark(x.name, ws)}</b><small class="ellipsis">${esc(dir)}</small></span>
        ${x.app ? '' : `<span class="ev-m num"><small>${when(x.date)}</small><small>${x.folder || x.size < 0 ? '' : fmt.bytes(x.size, 1)}</small></span>
        <button class="icon-btn ev-dir" title="Ouvrir l'emplacement" aria-label="Ouvrir l'emplacement">${Icons.get('folder', 14)}</button>`}</div>`;
    };
    // apps trouvées, puis fichiers d'Everything ou un message à leur place (Everything fermé, absent…)
    const show = (q, hits, r, msg) => {
      const files = (r && r.items) || [], ws = words(q);
      items = [...hits.map((a) => ({ app: true, name: a.name, path: a.path })), ...files];
      const head = (t) => (hits.length ? `<div class="ev-h">${t}</div>` : '');
      list.innerHTML = (hits.length ? head('Applications') + items.slice(0, hits.length).map((x, i) => row(x, i, ws)).join('') : '')
        + (files.length ? head('Fichiers') + files.map((x, i) => row(x, hits.length + i, ws)).join('') : '')
        + (msg ? `<div class="ev-msg"><p>${esc(msg.text)}</p>${msg.label ? `<button class="btn small primary ev-act">${msg.label}</button>` : ''}</div>`
          : items.length ? '' : `<div class="ev-msg"><p>Rien ne correspond à « ${esc(q)} ».</p></div>`);
      if (msg && msg.label) $('.ev-act').onclick = msg.run;
      rows().forEach((el) => {
        const x = items[+el.dataset.i];
        el.onclick = (e) => open(x, e.ctrlKey);
        el.oncontextmenu = (e) => { e.preventDefault(); open(x, true); };
        const d = el.querySelector('.ev-dir');
        if (d) d.onclick = (e) => { e.stopPropagation(); open(x, true); };
        icon(x, el.querySelector('.ev-i'));
      });
      select(0);
      const n = r && r.total ? r.total.toLocaleString('fr-FR') : '';
      count.textContent = !n ? '' : r.total > files.length ? `${files.length} premiers fichiers sur ${n}` : `${n} fichier${r.total > 1 ? 's' : ''}`;
      all.hidden = !n;
    };
    const start = () => {
      window.ay.everythingStart();
      show(inp.value.trim(), [], null, note('Everything démarre…'));
      retry = [1500, 4000].map((ms) => setTimeout(() => { if (alive()) search(); }, ms));
    };
    async function install() {
      const q = inp.value.trim(), hits = findApps(apps, q);
      show(q, hits, null, note('Téléchargement et installation d’Everything (voidtools.com)… Windows va te demander l’autorisation.'));
      ctx.keepPanelOnBlur('everything-install', true); // la demande d'autorisation de Windows prend le focus
      const r = await window.ay.everythingInstall().catch(() => 'échec');
      ctx.keepPanelOnBlur('everything-install', false);
      if (!alive()) return;
      if (r !== 'ok') return show(q, hits, null, note(INSTALL_ERR[r] || 'L’installation d’Everything n’a pas abouti.', 'Réessayer', install));
      show(q, hits, null, note('Everything est installé. Il parcourt tes disques, ça prend quelques secondes.'));
      retry = [2000, 5000, 10000].map((ms) => setTimeout(() => { if (alive()) search(); }, ms));
    }
    async function search() {
      clearTimeout(timer); retry.forEach(clearTimeout); retry = [];
      const q = inp.value.trim(), id = ++seq;
      last[!!opts.apps] = inp.value;
      if (!q) { hint(); return; }
      const hits = findApps(apps, q);
      let r;
      try { r = await window.ay.everythingSearch(q, recent()); } catch { r = null; }
      if (id !== seq || !alive()) return; // une frappe plus récente a déjà sa réponse
      if (!r) show(q, hits, null, note('Everything ne répond pas. Réessaie dans un instant.', 'Réessayer', search));
      else if (r.busy) {
        show(q, hits, null, note('Everything prépare la liste de tes fichiers…'));
        retry = [setTimeout(() => { if (alive()) search(); }, 1500)];
      }
      else if (r.off && r.installed) show(q, hits, null, note('Everything n’est pas lancé : sans lui, pas de fichiers ici.', 'Lancer Everything', start));
      else if (r.off) {
        show(q, hits, null, note('Everything n’est pas installé. C’est un petit logiciel gratuit (voidtools) qui trouve n’importe quel fichier du PC en un instant.',
          'Installer Everything', install));
      } else show(q, hits, r);
    }

    inp.oninput = () => { clearTimeout(timer); timer = setTimeout(search, 90); };
    inp.onkeydown = (e) => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); select(sel + (e.key === 'ArrowDown' ? 1 : -1)); }
      else if (e.key === 'Enter') { e.preventDefault(); clearTimeout(timer); open(items[sel], e.ctrlKey); }
    };
    all.onclick = () => { window.ay.everythingShow(inp.value.trim()); ctx.closePanel(); };
    if (opts.apps) $('.ev-win').onclick = () => { window.ay.search(); ctx.closePanel(); };
    inp.value = last[!!opts.apps] || '';
    search();
    setTimeout(() => { inp.focus(); inp.select(); }, 60);
    return () => { clearTimeout(timer); retry.forEach(clearTimeout); ctx.keepPanelOnBlur('everything-install', false); };
  }
  AY.searchPanel = searchPanel;

  AY.register({
    id: 'everything', icon: 'fileSearch', name: 'Everything', category: 'Productivité', win: true, panelWidth: 420,
    tip: 'Chercher un fichier (Everything)',
    render(el) { el.innerHTML = Icons.get('fileSearch', 17); },
    panel: (p, ctx) => searchPanel(p, ctx),
  });

  const css = document.createElement('style');
  css.textContent = `
    .ev-sort button { padding: 4px 10px; font-size: 11.5px; }
    .ev-field { margin: 2px 14px 8px; }
    .ev-in { font-size: 14px; padding: 9px 12px; }
    .ev-list { max-height: 380px; overflow-y: auto; padding: 0 8px; }
    .ev-r { display: flex; align-items: center; gap: 10px; padding: 6px 8px; border-radius: var(--r-ctl); cursor: default; }
    .ev-r:hover, .ev-r[aria-selected="true"] { background: var(--hover); }
    .ev-i { width: 20px; height: 20px; flex: none; display: grid; place-items: center; color: var(--fg2); }
    .ev-i img { width: 20px; height: 20px; }
    .ev-n { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 1px; }
    .ev-n b { font-size: 12.5px; font-weight: 600; }
    .ev-n mark { background: none; color: inherit; font-weight: 800; text-decoration: underline 2px var(--accent); text-underline-offset: 2px; }
    .ev-n small { font-size: 11px; color: var(--fg3); }
    .ev-m { display: flex; flex-direction: column; align-items: flex-end; gap: 1px; flex: none; font-size: 11px; color: var(--fg2); }
    .ev-dir { width: 26px; height: 26px; flex: none; opacity: 0; }
    .ev-r:hover .ev-dir, .ev-r[aria-selected="true"] .ev-dir { opacity: 1; }
    .ev-msg { padding: 14px 10px 16px; display: flex; flex-direction: column; align-items: flex-start; gap: 10px; font-size: 12.5px; color: var(--fg2); }
    .ev-msg p { margin: 0; }
    .ev-ex { display: flex; flex-wrap: wrap; gap: 4px; }
    .ev-x { padding: 4px 8px; border-radius: var(--r-sm); background: var(--hover); font-size: 12px; color: var(--fg); }
    .ev-x:hover { background: var(--tile-hover); }
    .ev-h { padding: 8px 8px 3px; font-size: 11px; font-weight: 700; color: var(--fg3); }
    .ev-btns { display: flex; gap: 6px; }
    .ev-foot { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 8px 14px 12px; min-height: 20px; }
  `;
  document.head.appendChild(css);
})();
