// Widget Apps : panneau d'un dossier d'apps (grille façon Launchpad)
// nom modifiable, couleur, apps réorganisables par glisser ; tirer une app hors du panneau la remet dans le dock ;
// une app ouverte se ferme d'ici (croix au survol, clic droit)
(() => {
  const norm = (p) => (p || '').toLowerCase();
  const iconCache = new Map();
  const getIcon = (p) => {
    if (!iconCache.has(p)) iconCache.set(p, window.ay.appIcon(p).catch(() => null));
    return iconCache.get(p);
  };
  const FOLDER_COLORS = ['', '#0a84ff', '#5e5ce6', '#bf5af2', '#ff375f', '#ff453a', '#ff9f0a', '#ffd60a', '#30d158', '#64d2ff', '#8e8e93'];

  // s : état partagé par le widget Apps (id du dossier, ses apps avec leur clé de fenêtre, fenêtres ouvertes…)
  AY.folderPanel = (p, ctx, s) => {
    const f = (ctx.config.pins || []).find((x) => x.id === s.id && x.type === 'folder');
    if (!f) {
      // dossier tout juste créé : la config arrive dans un instant
      p.innerHTML = ctx.ui.head(Icons.get('folder', 16), 'Dossier');
      return ctx.bus.on('config', () => { if ((ctx.config.pins || []).some((x) => x.id === s.id)) ctx.refreshPanel(); });
    }
    const save = (patch) => window.ay.setConfig({ pins: (ctx.config.pins || []).map((x) => (x.id === f.id ? { ...x, ...patch } : x)) });
    const keys = new Map(s.apps.map((a) => [norm(a.path), a.key]));
    const winsOf = (a) => { const k = keys.get(norm(a.path)) || norm(a.path); return s.windows().filter((w) => s.winKey(w) === k); };
    const xTitle = (n) => (n > 1 ? `Fermer les ${n} fenêtres` : 'Fermer la fenêtre');
    p.innerHTML = `<div class="ph fd-head"><span class="fd-swatch" style="--fc:${f.color || 'var(--fg3)'}">${Icons.get('folder', 15)}</span><input class="fd-name" value="${ctx.esc(f.name)}" maxlength="30" spellcheck="false"><span class="ph-act"><button class="icon-btn" data-close title="Fermer">${Icons.get('x', 16)}</button></span></div>
      <div class="fd-colors">${FOLDER_COLORS.map((c) => `<button class="fd-c ${(f.color || '') === c ? 'on' : ''}" data-c="${c}" style="--c:${c || 'transparent'}" title="${c ? 'Couleur' : 'Aucune couleur'}">${c ? '' : Icons.get('x', 10)}</button>`).join('')}</div>
      <div class="fd-apps">${f.apps.map((a, i) => `<button class="fd-app" data-i="${i}"><img draggable="false"><span class="ellipsis">${ctx.esc(a.name)}</span><i class="fd-dot"></i><span class="fd-x">${Icons.get('x', 11)}</span></button>`).join('')}
        <button class="fd-app add" data-add><span class="fd-plus">${Icons.get('plus', 20)}</span><span>Ajouter</span></button></div>
      <div class="pf"><span>Glisse une app hors de la grille pour la remettre dans le dock</span></div>`;
    const grid = p.querySelector('.fd-apps');
    grid.style.position = 'relative'; // offsetLeft/Top des apps relatifs à la grille
    p.querySelectorAll('.fd-app[data-i]').forEach((b) => {
      const a = f.apps[+b.dataset.i];
      getIcon(a.path).then((u) => { if (u) b.querySelector('img').src = u; });
      b.addEventListener('click', (e) => {
        if (sup) return;
        const wins = winsOf(a);
        // croix : ferme toutes ses fenêtres, le panneau reste ouvert
        if (e.target.closest('.fd-x')) return close(b, wins);
        // ouverte : ramène ses fenêtres (Maj+clic : nouvelle fenêtre), comme une icône du dock
        if (wins.length && !e.shiftKey) window.ay.toggleApp(wins.map((w) => w.hwnd)); else s.launchApp(a.path, a);
        ctx.closePanel();
      });
      // clic droit : « Fermer » (une fenêtre au choix s'il y en a plusieurs) et « Fermer toutes les fenêtres »
      b.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        const wins = winsOf(a), acts = [];
        if (wins.length === 1) acts.push({ label: 'Fermer', run: () => close(b, wins) });
        else if (wins.length) {
          for (const w of wins) acts.push({ group: 'Fermer', label: w.title || a.name, run: () => close(b, [w]) });
          acts.push({ label: 'Fermer toutes les fenêtres', run: () => close(b, wins) });
        }
        window.ay.pinMenu(f.id, +b.dataset.i, AY.menuActs(acts));
      });
      b.addEventListener('pointerdown', (e) => { if (e.button === 0 && !e.target.closest('.fd-x')) dg = { b, x0: e.clientX, y0: e.clientY, on: false }; });
      b.addEventListener('pointermove', (e) => move(e, b));
      b.addEventListener('pointerup', (e) => up(e, b));
      b.addEventListener('pointercancel', (e) => up(e, b, true));
    });
    // glisser une app dans la grille
    let dg = null, sup = false;
    // lâchée sur la rangée du dock : épingle devant laquelle elle se range ('' : à la fin ; null : juste après le dossier)
    const dockSlot = (e) => {
      const row = ctx.panelAnchor && ctx.panelAnchor.parentElement; if (!row) return null;
      const r = row.getBoundingClientRect();
      if (e.clientY < r.top - 8 || e.clientY > r.bottom + 8) return null;
      const next = [...row.children].find((n) => n._it && n._it.pinned && n.getBoundingClientRect().left + n.getBoundingClientRect().width / 2 > e.clientX);
      return next ? next._it.lnk : '';
    };
    const cells = () => [...grid.querySelectorAll('.fd-app[data-i]')];
    function move(e, b) {
      if (!dg || dg.b !== b) return;
      if (!dg.on) {
        if (Math.hypot(e.clientX - dg.x0, e.clientY - dg.y0) < 5) return;
        dg.on = true; b.setPointerCapture(e.pointerId); b.classList.add('dragging'); document.body.classList.add('ay-drag');
        const r = b.getBoundingClientRect(); dg.ox = e.clientX - r.left; dg.oy = e.clientY - r.top;
        // copie de l'icône sous le curseur, hors du panneau : elle n'est jamais coupée par ses bords
        // (sous Windows, la souris traverse les pixels transparents de la fenêtre)
        dg.ghost = Object.assign(document.createElement('div'), { id: 'fd-ghost', innerHTML: b.querySelector('img').outerHTML });
        document.getElementById('root').appendChild(dg.ghost);
      }
      dg.ghost.style.transform = `translate(${e.clientX - 26}px, ${e.clientY - 26}px)`;
      // hors de la grille (vers le dock ou ailleurs) : l'app sortira du dossier
      const g = grid.getBoundingClientRect();
      const x = e.clientX - g.left, y = e.clientY - g.top;
      dg.out = x < -12 || y < -12 || x > g.width + 12 || y > g.height + 12;
      b.classList.toggle('out', dg.out);
      if (!dg.out) {
        // case visée en 2D : la plus proche du curseur, d'après sa place « au repos » (pas sa position animée : sinon l'ordre oscille)
        const all = cells();
        let best = b, bd = Infinity;
        for (const n of all) { const dd = Math.hypot(x - n.offsetLeft - n.offsetWidth / 2, y - n.offsetTop - n.offsetHeight / 2); if (dd < bd) { bd = dd; best = n; } }
        if (best !== b) {
          const bi = all.indexOf(b), ti = all.indexOf(best);
          const ref = bi < ti ? best.nextSibling : best;
          const before = new Map(all.map((n) => [n, n.getBoundingClientRect()]));
          grid.insertBefore(b, ref);
          try { b.setPointerCapture(e.pointerId); } catch {} // déplacer l'élément dans la page lui fait perdre la souris
          for (const [n, r0] of before) {
            if (n === b) continue;
            const r1 = n.getBoundingClientRect(); const dx = r0.left - r1.left, dy = r0.top - r1.top; if (!dx && !dy) continue;
            n.style.transition = 'none'; n.style.transform = `translate(${dx}px,${dy}px)`; n.getBoundingClientRect();
            n.style.transition = 'transform .22s var(--ease)'; n.style.transform = '';
          }
        }
      }
      dg.ghost.classList.toggle('out', dg.out);
    }
    function up(e, b, cancel) {
      if (!dg || dg.b !== b) return;
      const d = dg; dg = null;
      if (!d.on) return;
      sup = true; setTimeout(() => (sup = false), 0);
      document.body.classList.remove('ay-drag');
      b.classList.remove('dragging', 'out');
      if (d.ghost) { d.ghost.classList.add(d.out && !cancel ? 'drop' : 'back'); setTimeout(() => d.ghost.remove(), 180); }
      if (cancel) return ctx.refreshPanel();
      if (d.out) { b.classList.add('gone'); return window.ay.folderRemoveApp(f.id, +b.dataset.i, dockSlot(e)); }
      const order = cells().map((n) => +n.dataset.i);
      if (order.some((v, i) => v !== i)) save({ apps: order.map((i) => f.apps[i]) });
    }
    // point « ouverte » et croix, tenus à jour avec les fenêtres
    // « Noms des fenêtres » : le titre de sa fenêtre remplace le nom de l'app ouverte
    const sync = () => p.querySelectorAll('.fd-app[data-i]').forEach((b) => {
      const a = f.apps[+b.dataset.i], wins = winsOf(a), w = wins.find((x) => x.active) || wins[0];
      b.classList.toggle('run', wins.length > 0);
      b.querySelector('.fd-x').title = xTitle(wins.length);
      const t = ctx.config.appLabels && w && w.title ? w.title : a.name;
      b.querySelector('.ellipsis').textContent = t;
      b.title = t === a.name ? '' : `${a.name} · ${t}`;
    });
    const close = (b, wins) => { s.closeWindows(wins.map((w) => w.hwnd)); sync(); };
    sync();
    const offWins = s.onWindows(sync);
    p.querySelector('[data-add]').onclick = async () => {
      const l = await window.ay.pickApps();
      if (l.length) window.ay.folderAdd({ id: f.id, apps: l });
    };
    p.querySelectorAll('.fd-c').forEach((b) => (b.onclick = () => save({ color: b.dataset.c })));
    const name = p.querySelector('.fd-name');
    const commit = () => { const v = name.value.trim() || 'Dossier'; if (v !== f.name) save({ name: v }); };
    name.onchange = commit;
    // Entrée : on valide et on rend le focus au panneau (blur() ferait perdre le focus à toute la fenêtre)
    name.onkeydown = (e) => { if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (e.key === 'Escape') name.value = f.name; commit(); p.tabIndex = -1; p.focus({ preventScroll: true }); } };
    if (s.takeRename()) setTimeout(() => { name.focus(); name.select(); }, 60);
    const off = ctx.bus.on('config', () => {
      const nf = (ctx.config.pins || []).find((x) => x.id === f.id);
      if (!nf) return ctx.closePanel();
      if (JSON.stringify(nf) !== JSON.stringify(f) && document.activeElement !== name) ctx.refreshPanel();
    });
    return () => { off(); offWins(); };
  };

  const css = document.createElement('style');
  css.textContent = `
    /* panneau d'un dossier */
    .fd-head { gap: 8px; }
    #panel[data-panel="apps"]:focus, #panel:focus { outline: none; }
    .fd-swatch { width: 26px; height: 26px; border-radius: 8px; display: grid; place-items: center; flex: none; color: #fff; background: color-mix(in srgb, var(--fc) 80%, transparent); }
    .fd-name { flex: 1; min-width: 0; background: none; border: 0; outline: none; font-family: var(--font-num); font-size: 16px; font-weight: 700; padding: 3px 6px; border-radius: 7px; }
    .fd-name:hover { background: var(--row); }
    .fd-name:focus { background: var(--row); box-shadow: inset 0 0 0 1.5px var(--accent); }
    .fd-colors { display: flex; gap: 7px; padding: 0 14px 8px; }
    .fd-c { width: 18px; height: 18px; border-radius: 50%; background: var(--c); display: grid; place-items: center; color: var(--fg3); box-shadow: inset 0 0 0 1px rgba(128,128,128,.35); transition: transform .2s var(--spring); }
    .fd-c:hover { transform: scale(1.15); }
    .fd-c.on { box-shadow: 0 0 0 2px var(--panel), 0 0 0 3.5px var(--fg); }
    .fd-apps { display: grid; grid-template-columns: repeat(4, 1fr); gap: 4px; padding: 2px 10px 6px; }
    .fd-app { position: relative; display: flex; flex-direction: column; align-items: center; gap: 5px; padding: 10px 4px 9px; border-radius: 12px; font-size: 11px; color: var(--fg2); min-width: 0; transition: background .12s, opacity .2s; touch-action: none; }
    .fd-app:hover { background: var(--hover); color: var(--fg); }
    .fd-app img { width: 40px; height: 40px; object-fit: contain; pointer-events: none; }
    .fd-app span.ellipsis { max-width: 100%; }
    .fd-app .fd-dot { position: absolute; top: 50px; width: 4px; height: 4px; border-radius: 4px; background: var(--accent); opacity: 0; }
    .fd-app.run .fd-dot { opacity: 1; }
    .fd-app.dragging { background: none; opacity: .25; }
    .fd-app.out { opacity: 0; }
    #fd-ghost { position: absolute; left: 0; top: 0; z-index: 12; width: 52px; height: 52px; pointer-events: none; display: grid; place-items: center;
      border-radius: 14px; background: color-mix(in srgb, var(--panel) 70%, transparent); }
    #fd-ghost img { width: 46px; height: 46px; object-fit: contain; filter: drop-shadow(0 8px 14px rgba(0,0,0,.4)); transition: transform .2s var(--spring); }
    #fd-ghost.out img { transform: scale(.88); }
    #fd-ghost.drop, #fd-ghost.back { transition: opacity .16s; opacity: 0; }
    .fd-app.gone { opacity: 0; }
    .fd-plus { width: 40px; height: 40px; border-radius: 11px; border: 1.5px dashed var(--border); display: grid; place-items: center; }
    .fd-x { position: absolute; top: 4px; right: 6px; width: 18px; height: 18px; border-radius: 50%; display: grid; place-items: center; color: var(--fg2);
      background: var(--panel); box-shadow: 0 0 0 1px var(--border), 0 2px 6px rgba(0,0,0,.25); opacity: 0; pointer-events: none; transition: opacity .12s, background .12s, color .12s; }
    .fd-app.run:hover .fd-x { opacity: 1; pointer-events: auto; }
    .fd-x:hover { background: #e81123; color: #fff; }
  `;
  document.head.appendChild(css);
})();
