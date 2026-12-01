// Coin système partagé par les widgets Système, Son, Micro, Réseau, Langue, Icônes cachées et Média :
// un seul sondage (son, langue du clavier, réseau), la liste des icônes cachées, les icônes et actions communes.
// AY.sys.status / hist / tray : derniers relevés ; AY.sys.use() démarre le sondage tant qu'un widget s'en sert.
(() => {
  const { clamp } = AY;
  // ---------- Icônes et libellés ----------
  // Wi-Fi avec force du signal (arcs inactifs estompés)
  const wifiIcon = (level, size = 16) => {
    const arc = (d, on) => `<path d="${d}" opacity="${on ? 1 : 0.28}"/>`;
    return `<svg class="ico" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
      <path d="M12 20h.01"/>${arc('M8.5 16.429a5 5 0 0 1 7 0', level >= 1)}${arc('M5 12.859a10 10 0 0 1 14 0', level >= 2)}${arc('M2 8.82a15 15 0 0 1 20 0', level >= 3)}</svg>`;
  };
  const volIcon = (a, size = 16) => Icons.get(!a || a.mute || a.vol < 0.005 ? 'volx' : a.vol < 0.34 ? 'vol0' : a.vol < 0.67 ? 'vol1' : 'vol2', size);
  const formIcon = (f, size = 16) => Icons.get(f === 3 || f === 5 ? 'headphones' : f === 4 ? 'mic' : f === 2 || f === 9 ? 'desktop' : 'speaker', size); // casque / HDMI / haut-parleurs
  const devName = (n) => String(n || '').replace(/\s*\((.*)\)\s*$/, (m, inner) => (inner.length < 28 ? ` · ${inner}` : '')).trim();
  const speed = (bps) => {
    if (bps < 1000) return `${Math.round(bps)} o/s`;
    if (bps < 1e6) return `${(bps / 1e3).toFixed(bps < 1e4 ? 1 : 0).replace('.', ',')} Ko/s`;
    return `${(bps / 1e6).toFixed(bps < 1e7 ? 1 : 0).replace('.', ',')} Mo/s`;
  };
  const netKind = (st) => {
    const n = st && st.net;
    if (!n || !n.main) return { icon: Icons.get('wifioff', 16), label: 'Hors ligne', off: true };
    if (n.main.wifi) { const s = n.wifi ? n.wifi.signal : 80; return { icon: wifiIcon(s >= 70 ? 3 : s >= 40 ? 2 : 1, 16), label: n.wifi ? n.wifi.ssid : 'Wi-Fi', wifi: true }; }
    return { icon: Icons.get('ethernet', 16), label: 'Ethernet' };
  };

  // ---------- État partagé ----------
  const S = { status: null, hist: { rx: [], tx: [] }, tray: [] };
  let users = 0, pollT = null;
  let polling = false; // pas de relevé empilé si l'hôte natif est lent
  async function poll() {
    if (document.body.dataset.away === '1' || polling) return;
    polling = true;
    try {
      const st = await window.ay.sysStatus();
      S.status = st;
      const r = (st.net && st.net.rates) || { rx: 0, tx: 0 };
      S.hist.rx.push(r.rx); S.hist.tx.push(r.tx);
      if (S.hist.rx.length > 40) { S.hist.rx.shift(); S.hist.tx.shift(); }
      AY.bus.emit('sys', st);
    } catch (e) { /* helper en cours de démarrage */ }
    polling = false;
  }
  // son, langue, réseau : chaque seconde (toutes les 2 s en mode économie, sauf panneau ouvert)
  let tick = 0;
  const use = () => { if (!users++) { poll(); pollT = setInterval(() => { if (!AY.eco.on || AY.openPanelOpen || ++tick % 2) poll(); }, 1000); } return () => { if (!--users) clearInterval(pollT); }; };
  // Icônes cachées : ordre alphabétique par nom d'app (nom du programme, jamais l'infobulle qui change),
  // à égalité dans l'ordre d'arrivée ; une icône qui change d'image ou d'infobulle garde donc sa place.
  const appName = (t) => String(t.path || '').split('\\').pop().replace(/\.exe$/i, '').toLowerCase() || String(t.tip || '').toLowerCase();
  const seen = new Map();
  const setTray = (l) => {
    l = l || [];
    for (const t of l) if (!seen.has(t.key)) seen.set(t.key, seen.size);
    S.tray = l.slice().sort((a, b) => appName(a).localeCompare(appName(b)) || seen.get(a.key) - seen.get(b.key));
    AY.bus.emit('tray', S.tray);
  };
  window.ay.onTray(setTray);
  window.ay.trayList().then(setTray).catch(() => {});

  // ---------- Actions communes : disposition suivante du clavier, volume, muet ----------
  async function nextLayout() {
    const k = S.status && S.status.kbd; if (!k || k.list.length < 2) return;
    const i = k.list.findIndex((x) => x.hkl === k.cur.hkl);
    const nx = k.list[(i + 1) % k.list.length];
    k.cur = nx; AY.bus.emit('sys', S.status);
    await window.ay.setKeyboard(nx.hkl);
    setTimeout(poll, 250);
  }
  const volStep = (d) => {
    const a = S.status && S.status.audio && S.status.audio.out; if (!a) return;
    a.vol = clamp(Math.round((a.vol + d) * 50) / 50); if (a.vol > 0) a.mute = false;
    window.ay.audioSet({ target: 'out', vol: a.vol, mute: a.vol > 0 ? false : null });
    AY.bus.emit('sys', S.status);
  };
  const toggleMute = (target) => {
    const a = S.status && S.status.audio && S.status.audio[target === 'mic' ? 'mic' : 'out']; if (!a) return;
    a.mute = !a.mute; window.ay.audioSet({ target, mute: a.mute }); AY.bus.emit('sys', S.status);
  };

  AY.sys = Object.assign(S, { use, setTray, nextLayout, volStep, toggleMute, wifiIcon, volIcon, formIcon, devName, speed, netKind });
})();
