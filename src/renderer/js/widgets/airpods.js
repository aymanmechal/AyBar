// AirPods : batterie de chaque écouteur et du boîtier, connexion en un clic, pause quand un écouteur quitte l'oreille.
// Les niveaux viennent de features/system/airpods.js (annonces radio des AirPods), ajoutés à la liste Bluetooth.
(() => {
  const { esc } = AY;
  let list = null, failed = false; // AirPods appairés ; null : pas encore lus
  const busy = {}, errs = {};      // appareil -> « Connexion… », erreur
  const load = async () => {
    try { const b = await window.ay.bt(); list = ((b && b.devices) || []).filter((d) => d.model).sort((x, y) => y.connected - x.connected); failed = !b || b.radio !== 'On'; } catch (e) { console.warn('airpods', e.message); }
    AY.bus.emit('airpods');
  };
  // batterie de la tuile : l'écouteur le plus faible, sinon celle que donne Windows
  const lowest = (d) => {
    const l = d.pods ? [d.pods.left, d.pods.right, d.pods.single].filter((v) => v != null) : [];
    return l.length ? Math.min(...l) : d.battery >= 0 ? d.battery : null;
  };
  const PARTS = [['left', 'Gauche'], ['right', 'Droit'], ['case', 'Boîtier'], ['single', 'Casque']];
  const partsOf = (d) => PARTS.filter(([k]) => d.pods && d.pods[k] != null);
  const color = (v) => (v <= 20 ? 'var(--bad)' : v <= 40 ? 'var(--warn)' : 'var(--good)');

  async function connect(d) {
    const want = !d.connected;
    busy[d.id] = want ? 'Connexion…' : 'Déconnexion…'; delete errs[d.id]; AY.bus.emit('airpods');
    let ok = true;
    try { await window.ay.btConnect(d.id, want); } catch (e) { ok = false; console.warn('airpods', e.message); }
    // Windows met quelques secondes à changer l'état
    const now = () => (list || []).find((x) => x.id === d.id);
    for (let i = 0; ok && i < 12; i++) { await new Promise((r) => setTimeout(r, 1000)); await load(); if (!now() || now().connected === want) break; }
    delete busy[d.id];
    if (!ok || (now() && now().connected !== want)) errs[d.id] = want ? 'Pas de réponse. Ouvre le boîtier près du PC, puis réessaie.' : 'Windows n’a pas pu les déconnecter.';
    AY.bus.emit('airpods');
  }

  AY.register({
    id: 'airpods', icon: 'earbuds', name: 'AirPods', category: 'Son et musique', tile: true, panelWidth: 320,
    render(el, ctx) {
      const draw = () => {
        const d = (list || [])[0], v = d && lowest(d);
        ctx.set(el, `${Icons.get('earbuds', 17)}${v != null ? `<b class="num"${v <= 20 ? ' style="color:var(--bad)"' : ''}>${v}\u202f%</b>` : ''}`);
        ctx.mini(el, v != null ? { pct: v, text: v, color: color(v) } : { icon: 'earbuds' });
        el.classList.toggle('ap-off', !d || !d.connected);
        el.dataset.tip = !d ? 'AirPods' : [d.name, d.connected ? 'connectés' : 'non connectés', ...partsOf(d).map(([k, l]) => `${l.toLowerCase()} ${d.pods[k]}\u202f%`)].join(' · ');
      };
      const off = ctx.bus.on('airpods', draw);
      // l'écoute radio dure 6 s par lecture : une seconde lecture récupère ce qu'elle a entendu
      let t2 = 0;
      const tick = () => { load(); clearTimeout(t2); t2 = setTimeout(load, 5000); };
      tick(); const t = setInterval(tick, 45e3);
      draw();
      return () => { off(); clearInterval(t); clearTimeout(t2); };
    },
    panel(p, ctx) {
      const card = (d) => {
        const parts = partsOf(d), ch = (d.pods && d.pods.charging) || {}, ear = (d.pods && d.pods.ear) || {};
        const gauges = parts.map(([k, l]) => `<div class="ap-g"><span class="ap-r">${ctx.ring(d.pods[k], 62, 6, color(d.pods[k]))}<b class="num">${d.pods[k]}<i>%</i></b></span>
          <b>${l}</b><small>${ch[k] ? `${Icons.get('boltFill', 11)}En charge` : ear[k] ? 'À l’oreille' : ''}</small></div>`).join('');
        const none = d.battery >= 0 ? `Batterie : ${d.battery}\u202f%` : d.connected ? 'Lecture de la batterie… Ça prend quelques secondes.' : 'Ouvre le boîtier près du PC pour voir la batterie.';
        return `<div class="ap-card"><div class="ap-top"><span class="ap-ic${d.connected ? ' on' : ''}">${Icons.get('earbuds', 20)}</span>
            <span class="ap-t"><b class="ellipsis">${esc(d.name)}</b><small>${esc(d.model)} · ${busy[d.id] || (d.connected ? 'connectés' : 'non connectés')}</small></span></div>
          ${gauges ? `<div class="ap-gs">${gauges}</div>` : `<p class="muted small ap-none">${none}</p>`}
          ${errs[d.id] ? `<p class="small ap-err">${errs[d.id]}</p>` : ''}
          ${d.canConnect ? `<button class="btn${d.connected ? '' : ' primary'}" data-con="${esc(d.id)}"${busy[d.id] ? ' disabled' : ''}>${d.connected ? 'Déconnecter' : 'Connecter à ce PC'}</button>` : ''}</div>`;
      };
      const draw = () => {
        const on = !!ctx.config.airpodsPause;
        ctx.set(p, ctx.ui.head(Icons.get('earbuds', 16), 'AirPods', '', `<button class="icon-btn" data-open="ms-settings:bluetooth" data-win title="Paramètres Bluetooth">${Icons.get('settings', 15)}</button>`)
          + (!list ? '<p class="empty">Lecture…</p>' : failed ? '<p class="empty">Le Bluetooth est coupé ou absent.<br>Active-le depuis le panneau Réseau.</p>'
            : list.length ? list.map(card).join('') : '<p class="empty">Aucun AirPods appairé.<br>Ouvre leur boîtier, maintiens son bouton, puis ajoute-les depuis Réseau → Appareils Bluetooth.</p>')
          + (list && list.length && AY.win ? ctx.ui.sec('Réglages', ctx.ui.row('Pause quand j’enlève un écouteur', `<button class="switch ${on ? 'on' : ''}" data-pause role="switch" aria-checked="${on}"></button>`, 'La lecture reprend quand tu le remets'))
            + '<p class="muted small ap-note">Réduction de bruit : appuie longuement sur la tige. Windows ne sait pas la changer.</p>' : ''));
        p.querySelectorAll('[data-con]').forEach((b) => (b.onclick = () => connect(list.find((d) => d.id === b.dataset.con))));
        p.querySelectorAll('[data-open]').forEach((b) => (b.onclick = () => { window.ay.open(b.dataset.open); ctx.closePanel(); }));
        const sw = p.querySelector('[data-pause]');
        if (sw) sw.onclick = () => window.ay.setConfig({ airpodsPause: !ctx.config.airpodsPause });
      };
      p._html = null; // le panneau est partagé entre les widgets
      draw(); load();
      const offs = [ctx.bus.on('airpods', draw), ctx.bus.on('config', draw)], t = setInterval(load, 3000);
      return () => { offs.forEach((f) => f()); clearInterval(t); p._html = null; };
    },
  });

  const css = document.createElement('style');
  css.textContent = `
    .w-airpods { gap: 5px; justify-content: center !important; min-width: calc(58 * var(--u)); }
    .w-airpods b { font-size: 12px; font-weight: 600; }
    .w-airpods.ap-off { opacity: .6; }
    .ap-card { display: flex; flex-direction: column; gap: 12px; padding: 12px; margin: 2px 12px 10px; border-radius: 14px; background: var(--row); box-shadow: inset 0 0 0 1px var(--tile-line); }
    .ap-top { display: flex; align-items: center; gap: 10px; min-width: 0; }
    .ap-ic { width: 38px; height: 38px; border-radius: 11px; display: grid; place-items: center; background: var(--hover); color: var(--fg2); flex: none; }
    .ap-ic.on { background: var(--accent); color: var(--accent-fg); }
    .ap-t { display: flex; flex-direction: column; min-width: 0; } .ap-t b { font-size: 14px; } .ap-t small { font-size: 11.5px; color: var(--fg2); }
    .ap-gs { display: flex; justify-content: space-around; }
    .ap-g { display: flex; flex-direction: column; align-items: center; gap: 2px; min-width: 76px; }
    .ap-g > b { font-size: 12px; font-weight: 650; margin-top: 3px; } .ap-g small { display: inline-flex; align-items: center; gap: 2px; min-height: 15px; font-size: 11px; color: var(--fg2); }
    .ap-r { position: relative; display: grid; place-items: center; } .ap-r > b { position: absolute; font-size: 15px; font-weight: 700; } .ap-r i { font-style: normal; font-size: 10px; color: var(--fg2); margin-left: 1px; }
    .ap-none, .ap-err { margin: 0; } .ap-err { color: var(--bad); }
    .ap-note { margin: 8px 18px 10px; }
  `;
  document.head.appendChild(css);
})();
