// Personnaliser la barre (comme l'écran d'accueil de l'iPhone / la barre de menus du Mac).
(() => {
  const K = AY._;
  const { $, h, esc, listOf, widgetsOf, SCREEN_KEY } = K;
  let badgeRaf = 0;
  // • clic droit sur le dock > « Personnaliser la barre… » (ou Réglages) : les widgets frémissent
  // • glisser un widget : le déplace ; le tirer hors du dock : le retire ; pastille « − » : le retire
  // • galerie au-dessus du dock : cliquer ou glisser un widget dans le dock pour l'ajouter
  // • Alt + glisser : déplace un widget à tout moment, sans passer par ce mode
  const LOCKED = new Set(['settings']);   // toujours présent (accès aux réglages)
  const MULTI = new Set(['sep', 'space']); // peut être ajouté plusieurs fois
  const dockIds = () => [...$('#dock').children].filter((n) => n.dataset.id).map((n) => n.dataset.id);
  let tray, badges, screens = [], tab = 'widgets', find = '';
  // ordre des catégories dans la galerie (une catégorie inconnue va à la fin)
  const CATS = ['Barre', 'Son et musique', 'Écran', 'Productivité', 'Météo & heure', 'PC et réseau', 'IA', 'Apps', 'Sport'];
  const rank = (c) => (CATS.includes(c) ? CATS.indexOf(c) : CATS.length);

  function saveWidgets(list) {
    if (!list.includes('settings') && widgetsOf(K.config).includes('settings')) list.push('settings');
    if (list.join(',') === widgetsOf(K.config).join(',')) return;
    K.saveList('widgets', list);
  }
  // Barre d'un autre écran (onglet Barres) : la liste de cet écran est remplacée par celle de l'autre écran (Annuler pendant 5 s)
  const screenLabel = (s) => [s.name, s.where, s.size].filter(Boolean).join(' · ');
  function copyBar(key) {
    const s = screens.find((x) => x.key === key); if (!s) return;
    const before = [...widgetsOf(K.config)];
    saveWidgets([...listOf(K.config, key)]);
    AY.undo(tray, `Barre de ${s.name} mise sur cet écran`, () => saveWidgets(before));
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

  // t : onglet à montrer ('widgets', 'bars' ou 'look')
  function setEdit(on, t) {
    on = !!on;
    if (on && t) { if (K.editing) return showTab(t); tab = t; }
    if (on === K.editing) return;
    K.editing = on;
    document.body.classList.toggle('ay-edit', on);
    if (on) {
      K.closePanel(); K.hideTip();
      window.ay.setFocusable(true); window.ay.panelState(true);
      renderTray(); tray.hidden = false; void tray.offsetWidth; tray.classList.add('show');
      window.ay.screens().then((l) => { screens = K.screens = l; if (K.editing) renderTray(); }).catch(() => {});
      const loop = () => { placeBadges(); badgeRaf = requestAnimationFrame(loop); }; loop();
    } else {
      tray.classList.remove('show'); K.resetBars(); find = ''; tab = 'widgets';
      setTimeout(() => { if (!K.editing) tray.hidden = true; }, 220);
      cancelAnimationFrame(badgeRaf); badges.innerHTML = '';
      $('#dock').querySelectorAll('.w.fresh').forEach((n) => n.classList.remove('fresh'));
      window.ay.setFocusable(false); window.ay.panelState(false);
    }
    K.updatePointer();
  }

  // pastilles « − » posées sur le coin de chaque widget (calque à part : les widgets réécrivent leur contenu)
  function placeBadges() {
    const ws = [...$('#dock').children].filter((n) => n.dataset.id);
    const seen = new Set();
    ws.forEach((w, i) => {
      if (LOCKED.has(w.dataset.id)) return;
      const k = [...K.mounted.entries()].find(([, m]) => m.el === w); if (!k) return;
      seen.add(k[0]);
      let b = badges.querySelector(`[data-k="${k[0]}"]`);
      if (!b) {
        b = h(`<button class="w-rm interactive" data-k="${k[0]}" title="Retirer">${Icons.get('minus', 10)}</button>`);
        b.addEventListener('click', (e) => {
          e.stopPropagation();
          const m = K.mounted.get(b.dataset.k); if (!m) return;
          const idx = [...$('#dock').children].filter((n) => n.dataset.id).indexOf(m.el);
          if (idx >= 0) removeWidget(idx);
        });
        badges.appendChild(b);
      }
      const r = w.getBoundingClientRect();
      b.style.transform = `translate(${Math.round(r.left - 6)}px, ${Math.round(r.top - 6)}px)`;
      b.classList.toggle('hide', !!(K.wdrag && K.wdrag.el === w && K.wdrag.on) || r.width === 0); // widget vide (ex. Média sans lecture) : pas de pastille perdue dans le coin
    });
    badges.querySelectorAll('.w-rm').forEach((b) => { if (!seen.has(b.dataset.k)) b.remove(); });
  }

  // onglets du panneau : widgets à ajouter, barres (enregistrées, autres écrans, selon la situation), apparence
  const TABS = [['widgets', 'Widgets'], ['bars', 'Barres'], ['look', 'Apparence']];
  function renderTray() {
    const active = new Set(dockIds());
    const all = [...K.registry.values()].filter((d) => d.id !== 'settings' && (MULTI.has(d.id) || !active.has(d.id)));
    const cats = {};
    for (const d of all) (cats[d.category || 'Autres'] = cats[d.category || 'Autres'] || []).push(d);
    const c = K.config;
    const seg = (key, opts) => `<div class="seg">${opts.map(([v, l]) => `<button data-k="${key}" data-v="${v}" class="${String(c[key]) === String(v) ? 'on' : ''}">${l}</button>`).join('')}</div>`;
    const row = (label, ctl, cls = '') => `<div class="et-row ${cls}"><span>${label}</span>${ctl}</div>`;
    const me = screens.find((s) => s.mine), fb = K.fsPreview && K.fsBarOf(c);
    const where = [SCREEN_KEY ? (me ? screenLabel(me) : 'Cet écran') : 'Écran principal',
      !SCREEN_KEY && c.profile && c.profile !== 'global' ? `mode ${{ dev: 'Dev', jeu: 'Jeu' }[c.profile] || c.profile}` : ''].filter(Boolean).join(' · ');
    const refocusFind = document.activeElement && document.activeElement.classList.contains('et-find');
    const refocusTab = document.activeElement && document.activeElement.closest('#edit-tray .et-tabs') ? tab : '';
    const undoBar = tray.querySelector('.undo-bar'); // la barre « Annuler » survit au nouveau rendu (la copie change la liste)
    tray.innerHTML = `<div class="et-head"><div><b>Personnaliser la barre</b><small class="ellipsis">${esc(where)}</small></div>
        <div class="seg et-tabs" role="tablist">${TABS.map(([v, l]) => `<button role="tab" data-tab="${v}" aria-selected="${tab === v}" class="${tab === v ? 'on' : ''}">${l}</button>`).join('')}</div>
        <button class="btn et-done">Terminé</button></div>
      ${fb ? `<div class="et-fsbar" role="status"><span>Tu modifies <b>${esc(fb.title)}</b>, la barre de cet écran pendant un plein écran.</span><button class="btn small et-fsback">Revenir à la barre habituelle</button></div>` : ''}
      <div class="et-pane" data-pane="widgets"${tab === 'widgets' ? '' : ' hidden'}>
        <p class="et-hint">Clique sur un widget ou glisse-le dans la barre. Dans la barre : glisse pour déplacer, « − » pour retirer.</p>
        <div class="et-find-row"><input class="input et-find" type="search" placeholder="Rechercher un widget (son, météo, CPU…)" aria-label="Rechercher un widget" value="${esc(find)}"></div>
        <div class="et-gal">${all.length ? Object.entries(cats).sort(([a], [b]) => rank(a) - rank(b)).map(([cat, l]) => `<div class="et-cat" data-cat="${esc(cat)}">${esc(cat)}</div>` + l.map((d) => `<button class="et-w" data-add="${d.id}" data-cat="${esc(cat)}" data-find="${esc(AY.fmt.fold([d.name, cat, d.tip, d.id].join(' ')))}" title="${esc(d.name)}"><span class="et-ic">${K.wIcon(d.id, 18)}</span><span class="ellipsis">${esc(d.name)}</span></button>`).join('')).join('') + '<p class="muted small et-none" hidden>Aucun widget ne correspond.</p>' : '<p class="muted small">Tous les widgets sont déjà dans la barre.</p>'}</div>
      </div>
      <div class="et-pane et-bars" id="et-bars" data-pane="bars" role="group" aria-label="Barres"${tab === 'bars' ? '' : ' hidden'}></div>
      <div class="et-pane et-look" data-pane="look"${tab === 'look' ? '' : ' hidden'}>
        ${row('Taille', seg('size', [['small', 'S'], ['medium', 'M'], ['large', 'L']]))}${row('Position', seg('position', [['bottom', 'En bas'], ['top', 'En haut']]))}
        ${row('Forme', seg('layout', AY.LAYOUTS))}${row('Clair / sombre', seg('mode', [['auto', 'Auto'], ['light', 'Clair'], ['dark', 'Sombre'], [c.mode === 'sun' ? 'sun' : 'hours', 'Jour / nuit']]))}
        ${row('Style', seg('style', AY.STYLES), 'col')}
        <p class="et-hint">Couleur d'accent, noms des fenêtres et le reste : Réglages → Apparence.</p>
      </div>`;
    tray.querySelector('.et-done').onclick = () => setEdit(false);
    if (undoBar) tray.appendChild(undoBar);
    tray.querySelectorAll('[data-tab]').forEach((b) => (b.onclick = () => showTab(b.dataset.tab)));
    if (refocusTab) tray.querySelector(`[data-tab="${refocusTab}"]`).focus();
    const back = tray.querySelector('.et-fsback');
    if (back) back.onclick = () => K.fsPreviewSet(false);
    if (tab === 'bars') K.renderBars();
    tray.querySelectorAll('.et-look [data-k]').forEach((b) => (b.onclick = () => window.ay.setConfig({ [b.dataset.k]: b.dataset.v })));
    // recherche : chaque mot doit se trouver dans le nom, la catégorie ou la bulle du widget
    const findIn = tray.querySelector('.et-find');
    const filter = () => {
      const words = AY.fmt.fold(find).split(/\s+/).filter(Boolean), seen = new Set();
      tray.querySelectorAll('.et-w').forEach((b) => { const ok = words.every((w) => b.dataset.find.includes(w)); b.hidden = !ok; if (ok) seen.add(b.dataset.cat); });
      tray.querySelectorAll('.et-cat').forEach((n) => (n.hidden = !seen.has(n.dataset.cat)));
      const none = tray.querySelector('.et-none'); if (none) none.hidden = seen.size > 0;
    };
    findIn.oninput = () => { find = findIn.value; filter(); };
    findIn.addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && find) { ev.stopPropagation(); find = findIn.value = ''; filter(); } });
    filter();
    if (refocusFind) findIn.focus();
    tray.querySelectorAll('[data-add]').forEach((b) => b.addEventListener('pointerdown', (e) => { if (e.button === 0) { e.preventDefault(); K.wadd = { id: b.dataset.add, src: b, x0: e.clientX, y0: e.clientY, on: false }; } }));
    // au clavier (Entrée, Espace) : ajout direct
    tray.querySelectorAll('[data-add]').forEach((b) => (b.onclick = (e) => { if (e.detail === 0) addWidget(b.dataset.add); }));
  }
  function showTab(t) {
    if (!TABS.some(([v]) => v === t)) return;
    tab = t;
    tray.querySelectorAll('[data-tab]').forEach((b) => { const on = b.dataset.tab === t; b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); });
    tray.querySelectorAll('[data-pane]').forEach((p) => (p.hidden = p.dataset.pane !== t));
    if (t === 'bars') K.renderBars();
  }

  function flipDock(move) {
    const dock = $('#dock');
    const before = new Map([...dock.children].map((n) => [n, n.getBoundingClientRect().left]));
    move();
    K.layoutMax(); // barre pleine largeur : les groupes (gauche / milieu / droite) se recalculent en direct
    for (const [n, x] of before) {
      if (K.wdrag && n === K.wdrag.el) continue;
      const d = x - n.getBoundingClientRect().left; if (Math.abs(d) < 0.5) continue;
      const z = parseFloat(dock.style.zoom) || 1;
      n.style.transition = 'none'; n.style.transform = `translateX(${d / z}px)`;
      n.getBoundingClientRect();
      n.style.transition = 'transform .26s var(--ease)'; n.style.transform = '';
      setTimeout(() => { if (!K.wdrag || K.wdrag.el !== n) n.style.transition = ''; }, 280);
    }
  }

  // Actions du menu du clic droit : gardées ici, le processus principal renvoie le numéro choisi (dock:cmd « act »)
  AY.menuActs = (acts) => {
    K.menuActs = acts;
    return acts.map((a) => ({ label: a.label, checked: a.checked, enabled: a.enabled, sep: a.sep, group: a.group }));
  };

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
      const strong = K.editing || e.altKey;
      if (strong) { e.preventDefault(); e.stopPropagation(); }
      else if (w.dataset.id === 'apps' || e.target.closest('input, textarea, select, [data-nodrag]')) return; // les apps ont leur propre glisser
      K.wdrag = { el: w, x0: e.clientX, y0: e.clientY, on: false, pid: e.pointerId, strong };
    }, true);
    // en mode personnalisation, les widgets ne réagissent pas aux clics
    for (const ev of ['click', 'auxclick', 'dblclick']) dock.addEventListener(ev, (e) => { if (K.editing || K.wsup) { e.preventDefault(); e.stopPropagation(); } }, true);
    dock.addEventListener('contextmenu', (e) => { if (K.editing) { e.preventDefault(); e.stopPropagation(); } }, true);

    document.addEventListener('pointermove', (e) => {
      if (K.wdrag) dragWidget(e);
      else if (K.wadd) dragNew(e);
    });
    const end = (e, cancel) => { if (K.wdrag) dropWidget(cancel); else if (K.wadd) dropNew(cancel); };
    document.addEventListener('pointerup', (e) => end(e, false));
    document.addEventListener('pointercancel', (e) => end(e, true));

    // clic droit sur le dock (fond ou widget qui n'a pas son propre menu)
    document.addEventListener('contextmenu', (e) => {
      if (e.defaultPrevented || !e.target.closest('#dock, #dock-bar, #dock-hide') || K.editing) return;
      e.preventDefault(); K.hideTip();
      const w = e.target.closest('#dock > .w');
      const id = w && w.dataset.id;
      const index = w ? [...dock.children].filter((n) => n.dataset.id).indexOf(w) : -1;
      // actions propres au widget, en haut du menu : « Ouvrir » (panneau) puis celles du widget (ex. Média : suivant, source)
      const def = id && K.registry.get(id);
      K.menuActs = [];
      if (def && def.panel && !def.panelManual && !w.classList.contains('none')) K.menuActs.push({ label: `Ouvrir « ${def.name || id} »`, run: () => K.togglePanel(id, w, true) });
      if (def && def.actions) try { K.menuActs.push(...def.actions(w)); } catch (err) { console.error('actions', id, err); }
      K.barActs = K.barMenuActs();
      window.ay.dockMenu({ id, index, name: id ? (def || {}).name || id : '', removable: !!id && !LOCKED.has(id),
        tile: K.iconable(w), iconOnly: !!id && K.iconsOf(K.config).includes(id), folded: K.autoFolded(w), acts: AY.menuActs(K.menuActs),
        bars: K.barActs.map((a) => ({ label: a.label, checked: a.checked })) });
    });
    window.ay.onDockCmd((c) => {
      // après la fermeture du menu (qui rend le focus et ferme les panneaux) : sinon le panneau ouvert se refermerait aussitôt
      // menu du clic droit ouvert : le panneau reste ouvert pendant le menu, puis se comporte comme après une perte de focus
      if (c.cmd === 'menu') { K.keepPanelOnBlur('ctx-menu', c.on); if (!c.on) K.dockBlurred(); }
      else if (c.cmd === 'act') { const a = (K.menuActs || [])[c.i]; if (a && a.run) setTimeout(a.run, 160); }
      else if (c.cmd === 'edit') setEdit(true);
      else if (c.cmd === 'bars') { setEdit(true, 'bars'); if (c.save) K.barsNew(); }
      else if (c.cmd === 'bar') { const a = (K.barActs || [])[c.i]; if (a) setTimeout(a.run, 160); }
      else if (c.cmd === 'remove') removeWidget(c.index);
      else if (c.cmd === 'icon') K.setIconOnly(c.id, c.on);
      else if (c.cmd === 'settings') { const m = [...K.mounted.values()].find((x) => x.id === 'settings'); if (m) K.togglePanel('settings', m.el, true); }
    });
  }

  function dragWidget(e) {
    const d = K.wdrag, dock = $('#dock');
    if (!d.on) {
      if (Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < (d.strong ? 4 : 7)) return;
      d.on = true;
      try { dock.setPointerCapture(d.pid); } catch {}
      K.closePanel(); K.hideTip();
      d.z = parseFloat(dock.style.zoom) || 1;
      d.left0 = d.el.getBoundingClientRect().left;
      d.el.classList.add('wdrag');
      document.body.classList.add('ay-drag');
    }
    const dx = e.clientX - d.x0, dy = e.clientY - d.y0;
    const top = K.config.position === 'top';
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
    const d = K.wdrag; K.wdrag = null;
    if (!d.on) return;
    K.wsup = true; setTimeout(() => (K.wsup = false), 0);
    document.body.classList.remove('ay-drag');
    d.el.classList.remove('wdrag', 'w-removing');
    d.el.style.transition = 'transform .3s var(--spring)'; d.el.style.transform = '';
    setTimeout(() => { d.el.style.transition = ''; }, 320);
    if (cancel) { K.mountDock(); K.updatePointer(); return; }
    const l = dockIds();
    if (d.removing) { d.el.classList.add('w-gone'); const i = [...$('#dock').children].filter((n) => n.dataset.id).indexOf(d.el); setTimeout(() => { l.splice(i, 1); saveWidgets(l); }, 160); K.updatePointer(); return; }
    saveWidgets(l);
    K.updatePointer();
  }

  // glisser un widget de la galerie vers le dock
  function dragNew(e) {
    const a = K.wadd, dock = $('#dock');
    if (!a.on) {
      if (Math.hypot(e.clientX - a.x0, e.clientY - a.y0) < 4) return;
      a.on = true;
      a.ghost = h(`<div id="et-ghost">${K.wIcon(a.id, 20)}<span>${esc((K.registry.get(a.id) || {}).name || a.id)}</span></div>`);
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
    const a = K.wadd; K.wadd = null;
    if (!a.on) { if (!cancel) addWidget(a.id); return; }
    document.body.classList.remove('ay-drag');
    a.ghost.remove();
    K.updatePointer();
    if (cancel || !a.ph.isConnected) { a.ph.remove(); return; }
    const idx = [...$('#dock').children].filter((n) => n.dataset.id || n === a.ph).indexOf(a.ph);
    a.ph.remove();
    addWidget(a.id, idx);
  }
  // réglages rapides de la galerie (taille, position...) : bouton actif selon la config
  function syncTrayOpts(c) { if (K.editing && tray) tray.querySelectorAll('[data-k]').forEach((b) => b.classList.toggle('on', String(c[b.dataset.k]) === b.dataset.v)); }
  Object.assign(K, { setEdit, renderTray, initEdit, syncTrayOpts, copyBar, screenLabel });
})();
