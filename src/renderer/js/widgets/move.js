// Bouger : contre la sédentarité. Le processus principal mesure le temps assis devant le PC et envoie un rappel doux
// (features/move). Ici : l'anneau du temps assis, les pauses du jour, les réglages du rappel et, au choix, les pas du
// jour notés à la main (l'app Santé de l'iPhone ne partage rien avec Windows).
(() => {
  const { fmt } = AY;
  Icons.add({
    walk: 'M152,80a32,32,0,1,0-32-32A32,32,0,0,0,152,80Zm0-48a16,16,0,1,1-16,16A16,16,0,0,1,152,32Zm64,112a8,8,0,0,1-8,8c-35.31,0-52.95-17.81-67.12-32.12-2.74-2.77-5.36-5.4-8-7.84l-13.43,30.88,37.2,26.57A8,8,0,0,1,160,176v56a8,8,0,0,1-16,0V180.12l-31.07-22.2L79.34,235.19A8,8,0,0,1,72,240a7.84,7.84,0,0,1-3.19-.67,8,8,0,0,1-4.15-10.52l54.08-124.37c-9.31-1.65-20.92,1.2-34.7,8.58a163.88,163.88,0,0,0-30.57,21.77,8,8,0,0,1-10.95-11.66c2.5-2.35,61.69-57.23,98.72-25.08,3.83,3.32,7.48,7,11,10.57C166.19,122.7,179.36,136,208,136A8,8,0,0,1,216,144Z', // Phosphor
  });
  const EVERY = [30, 45, 50, 60, 90];
  const GREEN = '#3fb27f';
  let st = { on: true, since: 0, every: 50, breaks: 0, quiet: false, reminded: 0 };
  const set = (s) => { st = s; AY.bus.emit('move'); };
  window.ay.move().then(set).catch(() => {});
  window.ay.onMove(set);
  const toastIcon = `data:image/svg+xml,${encodeURIComponent(Icons.get('walk', 32).replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"').replace(/currentColor/g, GREEN))}`;
  const stood = () => window.ay.moveBreak().then(set).catch(() => {});
  window.ay.onMoveAlert((a) => AY.toast({ title: a.title, body: a.body, img: toastIcon, buttons: [{ label: 'Fermer' }, { label: 'Je me suis levé', primary: true, run: stood }] }));
  window.ay.onMoveShow(() => { const el = document.querySelector('.w-move'); if (el) AY.togglePanel('move', el, true); });

  const sat = () => (st.since ? Math.max(0, Math.floor((Date.now() - st.since) / 60e3)) : 0);
  const pct = () => Math.min(100, (sat() / st.every) * 100);
  const color = () => (sat() >= st.every ? 'var(--warn)' : GREEN);
  const breaks = (n) => `${n} pause${n > 1 ? 's' : ''}`;
  const dur = (m) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${fmt.pad(m % 60)}`);
  function line() {
    if (!st.since) return 'En pause : pas de souris ni de clavier depuis 5 min';
    if (!st.on) return 'Rappels coupés';
    if (st.quiet) return 'Hors des heures actives : pas de rappel';
    const left = st.every - sat();
    return left > 0 ? `Rappel dans ${dur(left)}` : 'Il est temps de te lever';
  }
  const today = () => fmt.dayKey(Date.now());
  const steps = () => { const s = AY.store.get('move.steps', null); return s && s.day === today() ? s.n : 0; };
  const goal = () => AY.store.get('move.goal', 8000);

  AY.register({
    id: 'move', icon: 'walk', name: 'Bouger', category: 'Productivité', panelWidth: 330, tile: true,
    actions: () => [{ label: 'Je me suis levé', run: stood }],
    render(el, ctx) {
      el.innerHTML = `<div class="ring-wrap">${ctx.ring(0, 28, 3, GREEN)}<div class="ring-in">${Icons.get('walk', 13)}</div></div>
        <div class="t-col"><span class="t-val num"></span><span class="t-sub"></span></div>`;
      const svg = el.querySelector('svg.ring');
      const draw = () => {
        ctx.updateRing(svg, pct(), color());
        el.querySelector('.t-val').textContent = st.since ? dur(sat()) : 'En pause';
        el.querySelector('.t-sub').textContent = breaks(st.breaks) + " aujourd'hui";
        el.dataset.tip = `Bouger · ${st.since ? `assis depuis ${dur(sat())}` : 'en pause'} · ${line()}`;
        ctx.mini(el, { pct: pct(), text: st.since ? String(sat()) : '0', color: color() });
      };
      const off = ctx.bus.on('move', draw);
      const t = setInterval(draw, 30e3);
      draw();
      return () => { off(); clearInterval(t); };
    },
    panel(p, ctx) {
      const hours = (sel) => Array.from({ length: 25 }, (_, h) => `<option value="${h}" ${h === sel ? 'selected' : ''}>${h} h</option>`).join('');
      const c = ctx.config || {};
      p.innerHTML = ctx.ui.head(Icons.get('walk', 16), 'Bouger')
        + `<div class="mv-top"><div class="mv-dial">${ctx.ring(0, 108, 7, GREEN)}<div><b class="num"></b><span class="muted small">assis</span></div></div>
            <div class="mv-info"><b></b><span class="muted small mv-line"></span><button class="btn small primary" data-stood>Je me suis levé</button></div></div>
          ${ctx.ui.sec('Rappel', ctx.ui.row('Me rappeler de bouger', `<button class="switch" data-on role="switch"></button>`)
            + `<div class="li"><span class="li-l">Après</span><span class="li-r chips mv-chips">${EVERY.map((m) => `<button class="chip" data-every="${m}">${m} min</button>`).join('')}</span></div>`
            + ctx.ui.row('Heures actives', `<select class="input mv-h" data-h="moveFrom">${hours(c.moveFrom ?? 8)}</select><span class="muted">à</span><select class="input mv-h" data-h="moveTo">${hours(c.moveTo ?? 22)}</select>`, 'Pas de rappel en dehors, ni en plein écran'))}
          ${ctx.ui.sec('Pas du jour', `<div class="li mv-steps"><input class="input num" type="number" min="0" max="100000" step="100" data-steps placeholder="Pas"><span class="muted">sur</span>
              <input class="input num" type="number" min="1000" max="50000" step="500" data-goal aria-label="Objectif de pas"></div>
              <div class="bar mv-bar"><i></i></div><p class="muted small mv-note">À noter à la main depuis l'iPhone (Santé ne partage rien avec Windows). Facultatif.</p>`)}`;
      const q = (s) => p.querySelector(s);
      q('[data-stood]').onclick = stood;
      q('[data-on]').onclick = () => window.ay.setConfig({ moveOn: !st.on });
      p.querySelectorAll('[data-every]').forEach((b) => (b.onclick = () => window.ay.setConfig({ moveEvery: +b.dataset.every })));
      p.querySelectorAll('[data-h]').forEach((s) => (s.onchange = () => window.ay.setConfig({ [s.dataset.h]: +s.value })));
      const stepsIn = q('[data-steps]'), goalIn = q('[data-goal]');
      stepsIn.value = steps() || '';
      goalIn.value = goal();
      const drawSteps = () => {
        const n = steps(), g = goal();
        q('.mv-bar i').style.width = Math.min(100, (n / g) * 100) + '%';
        q('.mv-bar i').style.background = n >= g ? GREEN : 'var(--accent)';
      };
      stepsIn.onchange = () => { AY.store.set('move.steps', { day: today(), n: AY.clamp(Math.round(+stepsIn.value) || 0, 0, 100000) }); drawSteps(); };
      goalIn.onchange = () => { AY.store.set('move.goal', AY.clamp(Math.round(+goalIn.value) || 8000, 1000, 50000)); goalIn.value = goal(); drawSteps(); };
      const draw = () => {
        ctx.updateRing(q('.mv-dial svg.ring'), pct(), color());
        q('.mv-dial b').textContent = st.since ? dur(sat()) : '–';
        q('.mv-info b').textContent = breaks(st.breaks) + " aujourd'hui";
        q('.mv-line').textContent = line();
        q('[data-on]').classList.toggle('on', st.on);
        q('[data-on]').setAttribute('aria-checked', st.on);
        p.querySelectorAll('[data-every]').forEach((b) => { const on = +b.dataset.every === st.every; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
      };
      draw(); drawSteps();
      const off = ctx.bus.on('move', draw);
      const t = setInterval(draw, 30e3);
      return () => { off(); clearInterval(t); };
    },
  });

  const css = document.createElement('style');
  css.textContent = `
    .mv-top { display: flex; align-items: center; gap: 16px; padding: 10px 14px 12px; }
    .mv-dial { position: relative; display: grid; place-items: center; flex: none; }
    .mv-dial > div { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; }
    .mv-dial b { font-size: 18px; }
    .mv-info { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
    .mv-info b { font-size: 15px; }
    .mv-info .btn { align-self: flex-start; margin-top: 6px; }
    .mv-chips { flex-wrap: wrap; justify-content: flex-end; gap: 4px; }
    .mv-h { width: auto; padding: 4px 6px; }
    .li-r .mv-h + .muted { margin: 0 4px; }
    .mv-steps { gap: 8px; }
    .mv-steps .input { width: 96px; }
    .mv-bar { margin: 2px 14px 4px; }
    .mv-note { margin: 4px 14px 10px; }
  `;
  document.head.appendChild(css);
})();
