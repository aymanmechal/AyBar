// Temps d'écran : ta journée (finit à minuit ou plus tard), apps, catégories, semaine, limites douces.
// Les journées sont calculées par le processus principal (features/screentime) ; ici, seulement l'affichage.
(() => {
  const { fmt, esc } = AY;
  Icons.add({
    hourglass: '<path d="M5 22h14"/><path d="M5 2h14"/><path d="M17 22v-4.172a2 2 0 0 0-.586-1.414L12 12l-4.414 4.414A2 2 0 0 0 7 17.828V22"/><path d="M7 2v4.172a2 2 0 0 0 .586 1.414L12 12l4.414-4.414A2 2 0 0 0 17 6.172V2"/>',
  });
  let data = null, failed = false;
  const load = async () => {
    try { data = await window.ay.screenTime(); failed = false; } catch (e) { failed = true; console.error('screentime', e); }
    AY.bus.emit('screentime', data);
  };
  const EMPTY = { apps: {}, hours: Array(24).fill(0), first: null, pick: null };
  const dayOf = (k) => (data && data.days[k]) || EMPTY;
  const total = (d) => d.hours.reduce((a, b) => a + b, 0);
  const dur = (s) => { const m = Math.floor(s / 60); return s > 0 && s < 60 ? '< 1 min' : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${fmt.pad(m % 60)}`; };
  const limText = (m) => (m % 60 ? `${m} min` : `${m / 60} h`);
  const addDays = (k, n) => { const d = fmt.fromKey(k); d.setDate(d.getDate() + n); return fmt.dayKey(d); };
  const todayKey = () => (data ? data.today : fmt.dayKey(new Date()));
  const lastDays = (n, from = todayKey()) => [...Array(n)].map((_, i) => addDays(from, i - n + 1));
  const base = (key) => key.split(/[\\/]/).pop().replace(/\.exe$/i, '');

  const NAMES = {
    chrome: 'Google Chrome', msedge: 'Microsoft Edge', firefox: 'Firefox', brave: 'Brave', opera: 'Opera', code: 'Visual Studio Code',
    explorer: 'Explorateur de fichiers', windowsterminal: 'Terminal', cmd: 'Invite de commandes', powershell: 'PowerShell',
    winword: 'Word', excel: 'Excel', powerpnt: 'PowerPoint', outlook: 'Outlook', 'ms-teams': 'Teams', teams: 'Teams',
    notepad: 'Bloc-notes', applicationframehost: 'App Windows', systemsettings: 'Paramètres', vlc: 'VLC', steam: 'Steam', obs64: 'OBS Studio',
    leagueclientux: 'League of Legends', 'league of legends': 'League of Legends', 'valorant-win64-shipping': 'Valorant',
    'fortniteclient-win64-shipping': 'Fortnite', cs2: 'Counter-Strike 2', r5apex: 'Apex Legends', robloxplayerbeta: 'Roblox',
    'minecraft.windows': 'Minecraft', gta5: 'GTA V', rocketleague: 'Rocket League', epicgameslauncher: 'Epic Games',
  };
  const appName = (key) => { const b = base(key); return NAMES[b.toLowerCase()] || fmt.cap(b); };

  // ---------- Catégories : table d'apps connues, dossiers de jeux, puis le choix fait à la main (Réglages → screenCats) ----------
  const CATS = ['Jeux', 'Réseaux sociaux', 'Productivité', 'Navigation', 'Divertissement', 'Autres'];
  const KNOWN = {
    Jeux: 'steam,steamwebhelper,epicgameslauncher,battle.net,riotclientservices,riotclientux,leagueclient,leagueclientux,league of legends,valorant,valorant-win64-shipping,fortniteclient-win64-shipping,cs2,csgo,dota2,r5apex,overwatch,robloxplayerbeta,minecraft,minecraft.windows,minecraftlauncher,gta5,gtavlauncher,rocketleague,eldenring,eadesktop,ubisoftconnect,upc,galaxyclient,xboxpcapp,gamebar,genshinimpact,cod,modernwarfare,rainbowsix,eafc25,eafc26,fc25,fc26,hearthstone,wow,brawlhalla,palworld-win64-shipping',
    'Réseaux sociaux': 'discord,whatsapp,whatsapp.root,telegram,signal,messenger,instagram,tiktok,snapchat,x,twitter,facebook,reddit,threads,teamspeak3,ts3client_win64,element',
    Productivité: 'code,cursor,devenv,idea64,pycharm64,rider64,webstorm64,clion64,sublime_text,notepad++,notepad,winword,excel,powerpnt,outlook,onenote,teams,ms-teams,slack,zoom,notion,obsidian,figma,acrobat,acrord32,windowsterminal,wt,cmd,powershell,pwsh,conhost,explorer,mstsc,calculatorapp,claude,chatgpt,thunderbird,libreoffice,soffice,soffice.bin,gnome-terminal-server,konsole,nautilus,dolphin',
    Navigation: 'chrome,msedge,firefox,brave,opera,vivaldi,arc,zen,librewolf,iexplore,chromium,yandex,thorium',
    Divertissement: 'spotify,vlc,netflix,disney,primevideo,applemusic,itunes,deezer,twitch,mpc-hc64,mpc-be64,potplayermini64,potplayer,plex,stremio,obs64,obs,crunchyroll,youtube,music.ui,video.ui,amazon music,tidal',
  };
  const BY_NAME = {};
  for (const [c, list] of Object.entries(KNOWN)) for (const n of list.split(',')) BY_NAME[n] = c;
  const GAME_DIR = /[\\/](steamapps[\\/]common|epic games|riot games|xboxgames|ea games|gog galaxy[\\/]games|ubisoft game launcher[\\/]games)[\\/]/;
  const catOf = (key, c = AY.config) => {
    const b = base(key).toLowerCase(), own = c && c.screenCats && c.screenCats[b];
    return CATS.includes(own) ? own : BY_NAME[b] || (GAME_DIR.test(key) ? 'Jeux' : 'Autres');
  };
  const limitOf = (key, c = AY.config) => (c && c.screenLimits && +c.screenLimits[base(key).toLowerCase()]) || 0;

  // ---------- Limites douces : une notification par app et par journée, depuis le dock principal ----------
  async function checkLimits() {
    const c = AY.config;
    if (AY.secondary || !c || !Object.keys(c.screenLimits || {}).length) return;
    await load();
    if (!data) return;
    const sent = AY.store.get('screentime.sent', {}), k = data.today;
    for (const [app, s] of Object.entries(dayOf(k).apps)) {
      const lim = limitOf(app), id = `${base(app).toLowerCase()}|${k}`;
      if (!lim || s < lim * 60 || sent[id]) continue;
      sent[id] = Date.now();
      AY.notify(`${appName(app)} · ${dur(s)} aujourd'hui`, `Tu as dépassé ta limite de ${limText(lim)}. Rien n'est bloqué, c'est juste un rappel.`);
    }
    for (const id of Object.keys(sent)) if (Date.now() - sent[id] > 3 * 864e5) delete sent[id];
    AY.store.set('screentime.sent', sent);
  }
  setTimeout(checkLimits, 20e3);
  setInterval(checkLimits, 60e3);
  // « Ma journée se termine à » change toutes les journées : on relit
  AY.bus.on('config', (() => { let e; return (c) => { if (e !== undefined && c.screenDayEnd !== e) load(); e = c.screenDayEnd; }; })());

  // ---------- Morceaux du panneau ----------
  const dayLabel = (k) => (k === todayKey() ? "Aujourd'hui" : k === addDays(todayKey(), -1) ? 'Hier'
    : fmt.cap(fmt.fromKey(k).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })));
  const hourLabel = (h) => (h % 24 ? `${h % 24} h` : 'minuit');
  // moyenne des journées où quelque chose a été compté (un jour PC éteint n'est pas un jour à 0)
  const avgOf = (keys) => { const t = keys.map((k) => total(dayOf(k))).filter(Boolean); return t.length ? t.reduce((a, b) => a + b, 0) / t.length : 0; };
  // nuances de l'accent par rang, puis le gris du texte : pas d'arc-en-ciel
  const SHADE = ['var(--accent)', 'color-mix(in srgb, var(--accent) 62%, var(--row))', 'color-mix(in srgb, var(--accent) 34%, var(--row))', 'var(--fg3)'];

  function catsHTML(d) {
    const by = {};
    for (const [a, s] of Object.entries(d.apps)) { const c = catOf(a); by[c] = (by[c] || 0) + s; }
    const list = Object.entries(by).sort((a, b) => b[1] - a[1]);
    const t = list.reduce((a, b) => a + b[1], 0);
    if (!t) return '';
    const shown = list.slice(0, 3), rest = list.slice(3).reduce((a, b) => a + b[1], 0);
    if (rest) shown.push([list.length > 4 ? `${list.length - 3} autres` : list[3][0], rest]);
    return `<div class="stm-cat"><div class="stm-catbar">${shown.map(([c, s], i) => `<i style="flex:${s};background:${SHADE[i]}" title="${esc(c)} · ${dur(s)}"></i>`).join('')}</div>
      <div class="stm-catl">${shown.map(([c, s], i) => `<span><i style="background:${SHADE[i]}"></i>${esc(c)} <b class="num">${dur(s)}</b></span>`).join('')}</div></div>`;
  }

  function statsHTML(k) {
    const d = dayOf(k), week = lastDays(7, k), before = lastDays(7, addDays(k, -7));
    const avg = avgOf(week), prev = avgOf(before);
    const cells = [];
    if (avg) cells.push(['Moyenne par jour', dur(avg), '7 jours jusqu\'à ' + (k === todayKey() ? "aujourd'hui" : dayLabel(k).toLowerCase())]);
    if (avg && prev) {
      const pct = Math.round((avg / prev - 1) * 100);
      cells.push(['Semaine d\'avant', `${pct > 0 ? '+' : pct < 0 ? '\u2212' : ''}${Math.abs(pct)}\u202f%`, `${dur(prev)} par jour`, pct > 0 ? 'up' : 'down']);
    }
    if (d.first) cells.push(['Première utilisation', d.first, dayLabel(k).toLowerCase()]);
    // prises en main : seulement si la semaine en a compté (sinon le PC ne les signale pas)
    if (week.some((x) => dayOf(x).pick > 0)) cells.push(['Prises en main', String(d.pick || 0), 'déverrouillages et sorties de veille']);
    return cells.length ? `<div class="stm-stats">${cells.map(([l, v, s, cls]) => `<div><small>${l}</small><b class="num ${cls || ''}">${v}</b><span>${esc(s)}</span></div>`).join('')}</div>` : '';
  }

  function hoursHTML(k) {
    const d = dayOf(k), end = data ? data.end : 0;
    const maxH = Math.max(3600, ...d.hours);
    const now = k === todayKey() ? (new Date().getHours() - end + 24) % 24 : -1;
    return `<div class="stm-hours">${d.hours.map((s, i) => `<i class="${i === now ? 'now' : ''}" style="height:${s ? Math.max(4, (s / maxH) * 100) : 0}%" title="${(end + i) % 24} h · ${dur(s)}"></i>`).join('')}</div>
      <div class="stm-axis">${[0, 6, 12, 18, 24].map((i) => `<span>${hourLabel(end + i)}</span>`).join('')}</div>`;
  }

  function weekHTML(sel) {
    const keys = lastDays(7), ts = keys.map((k) => total(dayOf(k)));
    const avg = avgOf(keys), max = Math.max(3600, ...ts);
    return `<div class="stm-week">${avg ? `<span class="stm-avg" style="bottom:${(avg / max) * 46 + 19}px"><em>moy. ${dur(avg)}</em></span>` : ''}
      ${keys.map((k, i) => `<button class="${k === sel ? 'sel' : ''}" data-day="${k}" title="${esc(dayLabel(k))} · ${dur(ts[i])}">
        <span class="stm-wb"><i style="height:${(ts[i] / max) * 100}%"></i></span><small>${fmt.fromKey(k).toLocaleDateString('fr-FR', { weekday: 'narrow' })}</small></button>`).join('')}</div>`;
  }

  const LIMITS = [[0, 'Aucune'], [30, '30 min'], [60, '1 h'], [120, '2 h'], [180, '3 h']];
  function editHTML(app) {
    const lim = limitOf(app), cat = catOf(app);
    return `<div class="stm-ed" data-for="${esc(app)}">
      <label><span>Catégorie</span><select class="input" data-cat>${CATS.map((c) => `<option ${c === cat ? 'selected' : ''}>${c}</option>`).join('')}</select></label>
      <div class="stm-edl"><span>Limite par jour</span><div class="seg">${LIMITS.map(([v, l]) => `<button data-lim="${v}" class="${v === lim ? 'on' : ''}">${l}</button>`).join('')}</div></div>
      <small>Une notification quand tu la dépasses. Rien n'est bloqué.</small></div>`;
  }

  AY.register({
    id: 'screentime', icon: 'hourglass', name: "Temps d'écran", category: 'Productivité', tile: true, panelWidth: 380,
    render(el, ctx) {
      const draw = () => {
        const d = dayOf(todayKey()), t = total(d);
        const top = Object.entries(d.apps).sort((a, b) => b[1] - a[1])[0];
        ctx.set(el, `${Icons.get('hourglass', 16)}<div class="t-col"><span class="t-val">${dur(t)}</span><span class="t-sub ellipsis">${top ? esc(appName(top[0])) : "Temps d'écran"}</span></div>`);
        el.dataset.tip = `Temps d'écran aujourd'hui · ${dur(t)}` + (top ? ` · surtout ${appName(top[0])}` : '');
      };
      const off = ctx.bus.on('screentime', draw);
      load();
      const t = setInterval(load, 60e3);
      draw();
      return () => { off(); clearInterval(t); };
    },
    panel(p, ctx) {
      p.innerHTML = ctx.ui.head(Icons.get('hourglass', 16), "Temps d'écran", '', `<button class="icon-btn" data-act="settings" title="Régler la journée et les limites">${Icons.get('settings', 15)}</button>`) + '<div class="stm"></div>';
      const box = p.querySelector('.stm');
      const icons = new Map();
      let sel = null, open = null, settings = false;
      const set = (patch) => window.ay.setConfig(patch);

      const settingsHTML = (c) => {
        const end = data ? data.end : c.screenDayEnd || 0;
        const lims = Object.entries(c.screenLimits || {}).filter(([, m]) => m > 0);
        const cats = Object.entries(c.screenCats || {});
        return ctx.ui.sec('Ta journée',
          ctx.ui.row('Ma journée se termine à', '', end ? `Ce que tu fais entre minuit et ${end} h compte pour la veille. Les totaux, graphiques et moyennes des 30 derniers jours suivent.`
            : 'Comme sur un téléphone : tout recommence à 0 à minuit. Si tu te couches tard, choisis 3 h ou 4 h.') +
          `<div class="stm-end"><div class="seg">${[0, 1, 2, 3, 4, 5, 6].map((h) => `<button data-end="${h}" class="${h === end ? 'on' : ''}">${h ? h + ' h' : 'Minuit'}</button>`).join('')}</div></div>`) +
          ctx.ui.sec('Limites douces', lims.length ? lims.map(([b, m]) => `<div class="li"><span class="li-l">${esc(NAMES[b] || fmt.cap(b))}<small>${limText(m)} par jour</small></span>
              <button class="btn small" data-unlim="${esc(b)}">Retirer</button></div>`).join('')
            : ctx.ui.row('Aucune limite', '', 'Clique sur une app dans la liste pour lui en donner une. Tu reçois une notification, rien n\'est bloqué.')) +
          (cats.length ? ctx.ui.sec('Catégories choisies à la main', cats.map(([b, cat]) => `<div class="li"><span class="li-l">${esc(NAMES[b] || fmt.cap(b))}<small>${esc(cat)}</small></span>
              <button class="btn small" data-uncat="${esc(b)}">Remettre</button></div>`).join('')) : '') +
          `<div class="pad"><button class="btn small" data-act="back">Revenir aux chiffres</button></div>`;
      };

      const draw = () => {
        const c = ctx.config || {};
        p.querySelector('[data-act=settings]').classList.toggle('on', settings);
        if (settings) { box.innerHTML = settingsHTML(c); return; }
        if (!data) {
          box.innerHTML = failed ? '<p class="empty">Lecture du temps d\'écran impossible pour le moment<br>nouvel essai dans 15 s</p>'
            : '<div class="stm-skel"><i style="width:40%;height:30px"></i><i style="height:64px"></i><i></i><i></i><i></i></div>';
          return;
        }
        const tk = todayKey();
        if (!sel || sel > tk) sel = tk;
        const d = dayOf(sel), t = total(d);
        const apps = Object.entries(d.apps).sort((a, b) => b[1] - a[1]).slice(0, 10);
        const nothing = !Object.keys(data.days).length;
        const hint = !c.screenDayEnd && !c.screenLateAsked && data.late >= 3
          ? `<div class="stm-hint"><p>Tu as utilisé ton PC après minuit ${data.late} nuits sur 7. Ces heures comptent pour le lendemain.</p>
              <div><button class="btn small primary" data-hint="4">Finir mes journées à 4 h</button><button class="btn small" data-hint="0">Garder minuit</button></div></div>` : '';
        box.innerHTML = hint + `<div class="sy-hero"><b class="num sy-big">${dur(t)}</b>
            <span class="sy-sub">${dayLabel(sel)}${data.end ? ` · journée jusqu'à ${data.end} h` : ''}</span></div>` +
          (nothing ? '<p class="empty">Rien de compté pour l\'instant.<br>AyBar note l\'app au premier plan toutes les 5 s, dès que tu utilises ton PC.</p>'
            : catsHTML(d) + statsHTML(sel) + hoursHTML(sel) +
            `<div class="sec-h stm-h">Apps<span>${sel === tk ? "aujourd'hui" : dayLabel(sel).toLowerCase()}</span></div>
            <div class="x-pl stm-apps">${apps.map(([k, s]) => {
              const lim = limitOf(k);
              return `<div class="x-pr ${open === k ? 'open' : ''}" data-k="${esc(k)}" tabindex="0" role="button"><span class="x-pi">${icons.get(k) ? `<img src="${icons.get(k)}">` : Icons.get('grid', 14)}</span>
                <span class="x-pn"><b class="ellipsis">${esc(appName(k))}</b><span class="x-pb"><i style="width:${(s / apps[0][1]) * 100}%"></i></span></span>
                <span class="x-pv num"><b class="${lim && s >= lim * 60 ? 'over' : ''}">${dur(s)}</b><small>${esc(catOf(k))}${lim ? ` · max ${limText(lim)}` : ''}</small></span></div>${open === k ? editHTML(k) : ''}`;
            }).join('') || `<p class="empty">Aucune app comptée ${sel === tk ? 'depuis le début de ta journée' : 'ce jour-là'}.</p>`}</div>
            <div class="sec-h stm-h">7 derniers jours<span>clique un jour pour le voir</span></div>` + weekHTML(sel));
        for (const [k] of apps) if (!icons.has(k)) {
          icons.set(k, '');
          window.ay.appIcon(k).then((u) => { if (!u) return; icons.set(k, u); const n = box.querySelector(`.x-pr[data-k="${CSS.escape(k)}"] .x-pi`); if (n) n.innerHTML = `<img src="${u}">`; }).catch(() => {});
        }
      };

      p.querySelector('[data-act=settings]').onclick = () => { settings = !settings; draw(); };
      box.addEventListener('click', (e) => {
        const t = e.target.closest('button, .x-pr');
        if (!t) return;
        const app = t.closest('.stm-ed') && t.closest('.stm-ed').dataset.for;
        const b = (k) => base(k).toLowerCase();
        const c = ctx.config;
        if (t.dataset.day) { sel = t.dataset.day; open = null; draw(); }
        else if (t.dataset.k != null) { open = open === t.dataset.k ? null : t.dataset.k; draw(); }
        else if (t.dataset.lim != null) set({ screenLimits: { ...c.screenLimits, [b(app)]: +t.dataset.lim } });
        else if (t.dataset.end != null) set({ screenDayEnd: +t.dataset.end });
        else if (t.dataset.hint != null) set({ screenLateAsked: true, screenDayEnd: +t.dataset.hint });
        else if (t.dataset.unlim) { const l = { ...c.screenLimits }; delete l[t.dataset.unlim]; set({ screenLimits: l }); }
        else if (t.dataset.uncat) { const l = { ...c.screenCats }; delete l[t.dataset.uncat]; set({ screenCats: l }); }
        else if (t.dataset.act === 'back') { settings = false; draw(); }
      });
      box.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('.x-pr')) { e.preventDefault(); e.target.click(); } });
      box.addEventListener('change', (e) => {
        if (!e.target.matches('[data-cat]')) return;
        const app = e.target.closest('.stm-ed').dataset.for, b = base(app).toLowerCase();
        const l = { ...ctx.config.screenCats };
        if (e.target.value === catOf(app, { screenCats: {} })) delete l[b]; else l[b] = e.target.value;
        set({ screenCats: l });
      });
      draw();
      load();
      const t = setInterval(load, 15e3);
      const off = ctx.bus.on('screentime', draw);
      const offC = ctx.bus.on('config', () => draw());
      return () => { off(); offC(); clearInterval(t); };
    },
  });

  // Suisse : filets fins, angles vifs, l'accent seulement pour ce qui compte (journée choisie, heure en cours)
  const css = document.createElement('style');
  css.textContent = `
    .w-screentime { width: calc(112 * var(--u)); gap: calc(7 * var(--u)); }
    .stm { padding-bottom: 12px; }
    .stm-h { padding-top: 12px; display: flex; justify-content: space-between; }
    .stm-h span { text-transform: none; letter-spacing: 0; font-weight: 400; color: var(--fg3); }
    .stm-hint { margin: 4px 12px 8px; padding: 9px 10px; border-left: 3px solid var(--accent); background: var(--row); font-size: 12px; line-height: 1.45; }
    .stm-hint p { margin: 0 0 8px; }
    .stm-hint div { display: flex; gap: 6px; }
    .stm-cat { margin: 2px 12px 10px; }
    .stm-catbar { display: flex; gap: 1px; height: 8px; background: var(--row); }
    .stm-catbar i { min-width: 2px; }
    .stm-catl { display: flex; flex-wrap: wrap; gap: 3px 12px; margin-top: 6px; font-size: 11px; color: var(--fg2); }
    .stm-catl span { display: inline-flex; align-items: center; gap: 5px; }
    .stm-catl i { width: 8px; height: 8px; flex: none; }
    .stm-catl b { color: var(--fg); font-weight: 600; }
    .stm-stats { display: grid; grid-template-columns: 1fr 1fr; margin: 0 12px 10px; border-top: 1px solid var(--row); }
    .stm-stats > div { display: flex; flex-direction: column; padding: 7px 8px 7px 0; border-bottom: 1px solid var(--row); min-width: 0; }
    .stm-stats > div:nth-child(even) { padding-left: 10px; border-left: 1px solid var(--row); }
    .stm-stats small { font-size: 10.5px; color: var(--fg2); }
    .stm-stats b { font-family: var(--font-num); font-size: 17px; font-weight: 650; line-height: 1.25; }
    .stm-stats b.up { color: var(--warn); } .stm-stats b.down { color: var(--good); }
    .stm-stats span { font-size: 10.5px; color: var(--fg3); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .stm-hours { display: flex; align-items: flex-end; gap: 2px; height: 64px; margin: 0 12px; border-bottom: 1px solid var(--fg3); }
    .stm-hours i { flex: 1; background: color-mix(in srgb, var(--accent) 50%, transparent); }
    .stm-hours i.now { background: var(--accent); }
    .stm-axis { display: flex; justify-content: space-between; margin: 0 12px; padding-top: 3px; font-size: 10px; color: var(--fg2); }
    .stm-apps { margin: 0 6px; }
    .stm-apps .x-pr { border-radius: var(--r-sm); cursor: pointer; }
    .stm-apps .x-pr.open { background: var(--row); }
    .stm-apps .x-pv { display: flex; flex-direction: column; align-items: flex-end; }
    .stm-apps .x-pv small { font-size: 10px; color: var(--fg3); font-weight: 400; white-space: nowrap; }
    .stm-apps .x-pv b.over { color: var(--warn); }
    .stm-ed { display: flex; flex-direction: column; gap: 7px; margin: 0 2px 6px; padding: 8px 10px 9px; background: var(--row); font-size: 12px; }
    .stm-ed label, .stm-edl { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
    .stm-ed select { width: 150px; padding: 4px 8px; }
    .stm-ed .seg button { padding: 4px 7px; font-size: 11px; }
    .stm-ed small { color: var(--fg3); font-size: 10.5px; }
    .stm-week { position: relative; display: grid; grid-template-columns: repeat(7, 1fr); gap: 6px; margin: 0 12px; }
    .stm-week button { display: flex; flex-direction: column; align-items: center; gap: 4px; padding: 0; }
    .stm-wb { width: 100%; height: 46px; display: flex; align-items: flex-end; border-bottom: 1px solid var(--fg3); }
    .stm-wb i { display: block; width: 100%; background: color-mix(in srgb, var(--accent) 40%, transparent); }
    .stm-week button:hover .stm-wb i { background: color-mix(in srgb, var(--accent) 70%, transparent); }
    .stm-week .sel .stm-wb i { background: var(--accent); }
    .stm-week small { font-size: 10.5px; color: var(--fg2); text-transform: uppercase; }
    .stm-week .sel small { color: var(--fg); font-weight: 700; }
    .stm-avg { position: absolute; left: 0; right: 0; height: 0; border-top: 1px dashed var(--fg2); pointer-events: none; z-index: 1; }
    .stm-avg em { position: absolute; right: 0; bottom: 1px; font-style: normal; font-size: 9.5px; color: var(--fg2); background: var(--panel); padding: 0 3px; }
    .stm-end { padding: 0 10px 10px; } .stm-end .seg button { padding: 5px 8px; font-size: 11.5px; }
    .stm-skel { display: flex; flex-direction: column; gap: 8px; margin: 6px 12px; }
    .stm-skel i { display: block; height: 14px; background: var(--row); }
  `;
  document.head.appendChild(css);
})();
