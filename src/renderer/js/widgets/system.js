// Widgets système : CPU, RAM, GPU, Stockage (tous les disques), Batterie
(() => {
  const history = { cpu: [], ram: [], gpu: [] };
  const keep = (k, v) => { history[k].push(v); if (history[k].length > 60) history[k].shift(); };
  AY.bus.on('stats', (s) => {
    keep('cpu', s.cpu);
    keep('ram', Math.round((1 - s.memFree / s.memTotal) * 100));
    if (s.gpu) keep('gpu', Math.round(s.gpu.util));
  });
  const ramPct = (s) => Math.round((1 - s.memFree / s.memTotal) * 100);
  const diskPct = (d) => Math.round((1 - d.free / d.total) * 100);
  // Disque : lettre « C » sous Windows ; ailleurs, point de montage (« / », « /home ») et une initiale pour la pastille
  const diskName = (d) => (AY.win ? d.letter + ':' : d.letter);
  const diskMark = (d) => (AY.win || d.letter === '/' ? d.letter : (d.label || d.letter).slice(0, 1).toUpperCase());

  // Anneau compact : icône + valeur au centre ; mis à jour sans recréer le SVG. getPct -> null : pas encore de mesure
  function ringTile(el, ctx, icon, getPct, getTip) {
    el.innerHTML = `<div class="ring-wrap">${ctx.ring(0, 30, 2.6)}<div class="ring-in">${Icons.get(icon, 10)}<b class="num">--</b></div></div>`;
    const svg = el.querySelector('svg.ring'), b = el.querySelector('b');
    const draw = (s) => {
      if (!s) return;
      const pct = getPct(s);
      ctx.updateRing(svg, pct || 0, ctx.levelColor(pct || 0));
      b.textContent = pct == null ? '--' : pct;
      el.dataset.tip = getTip(s, pct);
    };
    draw(ctx.stats);
    return ctx.bus.on('stats', draw);
  }

  // au-delà d'un jour, sans les minutes : la case garde une seule ligne (« 12 j 23 h »)
  const uptime = (s) => { const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600); return d ? `${d} j ${h} h` : `${h} h ${fmt.pad(Math.floor((s % 3600) / 60))}`; };
  const { fmt, esc } = AY;

  // Grand graphique (historique 2 min) avec grille, comme le Gestionnaire des tâches mais épuré
  function chart(values, color) {
    const W = 340, Hh = 92, n = 60;
    const v = [...Array(Math.max(0, n - values.length)).fill(null), ...values.slice(-n)];
    const step = W / (n - 1);
    const pts = v.map((x, i) => (x == null ? null : `${(i * step).toFixed(1)},${(Hh - (x / 100) * (Hh - 4) - 2).toFixed(1)}`)).filter(Boolean);
    const first = v.findIndex((x) => x != null);
    const x0 = (Math.max(first, 0) * step).toFixed(1);
    return `<svg class="sy-chart" viewBox="0 0 ${W} ${Hh}" preserveAspectRatio="none">
      ${[25, 50, 75].map((g) => `<line x1="0" x2="${W}" y1="${Hh - (g / 100) * (Hh - 4) - 2}" y2="${Hh - (g / 100) * (Hh - 4) - 2}"/>`).join('')}
      ${pts.length > 1 ? `<polygon points="${x0},${Hh} ${pts.join(' ')} ${W},${Hh}" fill="${color}" fill-opacity=".18"/>
      <polyline points="${pts.join(' ')}" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>` : ''}
    </svg>`;
  }
  const stat = (k, v) => `<div class="sy-st"><small>${k}</small><b class="num">${v}</b></div>`;

  // Panneau « moniteur » : en-tête + graphique + chiffres + apps ; mis à jour en place toutes les 2 s
  function monitorPanel(p, ctx, o) {
    const { ui } = ctx;
    p.innerHTML = ui.head(Icons.get(o.icon, 18), o.title, '', `<button class="icon-btn" data-act="tm" data-win title="Gestionnaire des tâches">${Icons.get('external', 15)}</button>`) +
      `<div class="sy-hero"><b class="num sy-big"></b><span class="sy-sub"></span></div>
       <div class="sy-cw"></div><div class="sy-stats"></div>
       <div class="sec-h" style="padding-top:12px">${o.listTitle}</div><div class="x-pl sy-pl"></div>
       <button class="su-more sy-boot" data-boot>Apps lancées au démarrage</button>`;
    p.querySelector('[data-act=tm]').onclick = () => { window.ay.open('taskmgr.exe'); ctx.closePanel(); };
    const draw = (s) => {
      if (!s) return;
      const pct = o.pct(s), hist = history[o.key], c = ctx.levelColor(pct || 0);
      p.querySelector('.sy-big').innerHTML = pct == null ? '--' : `${pct}<small>%</small>`;
      p.querySelector('.sy-big').style.color = c;
      p.querySelector('.sy-sub').innerHTML = o.sub(s);
      p.querySelector('.sy-cw').innerHTML = chart(hist, c);
      const avg = hist.length ? Math.round(hist.reduce((a, b) => a + b, 0) / hist.length) : pct;
      const peak = hist.length ? Math.max(...hist) : pct;
      const pc = (v) => (v == null ? '--' : v + '\u202f%');
      p.querySelector('.sy-stats').innerHTML = stat('Moyenne', pc(avg)) + stat('Pic', pc(peak)) + o.stats(s).map(([k, v]) => stat(k, v)).join('');
    };
    draw(ctx.stats);
    const off = ctx.bus.on('stats', draw);
    const list = p.querySelector('.sy-pl');
    list.innerHTML = '<div class="muted small" style="padding:10px">Mesure en cours…</div>';
    const stop = AY.procList(list, { by: o.by, max: 5, every: 3000, empty: () => `<div class="muted small" style="padding:10px">${o.empty || 'Windows n’a renvoyé aucun processus · nouvel essai dans 3 s'}</div>` });
    // apps au démarrage dans le même panneau (le widget Démarrage n'est pas forcément dans le dock) ; Retour : le moniteur
    let stopBoot = null;
    p.querySelector('[data-boot]').onclick = () => {
      off(); stop();
      p.innerHTML = ui.head(Icons.get('power', 16), 'Au démarrage', '', `<button class="icon-btn" data-back title="Retour au moniteur">${Icons.get('chevL', 15)}</button>`) + '<div class="su"></div>';
      p.querySelector('[data-back]').onclick = () => ctx.refreshPanel();
      stopBoot = AY.startupView(p.querySelector('.su'));
    };
    return () => { off(); stop(); if (stopBoot) stopBoot(); };
  }

  AY.register({
    id: 'cpu', icon: 'cpu', name: 'CPU', category: 'PC et réseau', panelWidth: 360, tile: true,
    render: (el, ctx) => ringTile(el, ctx, 'cpu', (s) => s.cpu, (s) => `Processeur · ${s.cpu}\u202f%`),
    panel: (p, ctx) => monitorPanel(p, ctx, {
      key: 'cpu', icon: 'cpu', title: 'Processeur', by: 'cpu', listTitle: 'Apps les plus actives',
      pct: (s) => s.cpu,
      sub: (s) => `<span class="ellipsis">${esc(s.cpuModel.trim())}</span>`,
      stats: (s) => [['Cœurs', s.cores], ['Allumé', uptime(s.uptime)]],
    }),
  });

  AY.register({
    id: 'ram', icon: 'ram', name: 'RAM', category: 'PC et réseau', panelWidth: 360, tile: true,
    render: (el, ctx) => ringTile(el, ctx, 'ram', ramPct, (s) => `Mémoire · ${ctx.fmt.bytes(s.memTotal - s.memFree)} / ${ctx.fmt.bytes(s.memTotal)}`),
    panel: (p, ctx) => monitorPanel(p, ctx, {
      key: 'ram', icon: 'ram', title: 'Mémoire', by: 'mem', listTitle: 'Apps les plus gourmandes',
      pct: ramPct,
      sub: (s) => `${fmt.bytes(s.memTotal - s.memFree)} utilisés sur ${fmt.bytes(s.memTotal)}`,
      stats: (s) => [['Disponible', fmt.bytes(s.memFree)], ['Total', fmt.bytes(s.memTotal)]],
    }),
  });

  // GPU : charge de la carte graphique (moteur le plus occupé, comme le Gestionnaire des tâches) et mémoire vidéo.
  // Mesurée seulement quand ce widget est dans le dock (needsGpu). s.gpu : undefined = pas encore mesurée, null = introuvable.
  const gpuPct = (s) => (s.gpu ? Math.round(s.gpu.util) : null);
  const vram = (g) => `${fmt.bytes(g.vramUsed)} / ${fmt.bytes(g.vramTotal)}`;
  // « 1,7 / 8,0 Go » : tient dans une case des chiffres
  const vramShort = (g) => { const a = fmt.bytes(g.vramUsed), b = fmt.bytes(g.vramTotal); return a.split(' ')[1] === b.split(' ')[1] ? `${a.split(' ')[0]} / ${b}` : `${a} / ${b}`; };
  const video = (g) => Math.round(Math.max(g.engines.VideoDecode || 0, g.engines.VideoEncode || 0));
  AY.register({
    id: 'gpu', icon: 'gpu', name: 'GPU', category: 'PC et réseau', panelWidth: 360, tile: true, needsGpu: true,
    render: (el, ctx) => ringTile(el, ctx, 'gpu', gpuPct, (s, pct) => (s.gpu ? `Carte graphique · ${pct}\u202f% · mémoire vidéo ${vram(s.gpu)}`
      : s.gpu === null ? 'Carte graphique : charge introuvable sur ce PC' : 'Carte graphique · mesure en cours')),
    panel: (p, ctx) => monitorPanel(p, ctx, {
      key: 'gpu', icon: 'gpu', title: 'Carte graphique', by: 'gpu', listTitle: 'Apps qui l’utilisent le plus',
      empty: AY.win ? undefined : 'Pas de détail par app sur ce système',
      pct: gpuPct,
      sub: (s) => (s.gpu ? `<span class="ellipsis">${esc(s.gpu.name)}</span>` : s.gpu === null ? 'Charge introuvable : le pilote ne la donne pas' : 'Mesure en cours…'),
      stats: (s) => (s.gpu ? [['Mémoire', vramShort(s.gpu)], 'VideoDecode' in s.gpu.engines ? ['Vidéo', video(s.gpu) + '\u202f%'] : ['Libre', fmt.bytes(s.gpu.vramTotal - s.gpu.vramUsed)]] : []),
    }),
  });

  // Stockage : une ligne par disque (« 24 Go libres » + barre)
  AY.register({
    id: 'storage', icon: 'disk', name: 'Stockage', category: 'PC et réseau', panelWidth: 360, tile: true,
    render(el, ctx) {
      const draw = (s) => {
        if (!s) { ctx.set(el, `${Icons.get('disk', 16)}<div class="t-col"><span class="t-sub">…</span></div>`); return; }
        let disks = s.disks.filter((d) => !d.removable);
        const pick = ctx.config.disks || [];
        if (pick.length) disks = s.disks.filter((d) => pick.includes(d.letter));
        disks = disks.slice(0, 2);
        el.classList.toggle('multi', disks.length > 1);
        ctx.set(el, disks.length ? `<div class="t-col st-col">${disks.map((d) => {
          const pct = diskPct(d);
          return `<div class="st-line"><span class="st-letter">${diskMark(d)}</span>
            <div class="t-col"><span class="t-row"><span class="t-val st-free">${ctx.fmt.bytes(d.free)}</span>${disks.length === 1 ? '<span class="t-sub">libres</span>' : ''}</span>
            <span class="t-bar"><i style="width:${pct}%;background:${ctx.levelColor(pct)}"></i></span></div></div>`;
        }).join('')}</div>` : `${Icons.get('disk', 16)}`);
        el.dataset.tip = s.disks.map((d) => `${diskName(d)} ${ctx.fmt.bytes(d.free)} libres sur ${ctx.fmt.bytes(d.total)}`).join(' · ');
        // replié : anneau du disque principal + Go libres au centre
        const d0 = disks[0], gb = d0 && d0.free / 1024 ** 3;
        ctx.mini(el, d0 && { pct: diskPct(d0), color: ctx.levelColor(diskPct(d0)), text: gb >= 1000 ? (gb / 1024).toFixed(1).replace('.', ',') + 'T' : Math.round(gb) + 'G' });
      };
      draw(ctx.stats);
      return ctx.bus.on('stats', draw);
    },
    panel(p, ctx) {
      const { ui } = ctx;
      const body = () => {
        const s = ctx.stats; if (!s) return '<p class="empty">Chargement…</p>';
        const tot = s.disks.reduce((a, d) => a + d.total, 0), free = s.disks.reduce((a, d) => a + d.free, 0);
        return `<div class="sy-hero"><b class="num sy-big">${fmt.bytes(free)}</b><span class="sy-sub">libres sur ${fmt.bytes(tot)} · ${s.disks.length} disque${s.disks.length > 1 ? 's' : ''}</span></div>
          <div class="sy-disks">${s.disks.map((d) => {
            const pct = diskPct(d), c = ctx.levelColor(pct);
            return `<button class="sy-disk" data-drive="${d.letter}">
              <span class="sy-dring">${ctx.ring(pct, 46, 5, c)}<b class="num">${diskMark(d)}</b></span>
              <span class="sy-dinfo"><b class="ellipsis">${d.label ? esc(d.label) : d.removable ? 'Disque amovible' : 'Disque local'}</b>
                <small>${fmt.bytes(d.free)} libres sur ${fmt.bytes(d.total)}</small>
                <span class="sy-dbar"><i style="width:${pct}%;background:${c}"></i></span></span>
              <b class="num sy-dpct" style="color:${c}">${pct}\u202f%</b></button>`;
          }).join('')}</div>`;
      };
      p.innerHTML = ui.head(Icons.get('disk', 18), 'Stockage') + '<div class="sy-sbody"></div>' +
        `<div class="sy-actions"><button class="btn small" data-act="clean" data-win>${Icons.get('trash', 12)} Assistant de stockage</button><button class="btn small" data-act="pc" data-win>${Icons.get('folder', 12)} Ce PC</button></div>`;
      const b = p.querySelector('.sy-sbody');
      let last = '';
      const draw = () => { const h = body(); if (h === last) return; last = h; b.innerHTML = h; b.querySelectorAll('[data-drive]').forEach((n) => (n.onclick = () => window.ay.open(AY.win ? n.dataset.drive + ':\\' : n.dataset.drive))); };
      draw();
      p.querySelector('[data-act=clean]').onclick = () => window.ay.open('ms-settings:storagesense');
      p.querySelector('[data-act=pc]').onclick = () => window.ay.open('shell:MyComputerFolder');
      return ctx.bus.on('stats', draw);
    },
  });

  // Batterie : pile horizontale + pourcentage (comme Windows 11 / macOS), masquée automatiquement sur PC fixe
  let bat = null;
  const batWaiters = [];
  if (navigator.getBattery) navigator.getBattery().then((x) => { bat = x; batWaiters.splice(0).forEach((f) => f()); });
  const onBat = (f) => { if (bat) f(); else batWaiters.push(f); };
  const batInfo = () => {
    const pct = Math.round(bat.level * 100);
    const secs = bat.charging ? bat.chargingTime : bat.dischargingTime;
    const t = isFinite(secs) && secs > 0 ? `${Math.floor(secs / 3600)} h ${fmt.pad(Math.floor((secs % 3600) / 60))}` : '';
    return { pct, t, color: bat.charging ? 'var(--good)' : pct <= 20 ? 'var(--bad)' : pct <= 35 ? 'var(--warn)' : 'var(--fg)' };
  };
  AY.register({
    id: 'battery', icon: 'battery', name: 'Batterie', category: 'PC et réseau', tile: true, panelWidth: 320,
    render(el, ctx) {
      el.innerHTML = `<span class="batt"><i></i>${Icons.get('boltFill', 11, 'class="batt-bolt"')}</span><b class="num">--</b>`;
      const fill = el.querySelector('.batt i'), b = el.querySelector('b');
      const draw = () => {
        el.style.display = bat.charging && bat.level === 1 && bat.chargingTime === 0 ? 'none' : '';
        const { pct, t, color } = batInfo();
        fill.style.width = Math.max(pct, 6) + '%';
        fill.style.background = color;
        el.classList.toggle('charging', !!bat.charging);
        el.classList.toggle('low', !bat.charging && pct <= 20);
        b.textContent = pct + '%';
        el.dataset.tip = `Batterie ${pct}\u202f%` + (bat.charging ? ' · en charge' : '') + (t ? ` · ${t} ${bat.charging ? 'avant charge complète' : 'restantes'}` : '');
      };
      onBat(() => { draw(); ['levelchange', 'chargingchange', 'chargingtimechange', 'dischargingtimechange'].forEach((e) => bat.addEventListener(e, draw)); });
    },
    panel(p, ctx) {
      p.innerHTML = ctx.ui.head(Icons.get('battery', 18), 'Batterie') + '<div class="sy-bbody"><p class="empty">Chargement…</p></div>' +
        `<div class="sy-actions"><button class="btn small" data-act="saver" data-win>${Icons.get('bolt', 12)} Économiseur</button><button class="btn small" data-act="power" data-win>${Icons.get('settings', 12)} Alimentation</button></div>`;
      p.querySelector('[data-act=saver]').onclick = () => window.ay.open('ms-settings:batterysaver');
      p.querySelector('[data-act=power]').onclick = () => window.ay.open('ms-settings:powersleep');
      const draw = () => {
        const { pct, t, color } = batInfo();
        p.querySelector('.sy-bbody').innerHTML = `<div class="sy-bat">
            <span class="sy-bcell"><i style="width:${pct}%;background:${color}"></i>${bat.charging ? Icons.get('boltFill', 22) : ''}</span>
            <span class="sy-binfo"><b class="num">${pct}\u202f%</b><small>${bat.charging ? (pct >= 100 ? 'Chargée' : 'En charge') : 'Sur batterie'}${t ? ` · ${t} ${bat.charging ? 'avant 100\u202f%' : 'restantes'}` : ''}</small></span></div>`;
      };
      const evs = ['levelchange', 'chargingchange', 'chargingtimechange', 'dischargingtimechange'];
      let alive = true;
      onBat(() => { if (!alive) return; draw(); evs.forEach((e) => bat.addEventListener(e, draw)); });
      return () => { alive = false; if (bat) evs.forEach((e) => bat.removeEventListener(e, draw)); };
    },
  });

  const css = document.createElement('style');
  css.textContent = `
    .w-cpu, .w-ram, .w-gpu { width: var(--item-h); padding: 0 !important; justify-content: center !important; }
    /* largeur fixe (« 100% » tient dedans) : le dock ne bouge pas quand le pourcentage change */
    .w-battery { width: calc(66 * var(--u)); gap: 6px; justify-content: center !important; padding: 0 !important; }
    .w-battery b { font-size: 12px; font-weight: 600; min-width: 3.2ch; text-align: left; }
    .batt { position: relative; display: block; width: 22px; height: 11px; border-radius: 3.5px; box-shadow: inset 0 0 0 1.2px color-mix(in srgb, var(--fg) 55%, transparent); padding: 2px; flex: none; }
    .batt::after { content: ''; position: absolute; right: -3px; top: 3.5px; width: 1.6px; height: 4px; border-radius: 0 1px 1px 0; background: color-mix(in srgb, var(--fg) 55%, transparent); }
    .batt i { display: block; height: 100%; border-radius: 1.6px; transition: width .4s var(--ease), background-color .3s; }
    .w-battery .batt-bolt { position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%); fill: var(--fg); stroke: var(--dock-bg); stroke-width: 46px; paint-order: stroke; display: none; }
    .w-battery.charging .batt-bolt { display: block; }
    .w-battery.low b { color: var(--bad); }
    body.ay-edit .w-battery { display: flex !important; }
    .w-storage { width: calc(118 * var(--u)); }
    .w-storage.multi { width: calc(178 * var(--u)); }
    .st-col { flex-direction: row; gap: 10px; }
    .st-line { display: flex; align-items: center; gap: 6px; flex: 1; min-width: 0; }
    .st-letter { width: 16px; height: 16px; border-radius: 5px; background: var(--hover); font-size: 10px; font-weight: 700; display: grid; place-items: center; flex: none; color: var(--fg2); }
    .w-storage.multi .st-free { font-size: 12.5px; }

    /* Panneaux moniteur */
    .sy-hero { display: flex; flex-direction: column; padding: 0 14px 8px; line-height: 1.1; min-width: 0; }
    .sy-big { font-size: 30px; font-weight: 700; letter-spacing: -.5px; font-family: var(--font-num); transition: color .3s; }
    .sy-big small { font-size: 16px; font-weight: 600; margin-left: 2px; opacity: .8; }
    .sy-sub { font-size: 12px; color: var(--fg2); margin-top: 4px; min-width: 0; display: flex; }
    .sy-cw { margin: 0 18px; height: 92px; border-radius: 12px; background: var(--row); overflow: hidden; }
    .sy-chart { width: 100%; height: 100%; display: block; }
    .sy-chart line { stroke: var(--sep); stroke-width: 1; vector-effect: non-scaling-stroke; }
    .sy-stats { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; margin: 8px 12px 0; }
    .sy-st { background: var(--row); border-radius: 10px; padding: 7px 9px; display: flex; flex-direction: column; gap: 2px; min-width: 0; }
    .sy-st small { font-size: 10px; color: var(--fg2); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .sy-st b { font-size: 12.5px; font-weight: 650; white-space: nowrap; }
    .sy-disks { display: flex; flex-direction: column; gap: 6px; margin: 0 10px; }
    .sy-disk { display: flex; align-items: center; gap: 12px; padding: 10px 12px; border-radius: 14px; background: var(--row); text-align: left; transition: background .15s; }
    .sy-disk:hover { background: var(--hover); }
    .sy-dring { position: relative; width: 46px; height: 46px; flex: none; }
    .sy-dring b { position: absolute; inset: 0; display: grid; place-items: center; font-size: 12px; font-weight: 700; }
    .sy-dinfo { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px; }
    .sy-dinfo b { font-size: 13px; font-weight: 650; } .sy-dinfo small { font-size: 11.5px; color: var(--fg2); }
    .sy-dbar { height: 5px; border-radius: 99px; background: var(--hover); overflow: hidden; margin-top: 2px; } .sy-dbar i { display: block; height: 100%; border-radius: 99px; }
    .sy-dpct { font-size: 13px; font-weight: 700; }
    .sy-actions { display: flex; gap: 6px; padding: 10px 10px 12px; }
    .sy-actions .btn { flex: 1; display: inline-flex; align-items: center; justify-content: center; gap: 6px; }
    .sy-bat { display: flex; align-items: center; gap: 16px; margin: 0 10px; padding: 16px; border-radius: 14px; background: var(--row); }
    .sy-bcell { position: relative; width: 74px; height: 36px; border-radius: 9px; box-shadow: inset 0 0 0 2px color-mix(in srgb, var(--fg) 45%, transparent); padding: 4px; flex: none; display: block; }
    .sy-bcell::after { content: ''; position: absolute; right: -6px; top: 11px; width: 4px; height: 14px; border-radius: 0 3px 3px 0; background: color-mix(in srgb, var(--fg) 45%, transparent); }
    .sy-bcell i { display: block; height: 100%; border-radius: 5px; }
    .sy-bcell svg { position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%); color: #fff; stroke: rgba(0,0,0,.35); stroke-width: 18px; paint-order: stroke; }
    .sy-binfo { display: flex; flex-direction: column; gap: 3px; } .sy-binfo b { font-size: 24px; font-weight: 700; } .sy-binfo small { font-size: 12px; color: var(--fg2); }
  `;
  document.head.appendChild(css);
})();
