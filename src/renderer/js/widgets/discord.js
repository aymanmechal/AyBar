// Discord : icône comme une app, pastille des messages non lus (lue dans le titre de la fenêtre), clic pour ouvrir ou ramener Discord,
// panneau avec le son de Discord (sa session dans le mélangeur) et des liens. Vocal (salon, personnes, micro, sourdine) seulement
// si l'utilisateur connecte sa propre app Discord (RPC local, voir features/discord/voice.js).
(() => {
  const { esc } = AY;
  Icons.add({
    discord: '<path fill="currentColor" stroke="none" d="M20.317 4.37a19.79 19.79 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.865-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.74 19.74 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.058a.082.082 0 0 0 .031.056 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028 14.1 14.1 0 0 0 1.226-1.994.076.076 0 0 0-.041-.106 13.1 13.1 0 0 1-1.872-.892.077.077 0 0 1-.008-.128c.126-.094.252-.192.372-.291a.074.074 0 0 1 .078-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.009c.12.099.246.198.373.292a.077.077 0 0 1-.006.127 12.3 12.3 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.84 19.84 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.03zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z"/>',
    headoff: '<line x1="2" x2="22" y1="2" y2="22"/><path d="M3 14h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a9 9 0 0 1 2.6-6.4"/><path d="M8.5 3.7A9 9 0 0 1 21 12v5"/>',
  });
  const COLOR = '#5865F2';
  const DEV = 'https://discord.com/developers/applications';
  const INSTALL = 'https://discord.com/download';
  const isDiscord = (p) => /^discord(ptb|canary)?(\.exe)?$/i.test(String(p || '').split(/[\\/]/).pop());
  let wins = [];      // fenêtres de Discord ouvertes
  let versions = null; // versions installées [{ id, name }] (null : pas encore lu)
  let aud = null;      // session audio de Discord dans le mélangeur
  let loudSince = 0;   // début du son ininterrompu de Discord
  let voice = { status: 'off', configured: false, members: [] }; // vocal par le RPC (processus principal)

  window.ay.onDiscordVoice((v) => { voice = v; AY.bus.emit('discord'); });
  window.ay.discordVoice().then((v) => { voice = v; AY.bus.emit('discord'); }).catch(() => {});
  const rpcOn = () => voice.status === 'ready';
  const call = () => (rpcOn() ? voice.channel : null);
  const voiceCmd = (cmd, o) => window.ay.discordVoiceCmd({ cmd, ...o });

  window.ay.onWindows((list) => { wins = list.filter((w) => isDiscord(w.path)); AY.bus.emit('discord'); });
  const loadVersions = async () => { try { versions = await window.ay.discordInfo(); } catch { versions = []; } AY.bus.emit('discord'); };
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

  // Titre de la fenêtre : « (3) Discord | #général » = 3 mentions ou messages privés non lus ; « • Discord » = messages non lus.
  // Une fenêtre qui clignote (nouveau message, appel) compte aussi comme non lue.
  const unread = () => {
    for (const w of wins) { const m = /^\((\d+)\)/.exec(w.title || ''); if (m) return { n: +m[1] }; }
    return wins.some((w) => /^•/.test(w.title || '') || w.flash) ? { n: 0 } : null;
  };
  // son ininterrompu depuis 15 s : très probablement un appel vocal (une notification dure moins d'une seconde)
  // connecté au RPC : on sait vraiment s'il est en vocal, l'estimation par le son ne sert plus
  const inVoice = () => !rpcOn() && !!loudSince && Date.now() - loudSince > 15e3;
  const installed = () => wins.length > 0 || !!(versions && versions.length);
  const state = () => {
    const u = unread();
    if (u && u.n) return `${u.n} non lu${u.n > 1 ? 's' : ''}`;
    if (inVoice()) return 'Son en cours';
    if (u) return 'Nouveaux messages';
    if (wins.length) return 'Ouvert';
    return !versions ? '' : installed() ? 'Fermé' : 'Non installé';
  };

  // Ouvrir : la fenêtre existante revient au premier plan, sinon l'app est lancée (ou ramenée depuis la zone de notification)
  const open = async (id) => {
    if (wins.length && !id) return window.ay.raiseWindow(wins[0].hwnd);
    return window.ay.discordOpen(id);
  };
  const logo = (size) => `<span class="dc-logo" style="width:${size}px;height:${size}px">${Icons.get('discord', Math.round(size * 0.62))}</span>`;
  const volIcon = (a, s) => Icons.get(a.mute || a.vol === 0 ? 'volx' : a.vol < 0.5 ? 'vol1' : 'vol2', s);

  // ---------- Vocal (RPC) ----------
  const SETUP = `<div class="dc-setup">
      <p>Pour voir ton salon vocal et couper ton micro d'ici, connecte ta propre app Discord (gratuit, 2 minutes) :</p>
      <ol><li>Ouvre <a href="#" data-url="${DEV}">discord.com/developers/applications</a> → <b>New Application</b> (nom : AyBar).</li>
        <li>Onglet <b>OAuth2</b> : copie le <b>Client ID</b> et le <b>Client Secret</b> (Reset Secret). Dans <b>Redirects</b>, ajoute <code>http://localhost</code>.</li>
        <li>Colle-les ici, clique sur Connecter, puis sur <b>Autoriser</b> dans Discord.</li></ol>
      <input class="input dc-id" placeholder="Client ID" inputmode="numeric" spellcheck="false" autocomplete="off">
      <input class="input dc-secret" type="password" placeholder="Client Secret" spellcheck="false" autocomplete="off">
      <p class="dc-err"></p>
      <button class="btn small primary" data-v="login">Connecter le vocal</button>
      <p class="muted small">Le secret et les jetons restent chiffrés sur ce PC, jamais dans les sauvegardes.</p></div>`;
  const memberIcon = (m) => (m.deaf ? Icons.get('headoff', 13) : m.mute ? Icons.get('micoff', 13) : '');
  const memberRow = (m) => `<div class="dc-m" data-uid="${esc(m.id)}"><span class="dc-av">${m.avatar ? `<img src="${esc(m.avatar)}" alt="">` : esc((String(m.name).trim()[0] || '?').toUpperCase())}</span>
      <span class="dc-mn ellipsis">${esc(m.name)}${m.me ? ' <small>(toi)</small>' : ''}</span><span class="dc-mi"></span>
      ${m.me ? '' : `<input type="range" class="dc-mv" min="0" max="200" step="5" value="${m.volume}" aria-label="Volume de ${esc(m.name)}">`}</div>`;
  const voiceMsg = () => ({
    connecting: 'Connexion à Discord…',
    authorizing: 'Clique sur « Autoriser » dans la fenêtre de Discord.',
    closed: 'Discord est fermé : AyBar se reconnecte tout seul dès qu\'il s\'ouvre.',
    ready: `Connecté${voice.user ? ' en tant que ' + voice.user : ''}. Tu n'es dans aucun salon vocal.`,
  })[voice.status] || '';
  function voiceHtml() {
    if (!voice.configured) return SETUP;
    const c = call();
    return (c ? `<div class="dc-ch">${Icons.get('vol2', 15)}<b class="ellipsis">${esc(c.name)}</b>${c.guild ? `<span class="muted small ellipsis">${esc(c.guild)}</span>` : ''}</div>
        <div class="dc-ms">${voice.members.map(memberRow).join('')}</div>
        <div class="sy-actions dc-ctl"><button class="btn small" data-v="mute"></button><button class="btn small" data-v="deaf"></button>
          <button class="btn small danger" data-v="leave">${Icons.get('logout', 13)} Quitter</button></div>`
      : `<p class="dc-msg ${voice.status === 'error' ? 'bad' : ''}">${esc(voice.status === 'error' ? voice.error : voiceMsg())}</p>${voice.error && voice.status === 'closed' ? `<p class="dc-msg bad">${esc(voice.error)}</p>` : ''}`
        + (voice.status === 'error' ? '<button class="btn small primary" data-v="retry">Réessayer</button>' : ''))
      + '<div class="dc-out"><button class="btn small" data-v="logout">Se déconnecter</button></div>';
  }
  // reconstruit seulement si le salon ou ses personnes changent ; parole, micro et volume sont mis à jour sur place
  function drawVoice(box, ctx) {
    const sig = [voice.configured, voice.status, voice.error, call() && call().id, voice.members.map((m) => m.id + m.name + !!m.avatar).join()].join('|');
    if (box.dataset.sig !== sig) {
      box.dataset.sig = sig;
      box.innerHTML = voiceHtml();
      const q = (x) => box.querySelector(x);
      box.querySelectorAll('[data-url]').forEach((b) => (b.onclick = (e) => { e.preventDefault(); window.ay.open(b.dataset.url); ctx.closePanel(); }));
      const login = async () => { q('.dc-err').textContent = await window.ay.discordVoiceLogin(q('.dc-id').value, q('.dc-secret').value).catch(() => 'Erreur inattendue'); };
      box.querySelectorAll('[data-v]').forEach((b) => (b.onclick = () => {
        const v = b.dataset.v;
        if (v === 'login') login();
        else if (v === 'retry') window.ay.discordVoiceConnect();
        else if (v === 'logout') window.ay.discordVoiceLogout();
        else voiceCmd(v);
      }));
      if (q('.dc-secret')) q('.dc-secret').onkeydown = (e) => { if (e.key === 'Enter') login(); };
      box.querySelectorAll('.dc-mv').forEach((r) => (r.oninput = () => voiceCmd('volume', { id: r.closest('[data-uid]').dataset.uid, volume: +r.value })));
    }
    if (!call()) return;
    for (const m of voice.members) {
      const row = box.querySelector(`[data-uid="${m.id}"]`);
      if (!row) continue;
      row.classList.toggle('talk', !!m.speaking);
      row.classList.toggle('silent', !!(m.mute || m.deaf));
      row.querySelector('.dc-mi').innerHTML = memberIcon(m);
      const r = row.querySelector('.dc-mv');
      if (r) { if (document.activeElement !== r) r.value = m.volume; r.title = `Volume de ${m.name} : ${r.value}\u202f%`; }
    }
    const b = (v, on, ic, txt) => { const n = box.querySelector(`[data-v=${v}]`); n.classList.toggle('on', on); n.innerHTML = `${Icons.get(ic, 13)} ${txt}`; };
    b('mute', !!voice.mute, voice.mute ? 'micoff' : 'mic', voice.mute ? 'Micro coupé' : 'Micro');
    b('deaf', !!voice.deaf, voice.deaf ? 'headoff' : 'headphones', voice.deaf ? 'Sourdine' : 'Casque');
  }

  AY.register({
    id: 'discord', icon: 'discord', name: 'Discord', category: 'Apps', panelWidth: 320, panelManual: true,
    actions: (el) => [
      ...(call() ? [
        { label: voice.mute ? 'Rétablir le micro' : 'Couper le micro', run: () => voiceCmd('mute') },
        { label: voice.deaf ? 'Désactiver la sourdine' : 'Sourdine', run: () => voiceCmd('deaf') },
        { label: 'Quitter le vocal', run: () => voiceCmd('leave') },
      ] : []),
      { label: wins.length ? 'Ramener Discord' : 'Ouvrir Discord', enabled: installed(), run: () => open() },
      ...(versions || []).filter((v) => v.id !== 'stable').map((v) => ({ label: `Ouvrir ${v.name}`, run: () => open(v.id) })),
      { label: aud && aud.mute ? 'Rétablir le son de Discord' : 'Couper le son de Discord', enabled: !!aud, run: () => setAudio({ mute: !aud.mute }) },
      { label: 'Son et liens…', run: () => AY.togglePanel('discord', el, true) },
    ],
    render(el, ctx) {
      el.classList.add('clickable');
      // pas installé (ou pas trouvé) : le panneau propose de l'installer
      el.addEventListener('click', async () => { if (!(await open().catch(() => false)) && !wins.length) ctx.openPanel(el); });
      const draw = () => {
        const u = unread(), s = state();
        const c = call();
        ctx.set(el, `<span class="dc-ic">${logo(24)}${u ? `<i class="dc-badge ${u.n ? '' : 'dot'}">${u.n ? (u.n > 99 ? '99+' : u.n) : ''}</i>` : ''}${
          c ? `<i class="dc-vc ${voice.mute || voice.deaf ? 'off' : ''}"></i>` : ''}</span>`);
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
      let sig = '', sl = null;
      const draw = () => {
        const u = unread(), others = (versions || []).filter((v) => v.id !== 'stable');
        const s = [installed(), !!aud, others.map((v) => v.id).join(), voice.configured].join('|');
        if (s !== sig) {
          sig = s; sl = null;
          const typed = [...p.querySelectorAll('.dc-setup input')].map((i) => i.value); // saisie en cours gardée
          p.innerHTML = ctx.ui.head(logo(22), 'Discord', '', '')
            + (!installed()
              ? `<div class="dc-help"><b>Discord n'est pas installé</b><p>${AY.win ? 'AyBar ne trouve pas Discord sur ce PC.' : 'AyBar ne trouve pas Discord (commande <code>discord</code> ou flatpak).'} Installe l'app officielle : elle apparaîtra ici toute seule.</p>
                  <button class="btn small" data-act="install">${Icons.get('external', 12)} Installer Discord</button></div>`
              : `<div class="dc-state"></div>
                <div class="sy-actions"><button class="btn small" data-act="open">${Icons.get('discord', 13)} <span class="dc-open">Ouvrir Discord</span></button>${others.map((v) => `<button class="btn small" data-ver="${esc(v.id)}">${esc(v.name)}</button>`).join('')}</div>`
                + ctx.ui.sec('Vocal', '<div class="dc-vox"></div>')
                + ctx.ui.sec('Son de Discord', `<div class="dc-snd">${aud ? AY.sliderHtml('dc-sl', volIcon(aud, 17), 'Discord') + '<div class="dc-voice muted small"></div>'
                  : '<p class="empty dc-empty">Discord n\'a pas encore joué de son. Son réglage apparaît ici dès qu\'il en joue (appel, notification).</p>'}</div>`))
            + `<div class="sy-actions"><button class="btn small" data-url="https://discord.com/app">${Icons.get('globe', 12)} Dans le navigateur</button><button class="btn small" data-url="https://discordstatus.com">${Icons.get('activity', 12)} État de Discord</button></div>`
            + ctx.ui.foot(voice.configured ? 'Vocal : connexion officielle de Discord, avec ton app.' : 'Sans connexion à ton compte : AyBar lit seulement la fenêtre et le son de Discord.');
          const q = (x) => p.querySelector(x);
          p.querySelectorAll('[data-url]').forEach((b) => (b.onclick = () => { window.ay.open(b.dataset.url); ctx.closePanel(); }));
          if (q('[data-act=install]')) q('[data-act=install]').onclick = () => { window.ay.open(INSTALL); ctx.closePanel(); };
          if (q('[data-act=open]')) q('[data-act=open]').onclick = () => { open(); ctx.closePanel(); };
          p.querySelectorAll('[data-ver]').forEach((b) => (b.onclick = () => { open(b.dataset.ver); ctx.closePanel(); }));
          if (q('.dc-sl')) sl = AY.slider(q('.dc-sl'), { get: () => aud.vol, onSet: (v) => setAudio({ vol: v }), onMute: () => setAudio({ mute: !aud.mute }) });
          if (q('.dc-vox')) { drawVoice(q('.dc-vox'), ctx); p.querySelectorAll('.dc-setup input').forEach((i, k) => { i.value = typed[k] || ''; }); }
        }
        if (!installed()) return;
        drawVoice(p.querySelector('.dc-vox'), ctx);
        p.querySelector('.dc-state').innerHTML = `<span class="dc-dot ${wins.length ? 'on' : ''}"></span><span class="ellipsis">${wins.length ? 'Fenêtre ouverte' : 'Fermé ou réduit dans la zone de notification'}</span>`
          + (u ? `<b class="dc-n">${u.n ? `${u.n} non lu${u.n > 1 ? 's' : ''}` : 'Nouveaux messages'}</b>` : '');
        p.querySelector('.dc-open').textContent = wins.length ? 'Ramener Discord' : 'Ouvrir Discord';
        if (sl && aud) {
          sl.sync(aud.vol);
          sl.classList.toggle('muted', !!aud.mute);
          sl.querySelector('.sl-ico').innerHTML = volIcon(aud, 17);
          p.querySelector('.dc-voice').textContent = inVoice() ? `Son continu depuis ${Math.max(1, Math.round((Date.now() - loudSince) / 60e3))} min : appel vocal probable.`
            : aud.mute ? 'Son de Discord coupé.' : '';
        }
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
    .dc-badge { position: absolute; top: -4px; right: -5px; min-width: 16px; height: 16px; padding: 0 4px; box-sizing: border-box; border-radius: 8px; background: #f23f43; color: #fff;
      font: 700 10px/16px system-ui, sans-serif; font-style: normal; text-align: center; box-shadow: 0 0 0 2px var(--panel, #000); }
    .dc-badge.dot { min-width: 9px; width: 9px; height: 9px; padding: 0; top: -2px; right: -3px; background: var(--fg); }
    .dc-state { display: flex; align-items: center; gap: 8px; margin: 0 12px 4px; padding: 10px 12px; border-radius: 12px; background: var(--row); font-size: 12px; }
    .dc-state .ellipsis { flex: 1; min-width: 0; }
    .dc-dot { width: 8px; height: 8px; border-radius: 50%; flex: none; background: var(--fg3); }
    .dc-dot.on { background: var(--good); }
    .dc-n { color: #f23f43; font-size: 11.5px; }
    .dc-snd { padding: 0 12px; }
    .dc-voice { padding: 6px 2px 0; } .dc-voice:empty { display: none; }
    .dc-empty { font-size: 11.5px; }
    .dc-help { margin: 0 12px 12px; padding: 12px; border-radius: 14px; background: var(--row); font-size: 12px; line-height: 1.45; }
    .dc-help p { margin: 6px 0 10px; color: var(--fg2); }
    .dc-vc { position: absolute; left: -3px; bottom: -3px; width: 9px; height: 9px; border-radius: 50%; background: var(--good); box-shadow: 0 0 0 2px var(--panel, #000); }
    .dc-vc.off { background: #f23f43; }
    .dc-vc.off::after { content: ''; position: absolute; left: 4px; top: -1px; width: 1.5px; height: 11px; background: #fff; transform: rotate(45deg); }
    .dc-setup { padding: 0 12px; font-size: 12px; line-height: 1.45; }
    .dc-setup p, .dc-setup ol { margin: 0 0 8px; color: var(--fg2); }
    .dc-setup ol { padding-left: 18px; }
    .dc-setup li { margin-bottom: 3px; }
    .dc-setup a { color: var(--accent); }
    .dc-setup .input { display: block; width: 100%; box-sizing: border-box; margin-bottom: 6px; }
    .dc-err { color: var(--bad) !important; } .dc-err:empty { display: none; }
    .dc-msg { margin: 0 12px 8px; font-size: 12px; color: var(--fg2); } .dc-msg.bad { color: var(--bad); }
    .dc-vox > .btn { margin: 0 12px 8px; }
    .dc-ch { display: flex; align-items: center; gap: 6px; margin: 0 12px 6px; font-size: 12.5px; }
    .dc-ch b { min-width: 0; } .dc-ch span { flex: 1; min-width: 0; }
    .dc-ms { display: flex; flex-direction: column; gap: 2px; margin: 0 8px; }
    .dc-m { display: flex; align-items: center; gap: 8px; height: 32px; padding: 0 6px; border-radius: 9px; font-size: 12px; }
    .dc-m:hover { background: var(--row); }
    .dc-av { display: grid; place-items: center; flex: none; width: 24px; height: 24px; border-radius: 50%; overflow: hidden; background: ${COLOR}; color: #fff; font-weight: 700; font-size: 11px; box-shadow: 0 0 0 2px transparent; transition: box-shadow .12s; }
    .dc-av img { width: 100%; height: 100%; }
    .dc-m.talk .dc-av { box-shadow: 0 0 0 2px #23a55a; }
    .dc-m.silent .dc-mn { color: var(--fg2); }
    .dc-mn { flex: 1; min-width: 0; } .dc-mn small { color: var(--fg3); }
    .dc-mi { display: flex; color: #f23f43; }
    .dc-mv { display: none; width: 90px; flex: none; }
    .dc-m:hover .dc-mv, .dc-mv:focus { display: block; }
    .dc-ctl { margin-top: 6px; }
    .dc-ctl .btn.on { color: #f23f43; }
    .dc-out { display: flex; justify-content: flex-end; margin: 2px 12px 0; }
    .dc-out .btn { opacity: .75; }
  `;
  document.head.appendChild(css);
})();
