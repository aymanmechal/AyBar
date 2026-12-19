// Panneaux (un seul ouvert à la fois, accroché à son widget) et infobulles.
(() => {
  const K = AY._;
  const { $, h } = K;
  // ---------- Panneaux ----------
  // Raisons de garder le panneau ouvert quand le dock perd le focus (ex. menu d'une app de la zone de notification) ;
  // toutes levées quand le panneau se ferme ou change
  const holds = new Set();
  function keepPanelOnBlur(reason, on) { if (on && K.openPanel) holds.add(reason); else holds.delete(reason); }
  const panelKept = () => holds.size > 0;
  function closePanel() {
    if (!K.openPanel) return;
    holds.clear();
    try { K.openPanel.cleanup && K.openPanel.cleanup(); } catch {}
    const p = $('#panel');
    p.classList.remove('show');
    K.openPanel.anchor.classList.remove('active');
    const closing = K.openPanel;
    K.openPanel = null;
    setTimeout(() => { if (!K.openPanel) { p.hidden = true; p.innerHTML = ''; } }, 160);
    if (K.kbd) closing.anchor.focus(); // au clavier : on revient sur le widget
    else window.ay.setFocusable(false);
    window.ay.panelState(false);
    K.updatePointer();
  }

  // Reconstruit le contenu du panneau ouvert sans animation, en gardant le défilement
  // largeur du panneau : celle du widget, avec 10 % d'air en plus pour tout le monde
  const panelW = (def) => Math.round((def.panelWidth || 320) * 1.1);
  function renderPanel() {
    const def = K.registry.get(K.openPanel.id);
    const p = $('#panel');
    const scrollers = [...p.querySelectorAll('[data-keep-scroll]')].map((n) => n.scrollTop);
    const top = p.scrollTop;
    try { K.openPanel.cleanup && K.openPanel.cleanup(); } catch {}
    p.innerHTML = '';
    p.style.width = panelW(def) + 'px';
    p.dataset.panel = K.openPanel.id;
    K.openPanel.cleanup = def.panel(p, K.ctxFor(K.openPanel.id));
    p.scrollTop = top;
    p.querySelectorAll('[data-keep-scroll]').forEach((n, i) => { if (scrollers[i] != null) n.scrollTop = scrollers[i]; });
    positionPanel();
  }

  function positionPanel() {
    if (!K.openPanel || !K.openPanel.anchor) return;
    const p = $('#panel');
    const a = K.openPanel.anchor.getBoundingClientRect();
    const w = parseFloat(p.style.width) || p.offsetWidth || 320; // largeur visée, pas celle en cours d'animation
    const x = Math.min(Math.max(a.left + a.width / 2 - w / 2, 8), window.innerWidth - w - 8);
    p.style.left = Math.round(x) + 'px';
    p.style.setProperty('--arrow-x', Math.round(a.left + a.width / 2 - x) + 'px');
  }

  // Saisie en cours : focus dans un champ que l'utilisateur a touché (clic ou frappe : le focus automatique à l'ouverture
  // ne compte pas), ou champ rempli à la main et pas encore validé (une validation redessine le champ ou le vide).
  // Un tel panneau reste ouvert quand la fenêtre perd le focus.
  const TEXT = 'textarea, input:not([type]), input[type=text], input[type=search], input[type=password], input[type=email], input[type=url], input[type=number], input[type=tel]';
  function typing() {
    const p = $('#panel'), a = document.activeElement;
    if (!K.openPanel) return false;
    if (a && p.contains(a) && a.matches(TEXT) && a.dataset.touched) return true;
    return [...p.querySelectorAll(TEXT)].some((f) => f.dataset.touched && f.value.trim() && f.value !== f.defaultValue);
  }
  for (const ev of ['input', 'pointerdown']) $('#panel').addEventListener(ev, (e) => { if (e.target.matches(TEXT)) e.target.dataset.touched = '1'; });
  // panneau gardé ouvert hors de la fenêtre : un clic dans le dock le ferme (la tuile du panneau et les autres tuiles à panneau gèrent leur clic)
  $('#dock').addEventListener('pointerdown', (e) => {
    if (!K.openPanel || !K.openPanel.kept || K.editing) return;
    const w = e.target.closest('[data-id]'), def = w && K.registry.get(w.dataset.id);
    if (w && (w.contains(K.openPanel.anchor) || (def && def.panel && !def.panelManual))) return;
    closePanel();
  });

  // Pied des panneaux de tuile : « Dans cette barre : Normal | Icône seule », réglage propre à l'écran de ce dock.
  // Les panneaux réécrivent souvent tout leur contenu : le pied est remis à la fin après chaque réécriture.
  const viewFoot = h(`<div class="pview" role="group" aria-label="Affichage dans cette barre"><span>Dans cette barre</span>
    <div class="seg"><button data-icon="0">Normal</button><button data-icon="1" title="La tuile ne garde que son icône. Les autres écrans gardent leur réglage.">Icône seule</button></div>
    <small class="pview-why" hidden>Réduite en icône faute de place. « Normal » la garde en entier : d'autres widgets seront réduits à sa place.</small></div>`);
  const footTile = () => {
    const t = K.openPanel && K.openPanel.anchor.closest('#dock > .w');
    return t && t.dataset.id === K.openPanel.id && K.iconable(t) && !K.editing ? t : null;
  };
  function placeViewFoot() {
    const p = $('#panel'), t = footTile();
    if (!t) { viewFoot.remove(); return; }
    // icône seule choisie, ou réduite toute seule faute de place (aucun des deux boutons n'est alors vrai)
    const on = K.iconsOf(K.config).includes(K.openPanel.id), auto = !on && K.autoFolded(t);
    for (const b of viewFoot.querySelectorAll('button')) {
      const sel = b.dataset.icon === '1' ? on : !on && !auto;
      b.classList.toggle('on', sel); b.setAttribute('aria-pressed', String(sel));
    }
    viewFoot.querySelector('.pview-why').hidden = !auto;
    if (p.lastElementChild !== viewFoot) p.append(viewFoot);
  }
  K.placeViewFoot = placeViewFoot;
  viewFoot.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-icon]');
    if (b && footTile()) K.setIconOnly(K.openPanel.id, b.dataset.icon === '1');
  });
  new MutationObserver(placeViewFoot).observe($('#panel'), { childList: true });
  K.bus.on('config', placeViewFoot);

  // Le dock peut se recalculer après l'ouverture (apps qui arrivent, texte qui change) : le panneau suit son widget
  setInterval(() => { if (K.openPanel && !document.hidden) positionPanel(); }, 400);

  function togglePanel(id, anchor, forceOpen = false) {
    if (K.openPanel && K.openPanel.id === id) {
      if (K.openPanel.anchor === anchor) { if (!forceOpen) closePanel(); return; }
      // même widget, autre élément (ex. un autre dossier d'apps) : on réutilise le panneau
      K.openPanel.anchor.classList.remove('active');
      K.openPanel.anchor = anchor; anchor.classList.add('active');
      renderPanel(); hideTip();
      return;
    }
    const wasOpen = !!K.openPanel;
    holds.clear();
    if (K.openPanel) {
      try { K.openPanel.cleanup && K.openPanel.cleanup(); } catch {}
      K.openPanel.anchor.classList.remove('active');
      K.openPanel = null;
    }
    const def = K.registry.get(id);
    if (!def || !def.panel || !anchor) return;
    K.openPanel = { id, anchor, cleanup: null };
    anchor.classList.add('active');
    const p = $('#panel');
    p.hidden = false;
    renderPanel();
    if (!wasOpen) { p.classList.remove('show'); void p.offsetWidth; }
    requestAnimationFrame(() => { p.classList.add('show'); positionPanel(); });
    window.ay.setFocusable(true);   // permet de taper dans les champs, et blur => fermeture
    window.ay.panelState(true);
    hideTip();
    // au clavier : focus sur le premier contrôle du panneau (sauf si le panneau a déjà placé le focus)
    if (K.kbd) setTimeout(() => { if (!p.contains(document.activeElement)) { const f = p.querySelector('input, button, [tabindex], select, textarea'); if (f) f.focus(); } }, 80);
  }
  // Panneau lourd (AY.register({ prewarm: true })) : dessiné une fois hors de l'écran au premier moment calme,
  // pour que sa première ouverture soit aussi rapide que les suivantes (polices, styles et images déjà prêts)
  function prewarmPanels() {
    for (const def of K.registry.values()) {
      if (!def.prewarm || !def.panel) continue;
      const d = document.createElement('div');
      d.className = 'panel'; d.style.cssText = `visibility:hidden;left:-9999px;width:${panelW(def)}px`;
      document.body.appendChild(d);
      try { const c = def.panel(d, K.ctxFor(def.id)); void d.offsetHeight; if (c) c(); } catch (e) { console.error('prewarm', def.id, e); }
      d.remove();
    }
  }
  // ---------- Tooltips ----------
  let tipTimer = null;
  function showTip(el) {
    if (!el.isConnected || document.body.classList.contains('ay-drag') || !el.matches(':hover')) return;
    const tip = $('#tooltip');
    tip.textContent = el.dataset.tip;
    tip.hidden = false;
    const r = el.getBoundingClientRect();
    const top = K.config.position === 'top';
    tip.style.left = Math.max(6, Math.min(r.left + r.width / 2 - tip.offsetWidth / 2, innerWidth - tip.offsetWidth - 6)) + 'px';
    tip.style.top = (top ? r.bottom + 10 : r.top - tip.offsetHeight - 10) + 'px';
    tip.classList.add('show');
  }
  function hideTip() { clearTimeout(tipTimer); const t = $('#tooltip'); t.classList.remove('show'); t.hidden = true; }
  // infobulles du dock
  document.addEventListener('mouseover', (e) => {
    const el = e.target.closest('[data-tip]');
    if (!el || K.openPanel || K.editing || !el.closest('#dock, #dock-hide') || document.body.classList.contains('ay-drag')) return;
    clearTimeout(tipTimer);
    tipTimer = setTimeout(() => showTip(el), 500);
  });
  document.addEventListener('mouseout', (e) => { if (e.target.closest('[data-tip]')) hideTip(); });
  // infobulle orpheline (élément retiré ou souris partie sans mouseout) : on la ferme
  setInterval(() => { const t = $('#tooltip'); if (!t.hidden && !document.querySelector('#dock [data-tip]:hover, #dock-hide:hover')) hideTip(); }, 400);
  Object.assign(K, { closePanel, keepPanelOnBlur, panelKept, renderPanel, positionPanel, togglePanel, typing, prewarmPanels, showTip, hideTip });
})();
