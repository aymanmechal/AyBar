// Widget Apps : dossiers d'apps, tuile dans le dock (CSS) et panneau (grille façon Launchpad)
// nom modifiable, couleur, apps et sous-dossiers réorganisables par glisser ; tirer une app hors de la grille la remet dans le dock ;
// une app ouverte se ferme d'ici (croix au survol, clic droit)
(() => {
  const norm = (p) => (p || '').toLowerCase();
  const iconCache = new Map();
  const getIcon = (p) => {
    if (!iconCache.has(p)) iconCache.set(p, window.ay.appIcon(p).catch(() => null));
    return iconCache.get(p);
  };
  const FOLDER_COLORS = ['', '#0a84ff', '#5e5ce6', '#bf5af2', '#ff375f', '#ff453a', '#ff9f0a', '#ffd60a', '#30d158', '#64d2ff', '#8e8e93'];

  const MAX_DEPTH = 3; // même limite que FOLDER_DEPTH (features/apps/pins.js)
  const HOLD_MS = 420;  // maintien d'une app sur une autre avant de créer un sous-dossier
  const isSub = (a) => a && a.type === 'folder';
  const flat = (l) => l.flatMap((a) => (isSub(a) || a.folder ? flat(a.apps || []) : [a]));
  // dossier `id` à toute profondeur, et le chemin qui y mène (dossier du dock d'abord)
  const findPath = (l, id, trail = []) => {
    for (const x of l) if (isSub(x)) { const t = [...trail, x]; if (x.id === id) return t; const r = findPath(x.apps || [], id, t); if (r) return r; }
    return null;
  };

  // s : état partagé par le widget Apps (id du dossier, ses apps avec leur clé de fenêtre, fenêtres ouvertes…)
  AY.folderPanel = (p, ctx, s) => {
    const trail = findPath(ctx.config.pins || [], s.id) || [];
    const f = trail[trail.length - 1], parent = trail[trail.length - 2];
    if (!f) {
      // dossier tout juste créé : la config arrive dans un instant
      p.innerHTML = ctx.ui.head(Icons.get('folder', 16), 'Dossier');
      return ctx.bus.on('config', () => { if (findPath(ctx.config.pins || [], s.id)) ctx.refreshPanel(); });
    }
    const save = (patch) => window.ay.folderUpdate({ id: f.id, ...patch });
    const keys = new Map(flat(s.apps).map((a) => [norm(a.path), a.key]));
    const keyOf = (a) => keys.get(norm(a.path)) || norm(a.path);
    const nm = (a) => s.nameOf(keyOf(a), a.name);
    const winsOf = (a) => (isSub(a) ? flat(a.apps).flatMap(winsOf) : s.windows().filter((w) => s.winKey(w) === keyOf(a)));
    const xTitle = (n) => (n > 1 ? `Fermer les ${n} fenêtres` : 'Fermer la fenêtre');
    const cell = (a, i) => (isSub(a)
      ? `<button class="fd-app fd-sub ${a.color ? 'tinted' : ''}" data-i="${i}" style="--fc:${a.color || 'var(--fg3)'}"><span class="fd-tile"><span class="fd-grid">${flat(a.apps).slice(0, 4).map(() => '<img draggable="false">').join('')}</span></span><span class="ellipsis">${ctx.esc(a.name)}</span><i class="fd-dot"></i></button>`
      : `<button class="fd-app" data-i="${i}"><img draggable="false"><span class="ellipsis">${ctx.esc(nm(a))}</span><i class="fd-dot"></i><span class="fd-x">${Icons.get('x', 11)}</span></button>`);
    p.innerHTML = `<div class="ph fd-head">${parent ? `<button class="icon-btn fd-back" title="Retour à « ${ctx.esc(parent.name)} »">${Icons.get('chevL', 16)}</button>` : ''}<span class="fd-swatch" style="--fc:${f.color || 'var(--fg3)'}">${Icons.get('folder', 15)}</span><input class="fd-name" value="${ctx.esc(f.name)}" maxlength="30" spellcheck="false"><span class="ph-act"><button class="icon-btn" data-close title="Fermer">${Icons.get('x', 16)}</button></span></div>
      <div class="fd-colors">${FOLDER_COLORS.map((c) => `<button class="fd-c ${(f.color || '') === c ? 'on' : ''}" data-c="${c}" style="--c:${c || 'transparent'}" title="${c ? 'Couleur' : 'Aucune couleur'}">${c ? '' : Icons.get('x', 10)}</button>`).join('')}</div>
      <div class="fd-apps">${f.apps.map(cell).join('')}
        <button class="fd-app add" data-add><span class="fd-plus">${Icons.get('plus', 20)}</span><span>Ajouter</span></button></div>
      <div class="pf"><span>${trail.length < MAX_DEPTH ? 'Maintiens une app sur une autre pour créer un dossier · ' : ''}Glisse hors de la grille pour remettre dans le dock</span></div>`;
    const grid = p.querySelector('.fd-apps');
    grid.style.position = 'relative'; // offsetLeft/Top des apps relatifs à la grille
    const back = p.querySelector('.fd-back');
    if (back) back.onclick = () => s.go(parent.id);
    p.querySelectorAll('.fd-app[data-i]').forEach((b) => {
      const a = f.apps[+b.dataset.i];
      const imgs = [...b.querySelectorAll('img')];
      (isSub(a) ? flat(a.apps).slice(0, 4) : [a]).forEach((x, k) => getIcon(x.path).then((u) => { if (u) imgs[k].src = u; }));
      b.addEventListener('click', (e) => {
        if (sup) return;
        if (isSub(a)) return s.go(a.id);
        const wins = winsOf(a);
        // croix : ferme toutes ses fenêtres, le panneau reste ouvert
        if (e.target.closest('.fd-x')) return close(b, wins);
        // ouverte : ramène ses fenêtres (Maj+clic : nouvelle fenêtre), comme une icône du dock
        if (wins.length && !e.shiftKey) window.ay.toggleApp(wins.map((w) => w.hwnd)); else s.launchApp(a.path, { name: nm(a) });
        ctx.closePanel();
      });
      // clic molette : ouvre l'app (ou ramène sa fenêtre) et le dossier reste ouvert, pour en lancer plusieurs ;
      // il se ferme quand la souris quitte le panneau
      b.addEventListener('mousedown', (e) => { if (e.button === 1) e.preventDefault(); }); // pas de défilement automatique
      b.addEventListener('auxclick', (e) => {
        if (e.button !== 1 || sup || isSub(a)) return;
        e.preventDefault();
        ctx.keepPanelOnBlur('folder-middle', true);
        p.addEventListener('mouseleave', () => { ctx.keepPanelOnBlur('folder-middle', false); if (!document.hasFocus()) ctx.closePanel(); }, { once: true });
        const wins = winsOf(a);
        if (wins.length) window.ay.raiseWindow(wins[0].hwnd); else s.launchApp(a.path, { name: nm(a) });
      });
      // clic droit : « Fermer » (une fenêtre au choix s'il y en a plusieurs) et « Fermer toutes les fenêtres »
      b.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        const wins = isSub(a) ? [] : winsOf(a), acts = [];
        if (wins.length === 1) acts.push({ label: 'Fermer', run: () => close(b, wins) });
        else if (wins.length) {
          for (const w of wins) acts.push({ group: 'Fermer', label: w.title || nm(a), run: () => close(b, [w]) });
          acts.push({ label: 'Fermer toutes les fenêtres', run: () => close(b, wins) });
        }
        if (!isSub(a)) acts.push(...(acts.length ? [{ sep: true }] : []), { label: 'Renommer…', run: () => s.rename({ key: keyOf(a), def: a.name, icon: imgs[0].src }) });
        window.ay.pinMenu(f.id, +b.dataset.i, AY.menuActs(acts));
      });
      b.addEventListener('pointerdown', (e) => { if (e.button === 0 && !e.target.closest('.fd-x')) dg = { b, x0: e.clientX, y0: e.clientY, on: false }; });
      b.addEventListener('pointermove', (e) => move(e, b));
      b.addEventListener('pointerup', (e) => up(e, b));
      b.addEventListener('pointercancel', (e) => up(e, b, true));
    });
    // glisser dans la grille : ranger, maintenir sur une app (nouveau dossier), lâcher sur un dossier (y entrer)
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
    const itemOf = (n) => f.apps[+n.dataset.i];
    function setMerge(n, mode) {
      if (dg.mergeOn === n && dg.mergeMode === mode) return;
      clearMerge();
      dg.mergeOn = n; dg.mergeMode = mode;
      n.classList.add(mode === 'into' ? 'drop-into' : 'merge-target');
    }
    function clearMerge() {
      clearTimeout(dg.holdT); dg.holdOn = null;
      if (dg.mergeOn) dg.mergeOn.classList.remove('drop-into', 'merge-target');
      dg.mergeOn = null; dg.mergeMode = null;
    }
    function move(e, b) {
      if (!dg || dg.b !== b) return;
      if (!dg.on) {
        if (Math.hypot(e.clientX - dg.x0, e.clientY - dg.y0) < 5) return;
        dg.on = true; b.setPointerCapture(e.pointerId); b.classList.add('dragging'); document.body.classList.add('ay-drag');
        // copie de l'icône sous le curseur, hors du panneau : elle n'est jamais coupée par ses bords
        // (sous Windows, la souris traverse les pixels transparents de la fenêtre)
        dg.ghost = Object.assign(document.createElement('div'), { id: 'fd-ghost', innerHTML: b.querySelector('.fd-tile, img').outerHTML });
        document.getElementById('root').appendChild(dg.ghost);
      }
      dg.ghost.style.transform = `translate(${e.clientX - 26}px, ${e.clientY - 26}px)`;
      const me = itemOf(b);
      // sur le bouton retour : l'app monte dans le dossier parent
      const br = back && !isSub(me) && back.getBoundingClientRect();
      dg.back = !!br && e.clientX >= br.left - 6 && e.clientX <= br.right + 6 && e.clientY >= br.top - 6 && e.clientY <= br.bottom + 6;
      if (back) back.classList.toggle('drop-into', dg.back);
      // hors de la grille (vers le dock ou ailleurs) : l'app sortira du dossier
      const g = grid.getBoundingClientRect();
      const x = e.clientX - g.left, y = e.clientY - g.top;
      dg.out = !dg.back && (x < -12 || y < -12 || x > g.width + 12 || y > g.height + 12);
      b.classList.toggle('out', dg.out);
      dg.ghost.classList.toggle('out', dg.out);
      if (dg.out || dg.back) return clearMerge();
      // case visée en 2D : la plus proche du curseur, d'après sa place « au repos » (pas sa position animée : sinon l'ordre oscille)
      const all = cells();
      let best = b, bd = Infinity;
      for (const n of all) { const dd = Math.hypot(x - n.offsetLeft - n.offsetWidth / 2, y - n.offsetTop - n.offsetHeight / 2); if (dd < bd) { bd = dd; best = n; } }
      if (best === b) return clearMerge();
      const r = (x - best.offsetLeft) / best.offsetWidth, inside = y >= best.offsetTop && y <= best.offsetTop + best.offsetHeight;
      const t = itemOf(best);
      // milieu d'une case : entrer dans un dossier, ou (après un maintien) créer un dossier avec l'app visée
      if (inside && r > 0.25 && r < 0.75 && !isSub(me) && (isSub(t) || trail.length < MAX_DEPTH)) {
        if (isSub(t)) setMerge(best, 'into');
        else if (dg.mergeOn !== best && dg.holdOn !== best) {
          clearMerge();
          dg.holdOn = best;
          dg.holdT = setTimeout(() => { if (dg && dg.holdOn === best) setMerge(best, 'merge'); }, HOLD_MS);
        }
        return;
      }
      clearMerge();
      const ref = r < 0.5 ? best : best.nextSibling;
      if (ref === b || b.nextSibling === ref) return;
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
    function up(e, b, cancel) {
      if (!dg || dg.b !== b) return;
      const d = dg;
      if (!d.on) { dg = null; return; }
      const merge = !cancel && d.mergeOn ? { n: d.mergeOn, mode: d.mergeMode } : null;
      clearMerge(); dg = null;
      sup = true; setTimeout(() => (sup = false), 0);
      document.body.classList.remove('ay-drag');
      b.classList.remove('dragging', 'out');
      if (back) back.classList.remove('drop-into');
      const gone = !cancel && (d.out || d.back || merge);
      if (d.ghost) { d.ghost.classList.add(gone ? 'drop' : 'back'); setTimeout(() => d.ghost.remove(), 180); }
      if (cancel) return ctx.refreshPanel();
      const me = itemOf(b);
      if (gone) b.classList.add('gone');
      if (d.back) return window.ay.folderAdd({ id: parent.id, apps: [me] });
      if (d.out) return window.ay.folderRemoveApp(f.id, +b.dataset.i, dockSlot(e));
      if (merge) {
        const t = itemOf(merge.n);
        if (merge.mode === 'into') { merge.n.classList.add('drop-done'); return window.ay.folderAdd({ id: t.id, apps: [me] }); }
        // nouveau sous-dossier à la place de l'app visée, les deux apps dans leur ordre de la grille
        const id = AY.uid(), all = cells();
        const pair = all.indexOf(b) < all.indexOf(merge.n) ? [me, t] : [t, me];
        return window.ay.folderAdd({ id, apps: pair, parent: f.id, at: t.path }).then((ok) => ok && s.go(id, true));
      }
      const order = cells().map((n) => +n.dataset.i);
      if (order.some((v, i) => v !== i)) save({ order });
    }
    // point « ouverte » et croix, tenus à jour avec les fenêtres
    // « Noms des fenêtres » : le titre de sa fenêtre remplace le nom de l'app ouverte
    const sync = () => p.querySelectorAll('.fd-app[data-i]').forEach((b) => {
      const a = f.apps[+b.dataset.i], wins = winsOf(a), w = wins.find((x) => x.active) || wins[0];
      b.classList.toggle('run', wins.length > 0);
      if (isSub(a)) return;
      b.querySelector('.fd-x').title = xTitle(wins.length);
      const n = nm(a), t = ctx.config.appLabels && w && w.title ? w.title : n;
      b.querySelector('.ellipsis').textContent = t;
      b.title = t === n ? '' : `${n} · ${t}`;
    });
    const close = (b, wins) => { s.closeWindows(wins.map((w) => w.hwnd)); sync(); };
    sync();
    const offWins = s.onWindows(sync);
    const names = JSON.stringify(ctx.config.appNames); // noms choisis (Renommer…) : le panneau se redessine s'ils changent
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
      const nt = findPath(ctx.config.pins || [], f.id);
      // dossier supprimé ou vidé : retour au dossier parent s'il existe encore
      if (!nt) return parent && findPath(ctx.config.pins || [], parent.id) ? s.go(parent.id) : ctx.closePanel();
      const nf = nt[nt.length - 1];
      if ((JSON.stringify(nf) !== JSON.stringify(f) || JSON.stringify(ctx.config.appNames) !== names) && document.activeElement !== name) ctx.refreshPanel();
    });
    return () => { off(); offWins(); clearTimeout(dg && dg.holdT); };
  };

  const css = document.createElement('style');
  css.textContent = `
    /* dossier d'apps : tuile teintée (couleur au choix) avec 4 mini-icônes, comme l'iPhone */
    .app.folder { --fc: var(--fg3); }
    .fd-tile { width: calc(var(--item-h) * .78); height: calc(var(--item-h) * .78); border-radius: calc(var(--item-h) * .22); display: grid; place-items: center;
      background: color-mix(in srgb, var(--fc) 16%, var(--tile)); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--fc) 30%, var(--tile-line)), inset 0 1px 0 rgba(255,255,255,.08);
      transition: transform .25s var(--spring), background .2s, box-shadow .2s; }
    .app.folder.tinted .fd-tile { background: linear-gradient(180deg, color-mix(in srgb, var(--fc) 48%, transparent), color-mix(in srgb, var(--fc) 30%, transparent)); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--fc) 60%, transparent), inset 0 1px 0 rgba(255,255,255,.18); }
    .app.folder:hover .fd-tile { transform: scale(1.05); }
    .app.folder.active { background: var(--hover); }
    .fd-grid { display: grid; grid-template-columns: 1fr 1fr; gap: calc(var(--item-h) * .045); width: 72%; height: 72%; }
    .fd-grid img, .fd-grid i { width: 100% !important; height: 100% !important; object-fit: contain; transform: none !important; }
    .fd-grid i { border-radius: 3px; background: var(--hover); }
    /* glisser une app sur un dossier / maintenir sur une autre app */
    .app.drop-into .fd-tile { transform: scale(1.22); box-shadow: inset 0 0 0 2px var(--accent), 0 0 0 4px color-mix(in srgb, var(--accent) 25%, transparent); }
    .app.merge-target { z-index: 1; }
    .app.merge-target .app-ic { transform: scale(.82); transition: transform .2s var(--ease); }
    .app.merge-target::before { content: ''; position: absolute; inset: 1px; border-radius: calc(var(--item-h) * .26); background: color-mix(in srgb, var(--accent) 22%, var(--tile)); box-shadow: inset 0 0 0 2px var(--accent); animation: ay-merge .3s var(--spring); z-index: -1; }
    @keyframes ay-merge { from { transform: scale(.6); opacity: 0; } }
    .app.dragging.merging img { transform: scale(.8) !important; opacity: .85; }
    .app.folder.drop-done .fd-tile { animation: ay-bounce .6s cubic-bezier(.3,.7,.4,1) 1; }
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
    /* sous-dossier dans la grille, cases visées en glissant */
    .fd-app .fd-tile { width: 40px; height: 40px; border-radius: 11px; flex: none; }
    .fd-sub.tinted .fd-tile { background: linear-gradient(180deg, color-mix(in srgb, var(--fc) 48%, transparent), color-mix(in srgb, var(--fc) 30%, transparent)); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--fc) 60%, transparent); }
    .fd-sub .fd-grid img { width: 100%; height: 100%; }
    .fd-app.drop-into .fd-tile { transform: scale(1.15); box-shadow: inset 0 0 0 2px var(--accent), 0 0 0 4px color-mix(in srgb, var(--accent) 25%, transparent); }
    .fd-app.merge-target { background: color-mix(in srgb, var(--accent) 22%, transparent); box-shadow: inset 0 0 0 2px var(--accent); }
    .fd-app.merge-target img { transform: scale(.86); transition: transform .2s var(--ease); }
    .fd-app.drop-done .fd-tile { animation: ay-bounce .6s cubic-bezier(.3,.7,.4,1) 1; }
    .fd-back.drop-into { background: color-mix(in srgb, var(--accent) 25%, transparent); color: var(--fg); box-shadow: inset 0 0 0 1.5px var(--accent); }
    #fd-ghost .fd-tile { width: 46px; height: 46px; border-radius: 13px; }
    .fd-plus { width: 40px; height: 40px; border-radius: 11px; border: 1.5px dashed var(--border); display: grid; place-items: center; }
    .fd-x { position: absolute; top: 4px; right: 6px; width: 18px; height: 18px; border-radius: 50%; display: grid; place-items: center; color: var(--fg2);
      background: var(--panel); box-shadow: 0 0 0 1px var(--border), 0 2px 6px rgba(0,0,0,.25); opacity: 0; pointer-events: none; transition: opacity .12s, background .12s, color .12s; }
    .fd-app.run:hover .fd-x { opacity: 1; pointer-events: auto; }
    .fd-x:hover { background: #e81123; color: #fff; }
  `;
  document.head.appendChild(css);
})();
