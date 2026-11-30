// Discord : icône comme une app, pastille des messages non lus (lue dans le titre de la fenêtre), clic pour ouvrir ou ramener Discord,
// panneau avec le son de Discord (sa session dans le mélangeur) et des liens. Aucun jeton ni identifiant Discord.
(() => {
  const { esc } = AY;
  Icons.add({
    discord: '<path fill="currentColor" stroke="none" d="M20.317 4.37a19.79 19.79 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.865-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.74 19.74 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.058a.082.082 0 0 0 .031.056 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028 14.1 14.1 0 0 0 1.226-1.994.076.076 0 0 0-.041-.106 13.1 13.1 0 0 1-1.872-.892.077.077 0 0 1-.008-.128c.126-.094.252-.192.372-.291a.074.074 0 0 1 .078-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.009c.12.099.246.198.373.292a.077.077 0 0 1-.006.127 12.3 12.3 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.84 19.84 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.03zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z"/>',
  });
  const COLOR = '#5865F2';
  const INSTALL = 'https://discord.com/download';
  const isDiscord = (p) => /^discord(ptb|canary)?(\.exe)?$/i.test(String(p || '').split(/[\\/]/).pop());
  let wins = [];      // fenêtres de Discord ouvertes
  let versions = null; // versions installées [{ id, name }] (null : pas encore lu)
  let aud = null;      // session audio de Discord dans le mélangeur
  let loudSince = 0;   // début du son ininterrompu de Discord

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
  const inVoice = () => !!loudSince && Date.now() - loudSince > 15e3;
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

  AY.register({
    id: 'discord', name: 'Discord', category: 'Apps', panelWidth: 320, panelManual: true,
    actions: (el) => [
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
        ctx.set(el, `<span class="dc-ic">${logo(24)}${u ? `<i class="dc-badge ${u.n ? '' : 'dot'}">${u.n ? (u.n > 99 ? '99+' : u.n) : ''}</i>` : ''}</span>`);
        el.dataset.tip = `Discord${s ? ' · ' + s : ''}${aud ? ` · son ${aud.mute ? 'coupé' : Math.round(aud.vol * 100) + '\u202f%'}` : ''}`;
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
        const s = [installed(), !!aud, others.map((v) => v.id).join()].join('|');
        if (s !== sig) {
          sig = s; sl = null;
          p.innerHTML = ctx.ui.head(logo(22), 'Discord', '', '')
            + (!installed()
              ? `<div class="dc-help"><b>Discord n'est pas installé</b><p>${AY.win ? 'AyBar ne trouve pas Discord sur ce PC.' : 'AyBar ne trouve pas Discord (commande <code>discord</code> ou flatpak).'} Installe l'app officielle : elle apparaîtra ici toute seule.</p>
                  <button class="btn small" data-act="install">${Icons.get('external', 12)} Installer Discord</button></div>`
              : `<div class="dc-state"></div>
                <div class="sy-actions"><button class="btn small" data-act="open">${Icons.get('discord', 13)} <span class="dc-open">Ouvrir Discord</span></button>${others.map((v) => `<button class="btn small" data-ver="${esc(v.id)}">${esc(v.name)}</button>`).join('')}</div>`
                + ctx.ui.sec('Son de Discord', `<div class="dc-snd">${aud ? AY.sliderHtml('dc-sl', volIcon(aud, 17), 'Discord') + '<div class="dc-voice muted small"></div>'
                  : '<p class="empty dc-empty">Discord n\'a pas encore joué de son. Son réglage apparaît ici dès qu\'il en joue (appel, notification).</p>'}</div>`))
            + `<div class="sy-actions"><button class="btn small" data-url="https://discord.com/app">${Icons.get('globe', 12)} Dans le navigateur</button><button class="btn small" data-url="https://discordstatus.com">${Icons.get('activity', 12)} État de Discord</button></div>`
            + ctx.ui.foot('Sans connexion à ton compte : AyBar lit seulement la fenêtre et le son de Discord.');
          const q = (x) => p.querySelector(x);
          p.querySelectorAll('[data-url]').forEach((b) => (b.onclick = () => { window.ay.open(b.dataset.url); ctx.closePanel(); }));
          if (q('[data-act=install]')) q('[data-act=install]').onclick = () => { window.ay.open(INSTALL); ctx.closePanel(); };
          if (q('[data-act=open]')) q('[data-act=open]').onclick = () => { open(); ctx.closePanel(); };
          p.querySelectorAll('[data-ver]').forEach((b) => (b.onclick = () => { open(b.dataset.ver); ctx.closePanel(); }));
          if (q('.dc-sl')) sl = AY.slider(q('.dc-sl'), { get: () => aud.vol, onSet: (v) => setAudio({ vol: v }), onMute: () => setAudio({ mute: !aud.mute }) });
        }
        if (!installed()) return;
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
  `;
  document.head.appendChild(css);
})();
