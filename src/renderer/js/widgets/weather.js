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
    return { label, icon: !isDay && (icon === 'sun' || icon === 'cloudsun') ? 'moon' : icon };
  };

  let data = null;
  let loading = null;

  async function locate(city) {
    if (city) {
      const r = await fetch(`https://geocoding-api.open-meteo.com/v1/search?count=1&language=fr&name=${encodeURIComponent(city)}`).then((r) => r.json());
      const g = r.results && r.results[0];
      if (!g) throw new Error('Ville introuvable');
      return { lat: g.latitude, lon: g.longitude, name: g.name };
    }
    const cached = AY.store.get('weather.loc');
    if (cached && Date.now() - cached.t < 6 * 3600e3) return cached;
    const r = await fetch('https://ipwho.is/').then((r) => r.json());
    const loc = { lat: r.latitude, lon: r.longitude, name: r.city, t: Date.now() };
    AY.store.set('weather.loc', loc);
    return loc;
  }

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
        data = { loc, w, at: Date.now() };
        AY.bus.emit('weather', data);
      } catch (e) {
        console.error('météo', e);
        AY.bus.emit('weather', data || { error: e.message });
      } finally { loading = null; }
    })();
    return loading;
  }

  AY.register({
    id: 'weather', name: 'Météo', category: 'Météo & heure', panelWidth: 340,
    render(el, ctx) {
      const draw = (d) => {
        if (!d || d.error || !d.w) { el.innerHTML = `${Icons.get('cloud', 20)}<span class="val">--°</span>`; el.dataset.tip = d?.error || 'Météo'; return; }
        const c = d.w.current; const i = info(c.weather_code, c.is_day);
        el.innerHTML = `${Icons.get(i.icon, 20)}<span class="val">${Math.round(c.temperature_2m)}°</span>`;
        el.dataset.tip = `${d.loc.name} · ${i.label}`;
      };
      draw(data);
      const off = ctx.bus.on('weather', (d) => { draw(d); ctx.refreshPanel(); });
      const offCfg = ctx.bus.on('config', (() => { let city = AY.config.city; return (c) => { if (c.city !== city) { city = c.city; load(); } }; })());
      load();
      const t = setInterval(load, 15 * 60e3);
      return () => { off(); offCfg(); clearInterval(t); };
    },
    panel(p, ctx) {
      if (!data || !data.w) { p.innerHTML = `<div class="p-title">Météo</div><p class="muted">${ctx.esc(data?.error || 'Chargement…')}</p>`; return; }
      const { w, loc } = data; const c = w.current; const i = info(c.weather_code, c.is_day);
      const hourIdx = w.hourly.time.findIndex((t) => new Date(t) >= new Date(Date.now() - 3600e3));
      const hours = w.hourly.time.slice(hourIdx, hourIdx + 8).map((t, k) => ({
        h: new Date(t).getHours(), temp: w.hourly.temperature_2m[hourIdx + k], code: w.hourly.weather_code[hourIdx + k],
      }));
      const days = w.daily.time.map((t, k) => ({
        d: new Date(t), max: w.daily.temperature_2m_max[k], min: w.daily.temperature_2m_min[k],
        code: w.daily.weather_code[k], rain: w.daily.precipitation_probability_max[k],
      }));
      const tf = (s) => new Date(s).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
      const lo = Math.min(...days.map((x) => x.min)), hi = Math.max(...days.map((x) => x.max)), span = Math.max(hi - lo, 1);
      p.innerHTML = `
        <div class="p-head"><div><div class="p-title">${ctx.esc(loc.name)}</div><div class="p-sub">${i.label}</div></div>${Icons.get('location', 16, 'class="ico muted"')}</div>
        <div class="card row between">
          <div class="row">${Icons.get(i.icon, 44)}<div><div class="big">${Math.round(c.temperature_2m)}°</div><div class="muted">Ressenti ${Math.round(c.apparent_temperature)}°</div></div></div>
          <div class="muted" style="text-align:right;line-height:1.7">
            <div class="row" style="justify-content:flex-end;gap:6px">${Icons.get('drop', 14)} ${c.relative_humidity_2m}%</div>
            <div class="row" style="justify-content:flex-end;gap:6px">${Icons.get('wind', 14)} ${Math.round(c.wind_speed_10m)} km/h</div>
          </div>
        </div>
        <div class="card"><div class="wx-hours">${hours.map((x) => `<div><span class="muted">${x.h}h</span>${Icons.get(info(x.code).icon, 18)}<b>${Math.round(x.temp)}°</b></div>`).join('')}</div></div>
        <div class="card">${days.map((x, k) => `<div class="row between wx-day">
            <span style="width:62px">${k === 0 ? "Aujourd'hui" : x.d.toLocaleDateString('fr-FR', { weekday: 'short' })}</span>
            <span class="row" style="gap:6px;width:70px">${Icons.get(info(x.code).icon, 17)}<span class="muted" style="font-size:11px">${x.rain ?? 0}%</span></span>
            <span class="muted" style="width:32px;text-align:right">${Math.round(x.min)}°</span>
            <span class="bar" style="flex:1;margin:0 8px"><i style="margin-left:${((x.min - lo) / span) * 100}%;width:${Math.max(6, ((x.max - x.min) / span) * 100)}%"></i></span>
            <b style="width:32px">${Math.round(x.max)}°</b></div>`).join('')}
        </div>
        <div class="row between muted" style="margin-top:10px;font-size:12px"><span>☀ Lever ${tf(w.daily.sunrise[0])}</span><span>Coucher ${tf(w.daily.sunset[0])}</span></div>`;
    },
  });

  const css = document.createElement('style');
  css.textContent = `
    .wx-hours { display: flex; justify-content: space-between; }
    .wx-hours > div { display: flex; flex-direction: column; align-items: center; gap: 5px; font-size: 12px; }
    .wx-day { padding: 5px 0; }
  `;
  document.head.appendChild(css);
})();
