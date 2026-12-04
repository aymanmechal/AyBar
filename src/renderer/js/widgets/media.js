// Média : tuile « Lecture en cours » et son panneau (image ou aperçu en direct, progression, commandes,
// volume de l'app qui joue, choix de la source).
(() => {
  const { clamp, slider, sliderHtml } = AY;
  const sys = AY.sys, { volIcon, volStep, toggleMute } = sys;
  // sources (voir « Sources » ci-dessous) ; S.mix : dernier état du mélangeur, pour le son de l'app qui joue
  const S = { media: null, mediaList: null, mix: null };

  Icons.add({
    skipBack: '<polygon points="19 20 9 12 19 4 19 20"/><line x1="5" x2="5" y1="19" y2="5"/>',
    music: '<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>',
    image: '<rect width="18" height="18" x="3" y="3" rx="2" ry="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/>',
    monitorPlay: '<path d="M10 7.75a.75.75 0 0 1 1.142-.638l3.664 2.249a.75.75 0 0 1 0 1.278l-3.664 2.25a.75.75 0 0 1-1.142-.64z"/><path d="M12 17v4"/><path d="M8 21h8"/><rect x="2" y="3" width="20" height="14" rx="2"/>',
  });

  // ================= Sources : une par app / onglet qui joue =================
  // S.media = la source suivie : celle choisie par l'utilisateur tant qu'elle existe, sinon celle qui joue
  // (de préférence celle déjà affichée), sinon la source courante de Windows. S.mediaList = toutes les sources.
  let mediaPick = '';
  // source qu'on vient de mettre en pause depuis AyBar : le widget la garde un moment (un second clic la relance)
  let mediaHold = { id: '', until: 0 };
  // position demandée à l'instant : Windows met parfois quelques secondes à renvoyer la nouvelle
  let seekHold = { id: '', pos: 0, at: 0 };
  // image d'une source, chargée une fois : sa forme (largeur / hauteur), puis ok ou illisible
  const arts = new Map();
  const artInfo = (url) => {
    if (!arts.has(url)) {
      const a = { ratio: 1, ok: false, bad: false }, im = new Image();
      arts.set(url, a);
      im.onload = () => { Object.assign(a, { ratio: im.naturalWidth / Math.max(1, im.naturalHeight), ok: true }); AY.bus.emit('media', S.media); };
      im.onerror = () => { a.bad = true; AY.bus.emit('media', S.media); };
      im.src = url;
    }
    return arts.get(url);
  };
  const ratioOf = (url) => (url ? artInfo(url).ratio : 1);
  // pochette ou miniature utilisable (une image illisible compte comme absente)
  const artOf = (m) => (m.art && !artInfo(m.art).bad ? m.art : '');
  // vidéo (YouTube, Twitch…) : miniature large, ou onglet de navigateur d'un site vidéo
  const isVideo = (m) => !!m && (ratioOf(m.art) > 1.25 || (m.browser && /youtube|twitch|vimeo|dailymotion/i.test(m.winTitle || '')));
  // source purement audio (Spotify, Deezer…, musique avec pochette) : la pochette seule, sans choix Image / Vidéo
  const AUDIO_APPS = /spotify|deezer|tidal|itunes|applemusic|amazon ?music|foobar|aimp|winamp|musicbee|soundcloud/i;
  const audioOnly = (m) => !!m && !isVideo(m) && (!!artOf(m) || AUDIO_APPS.test(`${m.app} ${m.exe || ''} ${m.browser ? m.winTitle || '' : ''}`));
  const appLabel = (id) => {
    const s = String(id || '').toLowerCase();
    if (s.includes('spotify')) return 'Spotify';
    if (s.includes('chrome')) return 'Google Chrome';
    if (s.includes('msedge')) return 'Microsoft Edge';
    if (s.includes('firefox') || s === '308046b0af4a39cb') return 'Firefox';
    if (s.includes('zunemusic') || s.includes('media')) return 'Lecteur multimédia';
    if (s.includes('zunevideo')) return 'Films et TV';
    return String(id || '').replace(/\.exe$/i, '').split(/[!\\]/).pop();
  };
  const appImg = (m, size) => (m.icon ? `<img src="${m.icon}" draggable="false" alt="">` : Icons.get('music', size));
  // Logo des sites connus : un onglet de navigateur sans image montre le site plutôt que le navigateur
  const svgUrl = (body, vb) => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="${vb}">${body}</svg>`);
  const SITES = [
    [/youtube/i, svgUrl('<rect y="4" width="28" height="20" rx="6" fill="#f00"/><path d="M11 9.5v9l7.8-4.5z" fill="#fff"/>', '0 0 28 28')],
    [/twitch/i, svgUrl('<path d="M3 1 1 6v18h6v3.5h3.5L14 24h5l6-6V1z" fill="#9146ff"/><path d="M5 3h18v14l-4 4h-5.5L10 24.5V21H5z" fill="#fff"/><path d="M11 7.5h2.5v6.5H11zm6 0h2.5v6.5H17z" fill="#9146ff"/>', '0 0 26 28')],
    [/netflix/i, svgUrl('<path d="M5 1h5v26.5L5 28zm13 0h5v27l-5-.5z" fill="#b1060f"/><path d="M5 1h5l13 27h-5z" fill="#e50914"/>', '0 0 28 29')],
    [/spotify/i, svgUrl('<circle cx="12" cy="12" r="12" fill="#1ed760"/><path d="M5.8 8.6c4-1.2 8.6-.8 12.2 1.3M6.5 12.2c3.4-1 7.1-.6 10.2 1.1M7.2 15.6c2.8-.7 5.7-.4 8.1.9" fill="none" stroke="#000" stroke-width="1.8" stroke-linecap="round"/>', '0 0 24 24')],
  ];
  const logoOf = (m) => (m.browser && (SITES.find(([re]) => re.test(m.winTitle || '')) || [])[1]) || m.icon || '';
  // sans image : logo de l'app (ou du site), centré sur un fond flou teinté de ses couleurs
  const logoHtml = (m, size, l = logoOf(m)) => (l ? `<img class="md-blur" src="${l}" alt=""><img class="md-ico" src="${l}" draggable="false" alt="">` : Icons.get('music', size));
  const artHtml = (m, size) => (artOf(m) ? `<img src="${artOf(m)}" draggable="false" alt="">` : logoHtml(m, size));
  const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  const posOf = (m) => clamp(m.playing && m.at ? m.pos + (Date.now() - m.at) / 1000 : m.pos, 0, m.dur > 0 ? m.dur : Infinity);
  const canSeek = (m) => !!(m && m.canSeek && m.dur > 1);
  const mediaView = () => (AY.config && AY.config.mediaView === 'image' ? 'image' : 'video');
  function setMediaView(v) {
    AY.config.mediaView = v; // tout de suite à l'écran, la config suit
    window.ay.setConfig({ mediaView: v });
    AY.bus.emit('media', S.media);
  }

  let mediaUsers = 0, mediaT = null;
  async function pollMedia() {
    try {
      const r = await window.ay.media();
      const list = ((r && r.sessions) || []).filter((m) => m.title || m.artist);
      if (mediaPick && !list.some((m) => m.id === mediaPick)) mediaPick = '';
      const now = Date.now();
      for (const x of list) if (x.id === seekHold.id && now - seekHold.at < 3000) { x.pos = seekHold.pos + (x.playing ? (now - seekHold.at) / 1000 : 0); x.at = now; }
      const cur = r && r.current;
      const shown = S.media && S.media.id, held = now < mediaHold.until && mediaHold.id;
      const m = list.find((x) => x.id === mediaPick) || list.find((x) => x.id === held) || list.find((x) => x.playing && x.id === shown)
        || list.find((x) => x.playing && x.id === cur) || list.find((x) => x.playing) || list.find((x) => x.id === cur) || list[0] || null;
      const key = (x) => JSON.stringify(x && { ...x, pos: 0, at: 0 });
      const prev = key(S.mediaList) + (S.media && S.media.id);
      S.mediaList = list;
      S.media = m;
      if (key(list) + (m && m.id) !== prev || m) AY.bus.emit('media', S.media);
    } catch {}
  }
  const useMedia = () => { if (!mediaUsers++) { pollMedia(); mediaT = setInterval(pollMedia, 2500); } return () => { if (!--mediaUsers) clearInterval(mediaT); }; };
  // commande sur une source (la suivie par défaut) ; lecture/pause et position appliquées tout de suite à l'écran
  async function mediaDo(cmd, m = S.media, pos = 0, val = '') {
    if (!m) return;
    if (cmd === 'toggle') { m.pos = posOf(m); m.at = Date.now(); m.playing = !m.playing; if (m === S.media) mediaHold = { id: m.id, until: Date.now() + 60e3 }; AY.bus.emit('media', S.media); }
    if (cmd === 'seek') { pos = clamp(pos, 0, m.dur); m.pos = pos; m.at = Date.now(); seekHold = { id: m.id, pos, at: m.at }; AY.bus.emit('media', S.media); }
    await window.ay.mediaCmd(cmd, m.id, pos, val);
    setTimeout(pollMedia, 300);
  }
  function mediaFollow(id) { mediaPick = id; S.media = (S.mediaList || []).find((x) => x.id === id) || S.media; AY.bus.emit('media', S.media); }

  // ---------- Son de l'app qui joue : sa session audio (même exe, sinon même nom) ----------
  const fileOf = (p) => String(p || '').split(/[\\/]/).pop().toLowerCase();
  function audioOf(m, apps) {
    if (!m || !apps) return null;
    const l = apps.filter((a) => !a.sys), ex = String(m.exe || '').toLowerCase(), name = appLabel(m.app).toLowerCase();
    return (ex && (l.find((a) => String(a.path).toLowerCase() === ex) || l.find((a) => fileOf(a.path) === fileOf(ex))))
      || l.find((a) => String(a.name).toLowerCase() === name) || null;
  }
  // état du mélangeur partagé par la tuile (molette) et le panneau, relu au plus une fois par « age » ms
  let mixAt = 0, mixP = null;
  const readMixer = (age) => {
    if (!mixP || Date.now() - mixAt > age) { mixAt = Date.now(); mixP = window.ay.audioFull().then((r) => (S.mix = r)).catch(() => S.mix || null); }
    return mixP;
  };
  const mediaAudio = () => audioOf(S.media, S.mix && S.mix.apps);
  function setAppAudio(a, { vol = null, mute = null }) {
    if (vol != null) { a.vol = clamp(Math.round(vol * 100) / 100); if (a.vol > 0 && a.mute && mute == null) mute = false; }
    if (mute != null) a.mute = mute;
    window.ay.audioSet({ target: 'app', key: a.key, vol: vol == null ? null : a.vol, mute });
    AY.bus.emit('media-audio', a);
  }
  const audioTip = (a) => `${a.name} · ${a.mute ? 'son coupé' : Math.round(a.vol * 100) + '\u202f%'}`;

  // clic droit sur la tuile : lecture, piste, aperçu, choix de la source
  const mediaActions = () => {
    const m = S.media; if (!m) return [];
    const acts = [
      { label: m.playing ? 'Pause' : 'Lecture', run: () => mediaDo('toggle') },
      { label: 'Suivant', enabled: !!m.canNext, run: () => mediaDo('next') },
      { label: 'Précédent', enabled: !!m.canPrev, run: () => mediaDo('prev') },
    ];
    if (!audioOnly(m)) acts.push({ label: 'Aperçu vidéo en direct', checked: mediaView() === 'video', run: () => setMediaView(mediaView() === 'video' ? 'image' : 'video') });
    const list = S.mediaList || [];
    if (list.length > 1) for (const x of list) acts.push({ group: 'Source', label: `${x.title || appLabel(x.app)} · ${appLabel(x.app)}`, checked: x.id === m.id, run: () => mediaFollow(x.id) });
    return acts;
  };

  // Image fixe des fenêtres : hwnd -> image, gardée tant que la fenêtre joue (fenêtre réduite : la dernière connue)
  const shots = new Map();
  const twitchShots = new Map(); // chaîne Twitch -> aperçu officiel du live

  // ================= Panneau Média =================
  // Zone d'image : en mode « vidéo », aperçu en direct de la fenêtre qui joue (Windows) ; dessous, et en mode « image » :
  // l'aperçu du live Twitch, la pochette ou une image fixe de la fenêtre, sinon la grande icône de l'app sur un fond flou.
  // Fenêtre réduite (plus d'aperçu en direct possible) : la dernière image de la fenêtre, avec un badge pour la ramener.
  function mediaPanel(p, ctx) {
    if (!S.media && !AY.spotify.installed) { ctx.closePanel(); return null; } // Spotify installé : ses tuiles restent utiles
    const viewSeg = `<span class="md-view" role="group" aria-label="Affichage de la zone d'image">
      <button data-view="image" title="Image : pochette ou image fixe" aria-label="Image">${Icons.get('image', 14)}</button>
      <button data-view="video" title="Vidéo : aperçu en direct de la fenêtre" aria-label="Vidéo">${Icons.get('monitorPlay', 14)}</button></span>`;
    p.innerHTML = `${ctx.ui.head(Icons.get('music', 16), 'Lecture en cours', '', viewSeg)}<div class="md-p">
      <div class="md-stage"><div class="md-art"></div><span class="md-app"></span><span class="md-min">Réduite · clic pour l'afficher</span></div>
      <div class="md-info"><b class="ellipsis"></b><span class="ellipsis"></span></div>
      <div class="md-seek" aria-label="Position dans la piste" aria-keyshortcuts="ArrowLeft ArrowRight"><div class="md-prog"><i></i></div><span class="md-at num" hidden></span></div>
      <div class="md-times num"><span></span><span></span></div>
      <div class="md-ctl"><button data-c="prev" aria-label="Précédent" title="Précédent">${Icons.get('skipBack', 20)}</button><button data-c="toggle" class="md-play" aria-keyshortcuts="Space"></button><button data-c="next" aria-label="Suivant" title="Suivant">${Icons.get('skip', 20)}</button></div>
      <div class="md-vol" hidden>${sliderHtml('md-sl', volIcon(null, 17), '')}</div></div>
      <div class="md-none" hidden>${Icons.get('music', 26)}<b>Rien ne joue</b><span>Lance une musique ou une vidéo : elle s'affichera ici</span></div>
      <div class="md-srcs" hidden><div class="sec-h">Sources</div><div class="md-list"></div></div>`;
    const $ = (s) => p.querySelector(s);
    const stage = $('.md-stage'), art = $('.md-art'), list = $('.md-list'), seek = $('.md-seek'), info = $('.md-info');
    const [tA, tB] = p.querySelectorAll('.md-times span');
    let shown = '', rowsKey = '', title = '', live = false;
    let drag = null, hover = null; // position visée en glissant / survolée (secondes)

    // ---- volume de l'app qui joue ----
    let aud = null;
    const vol = slider($('.md-sl'), {
      get: () => (aud ? aud.vol : 0),
      onSet: (v) => { if (aud) { setAppAudio(aud, { vol: v }); } },
      onMute: () => { if (aud) setAppAudio(aud, { mute: !aud.mute }); },
    });
    vol.setAttribute('aria-keyshortcuts', 'ArrowUp ArrowDown M');
    const drawVol = () => {
      aud = mediaAudio();
      $('.md-vol').hidden = !aud || !S.media;
      if (!aud) return;
      vol.setAttribute('aria-label', `Volume de ${aud.name}`);
      vol.querySelector('.sl-name').textContent = aud.name;
      vol.querySelector('.sl-ico').innerHTML = volIcon(aud, 17);
      vol.querySelector('.sl-ico').title = aud.mute ? 'Rétablir le son (M)' : 'Couper le son (M)';
      vol.classList.toggle('muted', !!aud.mute);
      vol.sync(aud.vol);
    };

    const drawProg = () => {
      const m = S.media; if (!m) return;
      const show = m.dur > 1, pos = drag ?? posOf(m);
      seek.style.visibility = $('.md-times').style.visibility = show ? '' : 'hidden';
      seek.classList.toggle('can', canSeek(m));
      seek.classList.toggle('drag', drag != null);
      $('.md-prog i').style.width = `${show ? clamp(pos / m.dur) * 100 : 0}%`;
      tA.textContent = show ? clock(pos) : '';
      // au survol : temps restant à la place de la durée
      tB.textContent = !show ? '' : hover != null || drag != null ? `−${clock(Math.max(0, m.dur - pos))}` : clock(m.dur);
      if (canSeek(m)) {
        seek.setAttribute('role', 'slider'); seek.tabIndex = 0;
        seek.setAttribute('aria-valuemin', 0); seek.setAttribute('aria-valuemax', Math.round(m.dur)); seek.setAttribute('aria-valuenow', Math.round(pos));
        seek.setAttribute('aria-valuetext', `${clock(pos)} sur ${clock(m.dur)}`);
      } else { seek.removeAttribute('role'); seek.removeAttribute('tabindex'); }
      const at = $('.md-at'), t = drag ?? hover;
      at.hidden = t == null || !canSeek(m);
      if (!at.hidden) { at.textContent = clock(t); at.style.left = `${clamp(t / m.dur) * 100}%`; }
    };

    // image sous l'aperçu : vidéo réduite ou en mode Vidéo = dernière image de la fenêtre, sinon la pochette d'abord
    const useFrame = (m) => !!m.hwnd && !audioOnly(m) && (isVideo(m) || !artOf(m)) && (mediaView() === 'video' || m.minimized);
    // nouvelle image en fondu par-dessus l'ancienne, une fois décodée (jamais de passage par le noir) ;
    // sans image utilisable : le logo de l'app, qui reste dessous tant que l'image se charge
    let artKey = '';
    const layer = (cls, html) => { const l = document.createElement('div'); l.className = 'md-lay ' + cls; l.innerHTML = html; return l; };
    const paintArt = (m, wide) => {
      const cover = artOf(m);
      const src = twitchShots.get(m.twitch) || (useFrame(m) && shots.get(m.hwnd)) || cover;
      // miniature 4:3 à bandes noires (YouTube) : remplit la zone 16:9 au lieu d'y être réduite
      const fill = wide && !!src && src === cover && ratioOf(src) > 1.25 && ratioOf(src) < 1.45;
      const key = [wide, fill, src || logoOf(m)].join('|');
      if (key === artKey) return;
      const first = !artKey;
      artKey = key;
      const lay = src ? layer(fill ? 'fill' : '', (wide ? `<img class="md-blur" src="${src}" alt="">` : '') + `<img src="${src}" draggable="false" alt="">`)
        : layer('ico', logoHtml(m, 40));
      const show = (l) => { stage.classList.toggle('ico', l.classList.contains('ico')); art.append(l); };
      // pochette pas encore chargée à l'ouverture : le logo d'abord
      if (first && src === cover && cover && !artInfo(cover).ok) show(layer('ico', logoHtml(m, 40)));
      else if (first) { show(lay); return; }
      lay.classList.add('x');
      const im = lay.querySelector('img:not(.md-blur)');
      (im ? im.decode() : Promise.resolve()).then(() => {
        if (artKey !== key) return;
        show(lay);
        setTimeout(() => { while (lay.previousSibling) lay.previousSibling.remove(); }, 500);
      }, () => {}); // illisible : l'image est écartée (artOf) et le logo prend la place
    };

    const draw = () => {
      const m = S.media;
      $('.md-none').hidden = !!m;
      $('.md-p').hidden = !m;
      const music = audioOnly(m);
      $('.md-view').hidden = !m || music;
      if (!m) { $('.md-srcs').hidden = true; rowsKey = ''; shown = ''; return; }
      const view = mediaView();
      p.querySelectorAll('[data-view]').forEach((b) => { const on = b.dataset.view === view; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
      live = view === 'video' && !!m.hwnd && !m.minimized && !music;
      // 16:9 pour l'aperçu en direct, une vidéo, une image fixe ou une icône ; carré pour une pochette de musique
      const wide = (view === 'video' && !!m.hwnd && !music) || isVideo(m) || !artOf(m);
      stage.classList.toggle('video', wide);
      stage.classList.toggle('open', !!m.hwnd);
      stage.classList.toggle('min', !!(m.hwnd && m.minimized && wide));
      p.querySelector('.md-p').classList.toggle('paused', !m.playing);
      paintArt(m, wide);
      const look = m.id + (m.icon || '').length;
      if (look !== shown) { shown = look; ctx.set(p.querySelector('.md-stage .md-app'), appImg(m, 13)); }
      stage.title = m.hwnd ? `${m.minimized ? 'Afficher' : 'Ouvrir'} ${appLabel(m.app)}` : '';
      p.querySelector('.md-stage .md-app').title = appLabel(m.app);
      if (m.title !== title) {
        // changement de morceau : le texte arrive en fondu
        if (title) { info.classList.remove('in'); void info.offsetWidth; info.classList.add('in'); }
        title = m.title;
      }
      $('.md-info b').textContent = m.title || 'Lecture en cours';
      $('.md-info span').textContent = [m.artist, appLabel(m.app)].filter(Boolean).join(' · ');
      const play = $('.md-play');
      play.innerHTML = Icons.get(m.playing ? 'pauseFill' : 'playFill', 24);
      play.setAttribute('aria-label', m.playing ? 'Pause' : 'Lecture');
      play.title = `${m.playing ? 'Pause' : 'Lecture'} (Espace)`;
      $('[data-c=next]').disabled = !m.canNext;
      $('[data-c=prev]').disabled = !m.canPrev;
      drawProg();
      drawVol();
      // sources (dès qu'il y en a plusieurs) : choisir celle que suit le widget, lecture / pause de chacune
      const all = S.mediaList || [];
      $('.md-srcs').hidden = all.length < 2;
      const rk = all.map((x) => [x.id, x.title, x.playing, artOf(x).length, logoOf(x).length].join('|')).join('/') + m.id;
      if (rk === rowsKey) return;
      rowsKey = rk;
      list.innerHTML = all.map((x) => `<div class="md-src${x.id === m.id ? ' cur' : ''}${x.playing ? ' on' : ''}" data-id="${AY.esc(x.id)}" role="button" tabindex="0" aria-current="${x.id === m.id}">
          <span class="md-sart"><span class="md-simg">${artHtml(x, 16)}</span>${artOf(x) ? `<span class="md-app">${appImg(x, 10)}</span>` : ''}</span>
          <span class="md-st"><b class="ellipsis">${AY.esc(x.title || appLabel(x.app))}</b><small class="ellipsis">${x.playing ? '<i class="md-eq"><i></i><i></i><i></i></i>' : ''}${AY.esc(appLabel(x.app))}${x.playing ? '' : ' · en pause'}</small></span>
          <button class="md-spp" aria-label="${x.playing ? 'Pause' : 'Lecture'} : ${AY.esc(x.title || appLabel(x.app))}">${Icons.get(x.playing ? 'pauseFill' : 'playFill', 14)}</button></div>`).join('');
    };
    p.querySelectorAll('[data-c]').forEach((b) => (b.onclick = () => mediaDo(b.dataset.c)));
    p.querySelectorAll('[data-view]').forEach((b) => (b.onclick = () => { if (mediaView() !== b.dataset.view) setMediaView(b.dataset.view); }));
    list.addEventListener('click', (e) => {
      const row = e.target.closest('.md-src'); if (!row) return;
      const x = (S.mediaList || []).find((s) => s.id === row.dataset.id); if (!x) return;
      if (e.target.closest('.md-spp')) mediaDo('toggle', x); else mediaFollow(x.id);
    });
    list.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target.classList.contains('md-src')) { e.preventDefault(); mediaFollow(e.target.dataset.id); } });
    // un clic sur l'image ramène la fenêtre qui joue
    stage.addEventListener('click', () => { const m = S.media; if (m && m.hwnd) window.ay.raiseWindow(m.hwnd); });

    // ---- barre de progression : clic ou glisser pour se déplacer (si la source le permet) ----
    const timeAt = (e) => AY.ratioAt(seek, e) * S.media.dur;
    seek.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || drag != null || !canSeek(S.media)) return;
      e.preventDefault(); AY.dragBar(seek, e, (ev) => { if (S.media) { drag = timeAt(ev); drawProg(); } }, (ev) => {
        const t = drag; drag = null;
        // relâché : on va à la position ; glisser annulé par le système : on ne bouge pas
        if (t != null && S.media && ev && ev.type !== 'pointercancel') mediaDo('seek', S.media, t);
        drawProg();
      });
    });
    seek.addEventListener('pointermove', (e) => { if (drag == null && S.media && S.media.dur > 1) { hover = timeAt(e); drawProg(); } });
    seek.addEventListener('pointerleave', () => { hover = null; drawProg(); });

    // ---- clavier : Espace = lecture/pause, ←/→ = -10/+10 s, ↑/↓ = volume de l'app, M = muet ----
    const onKey = (e) => {
      const m = S.media;
      if (!m || e.defaultPrevented || e.ctrlKey || e.altKey || e.metaKey || !e.target.closest || e.target.closest('input, textarea, .sl')) return;
      const k = e.key;
      if (k === ' ') { if (e.target.closest('button')) return; mediaDo('toggle'); }
      else if ((k === 'ArrowLeft' || k === 'ArrowRight') && canSeek(m)) mediaDo('seek', m, posOf(m) + (k === 'ArrowLeft' ? -10 : 10));
      else if ((k === 'ArrowUp' || k === 'ArrowDown') && aud) setAppAudio(aud, { vol: aud.vol + (k === 'ArrowUp' ? 0.05 : -0.05) });
      else if ((k === 'm' || k === 'M') && aud) setAppAudio(aud, { mute: !aud.mute });
      else return;
      e.preventDefault();
    };
    document.addEventListener('keydown', onKey);

    // Aperçu en direct de la fenêtre qui joue (Windows : miniature DWM posée sur la zone 16:9, qui suit le panneau).
    // L'image fixe reste dessous : elle reprend la place si la fenêtre est réduite, fermée ou l'aperçu refusé.
    let pvKey = '', pvAt = 0, pvBusy = false;
    const preview = async () => {
      const m = S.media;
      const on = !!(m && live && p.classList.contains('show') && !document.hidden);
      if (!on) {
        if (pvKey) { pvKey = ''; stage.classList.remove('live'); window.ay.mediaPreview(null); }
        return;
      }
      const r = stage.getBoundingClientRect();
      const key = [m.hwnd, r.left, r.top, r.width, r.height, window.screenX, window.screenY].map(Math.round).join(',');
      if (pvBusy || (key === pvKey && Date.now() - pvAt < 1200)) return;
      pvBusy = true; pvKey = key; pvAt = Date.now();
      try {
        const res = await window.ay.mediaPreview({ hwnd: m.hwnd, x: r.left, y: r.top, w: r.width, h: r.height, r: parseFloat(getComputedStyle(stage).borderTopLeftRadius) || 0 });
        if (pvKey) stage.classList.toggle('live', !!(res && res.ok));
      } catch {} finally { pvBusy = false; }
    };
    // un clic dans le panneau active le dock, qui repasse devant l'aperçu : on le reposera au prochain tour
    const raise = () => { pvAt = 0; };
    p.addEventListener('pointerdown', raise);

    // image fixe de la fenêtre (pas de pochette, ou vidéo) : tout de suite, puis toutes les 10 s (panneau ouvert seulement)
    let alive = true, shotBusy = false;
    const takeShot = async () => {
      const m = S.media;
      if (!m || !m.hwnd || audioOnly(m) || (artOf(m) && !useFrame(m)) || twitchShots.has(m.twitch) || shotBusy || document.hidden) return;
      shotBusy = true;
      try {
        const url = await window.ay.mediaShot(m.hwnd, Math.round(stage.clientWidth * devicePixelRatio));
        if (url && alive) {
          for (const h of shots.keys()) if (!(S.mediaList || []).some((x) => x.hwnd === h)) shots.delete(h);
          shots.set(m.hwnd, url); draw();
        }
      } catch {} finally { shotBusy = false; }
    };
    // live Twitch : aperçu officiel relu toutes les 60 s (chaîne hors ligne : rien)
    const takeTwitch = async () => {
      const m = S.media;
      if (!m || !m.twitch || document.hidden) return;
      const url = await window.ay.mediaTwitch(m.twitch).catch(() => null);
      if (!alive) return;
      if (url) twitchShots.set(m.twitch, url); else twitchShots.delete(m.twitch);
      draw();
    };
    // son de l'app : relu toutes les 1,5 s, vu-mètre en direct dans la réglette
    const audio = async () => { await readMixer(1400); if (alive) drawVol(); };
    const peaks = async () => {
      if (!alive) return;
      if (aud && !aud.mute) {
        try { const pk = await window.ay.audioPeaks(); vol.querySelector('.sl-peak').style.width = `${clamp((pk && pk.apps[aud.key]) || 0) * 100}%`; } catch {}
      } else vol.querySelector('.sl-peak').style.width = '0';
      if (alive) setTimeout(peaks, 100);
    };
    const spotOff = AY.spotifyView(p, ctx, () => S.media, mediaDo);
    draw(); audio(); takeTwitch(); takeShot(); peaks();
    // source, fenêtre réduite / restaurée ou mode changés : image fixe tout de suite
    const stateOf = () => { const m = S.media; return m ? [m.id, m.minimized, mediaView()].join('|') : ''; };
    let lastState = stateOf(), lastTw = S.media && S.media.twitch;
    const onMedia = () => {
      draw();
      const st = stateOf(), tw = S.media && S.media.twitch;
      if (tw !== lastTw) { lastTw = tw; takeTwitch(); }
      if (st !== lastState) { lastState = st; takeShot(); }
    };
    const t = setInterval(() => { if (drag == null) drawProg(); }, 1000);
    const pv = setInterval(preview, 300);
    const ta = setInterval(audio, 1500);
    const ts = setInterval(takeShot, 10e3);
    const tt = setInterval(takeTwitch, 60e3);
    const offs = [
      ctx.bus.on('media', onMedia),
      ctx.bus.on('media-audio', drawVol),
      ctx.bus.on('config', onMedia),
    ];
    return () => {
      alive = false;
      [t, pv, ta, ts, tt].forEach(clearInterval); offs.forEach((f) => f()); spotOff();
      document.removeEventListener('keydown', onKey);
      p.removeEventListener('pointerdown', raise);
      if (pvKey) { pvKey = ''; window.ay.mediaPreview(null); }
      setTimeout(() => AY.bus.emit('media', S.media), 0); // la tuile « Rien ne joue » se range une fois le panneau fermé
    };
  }

  AY.register({
    id: 'media', icon: 'music', name: 'Lecture en cours', category: 'Système', tile: true, panelWidth: 300,
    actions: mediaActions,
    render(el, ctx) {
      el.innerHTML = `<span class="me-art"><span class="me-img"></span><span class="me-app"></span></span><div class="me-t"><b class="ellipsis"></b><span class="ellipsis"></span></div><button class="me-pp"></button><i class="me-bar"><i></i></i>`;
      const pp = el.querySelector('.me-pp'), bar = el.querySelector('.me-bar');
      pp.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); mediaDo('toggle'); });
      // replié en icône : l'icône est lecture/pause et un clic met en pause ou relance (le panneau reste au clic sur la tuile entière)
      el.addEventListener('click', (e) => {
        if (!el.classList.contains('fold') || !S.media) return;
        e.preventDefault(); mediaDo('toggle');
      });
      // molette : volume de l'app qui joue (sinon volume général) ; clic du milieu : couper / rétablir cette app
      const tip = (text) => { el.dataset.tip = text; AY.showTip(el); };
      el.addEventListener('wheel', async (e) => {
        e.preventDefault();
        const d = e.deltaY < 0 ? 0.02 : -0.02;
        await readMixer(5000);
        const a = mediaAudio();
        if (a) { setAppAudio(a, { vol: a.vol + d }); tip(audioTip(a)); return; }
        volStep(d);
        const o = sys.status && sys.status.audio && sys.status.audio.out;
        if (o) tip(`Volume · ${Math.round(o.vol * 100)}\u202f%`);
      }, { passive: false });
      el.addEventListener('auxclick', async (e) => {
        if (e.button !== 1) return;
        e.preventDefault();
        await readMixer(5000);
        const a = mediaAudio();
        if (a) { setAppAudio(a, { mute: !a.mute }); tip(audioTip(a)); } else toggleMute('out');
      });
      const drawBar = () => {
        const m = S.media;
        bar.hidden = !m || !(m.dur > 1);
        if (!bar.hidden) bar.firstChild.style.width = `${clamp(posOf(m) / m.dur) * 100}%`;
      };
      const draw = () => {
        const m = S.media;
        // plus rien ne joue, panneau ouvert : la tuile reste (le panneau y est accroché) et le dit
        el.classList.toggle('none', !m && !ctx.panelOpen && !AY.spotify.installed);
        el.classList.toggle('idle', !m);
        ctx.mini(el, m && { icon: m.playing ? 'pauseFill' : 'playFill' });
        drawBar();
        pp.hidden = !m;
        if (!m) {
          ctx.set(el.querySelector('.me-img'), Icons.get('music', 15)); ctx.set(el.querySelector('.me-app'), '');
          el.querySelector('.me-t b').textContent = 'Rien ne joue'; el.querySelector('.me-t span').textContent = AY.spotify.installed ? 'Spotify : playlists' : '';
          return;
        }
        el.classList.toggle('playing', !!m.playing);
        ctx.set(el.querySelector('.me-img'), artHtml(m, 15));
        ctx.set(el.querySelector('.me-app'), m.icon && artOf(m) ? appImg(m, 9) : '');
        el.querySelector('.me-t b').textContent = m.title || 'Lecture';
        el.querySelector('.me-t span').textContent = m.artist || appLabel(m.app);
        ctx.set(pp, Icons.get(m.playing ? 'pauseFill' : 'playFill', 13));
        pp.setAttribute('aria-label', m.playing ? 'Pause' : 'Lecture');
        const n = (S.mediaList || []).length, a = mediaAudio();
        el.dataset.tip = [m.title, m.artist, appLabel(m.app)].filter(Boolean).join(' · ') + (n > 1 ? ` · ${n} sources` : '') + (a && a.mute ? ' · son coupé' : '');
      };
      draw();
      const t = setInterval(() => { if (S.media && S.media.playing && !document.hidden) drawBar(); }, 1000);
      const stop = useMedia(); const offs = [ctx.bus.on('media', draw), ctx.bus.on('media-audio', draw)];
      return () => { offs.forEach((f) => f()); stop(); clearInterval(t); };
    },
    panel: mediaPanel,
  });

  const css = document.createElement('style');
  css.textContent = `
    /* média */
    .w-media { width: calc(176 * var(--u)); padding-left: 4px !important; gap: 7px !important; }
    .w-media.none { display: none !important; }
    .me-art { position: relative; width: calc(var(--item-h) - 8px); height: calc(var(--item-h) - 8px); flex: none; }
    .me-img { width: 100%; height: 100%; border-radius: calc(var(--tile-r) - 3px); overflow: hidden; display: grid; place-items: center; background: var(--hover); color: var(--fg2); transition: transform .35s var(--spring), filter .3s; }
    .me-img img { width: 100%; height: 100%; object-fit: cover; animation: md-fade .4s var(--ease) both; }
    .w-media:not(.playing) .me-img { transform: scale(.88); filter: saturate(.6); }
    .me-app:empty { display: none; }
    .me-app, .md-app { position: absolute; right: -3px; bottom: -3px; width: 14px; height: 14px; border-radius: 5px; display: grid; place-items: center; overflow: hidden;
      background: var(--panel); color: var(--fg2); box-shadow: 0 0 0 1.5px var(--tile, var(--panel)), 0 1px 3px rgba(0,0,0,.3); }
    .me-app img, .md-app img { width: 100%; height: 100%; object-fit: contain; }
    .me-t { flex: 1; min-width: 0; display: flex; flex-direction: column; line-height: 1.2; }
    .me-t b { font-size: 11.5px; } .me-t span { font-size: 10.5px; color: var(--fg2); }
    .me-pp { width: 24px; height: 24px; border-radius: 50%; background: var(--hover); display: grid; place-items: center; flex: none; }
    .me-pp:hover { background: var(--tile-hover); }
    .me-img .md-ico, .md-simg .md-ico { width: 72%; height: 72%; object-fit: contain; filter: drop-shadow(0 1px 2px rgba(0,0,0,.35)); }
    /* fond teinté par les couleurs du logo (tuile, liste des sources) */
    .me-img .md-blur, .md-simg .md-blur { filter: blur(8px) saturate(1.6) brightness(.75); transform: scale(2.2); }
    .w-media.idle .me-t b { color: var(--fg2); font-weight: 600; }
    /* fine barre de progression en bas de la tuile */
    .me-bar { position: absolute; left: 10px; right: 10px; bottom: 2px; height: 2px; border-radius: 2px; background: var(--hover); overflow: hidden; pointer-events: none; }
    .me-bar i { display: block; height: 100%; width: 0; background: var(--fg2); border-radius: 2px; transition: width 1s linear; }
    .w-media.playing .me-bar i { background: var(--accent); }
    /* média (panneau) */
    .md-p { padding: 2px 16px 14px; display: flex; flex-direction: column; gap: 10px; }
    .md-stage { position: relative; width: 100%; aspect-ratio: 1; transition: transform .45s var(--spring); }
    .md-stage.open { cursor: pointer; }
    .md-p.paused .md-stage:not(.video) { transform: scale(.9); }
    .md-art { position: absolute; inset: 0; border-radius: 14px; overflow: hidden; background: var(--row); display: grid; place-items: center; color: var(--fg3);
      box-shadow: 0 10px 28px rgba(0,0,0,.28), inset 0 0 0 1px var(--tile-line); transition: box-shadow .45s var(--ease); }
    body[data-scheme="light"] .md-art { box-shadow: 0 10px 26px rgba(0,0,0,.14), inset 0 0 0 1px var(--tile-line); }
    .md-p.paused .md-art { box-shadow: 0 4px 12px rgba(0,0,0,.18); }
    .md-art, .md-lay { grid-template: 100% / 100%; }
    .md-lay { grid-area: 1 / 1; width: 100%; height: 100%; display: grid; place-items: center; overflow: hidden; }
    .md-lay > * { grid-area: 1 / 1; }
    .md-lay.x { animation: md-fade .4s var(--ease) both; }
    .md-art img { width: 100%; height: 100%; object-fit: cover; animation: md-in .45s var(--ease) both; }
    .md-art .md-lay.x img { animation: none; }
    .md-stage .md-app { right: 8px; bottom: 8px; width: 26px; height: 26px; border-radius: 8px; padding: 3px; box-shadow: 0 2px 8px rgba(0,0,0,.35); }
    /* 16:9 : aperçu en direct par-dessus (Windows), image entière sur fond flou */
    .md-stage.video { aspect-ratio: 16 / 9; }
    .md-stage.video .md-art { border-radius: 12px; background: #000; }
    .md-stage.video .md-art img:not(.md-blur) { object-fit: contain; }
    .md-stage.video .md-lay.fill img:not(.md-blur) { object-fit: cover; }
    /* fenêtre réduite : badge discret sur la dernière image */
    .md-min { position: absolute; left: 8px; top: 8px; padding: 3px 8px; border-radius: 999px; font-size: 10.5px; font-weight: 600; color: #fff;
      background: rgba(0,0,0,.55); backdrop-filter: blur(8px); opacity: 0; transition: opacity .3s var(--ease); pointer-events: none; }
    .md-stage.min .md-min { opacity: 1; }
    .md-art .md-blur { object-fit: cover; filter: blur(18px) brightness(.55); transform: scale(1.2); }
    /* pas d'image : grand logo de l'app au centre, sur un fond flou teinté de ses couleurs (le badge en coin ferait doublon) */
    .md-stage.ico .md-art { background: var(--row); } .md-lay.ico > svg { width: 30%; height: 30%; }
    .md-lay.ico .md-blur { filter: blur(26px) saturate(1.6) brightness(.7); transform: scale(2.4); }
    .md-art .md-ico, .md-stage.video .md-art .md-ico { width: 38%; height: 38%; object-fit: contain; filter: drop-shadow(0 6px 16px rgba(0,0,0,.4)); }
    .md-stage.ico .md-app { display: none; }
    .md-info { display: flex; flex-direction: column; min-width: 0; } .md-info b { font-size: 15px; } .md-info span { font-size: 12.5px; color: var(--fg2); }
    .md-info.in { animation: md-in .45s var(--ease) both; }
    @keyframes md-in { from { opacity: 0; transform: translateY(3px); } }
    .md-art img.md-blur { animation-name: md-fade; }
    @keyframes md-fade { from { opacity: 0; } }
    /* progression : clic ou glisser pour se déplacer (zone de clic plus haute que la barre) */
    .md-seek { position: relative; padding: 6px 0; margin: -6px 0; outline: none; touch-action: none; }
    .md-seek.can { cursor: pointer; }
    .md-seek:focus-visible .md-prog { box-shadow: 0 0 0 2px var(--accent); }
    .md-prog { height: 4px; border-radius: 4px; background: var(--hover); overflow: hidden; transition: height .15s var(--ease); }
    .md-prog i { display: block; height: 100%; background: var(--fg); transition: width 1s linear; }
    .md-seek.can:hover .md-prog, .md-seek.drag .md-prog { height: 6px; margin-top: -1px; margin-bottom: -1px; }
    .md-seek.can:hover .md-prog i, .md-seek.drag .md-prog i { background: var(--accent); }
    .md-seek.drag .md-prog i { transition: none; }
    .md-at { position: absolute; bottom: 14px; transform: translateX(-50%); padding: 2px 6px; border-radius: 6px; font-size: 10.5px; font-weight: 650; background: var(--fg); color: #fff; pointer-events: none; white-space: nowrap; }
    body[data-scheme="dark"] .md-at { color: #111; }
    .md-times { display: flex; justify-content: space-between; font-size: 10.5px; color: var(--fg2); margin-top: -6px; }
    .md-ctl { display: flex; justify-content: center; align-items: center; gap: 18px; }
    .md-ctl button { width: 40px; height: 40px; border-radius: 50%; display: grid; place-items: center; transition: background .12s, opacity .12s; }
    .md-ctl button:hover { background: var(--hover); }
    .md-ctl button:disabled { opacity: .35; pointer-events: none; }
    .md-ctl .md-play { width: 50px; height: 50px; background: var(--fg); color: #fff; }
    body[data-scheme="dark"] .md-ctl .md-play { color: #111; }
    .md-ctl .md-play:hover { background: var(--fg); transform: scale(1.04); }
    /* son de l'app qui joue */
    .md-vol .sl { height: 32px; }
    /* image / vidéo (en-tête) */
    .md-view { display: inline-flex; padding: 2px; gap: 2px; border-radius: 9px; background: var(--row); box-shadow: inset 0 0 0 1px var(--tile-line); margin-right: 4px; }
    .md-view button { width: 26px; height: 22px; border-radius: 7px; display: grid; place-items: center; color: var(--fg3); transition: background .12s, color .12s; }
    .md-view button:hover { color: var(--fg); }
    .md-view button.on { background: var(--hover); color: var(--fg); }
    /* plus rien ne joue */
    .md-none { display: flex; flex-direction: column; align-items: center; gap: 6px; padding: 18px 20px 26px; text-align: center; color: var(--fg3); }
    .md-none b { color: var(--fg); font-size: 14px; } .md-none span { font-size: 12px; color: var(--fg2); }
    /* sources */
    .md-srcs { padding: 0 8px 10px; }
    .md-srcs .sec-h { padding: 4px 8px 6px; }
    .md-list { display: flex; flex-direction: column; gap: 2px; }
    .md-src { display: flex; align-items: center; gap: 10px; padding: 6px 8px; border-radius: 12px; cursor: pointer; transition: background .12s; min-width: 0; }
    .md-src:hover { background: var(--hover); }
    .md-src.cur { background: var(--row); box-shadow: inset 0 0 0 1px var(--tile-line); }
    .md-src:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
    .md-sart { position: relative; width: 34px; height: 34px; flex: none; }
    .md-simg { width: 100%; height: 100%; border-radius: 8px; overflow: hidden; background: var(--hover); color: var(--fg3); display: grid; place-items: center; }
    .me-img > *, .md-simg > * { grid-area: 1 / 1; }
    .md-simg img { width: 100%; height: 100%; object-fit: cover; }
    .md-sart .md-app { width: 15px; height: 15px; border-radius: 5px; right: -4px; bottom: -4px; box-shadow: 0 0 0 1.5px var(--panel), 0 1px 3px rgba(0,0,0,.3); }
    .md-st { flex: 1; min-width: 0; display: flex; flex-direction: column; line-height: 1.25; }
    .md-st b { font-size: 12.5px; font-weight: 650; } .md-st small { font-size: 11px; color: var(--fg2); display: flex; align-items: center; gap: 5px; }
    .md-src.cur .md-st b { color: var(--accent); }
    body[data-scheme="light"] .md-src.cur .md-st b { color: var(--brand-light); }
    .md-spp { width: 28px; height: 28px; border-radius: 50%; display: grid; place-items: center; flex: none; background: var(--hover); color: var(--fg); transition: background .12s, transform .2s var(--spring); }
    .md-spp:hover { background: var(--tile-hover); } .md-spp:active { transform: scale(.9); }
    /* petit égaliseur : la source joue */
    .md-eq { display: inline-flex; align-items: flex-end; gap: 1.5px; height: 9px; flex: none; }
    .md-eq i { width: 2px; height: 100%; border-radius: 1px; background: var(--good); animation: md-eq 1s ease-in-out infinite; transform-origin: bottom; }
    .md-eq i:nth-child(2) { animation-delay: -.4s; } .md-eq i:nth-child(3) { animation-delay: -.7s; }
    @keyframes md-eq { 0%, 100% { transform: scaleY(.3); } 50% { transform: scaleY(1); } }
    @media (prefers-reduced-motion: reduce) { .md-eq i { animation: none; } .md-stage, .me-img, .md-prog, .md-prog i, .me-bar i { transition: none; } .md-art img, .md-lay.x, .md-info.in { animation: none; } .md-min { transition: none; } }
  `;
  document.head.appendChild(css);
})();
