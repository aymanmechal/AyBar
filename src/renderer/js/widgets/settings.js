// Widget Réglages : apparence, barre Windows, widgets (activer / ordonner)
(() => {
  AY.register({
    id: 'settings', name: 'Réglages', category: 'Système', panelWidth: 360, tip: 'Réglages AyBar',
    render(el) { el.innerHTML = Icons.get('settings', 18); },
    panel(p, ctx) {
      const draw = () => {
        const c = ctx.config;
        const seg = (key, opts) => `<div class="seg">${opts.map(([v, l]) => `<button data-k="${key}" data-v="${v}" class="${c[key] === v ? 'on' : ''}">${l}</button>`).join('')}</div>`;
        const sw = (key) => `<button class="switch ${c[key] ? 'on' : ''}" data-sw="${key}"></button>`;
        const all = [...AY.registry.values()].filter((d) => d.id !== 'settings');
        const active = c.widgets.filter((id) => AY.registry.has(id) && id !== 'settings');
        const inactive = all.filter((d) => !active.includes(d.id) || d.id === 'sep');

        p.innerHTML = `
          <div class="p-head"><div class="p-title">Réglages</div><span class="p-sub">AyBar 0.1</span></div>
          <div class="card set">
            <div class="row between"><span>Style</span>${seg('style', [['glass', 'Glass'], ['midnight', 'Midnight'], ['white', 'White'], ['black', 'Black']])}</div>
            <div class="row between"><span>Position</span>${seg('position', [['bottom', 'Bas'], ['top', 'Haut']])}</div>
            <div class="row between"><span>Forme</span>${seg('layout', [['pill', 'Pilule'], ['full', 'Pleine largeur']])}</div>
          </div>
          <div class="card set">
            <div class="row between"><span>Barre Windows</span>${seg('taskbarMode', [['hide', 'Masquée'], ['autohide', 'Auto'], ['off', 'Visible']])}</div>
            <div class="row between"><span>Cacher en plein écran</span>${sw('hideOnFullscreen')}</div>
            <div class="row between"><span>Lancer au démarrage</span>${sw('launchAtLogin')}</div>
            <div class="row between"><span>Ville météo</span><input class="input city" style="width:150px;padding:6px 9px" placeholder="Auto (IP)" value="${ctx.esc(c.city)}"></div>
          </div>
          <div class="card">
            <div class="row between" style="margin-bottom:6px"><b>Widgets du dock</b><span class="muted" style="font-size:11px">ordre de gauche à droite</span></div>
            ${active.map((id, i) => `<div class="list-item"><span style="flex:1">${ctx.esc(AY.registry.get(id).name)}</span>
              <button class="icon-btn" data-up="${i}" ${i === 0 ? 'disabled' : ''}>${Icons.get('up', 14)}</button>
              <button class="icon-btn" data-down="${i}" ${i === active.length - 1 ? 'disabled' : ''}>${Icons.get('down', 14)}</button>
              <button class="icon-btn" data-rm="${i}">${Icons.get('x', 14)}</button></div>`).join('')}
            ${inactive.length ? `<div class="muted" style="margin:10px 0 4px;font-size:12px">Ajouter</div>
              <div class="chips">${inactive.map((d) => `<button class="btn chip" data-add="${d.id}">+ ${ctx.esc(d.name)}</button>`).join('')}</div>` : ''}
          </div>
          <div class="row" style="margin-top:10px;gap:8px">
            <button class="btn" style="flex:1" data-act="reload">Recharger</button>
            <button class="btn" style="flex:1;color:var(--bad)" data-act="quit">${Icons.get('power', 14, 'style="display:inline;vertical-align:-2px"')} Quitter AyBar</button>
          </div>`;

        const set = async (patch) => { await window.ay.setConfig(patch); draw(); };
        const setWidgets = (list) => set({ widgets: [...list, 'settings'] });
        p.querySelectorAll('[data-k]').forEach((b) => (b.onclick = () => set({ [b.dataset.k]: b.dataset.v })));
        p.querySelectorAll('[data-sw]').forEach((b) => (b.onclick = () => set({ [b.dataset.sw]: !c[b.dataset.sw] })));
        p.querySelectorAll('[data-up]').forEach((b) => (b.onclick = () => { const a = [...active]; const i = +b.dataset.up; [a[i - 1], a[i]] = [a[i], a[i - 1]]; setWidgets(a); }));
        p.querySelectorAll('[data-down]').forEach((b) => (b.onclick = () => { const a = [...active]; const i = +b.dataset.down; [a[i + 1], a[i]] = [a[i], a[i + 1]]; setWidgets(a); }));
        p.querySelectorAll('[data-rm]').forEach((b) => (b.onclick = () => { const a = [...active]; a.splice(+b.dataset.rm, 1); setWidgets(a); }));
        p.querySelectorAll('[data-add]').forEach((b) => (b.onclick = () => setWidgets([...active, b.dataset.add])));
        const city = p.querySelector('.city');
        city.onchange = () => set({ city: city.value.trim() });
        p.querySelector('[data-act=reload]').onclick = () => location.reload();
        p.querySelector('[data-act=quit]').onclick = () => window.ay.quit();
      };
      draw();
    },
  });

  const css = document.createElement('style');
  css.textContent = `
    .set { display: flex; flex-direction: column; gap: 10px; }
    .chips { display: flex; flex-wrap: wrap; gap: 6px; }
    .chip { font-size: 12px; padding: 5px 10px; }
    .icon-btn[disabled] { opacity: .25; pointer-events: none; }
  `;
  document.head.appendChild(css);
})();
