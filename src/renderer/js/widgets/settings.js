// Widget Réglages : apparence, comportement, comptes Claude, disques, calendriers, widgets
(() => {
  const ACCENTS = ['', '#8470ff', '#0a84ff', '#5e5ce6', '#bf5af2', '#ff375f', '#ff453a', '#ff9f0a', '#ffd60a', '#30d158', '#64d2ff'];
  const { STYLES } = AY;
  // pastille « fond d'écran » : toutes les teintes
  const WALL_BG = 'conic-gradient(#ff6b6b, #ffd166, #5fd3a6, #64a8ff, #b48cff, #ff6b6b)';
  const wallHint = (c) => (c.accent !== 'wallpaper' ? '' : c.accentWall ? 'Suit la couleur de ton fond d\'écran' : 'Pas de couleur franche dans ce fond d\'écran : celle du style');
  // État des mises à jour (processus principal)
  let upd = { status: 'idle', current: '' };
  // résultat du dernier export / import (affiché sous les boutons) ; après un import, la page se recharge
  // « Démarrage avec Windows » coupé côté Windows (Gestionnaire des tâches) : l'interrupteur seul ne suffit plus
  let loginBlocked = false;
  // vrai si l'état a changé depuis la dernière lecture
  const readLogin = () => window.ay.loginState().then((s) => { const was = loginBlocked; loginBlocked = s.blocked; return was !== loginBlocked; }).catch(() => false);
  readLogin();
  let dataMsg = sessionStorage.getItem('ay-imported') ? ['Compte importé', false] : null;
  sessionStorage.removeItem('ay-imported');
  window.ay.getUpdate().then((u) => { upd = u; AY.bus.emit('update', upd); }).catch(() => {});
  window.ay.onUpdate((u) => { upd = u; AY.bus.emit('update', upd); });
  // Boost réellement actif (processus principal) ; liste des apps de fond proposées (null = repliée)
  let boost = false, boostApps = null;
  const setBoost = (b) => { boost = !!b; AY.bus.emit('boost', boost); };
  window.ay.boostState().then(setBoost).catch(() => {});
  window.ay.onBoost(setBoost);
  // Installation neuve (version installée) : les Réglages s'ouvrent sur l'accueil en trois étapes (js/core/welcome.js), une seule fois.
  // Fermé à n'importe quelle étape (Passer, Échap, Terminer, clic sur un autre widget) : vu, la barre garde ce qui est choisi.
  let setupReq = false;
  AY.welcome = () => {
    const m = document.querySelector('.w-settings');
    if (!m) return;
    if (AY.openPanelId === 'settings') AY.closePanel();
    setupReq = true;
    AY.togglePanel('settings', m, true);
  };
  window.ay.getUpdate().then((u) => setTimeout(() => { if (u.welcome && !AY.secondary && AY.config && !AY.config.welcomed) AY.welcome(); }, 2500)).catch(() => {}); // un seul accueil, sur l'écran principal
  // ---------- Nouveautés (js/changelog.js) ----------
  // Après une mise à jour : une bulle sobre, une seule fois, sur l'écran principal ; le point reste sur l'engrenage
  // jusqu'à l'ouverture de la liste. Installation neuve : l'accueil suffit, la version est seulement retenue.
  const CHANGES = window.AyChangelog || [];
  const vnum = (v) => String(v).split('.').map(Number);
  const older = (a, b) => { const x = vnum(a), y = vnum(b); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] < y[i]; return false; };
  const dayFr = (d) => { const [y, m, j] = d.split('-').map(Number); return new Date(y, m - 1, j).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }); };
  const changes = (n) => `${n} changement${n > 1 ? 's' : ''}`;
  const entryOf = (v) => CHANGES.find((e) => e.version === v);
  const newsUnread = () => !!(upd.news && AY.config && AY.config.seenVersion === upd.current && AY.config.newsRead !== upd.current);
  let newsReq = false;
  AY.showNews = () => {
    const m = document.querySelector('.w-settings');
    if (!m) return;
    newsReq = true;
    AY.togglePanel('settings', m, true);
  };
  function newsToast(u) {
    const c = AY.config;
    if (!u.news || AY.secondary || !c || c.seenVersion === u.current) return;
    if (!c.welcomed) { window.ay.setConfig({ seenVersion: u.current, newsRead: u.current }); return; }
    if (AY.passage.due()) { window.ay.setConfig({ seenVersion: u.current }); return; } // une seule bulle : celle d'AyBar 2 ; le point reste sur l'engrenage
    // dock rangé (jeu ou vidéo en plein écran) ou session verrouillée : la bulle attend le retour
    if (AY.asleep) { const off = AY.bus.on('asleep', (v) => { if (!v) { off(); setTimeout(() => newsToast(u), 3000); } }); return; }
    window.ay.setConfig({ seenVersion: u.current });
    const e = entryOf(u.current);
    const id = AY.toast({ title: `AyBar ${u.current} installée`, body: e ? e.items[0] : 'Ce qui a changé : Réglages → À propos', img: '../../assets/logo.svg',
      cls: 'ay-news-toast', buttons: [{ label: 'Fermer' }, { label: 'Voir les nouveautés', primary: true, run: AY.showNews }] });
    setTimeout(() => AY.toast.close(id), 45e3); // le point sur l'engrenage prend le relais
  }
  window.ay.getUpdate().then((u) => setTimeout(() => newsToast(u), 4000)).catch(() => {});
  // Liste : version installée dépliée en tête, les précédentes repliées ; texte sélectionnable
  const newsView = (ui) => {
    const list = CHANGES.filter((e) => !older(upd.current, e.version));
    const back = `<button class="icon-btn" data-act="news-back" title="Retour aux Réglages" aria-label="Retour aux Réglages">${Icons.get('chevL', 15)}</button>`;
    const rel = (e, i) => `<details class="ay-rel"${i === 0 ? ' open' : ''}><summary><b>${esc0(e.version)}</b>${e.version === upd.current ? '<i class="ay-cur">installée</i>' : ''}
        <span>${changes(e.items.length)}${e.date ? ' · ' + dayFr(e.date) : ''}</span></summary>
        <ul>${e.items.map((t) => `<li>${esc0(t)}</li>`).join('')}</ul></details>`;
    const gh = upd.home ? `<a href="#" data-url="${esc0(upd.home + '/releases')}">Toutes les versions sur GitHub</a>` : '';
    return ui.head(back, 'Nouveautés', 'AyBar ' + esc0(upd.current)) +
      (list.length && list[0].version === upd.current ? '' : `<p class="ay-news-none">Pas de note pour la version ${esc0(upd.current)}.${list.length ? ' Voici celles des versions précédentes.' : ''}</p>`) +
      `<div class="ay-news">${list.map(rel).join('')}</div>` + (gh ? `<div class="ay-news-f">${gh}</div>` : '');
  };
  const ABOUT = 'Une barre des tâches pour Windows, faite par Ayman.';
  // À propos : logo, mot-symbole, ce que fait AyBar, version, nombre de widgets, liens du projet
  const about = () => {
    const links = upd.home ? [['Site', upd.site], ['Signaler un souci', upd.home + '/issues']] : [];
    return `<div class="ay-about">${Icons.aybar(40)}<div class="ay-about-t">${Icons.wordmark(18)}<span>${ABOUT}</span>` +
      `<small>Version ${esc0(upd.current)}${upd.packaged ? '' : ' (développement)'} · ${AY.registry.size} widgets · données sur ce PC, sans compte</small>` +
      (links.length ? `<nav>${links.map(([l, u]) => `<a href="#" data-url="${esc0(u)}">${l}</a>`).join('')}</nav>` : '') + '</div></div>';
  };
  const newsRow = (ui) => {
    const e = entryOf(upd.current);
    return ui.row('Nouveautés', `<button class="btn small" data-act="news">Voir les nouveautés</button>`,
      e ? `Version ${esc0(e.version)} · ${changes(e.items.length)}${e.date ? ' · ' + dayFr(e.date) : ''}` : 'Ce qui a changé, version par version') +
      (AY.passage.on ? ui.row('AyBar 2', '<button class="btn small" data-act="v2">Voir AyBar 2</button>', 'La version suivante, bien plus légère (en alpha) : un guide s\'occupe du passage') : '') +
      ui.row('Accueil', '<button class="btn small" data-act="welcome">Revoir l\'accueil</button>', 'Clair ou sombre, style, écrans et widgets en trois étapes');
  };
  // Lignes « mises à jour » : dans À propos, ou en tête des Réglages quand une version est prête
  const updRows = (ui) => {
    const ver = `Version ${esc0(upd.current)}`;
    if (!upd.packaged) return ui.row('Mises à jour', '', 'npm start : pas de mises à jour automatiques');
    if (upd.status === 'off') {
      return upd.deb
        ? ui.row('Mise à jour', '<button class="btn small" data-act="upd-page">Télécharger</button>', 'Paquet .deb : télécharge le nouveau .deb et installe-le (réglages et données gardés)')
        : ui.row('Nouvelle version', '', 'Lance le nouvel installeur : réglages et données sont gardés');
    }
    const s = upd.status;
    const line = s === 'ready' ? `AyBar ${esc0(upd.version)} est téléchargée`
      : s === 'downloading' ? `Téléchargement de la ${esc0(upd.version || '')}… ${upd.progress || 0}\u202f%`
      : s === 'checking' ? 'Recherche…'
      : s === 'latest' ? 'Tu as la dernière version'
      : s === 'error' ? esc0(upd.error || 'Vérification impossible, nouvel essai au prochain lancement')
      : 'Vérification automatique toutes les 4 h';
    const btn = s === 'ready' ? '<button class="btn small primary" data-act="upd-install">Mettre à jour</button>'
      : `<button class="btn small" data-act="upd-check" ${s === 'checking' || s === 'downloading' ? 'disabled' : ''}>Vérifier</button>`;
    return ui.row(s === 'ready' ? ver : 'Mises à jour', btn, line) +
      (s === 'ready' ? ui.row('Sans rien perdre', '', 'Réglages, dossiers, tâches et comptes sont gardés. AyBar redémarre en quelques secondes.') : '');
  };
  const esc0 = (s) => AY.esc(s == null ? '' : s);
  // Mode Soleil : lever et coucher du jour, calculés par le processus principal (dock/theme.js)
  let sch = {};
  window.ay.getScheme().then((x) => { sch = x; }).catch(() => {});
  window.ay.onScheme((x) => { sch = x; });
  const sunHint = (c) => !c.sunPos ? 'Position inconnue : heures ci-dessus en attendant'
    : sch.polar ? `${sch.polar === 'day' ? 'Jour' : 'Nuit'} polaire · ${esc0(c.sunPos.name)}`
    : sch.rise ? `Lever ${AY.fmt.time(sch.rise)} · coucher ${AY.fmt.time(sch.set)}${c.sunPos.name ? ' · ' + esc0(c.sunPos.name) : ''}` : '';
  // Dépannage : se sortir d'une barre mal placée ou d'un AyBar coincé sans rien y connaître, et de quoi signaler un souci.
  // fixMsg : dernier résultat [texte, échec], gardé tant que le panneau se redessine
  let fixMsg = null;
  const fixRows = (ui, c) => {
    const hidden = AY.win && c.taskbarMode !== 'off';
    return ui.row('La barre n\'est pas à sa place', '<button class="btn small" data-act="fix-place">Replacer la barre</button>', `La recolle ${c.position === 'top' ? 'en haut' : 'en bas'} de l'écran, sans redémarrer`) +
      ui.row('AyBar fait des siennes', '<button class="btn small" data-act="fix-restart">Redémarrer AyBar</button>',
        `Fermé puis relancé en quelques secondes${hidden ? ', la barre Windows revient le temps du redémarrage' : ''}. Rien n'est perdu`) +
      ui.row('Journal', '<button class="btn small" data-act="fix-log">Ouvrir le journal</button>', 'Ce qu\'AyBar a fait depuis son lancement, en texte') +
      ui.row('Signaler un souci', '<button class="btn small" data-act="fix-diag">Copier les infos</button>', 'Version, système, écrans et échelles. Ni nom, ni adresse, ni fenêtres ouvertes') +
      `<div class="pad" style="padding-top:0"><small class="fix-st" style="color:${fixMsg && fixMsg[1] ? 'var(--bad)' : 'var(--fg2)'}">${fixMsg ? esc0(fixMsg[0]) : ''}</small></div>`;
  };
  // « Pas de flou ni d'animations » + pourquoi il est actif ou non en ce moment
  const ecoHint = () => {
    const e = AY.eco || {};
    const why = e.lowRam ? `PC de ${e.ramGo} Go` : e.battery ? 'sur batterie' : 'sur secteur';
    return (e.mode || 'auto') === 'auto' ? `${e.on ? 'Actif' : 'Inactif'} · ${why}` : '';
  };

  // « Choisir les apps à fermer » : apps de fond lourdes du moment + celles déjà choisies qui ne tournent pas
  const boostSection = (ui, esc, c) => {
    const kill = c.boostKill || [];
    const head = `<div class="li click" tabindex="0" role="button" data-act="boost-pick"><span class="li-l" style="color:var(--accent)">${Icons.get(boostApps ? 'up' : 'down', 14, 'style="display:inline;vertical-align:-2px"')} Choisir les apps à fermer</span>
              <small class="muted" style="font-size:11px">${kill.length ? kill.length + ' choisie' + (kill.length > 1 ? 's' : '') : 'aucune'}</small></div>`;
    if (!boostApps) return head;
    if (boostApps === 'loading') return head + ui.row('Recherche des apps de fond…');
    const has = (n) => kill.some((k) => k.toLowerCase() === n.toLowerCase());
    const rows = [...boostApps, ...kill.filter((k) => !boostApps.some((a) => a.name.toLowerCase() === k.toLowerCase())).map((name) => ({ name }))];
    return head + (rows.map((a) => `<div class="li click" tabindex="0" role="button" data-kill="${esc(a.name)}" title="${esc(a.path || '')}"><span class="li-l">${esc(a.name)}<small>${a.mem != null ? a.mem + ' Mo' : 'ne tourne pas'}</small></span>
              <span class="check ${has(a.name) ? 'on' : ''}">${has(a.name) ? Icons.get('check', 11) : ''}</span></div>`).join('')
      || ui.row('Aucune app de fond lourde', '', 'Seules les apps sans fenêtre et hors Windows sont proposées'));
  };

  AY.register({
    id: 'settings', icon: 'settings', name: 'Réglages', category: 'Barre', panelWidth: 380, tip: 'Réglages AyBar', prewarm: true,
    render(el) {
      el.innerHTML = Icons.get('settings', 17) + '<i class="upd-dot"></i><i class="boost-mark">' + Icons.get('boltFill', 9) + '</i>';
      const draw = () => {
        el.classList.toggle('has-update', upd.status === 'ready' || newsUnread());
        el.classList.toggle('boosted', boost);
        el.dataset.tip = upd.status === 'ready' ? `AyBar ${upd.version} est prête · clic pour mettre à jour`
          : newsUnread() ? `AyBar ${upd.current} installée · nouveautés dans les Réglages` : boost ? 'Réglages AyBar · Boost actif' : 'Réglages AyBar';
      };
      draw();
      if (dataMsg && !AY.secondary) setTimeout(() => el.click(), 1200); // import terminé : on le montre
      const offs = [AY.bus.on('update', draw), AY.bus.on('boost', draw), AY.bus.on('config', draw)];
      return () => offs.forEach((f) => f());
    },
    panel(p, ctx) {
      const { ui, esc } = ctx;
      boostApps = null;
      AY.settingsNav.reset();
      let news = newsReq, setup = setupReq, wel = null;
      newsReq = false; setupReq = false;
      if (AY.passage.take()) {
        ctx.keepPanelOnBlur('welcome', true);
        return AY.passageView(p, { close: () => ctx.closePanel() }).off;
      }
      if (setup) ctx.keepPanelOnBlur('welcome', true); // l'accueil reste là si une autre fenêtre prend la main
      // Calendriers connectés, même forme pour tous : nom, service et accès, couleur (gérés dans la vue Calendriers de l'agenda)
      let icloud = { configured: false };
      window.ay.caldavState().then((s) => { icloud = s; if (p.isConnected && free()) draw(); }).catch(() => {});
      let screens = []; // écrans branchés : choix de l'écran des bulles
      window.ay.screens().then((l) => { screens = l; if (p.isConnected && free()) draw(); }).catch(() => {});
      const calendarRows = (c) => [
        ...(c.calendars || []).map((cal) => ({ name: cal.name, color: cal.color, svc: AY.calendarService(cal.url), sub: `${AY.calendarService(cal.url)} · lecture seule${cal.off ? ' · décoché' : ''}` })),
        ...(icloud.configured ? [{ name: icloud.user, color: (icloud.calendars.find((x) => x.on) || icloud.calendars[0]).color, svc: 'iCloud',
          sub: `iCloud · lecture et écriture · cochés : ${icloud.calendars.filter((x) => x.on).length} sur ${icloud.calendars.length}` }] : []),
      ].sort((a, b) => a.svc.localeCompare(b.svc));
      readLogin().then((changed) => changed && p.isConnected && draw()); // l'utilisateur a pu le changer dans Windows depuis la dernière fois
      const draw = () => {
        const c = ctx.config;
        const seg = (key, opts) => `<div class="seg">${opts.map(([v, l]) => `<button data-k="${key}" data-v="${v}" class="${String(c[key]) === String(v) ? 'on' : ''}">${l}</button>`).join('')}</div>`;
        const sw = (key) => `<button class="switch ${c[key] ? 'on' : ''}" data-sw="${key}" role="switch" aria-checked="${!!c[key]}"></button>`;
        const active = c.widgets.filter((id) => AY.registry.has(id) && id !== 'settings');
        const accounts = (AY.claude && AY.claude.accounts) || [];
        const disks = (ctx.stats && ctx.stats.disks) || [];
        const pickDisks = c.disks || [];
        if (setup) {
          if (wel) wel.sync();
          else wel = AY.welcomeView(p, { first: !c.welcomed, close: () => ctx.closePanel() });
          return;
        }
        wel = null;
        if (news) {
          p.innerHTML = newsView(ui);
          p.querySelector('[data-act=news-back]').onclick = () => { news = false; draw(); };
          p.querySelectorAll('[data-url]').forEach((a) => (a.onclick = (e) => { e.preventDefault(); window.ay.open(a.dataset.url); }));
          if (upd.news && c.newsRead !== upd.current) window.ay.setConfig({ newsRead: upd.current });
          return;
        }

        p.innerHTML = ui.head(Icons.get('settings', 17), 'Réglages', 'AyBar ' + esc(upd.current || '')) +
          (upd.status === 'ready' ? ui.sec('Mise à jour prête', updRows(ui)) : '') +
          (AY.passage.due() ? ui.sec('AyBar 2 est là', ui.row('Bien plus légère', '<button class="btn small primary" data-act="v2">Découvrir</button>', 'Un guide te montre tout et fait le passage')) : '') +
          (newsUnread() ? ui.sec('Nouvelle version', ui.row(`AyBar ${esc(upd.current)} installée`, '<button class="btn small primary" data-act="news">Voir les nouveautés</button>',
            entryOf(upd.current) ? changes(entryOf(upd.current).items.length) : '')) : '') +
          ui.sec('Mode de la barre',
            ui.row('Mode', seg('profile', [['global', 'Global'], ['dev', 'Dev'], ['jeu', 'Jeu']]), 'Chaque mode garde ses propres widgets, son économie d\'énergie et le Boost (aussi au clic droit sur la barre)') +
            ui.row('Barres enregistrées', '<button class="btn small" data-act="bars">Gérer</button>', `${(c.savedBars || []).length || 'Aucune'} · à remettre en un clic sur n'importe quel écran (clic droit sur la barre)`)) +
          ui.sec('Apparence',
            `<div class="li"><div class="styles">${STYLES.map(([v, l]) => `<button class="style-pick ${c.style === v ? 'on' : ''}" data-k="style" data-v="${v}"><i class="sw-${v}"></i>${l}</button>`).join('')}</div></div>` +
            ui.row('Clair / sombre', seg('mode', [['auto', 'Auto'], ['light', 'Clair'], ['dark', 'Sombre'], [c.mode === 'sun' ? 'sun' : 'hours', 'Jour / nuit']]),
              c.mode === 'light' || c.mode === 'dark' ? '' : `${c.mode === 'hours' || c.mode === 'sun' ? 'Clair le jour, sombre la nuit' : `Suit ${AY.win ? 'Windows' : 'le système'}`} · ${AY.scheme === 'light' ? 'clair' : 'sombre'} en ce moment`) +
            (c.mode !== 'hours' && c.mode !== 'sun' ? '' : ui.row('Jour et nuit selon', seg('mode', [['hours', 'Les heures'], ['sun', 'Le soleil']]))) +
            (c.mode !== 'hours' && !(c.mode === 'sun' && !c.sunPos) ? '' :
              ui.row('Jour à partir de', `<input class="input" type="time" data-time="dayStart" value="${esc(c.dayStart)}">`) +
              ui.row('Nuit à partir de', `<input class="input" type="time" data-time="nightStart" value="${esc(c.nightStart)}">`)) +
            (c.mode !== 'sun' ? '' : ui.row('Position du soleil', `<input class="input sun-city" style="width:140px;padding:5px 9px" placeholder="${c.sunPos ? 'Autre ville' : 'Ville'}">`, `<span class="sun-st">${sunHint(c)}</span>`)) +
            ui.row('Accent', `<div class="accents">${(AY.win ? [...ACCENTS, 'wallpaper'] : ACCENTS).map((a) => `<button data-accent="${a}" class="${(c.accent || '') === a ? 'on' : ''}" style="--a:${a === 'wallpaper' ? WALL_BG : a || 'linear-gradient(135deg, var(--brand) 0 50%, var(--fg3) 50%)'}" title="${a === '#8470ff' ? 'Iris' : a === 'wallpaper' ? 'Couleur du fond d\'écran' : a || 'Selon le style (corail pour Ay, jaune pour Solide, Givre et Eau)'}"></button>`).join('')}</div>`, wallHint(c)) +
            ui.row('Effets à la souris', seg('fx', [['full', 'Tous'], ['calm', 'Lumière'], ['off', 'Aucun']]), AY.eco.on ? 'Coupés par le mode économie'
              : { full: 'Les apps grossissent sous la souris et sautent au lancement', calm: 'Une lumière suit la souris, rien ne bouge', off: 'La barre reste immobile' }[c.fx]) +
            ui.row('Taille', seg('size', [['small', 'S'], ['medium', 'M'], ['large', 'L']])) +
            ui.row('Position', seg('position', [['bottom', 'Bas'], ['top', 'Haut']])) +
            ui.row('Forme', seg('layout', AY.LAYOUTS)) +
            ui.row('Noms des fenêtres', sw('appLabels'), 'Le titre de la fenêtre s\'affiche à côté de l\'icône des apps ouvertes') +
            ui.row('Apps ouvertes hors de leur dossier', sw('folderAppsOutside'), 'Non : une app rangée dans un dossier reste dans le dossier quand elle est ouverte (le dossier montre un point)')) +
          ui.sec('Performances',
            ui.row('Mode économie', seg('eco', [['auto', 'Auto'], ['on', 'Oui'], ['off', 'Non']]), ecoHint()) +
            ui.row('Ce que fait l\'économie', '', 'Pas de flou ni d\'animations, mises à jour espacées. En Auto : PC de 8 Go ou moins, ou sur batterie') +
            ui.row('En jeu ou en plein écran', '', 'AyBar se met en veille tout seul : presque 0\u202f% de processeur, priorité basse')) +
          (!AY.win ? '' : ui.sec('Boost',
            ui.row('Boost', sw('boost'), boost ? 'Actif · un changement ci-dessous compte au prochain Boost'
              : 'Plus de puissance pour les jeux et les apps lourdes · tout revient comme avant à l\'arrêt') +
            ui.row('Plan Performances élevées', sw('boostPower'), 'Sauf si ton PC est déjà sur un plan performances') +
            ui.row('Mode Jeu de Windows', sw('boostGameMode'), 'Activé s\'il était coupé, recoupé à l\'arrêt') +
            ui.row('Fermer des apps de fond', sw('boostApps'), 'Les apps choisies sont relancées à l\'arrêt du Boost') +
            (c.boostApps === false ? '' : boostSection(ui, esc, c)), 'automatique en mode Jeu')) +
          ui.sec('Dock',
            ui.row('Réserver l\'espace du dock', sw('reserveSpace'), 'Les fenêtres maximisées s\'arrêtent au-dessus') +
            (c.reserveSpace === false || c.layout === 'full' ? ''
              : ui.row('Barre sur toute la largeur avec une fenêtre agrandie', sw('expandOnMax'), 'Le dock s\'étend sur toute la largeur, sans espaces vides')) +
            ui.row('Masquer automatiquement', sw('autoHide'), `${c.cornerAction === 'desktop' ? 'Ctrl+Alt+B' : `Cadenas ${c.position === 'top' ? 'en haut' : 'en bas'} à droite ou Ctrl+Alt+B`}. Touche ${c.position === 'top' ? 'le haut' : 'le bas'} de l'écran pour le revoir${c.multiDock ? ' (écran principal)' : ''}`) +
            ui.row('Coin droit du dock', seg('cornerAction', [['lock', 'Verrou'], ['desktop', 'Bureau']]), c.cornerAction === 'desktop' ? `Clic : affiche le bureau${AY.win ? ', comme Windows 11' : ''}` : 'Clic : verrouille ou déverrouille le dock') +
            ui.row('Masquer en plein écran', sw('hideOnFullscreen'), 'Vidéos et jeux en plein écran : le dock se range') +
            (c.hideOnFullscreen === false ? '' : ui.row('Le faire revenir au bord', sw('revealInFullscreen'),
              c.revealInFullscreen === false ? 'Non (jeux) : Ctrl+Alt+Espace pour le faire revenir' : 'Souris immobile au bord de l\'écran pendant 0,7 s'))) +
          ui.sec(AY.win ? 'Windows' : 'Session',
            (!AY.win ? '' : ui.row('Barre Windows', seg('taskbarMode', [['hide', 'Masquée'], ['autohide', 'Auto'], ['off', 'Visible']]),
              { hide: 'Cachée tant qu\'AyBar tourne, rendue en quittant', autohide: 'Masquage automatique de Windows : elle revient en touchant le bas', off: 'AyBar ne touche pas à la barre Windows' }[c.taskbarMode] || '')) +
            ui.row(AY.win ? 'Démarrer avec Windows' : 'Démarrer avec la session', sw('launchAtLogin'), !AY.win ? (c.launchAtLogin && loginBlocked ? '<span style="color:var(--bad)">Désactivé dans les réglages de la session</span>' : 'À l\'ouverture de la session') : c.launchAtLogin && loginBlocked
              ? '<span style="color:var(--bad)">Désactivé dans Windows</span> · <a href="#" data-act="startup-apps">Paramètres → Applications de démarrage</a>' : '')) +
          ui.sec('Écrans',
            ui.row('Dock sur chaque écran', sw('multiDock'), 'Un dock compact sur les autres écrans') +
            ui.row('Apps de l\'écran seulement', sw('appsPerScreen'), 'Chaque dock montre les fenêtres de son écran') +
            (c.multiDock === false || screens.length < 2 ? '' : ui.row('Bulles d\'AyBar', seg('toastScreen', screens.map((s) => [s.key || 'auto', s.key ? `${s.name}${s.where ? ' · ' + s.where : ''}` : 'Principal'])),
              'Rappels, alarmes, alertes. Écran principal en plein écran (jeu, film) : elles vont sur un autre écran'))) +
          ui.sec('Horloge, agenda et météo',
            ui.row('Rappel des événements', seg('eventReminder', [[0, 'Non'], [5, '5'], [10, '10'], [15, '15'], [30, '30']]), 'Minutes avant le début') +
            ui.row('Actualiser les calendriers', seg('calendarRefresh', [[2, '2 min'], [5, '5 min'], [15, '15 min'], [30, '30 min']]),
              'Google, iCloud, Outlook. Léger : un calendrier qui n\'a pas changé n\'est pas retéléchargé, et rien ne tourne en jeu') +
            ui.row('Prochain événement', seg('nextEvent', [[0, 'Non'], [12, '12 h'], [72, '3 jours'], [168, '7 jours']]),
              c.nextEvent ? `${c.widgets.includes('agenda') ? 'Dans la tuile Agenda' : 'Sous l\'heure'}, s'il commence dans les ${c.nextEvent < 24 ? c.nextEvent + ' h' : c.nextEvent / 24 + ' jours'}. Sans les limites Claude` : 'Rien sous l\'heure ni dans la tuile Agenda') +
            ui.row('Horloge : secondes', sw('clockSeconds'), 'En petit, après les minutes') +
            ui.row('Horloge : format 12 h', sw('clock12h'), 'Ex. 3:05 PM au lieu de 15:05') +
            ui.row('Ville météo', `<input class="input city" style="width:140px;padding:5px 9px" placeholder="Auto (IP)" value="${esc(c.city)}">`, `<span class="city-st">${c.city ? '' : 'Vide : position approximative (IP)'}</span>`)) +
          ui.sec('Comptes Claude', (accounts.length ? accounts.map((a, i) => `<div class="li">
              ${Icons.claudeTile(26)}
              <span class="li-l" style="flex:1"><input class="acc-name" data-dir="${esc(a.dir)}" value="${esc(a.name || '')}" placeholder="${esc(AY.claudeLabel ? AY.claudeLabel({ ...a, name: '' }) : (a.email || '').split('@')[0] || 'Compte ' + (i + 1))}" maxlength="30">
              <small class="ellipsis">${esc(a.email || a.dir)}${a.plan ? ' · ' + esc(a.plan) : ''}${a.error ? ' · ' + (a.error === 'expired' ? 'connexion expirée' : a.error === 'nocreds' ? 'non connecté' : 'hors ligne') : ''}</small></span>
              ${a.error && a.error !== 'network' ? `<button class="btn small" data-login="${esc(a.dir)}">Connecter</button>` : ''}
              <button class="icon-btn" data-rmacc="${esc(a.dir)}" title="Retirer">${Icons.get('trash', 13)}</button></div>`).join('') : ui.row('Aucun compte détecté', '', 'Clique sur « Ajouter un compte » pour te connecter')) +
            ui.row('Relancer la session de 5 h', sw('claudeChain'), 'Dès qu\'une session finit, un « ok » part avec Haiku : la suivante démarre tout de suite') +
            ui.row('Alerte à', seg('claudeAlert', [[0, 'Non'], [70, '70\u202f%'], [80, '80\u202f%'], [90, '90\u202f%']])) +
            `<div class="li click" tabindex="0" role="button" data-act="addacc"><span class="li-l" style="color:var(--accent)">${Icons.get('userplus', 14, 'style="display:inline;vertical-align:-2px"')} Ajouter un compte</span>
              <small class="muted" style="font-size:11px">connexion dans le navigateur</small></div>`) +
          ui.sec('Disques affichés', disks.map((d) => `<div class="li click" tabindex="0" role="button" data-disk="${d.letter}"><span class="li-l">${d.label ? esc(d.label) + ' ' : 'Disque '}(${AY.win ? d.letter + ':' : d.letter})<small>${ctx.fmt.bytes(d.free)} libres sur ${ctx.fmt.bytes(d.total)}</small></span>
              <span class="check ${!pickDisks.length ? (!d.removable ? 'on' : '') : pickDisks.includes(d.letter) ? 'on' : ''}">${(!pickDisks.length ? !d.removable : pickDisks.includes(d.letter)) ? Icons.get('check', 11) : ''}</span></div>`).join('') || ui.row('Chargement…'), 'max. 2 dans la tuile') +
          ui.sec('Calendriers', calendarRows(c).map((a) => `<div class="li click" tabindex="0" role="button" data-act="cals"><i class="cal-dot" style="background:${a.color}"></i>
              <span class="li-l" style="flex:1"><span class="ellipsis">${esc(a.name)}</span><small class="ellipsis">${esc(a.sub)}</small></span></div>`).join('') +
            `<div class="li click" tabindex="0" role="button" data-act="cals"><span class="li-l" style="color:var(--accent)">${Icons.get('plus', 14, 'style="display:inline;vertical-align:-2px"')} Connecter Google, iCloud ou Outlook…</span>
              <small class="muted" style="font-size:11px">assistant en 3 étapes</small></div><small class="cal-err"></small>`, 'Google · iCloud · Outlook') +
          ui.sec('Widgets', `<div class="li click" tabindex="0" role="button" data-act="edit"><span class="li-l" style="color:var(--accent)">${Icons.get('grid', 14, 'style="display:inline;vertical-align:-2px"')} Personnaliser la barre…</span>
              <small class="muted" style="font-size:11px">${active.length} widget${active.length > 1 ? 's' : ''}</small></div>` +
            ui.row('Déplacer, ajouter, retirer', '', 'Glisse les widgets directement dans le dock · Alt + glisser à tout moment · clic droit sur le dock')) +
          ui.sec('Mon compte AyBar', `<div class="pad row" style="gap:8px"><button class="btn small" style="flex:1" data-act="export">Exporter mon compte…</button>
              <button class="btn small" style="flex:1" data-act="import">Importer un compte…</button></div>
              <div class="pad" style="padding-top:0"><small class="data-st" style="color:${dataMsg && dataMsg[1] ? 'var(--bad)' : 'var(--good)'}">${dataMsg ? esc(dataMsg[0]) : ''}</small></div>` +
            ui.row('Changer de PC', '', 'Exporte ici, puis importe le fichier sur l\'autre PC. À refaire là-bas : connexions iCloud et Discord') +
            ui.row('Fichier privé', '', 'Il contient tes notes, tâches et liens d\'agenda : ne le partage pas'), 'réglages, barres, tâches, notes, événements') +
          AY.settingsFeedback.sections(ui, upd.home) +
          ui.sec('Dépannage', fixRows(ui, c)) +
          ui.sec('À propos', about() + newsRow(ui) + (upd.status !== 'ready' ? updRows(ui) : '')) +
          `<div class="pad row" style="gap:8px;padding-top:12px">
            <button class="btn small danger" style="flex:1" data-act="quit">Quitter AyBar</button>
          </div>`;
        AY.settingsNav.mount(p);
        AY.settingsFeedback.wire(p);

        const set = async (patch) => { await window.ay.setConfig(patch); draw(); };
        // retour immédiat sur le contrôle cliqué ; le redessin après l'enregistrement confirme
        const pick = (b) => { const g = b.closest('.seg, .styles, .accents'); if (g) g.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b)); };
        p.querySelectorAll('.li.click').forEach((b) => (b.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); b.click(); } }));
        p.querySelectorAll('[data-k]').forEach((b) => (b.onclick = () => { pick(b); set({ [b.dataset.k]: /^\d+$/.test(b.dataset.v) ? +b.dataset.v : b.dataset.v }); }));
        p.querySelectorAll('[data-accent]').forEach((b) => (b.onclick = () => { pick(b); set({ accent: b.dataset.accent }); }));
        p.querySelectorAll('[data-time]').forEach((t) => (t.onchange = () => { if (/^\d\d:\d\d$/.test(t.value)) set({ [t.dataset.time]: t.value }); }));
        // Soleil : position de la météo (ville des Réglages ou position approximative déjà connue), ou ville saisie ici
        const locateSun = async (v) => {
          const st = p.querySelector('.sun-st'); if (st) st.textContent = 'Recherche…';
          try {
            const g = await AY.weatherLocate(v || AY.config.city);
            await set({ sunPos: { lat: g.lat, lon: g.lon, name: g.name || v } });
          } catch {
            const s = p.querySelector('.sun-st'); if (s) s.textContent = v ? 'Ville introuvable ou hors ligne' : 'Position inconnue (hors ligne) : saisis une ville';
          }
        };
        const sunCity = p.querySelector('.sun-city');
        if (sunCity) sunCity.onchange = () => locateSun(sunCity.value.trim());
        if (!c.sunPos) p.querySelectorAll('[data-k=mode][data-v=sun]').forEach((b) => b.addEventListener('click', () => locateSun('')));
        p.querySelectorAll('[data-sw]').forEach((b) => (b.onclick = () => {
          b.classList.toggle('on', !c[b.dataset.sw]); b.setAttribute('aria-checked', !c[b.dataset.sw]);
          set({ [b.dataset.sw]: !c[b.dataset.sw] });
        }));
        p.querySelectorAll('[data-disk]').forEach((b) => (b.onclick = () => {
          b.querySelector('.check').classList.toggle('on');
          const cur = pickDisks.length ? [...pickDisks] : disks.filter((d) => !d.removable).map((d) => d.letter);
          const l = b.dataset.disk;
          const next = cur.includes(l) ? cur.filter((x) => x !== l) : [...cur, l].sort();
          set({ disks: next });
        }));
        const bp = p.querySelector('[data-act=boost-pick]'); if (bp) bp.onclick = async () => {
          if (boostApps) { boostApps = null; return draw(); }
          boostApps = 'loading'; draw();
          boostApps = await window.ay.boostSuggest().catch(() => []);
          if (p.isConnected) draw();
        };
        p.querySelectorAll('[data-kill]').forEach((b) => (b.onclick = () => {
          const n = b.dataset.kill, kill = c.boostKill || [];
          set({ boostKill: kill.some((k) => k.toLowerCase() === n.toLowerCase()) ? kill.filter((k) => k.toLowerCase() !== n.toLowerCase()) : [...kill, n] });
        }));
        p.querySelectorAll('.acc-name').forEach((inp) => (inp.onchange = async () => { await window.ay.claudeRename(inp.dataset.dir, inp.value.trim()); AY.bus.emit('claude', AY.claude); }));
        p.querySelectorAll('[data-login]').forEach((b) => (b.onclick = () => window.ay.claudeLogin(b.dataset.login)));
        p.querySelectorAll('[data-rmacc]').forEach((b) => (b.onclick = async () => { await window.ay.claudeRemove(b.dataset.rmacc); }));
        p.querySelector('[data-act=addacc]').onclick = async () => { AY.notify('AyBar', 'Connecte le compte Claude dans le navigateur qui vient de s\'ouvrir.'); await window.ay.claudeAdd(); }; // l'échec est signalé une fois par onClaudeLogin (claude.js)
        p.querySelectorAll('[data-act=cals]').forEach((b) => (b.onclick = () => { if (!AY.calendarOpen('cals')) p.querySelector('.cal-err').textContent = 'Ajoute d\'abord le widget Agenda ou Horloge au dock : l\'assistant s\'ouvre dans son panneau.'; }));
        const city = p.querySelector('.city');
        const cst = p.querySelector('.city-st');
        city.onchange = async () => {
          const v = city.value.trim();
          if (!v) return set({ city: '' });
          cst.textContent = 'Recherche…';
          try {
            const g = await AY.weatherLocate(v);
            await set({ city: v });
            const st = p.querySelector('.city-st'); if (st) st.textContent = `${g.name}${g.region ? ' · ' + g.region : ''}`;
          } catch (e) {
            cst.textContent = /introuvable/.test(e.message) ? 'Ville introuvable : vérifie l\'orthographe' : 'Hors ligne : ville non vérifiée';
            cst.style.color = 'var(--bad)';
          }
        };
        p.querySelector('[data-act=edit]').onclick = () => AY.editDock(true);
        const barsAct = p.querySelector('[data-act=bars]'); if (barsAct) barsAct.onclick = () => AY.editDock(true, 'bars');
        p.querySelectorAll('[data-act=news]').forEach((b) => (b.onclick = () => { news = true; draw(); p.scrollTop = 0; }));
        p.querySelectorAll('[data-act=v2]').forEach((b) => (b.onclick = AY.passage.open));
        p.querySelector('[data-act=welcome]').onclick = () => { setup = true; ctx.keepPanelOnBlur('welcome', true); draw(); };
        const sa = p.querySelector('[data-act=startup-apps]'); if (sa) sa.onclick = (e) => { e.preventDefault(); window.ay.open('ms-settings:startupapps'); };
        const dataStatus = (text, bad) => { dataMsg = [text, bad]; const n = p.querySelector('.data-st'); if (n) { n.textContent = text; n.style.color = bad ? 'var(--bad)' : 'var(--good)'; } };
        p.querySelector('[data-act=export]').onclick = () => {
          const local = {};
          for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k.startsWith('ay.') && !['ay.weather.loc', 'ay.pomo', 'ay.timer', 'ay.claude.alerts', 'ay.claude.chat', 'ay.claude.view', 'ay.agenda.snooze'].includes(k)) local[k] = localStorage.getItem(k); }
          window.ay.exportData(local).then((r) => r && dataStatus(r.error || 'Compte exporté', !!r.error)).catch((e) => dataStatus(e.message, true));
        };
        p.querySelector('[data-act=import]').onclick = async () => {
          const r = await window.ay.importData();
          if (!r) return;
          if (r.error) return dataStatus(r.error, true);
          for (const [k, v] of Object.entries(r.local)) if (k.startsWith('ay.') && typeof v === 'string') localStorage.setItem(k, v);
          sessionStorage.setItem('ay-imported', '1'); // message après le rechargement
          location.reload();
        };
        const q = p.querySelector('[data-act=quit]');
        q.onclick = () => {
          if (q.dataset.sure === '1') return window.ay.quit();
          q.dataset.sure = '1'; q.textContent = c.taskbarMode === 'off' || !AY.win ? 'Confirmer ?' : 'Confirmer ? La barre Windows revient';
          setTimeout(() => { if (q.isConnected) { delete q.dataset.sure; q.textContent = 'Quitter AyBar'; } }, 4000); // pas de confirmation qui traîne
        };
        const fixStatus = (text, bad) => { fixMsg = [text, bad]; const n = p.querySelector('.fix-st'); if (n) { n.textContent = text; n.style.color = bad ? 'var(--bad)' : 'var(--fg2)'; } };
        p.querySelector('[data-act=fix-place]').onclick = async () => {
          const ok = await window.ay.replaceDock().catch(() => false);
          fixStatus(ok ? 'Barre replacée.' : 'Windows refuse cette place pour l\'instant. Redémarre AyBar ; si ça revient, copie les infos et envoie-les.', !ok);
        };
        const fr = p.querySelector('[data-act=fix-restart]');
        fr.onclick = () => { fr.disabled = true; fr.textContent = 'Redémarrage…'; fixStatus('AyBar se ferme et revient dans quelques secondes.', false); window.ay.restartApp(); };
        p.querySelector('[data-act=fix-log]').onclick = async () => {
          const err = await window.ay.openLog().catch((e) => e.message);
          fixStatus(err ? `Le journal ne s'ouvre pas : ${err}` : 'Journal ouvert dans ton éditeur de texte.', !!err);
        };
        p.querySelector('[data-act=fix-diag]').onclick = async () => {
          const t = await window.ay.copyDiag().catch(() => '');
          fixStatus(t ? `Copié (${t.split('\n').length} lignes). Colle-les dans ton message avec Ctrl+V.` : 'Copie impossible, réessaie dans un instant.', !t);
        };
        const ui1 = p.querySelector('[data-act=upd-install]'); if (ui1) ui1.onclick = async () => {
          ui1.disabled = true; ui1.textContent = 'Installation…';
          const r = await window.ay.installUpdate().catch((e) => ({ error: e.message }));
          if (r && r.error) { upd = { ...upd, status: 'error', error: r.error }; draw(); } // le bouton revient avec la raison
        };
        const uc = p.querySelector('[data-act=upd-check]'); if (uc) uc.onclick = () => window.ay.checkUpdate();
        const up = p.querySelector('[data-act=upd-page]'); if (up) up.onclick = () => window.ay.open(upd.page);
        p.querySelectorAll('[data-url]').forEach((a) => (a.onclick = (e) => { e.preventDefault(); window.ay.open(a.dataset.url); }));
      };
      draw();
      // redessiné seulement si on n'est pas en train d'écrire (un bouton cliqué, lui, ne bloque rien : « Vérifier » doit montrer la suite)
      const free = () => !p.contains(document.activeElement) || !document.activeElement.closest('input, textarea, select');
      // la liste des comptes se met à jour après connexion d'un nouveau compte
      const off = ctx.bus.on('claude', () => { if (free()) draw(); });
      const off2 = ctx.bus.on('scheme', () => { if (free()) draw(); });
      const off3 = ctx.bus.on('eco', () => { if (free()) draw(); });
      const off4 = ctx.bus.on('update', () => { if (free()) draw(); });
      // réglage changé ailleurs (Ctrl+Alt+B, mode choisi depuis l'icône AyBar…) : le panneau suit
      const off5 = ctx.bus.on('config', () => { if (free()) draw(); });
      const off6 = ctx.bus.on('boost', () => { if (free()) draw(); });
      return () => {
        off(); off2(); off3(); off4(); off5(); off6();
        if (setup && !ctx.config.welcomed) window.ay.setConfig({ welcomed: true });
      };
    },
  });

  const css = document.createElement('style');
  css.textContent = `
    .w-settings { position: relative; }
    .w-settings .upd-dot { display: none; position: absolute; top: 7px; right: 7px; width: 7px; height: 7px; border-radius: 50%; background: var(--accent); box-shadow: 0 0 0 2px var(--dock-bg); }
    .w-settings.has-update .upd-dot { display: block; }
    .w-settings .boost-mark { display: none; position: absolute; bottom: 5px; right: 5px; line-height: 0; color: var(--accent); }
    .w-settings.boosted .boost-mark { display: block; }
    .styles { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; width: 100%; }
    .style-pick { display: flex; flex-direction: column; align-items: center; gap: 6px; padding: 6px 4px 5px; border-radius: 10px; font-size: 11px; white-space: nowrap; min-width: 0; color: var(--fg2); border: 1.5px solid transparent; transition: background .15s; }
    .style-pick:hover { background: var(--hover); }
    .style-pick.on { color: var(--fg); border-color: var(--accent); }
    .style-pick i { width: 100%; height: 20px; border-radius: 7px; border: 1px solid rgba(128,128,128,.3); }
    /* aperçu : moitié claire / moitié sombre */
    .sw-glass { background: linear-gradient(135deg, #e9e9ef 0 50%, #3a3f55 50%); }
    .sw-liquid { background: linear-gradient(135deg, rgba(255,255,255,.6) 0 50%, rgba(25,25,35,.5) 50%), linear-gradient(100deg, #ff9a8b, #a18cd1 50%, #8ec5fc); box-shadow: inset 1px 1px 0 rgba(255,255,255,.8); }
    .sw-peche { background: linear-gradient(135deg, #FBE2D3 0 50%, #1C1512 50%); position: relative; }
    .sw-peche::after { content: ''; position: absolute; left: calc(50% - 8px); bottom: 3px; width: 16px; height: 3px; border-radius: 2px; background: #FF6B45; }
    .sw-solid { background: linear-gradient(135deg, #f5f5f7 0 50%, #050506 50%); }
    .sw-midnight { background: linear-gradient(135deg, #e6ebff 0 50%, #141a3a 50%); }
    .sw-mocha { background: linear-gradient(135deg, #eff1f5 0 42%, #cba6f7 42% 58%, #1e1e2e 58%); }
    .sw-terminal { background: linear-gradient(135deg, #f3f0e7 0 50%, #0a0e0b 50%); display: grid; place-items: center end; padding-right: 7px; }
    .sw-terminal::after { content: '>_'; font: 700 10px Consolas, monospace; color: #3dff8a; }
    .sw-clay { background: linear-gradient(135deg, #f4efe9 0 50%, #2a2731 50%); box-shadow: inset 0 2px 1px rgba(255,255,255,.7), inset 0 -2px 3px rgba(0,0,0,.2); border-radius: 9px !important; }
    .sw-pop { background: linear-gradient(90deg, #ffd447 0 25%, #ff8a65 25% 50%, #7cc6fe 50% 75%, #ffa8d5 75%); border: 2px solid #141414 !important; box-shadow: 2px 2px 0 #141414; }
    .ay-about { display: flex; align-items: flex-start; gap: 14px; padding: 14px; background: var(--row); }
    .ay-about-t { display: flex; flex-direction: column; align-items: flex-start; gap: 4px; min-width: 0; }
    .ay-about-t .ay-wordmark { margin: 2px 0 4px; }
    .ay-about span { color: var(--fg); font-size: 12.5px; }
    .ay-about small { color: var(--fg2); font-size: 11px; font-variant-numeric: tabular-nums; }
    .ay-about nav { display: flex; gap: 14px; margin-top: 4px; font-size: 12px; }
    .ay-about + .li { border-top: 1px solid var(--sep); }
    .accents { display: flex; gap: 6px; }
    .accents button { width: 17px; height: 17px; border-radius: 50%; background: var(--a); }
    .accents button:hover { box-shadow: 0 0 0 2px var(--panel), 0 0 0 3.5px var(--fg3); }
    .accents button.on { box-shadow: 0 0 0 2px var(--panel), 0 0 0 3.5px var(--fg); }
    .cal-dot { width: 9px; height: 9px; border-radius: 50%; flex: none; }
    .acc-name { background: none; border: 0; outline: none; font-weight: 500; padding: 0; width: 100%; border-radius: 4px; }
    .acc-name:focus { background: var(--hover); }
    .acc-name::placeholder { color: var(--fg); }
    .ay-news { padding: 0 14px; user-select: text; cursor: auto; }
    .ay-rel + .ay-rel { border-top: 1px solid var(--sep); }
    .ay-rel summary { display: flex; align-items: baseline; gap: 8px; padding: 11px 0; list-style: none; cursor: pointer; user-select: none; }
    .ay-rel summary::-webkit-details-marker { display: none; }
    .ay-rel summary::after { content: '+'; width: 10px; text-align: right; color: var(--fg3); font: 500 14px/1 var(--font-num); }
    .ay-rel[open] summary::after { content: '−'; }
    .ay-rel summary:hover::after, .ay-rel summary:focus-visible::after { color: var(--fg); }
    .ay-rel summary:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
    .ay-rel summary b { font: 650 15px var(--font-num); font-variant-numeric: tabular-nums; }
    .ay-rel summary span { margin-left: auto; color: var(--fg2); font-size: 11.5px; font-variant-numeric: tabular-nums; }
    .ay-cur { align-self: center; padding: 1px 5px; border-radius: 2px; background: var(--brand); color: var(--ink); font: 650 10px var(--font); font-style: normal; letter-spacing: .4px; text-transform: uppercase; }
    .ay-rel ul { margin: 0; padding: 0 0 12px; list-style: none; }
    .ay-rel li { position: relative; padding: 4px 0 4px 14px; font-size: 12.5px; line-height: 1.45; color: var(--fg); }
    .ay-rel li::before { content: ''; position: absolute; left: 0; top: 12px; width: 6px; height: 2px; background: var(--fg3); }
    .ay-news-none { margin: 0; padding: 2px 14px 10px; color: var(--fg2); font-size: 12px; }
    .ay-news-f { padding: 8px 14px 14px; border-top: 1px solid var(--sep); font-size: 12px; }
    .ay-news-f a { color: var(--accent); text-decoration: none; }
    .ay-news-f a:hover { text-decoration: underline; }
    .ay-news-toast .ag-body span { white-space: normal; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
    .li a { color: var(--accent); text-decoration: none; }
    .li a:hover { text-decoration: underline; }
  `;
  document.head.appendChild(css);
})();
