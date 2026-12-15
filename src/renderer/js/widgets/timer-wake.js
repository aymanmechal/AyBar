// Réveil lumineux (widget Focus, minuteur & chrono, mode Réveil) : profils, réglages de l'aube (Lueur), du son et de
// l'arrêt, aperçu. Le réveil garde ses réglages dans rv.wake (absent : réveil classique). Sonnerie : timer-alarm.js.
(() => {
  const BASE = { light: true, minutes: 30, from: '#ff4500', to: '#fff4dd', low: 1, high: 100, curve: 'soft', effect: 'steady',
    period: 6, hold: 15, sound: true, volume: 60, delay: 0, challenge: false, awake: false };
  // [clé, nom, aide, réglages] ; « classic » : sans lumière, comme avant
  const PROFILES = [
    ['classic', 'Classique', 'Sonnerie douce à l\'heure, sans aube', null],
    ['natural', 'Naturel', 'Aube de 30 min, du rouge au blanc chaud, puis le son', {}],
    ['gentle', 'Très doux', 'Aube d\'1 h, le son 5 min après si tu dors encore', { minutes: 60, delay: 5, volume: 45 }],
    ['strong', 'Énergique', 'Aube de 15 min qui monte vite, son plus fort', { minutes: 15, curve: 'fast', to: '#ffffff', volume: 90, hold: 30 }],
  ];
  const CURVES = [['soft', 'Douce'], ['linear', 'Régulière'], ['fast', 'Rapide']];
  const EFFECTS = [['steady', 'Fixe'], ['pulse', 'Respiration']];
  const fromProfile = (k) => { const p = PROFILES.find((x) => x[0] === k); return p && p[3] ? { ...BASE, ...p[3], profile: k } : null; };
  const store = () => AY.store.get('wake.draft', { profile: 'classic' });
  let draft = null, editId = '';
  const cur = () => draft || (draft = store());
  const label = (w) => (!w ? '' : (PROFILES.find((x) => x[0] === w.profile) || [0, 'Perso'])[1] + (w.light ? ` · aube ${w.minutes} min` : ''));
  const pct = (w, u) => { const k = { soft: u * u * (3 - 2 * u), linear: u, fast: 1 - (1 - u) * (1 - u) }[w.curve] ?? u; return w.low + (w.high - w.low) * k; };
  const mixHex = (a, b, u) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - u) + parseInt(b.slice(i, i + 2), 16) * u).toString(16).padStart(2, '0')).join('');
  // bande : couleur de l'aube, hauteur = luminosité
  const strip = (w) => Array.from({ length: 24 }, (_, i) => { const u = i / 23;
    return `<i style="background:${mixHex(w.from, w.to, u)};height:${Math.max(6, pct(w, u))}%"></i>`; }).join('');
  const seg = (name, opts, v) => `<div class="seg">${opts.map(([k, l]) => `<button type="button" data-wk="${name}" data-v="${k}" class="${String(k) === String(v) ? 'on' : ''}">${l}</button>`).join('')}</div>`;
  const sel = (name, opts, v, suffix) => `<select class="input" name="${name}">${opts.map((x) => `<option value="${x}" ${+x === +v ? 'selected' : ''}>${x}${suffix}</option>`).join('')}</select>`;

  function html(esc) {
    const w = cur(), p = w.profile || 'classic', on = p !== 'classic';
    const help = (PROFILES.find((x) => x[0] === p) || [0, 0, 'Réglages à toi'])[2];
    return `<div class="tm-wk">
      <div class="tm-wk-h"><b>Réveil lumineux</b><small>${esc(help)}</small></div>
      ${seg('profile', [...PROFILES.map(([k, l]) => [k, l]), ['custom', 'Perso']], p)}
      ${on ? `<div class="tm-wk-strip" title="De ${w.minutes} min avant jusqu'à l'heure du réveil">${strip(w)}</div>
      <div class="tm-wk-grid">
        <label>Lumière Lueur<button type="button" class="switch ${w.light ? 'on' : ''}" data-wksw="light" role="switch" aria-checked="${w.light}"></button></label>
        <label>Durée de l'aube${sel('minutes', [10, 15, 20, 30, 45, 60, 90], w.minutes, ' min')}</label>
        <label>Couleur du début<input type="color" name="from" value="${w.from}"></label>
        <label>Couleur de la fin<input type="color" name="to" value="${w.to}"></label>
        <label>Luminosité du début <span class="num">${w.low} %</span><input type="range" name="low" min="0" max="50" value="${w.low}"></label>
        <label>Luminosité de la fin <span class="num">${w.high} %</span><input type="range" name="high" min="10" max="100" value="${w.high}"></label>
        <label class="wide">Montée${seg('curve', CURVES, w.curve)}</label>
        <label class="wide">Lumière${seg('effect', EFFECTS, w.effect)}</label>
        ${w.effect === 'pulse' ? `<label>Rythme (une respiration)${sel('period', [3, 4, 6, 8, 12], w.period, ' s')}</label>` : ''}
        <label>Reste allumée après${sel('hold', [0, 5, 15, 30, 60], w.hold, ' min')}</label>
        <label>Son<button type="button" class="switch ${w.sound ? 'on' : ''}" data-wksw="sound" role="switch" aria-checked="${w.sound}"></button></label>
        ${w.sound ? `<label>Volume <span class="num">${w.volume} %</span><input type="range" name="volume" min="10" max="100" step="5" value="${w.volume}"></label>
        <label>Son après l'heure${sel('delay', [0, 2, 5, 10, 15], w.delay, ' min')}</label>` : ''}
        <label>Arrêt en deux temps<button type="button" class="switch ${w.challenge ? 'on' : ''}" data-wksw="challenge" role="switch" aria-checked="${w.challenge}"></button><small>« Arrêter », puis « Je suis levé »</small></label>
        <label>PC jamais en veille<button type="button" class="switch ${w.awake ? 'on' : ''}" data-wksw="awake" role="switch" aria-checked="${w.awake}"></button><small>Tant que ce réveil est actif. Les écrans peuvent s'éteindre</small></label>
      </div>
      <div class="tm-wk-foot"><small>AyBar et Lueur doivent rester ouverts. Un PC en veille ou éteint ne peut pas te réveiller.</small>
        ${w.light ? '<button type="button" class="btn small" data-wkdemo>Aperçu en 15 s</button>' : ''}</div>` : ''}
    </div>`;
  }

  let demo = 0;
  function preview(btn) {
    const w = cur(), t0 = Date.now();
    clearInterval(demo);
    btn.disabled = true;
    demo = setInterval(() => {
      const u = (Date.now() - t0) / 15e3;
      if (u > 1.2) { clearInterval(demo); window.ay.dawn(null); btn.disabled = false; return; }
      window.ay.dawn({ ...w, light: true }, Math.min(1, u));
    }, 250);
  }

  // change : redessiner le panneau (redraw)
  function wire(p, redraw) {
    const box = p.querySelector('.tm-wk');
    if (!box) return;
    const set = (patch, again = true) => {
      draft = { ...cur(), ...patch };
      if (!('profile' in patch)) draft.profile = 'custom';
      AY.store.set('wake.draft', draft);
      if (again) redraw();
    };
    box.querySelectorAll('[data-wk]').forEach((b) => (b.onclick = () => {
      const k = b.dataset.wk, v = b.dataset.v;
      if (k === 'profile') set(v === 'classic' ? { profile: 'classic' } : v === 'custom' ? { ...BASE, ...cur(), profile: 'custom' } : fromProfile(v));
      else set({ [k]: v });
    }));
    box.querySelectorAll('[data-wksw]').forEach((b) => (b.onclick = () => set({ [b.dataset.wksw]: !cur()[b.dataset.wksw] })));
    box.querySelectorAll('select, input').forEach((n) => (n.onchange = () => {
      const v = n.type === 'color' ? n.value : +n.value;
      const patch = { [n.name]: v };
      if (n.name === 'low' && v > cur().high) patch.high = v;
      if (n.name === 'high' && v < cur().low) patch.low = v;
      set(patch);
    }));
    box.querySelectorAll('input[type=range]').forEach((n) => (n.oninput = () => { n.previousElementSibling.textContent = n.value + ' %'; }));
    const d = box.querySelector('[data-wkdemo]');
    if (d) d.onclick = () => preview(d);
  }

  AY.timerWake = {
    html, wire, label,
    // réglages à enregistrer avec le réveil (null : classique)
    value: () => { const w = cur(); return w.profile && w.profile !== 'classic' ? { ...BASE, ...w } : null; },
    edit(rv) { editId = rv ? rv.id : ''; draft = rv && rv.wake ? { ...rv.wake } : rv ? { profile: 'classic' } : null; },
    editing: () => editId,
    done() { editId = ''; draft = null; },
    css: `
    .tm-wk { margin: 4px 0 12px; padding: 10px; border-radius: 12px; background: color-mix(in srgb, var(--accent) 7%, transparent); display: flex; flex-direction: column; gap: 8px; }
    .tm-wk-h { display: flex; flex-direction: column; }
    .tm-wk-h small, .tm-wk-foot small { color: var(--fg2); font-size: 11.5px; }
    .tm-wk > .seg { display: grid; grid-template-columns: repeat(3, 1fr); } .tm-wk .seg { display: flex; } .tm-wk .seg button { flex: 1; white-space: nowrap; }
    .tm-wk-strip { display: flex; align-items: flex-end; gap: 2px; height: 34px; }
    .tm-wk-strip i { flex: 1; border-radius: 3px 3px 0 0; }
    .tm-wk-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px 12px; }
    .tm-wk-grid label { display: flex; flex-direction: column; gap: 4px; font-size: 12px; color: var(--fg2); }
    .tm-wk-grid label.wide { grid-column: 1 / -1; }
    .tm-wk-grid label small { font-size: 11px; line-height: 1.3; }
    .tm-wk-foot .btn { white-space: nowrap; }
    .tm-wk-grid input[type=color] { width: 100%; height: 28px; border: 0; background: none; padding: 0; }
    .tm-wk-grid .switch { align-self: flex-start; }
    .tm-wk-foot { display: flex; align-items: center; justify-content: space-between; gap: 8px; }`,
  };
})();
