// Widgets système : CPU, RAM, Stockage, Batterie
(() => {
  const history = { cpu: [], ram: [] };
  AY.bus.on('stats', (s) => {
    history.cpu.push(s.cpu); if (history.cpu.length > 60) history.cpu.shift();
    const ram = Math.round((1 - s.memFree / s.memTotal) * 100);
    history.ram.push(ram); if (history.ram.length > 60) history.ram.shift();
  });

  function ringWidget(el, ctx, icon, getPct, getTip) {
    const draw = (s) => {
      if (!s) { el.innerHTML = `<div class="ring-wrap">${ctx.ring(0)}${Icons.get(icon, 12)}</div><span class="val">--%</span>`; return; }
      const pct = getPct(s);
      el.innerHTML = `<div class="ring-wrap">${ctx.ring(pct, 26, 3, ctx.levelColor(pct))}${Icons.get(icon, 12)}</div><span class="val">${pct}%</span>`;
      el.dataset.tip = getTip(s, pct);
    };
    draw(ctx.stats);
    return ctx.bus.on('stats', (s) => { draw(s); ctx.refreshPanel(); });
  }

  AY.register({
    id: 'cpu', name: 'CPU', category: 'Système', panelWidth: 300,
    render: (el, ctx) => ringWidget(el, ctx, 'cpu', (s) => s.cpu, (s) => `Processeur · ${s.cpu}%`),
    panel(p, ctx) {
      const s = ctx.stats; if (!s) return;
      p.innerHTML = `
        <div class="p-head"><div><div class="p-title">Processeur</div><div class="p-sub">${ctx.esc(s.cpuModel.trim())}</div></div></div>
        <div class="card"><div class="row between"><span class="big">${s.cpu}%</span><span class="muted">${s.cores} cœurs logiques</span></div>
        <div style="margin-top:8px">${ctx.spark(history.cpu, 248, 64, ctx.levelColor(s.cpu))}</div></div>
        <div class="card row between"><span class="muted">Allumé depuis</span><b>${Math.floor(s.uptime / 86400)}j ${Math.floor((s.uptime % 86400) / 3600)}h ${Math.floor((s.uptime % 3600) / 60)}min</b></div>
        <button class="btn" style="width:100%;margin-top:8px" data-act="tm">Ouvrir le Gestionnaire des tâches</button>`;
      p.querySelector('[data-act=tm]').onclick = () => window.ay.open('taskmgr.exe');
    },
  });

  AY.register({
    id: 'ram', name: 'RAM', category: 'Système', panelWidth: 300,
    render: (el, ctx) => ringWidget(el, ctx, 'ram',
      (s) => Math.round((1 - s.memFree / s.memTotal) * 100),
      (s) => `Mémoire · ${ctx.fmt.bytes(s.memTotal - s.memFree)} / ${ctx.fmt.bytes(s.memTotal)}`),
    panel(p, ctx) {
      const s = ctx.stats; if (!s) return;
      const used = s.memTotal - s.memFree; const pct = Math.round((used / s.memTotal) * 100);
      p.innerHTML = `
        <div class="p-head"><div class="p-title">Mémoire</div><span class="p-sub">${ctx.fmt.bytes(s.memTotal)}</span></div>
        <div class="card"><div class="row between"><span class="big">${pct}%</span><span class="muted">${ctx.fmt.bytes(used)} utilisés</span></div>
        <div style="margin-top:8px">${ctx.spark(history.ram, 248, 64, ctx.levelColor(pct))}</div></div>
        <div class="card row between"><span class="muted">Disponible</span><b>${ctx.fmt.bytes(s.memFree)}</b></div>`;
    },
  });

  AY.register({
    id: 'storage', name: 'Stockage', category: 'Système', panelWidth: 300,
    render: (el, ctx) => ringWidget(el, ctx, 'disk',
      (s) => { const c = s.disks[0]; return c ? Math.round((1 - c.free / c.total) * 100) : 0; },
      (s) => { const c = s.disks[0]; return c ? `${c.letter}: · ${ctx.fmt.bytes(c.free)} libres` : 'Stockage'; }),
    panel(p, ctx) {
      const s = ctx.stats; if (!s) return;
      p.innerHTML = `<div class="p-head"><div class="p-title">Stockage</div></div>` + s.disks.map((d) => {
        const pct = Math.round((1 - d.free / d.total) * 100);
        return `<div class="card list-item" data-drive="${d.letter}" style="cursor:pointer;display:block">
          <div class="row between"><b>Disque ${d.letter}:</b><span class="muted">${ctx.fmt.bytes(d.free)} libres sur ${ctx.fmt.bytes(d.total)}</span></div>
          <div class="bar" style="margin-top:8px"><i style="width:${pct}%;background:${ctx.levelColor(pct)}"></i></div></div>`;
      }).join('');
      p.querySelectorAll('[data-drive]').forEach((n) => (n.onclick = () => window.ay.open(n.dataset.drive + ':\\')));
    },
  });

  // Batterie : API navigateur (masquée automatiquement sur PC fixe)
  AY.register({
    id: 'battery', name: 'Batterie', category: 'Système',
    render(el, ctx) {
      let bat = null;
      const draw = () => {
        if (!bat) return;
        // Sans batterie (PC fixe), Chromium renvoie 100 % en charge, chargingTime = 0 : on masque le widget
        el.style.display = bat.charging && bat.level === 1 && bat.chargingTime === 0 ? 'none' : '';
        const pct = Math.round(bat.level * 100);
        const color = bat.charging ? 'var(--good)' : pct <= 20 ? 'var(--bad)' : pct <= 40 ? 'var(--warn)' : 'var(--fg)';
        el.innerHTML = `<div class="bat"><i style="width:${pct}%;background:${color}"></i>${bat.charging ? Icons.get('bolt', 10, 'class="ico bolt"') : ''}</div><span class="val">${pct}%</span>`;
        const mins = bat.charging ? bat.chargingTime : bat.dischargingTime;
        el.dataset.tip = `Batterie ${pct}%` + (bat.charging ? ' · en charge' : '') +
          (isFinite(mins) && mins > 0 ? ` · ${Math.floor(mins / 3600)}h${ctx.fmt.pad(Math.floor((mins % 3600) / 60))} ${bat.charging ? 'avant la charge complète' : 'restantes'}` : '');
      };
      if (navigator.getBattery) navigator.getBattery().then((b) => {
        bat = b; draw();
        ['levelchange', 'chargingchange', 'chargingtimechange', 'dischargingtimechange'].forEach((e) => b.addEventListener(e, draw));
      });
      el.classList.add('clickable');
      el.addEventListener('click', () => window.ay.open('ms-settings:batterysaver'));
    },
  });

  const css = document.createElement('style');
  css.textContent = `
    .bat { position: relative; width: 24px; height: 12px; border: 1.6px solid var(--fg2); border-radius: 4px; padding: 1px; }
    .bat::after { content: ""; position: absolute; right: -4px; top: 3px; width: 2px; height: 4px; background: var(--fg2); border-radius: 0 2px 2px 0; }
    .bat > i { display: block; height: 100%; border-radius: 2px; }
    .bat .bolt { position: absolute; inset: 0; margin: auto; color: #fff; filter: drop-shadow(0 0 1px #000); }
  `;
  document.head.appendChild(css);
})();
