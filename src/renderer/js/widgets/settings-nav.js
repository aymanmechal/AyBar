// Réglages : accueil par rubriques et recherche. widgets/settings.js dessine toutes ses sections ; ce module les range
// par rubrique (d'après leur titre) et n'en montre qu'une partie : l'accueil, une rubrique, ou ce qui répond à la recherche.
(() => {
  const GROUPS = [
    { id: 'look', icon: 'contrast', name: 'Apparence', sub: 'Mode, barres enregistrées, style, accent, clair / sombre', secs: ['Mode de la barre', 'Apparence'] },
    { id: 'dock', icon: 'desktop', name: 'Dock et écrans', sub: 'Masquage, plein écran, barre Windows, autres écrans', secs: ['Dock', 'Windows', 'Session', 'Écrans'] },
    { id: 'perf', icon: 'gamepad', name: 'Jeu et performances', sub: 'Économie d\'énergie, Boost', secs: ['Performances', 'Boost'] },
    { id: 'time', icon: 'calendar', name: 'Agenda, horloge et météo', sub: 'Rappels, calendriers, ville météo', secs: ['Horloge, agenda et météo', 'Calendriers'] },
    { id: 'widgets', icon: 'grid', name: 'Widgets', sub: 'Personnaliser la barre, réglages des widgets', secs: ['Widgets', 'Disques affichés'] },
    { id: 'acc', icon: 'userplus', name: 'Comptes et données', sub: 'Comptes Claude, exporter ou importer AyBar', secs: ['Comptes Claude', 'Mon compte AyBar'] },
    { id: 'ideas', icon: 'chat', name: 'Idées et bugs', sub: 'Proposer une idée ou signaler un bug à Ayman', secs: ['Proposer une idée', 'Signaler un bug', 'Suivre les envois'] },
    { id: 'help', icon: 'sparkles', name: 'Aide et à propos', sub: 'Dépannage, version, nouveautés', secs: ['Dépannage', 'À propos'] },
  ];
  let page = '', query = '', live = null; // live : actions du dernier rendu (Échap)
  const wired = new WeakSet();
  const fold = (s) => AY.fmt.fold(s);
  const words = () => fold(query).split(/[^a-z0-9]+/).filter(Boolean);
  // chaque mot tapé doit commencer un mot du texte : « son » trouve « Son (sortie) », pas « raison »
  const hit = (text) => { const t = ' ' + fold(text).replace(/[^a-z0-9]+/g, ' '); return words().every((w) => t.includes(' ' + w)); };

  // une ligne par widget : ouvre son panneau s'il est dans le dock, sinon le mode « Personnaliser la barre »
  const widgetRows = (list) => list.map((d) => {
    const there = !!document.querySelector('#dock .w-' + d.id);
    return `<div class="li click" tabindex="0" role="button" data-wopen="${d.id}"><span class="st-ic">${Icons.get(d.icon || 'grid', 15)}</span>
      <span class="li-l" style="flex:1">${AY.esc(d.name)}<small>${there ? (d.panel ? 'Ouvrir son panneau et ses réglages' : 'Dans ton dock') : 'Pas dans le dock : l\'ajouter'}</small></span>${Icons.get('chevR', 14)}</div>`;
  }).join('');

  function mount(p) {
    const head = p.querySelector('.ph'), title = head.querySelector('.ph-title'), ico = head.querySelector('.ph-ico');
    const secs = [...p.querySelectorAll(':scope > .sec')];
    for (const s of secs) {
      const h = s.querySelector('.sec-h');
      s.dataset.t = h ? h.firstChild.textContent.trim() : '';
      const g = GROUPS.find((x) => x.secs.includes(s.dataset.t));
      if (g) s.dataset.g = g.id;
    }
    // dans une rubrique, les sections suivent l'ordre de GROUPS
    for (const g of GROUPS) {
      const l = g.secs.map((t) => secs.find((s) => s.dataset.t === t)).filter(Boolean);
      l.slice(1).forEach((s, i) => l[i].after(s));
    }
    const quit = p.querySelector('[data-act=quit]').closest('.pad');
    const nav = document.createElement('div');
    nav.className = 'st-nav';
    nav.innerHTML = `<div class="st-find-row"><input class="input st-find" type="search" placeholder="Rechercher un réglage (plein écran, accent, Boost…)" aria-label="Rechercher un réglage" value="${AY.esc(query)}"></div>
      <div class="sec st-home"><div class="sec-b">${GROUPS.map((g) => `<div class="li click" tabindex="0" role="button" data-go="${g.id}"><span class="st-ic">${Icons.get(g.icon, 16)}</span>
        <span class="li-l" style="flex:1">${g.name}<small>${g.sub}</small></span>${Icons.get('chevR', 14)}</div>`).join('')}</div></div>
      <div class="sec st-wl" hidden><div class="sec-h"></div><div class="sec-b"></div></div>
      <p class="muted small st-none" hidden>Aucun réglage ne correspond. Essaie un autre mot.</p>`;
    head.after(nav);
    const find = nav.querySelector('.st-find'), home = nav.querySelector('.st-home'), wl = nav.querySelector('.st-wl'), none = nav.querySelector('.st-none');
    const back = document.createElement('button');
    back.className = 'icon-btn st-back'; back.title = 'Retour aux réglages'; back.innerHTML = Icons.get('chevL', 16);
    head.prepend(back);
    const baseTitle = title.innerHTML;

    const apply = () => {
      const searching = words().length > 0, g = GROUPS.find((x) => x.id === page);
      home.hidden = searching || !!g;
      find.parentElement.hidden = !!g;
      back.hidden = !g; if (ico) ico.hidden = !!g;
      title.innerHTML = g ? g.name : baseTitle;
      let seen = 0;
      for (const s of secs) {
        const rows = [...s.querySelectorAll(':scope > .sec-b > *')];
        if (searching) {
          const all = hit(s.dataset.t);
          let n = 0;
          rows.forEach((r) => { r.hidden = !(all || hit(s.dataset.t + ' ' + r.textContent)); if (!r.hidden) n++; });
          s.hidden = !n; seen += n;
        } else {
          rows.forEach((r) => (r.hidden = false));
          s.hidden = s.dataset.g ? s.dataset.g !== page : !!g; // « Mise à jour prête », « Nouvelle version » : sur l'accueil
        }
      }
      // widgets : ceux qui répondent à la recherche, ou ceux du dock dans la rubrique Widgets
      const reg = [...AY.registry.values()].filter((d) => d.id !== 'settings');
      const list = searching ? reg.filter((d) => hit(`${d.name} ${d.category} ${d.tip || ''} widget`))
        : page === 'widgets' ? reg.filter((d) => d.panel && document.querySelector('#dock .w-' + d.id)) : [];
      wl.hidden = !list.length;
      wl.querySelector('.sec-h').textContent = searching ? 'Widgets' : 'Réglages de tes widgets';
      wl.querySelector('.sec-b').innerHTML = widgetRows(list.slice(0, 8));
      wl.querySelectorAll('[data-wopen]').forEach((b) => {
        b.onclick = () => { const el = document.querySelector('#dock .w-' + b.dataset.wopen); if (el) AY.togglePanel(b.dataset.wopen, el); else AY.editDock(true); };
        b.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); b.click(); } };
      });
      if (page === 'widgets' && !searching) p.querySelector('.sec[data-t="Widgets"]').after(wl); // juste après « Personnaliser la barre »
      else quit.before(wl);
      none.hidden = !searching || seen + list.length > 0;
      quit.hidden = searching || !!g;
    };
    const go = (id) => { page = id; query = ''; find.value = ''; apply(); p.scrollTop = 0; if (!id) find.focus(); };
    nav.querySelectorAll('[data-go]').forEach((b) => (b.onclick = () => go(b.dataset.go)));
    back.onclick = () => go('');
    find.oninput = () => { query = find.value; apply(); };
    live = { find, clear: () => { query = find.value = ''; apply(); }, go };
    if (!wired.has(p)) {
      wired.add(p);
      p.addEventListener('keydown', (e) => {
        if (e.key !== 'Escape' || !live || !p.contains(live.find)) return;
        if (query) { e.stopPropagation(); live.clear(); } else if (page) { e.stopPropagation(); live.go(''); }
      });
    }
    apply();
  }

  AY.settingsNav = { mount, reset: () => { page = ''; query = ''; } };

  const css = document.createElement('style');
  css.textContent = `
    .sec[hidden], .sec-b > [hidden] { display: none; }
    .st-find-row { padding: 4px 14px 10px; }
    .st-find-row .input { width: 100%; }
    .st-ic { flex: none; width: 28px; height: 28px; display: grid; place-items: center; margin-right: 10px; border-radius: 8px; background: var(--row); color: var(--accent); }
    .st-home .li > svg:last-child, .st-wl .li > svg:last-child { flex: none; color: var(--fg3); }
    .st-back { margin: -4px 2px -4px -6px; }
    .st-none { padding: 6px 16px 14px; margin: 0; }
  `;
  document.head.appendChild(css);
})();
