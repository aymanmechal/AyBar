// Discord : icône comme une app, pastille des messages non lus (celle de Discord sur la barre Windows), clic = panneau comme les
// autres widgets : afficher ou lancer Discord, son de Discord (sa session dans le mélangeur), liens. Vocal (salon, personnes,
// micro, sourdine) seulement si l'utilisateur connecte sa propre app Discord (RPC local, voir features/discord/voice.js).
// PTB et Canary ne sont jamais proposées : seule installée, l'une d'elles sert de cible sans le dire.
(() => {
  const { esc } = AY;
  // logo de Discord (marque, dessiné en viewBox 24 : agrandi au viewBox 256 des icônes)
  Icons.add({
    discord: '<path stroke="none" transform="scale(10.667)" d="M20.317 4.37a19.79 19.79 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.865-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.74 19.74 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.058a.082.082 0 0 0 .031.056 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028 14.1 14.1 0 0 0 1.226-1.994.076.076 0 0 0-.041-.106 13.1 13.1 0 0 1-1.872-.892.077.077 0 0 1-.008-.128c.126-.094.252-.192.372-.291a.074.074 0 0 1 .078-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.009c.12.099.246.198.373.292a.077.077 0 0 1-.006.127 12.3 12.3 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.84 19.84 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.03zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z"/>',
  });
  const COLOR = '#5865F2';
  const DEV = 'https://discord.com/developers/applications';
  const INSTALL = 'https://discord.com/download';
  const isDiscord = (p) => /^discord(ptb|canary)?(\.exe)?$/i.test(String(p || '').split(/[\\/]/).pop());
  let wins = [];      // fenêtres de Discord ouvertes (PTB et Canary comptent aussi)
  let has = null;     // une version de Discord est installée (null : pas encore lu)
  let aud = null;     // session audio de Discord dans le mélangeur
  let loudSince = 0;  // début du son ininterrompu de Discord
  // vocal par le RPC (processus principal) ; « want » : changements demandés d'un clic, affichés tout de suite
  // jusqu'à la réponse de Discord, même si un état plus ancien arrive entre-temps (personne qui parle…)
  let real = { status: 'off', configured: false, members: [] }, want = {}, voice = real;
  const draft = { id: '', secret: '' }; // codes collés : en mémoire seulement, gardés si le panneau se ferme

  const applyVoice = () => { voice = { ...real, ...want }; AY.bus.emit('discord'); };
  window.ay.onDiscordVoice((v) => { real = v; applyVoice(); });
  window.ay.discordVoice().then((v) => { real = v; applyVoice(); }).catch(() => {});
  const rpcOn = () => voice.status === 'ready';
  const call = () => (rpcOn() ? voice.channel : null);
  const voiceCmd = (cmd, o) => window.ay.discordVoiceCmd({ cmd, ...o });
  const optimistic = (changes, cmd, o) => {
    Object.assign(want, changes);
    applyVoice();
    return voiceCmd(cmd, o).catch(() => false).finally(() => {
      for (const k of Object.keys(changes)) if (want[k] === changes[k]) delete want[k];
      applyVoice();
    });
  };
  // comme Discord : le micro d'une personne en sourdine paraît coupé, et le rétablir enlève aussi la sourdine
  const micOff = () => !!(voice.mute || voice.deaf);
  const setVoice = (s) => optimistic(s, 'settings', { set: s });
  const toggleMic = () => setVoice(micOff() ? { mute: false, deaf: false } : { mute: true });
  const toggleDeaf = () => setVoice({ deaf: !voice.deaf });
  const leave = () => optimistic({ channel: null }, 'leave');

  window.ay.onWindows((list) => { wins = list.filter((w) => isDiscord(w.path)); AY.bus.emit('discord'); });
  // pastille que Discord pose sur son bouton de la barre Windows (features/discord/badge.js), même réduit dans la zone de
  // notification : null = aucune, 0 = non lus sans nombre, 1 à 9, 10 = « 9+ »
  let badge = null;
  const setBadge = (n) => { badge = n; AY.bus.emit('discord'); };
  window.ay.onDiscordBadge(setBadge);
  AY.bus.on('store:discord.badges', () => AY.bus.emit('discord')); // pastilles réglées dans le panneau
  window.ay.discordBadge().then(setBadge).catch(() => {});
  const loadVersions = async () => { try { has = await window.ay.discordInfo(); } catch { has = false; } AY.bus.emit('discord'); };
  const loadAudio = async () => {
    let r; try { r = await window.ay.audioFull(); } catch { return; }
    aud = ((r && r.apps) || []).find((a) => !a.sys && (isDiscord(a.path) || /^discord/i.test(a.name))) || null;
    loudSince = aud && aud.active && !aud.mute ? loudSince || Date.now() : 0;
    AY.bus.emit('discord');
  };
  const setAudio = (o) => {
    if (!aud) return;
    if (o.vol != null) { aud.vol = Math.max(0, Math.min(1, o.vol)); if (aud.vol > 0 && aud.mute) o.mute = false; }
    if (o.mute != null) aud.mute = o.mute;
    window.ay.audioSet({ target: 'app', key: aud.key, vol: o.vol == null ? null : aud.vol, mute: o.mute == null ? null : o.mute });
    AY.bus.emit('discord');
  };

  // Pastille de Discord d'abord ; sinon le titre de la fenêtre : « (3) Discord | #général » = 3 mentions ou messages privés
  // non lus, « • Discord » = messages non lus. Une fenêtre qui clignote (nouveau message, appel) compte aussi comme non lue.
  const unread = () => {
    if (badge != null) return { n: badge, more: badge >= 10 };
    for (const w of wins) { const m = /^\((\d+)\)/.exec(w.title || ''); if (m) return { n: +m[1] }; }
    return wins.some((w) => /^•/.test(w.title || '') || w.flash) ? { n: 0 } : null;
  };
  // son ininterrompu depuis 15 s : très probablement un appel vocal (une notification dure moins d'une seconde)
  // connecté au RPC : on sait vraiment s'il est en vocal, l'estimation par le son ne sert plus
  const inVoice = () => !rpcOn() && !!loudSince && Date.now() - loudSince > 15e3;
  const installed = () => wins.length > 0 || !!has;
  const running = () => wins.length > 0 || badge != null; // la pastille vient aussi d'un Discord réduit dans la zone de notification
  const count = (u) => (u.more ? '9+' : u.n > 99 ? '99+' : String(u.n));
  // Une couleur = un sens, sur la tuile comme dans le panneau. Rouge en haut à droite : à lire (chiffre = mentions et
  // messages privés, point seul = messages dans tes serveurs sans mention). Vert en bas à gauche : en vocal.
  const unreadText = (u) => (u.n ? `${count(u)} mention${u.n > 1 ? 's' : ''} ou message${u.n > 1 ? 's' : ''} privé${u.n > 1 ? 's' : ''}` : 'Messages dans tes serveurs, sans mention');
  // ce que la tuile montre, selon les réglages des pastilles (discord-badges.js)
  const shown = () => { const u = unread(), s = AY.discordBadges.get(); return u && (u.n ? s.mentions : s.unread) ? u : null; };
  const voiceShown = () => { const s = AY.discordBadges.get(); return s.voice && (!!call() || (s.guess && inVoice())); };
  const state = () => {
    const u = shown();
    if (u) return unreadText(u);
    if (inVoice()) return 'Appel probable (son continu)';
    if (running()) return 'Ouvert';
    return has == null ? '' : installed() ? 'Fermé' : 'Non installé';
  };

  // Afficher : la fenêtre revient au premier plan ; sans fenêtre, l'app est lancée (ou ramenée depuis la zone de notification).
  // « Lancer » plutôt qu'« Ouvrir » : le clic droit propose déjà « Ouvrir « Discord » » pour le panneau.
  const showLabel = () => (wins.length ? 'Afficher Discord' : 'Lancer Discord');
  const show = () => (wins.length ? window.ay.raiseWindow(wins[0].hwnd) : window.ay.discordOpen());
  const logo = (size) => `<span class="dc-logo" style="width:${size}px;height:${size}px">${Icons.get('discord', Math.round(size * 0.62))}</span>`;
  const volIcon = (a, s) => Icons.get(a.mute || a.vol === 0 ? 'volx' : a.vol < 0.5 ? 'vol1' : 'vol2', s);

  // ---------- Vocal (RPC) ----------
  let setupOpen = false; // guide de connexion déplié (ouvert d'office s'il reste des codes collés)
  const SETUP_SHORT = `<div class="dc-setup short"><p>Vois ton salon vocal et coupe ton micro d'ici, sans ouvrir Discord.</p>
      <button class="btn small" data-v="setup">Configurer (2 min)</button></div>`;
  const SETUP = `<div class="dc-setup">
      <ol><li>Ouvre <a href="#" data-url="${DEV}">Discord Developer Portal</a>, puis <b>New Application</b> (nom : AyBar).</li>
        <li>Onglet <b>OAuth2</b> : copie le <b>Client ID</b> et le <b>Client Secret</b> (Reset Secret). Dans <b>Redirects</b>, ajoute <code>http://localhost</code>.</li>
        <li>Colle-les ici, puis clique sur <b>Autoriser</b> dans Discord.</li></ol>
      <input class="input dc-id" placeholder="Client ID" inputmode="numeric" spellcheck="false" autocomplete="off">
      <input class="input dc-secret" type="password" placeholder="Client Secret" spellcheck="false" autocomplete="off">
      <p class="dc-err"></p>
      <div class="dc-row"><button class="btn small primary" data-v="login">Connecter</button><button class="btn small" data-v="setup-no">Plus tard</button></div>
      <p class="dc-note">Codes chiffrés sur ce PC, jamais dans les sauvegardes.</p></div>`;
  const OUT = '<button class="dc-link" data-v="logout">Déconnecter AyBar</button>';
  const OUT_ASK = `<span class="dc-ask">Oublier tes codes ?<button class="dc-link bad" data-v="logout-yes">Oui</button><button class="dc-link" data-v="logout-no">Non</button></span>`;
  const memberIcon = (m) => (m.deaf ? Icons.get('headoff', 13) : m.mute ? Icons.get('micoff', 13) : '');
  const avatarHtml = (m) => (m.avatar ? `<img src="${esc(m.avatar)}" alt="">` : esc((String(m.name).trim()[0] || '?').toUpperCase()));
  const memberRow = (m) => `<div class="dc-m" data-uid="${esc(m.id)}"><span class="dc-av"></span><span class="dc-mn ellipsis"></span><span class="dc-mi"></span>
      ${m.me ? '' : `<input type="range" class="dc-mv" min="0" max="200" step="5" value="${m.volume}" aria-label="Volume de ${esc(m.name)}">`}</div>`;
  const iconBtn = (v, cls = '') => `<button class="dc-ib ${cls}" data-v="${v}"></button>`;
  const voiceMsg = () => ({
    connecting: 'Connexion à Discord…',
    authorizing: 'Clique sur « Autoriser » dans la fenêtre de Discord.',
    closed: 'Discord est fermé : AyBar se reconnecte tout seul dès qu\'il s\'ouvre.',
    ready: `Connecté${voice.user ? ' en tant que ' + voice.user : ''}. Tu n'es dans aucun salon vocal.`,
  })[voice.status] || '';
  const setupShown = () => setupOpen || !!(draft.id || draft.secret);
  function voiceHtml() {
    if (!voice.configured) return setupShown() ? SETUP : SETUP_SHORT;
    const c = call();
    return (c ? `<div class="dc-call"><div class="dc-ch"><span class="dc-chn"><b class="ellipsis">${esc(c.name)}</b>${c.guild ? `<span class="ellipsis">${esc(c.guild)}</span>` : ''}</span>
          <span class="dc-ctl">${iconBtn('mute')}${iconBtn('deaf')}${iconBtn('leave', 'dc-hang')}</span></div>
        <div class="dc-ms"></div></div>`
      : `<p class="dc-msg ${voice.status === 'error' ? 'bad' : ''}">${esc(voice.status === 'error' ? voice.error : voiceMsg())}</p>${voice.error && voice.status === 'closed' ? `<p class="dc-msg bad">${esc(voice.error)}</p>` : ''}`
        + (voice.status === 'error' ? '<button class="btn small primary dc-retry" data-v="retry">Réessayer</button>' : ''));
  }
  const tipBtn = (n, on, ic, tip) => {
    if (!n) return;
    n.classList.toggle('on', on);
    n.setAttribute('aria-pressed', String(on));
    if (n.dataset.ic !== ic) { n.dataset.ic = ic; n.innerHTML = Icons.get(ic, 17); }
    n.title = tip; n.setAttribute('aria-label', tip);
  };
  // Personnes du salon mises à jour sur place (lignes gardées, ajoutées ou retirées une à une) : rien ne clignote
  function drawMembers(list) {
    const rows = new Map([...list.children].map((r) => [r.dataset.uid, r]));
    voice.members.forEach((m, i) => {
      let row = rows.get(m.id);
      if (!row) {
        list.insertAdjacentHTML('beforeend', memberRow(m));
        row = list.lastElementChild;
        const r = row.querySelector('.dc-mv');
        if (r) r.oninput = () => voiceCmd('volume', { id: m.id, volume: +r.value });
      }
      rows.delete(m.id);
      if (list.children[i] !== row) list.insertBefore(row, list.children[i]);
      const key = m.name + '|' + (m.avatar || '');
      if (row.dataset.k !== key) {
        row.dataset.k = key;
        row.querySelector('.dc-av').innerHTML = avatarHtml(m);
        row.querySelector('.dc-mn').innerHTML = esc(m.name) + (m.me ? ' <small>(toi)</small>' : '');
      }
      // sa propre ligne suit le clic tout de suite (micro / sourdine demandés)
      const mute = m.me ? micOff() : m.mute, deaf = m.me ? !!voice.deaf : m.deaf;
      row.classList.toggle('talk', !!m.speaking);
      row.classList.toggle('silent', !!(mute || deaf));
      const mi = deaf ? 'd' : mute ? 'm' : '';
      if (row.dataset.mi !== mi) { row.dataset.mi = mi; row.querySelector('.dc-mi').innerHTML = memberIcon({ mute, deaf }); }
      const r = row.querySelector('.dc-mv');
      if (r) { if (document.activeElement !== r) r.value = m.volume; r.title = `Volume de ${m.name} : ${r.value}\u202f%`; }
    });
    for (const r of rows.values()) r.remove();
  }
  // reconstruit seulement si le salon ou l'état de la connexion changent
  function drawVoice(box, ctx) {
    const sig = [voice.configured, voice.status, voice.error, call() && call().id, setupShown()].join('|');
    if (box.dataset.sig !== sig) {
      box.dataset.sig = sig;
      box.innerHTML = voiceHtml();
      const q = (x) => box.querySelector(x);
      box.querySelectorAll('[data-url]').forEach((b) => (b.onclick = (e) => { e.preventDefault(); window.ay.open(b.dataset.url); ctx.closePanel(); }));
      const login = async () => {
        const err = await window.ay.discordVoiceLogin(draft.id, draft.secret).catch(() => 'Erreur inattendue');
        if (!err) { draft.id = ''; draft.secret = ''; setupOpen = false; }
        if (q('.dc-err')) q('.dc-err').textContent = err;
      };
      box.onclick = (e) => {
        const b = e.target.closest('[data-v]');
        if (!b) return;
        const v = b.dataset.v;
        if (v === 'setup' || v === 'setup-no') {
          setupOpen = v === 'setup';
          if (!setupOpen) { draft.id = ''; draft.secret = ''; }
          drawVoice(box, ctx);
          if (setupOpen && q('.dc-id')) q('.dc-id').focus();
        } else if (v === 'login') login();
        else if (v === 'retry') window.ay.discordVoiceConnect();
        else if (v === 'mute') toggleMic();
        else if (v === 'deaf') toggleDeaf();
        else if (v === 'leave') leave();
      };
      for (const [sel, k] of [['.dc-id', 'id'], ['.dc-secret', 'secret']]) {
        const i = q(sel);
        if (!i) continue;
        i.value = draft[k];
        i.oninput = () => { draft[k] = i.value; };
        i.onkeydown = (e) => { if (e.key === 'Enter') login(); };
      }
    }
    if (!call()) return;
    drawMembers(box.querySelector('.dc-ms'));
    tipBtn(box.querySelector('[data-v=mute]'), micOff(), micOff() ? 'micoff' : 'mic', micOff() ? 'Rétablir le micro' : 'Couper le micro');
    tipBtn(box.querySelector('[data-v=deaf]'), !!voice.deaf, voice.deaf ? 'headoff' : 'headphones', voice.deaf ? 'Désactiver la sourdine' : 'Sourdine (couper le son et le micro)');
    tipBtn(box.querySelector('[data-v=leave]'), false, 'hangup', 'Quitter le salon');
  }

  AY.register({
    id: 'discord', icon: 'discord', name: 'Discord', category: 'Apps', panelWidth: 340,
    actions: () => [
      ...(call() ? [
        { label: micOff() ? 'Rétablir le micro' : 'Couper le micro', run: toggleMic },
        { label: voice.deaf ? 'Désactiver la sourdine' : 'Sourdine', run: toggleDeaf },
        { label: 'Quitter le salon', run: leave },
      ] : []),
      has === false && !wins.length ? { label: 'Installer Discord', run: () => window.ay.open(INSTALL) } : { label: showLabel(), enabled: installed(), run: show },
      { label: aud && aud.mute ? 'Rétablir le son de Discord' : 'Couper le son de Discord', enabled: !!aud, run: () => setAudio({ mute: !aud.mute }) },
    ],
    render(el, ctx) {
      const draw = () => {
        const u = shown(), s = state(), c = call(), num = u && u.n && AY.discordBadges.get().number;
        const vc = !voiceShown() ? '' : c && voice.deaf ? `<i class="dc-vc off">${Icons.get('headoff', 11)}</i>` : c && micOff() ? `<i class="dc-vc off">${Icons.get('micoff', 11)}</i>` : '<i class="dc-vc"></i>';
        AY.discordBadges.style(el);
        ctx.set(el, `<span class="dc-ic">${logo(24)}${u ? `<i class="dc-badge ${num ? '' : 'dot'}">${num ? count(u) : ''}</i>` : ''}${vc}</span>`);
        el.dataset.tip = `Discord${s ? ' · ' + s : ''}${c ? ` · En vocal${voice.deaf ? ' (sourdine)' : voice.mute ? ' (micro coupé)' : ''} : ${c.name}` : ''}${aud ? ` · son ${aud.mute ? 'coupé' : Math.round(aud.vol * 100) + '\u202f%'}` : ''}`;
      };
      const off = ctx.bus.on('discord', draw);
      loadVersions(); loadAudio();
      const t = setInterval(() => { if (installed()) loadAudio(); }, 5000);
      const tv = setInterval(loadVersions, 5 * 60e3); // installé ou désinstallé entre-temps
      draw();
      return () => { off(); clearInterval(t); clearInterval(tv); };
    },
    panel(p, ctx) {
      let sig = '', sndSig = '', sl = null;
      // le son de Discord a sa propre partie : son arrivée ne reconstruit pas le panneau (rien ne saute)
      const drawSound = () => {
        const box = p.querySelector('.dc-snd');
        if (!box) return;
        if (sndSig !== String(!!aud)) {
          sndSig = String(!!aud); sl = null;
          box.innerHTML = aud ? AY.sliderHtml('dc-sl', volIcon(aud, 17), 'Discord') + '<p class="dc-voice"></p>'
            : '<p class="dc-empty">Rien pour l\'instant : le réglage apparaît dès que Discord joue un son (appel, notification).</p>';
          if (aud) sl = AY.slider(box.querySelector('.dc-sl'), { get: () => aud.vol, onSet: (v) => setAudio({ vol: v }), onMute: () => setAudio({ mute: !aud.mute }) });
        }
        if (!sl || !aud) return;
        sl.sync(aud.vol);
        sl.classList.toggle('muted', !!aud.mute);
        sl.querySelector('.sl-ico').innerHTML = volIcon(aud, 17);
        box.querySelector('.dc-voice').textContent = inVoice() ? `Son continu depuis ${Math.max(1, Math.round((Date.now() - loudSince) / 60e3))} min : appel probable.`
          : aud.mute ? 'Son de Discord coupé.' : '';
      };
      const links = '<div class="pf dc-links"><button class="dc-link" data-url="https://discord.com/app">Ouvrir dans le navigateur</button><button class="dc-link" data-url="https://discordstatus.com">État des serveurs</button></div>';
      const body = () => {
        if (has == null && !wins.length) return '<div class="dc-card dc-wait"><p class="dc-empty">Recherche de Discord sur ce PC…</p></div>';
        if (!installed()) {
          return `<div class="dc-card dc-help"><b>Discord n'est pas installé</b><p>${AY.win ? 'AyBar ne trouve pas Discord sur ce PC.' : 'AyBar ne trouve pas Discord (commande <code>discord</code> ou flatpak).'} Installe l'app officielle : elle apparaîtra ici toute seule.</p>
              <button class="btn small primary" data-act="install">Installer Discord</button></div>`;
        }
        return `<div class="dc-card dc-app"><span class="dc-dot"></span><span class="dc-app-t"><b class="dc-st ellipsis"></b><small class="dc-n ellipsis"></small></span>
              <button class="btn small primary" data-act="show"></button></div>`
          + ctx.ui.sec('Pastilles', '<div class="dc-bdg"></div>')
          + ctx.ui.sec('Vocal', '<div class="dc-card dc-vox"></div>', voice.configured ? `<span class="dc-outw">${OUT}</span>` : '')
          + ctx.ui.sec('Son', '<div class="dc-card dc-snd"></div>');
      };
      const draw = () => {
        const u = shown();
        const s = [has == null && !wins.length, installed(), voice.configured].join('|');
        if (s !== sig) {
          sig = s; sndSig = '';
          p.innerHTML = ctx.ui.head(logo(22), 'Discord') + body() + links;
          const q = (x) => p.querySelector(x);
          p.querySelectorAll('[data-url]').forEach((b) => (b.onclick = () => { window.ay.open(b.dataset.url); ctx.closePanel(); }));
          if (q('[data-act=install]')) q('[data-act=install]').onclick = () => { window.ay.open(INSTALL); ctx.closePanel(); };
          if (q('.dc-bdg')) AY.discordBadges.mount(q('.dc-bdg'));
          if (q('[data-act=show]')) q('[data-act=show]').onclick = () => { show(); ctx.closePanel(); };
          if (q('.dc-outw')) q('.dc-outw').onclick = (e) => {
            const v = e.target.closest('[data-v]') && e.target.closest('[data-v]').dataset.v;
            if (v === 'logout') q('.dc-outw').innerHTML = OUT_ASK;
            else if (v === 'logout-no') q('.dc-outw').innerHTML = OUT;
            else if (v === 'logout-yes') window.ay.discordVoiceLogout();
          };
        }
        if (!installed()) return;
        drawVoice(p.querySelector('.dc-vox'), ctx);
        const bs = AY.discordBadges.get();
        p.querySelector('.dc-dot').style.background = u ? bs.notif : voiceShown() ? bs.vocal : '';
        p.querySelector('.dc-st').textContent = running() ? 'Discord est ouvert' : 'Discord est fermé';
        const n = p.querySelector('.dc-n');
        n.textContent = u ? unreadText(u) : running() ? 'Rien de nouveau' : 'Aucune fenêtre ouverte';
        n.classList.toggle('bad', !!u);
        const sb = p.querySelector('[data-act=show]');
        sb.textContent = wins.length ? 'Afficher' : 'Lancer';
        sb.title = showLabel();
        drawSound();
      };
      draw();
      loadAudio();
      const t = setInterval(loadAudio, 1500);
      const off = ctx.bus.on('discord', draw);
      return () => { off(); clearInterval(t); };
    },
  });

  const css = document.createElement('style');
  css.textContent = `
    .dc-ic { position: relative; display: grid; flex: none; }
    .w-discord .dc-logo { width: calc(var(--item-h) - 10px) !important; height: calc(var(--item-h) - 10px) !important; border-radius: calc(var(--tile-r) - 3px); }
    .dc-logo { display: grid; place-items: center; flex: none; border-radius: 8px; color: #fff; background: ${COLOR}; box-shadow: inset 0 1px 0 rgba(255,255,255,.2); }
    .dc-badge { position: absolute; top: -4px; right: -5px; min-width: 16px; height: 16px; padding: 0 4px; box-sizing: border-box; transform-origin: top right; border-radius: 8px; background: var(--dcn, #f23f43); color: var(--dcn-t, #fff);
      font: 700 10px/16px system-ui, sans-serif; font-style: normal; text-align: center; box-shadow: 0 0 0 2px var(--panel, #000); }
    .dc-badge.dot { min-width: 9px; width: 9px; height: 9px; padding: 0; top: -2px; right: -3px; }
    .dc-vc { position: absolute; left: -3px; bottom: -3px; width: 9px; height: 9px; border-radius: 50%; transform-origin: bottom left; background: var(--dcv, var(--good)); box-shadow: 0 0 0 2px var(--panel, #000); }
    /* micro ou casque coupé : toujours vert (en vocal), avec l'icône barrée dedans */
    .dc-vc.off { left: -5px; bottom: -5px; width: 16px; height: 16px; display: grid; place-items: center; color: var(--dcv-t, #0b2e17); }
    [data-dc-size=s] .dc-badge, [data-dc-size=s] .dc-vc { scale: .8; }
    [data-dc-size=l] .dc-badge, [data-dc-size=l] .dc-vc { scale: 1.25; }
    /* Panneau : cartes à filet fin, 12 px du bord, contenu à 24 px (comme le panneau Claude) */
    .dc-card { margin: 0 12px; padding: 12px; border: 1px solid var(--sep); border-radius: var(--r-panel); background: var(--row); font-size: 12px; line-height: 1.45; }
    .dc-app { display: flex; align-items: center; gap: 12px; }
    .dc-dot { width: 8px; height: 8px; border-radius: 50%; flex: none; background: var(--fg3); }

    .dc-app-t { display: flex; flex-direction: column; flex: 1; min-width: 0; line-height: 1.3; }
    .dc-st { font-size: 13px; font-weight: 600; }
    .dc-n { color: var(--fg2); font-size: 11.5px; } .dc-n.bad { color: #f23f43; font-weight: 600; }
    .dc-app .btn { flex: none; min-width: 76px; }
    .dc-help b { font-size: 13px; }
    .dc-help p { margin: 6px 0 12px; color: var(--fg2); }
    .dc-empty { margin: 0; color: var(--fg2); }
    .dc-voice { margin: 8px 0 0; font-size: 11.5px; color: var(--fg2); } .dc-voice:empty { display: none; }
    .dc-outw .dc-link, .dc-ask { font-size: 11.5px; }
    .dc-ask { display: inline-flex; align-items: center; gap: 10px; color: var(--fg2); }

    .dc-setup.short { display: flex; align-items: center; gap: 12px; }
    .dc-setup.short p { flex: 1; margin: 0; color: var(--fg2); }
    .dc-setup.short .btn { flex: none; }
    .dc-setup ol { margin: 0 0 12px; padding-left: 18px; color: var(--fg2); }
    .dc-setup li + li { margin-top: 6px; }
    .dc-setup a { color: var(--accent); }
    .dc-setup .input { display: block; width: 100%; box-sizing: border-box; margin-bottom: 8px; }
    .dc-row { display: flex; gap: 8px; margin-top: 4px; }
    .dc-note { margin: 10px 0 0; font-size: 11px; color: var(--fg3); }
    .dc-err { margin: 0 0 8px; color: var(--bad); } .dc-err:empty { display: none; }
    .dc-msg { margin: 0; color: var(--fg2); } .dc-msg.bad { color: var(--bad); }
    .dc-msg + .dc-msg { margin-top: 6px; }
    .dc-retry { margin-top: 12px; }

    .dc-ch { display: flex; align-items: center; gap: 12px; }
    .dc-chn { display: flex; flex-direction: column; flex: 1; min-width: 0; line-height: 1.3; }
    .dc-chn b { font-size: 13px; font-weight: 600; }
    .dc-chn span { font-size: 11.5px; color: var(--fg2); }
    .dc-ctl { display: flex; gap: 8px; flex: none; }
    .dc-ib { display: grid; place-items: center; width: 32px; height: 32px; padding: 0; border: 0; border-radius: var(--r-ctl); cursor: pointer;
      background: var(--hover); color: var(--fg); }
    .dc-ib:hover { box-shadow: inset 0 0 0 1.5px var(--fg3); }
    .dc-ib.on { background: rgba(242,63,67,.16); color: #f23f43; box-shadow: inset 0 0 0 1.5px #f23f43; }
    .dc-ib.dc-hang { background: #da373c; color: #fff; }
    .dc-hang svg { transform: rotate(135deg); }
    .dc-ms { display: flex; flex-direction: column; gap: 2px; margin: 12px -6px 0; padding-top: 8px; border-top: 1px solid var(--sep); }
    .dc-m { display: flex; align-items: center; gap: 10px; height: 36px; padding: 0 6px; border-radius: var(--r-sm); }
    .dc-m:hover { background: var(--hover); }
    .dc-av { display: grid; place-items: center; flex: none; width: 24px; height: 24px; border-radius: 50%; overflow: hidden; background: ${COLOR}; color: #fff; font-weight: 700; font-size: 11px; box-shadow: 0 0 0 2px transparent; }
    .dc-av img { width: 100%; height: 100%; }
    .dc-m.talk .dc-av { box-shadow: 0 0 0 2px #23a55a; }
    .dc-m.silent .dc-mn { color: var(--fg2); }
    .dc-mn { flex: 1; min-width: 0; } .dc-mn small { color: var(--fg3); }
    .dc-mi { display: flex; color: #f23f43; } .dc-mi:empty { display: none; }
    .dc-mv { display: none; width: 90px; flex: none; margin: 0; }
    .dc-m:hover .dc-mv, .dc-mv:focus { display: block; }

    .dc-links { padding: 14px 18px 16px; }
    .dc-link { padding: 0; border: 0; background: none; color: var(--fg2); font: inherit; cursor: pointer; }
    .dc-link:hover { color: var(--fg); text-decoration: underline; }
    .dc-link.bad { color: var(--bad); }
  `;
  document.head.appendChild(css);
})();
