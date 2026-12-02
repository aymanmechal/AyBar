// Média · mode Spotify (« façon voiture ») : grandes cibles, recherche, Titres likés, playlists épinglées et derniers
// lancements. Sans compte développeur : tout passe par les liens spotify: ouverts dans l'app, et l'oEmbed public
// d'open.spotify.com pour le nom et la pochette d'un lien épinglé. Monté dans le panneau Média par media.js.
(() => {
  Icons.add({
    spShuffle: '<path d="m18 14 4 4-4 4"/><path d="m18 2 4 4-4 4"/><path d="M2 18h1.973a4 4 0 0 0 3.3-1.7l5.454-7.6a4 4 0 0 1 3.3-1.7H22"/><path d="M2 6h1.972a4 4 0 0 1 3.6 2.2"/><path d="M22 18h-6.041a4 4 0 0 1-3.3-1.8l-.359-.45"/>',
    spRepeat: '<path d="m17 2 4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14"/><path d="m7 22-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/>',
    spRepeat1: '<path d="m17 2 4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14"/><path d="m7 22-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/><path d="M11 10h1v4"/>',
  });
  const { esc } = AY;
  const LIKED = { uri: 'spotify:collection:tracks', type: 'liked', name: 'Titres likés' };
  const KIND = { playlist: 'Playlist', album: 'Album', artist: 'Artiste', track: 'Titre', show: 'Podcast', episode: 'Épisode', liked: 'Bibliothèque', search: 'Recherche' };
  const DOWNLOAD = 'https://www.spotify.com/fr/download/';
  const MAX_PINS = 12, MAX_RECENT = 6;
  const REPEAT = ['none', 'list', 'track']; // ordre du bouton, comme dans Spotify

  // Spotify installé / lancé (relu à chaque ouverture du panneau) ; la tuile Média reste visible s'il est installé
  const info = { installed: null, running: false };
  AY.spotify = info;
  const readInfo = () => window.ay.spotifyInfo().then((r) => {
    const was = info.installed;
    Object.assign(info, r);
    if (was !== info.installed) AY.bus.emit('media');
  }).catch(() => {});
  readInfo();

  const isSpot = (m) => !!m && /spotify/i.test(m.app || '');
  const pins = () => (AY.config && AY.config.spotifyPins) || [];
  const savePins = (l) => { AY.config.spotifyPins = l; window.ay.setConfig({ spotifyPins: l }); };
  const recents = () => AY.store.get('spotify.recent', []);
  const remember = (it) => AY.store.set('spotify.recent', [it, ...recents().filter((x) => x.uri !== it.uri)].slice(0, MAX_RECENT));
  // pochette, sinon bloc typographique (initiales) : jamais d'image cassée
  const cover = (it) => (it.art ? `<img src="${it.art}" alt="" draggable="false">`
    : `<span class="sp-type">${esc(it.type === 'liked' ? 'Titres\nlikés' : (it.name || '').slice(0, 2))}</span>`);

  // choix de l'utilisateur (bouton « Spotify » de l'en-tête) ; sans choix : mode Spotify si la source suivie est Spotify ou s'il n'y en a pas
  let forced = null, forcedFor = '';

  // p : panneau Média ; cur() : source suivie ; mediaDo : commandes de media.js. Renvoie la fonction de nettoyage.
  AY.spotifyView = (p, ctx, cur, mediaDo) => {
    const sec = document.createElement('section');
    sec.className = 'sp';
    sec.setAttribute('aria-label', 'Spotify');
    sec.innerHTML = `<form class="sp-find"><input type="search" class="sp-q" placeholder="Chercher dans Spotify" aria-label="Chercher dans Spotify" enterkeyhint="search"></form>
      <p class="sp-say" aria-live="polite"></p>
      <div class="sp-grid"></div>
      <form class="sp-add" hidden><input type="text" class="sp-link" placeholder="Lien open.spotify.com/playlist/…" aria-label="Lien Spotify à épingler">
        <button class="sp-ok">Épingler</button><button type="button" class="sp-cancel">Annuler</button><small class="sp-err" hidden></small></form>
      <div class="sp-rec"><div class="sec-h">Lancés depuis AyBar</div><div class="sp-recl"></div></div>`;
    const none = document.createElement('div');
    none.className = 'sp-none';
    none.innerHTML = `<b>Spotify n'est pas installé sur ce PC</b><span>AyBar ouvre tes playlists dans l'app Spotify, sans compte à relier. Installe-la, puis rouvre ce panneau.</span>
      <button class="btn primary sp-get">Télécharger Spotify</button>`;
    p.querySelector('.md-none').after(sec, none);
    const tab = document.createElement('button');
    tab.className = 'sp-tab';
    tab.textContent = 'Spotify';
    p.querySelector('.ph-act').prepend(tab);
    // aléatoire et répétition, de part et d'autre des commandes (si la source les accepte)
    const ctl = p.querySelector('.md-ctl');
    const shuf = Object.assign(document.createElement('button'), { className: 'sp-shuf', innerHTML: Icons.get('spShuffle', 20) });
    const rep = Object.assign(document.createElement('button'), { className: 'sp-rep' });
    ctl.prepend(shuf); ctl.append(rep);

    const baseW = p.style.width; // mode Spotify : panneau plus large, pour cinq commandes de 56 px côte à côte
    const $ = (s) => sec.querySelector(s);
    const grid = $('.sp-grid'), say = $('.sp-say'), add = $('.sp-add'), link = $('.sp-link'), err = $('.sp-err');
    const tell = (t) => { say.textContent = t; };
    let busy = false;

    const tile = (it, i) => `<button class="sp-t" data-uri="${esc(it.uri)}"${i != null ? ` data-pin="${i}" title="${esc(it.name)} · clic droit : retirer"` : ''}>
      <span class="sp-cv${it.art ? '' : ' ty'}">${cover(it)}</span><span class="sp-n">${esc(it.name)}</span><small>${KIND[it.type] || ''}</small></button>`;
    const drawGrid = () => {
      const l = pins();
      grid.innerHTML = tile(LIKED) + l.map((it, i) => tile(it, i)).join('')
        + (busy ? '<div class="sp-t sp-wait" aria-busy="true"><span class="sp-cv"></span><span class="sp-n">Lecture du lien…</span></div>' : '')
        + (l.length < MAX_PINS && !busy ? '<button class="sp-t sp-plus" aria-label="Épingler une playlist"><span class="sp-cv">+</span><span class="sp-n">Épingler un lien</span></button>' : '');
      drawRecents();
    };
    const drawRecents = () => {
      const r = recents();
      $('.sp-rec').hidden = !r.length;
      $('.sp-recl').innerHTML = r.map((it) => `<button class="sp-r" data-uri="${esc(it.uri)}"><span class="sp-cv${it.art ? '' : ' ty'}">${cover(it)}</span>
        <span class="sp-rt"><b class="ellipsis">${esc(it.name)}</b><small class="ellipsis">${KIND[it.type] || ''}</small></span></button>`).join('');
    };
    const idle = () => (info.running || isSpot(cur()) ? '' : 'Spotify est fermé : une tuile le lance sur la bonne page.');

    const draw = () => {
      const m = cur();
      if (m && m.id !== forcedFor) { forced = null; forcedFor = m.id; }
      const on = forced != null ? forced : !m || isSpot(m);
      const absent = info.installed === false;
      p.classList.toggle('sp-on', on && !absent);
      p.style.width = on && !absent ? '340px' : baseW;
      sec.hidden = !on || absent;
      none.hidden = !on || !absent;
      tab.setAttribute('aria-pressed', on);
      tab.title = on ? 'Revenir à la lecture seule' : 'Playlists et recherche Spotify';
      if (!busy && !say.dataset.hold) tell(idle());
      const sh = on && m && m.canShuffle && m.shuffle != null, rp = on && m && m.canRepeat && REPEAT.includes(m.repeat);
      shuf.hidden = !sh; rep.hidden = !rp;
      if (sh) { shuf.setAttribute('aria-pressed', !!m.shuffle); shuf.setAttribute('aria-label', 'Aléatoire'); shuf.title = m.shuffle ? 'Aléatoire activé' : 'Aléatoire'; }
      if (rp) {
        rep.innerHTML = Icons.get(m.repeat === 'track' ? 'spRepeat1' : 'spRepeat', 20);
        rep.setAttribute('aria-pressed', m.repeat !== 'none');
        rep.setAttribute('aria-label', 'Répétition');
        rep.title = { none: 'Répéter', list: 'Répéter la liste', track: 'Répéter ce titre' }[m.repeat];
      }
    };

    // lancement : retour visuel immédiat, puis l'app (ouverte au besoin) ouvre la page et la joue (jusqu'à 8 s, 12 s si Spotify était fermé)
    let last = 0; // dernier lancement : seul lui libère le message
    const launch = (it, el) => {
      const n = ++last;
      grid.querySelectorAll('.go').forEach((n) => n.classList.remove('go'));
      if (el) el.classList.add('go');
      say.dataset.hold = '1';
      tell(it.type === 'search' ? `Ouverture de « ${it.name} » dans Spotify…` : info.running ? `Ouverture de « ${it.name} » dans Spotify, puis lecture…`
        : `Spotify démarre, ouvre « ${it.name} », puis lance la lecture…`);
      remember({ uri: it.uri, type: it.type, name: it.name, art: it.art || '' });
      drawRecents();
      if (el) el.setAttribute('aria-busy', 'true');
      window.ay.spotifyOpen(it.uri, it.name).then((r) => {
        if (el) el.removeAttribute('aria-busy');
        const ok = !!(r && r.ok);
        if (r && r.absent) info.installed = false;
        if (ok) info.running = true;
        const missed = ok && !r.played && it.type !== 'search';
        if (n !== last) return;
        tell(!ok ? 'Spotify n\'a pas pu s\'ouvrir. Lance-le une fois toi-même, puis réessaie.'
          : r.played ? `« ${it.name} » joue dans Spotify.` : it.type === 'search' ? `Recherche « ${it.name} » ouverte dans Spotify.`
            : `« ${it.name} » est ouvert, mais la lecture n'a pas démarré. Appuie sur Lecture dans Spotify (le bouton vert de la page).`);
        setTimeout(() => { if (n !== last) return; delete say.dataset.hold; if (el) el.classList.remove('go'); draw(); }, missed ? 15000 : 6000);
        draw();
      });
    };
    const itemOf = (uri) => [LIKED, ...pins(), ...recents()].find((x) => x.uri === uri);
    sec.addEventListener('click', (e) => {
      const b = e.target.closest('[data-uri]');
      if (b) { const it = itemOf(b.dataset.uri); if (it) launch(it, b); return; }
      if (e.target.closest('.sp-plus')) { add.hidden = false; err.hidden = true; link.value = ''; link.focus(); }
      if (e.target.closest('.sp-cancel')) { add.hidden = true; link.value = ''; }
    });
    // clic droit sur une playlist épinglée : retirée tout de suite, Annuler la remet
    grid.addEventListener('contextmenu', (e) => {
      const b = e.target.closest('[data-pin]'); if (!b) return;
      e.preventDefault();
      const before = pins(), it = before[+b.dataset.pin];
      savePins(before.filter((x) => x !== it)); drawGrid();
      AY.undo(p, `« ${it.name} » retirée`, () => { if (!pins().some((x) => x.uri === it.uri)) { savePins([...pins(), it]); drawGrid(); } });
    });
    $('.sp-find').addEventListener('submit', (e) => {
      e.preventDefault();
      const q = $('.sp-q').value.trim(); if (!q) return;
      launch({ uri: 'spotify:search:' + encodeURIComponent(q), type: 'search', name: q });
      $('.sp-q').value = '';
    });
    add.addEventListener('submit', async (e) => {
      e.preventDefault();
      const text = link.value.trim(); if (!text || busy) return;
      busy = true; err.hidden = true; drawGrid();
      const r = await window.ay.spotifyPin(text).catch(() => ({ error: 'net' }));
      busy = false;
      const dup = r && r.uri && pins().some((x) => x.uri === r.uri);
      if (r && r.uri && !dup) { savePins([...pins(), { uri: r.uri, type: r.type, name: r.name || KIND[r.type], art: r.art }]); add.hidden = true; link.value = ''; tell(`« ${r.name} » épinglée.`); }
      else {
        err.hidden = false;
        err.textContent = dup ? 'Déjà épinglée.' : {
          link: 'Ce n\'est pas un lien Spotify. Dans Spotify : clic droit sur la playlist, Partager, Copier le lien.',
          missing: 'Spotify ne trouve rien à ce lien : playlist privée ou supprimée ?',
        }[r && r.error] || 'open.spotify.com ne répond pas. Vérifie la connexion, puis réessaie.';
      }
      drawGrid();
    });
    tab.addEventListener('click', () => { const m = cur(); forced = sec.hidden && none.hidden; forcedFor = m ? m.id : ''; draw(); });
    shuf.addEventListener('click', () => { const m = cur(); m.shuffle = !m.shuffle; draw(); mediaDo('shuffle', m, 0, m.shuffle ? '1' : '0'); });
    rep.addEventListener('click', () => { const m = cur(); m.repeat = REPEAT[(REPEAT.indexOf(m.repeat) + 1) % 3]; draw(); mediaDo('repeat', m, 0, m.repeat); });
    none.querySelector('.sp-get').addEventListener('click', () => window.ay.open(DOWNLOAD));

    drawGrid(); draw();
    readInfo().then(draw);
    const t = setInterval(() => readInfo().then(draw), 5000);
    const offs = [ctx.bus.on('media', draw), ctx.bus.on('config', drawGrid)];
    return () => { clearInterval(t); offs.forEach((f) => f()); p.classList.remove('sp-on'); };
  };

  const css = document.createElement('style');
  css.textContent = `
    /* Spotify, façon tableau de bord de voiture : cibles d'au moins 56 px, coins nets, aucun fondu */
    .sp-tab { height: 24px; padding: 0 9px; margin-right: 4px; border-radius: var(--r-sm); font-size: 11.5px; font-weight: 650; color: var(--fg2); box-shadow: inset 0 0 0 1px var(--tile-line); }
    .sp-tab:hover { color: var(--fg); }
    .sp-tab[aria-pressed="true"], .sp-cv.ty, .sp-add .sp-ok { background: var(--fg); color: #fff; box-shadow: none; }
    body[data-scheme="dark"] :is(.sp-tab[aria-pressed="true"], .sp-cv.ty, .sp-add .sp-ok) { color: #111; }
    #panel.sp-on .md-none { display: none; }
    /* lecture en cours compacte : pochette 76 px à gauche du titre, commandes larges dessous */
    #panel.sp-on .md-p { display: grid; grid-template-columns: 76px 1fr; column-gap: 12px; row-gap: 8px; padding-bottom: 6px; }
    #panel.sp-on .md-stage, #panel.sp-on .md-stage.video { width: 76px; aspect-ratio: 1; transform: none; }
    #panel.sp-on .md-art { border-radius: var(--r-sm); box-shadow: none; }
    #panel.sp-on .md-min { display: none; }
    #panel.sp-on .md-stage .md-app { right: -4px; bottom: -4px; width: 20px; height: 20px; border-radius: 6px; padding: 2px; }
    #panel.sp-on .md-info { align-self: center; } #panel.sp-on .md-info b { font-size: 16px; }
    #panel.sp-on :is(.md-seek, .md-times, .md-ctl, .md-vol) { grid-column: 1 / -1; }
    #panel.sp-on .md-vol .sl { height: 48px; }
    #panel.sp-on .md-ctl { gap: 0; justify-content: space-between; }
    #panel.sp-on .md-ctl button { flex: none; width: 56px; height: 56px; border-radius: var(--r-ctl); transition: none; }
    #panel.sp-on .md-ctl .md-play { width: 64px; height: 64px; border-radius: 50%; }
    #panel.sp-on .md-ctl .md-play:hover { transform: none; }
    .md-ctl :is(.sp-shuf, .sp-rep) { color: var(--fg3); position: relative; }
    .md-ctl :is(.sp-shuf, .sp-rep)[aria-pressed="true"] { color: var(--accent); }
    .md-ctl :is(.sp-shuf, .sp-rep)[aria-pressed="true"]::after { content: ""; position: absolute; bottom: 9px; left: 50%; width: 4px; height: 4px; margin-left: -2px; border-radius: 50%; background: currentColor; }
    .md-ctl :is(.sp-shuf, .sp-rep)[hidden] { display: none; }
    .sp { padding: 4px 16px 14px; display: flex; flex-direction: column; gap: 10px; }
    .sp-find input { width: 100%; height: 56px; padding: 0 16px; border-radius: var(--r-ctl); border: 2px solid var(--tile-line); background: var(--row); color: var(--fg); font: 600 15px var(--font); outline: none; }
    .sp-find input:focus { border-color: var(--fg); }
    .sp-find input::placeholder { color: var(--fg3); font-weight: 500; }
    .sp-say { margin: -2px 0 0; min-height: 15px; font-size: 11.5px; color: var(--fg2); }
    .sp-say:empty { display: none; }
    .sp-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
    .sp-t { display: flex; flex-direction: column; align-items: stretch; gap: 4px; min-width: 0; padding: 0; text-align: left; border-radius: var(--r-sm); }
    .sp-cv { display: grid; place-items: center; aspect-ratio: 1; border-radius: var(--r-sm); overflow: hidden; background: var(--row); }
    .sp-cv img { width: 100%; height: 100%; object-fit: cover; }
    /* sans pochette : le nom en gros caractères sur un aplat, pas d'icône */
    .sp-type { white-space: pre-line; font: 750 17px/1.05 var(--font-num); letter-spacing: -.4px; text-transform: uppercase; padding: 8px; align-self: end; justify-self: start; }
    #panel .sp-t[data-uri="spotify:collection:tracks"] .sp-cv { background: var(--accent); color: var(--accent-fg); }
    /* survol : contour net (pas d'ombre ni d'agrandissement) ; appui : contour épais */
    .sp-t:hover .sp-cv, .sp-r:hover .sp-cv { outline: 2px solid var(--fg); outline-offset: -2px; }
    .sp-t:active .sp-cv, .sp-r:active .sp-cv { outline: 4px solid var(--fg); outline-offset: -4px; }
    .sp-t.go .sp-cv { outline: 3px solid var(--accent); outline-offset: -3px; }
    .sp-n { font-size: 12px; font-weight: 650; line-height: 1.2; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .sp-t small { margin-top: -3px; font-size: 10.5px; color: var(--fg3); }
    .sp-plus .sp-cv { background: none; outline: 2px dashed var(--tile-line); outline-offset: -2px; font: 300 34px var(--font-num); color: var(--fg2); }
    .sp-plus .sp-n { color: var(--fg2); font-weight: 500; }
    /* lien en cours de lecture : bloc vide à la place de la pochette, à la taille de la tuile qui arrive */
    .sp-wait .sp-cv { background: repeating-linear-gradient(-45deg, var(--row) 0 8px, var(--hover) 8px 16px); }
    .sp-wait .sp-n { color: var(--fg2); font-weight: 500; }
    .sp-add { display: grid; grid-template-columns: 1fr auto auto; gap: 6px; }
    .sp-add input { min-width: 0; height: 56px; padding: 0 18px; border-radius: var(--r-ctl); border: 2px solid var(--fg); background: var(--row); color: var(--fg); font: 13px var(--font); outline: none; }
    .sp-add button { height: 56px; padding: 0 18px; border-radius: var(--r-ctl); font-weight: 650; background: var(--hover); }
    .sp-err { grid-column: 1 / -1; font-size: 11.5px; color: var(--bad); line-height: 1.35; }
    .sp-rec .sec-h { padding: 4px 0 6px; }
    .sp-recl { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
    .sp-r { display: flex; align-items: center; gap: 8px; height: 56px; padding: 0 6px 0 0; min-width: 0; border-radius: var(--r-sm); background: var(--row); text-align: left; }
    .sp-r .sp-cv { width: 56px; height: 56px; flex: none; border-radius: var(--r-sm) 0 0 var(--r-sm); }
    .sp-r .sp-type { font-size: 11px; padding: 5px; }
    .sp-rt { display: flex; flex-direction: column; min-width: 0; line-height: 1.25; } .sp-rt b { font-size: 12px; } .sp-rt small { font-size: 10.5px; color: var(--fg3); }
    .sp-none { display: flex; flex-direction: column; align-items: flex-start; gap: 8px; padding: 6px 16px 16px; }
    .sp-none b { font-size: 14px; } .sp-none span { font-size: 12px; color: var(--fg2); line-height: 1.45; }
    .sp-none .btn { height: 44px; padding: 0 16px; }
  `;
  document.head.appendChild(css);
})();
