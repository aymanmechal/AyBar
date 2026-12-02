// Temps d'écran : temps passé par app aujourd'hui, par heure et sur 7 jours (compté par le processus principal)
(() => {
  const { fmt, esc } = AY;
  Icons.add({
    hourglass: '<path d="M5 22h14"/><path d="M5 2h14"/><path d="M17 22v-4.172a2 2 0 0 0-.586-1.414L12 12l-4.414 4.414A2 2 0 0 0 7 17.828V22"/><path d="M7 2v4.172a2 2 0 0 0 .586 1.414L12 12l4.414-4.414A2 2 0 0 0 17 6.172V2"/>',
  });
  let data = null;
  const load = async () => { try { data = await window.ay.screenTime(); } catch {} AY.bus.emit('screentime', data); };
  const EMPTY = { apps: {}, hours: Array(24).fill(0) };
  const dayOf = (d) => (data && data.days[fmt.dayKey(d)]) || EMPTY;
  const total = (d) => Object.values(d.apps).reduce((a, b) => a + b, 0);
  const dur = (s) => { const m = Math.floor(s / 60); return s > 0 && s < 60 ? '< 1 min' : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${fmt.pad(m % 60)}`; };
  const NAMES = {
    chrome: 'Google Chrome', msedge: 'Microsoft Edge', firefox: 'Firefox', brave: 'Brave', opera: 'Opera', code: 'Visual Studio Code',
    explorer: 'Explorateur de fichiers', windowsterminal: 'Terminal', cmd: 'Invite de commandes', powershell: 'PowerShell',
    winword: 'Word', excel: 'Excel', powerpnt: 'PowerPoint', outlook: 'Outlook', 'ms-teams': 'Teams', teams: 'Teams',
    notepad: 'Bloc-notes', applicationframehost: 'App Windows', systemsettings: 'Paramètres', vlc: 'VLC', steam: 'Steam', obs64: 'OBS Studio',
  };
  const appName = (key) => { const b = key.split('\\').pop().replace(/\.exe$/i, ''); return NAMES[b.toLowerCase()] || fmt.cap(b); };
  const days7 = () => [...Array(7)].map((_, i) => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - 6 + i); return d; });

  AY.register({
    id: 'screentime', icon: 'hourglass', name: "Temps d'écran", category: 'Productivité', tile: true, panelWidth: 360,
    render(el, ctx) {
      const draw = () => {
        const d = dayOf(new Date()), t = total(d);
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
      p.innerHTML = ctx.ui.head(Icons.get('hourglass', 16), "Temps d'écran") + '<div class="stm"></div>';
      const box = p.querySelector('.stm');
      const icons = new Map();
      const draw = () => {
        const d = dayOf(new Date()), t = total(d);
        const prev = days7().slice(0, 6).map((x) => total(dayOf(x))).filter((x) => x > 0);
        const avg = prev.length ? prev.reduce((a, b) => a + b, 0) / prev.length : 0;
        const cmp = avg && t ? Math.round((t / avg - 1) * 100) : null;
        const maxH = Math.max(3600, ...d.hours);
        const nowH = new Date().getHours();
        const apps = Object.entries(d.apps).sort((a, b) => b[1] - a[1]).slice(0, 8);
        const week = days7().map((x) => ({ d: x, t: total(dayOf(x)) }));
        const maxW = Math.max(1, ...week.map((w) => w.t));
        box.innerHTML = `<div class="sy-hero"><b class="num sy-big">${dur(t)}</b>
            <span class="sy-sub">aujourd'hui${cmp == null ? '' : ` · ${cmp >= 0 ? '+' : ''}${cmp}\u202f% par rapport à la moyenne`}</span></div>
          <div class="stm-hours">${d.hours.map((s, h) => `<i class="${h === nowH ? 'now' : ''}" style="height:${Math.max(s ? 6 : 2, (s / maxH) * 100)}%" title="${h} h · ${dur(s)}"></i>`).join('')}</div>
          <div class="stm-axis"><span>0 h</span><span>6 h</span><span>12 h</span><span>18 h</span><span>24 h</span></div>
          <div class="sec-h" style="padding-top:12px">Apps</div>
          <div class="x-pl stm-apps">${apps.map(([k, s]) => `<div class="x-pr" data-k="${esc(k)}"><span class="x-pi">${icons.get(k) ? `<img src="${icons.get(k)}">` : Icons.get('grid', 14)}</span>
              <span class="x-pn"><b class="ellipsis">${esc(appName(k))}</b><span class="x-pb"><i style="width:${(s / apps[0][1]) * 100}%"></i></span></span>
              <span class="x-pv num"><b>${dur(s)}</b></span></div>`).join('') || '<p class="empty">Aucune app au premier plan depuis minuit. Le décompte démarre dès que tu en utilises une.</p>'}</div>
          <div class="sec-h" style="padding-top:10px">7 derniers jours</div>
          <div class="stm-week">${week.map((w, i) => `<div class="${i === 6 ? 'today' : ''}" title="${w.d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })} · ${dur(w.t)}">
              <span class="stm-wb"><i style="height:${(w.t / maxW) * 100}%"></i></span><small>${w.d.toLocaleDateString('fr-FR', { weekday: 'narrow' })}</small></div>`).join('')}</div>`;
        for (const [k] of apps) if (!icons.has(k)) {
          icons.set(k, '');
          window.ay.appIcon(k).then((u) => { if (!u) return; icons.set(k, u); const n = box.querySelector(`.x-pr[data-k="${CSS.escape(k)}"] .x-pi`); if (n) n.innerHTML = `<img src="${u}">`; }).catch(() => {});
        }
      };
      draw();
      load();
      const t = setInterval(load, 15e3);
      const off = ctx.bus.on('screentime', draw);
      return () => { off(); clearInterval(t); };
    },
  });

  const css = document.createElement('style');
  css.textContent = `
    .w-screentime { width: calc(112 * var(--u)); gap: calc(7 * var(--u)); }
    .stm { padding-bottom: 12px; }
    .stm-hours { display: flex; align-items: flex-end; gap: 2px; height: 64px; margin: 2px 12px 0; padding: 6px 6px 0; border-radius: 12px 12px 0 0; background: var(--row); }
    .stm-hours i { flex: 1; border-radius: 3px 3px 0 0; background: color-mix(in srgb, var(--accent) 55%, transparent); min-height: 2px; }
    .stm-hours i.now { background: var(--accent); }
    .stm-axis { display: flex; justify-content: space-between; margin: 0 18px; padding: 3px 6px 5px; border-radius: 0 0 12px 12px; background: var(--row); font-size: 10px; color: var(--fg2); }
    .stm-apps { margin: 0 6px; }
    .stm-week { display: grid; grid-template-columns: repeat(7, 1fr); gap: 6px; margin: 0 18px; }
    .stm-week > div { display: flex; flex-direction: column; align-items: center; gap: 4px; }
    .stm-wb { width: 100%; height: 46px; border-radius: 8px; background: var(--row); display: flex; align-items: flex-end; overflow: hidden; }
    .stm-wb i { display: block; width: 100%; background: color-mix(in srgb, var(--accent) 55%, transparent); border-radius: 6px 6px 0 0; }
    .stm-week .today .stm-wb i { background: var(--accent); }
    .stm-week small { font-size: 10.5px; color: var(--fg2); text-transform: uppercase; }
    .stm-week .today small { color: var(--fg); font-weight: 700; }
  `;
  document.head.appendChild(css);
})();
