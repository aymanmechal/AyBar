// Accueil en trois étapes (installation neuve, ou « Revoir l'accueil » dans Réglages) : apparence, écrans, widgets.
// Dessiné dans le panneau Réglages (widgets/settings.js). Chaque choix est enregistré tout de suite : la barre elle-même
// sert d'aperçu, et fermer l'accueil à n'importe quelle étape garde ce qui est choisi (le reste reste par défaut).
(() => {
  const K = AY._;
  const { esc } = K;
  // Packs de départ : identifiants de widgets qui existent vraiment (ceux absents de cette plateforme sont retirés à l'affichage)
  const PACKS = [
    ['essentiel', 'Essentiel', 'Le minimum : tes apps, la météo, le son et l\'heure.', 'start search apps weather status battery clock settings'],
    ['travail', 'Travail', 'Tâches, notes, minuteur de focus et agenda.', 'start search taskview apps timer todos notes status battery agenda clock settings'],
    ['jeu', 'Jeu', 'Musique, Discord, processeur et mémoire pendant une partie.', 'start apps media discord cpu ram status battery clock settings'],
  ];
  const STEPS = ['Apparence', 'Écrans', 'Widgets'];

  // p : le panneau (vidé) ; first : installation neuve ; close() : ferme l'accueil. Renvoie { sync } (réglage changé ailleurs).
  function welcomeView(p, { first, close }) {
    const root = document.createElement('div');
    root.className = 'wel';
    root.setAttribute('role', 'dialog');
    p.replaceChildren(root);
    let step = 0, screens = null, msg = '';
    const packs = [['mine', first ? 'Barre par défaut' : 'Ta barre actuelle', first ? 'Celle qu\'AyBar propose : un peu de tout.' : 'Rien ne change.', K.config.widgets.join(' ')], ...PACKS]
      .map(([id, name, sub, l]) => ({ id, name, sub, list: l.split(' ').filter((w) => K.registry.has(w)) }));
    window.ay.screens().then((l) => { screens = l.length; if (step === 1) draw(); }).catch(() => { screens = 0; if (step === 1) draw(); });

    const set = (patch) => window.ay.setConfig(patch).then(() => { msg = ''; }).catch(() => { msg = 'Réglage non enregistré. Réessaie, ou change-le plus tard dans Réglages.'; draw(); });
    // choix exclusif : boutons d'un groupe radio (flèches pour passer de l'un à l'autre)
    const opt = (key, v, label, sub = '', on = String(K.config[key]) === String(v)) =>
      `<button class="wel-opt${on ? ' on' : ''}" role="radio" aria-checked="${on}" tabindex="${on ? 0 : -1}" data-k="${key}" data-v="${esc(v)}"><b>${label}</b>${sub ? `<small>${sub}</small>` : ''}</button>`;
    const group = (label, body, cls = '') => `<div class="wel-g ${cls}" role="radiogroup" aria-label="${esc(label)}">${body}</div>`;
    const field = (label, hint, body) => `<div class="wel-f"><div class="wel-l">${label}${hint ? `<small>${hint}</small>` : ''}</div>${body}</div>`;
    const seg = (key, label, opts) => group(label, opts.map(([v, l]) => opt(key, v, l)).join(''), 'wel-seg');
    const sys = AY.win ? 'Windows' : 'le système';
    const side = () => (K.config.position === 'top' ? 'en haut' : 'en bas');
    const packOf = () => packs.find((x) => x.list.join() === K.config.widgets.join());

    const bodies = [
      () => `<h2 tabindex="-1">Bienvenue dans AyBar</h2><p>Ta nouvelle barre des tâches. Règle trois choses ici, le reste attend dans Réglages.</p>` +
        field('Clair ou sombre', K.config.mode === 'auto' ? `Auto suit ${sys} : ${AY.scheme === 'light' ? 'clair' : 'sombre'} en ce moment` : '',
          seg('mode', 'Clair ou sombre', [['auto', 'Auto'], ['light', 'Clair'], ['dark', 'Sombre']])) +
        field('Style', `La barre change tout de suite, regarde ${side()}.`,
          group('Style', AY.STYLES.map(([v, l]) => opt('style', v, `<i class="sw-${v}"></i>${l}`)).join(''), 'wel-styles')),
      () => `<h2 tabindex="-1">Tes écrans</h2><p>Où la barre s'affiche.</p>` +
        field('Écrans', screens == null ? 'Recherche des écrans branchés…' : screens > 1 ? `${screens} écrans branchés` : 'Un seul écran branché : ce choix servira quand tu en brancheras un autre.',
          group('Écrans', opt('multiDock', 'true', 'Une barre sur chaque écran', 'Plus compacte sur les autres écrans') +
            opt('multiDock', 'false', 'Seulement l\'écran principal', 'Les autres écrans restent sans barre'), 'wel-two')) +
        field('Côté de l\'écran', '', seg('position', 'Côté de l\'écran', [['bottom', 'En bas'], ['top', 'En haut']])) +
        (!AY.win ? '' : field('Barre Windows', 'Tu peux changer d\'avis à tout moment : Réglages, section Windows.',
          group('Barre Windows', opt('taskbarMode', 'hide', 'La masquer', 'AyBar prend sa place. Elle revient dès que tu quittes AyBar.', K.config.taskbarMode !== 'off') +
            opt('taskbarMode', 'off', 'La garder visible', 'Les deux barres restent à l\'écran.'), 'wel-two'))),
      () => `<h2 tabindex="-1">Tes widgets</h2><p>Un point de départ. Ensuite, clic droit sur la barre pour la changer.</p>` +
        group('Widgets de départ', packs.map((x) => {
          const on = packOf() === x;
          return `<button class="wel-opt wel-pack${on ? ' on' : ''}" role="radio" aria-checked="${on}" tabindex="${on ? 0 : -1}" data-pack="${x.id}">
            <b>${x.name}<span>${x.list.length} widgets</span></b><small>${x.sub}</small>
            <span class="wel-strip" aria-hidden="true">${x.list.slice(0, x.list.length > 16 ? 15 : 16).map((w) => `<i>${K.wIcon(w, 13)}</i>`).join('')}${x.list.length > 16 ? `<i>+${x.list.length - 15}</i>` : ''}</span></button>`;
        }).join(''), 'wel-packs') +
        '<button class="wel-link" data-wel="edit">Choisir widget par widget</button>',
    ];

    // dir : 1 (Continuer), -1 (Retour), 0 (réglage changé : même étape, focus gardé)
    function draw(dir = 0) {
      const f = root.contains(document.activeElement) ? document.activeElement : null;
      const keep = f && (f.dataset.k ? `[data-k="${f.dataset.k}"][data-v="${f.dataset.v}"]` : f.dataset.pack ? `[data-pack="${f.dataset.pack}"]` : f.dataset.wel ? `[data-wel="${f.dataset.wel}"]` : '');
      root.setAttribute('aria-label', `Accueil d'AyBar, étape ${step + 1} sur 3`);
      root.innerHTML = `<div class="wel-top">${Icons.aybar(24)}
          <ol class="wel-prog">${STEPS.map((s, i) => `<li${i === step ? ' class="on" aria-current="step"' : i < step ? ' class="done"' : ''}><b>${i + 1}</b>${s}</li>`).join('')}</ol>
          <button class="btn small wel-skip" data-wel="skip" title="Fermer l'accueil (Échap). Tout se règle aussi dans Réglages.">Passer</button></div>
        <div class="wel-body${dir ? (dir > 0 ? ' in-next' : ' in-back') : ''}">${bodies[step]()}</div>
        <div class="wel-foot">${step ? '<button class="btn" data-wel="back">Retour</button>' : '<span></span>'}
          <small class="wel-st" role="status">${esc(msg)}</small>
          <button class="btn primary" data-wel="next">${step < 2 ? 'Continuer' : 'Terminer'}</button></div>`;
      if (dir) p.scrollTop = 0;
      const again = keep && root.querySelector(keep);
      if (again) again.focus();
      else if (dir || !f) root.querySelector('h2').focus({ preventScroll: true });
    }

    root.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.k) {
        const v = b.dataset.v === 'true' ? true : b.dataset.v === 'false' ? false : b.dataset.v;
        b.closest('[role=radiogroup]').querySelectorAll('[role=radio]').forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-checked', String(x === b)); });
        set({ [b.dataset.k]: v });
      } else if (b.dataset.pack) {
        const x = packs.find((y) => y.id === b.dataset.pack);
        set({ widgets: [...x.list] });
      } else if (b.dataset.wel === 'next') { if (step < 2) { step++; draw(1); } else close(); }
      else if (b.dataset.wel === 'back') { step--; draw(-1); }
      else if (b.dataset.wel === 'skip') close();
      else if (b.dataset.wel === 'edit') { close(); AY.editDock(true); }
    });
    // groupe radio au clavier : flèches = choix voisin (choisi tout de suite, comme un bouton radio)
    root.addEventListener('keydown', (e) => {
      const g = e.target.closest && e.target.closest('[role=radiogroup]');
      const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
      if (!g || !d) return;
      e.preventDefault();
      const l = [...g.querySelectorAll('[role=radio]')], n = l[(l.indexOf(e.target) + d + l.length) % l.length];
      n.focus(); n.click();
    });
    draw();
    return { sync: () => draw() };
  }
  Object.assign(AY, { welcomeView });
})();
