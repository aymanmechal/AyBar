// Petits widgets : corbeille, thème clair/sombre, horloges du monde,
// capture d'écran, presse-papiers, processus actifs.
(() => {
  const { esc, fmt } = AY;

  Icons.add({
    scissors: '<circle cx="6" cy="6" r="3"/><path d="M8.12 8.12 12 12"/><path d="M20 4 8.12 15.88"/><circle cx="6" cy="18" r="3"/><path d="M14.8 14.8 20 20"/>',
    earth: '<path d="M21.54 15H17a2 2 0 0 0-2 2v4.54"/><path d="M7 3.34V5a3 3 0 0 0 3 3a2 2 0 0 1 2 2c0 1.1.9 2 2 2a2 2 0 0 0 2-2c0-1.1.9-2 2-2h3.17"/><path d="M11 21.95V18a2 2 0 0 0-2-2a2 2 0 0 1-2-2v-1a2 2 0 0 0-2-2H2.05"/><circle cx="12" cy="12" r="10"/>',
    contrast: '<circle cx="12" cy="12" r="10"/><path d="M12 18a6 6 0 0 0 0-12v12z"/>',
  });

  // ---------- Corbeille ----------
  let bin = { count: 0, size: 0 }, binErr = false, emptying = false;
  // lecture ratée : on garde la dernière valeur connue, signalée comme incertaine (jamais un faux « Vide »)
  const loadBin = async () => {
    try { bin = (await window.ay.recycle()) || bin; binErr = false; } catch (e) { binErr = true; console.warn('corbeille', e.message); }
    AY.bus.emit('recycle', bin);
  };
  AY.register({
    id: 'recycle', icon: 'trash', name: 'Corbeille', category: 'Système', panelWidth: 300,
    render(el, ctx) {
      el.innerHTML = `${Icons.get('trash', 17)}<i class="x-badge" hidden></i>`;
      const badge = el.querySelector('.x-badge');
      const draw = () => {
        badge.hidden = !bin.count; badge.textContent = bin.count > 99 ? '99+' : bin.count;
        el.dataset.tip = binErr ? 'Corbeille · contenu inconnu' : bin.count ? `Corbeille · ${bin.count} élément${bin.count > 1 ? 's' : ''} · ${fmt.bytes(bin.size)}` : 'Corbeille vide';
      };
      const off = ctx.bus.on('recycle', draw);
      loadBin(); const t = setInterval(loadBin, 60e3);
      draw();
      return () => { off(); clearInterval(t); };
    },
    panel(p, ctx) {
      p.innerHTML = ctx.ui.head(Icons.get('trash', 16), 'Corbeille')
        + `<div class="x-bin"><div class="x-bin-ico">${Icons.get('trash', 30)}</div><div><b class="num"></b><span class="muted small"></span></div></div>
          <div class="x-actions"><button class="btn" data-a="open">${Icons.get('external', 14)} Ouvrir</button>
            <button class="btn danger" data-a="empty"></button></div>`;
      const em = p.querySelector('[data-a=empty]');
      const VIDER = `${Icons.get('trash', 14)} Vider`;
      // seuls les textes changent : une relecture n'annule ni la confirmation ni une suppression en cours
      const draw = () => {
        p.querySelector('.x-bin b').textContent = binErr && !bin.count ? 'Contenu inconnu' : bin.count ? `${bin.count} élément${bin.count > 1 ? 's' : ''}` : 'Vide';
        p.querySelector('.x-bin span').textContent = binErr ? 'Lecture impossible pour le moment' : bin.count ? fmt.bytes(bin.size) + ' occupés' : 'Déjà toute propre';
        if (emptying) { em.disabled = true; em.textContent = 'Suppression…'; return; }
        em.disabled = !bin.count && !binErr;
        if (em.dataset.sure !== '1') em.innerHTML = VIDER;
      };
      p.querySelector('[data-a=open]').onclick = () => { window.ay.open('shell:RecycleBinFolder'); ctx.closePanel(); };
      em.onclick = async () => {
        if (emptying) return;
        if (em.dataset.sure !== '1') { em.dataset.sure = '1'; em.textContent = 'Confirmer ?'; return; }
        emptying = true; delete em.dataset.sure; draw();
        try { await window.ay.recycleEmpty(); } catch (e) { console.warn('vider la corbeille', e.message); }
        emptying = false; await loadBin();
      };
      draw();
      const off = ctx.bus.on('recycle', draw);
      loadBin();
      return off;
    },
  });

  // ---------- Thème clair / sombre de Windows ----------
  AY.register({
    id: 'theme', icon: 'contrast', name: 'Thème clair/sombre', category: 'Système', win: true,
    render(el) {
      el.classList.add('clickable');
      let light = false;
      const draw = () => { el.innerHTML = Icons.get(light ? 'sun' : 'moon', 17); el.dataset.tip = `Windows en mode ${light ? 'clair' : 'sombre'} · clic pour basculer`; };
      window.ay.theme().then((t) => { light = !!t.light; draw(); }).catch(() => {});
      // changé ailleurs (Paramètres, tuile d'un autre écran, thème planifié) : l'icône suit
      const off = window.ay.onScheme((x) => { light = x.system === 'light'; draw(); });
      el.addEventListener('click', async () => {
        try { light = !(await window.ay.theme()).light; } catch { light = !light; } // l'état réel, pas celui du dernier affichage
        draw(); await window.ay.setTheme(light);
      });
      draw();
      return off;
    },
  });

  // ---------- Capture d'écran & presse-papiers ----------
  AY.register({
    id: 'screenshot', icon: 'scissors', name: "Capture d'écran", category: 'Système', win: true, tip: "Capture d'écran (Win+Maj+S)",
    render(el) { el.classList.add('clickable'); el.innerHTML = Icons.get('scissors', 17); el.addEventListener('click', () => window.ay.open('ms-screenclip:')); },
  });
  AY.register({
    id: 'clipboard', icon: 'clipboard', name: 'Presse-papiers', category: 'Système', win: true, tip: 'Historique du presse-papiers (Win+V)',
    render(el) { el.classList.add('clickable'); el.innerHTML = Icons.get('clipboard', 17); el.addEventListener('click', () => window.ay.clipboard()); },
  });

  // ---------- Horloges du monde ----------
  const CITIES = [
    ['New York', 'America/New_York'], ['Los Angeles', 'America/Los_Angeles'], ['Montréal', 'America/Toronto'], ['São Paulo', 'America/Sao_Paulo'],
    ['Londres', 'Europe/London'], ['Paris', 'Europe/Paris'], ['Casablanca', 'Africa/Casablanca'], ['Alger', 'Africa/Algiers'], ['Tunis', 'Africa/Tunis'],
    ['Istanbul', 'Europe/Istanbul'], ['Dubaï', 'Asia/Dubai'], ['Riyad', 'Asia/Riyadh'], ['Moscou', 'Europe/Moscow'], ['Mumbai', 'Asia/Kolkata'],
    ['Singapour', 'Asia/Singapore'], ['Shanghai', 'Asia/Shanghai'], ['Tokyo', 'Asia/Tokyo'], ['Séoul', 'Asia/Seoul'], ['Sydney', 'Australia/Sydney'],
  ];
  const clocks = () => (AY.config && AY.config.worldClocks) || ['America/New_York', 'Asia/Tokyo'];
  const cityOf = (tz) => (CITIES.find((c) => c[1] === tz) || [tz.split('/').pop().replace(/_/g, ' ')])[0];
  const timeIn = (tz) => { const c12 = AY.config && AY.config.clock12h; return new Date().toLocaleTimeString(c12 ? 'en-US' : 'fr-FR', { hour: c12 ? 'numeric' : '2-digit', minute: '2-digit', timeZone: tz }); };
  const offsetH = (tz) => {
    const n = new Date(); const a = new Date(n.toLocaleString('en-US', { timeZone: tz })); const b = new Date(n.toLocaleString('en-US'));
    const m = Math.round((a - b) / 18e5) * 30, abs = Math.abs(m);
    return m === 0 ? 'Même heure' : `${m > 0 ? '+' : '−'}${Math.floor(abs / 60)} h${abs % 60 ? ' ' + abs % 60 : ''}`;
  };
  const isNight = (tz) => { const h = +new Date().toLocaleString('en-US', { hour: 'numeric', hour12: false, timeZone: tz }); return h < 7 || h >= 20; };
  AY.register({
    id: 'worldclock', icon: 'earth', name: 'Horloges du monde', category: 'Productivité', tile: true, panelWidth: 320,
    render(el, ctx) {
      const draw = () => {
        const l = clocks().slice(0, 2);
        ctx.set(el, l.length ? l.map((tz) => `<div class="x-wc"><span class="t-sub">${esc(cityOf(tz))}</span><b class="num">${timeIn(tz)}</b></div>`).join('')
          : `${Icons.get('earth', 17)}`);
        el.dataset.tip = clocks().map((tz) => `${cityOf(tz)} ${timeIn(tz)}`).join(' · ') || 'Horloges du monde';
      };
      draw(); const t = setInterval(draw, 15e3);
      const off = ctx.bus.on('config', draw);
      return () => { clearInterval(t); off(); };
    },
    panel(p, ctx) {
      const draw = () => {
        const on = clocks();
        p.innerHTML = ctx.ui.head(Icons.get('earth', 16), 'Horloges du monde')
          + `<div class="x-wcl">${on.map((tz) => `<div class="x-wcr"><span class="x-wcd">${Icons.get(isNight(tz) ? 'moon' : 'sun', 15)}</span>
              <span class="x-wcn"><b>${esc(cityOf(tz))}</b><small>${offsetH(tz)}</small></span><b class="num x-wct">${timeIn(tz)}</b>
              <button class="icon-btn" data-rm="${tz}" title="Retirer">${Icons.get('x', 14)}</button></div>`).join('') || '<div class="muted small" style="padding:10px">Ajoute une ville pour voir son heure</div>'}</div>`
          + ctx.ui.sec('Ajouter', `<div class="chips x-pad">${CITIES.filter((c) => !on.includes(c[1])).map((c) => `<button class="chip" data-add="${c[1]}">${esc(c[0])}</button>`).join('')}</div>`);
        p.querySelectorAll('[data-rm]').forEach((b) => (b.onclick = () => save(on.filter((x) => x !== b.dataset.rm))));
        p.querySelectorAll('[data-add]').forEach((b) => (b.onclick = () => save([...on, b.dataset.add])));
      };
      const save = (l) => { AY.config.worldClocks = l; draw(); AY.bus.emit('config', AY.config); window.ay.setConfig({ worldClocks: l }); };
      draw(); const t = setInterval(draw, 15e3);
      return () => clearInterval(t);
    },
  });

  // ---------- Processus actifs (les plus gourmands) et apps au démarrage ----------
  let procTab = 'now'; // onglet gardé d'une ouverture à l'autre
  AY.register({
    id: 'procs', icon: 'gauge', name: 'Processus actifs', category: 'Système', tip: 'Processus les plus gourmands', panelWidth: 360,
    render(el) { el.innerHTML = Icons.get('activity', 17); },
    panel(p, ctx) {
      p.innerHTML = ctx.ui.head(Icons.get('activity', 16), 'Processus actifs', '', `<button class="icon-btn" data-tm data-win title="Gestionnaire des tâches">${Icons.get('external', 15)}</button>`)
        + `<div class="x-tabs"><div class="seg" role="tablist"><button data-tab="now" role="tab">En cours</button><button data-tab="boot" role="tab">Au démarrage</button></div></div><div class="x-tab"></div>`;
      p.querySelector('[data-tm]').onclick = () => { window.ay.open('ms-taskmanager:'); ctx.closePanel(); };
      let stop = null;
      const show = (tab) => {
        procTab = tab;
        if (stop) stop();
        p.querySelectorAll('[data-tab]').forEach((b) => { b.classList.toggle('on', b.dataset.tab === tab); b.setAttribute('aria-selected', b.dataset.tab === tab); });
        const box = p.querySelector('.x-tab');
        if (tab === 'boot') { box.className = 'x-tab su'; stop = AY.startupView(box); return; }
        box.className = 'x-tab x-pl';
        box.innerHTML = '<div class="muted small" style="padding:12px">Mesure en cours…</div>';
        stop = AY.procList(box, {
          every: 2500,
          empty: (err) => {
            if (err) console.error('procs', err);
            return `<div class="muted small" style="padding:12px">${err ? 'Impossible de lire les processus pour l’instant · nouvel essai dans 3 s' : 'Windows n’a renvoyé aucun processus · nouvel essai dans 3 s'}</div>`;
          },
        });
      };
      p.querySelectorAll('[data-tab]').forEach((b) => (b.onclick = () => show(b.dataset.tab)));
      show(procTab);
      return () => stop && stop();
    },
  });
  AY.register({
    id: 'startup', icon: 'power', name: 'Démarrage', category: 'Système', tip: 'Apps lancées au démarrage', panelWidth: 360,
    render(el) { el.innerHTML = Icons.get('power', 17); },
    panel(p, ctx) {
      p.innerHTML = ctx.ui.head(Icons.get('power', 16), 'Au démarrage', '', `<button class="icon-btn" data-reload title="Relire">${Icons.get('refresh', 15)}</button>`) + '<div class="su"></div>';
      let stop = AY.startupView(p.querySelector('.su'));
      p.querySelector('[data-reload]').onclick = () => { stop(); stop = AY.startupView(p.querySelector('.su')); };
      return () => stop();
    },
  });

  const css = document.createElement('style');
  css.textContent = `
    .x-badge { position: absolute; top: 3px; right: 2px; min-width: 14px; height: 14px; padding: 0 3px; border-radius: 99px; background: var(--bad); color: #fff;
      font: 700 9px/14px var(--font); font-style: normal; text-align: center; font-variant-numeric: tabular-nums; }
    .w-recycle { position: relative; }
    .x-pad { padding: 2px 12px 12px; }
    .x-bin { display: flex; align-items: center; gap: 14px; padding: 14px; margin: 4px 10px 10px; background: var(--row); border-radius: 14px; }
    .x-bin-ico { width: 52px; height: 52px; border-radius: 14px; display: grid; place-items: center; background: var(--hover); color: var(--fg2); }
    .x-bin b { display: block; font-size: 15px; } .x-bin span { display: block; margin-top: 2px; }
    .x-actions { display: flex; gap: 8px; margin: 0 10px 12px; } .x-actions .btn { flex: 1; justify-content: center; display: inline-flex; align-items: center; gap: 6px; }
    .w-worldclock { gap: 12px; }
    .x-wc { display: flex; flex-direction: column; line-height: 1.15; }
    .x-wc b { font-size: 13px; font-weight: 700; }
    .x-wcl { display: flex; flex-direction: column; gap: 4px; margin: 2px 10px 4px; }
    .x-wcr { display: flex; align-items: center; gap: 10px; padding: 8px 8px 8px 10px; background: var(--row); border-radius: 12px; }
    .x-wcd { width: 28px; height: 28px; border-radius: 9px; display: grid; place-items: center; background: var(--hover); color: var(--fg2); flex: none; }
    .x-wcn { flex: 1; display: flex; flex-direction: column; line-height: 1.2; } .x-wcn small { color: var(--fg2); font-size: 11px; }
    .x-wct { font-size: 18px; font-weight: 700; }
    .x-wcr .icon-btn { opacity: 0; transition: opacity .15s; } .x-wcr:hover .icon-btn, .x-wcr:focus-within .icon-btn { opacity: 1; }
  `;
  document.head.appendChild(css);
})();
