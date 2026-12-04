// Réseau : tuile du débit, panneau Réseau (connexion, débit en direct, radios) et ses vues Bluetooth
// (appareils appairés, recherche et appairage).
(() => {
  const { esc, clamp } = AY;
  const sys = AY.sys;
  const { wifiIcon, speed, netKind } = sys;

  Icons.add({
    bluetooth: '<path d="m7 7 10 10-5 5V2l5 5L7 17"/>',
    arrowDown: '<path d="M12 5v14"/><path d="m19 12-7 7-7-7"/>',
    plane: '<path d="M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z"/>',
    mouse: '<rect x="5" y="2" width="14" height="20" rx="7"/><path d="M12 6v4"/>',
    keyboard: '<path d="M10 8h.01"/><path d="M12 12h.01"/><path d="M14 8h.01"/><path d="M16 12h.01"/><path d="M18 8h.01"/><path d="M6 8h.01"/><path d="M7 16h10"/><path d="M8 12h.01"/><rect width="20" height="16" x="2" y="4" rx="2"/>',
    gamepad: '<line x1="6" x2="10" y1="11" y2="11"/><line x1="8" x2="8" y1="9" y2="13"/><line x1="15" x2="15.01" y1="12" y2="12"/><line x1="18" x2="18.01" y1="10" y2="10"/><path d="M17.32 5H6.68a4 4 0 0 0-3.978 3.59c-.006.052-.01.101-.017.152C2.604 9.416 2 14.456 2 16a3 3 0 0 0 3 3c1 0 1.5-.5 2-1l1.414-1.414A2 2 0 0 1 9.828 16h4.344a2 2 0 0 1 1.414.586L17 18c.5.5 1 1 2 1a3 3 0 0 0 3-3c0-1.545-.604-6.584-.685-7.258-.007-.05-.011-.1-.017-.151A4 4 0 0 0 17.32 5z"/>',
    phone: '<rect width="14" height="20" x="5" y="2" rx="2" ry="2"/><path d="M12 18h.01"/>',
    watch: '<circle cx="12" cy="12" r="6"/><polyline points="12 10 12 12 13 13"/><path d="m16.13 7.66-.81-4.05a2 2 0 0 0-2-1.61h-2.68a2 2 0 0 0-2 1.61l-.78 4.05"/><path d="m7.88 16.36.8 4a2 2 0 0 0 2 1.61h2.72a2 2 0 0 0 2-1.61l.81-4.05"/>',
  });

  // ================= Panneau Réseau =================
  function chart(rx, tx, w, h) {
    const max = Math.max(32e3, ...rx, ...tx) * 1.15;
    const line = (a) => a.map((v, i) => `${i ? 'L' : 'M'}${((i / Math.max(a.length - 1, 1)) * w).toFixed(1)},${(h - 2 - (v / max) * (h - 4)).toFixed(1)}`).join('');
    const area = (a) => `${line(a)}L${w},${h}L0,${h}Z`;
    return `<svg width="100%" height="${h}" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" class="nt-chart">
      <defs><linearGradient id="nt-g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:var(--net-rx)" stop-opacity=".35"/><stop offset="1" style="stop-color:var(--net-rx)" stop-opacity="0"/></linearGradient></defs>
      ${rx.length > 1 ? `<path d="${area(rx)}" fill="url(#nt-g)"/><path d="${line(rx)}" fill="none" style="stroke:var(--net-rx)" stroke-width="2" vector-effect="non-scaling-stroke"/><path d="${line(tx)}" fill="none" style="stroke:var(--net-tx)" stroke-width="2" vector-effect="non-scaling-stroke"/>` : ''}</svg>`;
  }
  let lastRadios = null; // dernier état des radios lu, affiché dès l'ouverture suivante
  const REVEAL = 10e3;   // « Afficher » montre les adresses 10 s, puis elles sont de nouveau masquées
  // Le panneau Réseau a trois vues : réseau, Bluetooth (appareils appairés), ajout d'un appareil Bluetooth
  function netPanel(p, ctx) {
    let stop = null;
    const show = (view) => {
      if (stop) stop();
      stop = view(p, ctx, show);
      if (AY.kbd) { const f = p.querySelector('[data-back], button'); if (f) f.focus(); }
    };
    show(netMain);
    return () => stop();
  }
  function netMain(p, ctx, show) {
    p.innerHTML = `${ctx.ui.head(Icons.get('globe', 16), 'Réseau')}
      <div class="net">
        <div class="nt-card"><span class="nt-big"></span><div class="nt-who"><b class="ellipsis"></b><small></small></div><span class="nt-sig num"></span></div>
        <div class="nt-live"><div class="nt-rates"><span class="nt-down">${Icons.get('arrowDown', 13)}<b class="num"></b></span><span class="nt-up"><b class="num"></b>${Icons.get('arrowUp', 13)}</span></div><div class="nt-ch"></div></div>
        <div class="nt-toggles"><button class="qt" data-radio="wifi">${wifiIcon(3, 17)}<span>Wi-Fi</span></button><button class="qt" data-bt hidden>${Icons.get('bluetooth', 17)}<span>Bluetooth</span></button><button class="qt" data-open="ms-settings:network-airplanemode">${Icons.get('plane', 17)}<span>Avion</span></button></div>
        <button class="nt-bt" hidden><span class="nt-bt-ic">${Icons.get('bluetooth', 16)}</span><span class="nt-bt-t"><b>Appareils Bluetooth</b><small class="ellipsis"></small></span>${Icons.get('chevR', 16)}</button>
        <button class="nt-bt nt-sp"><span class="nt-bt-ic">${Icons.get('activity', 16)}</span><span class="nt-bt-t"><b>Test de débit</b><small class="ellipsis"></small></span>${Icons.get('chevR', 16)}</button>
        <div class="nt-rows"></div>
        <div class="nt-ip"><button class="btn small" data-reveal></button><small>Masquées : un partage d'écran ou un stream les montrerait à tous.</small></div>
      </div>
      ${ctx.ui.foot('', `<button class="btn small" data-quick data-win>Réglages rapides</button><button class="btn small" data-open="ms-settings:network">Paramètres réseau</button>`)}`;
    const draw = () => {
      const st = sys.status; if (!st) return;
      const n = st.net, k = netKind(st), m = n.main;
      p.querySelector('.nt-big').innerHTML = k.wifi ? wifiIcon(3, 22) : k.off ? Icons.get('wifioff', 22) : Icons.get('ethernet', 22);
      p.querySelector('.nt-big').classList.toggle('off', !!k.off);
      p.querySelector('.nt-who b').textContent = k.label;
      p.querySelector('.nt-who small').textContent = m ? `Connecté${m.speed ? ` · ${m.speed >= 1e9 ? (m.speed / 1e9).toFixed(1).replace('.', ',') + ' Gb/s' : Math.round(m.speed / 1e6) + ' Mb/s'}` : ''}` : 'Aucune connexion';
      p.querySelector('.nt-sig').textContent = n.wifi && n.wifi.signal ? `${n.wifi.signal}\u202f%` : '';
      p.querySelector('.nt-down b').textContent = speed(n.rates.rx);
      p.querySelector('.nt-up b').textContent = speed(n.rates.tx);
      p.querySelector('.nt-ch').innerHTML = chart(sys.hist.rx, sys.hist.tx, 300, 54);
      // adresses masquées par défaut (partage d'écran, stream) : le texte réel n'entre dans la page que pendant REVEAL ms
      const shown = Date.now() < revealUntil, ip = (v) => (!v ? '' : shown ? v : '•••');
      const rows = [];
      if (m) {
        rows.push(['Adresse IP', ip(m.ip)], ['Passerelle', ip(m.gw)]);
        if (n.wifi && n.wifi.band) rows.push(['Bande', n.wifi.band]);
        rows.push(['Carte', m.desc]);
      }
      ctx.set(p.querySelector('.nt-rows'), rows.map(([a, b]) => `<div class="nt-row"><span>${a}</span><b class="ellipsis">${esc(b || '—')}</b></div>`).join(''));
      const ipBox = p.querySelector('.nt-ip');
      ipBox.hidden = !m;
      ipBox.querySelector('button').textContent = shown ? `Masquer (${Math.ceil((revealUntil - Date.now()) / 1000)} s)` : '••• Afficher';
      ipBox.querySelector('small').hidden = shown;
    };
    let revealUntil = 0, revealT = null;
    p.querySelector('[data-reveal]').onclick = () => {
      clearTimeout(revealT);
      revealUntil = Date.now() < revealUntil ? 0 : Date.now() + REVEAL;
      if (revealUntil) revealT = setTimeout(draw, REVEAL);
      draw();
    };
    p.querySelector('.nt-sp small').textContent = AY.speedtestSummary();
    p.querySelector('.nt-sp').onclick = () => show((pp, c, sh) => AY.speedtestView(pp, c, () => sh(netMain)));
    // radio Wi-Fi : dernier état connu tout de suite, relu à l'ouverture, basculée au clic
    // cachée jusqu'à la première lecture : un clic avant elle enverrait toujours « allumer »
    let closed = false;
    const drawRadios = (r) => p.querySelectorAll('[data-radio]').forEach((b) => {
      const v = r && r[b.dataset.radio];
      b.hidden = v == null; b.classList.toggle('on', v === 'On'); b.disabled = v === 'Disabled';
      if (v === 'Disabled') b.title = 'Désactivé par un interrupteur ou le pilote';
    });
    const radios = async () => {
      try { lastRadios = await window.ay.radios(); } catch { return; }
      if (!closed) drawRadios(lastRadios);
    };
    drawRadios(lastRadios);
    p.querySelectorAll('[data-radio]').forEach((b) => (b.onclick = async () => {
      if (b.classList.contains('busy')) return; // un double clic lancerait deux bascules dans le désordre
      const on = !b.classList.contains('on'); b.classList.toggle('on', on); b.classList.add('busy');
      const res = await window.ay.setRadio(b.dataset.radio, on).catch(() => '');
      if (res && res !== 'Allowed') { b.title = 'Refusé par Windows'; console.warn('radio', b.dataset.radio, res); }
      b.classList.remove('busy'); radios();
    }));
    // Bluetooth : bouton (radio) et ligne « Appareils Bluetooth » vers la vue des appareils, cachés sans adaptateur
    const btTile = p.querySelector('[data-bt]'), btRow = p.querySelector('.nt-bt');
    const drawBt = () => {
      const b = bt.last, has = !!b && b.radio !== 'absent';
      btTile.hidden = btRow.hidden = !has;
      if (!has) return;
      btTile.classList.toggle('on', b.radio === 'On'); btTile.disabled = b.radio === 'Disabled';
      btRow.querySelector('small').textContent = btSummary(b);
    };
    const loadBt = async () => { await btLoad(); if (!closed) drawBt(); };
    btTile.onclick = async () => {
      if (btTile.classList.contains('busy')) return;
      const on = !btTile.classList.contains('on'); btTile.classList.toggle('on', on); btTile.classList.add('busy');
      await btSetRadio(on);
      btTile.classList.remove('busy');
      if (!closed) drawBt();
    };
    btRow.onclick = () => show(btView);
    p.querySelectorAll('[data-open]').forEach((b) => (b.onclick = () => { window.ay.open(b.dataset.open); ctx.closePanel(); }));
    p.querySelector('[data-quick]').onclick = () => { ctx.closePanel(); setTimeout(() => window.ay.quickSettings(), 120); };
    draw(); radios(); drawBt(); loadBt();
    const btT = setInterval(loadBt, 5000);
    const stop = sys.use();
    const off = ctx.bus.on('sys', draw);
    return () => { closed = true; clearInterval(btT); clearTimeout(revealT); off(); stop(); };
  }

  // ================= Bluetooth =================
  const BT_KINDS = {
    headphones: ['headphones', 'Casque'], speaker: ['speaker', 'Enceinte'], mouse: ['mouse', 'Souris'], keyboard: ['keyboard', 'Clavier'],
    gamepad: ['gamepad', 'Manette'], phone: ['phone', 'Téléphone'], computer: ['desktop', 'Ordinateur'], watch: ['watch', 'Montre'], other: ['bluetooth', 'Appareil'],
  };
  // Type d'appareil : icône donnée par BlueZ (Linux), sinon classe Bluetooth (appareils classiques) ou apparence (Bluetooth LE)
  function btKind(d) {
    const ic = d.icon || '';
    if (ic) return /headset|headphone/.test(ic) ? 'headphones' : /audio|speaker/.test(ic) ? 'speaker' : /mouse|tablet/.test(ic) ? 'mouse' : /keyboard/.test(ic) ? 'keyboard'
      : /gaming|joystick/.test(ic) ? 'gamepad' : /phone/.test(ic) ? 'phone' : /computer/.test(ic) ? 'computer' : 'other';
    if (d.major === 4) return [1, 2, 6].includes(d.minor) ? 'headphones' : 'speaker';               // audio : casque, mains libres, écouteurs / le reste
    if (d.major === 5) return d.minor & 0x10 ? 'keyboard' : d.minor & 0x20 ? 'mouse' : [1, 2].includes(d.minor & 0xf) ? 'gamepad' : 'other';
    if (d.cat === 15) return d.sub === 1 ? 'keyboard' : d.sub === 2 ? 'mouse' : d.sub === 3 || d.sub === 4 ? 'gamepad' : 'other';
    return { 1: 'computer', 2: 'phone', 7: 'watch' }[d.major] || { 1: 'phone', 2: 'computer', 3: 'watch', 33: 'speaker', 37: 'headphones' }[d.cat] || 'other';
  }
  const btIcon = (d, size) => Icons.get(BT_KINDS[btKind(d)][0], size);
  const battery = (v) => `<span class="bt-bat" title="Batterie"><i style="width:${clamp(v / 100) * 100}%"></i></span>${v}\u202f%`;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  // dernière réponse du helper, partagée par les vues : { radio: 'On' | 'Off' | 'Disabled' | 'absent', devices: [...] } ou null
  const bt = { last: null };
  async function btLoad() {
    try { bt.last = await window.ay.bt(); } catch (e) { console.warn('bluetooth', e.message); }
    return bt.last;
  }
  async function btSetRadio(on) {
    const res = await window.ay.btRadio(on).catch((e) => e.message);
    if (res !== 'Allowed') console.warn('bluetooth radio', res);
    // Windows met un instant à appliquer : on relit jusqu'à voir le nouvel état (3 s au plus)
    for (let i = 0; i < 6; i++) { const b = await btLoad(); if (!b || (b.radio === 'On') === on) break; await sleep(500); }
    return res;
  }
  function btSummary(b) {
    if (b.radio === 'Disabled') return 'Coupé par le PC (interrupteur ou pilote)';
    if (b.radio !== 'On') return 'Désactivé';
    const on = b.devices.filter((d) => d.connected);
    return !on.length ? 'Aucun appareil connecté' : on.length === 1 ? `${on[0].name} · connecté` : `${on.length} appareils connectés`;
  }
  // en-tête des vues Bluetooth : retour, titre, actions à droite
  const btHead = (title, actions = '') => `<div class="ph"><button class="icon-btn" data-back title="Retour">${Icons.get('chevL', 17)}</button><span class="ph-title">${title}</span>
    <span class="ph-act">${actions}<button class="icon-btn" data-close title="Fermer">${Icons.get('x', 16)}</button></span></div>`;
  const btFoot = (ctx) => ctx.ui.foot('', '<button class="btn small" data-open="ms-settings:bluetooth">Paramètres Bluetooth</button>');

  // Vue « Bluetooth » : interrupteur, appareils appairés (connecter, déconnecter, oublier), ajout
  function btView(p, ctx, show) {
    p.innerHTML = `${btHead('Bluetooth', '<button class="switch" role="switch" aria-label="Bluetooth"></button>')}
      <div class="bt"><div class="bt-off" hidden></div>
        <div class="bt-sec"><div class="bt-h">Mes appareils</div><div class="bt-list"></div></div>
        <button class="bt-add">${Icons.get('plus', 15)}<span>Ajouter un appareil</span></button></div>
      ${btFoot(ctx)}`;
    const sw = p.querySelector('.switch'), list = p.querySelector('.bt-list'), msg = p.querySelector('.bt-off');
    let alive = true;
    const rowUi = {}; // id -> { busy: texte, ask: confirmation « Oublier », err: message }
    const ui = (id) => (rowUi[id] = rowUi[id] || {});
    const row = (d) => {
      const u = rowUi[d.id] || {};
      if (u.ask) {
        return `<div class="bt-row ask" data-id="${esc(d.id)}"><span class="bt-t"><b class="ellipsis">Oublier « ${esc(d.name)} » ?</b><small>Il faudra l'appairer à nouveau.</small></span>
          <span class="bt-act"><button class="btn small" data-act="cancel">Annuler</button><button class="btn small danger" data-act="forget">Oublier</button></span></div>`;
      }
      const state = u.busy || (d.connected ? `Connecté${d.battery >= 0 ? ` · ${battery(d.battery)}` : ''}` : 'Non connecté');
      return `<div class="bt-row${d.connected ? ' on' : ''}${u.busy ? ' busy' : ''}" data-id="${esc(d.id)}">
        <span class="bt-ic">${btIcon(d, 18)}</span>
        <span class="bt-t"><b class="ellipsis">${esc(d.name || 'Appareil sans nom')}</b><small>${state}</small>${u.err ? `<em class="bt-err">${esc(u.err)}</em>` : ''}</span>
        <span class="bt-act">${d.canConnect ? `<button class="btn small" data-act="connect"${u.busy ? ' disabled' : ''}>${d.connected ? 'Déconnecter' : 'Connecter'}</button>` : ''}
          <button class="icon-btn" data-act="ask" title="Oublier cet appareil"${u.busy ? ' disabled' : ''}>${Icons.get('trash', 14)}</button></span></div>`;
    };
    let sig = '';
    const draw = () => {
      const b = bt.last;
      const radio = b ? b.radio : 'absent';
      sw.hidden = radio === 'absent';
      sw.classList.toggle('on', radio === 'On'); sw.setAttribute('aria-checked', String(radio === 'On')); sw.disabled = radio === 'Disabled';
      const on = radio === 'On';
      msg.hidden = on;
      p.querySelector('.bt-sec').hidden = p.querySelector('.bt-add').hidden = !on;
      if (!on) {
        const [t, s] = !b ? ['Bluetooth indisponible', 'AyBar n\'a pas pu lire l\'état du Bluetooth.']
          : radio === 'absent' ? ['Pas de Bluetooth sur ce PC', 'Aucun adaptateur Bluetooth n\'a été trouvé.']
            : radio === 'Disabled' ? ['Bluetooth coupé', 'Il est coupé par un interrupteur du PC ou par le pilote.']
              : ['Bluetooth désactivé', 'Active-le pour voir et connecter tes appareils.'];
        msg.innerHTML = `<span class="bt-big">${Icons.get('bluetooth', 22)}</span><b>${t}</b><small>${s}</small>`;
        return;
      }
      // appareils connectés d'abord, puis par nom
      const l = [...b.devices].sort((x, y) => (y.connected - x.connected) || String(x.name).localeCompare(String(y.name)));
      const html = l.length ? l.map(row).join('') : '<div class="bt-empty">Aucun appareil appairé. Ajoute ton casque, ta souris ou ta manette ci-dessous.</div>';
      if (html !== sig) { sig = html; list.innerHTML = html; } // pas de reconstruction sans changement (clic en cours)
    };
    const find = (id) => bt.last && bt.last.devices.find((d) => d.id === id);
    const refresh = async () => { await btLoad(); if (alive) draw(); };
    async function connect(d) {
      const want = !d.connected, u = ui(d.id);
      u.busy = want ? 'Connexion…' : 'Déconnexion…'; u.err = ''; draw();
      let failed = false;
      try { await window.ay.btConnect(d.id, want); } catch (e) { failed = true; console.warn('bluetooth connect', e.message); }
      // Windows met quelques secondes à changer l'état : relectures rapprochées (15 s au plus)
      for (let i = 0; i < 15 && alive && !failed; i++) {
        await sleep(1000); await btLoad();
        const x = find(d.id);
        if (!x || x.connected === want) break;
      }
      const x = find(d.id);
      u.busy = '';
      if (failed || (x && x.connected !== want)) u.err = want ? 'Pas de réponse : allume l\'appareil et rapproche-le du PC.' : 'Windows n\'a pas pu le déconnecter.';
      if (alive) draw();
    }
    async function forget(d) {
      const u = ui(d.id);
      u.ask = false; u.busy = 'Suppression…'; u.err = ''; draw();
      const res = await window.ay.btForget(d.id).catch((e) => e.message);
      u.busy = '';
      if (!/^(Unpaired|AlreadyUnpaired)$/.test(res)) { u.err = 'Windows a refusé de l\'oublier.'; console.warn('bluetooth forget', res); }
      await refresh();
    }
    list.addEventListener('click', (e) => {
      const b = e.target.closest('[data-act]'), r = e.target.closest('.bt-row');
      const d = r && find(r.dataset.id);
      if (!b || !d) return;
      const u = ui(d.id), act = b.dataset.act;
      if (act === 'connect') connect(d);
      else if (act === 'ask' || act === 'cancel') { u.ask = act === 'ask'; u.err = ''; draw(); }
      else if (act === 'forget') forget(d);
    });
    sw.onclick = async () => {
      if (sw.classList.contains('busy')) return;
      sw.classList.add('busy'); sw.classList.toggle('on');
      await btSetRadio(sw.classList.contains('on'));
      sw.classList.remove('busy');
      if (alive) draw();
    };
    p.querySelector('[data-back]').onclick = () => show(netMain);
    p.querySelector('.bt-add').onclick = () => show(btAddView);
    p.querySelectorAll('[data-open]').forEach((b) => (b.onclick = () => { window.ay.open(b.dataset.open); ctx.closePanel(); }));
    draw(); refresh();
    const t = setInterval(refresh, 4000);
    return () => { alive = false; clearInterval(t); };
  }

  // Vue « Ajouter un appareil » : recherche des appareils à proximité, appairage simple ;
  // si Windows demande un code ou une confirmation, l'appairage se termine dans ses Paramètres.
  const PAIR_ASK = /Authentication|RequiredHandler|ProtectionLevel|PairingCanceled|RejectedByHandler/;
  function btAddView(p, ctx, show) {
    p.innerHTML = `${btHead('Ajouter un appareil')}
      <div class="bt"><div class="bt-scan"><span class="bt-spin">${Icons.get('refresh', 14)}</span><span>Recherche d'appareils à proximité…</span></div>
        <small class="bt-hint">Mets l'appareil en mode appairage : en général, maintiens son bouton Bluetooth ou d'allumage quelques secondes.</small>
        <div class="bt-list"></div></div>
      ${btFoot(ctx)}`;
    const list = p.querySelector('.bt-list'), scan = p.querySelector('.bt-scan');
    let alive = true, res = null, err = '', pairAt = 0, done = '';
    const t0 = Date.now();
    let sig = '';
    const draw = () => {
      const pair = res && res.pair;
      scan.hidden = !!err;
      // Bluetooth LE : beaucoup d'objets sans nom ou non connectables (balises) ; Windows ne les montre pas non plus
      const l = ((res && res.devices) || []).filter((d) => d.name && d.connectable !== 0);
      let html = err ? `<div class="bt-msg">${esc(err)}</div>` : '';
      html += l.map((d) => {
        const mine = pair && pair.id === d.id;
        const st = !mine ? '' : pair.status === 'pending' ? (Date.now() - pairAt > 45e3 ? 'timeout' : 'pending') : pair.status;
        const ok = /^(Paired|AlreadyPaired)$/.test(st);
        const note = !mine || st === 'pending' || ok ? ''
          : st === 'timeout' || PAIR_ASK.test(st) ? 'L\'appareil demande une confirmation ou un code : termine l\'appairage dans les Paramètres Bluetooth.'
            : `Appairage impossible (${st}). Vérifie que l'appareil est bien en mode appairage.`;
        const btn = st === 'pending' ? `<button class="btn small" disabled><span class="bt-spin">${Icons.get('refresh', 12)}</span>Appairage…</button>`
          : ok ? `<span class="bt-ok">${Icons.get('check', 14)}Appairé</span>`
            : `<button class="btn small primary" data-pair${pair && pair.status === 'pending' ? ' disabled' : ''}>Appairer</button>`;
        return `<div class="bt-row" data-id="${esc(d.id)}"><span class="bt-ic">${btIcon(d, 18)}</span>
          <span class="bt-t"><b class="ellipsis">${esc(d.name)}</b><small>${BT_KINDS[btKind(d)][1]}</small>${note ? `<em class="bt-err">${esc(note)}${PAIR_ASK.test(st) || st === 'timeout' ? ` <button class="bt-link" data-open="ms-settings:bluetooth">Ouvrir</button>` : ''}</em>` : ''}</span>
          <span class="bt-act">${btn}</span></div>`;
      }).join('');
      if (!l.length && !err) html += Date.now() - t0 > 12e3 ? '<div class="bt-empty">Aucun appareil trouvé pour l\'instant. La recherche continue.</div>' : '';
      if (html !== sig) { sig = html; list.innerHTML = html; }
      // appairé : retour à la liste des appareils
      if (pair && /^(Paired|AlreadyPaired)$/.test(pair.status) && done !== pair.id) { done = pair.id; setTimeout(() => { if (alive) show(btView); }, 1500); }
    };
    const poll = async () => {
      try { res = await window.ay.btScan(true); err = ''; } catch (e) { err = 'Recherche impossible : vérifie que le Bluetooth est activé.'; console.warn('bluetooth scan', e.message); }
      if (alive) draw();
    };
    list.addEventListener('click', async (e) => {
      const o = e.target.closest('[data-open]');
      if (o) { window.ay.open(o.dataset.open); ctx.closePanel(); return; }
      const b = e.target.closest('[data-pair]'), r = e.target.closest('.bt-row');
      if (!b || !r) return;
      b.disabled = true;
      pairAt = Date.now();
      try { await window.ay.btPair(r.dataset.id); } catch (er) { console.warn('bluetooth pair', er.message); }
      poll();
    });
    p.querySelector('[data-back]').onclick = () => show(btView);
    p.querySelectorAll('.pf [data-open]').forEach((b) => (b.onclick = () => { window.ay.open(b.dataset.open); ctx.closePanel(); }));
    poll();
    const t = setInterval(poll, 1500);
    return () => { alive = false; clearInterval(t); window.ay.btScan(false).catch(() => {}); };
  }

  AY.register({
    id: 'network', icon: 'activity', name: 'Réseau (débit)', category: 'Système', tile: true, panelWidth: 340,
    render(el, ctx) {
      el.innerHTML = `<div class="nw-r"><span class="nw-d">${Icons.get('arrowDown', 12)}<b class="num"></b></span><span class="nw-u"><b class="num"></b>${Icons.get('arrowUp', 12)}</span></div><div class="nw-ch"></div>`;
      const draw = () => {
        const st = sys.status; if (!st) return;
        el.querySelector('.nw-d b').textContent = speed(st.net.rates.rx);
        el.querySelector('.nw-u b').textContent = speed(st.net.rates.tx);
        el.querySelector('.nw-ch').innerHTML = chart(sys.hist.rx.slice(-24), sys.hist.tx.slice(-24), 120, 12);
        el.dataset.tip = netKind(st).label;
      };
      draw(); const stop = sys.use(); const off = ctx.bus.on('sys', draw);
      return () => { off(); stop(); };
    },
    panel: netPanel,
  });

  const css = document.createElement('style');
  css.textContent = `
    /* réseau (tuile) */
    .w-network { width: calc(128 * var(--u)); flex-direction: column; align-items: stretch !important; justify-content: center !important; gap: 2px !important; }
    .nw-r { display: flex; justify-content: space-between; font-size: 10.5px; font-weight: 700; line-height: 1; }
    .nw-r span { display: inline-flex; align-items: center; gap: 2px; }
    .nw-d svg { color: var(--net-rx); } .nw-u svg { color: var(--net-tx); }
    .nw-ch { height: 12px; }
    /* réseau (panneau) */
    .net { display: flex; flex-direction: column; gap: 10px; padding: 2px 14px 12px; }
    .nt-card { display: flex; align-items: center; gap: 10px; padding: 10px 12px; border-radius: 14px; background: var(--row); box-shadow: inset 0 0 0 1px var(--tile-line); }
    .nt-big { width: 38px; height: 38px; border-radius: 11px; background: var(--accent); color: var(--accent-fg); display: grid; place-items: center; flex: none; }
    .nt-big.off { background: var(--hover); color: var(--fg2); }
    .nt-who { flex: 1; min-width: 0; display: flex; flex-direction: column; } .nt-who b { font-size: 14px; } .nt-who small { font-size: 11.5px; color: var(--fg2); }
    .nt-sig { font-size: 12px; color: var(--fg2); font-weight: 650; }
    .nt-live { padding: 8px 10px 4px; border-radius: 14px; background: var(--row); box-shadow: inset 0 0 0 1px var(--tile-line); }
    .nt-rates { display: flex; justify-content: space-between; font-size: 13px; font-weight: 700; }
    .nt-rates span { display: inline-flex; align-items: center; gap: 4px; }
    .nt-down svg { color: var(--net-rx); } .nt-up svg { color: var(--net-tx); }
    .nt-ch { margin-top: 4px; }
    .nt-toggles { display: flex; gap: 6px; }
    .qt { flex: 1; display: flex; flex-direction: column; align-items: center; gap: 4px; padding: 9px 4px 7px; border-radius: 14px; background: var(--row); font-size: 11px; font-weight: 600; color: var(--fg2); transition: background .15s, color .15s; box-shadow: inset 0 0 0 1px var(--tile-line); }
    .qt:hover { background: var(--hover); color: var(--fg); }
    .qt.on { background: var(--accent); color: var(--accent-fg); box-shadow: none; }
    .qt.busy { opacity: .6; }
    .qt[disabled] { opacity: .4; pointer-events: none; }
    .nt-rows { display: flex; flex-direction: column; }
    .nt-row { display: flex; justify-content: space-between; gap: 12px; padding: 5px 2px; font-size: 12px; } .nt-row span { color: var(--fg2); flex: none; } .nt-row b { font-weight: 600; min-width: 0; text-align: right; }
    .nt-bt { display: flex; align-items: center; gap: 10px; padding: 8px 10px 8px 8px; border-radius: 14px; background: var(--row); box-shadow: inset 0 0 0 1px var(--tile-line); text-align: left; color: var(--fg); transition: background .15s; }
    .nt-bt:hover { background: var(--hover); }
    .nt-bt > svg { color: var(--fg2); flex: none; }
    .nt-bt-ic { width: 30px; height: 30px; border-radius: 9px; display: grid; place-items: center; background: var(--hover); color: var(--accent); flex: none; }
    .nt-bt-t { flex: 1; min-width: 0; display: flex; flex-direction: column; } .nt-bt-t b { font-size: 12.5px; font-weight: 650; } .nt-bt-t small { font-size: 11.5px; color: var(--fg2); }
    .nt-ip { display: flex; align-items: center; gap: 8px; margin-top: -6px; } .nt-ip small { font-size: 11px; color: var(--fg3); line-height: 1.3; } .nt-ip .btn { flex: none; font-variant-numeric: tabular-nums; }
    /* Bluetooth (vues du panneau Réseau) */
    .bt { display: flex; flex-direction: column; gap: 10px; padding: 2px 14px 6px; }
    .ph .switch { margin-right: 4px; }
    .ph .switch[disabled] { opacity: .4; pointer-events: none; }
    .ph .switch.busy { opacity: .6; }
    .bt-h { font-size: 11px; font-weight: 700; color: var(--fg2); text-transform: uppercase; letter-spacing: .05em; padding-left: 2px; }
    .bt-empty { color: var(--fg3); font-size: 12px; padding: 8px 2px; }
    .bt-sec { display: flex; flex-direction: column; gap: 6px; }
    .bt-list { display: flex; flex-direction: column; gap: 4px; max-height: 300px; overflow: auto; }
    .bt-row { display: flex; align-items: center; gap: 10px; padding: 8px 8px 8px 8px; border-radius: 12px; background: var(--row); box-shadow: inset 0 0 0 1px var(--tile-line); min-width: 0; }
    .bt-ic { width: 34px; height: 34px; border-radius: 10px; display: grid; place-items: center; background: var(--hover); color: var(--fg2); flex: none; transition: background .15s, color .15s; }
    .bt-row.on .bt-ic { background: var(--accent); color: var(--accent-fg); }
    .bt-t { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 1px; }
    .bt-t b { font-size: 12.5px; font-weight: 650; }
    .bt-t small { font-size: 11.5px; color: var(--fg2); display: flex; align-items: center; gap: 4px; white-space: nowrap; overflow: hidden; }
    .bt-row.on .bt-t small { color: var(--good); }
    .bt-row.busy .bt-t small { color: var(--fg2); }
    .bt-err { font-style: normal; font-size: 11px; color: var(--bad); line-height: 1.3; }
    .bt-link { color: var(--accent); font-weight: 650; font-size: 11px; text-decoration: underline; }
    .bt-act { display: flex; align-items: center; gap: 2px; flex: none; }
    .bt-act .icon-btn { width: 26px; height: 26px; }
    .bt-act .icon-btn:hover { color: var(--bad); }
    .bt-row.ask small { white-space: normal; }
    .bt-row.ask { box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--bad) 45%, transparent); }
    .bt-bat { position: relative; display: inline-block; width: 16px; height: 8px; border: 1.3px solid currentColor; border-radius: 2px; margin-right: 1px; }
    .bt-bat::after { content: ""; position: absolute; right: -3.5px; top: 1.5px; width: 2px; height: 3px; border-radius: 0 1px 1px 0; background: currentColor; }
    .bt-bat i { position: absolute; left: 1px; top: 1px; bottom: 1px; max-width: calc(100% - 2px); border-radius: 1px; background: currentColor; }
    .bt-add { display: flex; align-items: center; justify-content: center; gap: 6px; padding: 9px; border-radius: 12px; font-size: 12.5px; font-weight: 650; color: var(--accent); background: var(--row); box-shadow: inset 0 0 0 1px var(--tile-line); transition: background .15s; }
    .bt-add:hover { background: var(--hover); }
    .bt-off { display: flex; flex-direction: column; align-items: center; gap: 4px; padding: 18px 12px; border-radius: 14px; background: var(--row); text-align: center; }
    .bt-off b { font-size: 13.5px; margin-top: 4px; } .bt-off small { font-size: 12px; color: var(--fg2); }
    .bt-big { width: 44px; height: 44px; border-radius: 13px; display: grid; place-items: center; background: var(--hover); color: var(--fg2); }
    .bt-scan { display: flex; align-items: center; gap: 8px; font-size: 12.5px; font-weight: 600; }
    .bt-spin { display: inline-grid; color: var(--accent); animation: spin 1s linear infinite; }
    .btn .bt-spin { color: inherit; margin-right: 4px; vertical-align: -2px; }
    .bt-hint { font-size: 11.5px; color: var(--fg2); line-height: 1.35; margin-top: -4px; }
    .bt-msg { font-size: 12px; color: var(--bad); padding: 4px 2px; }
    .bt-ok { display: inline-flex; align-items: center; gap: 4px; font-size: 12px; font-weight: 650; color: var(--good); padding: 0 6px; }
  `;
  document.head.appendChild(css);
})();
