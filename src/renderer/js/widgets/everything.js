// Everything (voidtools) : chercher n'importe quel fichier ou dossier du PC depuis le dock, dès la première lettre.

// Everything doit être installé et lancé : AyBar l'interroge (features/system/everything.js) sans rien indexer lui-même.

// Entrée ou clic : ouvrir ; Ctrl+Entrée, Ctrl+clic ou bouton dossier : ouvrir l'emplacement.

(() => {

  const { esc, fmt } = AY;

  const EXAMPLES = ['facture ext:pdf', '*.mp4', 'folder:photos'];

  const icons = new Map(); // par extension ; exe, lnk, ico et url : par fichier (chacun a la sienne) ; dossiers : une seule

  const iconKey = (x) => (x.folder ? ':dossier' : /\.(exe|lnk|ico|url)$/i.test(x.name) ? x.path.toLowerCase() : (/\.[^.]+$/.exec(x.name) || [':fichier'])[0].toLowerCase());

  let last = ''; // texte cherché, retrouvé à la prochaine ouverture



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



  AY.register({

    id: 'everything', icon: 'fileSearch', name: 'Everything', category: 'Productivité', win: true, panelWidth: 420,

    tip: 'Chercher un fichier (Everything)',

    render(el) { el.innerHTML = Icons.get('fileSearch', 17); },

    panel(p, ctx) {

      const recent = () => ctx.store.get('everything.sort', 'name') === 'recent';

      p.innerHTML = ctx.ui.head(Icons.get('fileSearch', 16), 'Everything', '',

        `<div class="seg ev-sort" role="group" aria-label="Tri"><button data-s="name">Nom</button><button data-s="recent">Récents</button></div>`)

        + `<div class="ev-field"><input class="input ev-in" spellcheck="false" autocomplete="off" placeholder="Chercher un fichier ou un dossier…" aria-label="Chercher un fichier ou un dossier"></div>

          <div class="ev-list" role="listbox"></div>

          <div class="ev-foot"><span class="muted small ev-count"></span><button class="btn small ev-all" hidden>Tout voir dans Everything</button></div>`;

      const $ = (s) => p.querySelector(s);

      const inp = $('.ev-in'), list = $('.ev-list'), count = $('.ev-count'), all = $('.ev-all');

      let items = [], sel = 0, seq = 0, timer = 0, retry = [];

      const alive = () => p.isConnected;



      const sortBtns = () => p.querySelectorAll('[data-s]').forEach((b) => { const on = (b.dataset.s === 'recent') === recent(); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });

      p.querySelectorAll('[data-s]').forEach((b) => (b.onclick = () => { ctx.store.set('everything.sort', b.dataset.s); sortBtns(); search(); inp.focus(); }));

      sortBtns();



      const message = (html, btn) => {

        items = []; all.hidden = true; count.textContent = '';

        list.innerHTML = `<div class="ev-msg">${html}${btn ? `<button class="btn small primary ev-act">${btn.label}</button>` : ''}</div>`;

        if (btn) $('.ev-act').onclick = btn.run;

      };

      const hint = () => {

        message(`<p>Tape un nom : Everything cherche dans tous tes disques dès la première lettre.</p>

          <div class="ev-ex">${EXAMPLES.map((x) => `<button class="ev-x" data-ex="${esc(x)}">${esc(x)}</button>`).join('')}</div>`);

        list.querySelectorAll('[data-ex]').forEach((b) => (b.onclick = () => { inp.value = b.dataset.ex; search(); inp.focus(); }));

      };

      const open = (x, reveal) => {

        if (!x) return;

        if (reveal) window.ay.everythingReveal(x.path); else window.ay.open(x.path);

        ctx.closePanel();

      };

      const select = (i) => {

        sel = Math.max(0, Math.min(items.length - 1, i));

        list.querySelectorAll('.ev-r').forEach((r, j) => r.setAttribute('aria-selected', j === sel));

        const r = list.children[sel];

        if (r) r.scrollIntoView({ block: 'nearest' });

      };

      const icon = (x, slot) => {

        const k = iconKey(x);

        if (icons.get(k)) { slot.innerHTML = `<img src="${icons.get(k)}" alt="">`; return; }

        if (icons.has(k)) return;

        icons.set(k, '');

        window.ay.appIcon(x.path).then((u) => {

          if (!u) { icons.delete(k); return; }

          icons.set(k, u);

          list.querySelectorAll('.ev-r').forEach((r, j) => { if (items[j] && iconKey(items[j]) === k) r.querySelector('.ev-i').innerHTML = `<img src="${u}" alt="">`; });

        }).catch(() => icons.delete(k));

      };

      const draw = (r, q) => {

        items = r.items;

        const ws = words(q);

        list.innerHTML = items.map((x, i) => {

          const dir = x.path.slice(0, Math.max(0, x.path.length - x.name.length - 1));

          return `<div class="ev-r" role="option" data-i="${i}" title="${esc(x.path)}">

            <span class="ev-i">${Icons.get(x.folder ? 'folder' : 'note', 16)}</span>

            <span class="ev-n"><b class="ellipsis">${mark(x.name, ws)}</b><small class="ellipsis">${esc(dir)}</small></span>

            <span class="ev-m num"><small>${when(x.date)}</small><small>${x.folder || x.size < 0 ? '' : fmt.bytes(x.size, 1)}</small></span>

            <button class="icon-btn ev-dir" title="Ouvrir l'emplacement" aria-label="Ouvrir l'emplacement">${Icons.get('folder', 14)}</button></div>`;

        }).join('') || `<div class="ev-msg"><p>Aucun fichier ne correspond à « ${esc(q)} ».</p></div>`;

        list.querySelectorAll('.ev-r').forEach((row) => {

          const x = items[+row.dataset.i];

          row.onclick = (e) => open(x, e.ctrlKey);

          row.oncontextmenu = (e) => { e.preventDefault(); open(x, true); };

          row.querySelector('.ev-dir').onclick = (e) => { e.stopPropagation(); open(x, true); };

          icon(x, row.querySelector('.ev-i'));

        });

        select(0);

        const n = r.total.toLocaleString('fr-FR');

        count.textContent = !r.total ? '' : r.total > items.length ? `${items.length} premiers sur ${n}` : `${n} résultat${r.total > 1 ? 's' : ''}`;

        all.hidden = !r.total;

      };

      async function search() {

        clearTimeout(timer); retry.forEach(clearTimeout); retry = [];

        const q = inp.value.trim(), id = ++seq;

        last = inp.value;

        if (!q) { hint(); return; }

        let r;

        try { r = await window.ay.everythingSearch(q, recent()); } catch { r = null; }

        if (id !== seq || !alive()) return; // une frappe plus récente a déjà sa réponse

        if (!r) message('<p>Everything ne répond pas. Réessaie dans un instant.</p>', { label: 'Réessayer', run: search });

        else if (r.off && r.installed) {

          message('<p>Everything n’est pas lancé.</p>', { label: 'Lancer Everything', run: () => {

            window.ay.everythingStart();

            message('<p>Everything démarre…</p>');

            retry = [1500, 4000].map((ms) => setTimeout(() => { if (alive()) search(); }, ms));

          } });

        } else if (r.off) {

          message('<p>Everything n’est pas installé. C’est un petit logiciel gratuit qui trouve n’importe quel fichier du PC en un instant.</p>',

            { label: 'Télécharger Everything', run: () => { window.ay.open('https://www.voidtools.com/fr-fr/'); ctx.closePanel(); } });

        } else draw(r, q);

      }



      inp.oninput = () => { clearTimeout(timer); timer = setTimeout(search, 90); };

      inp.onkeydown = (e) => {

        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); select(sel + (e.key === 'ArrowDown' ? 1 : -1)); }

        else if (e.key === 'Enter') { e.preventDefault(); clearTimeout(timer); open(items[sel], e.ctrlKey); }

      };

      all.onclick = () => { window.ay.everythingShow(inp.value.trim()); ctx.closePanel(); };

      inp.value = last;

      search();

      setTimeout(() => { inp.focus(); inp.select(); }, 60);

      return () => { clearTimeout(timer); retry.forEach(clearTimeout); };

    },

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

    .ev-foot { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 8px 14px 12px; min-height: 20px; }

  `;

  document.head.appendChild(css);

})();

