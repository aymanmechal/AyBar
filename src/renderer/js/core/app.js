// Démarrage du rendu : événements globaux, configuration, thème clair / sombre, statistiques partagées.
(() => {
  const K = AY._;
  const { $, bus, FORCE_POS, SECONDARY, SCREEN_KEY, widgetsOf } = K;
  // verrou du coin : chaque barre secondaire a le sien (masquage automatique propre à son écran)
  const autoHideOf = (c) => (SECONDARY ? !!(c.autoHideScreens || {})[SCREEN_KEY] : !!c.autoHide);
  // ---------- Dock au clavier (Ctrl+Alt+Espace) ----------
  // widgets visibles (repliés compris) ; la rangée d'apps compte une étape par app
  const tiles = () => [...$('#dock').querySelectorAll(':scope > [data-id]')].filter((n) => n.offsetParent && n.dataset.id !== 'sep')
    .flatMap((n) => (n.dataset.id === 'apps' ? [...n.querySelectorAll('button.app')].filter((b) => b.offsetParent) : [n]));
  // raccourcis de Windows (Win+T, Win+B, Win+Alt+D) : même cible que dans la barre Windows
  const KBD_TARGET = {
    apps: '#dock [data-id=apps] button.app',
    tray: '#dock [data-id=tray], #dock [data-id=status] [data-seg=tray]',
    clock: '#dock [data-id=clock], #dock [data-id=agenda]',
  };
  function kbdOn(target) {
    const l = tiles(), cand = KBD_TARGET[target] ? [...$('#dock').querySelectorAll(KBD_TARGET[target])].filter((n) => n.offsetParent) : [];
    // Win+T de nouveau (Win gardé) : app suivante, comme Windows
    const i = target === 'apps' && K.kbd ? cand.indexOf(document.activeElement) : -1;
    const want = i >= 0 ? cand[(i + 1) % cand.length] : cand[0];
    K.kbd = true; document.body.classList.add('kbd');
    const t = want || l.find((n) => n.dataset.id === 'start') || l[0];
    if (!t) return;
    t.tabIndex = -1; t.focus();
    // Win+B / Win+Alt+D : le panneau s'ouvre directement (déjà ouvert : il reste ouvert)
    const id = t.closest('[data-id]') && t.closest('[data-id]').dataset.id;
    if (want && target !== 'apps' && !(K.openPanel && K.openPanel.id === id)) t.click();
  }
  function kbdOff() {
    if (!K.kbd) return;
    K.kbd = false; document.body.classList.remove('kbd');
    if (document.activeElement) document.activeElement.blur();
    window.ay.keyboardOff();
    if (!K.openPanel) window.ay.setFocusable(false);
  }
  function kbdKey(e) {
    const l = tiles(), i = l.indexOf(document.activeElement);
    if (!l.length) return false;
    const go = (j) => { const t = l[(j + l.length) % l.length]; t.tabIndex = -1; t.focus(); };
    if (e.key === 'ArrowRight' || (e.key === 'Tab' && !e.shiftKey)) go(i + 1);
    else if (e.key === 'ArrowLeft' || (e.key === 'Tab' && e.shiftKey)) go(i - 1);
    else if (e.key === 'Home') go(0);
    else if (e.key === 'End') go(l.length - 1);
    else if ((e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowUp') && i >= 0) l[i].click();
    else if ((e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey)) && i >= 0) {   // menu du clic droit, comme dans Windows
      const r = l[i].getBoundingClientRect();
      l[i].dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }));
    }
    else if (e.key === 'Escape') kbdOff();
    else return false;
    e.preventDefault();
    return true;
  }

  // focus perdu (aussi à la fermeture du menu du clic droit) : le panneau se ferme, sauf saisie en cours ou menu externe
  function dockBlurred() {
    if (document.hasFocus() || K.panelKept()) return;
    if (K.typing()) K.openPanel.kept = true;
    else { kbdOff(); K.closePanel(); }
    if (K.editing && !K.wdrag && !K.wadd) K.setEdit(false);
  }
  K.dockBlurred = dockBlurred;

  function initEvents() {
    window.ay.onKeyboard(kbdOn);
    document.addEventListener('keydown', (e) => {
      if (K.kbd && !K.openPanel && !K.editing && kbdKey(e)) return;
      if (e.key === 'Escape') { if (K.editing) K.setEdit(false); else K.closePanel(); }
      if (e.key === 'Enter' && K.editing && !e.target.closest('input, button')) K.setEdit(false);
    });
    // un fichier lâché ailleurs que sur une icône ne doit jamais ouvrir le fichier dans le dock
    document.addEventListener('dragover', (e) => { if (!e.defaultPrevented) { e.preventDefault(); e.dataTransfer.dropEffect = 'none'; } });
    document.addEventListener('drop', (e) => e.preventDefault());
    $('#panel').addEventListener('click', (e) => { if (e.target.closest('[data-close]')) K.closePanel(); });
    // fenêtre quittée : le panneau se ferme, sauf saisie en cours ou menu externe (Échap, sa tuile ou un clic dans le dock le ferment)
    window.addEventListener('blur', () => setTimeout(dockBlurred, 50));
    K.initEdit();
    window.addEventListener('resize', K.positionPanel);
    window.ay.onDockLeave(() => K.hideTip()); // la souris a quitté le dock (même sans événement « mouseout »)
    window.ay.onPower((v) => K.setAsleep(!!v));
    // écran principal en plein écran (ou de retour) : cette barre secondaire passe à sa barre « plein écran » s'il y en a une
    window.ay.onMainFs((v) => {
      const sig = () => (K.config ? widgetsOf(K.config).join(',') + '|' + K.iconsOf(K.config).join(',') : '');
      const before = sig();
      K.mainFs = !!v;
      if (sig() === before) return;
      K.setEdit(false); K.closePanel();
      K.mountDock();
      requestAnimationFrame(() => K.fitDock());
    });
    window.ay.onAway((v) => {
      document.body.dataset.away = v ? '1' : '0';
      if (v) { K.closePanel(); K.hideTip(); K.setEdit(false); }
      K.updatePointer();
    });
    // Fenêtre maximisée sur cet écran : barre pleine largeur, le contenu glisse vers sa nouvelle place (animation FLIP)
    window.ay.onMax((v) => {
      const val = v ? '1' : '0';
      if (document.body.dataset.max === val) return;
      if (v) K.reportDockRect();
      const els = [...$('#dock').children].filter((n) => n.dataset.id);
      const before = els.map((n) => n.getBoundingClientRect().left);
      document.body.dataset.max = val;
      K.layoutMax();
      if (!K.editing && !K.wdrag) els.forEach((n, i) => {
        const dx = before[i] - n.getBoundingClientRect().left;
        if (Math.abs(dx) > 1) n.animate([{ transform: `translateX(${dx}px)` }, { transform: 'none' }], { duration: 420, easing: 'cubic-bezier(.22, 1, .36, 1)' });
      });
      requestAnimationFrame(() => { K.fitDock(); K.positionPanel(); if (!v) K.reportDockRect(); });
      K.updatePointer();
    });
    // Coin droit : verrou du dock (fermé = toujours affiché, ouvert = masquage automatique)
    $('#dock-hide').addEventListener('click', () => {
      K.hideTip(); K.closePanel();
      const hide = $('#dock-hide');
      hide.classList.remove('flash'); void hide.offsetWidth; hide.classList.add('flash');
      if (K.config.cornerAction === 'desktop') window.ay.showDesktop(); // comme le coin de la barre Windows 11
      else if (SECONDARY) window.ay.setConfig({ autoHideScreens: { ...K.config.autoHideScreens, [SCREEN_KEY]: !autoHideOf(K.config) } });
      else window.ay.setConfig({ autoHide: !K.config.autoHide });
    });
  }
  // ---------- Config / thème ----------
  function applyConfig(c) {
    if (FORCE_POS) c = { ...c, position: FORCE_POS };
    const prevWidgets = K.config && widgetsOf(K.config).join(',');
    K.config = c;
    const b = document.body;
    b.dataset.position = c.position;
    b.dataset.layout = c.layout;
    b.classList.toggle('app-labels', !!c.appLabels);
    b.dataset.style = c.style;
    applyScheme();
    b.dataset.size = c.size || 'medium';
    const auto = autoHideOf(c), keys = SECONDARY ? '' : ' (Ctrl+Alt+B)';
    b.dataset.autohide = auto ? '1' : '0';
    const hide = $('#dock-hide');
    if (hide && c.cornerAction === 'desktop') {
      hide.dataset.tip = SECONDARY ? 'Afficher le bureau' : 'Afficher le bureau (verrou du dock : Ctrl+Alt+B)';
      hide.innerHTML = `<i></i><b>${Icons.get('desktop', 13)}</b>`;
      hide.setAttribute('aria-label', 'Afficher le bureau');
    } else if (hide) {
      hide.dataset.tip = auto ? `Déverrouillé : se masque tout seul. Clic pour verrouiller${keys}` : `Verrouillé : toujours affiché. Clic pour déverrouiller${keys}`;
      hide.innerHTML = `<i></i><b>${Icons.get(auto ? 'unlock' : 'lock', 13)}</b>`;
      hide.setAttribute('aria-label', auto ? 'Verrouiller le dock' : 'Déverrouiller le dock');
    }
    const accent = c.accent === 'wallpaper' ? c.accentWall : c.accent; // fond d'écran sans couleur franche : celle du style
    if (accent) {
      b.style.setProperty('--accent', accent);
      // texte sur l'accent : sombre si l'accent est clair
      const [r, g, bl] = [1, 3, 5].map((i) => parseInt(accent.slice(i, i + 2), 16) / 255);
      b.style.setProperty('--accent-fg', 0.2126 * r + 0.7152 * g + 0.0722 * bl > 0.6 ? '#111' : '#fff');
    } else { for (const k of ['--accent', '--accent-fg']) b.style.removeProperty(k); }
    if (prevWidgets !== widgetsOf(c).join(',')) {
      K.mountDock();
      if (K.editing) K.renderTray();
      // garde le panneau ouvert (ex. Réglages) en le raccrochant au nouvel élément
      if (K.openPanel) {
        const m = [...K.mounted.values()].find((x) => x.id === K.openPanel.id);
        if (!m) K.closePanel();
        else if (!K.openPanel.anchor.isConnected) { K.openPanel.anchor = m.el; m.el.classList.add('active'); }
      }
    }
    bus.emit('config', c);
    K.syncTrayOpts(c);
    requestAnimationFrame(() => { K.fitDock(); K.positionPanel(); });
  }

  // Mode clair / sombre : choisi, ou décidé par le processus principal (Auto : celui de Windows ; Heures, Soleil : selon l'heure)
  let mainScheme = 'dark';
  function applyScheme() {
    const m = K.config && K.config.mode;
    const sc = m === 'light' || m === 'dark' ? m : mainScheme;
    if (document.body.dataset.scheme === sc) return;
    // pas de transitions parasites pendant la bascule (couleurs qui « glissent »)
    document.body.classList.add('ay-noanim');
    document.body.dataset.scheme = sc;
    requestAnimationFrame(() => requestAnimationFrame(() => document.body.classList.remove('ay-noanim')));
    bus.emit('scheme', sc);
  }

  async function boot() {
    initEvents();
    try { mainScheme = (await window.ay.getScheme()).scheme; } catch {}
    window.ay.onScheme((x) => { mainScheme = x.scheme; applyScheme(); });
    const setEco = (e) => { K.eco = e || { on: false }; document.body.dataset.eco = K.eco.on ? '1' : '0'; bus.emit('eco', K.eco); };
    try { setEco(await window.ay.getEco()); } catch {}
    window.ay.onEco(setEco);
    applyConfig(await window.ay.getConfig());
    window.ay.onConfig(applyConfig);
    K.pollStats();
    requestIdleCallback(K.prewarmPanels, { timeout: 5000 });
    // CPU / RAM : toutes les 3 s dans la barre (6 s en mode économie), toutes les 2 s panneau ouvert (graphiques)
    let statsAt = Date.now();
    setInterval(() => { const now = Date.now(); if (now - statsAt >= (K.openPanel ? 1900 : K.eco.on ? 5900 : 2900)) { statsAt = now; K.pollStats(); } }, 1000);
  }
  Object.assign(AY, {
    boot,
    editDock: (on = true, tab) => K.setEdit(on, tab),
    closePanel: () => K.closePanel(),
    togglePanel: (id, anchor, force) => K.togglePanel(id, anchor, force),
    refreshPanel: () => K.openPanel && K.renderPanel(),
    showTip: (el) => K.showTip(el),
  });
})();
