// Panneaux (un seul ouvert à la fois, accroché à son widget) et infobulles.
(() => {
  const K = AY._;
  const { $ } = K;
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
    void closing;
    if (K.kbd) closing.anchor.focus(); // au clavier : on revient sur le widget
    else window.ay.setFocusable(false);
    window.ay.panelState(false);
    K.updatePointer();
  }

  // Reconstruit le contenu du panneau ouvert sans animation, en gardant le défilement
  function renderPanel() {
    const def = K.registry.get(K.openPanel.id);
    const p = $('#panel');
    const scrollers = [...p.querySelectorAll('[data-keep-scroll]')].map((n) => n.scrollTop);
    const top = p.scrollTop;
    try { K.openPanel.cleanup && K.openPanel.cleanup(); } catch {}
    p.innerHTML = '';
    p.style.width = (def.panelWidth || 320) + 'px';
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
  Object.assign(K, { closePanel, keepPanelOnBlur, panelKept, renderPanel, positionPanel, togglePanel, showTip, hideTip });
})();
