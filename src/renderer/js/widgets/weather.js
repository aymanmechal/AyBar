// Widget Météo (Open-Meteo, sans clé API)
(() => {
  const CODES = {
    0: ['Ciel dégagé', 'sun'], 1: ['Plutôt dégagé', 'cloudsun'], 2: ['Partiellement nuageux', 'cloudsun'], 3: ['Couvert', 'cloud'],
    45: ['Brouillard', 'fog'], 48: ['Brouillard givrant', 'fog'],
    51: ['Bruine légère', 'rain'], 53: ['Bruine', 'rain'], 55: ['Bruine dense', 'rain'],
    61: ['Pluie faible', 'rain'], 63: ['Pluie', 'rain'], 65: ['Pluie forte', 'rain'],
    66: ['Pluie verglaçante', 'rain'], 67: ['Pluie verglaçante', 'rain'],
    71: ['Neige faible', 'snow'], 73: ['Neige', 'snow'], 75: ['Neige forte', 'snow'], 77: ['Grains de neige', 'snow'],
    80: ['Averses', 'rain'], 81: ['Averses', 'rain'], 82: ['Averses violentes', 'rain'],
    85: ['Averses de neige', 'snow'], 86: ['Averses de neige', 'snow'],
    95: ['Orage', 'storm'], 96: ['Orage et grêle', 'storm'], 99: ['Orage et grêle', 'storm'],
  };
  const info = (code, isDay = 1) => {
    const [label, icon] = CODES[code] || ['—', 'cloud'];
    return { label, icon: !isDay && icon === 'sun' ? 'moon' : !isDay && icon === 'cloudsun' ? 'cloudmoon' : icon };
  };

  let data = null;
  let loading = null;

  async function locate(city) {
    if (city) {
      const r = await fetch(`https://geocoding-api.open-meteo.com/v1/search?count=1&language=fr&name=${encodeURIComponent(city)}`).then((r) => r.json());
      const g = r.results && r.results[0];
      if (!g) throw new Error('Ville introuvable');
      return { lat: g.latitude, lon: g.longitude, name: g.name, region: [g.admin1, g.country].filter(Boolean).join(', ') };
    }
    const cached = AY.store.get('weather.loc');
    if (cached && Date.now() - cached.t < 6 * 3600e3) return cached;
    const r = await fetch('https://ipwho.is/').then((r) => r.json());
    const loc = { lat: r.latitude, lon: r.longitude, name: r.city, t: Date.now() };
    AY.store.set('weather.loc', loc);
    return loc;
  }

  AY.weatherLocate = locate; // Réglages : vérifie la ville saisie

  async function load() {
    if (loading) return loading;
    loading = (async () => {
      try {
        const loc = await locate(AY.config.city);
        const url = `https://api.open-meteo.com/v1/forecast?latitude=${loc.lat}&longitude=${loc.lon}` +
          '&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,is_day' +
          '&hourly=temperature_2m,weather_code&daily=weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,precipitation_probability_max' +
          '&timezone=auto&forecast_days=6';
        const w = await fetch(url).then((r) => r.json());
        // en cas de refus (quota dépassé…), Open-Meteo répond { error, reason } sans données
        if (!w.current) throw new Error(w.reason || 'réponse météo vide');
        data = { loc, w, at: Date.now() };
        AY.bus.emit('weather', data);
      } catch (e) {
        console.warn('météo', e.message); // réseau ou service indisponible : pas une erreur d'AyBar
        const msg = /introuvable/.test(e.message) ? e.message : navigator.onLine === false || /fetch|network/i.test(e.message) ? 'Hors ligne : météo indisponible' : 'Service météo indisponible';
        AY.bus.emit('weather', data || { error: msg });
      } finally { loading = null; }
    })();
    return loading;
  }

  // Couleurs des icônes météo (lisibles sur tous les fonds)
  const TINT = { sun: '#ffcc00', moon: '#c7d2fe', cloudsun: '#ffd60a', cloudmoon: '#c7d2fe', cloud: 'var(--fg2)', fog: 'var(--fg2)', rain: 'var(--wx-rain)', snow: '#e5f6ff', storm: '#ffd60a' };
  // en clair : teintes plus soutenues (neige, lune et soleil pâles disparaissent sur fond blanc)
  const TINT_LIGHT = { ...TINT, sun: '#ff9500', moon: '#5e5ce6', cloudmoon: '#5e5ce6', snow: '#5ac8fa' };
  const wxIcon = (code, isDay, size) => { const i = info(code, isDay), T = AY.scheme === 'light' ? TINT_LIGHT : TINT; return Icons.get(i.icon, size, `style="color:${T[i.icon] || 'var(--fg)'}"`); };
  // utilisé par l'horloge (« 11:09 / ☀ 12° »)
  AY.weatherNow = (size = 11) => (data && data.w ? { icon: wxIcon(data.w.current.weather_code, data.w.current.is_day, size), temp: Math.round(data.w.current.temperature_2m) } : null);

  AY.register({
    id: 'weather', icon: 'cloudsun', name: 'Météo', category: 'Météo & heure', panelWidth: 340, tile: true,
    render(el, ctx) {
      const draw = (d) => {
        if (!d || d.error || !d.w) { ctx.set(el, `${Icons.get('cloud', 20, 'style="color:var(--fg2)"')}<div class="t-col"><span class="t-val">--°</span></div>`); el.dataset.tip = d?.error || 'Météo'; return; }
        const c = d.w.current; const i = info(c.weather_code, c.is_day);
        ctx.set(el, `${wxIcon(c.weather_code, c.is_day, 22)}<div class="t-col"><span class="t-val">${Math.round(c.temperature_2m)}°</span>
          <span class="t-sub">${Math.round(d.w.daily.temperature_2m_max[0])}° / ${Math.round(d.w.daily.temperature_2m_min[0])}°</span></div>`);
        el.dataset.tip = `${d.loc.name} · ${i.label}`;
      };
      draw(data);
      const off = ctx.bus.on('weather', (d) => { draw(d); if (ctx.panelOpen) ctx.refreshPanel(); });
      const offScheme = ctx.bus.on('scheme', () => draw(data));
      const offCfg = ctx.bus.on('config', (() => { let city = AY.config.city; return (c) => { if (c.city !== city) { city = c.city; load(); } }; })());
      if (!data) load();
      const t = setInterval(load, 15 * 60e3);
      return () => { off(); offCfg(); offScheme(); clearInterval(t); };
    },
    panel(p, ctx) {
      const { ui } = ctx;
      if (!data || !data.w) { p.innerHTML = ui.head(Icons.get('cloud', 18), 'Météo') + `<p class="empty">${ctx.esc(data?.error || 'Chargement…')}</p>`; return; }
      const { w, loc } = data; const c = w.current; const i = info(c.weather_code, c.is_day);
      const hourIdx = Math.max(0, w.hourly.time.findIndex((t) => new Date(t) >= new Date(Date.now() - 3600e3)));
      const hours = w.hourly.time.slice(hourIdx, hourIdx + 7).map((t, k) => ({
        h: new Date(t).getHours(), temp: w.hourly.temperature_2m[hourIdx + k], code: w.hourly.weather_code[hourIdx + k],
        day: (() => { const hh = new Date(t).getHours(); return hh >= 7 && hh < 20 ? 1 : 0; })(),
      }));
      const days = w.daily.time.map((t, k) => ({
        d: new Date(t), max: w.daily.temperature_2m_max[k], min: w.daily.temperature_2m_min[k],
        code: w.daily.weather_code[k], rain: w.daily.precipitation_probability_max[k],
      }));
      const tf = (s) => new Date(s).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
      const lo = Math.min(...days.map((x) => x.min)), hi = Math.max(...days.map((x) => x.max)), span = Math.max(hi - lo, 1);
      p.innerHTML = ui.head(Icons.get('location', 16), ctx.esc(loc.name)) + `
        <div class="wx-now pad">
          ${wxIcon(c.weather_code, c.is_day, 54)}
          <div><div class="big" style="font-size:42px;line-height:1">${Math.round(c.temperature_2m)}°</div><div class="muted">${i.label}</div></div>
          <div class="wx-facts muted small">
            <span>Ressenti ${Math.round(c.apparent_temperature)}°</span>
            <span class="row" style="gap:5px">${Icons.get('drop', 12)}${c.relative_humidity_2m}\u202f%</span>
            <span class="row" style="gap:5px">${Icons.get('wind', 12)}${Math.round(c.wind_speed_10m)} km/h</span>
          </div>
        </div>` +
        ui.sec('Prochaines heures', `<div class="li wx-hours">${hours.map((x) => `<div><span class="muted small">${x.h} h</span>${wxIcon(x.code, x.day, 20)}<b class="num">${Math.round(x.temp)}°</b></div>`).join('')}</div>`) +
        ui.sec('Prévisions', days.map((x, k) => `<div class="li wx-day">
            <span style="min-width:78px;flex:none">${k === 0 ? "Aujourd'hui" : ctx.fmt.cap(x.d.toLocaleDateString('fr-FR', { weekday: 'short' }).replace('.', ''))}</span>
            <span class="row" style="gap:6px;width:62px">${wxIcon(x.code, 1, 18)}<span class="small" style="color:var(--wx-rain);${x.rain >= 20 ? '' : 'visibility:hidden'}">${x.rain ?? 0}\u202f%</span></span>
            <span class="muted num" style="width:28px;text-align:right">${Math.round(x.min)}°</span>
            <span class="bar" style="flex:1;margin:0 6px"><i style="margin-left:${((x.min - lo) / span) * 100}%;width:${Math.max(6, ((x.max - x.min) / span) * 100)}%;background:linear-gradient(90deg,#64d2ff,#ffd60a)"></i></span>
            <b class="num" style="width:28px">${Math.round(x.max)}°</b></div>`).join('')) +
        ui.foot(`<span class="row" style="gap:5px">${Icons.get('sunrise', 13)}${tf(w.daily.sunrise[0])}</span>`, `<span class="row" style="gap:5px">${Icons.get('sunset', 13)}${tf(w.daily.sunset[0])}</span>`);
    },
  });

  const css = document.createElement('style');
  css.textContent = `
    .w-weather { width: calc(92 * var(--u)); gap: 7px; }
    .wx-now { display: flex; align-items: center; gap: 14px; padding-top: 2px; }
    .wx-facts { margin-left: auto; display: flex; flex-direction: column; align-items: flex-end; gap: 3px; }
    .wx-hours { justify-content: space-between; }
    .wx-hours > div { display: flex; flex-direction: column; align-items: center; gap: 6px; }
    .wx-day { min-height: 36px; padding-top: 6px; padding-bottom: 6px; }
  `;
  document.head.appendChild(css);
})();
