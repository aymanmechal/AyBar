// Focus (Pomodoro), minuteur et chronomètre : une tuile, trois modes.
(() => {
  // =============== Pomodoro : le mode Focus de la tuile ===============
  const Pomo = (() => {
    const POMO = { work: 25 * 60, short: 5 * 60, long: 15 * 60 };
    const LABEL = { work: 'Focus', short: 'Pause', long: 'Longue pause' };
    const pomo = AY.store.get('pomo', { mode: 'work', left: POMO.work, running: false, endAt: 0, done: 0 });
    const remaining = () => (pomo.running ? Math.max(0, (pomo.endAt - Date.now()) / 1000) : pomo.left);
    const savePomo = () => AY.store.set('pomo', pomo);
    const pomoColor = () => (pomo.mode === 'work' ? 'var(--bad)' : 'var(--good)');

    function beep() {
      try {
        const ac = new AudioContext();
        [0, 0.22, 0.44].forEach((t) => {
          const o = ac.createOscillator(), g = ac.createGain();
          o.type = 'sine'; o.frequency.value = 880; o.connect(g); g.connect(ac.destination);
          g.gain.setValueAtTime(0.0001, ac.currentTime + t);
          g.gain.exponentialRampToValueAtTime(0.22, ac.currentTime + t + 0.02);
          g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + t + 0.18);
          o.start(ac.currentTime + t); o.stop(ac.currentTime + t + 0.2);
        });
      } catch {}
    }
    function setMode(m) { pomo.mode = m; pomo.left = POMO[m]; pomo.running = false; savePomo(); }
    function togglePomo() {
      if (pomo.running) { pomo.left = remaining(); pomo.running = false; }
      else { pomo.endAt = Date.now() + pomo.left * 1000; pomo.running = true; }
      savePomo();
    }
    AY.alarm(() => {
      // le compteur de sessions repart à zéro chaque jour
      const today = AY.fmt.dayKey(Date.now());
      if (pomo.day !== today && !AY.secondary) { pomo.day = today; pomo.done = 0; savePomo(); }
      if (pomo.running && remaining() <= 0 && !AY.secondary) {
        beep();
        AY.notify('AyBar · Pomodoro', pomo.mode === 'work' ? 'Bravo ! Place à une pause.' : 'Pause terminée, on reprend.');
        if (pomo.mode === 'work') { pomo.done++; setMode(pomo.done % 4 === 0 ? 'long' : 'short'); }
        else setMode('work');
      }
      if (!AY.asleep) AY.bus.emit('pomo');
    }, 1000);

    // un autre dock (autre écran) a changé le Pomodoro : on reprend son état
    window.addEventListener('storage', (e) => { if (e.key === 'ay.pomo' && e.newValue) { try { Object.assign(pomo, JSON.parse(e.newValue)); AY.bus.emit('pomo'); } catch {} } });

    return {
      state: pomo, POMO, LABEL, remaining, setMode, toggle: togglePomo, color: pomoColor,
      skip() { pomo.endAt = Date.now(); pomo.running = true; savePomo(); }, // enregistré : le dock principal (alarmes) voit la fin même si l'on passe depuis un autre écran
      reset() { setMode(pomo.mode); },
    };
  })();

  const PRESETS = [1, 3, 5, 10, 15, 30, 45, 60];
  const st = AY.store.get('timer', {
    mode: 'timer',
    timer: { total: 300, left: 300, running: false, endAt: 0 },
    sw: { running: false, startAt: 0, acc: 0, laps: [] },
  });
  const save = () => AY.store.set('timer', st);
  const tLeft = () => (st.timer.running ? Math.max(0, (st.timer.endAt - Date.now()) / 1000) : st.timer.left);
  const swElapsed = () => st.sw.acc + (st.sw.running ? Date.now() - st.sw.startAt : 0);
  // « 45 s », « 5 min », « 1 h 30 »
  const durLabel = (sec) => {
    const m = Math.round(sec / 60), h = Math.floor(m / 60);
    if (sec < 60) return `${Math.round(sec)} s`;
    return h ? `${h} h${m % 60 ? ' ' + AY.fmt.pad(m % 60) : ''}` : `${m} min`;
  };
  const swFmt = (ms) => `${AY.fmt.clock(ms / 1000)}<small>.${String(Math.floor((ms % 1000) / 10)).padStart(2, '0')}</small>`;

  function chime() {
    try {
      const ac = new AudioContext();
      [0, 0.18, 0.36, 0.9, 1.08, 1.26].forEach((t, i) => {
        const o = ac.createOscillator(), g = ac.createGain();
        o.type = 'sine'; o.frequency.value = i % 3 === 2 ? 1320 : 990; o.connect(g); g.connect(ac.destination);
        g.gain.setValueAtTime(0.0001, ac.currentTime + t);
        g.gain.exponentialRampToValueAtTime(0.22, ac.currentTime + t + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + t + 0.16);
        o.start(ac.currentTime + t); o.stop(ac.currentTime + t + 0.18);
      });
    } catch {}
  }

  const T = {
    set(sec) { st.timer = { total: sec, left: sec, running: false, endAt: 0 }; save(); },
    toggle() {
      const t = st.timer;
      if (t.running) { t.left = tLeft(); t.running = false; }
      else { if (t.left <= 0) t.left = t.total; t.endAt = Date.now() + t.left * 1000; t.running = true; }
      save();
    },
    add(sec) {
      const t = st.timer;
      if (t.running) t.endAt += sec * 1000; else t.left += sec;
      t.total = Math.max(t.total, tLeft()); save();
    },
  };
  const SW = {
    toggle() {
      const s = st.sw;
      if (s.running) { s.acc += Date.now() - s.startAt; s.running = false; } else { s.startAt = Date.now(); s.running = true; }
      save();
    },
    reset() { st.sw = { running: false, startAt: 0, acc: 0, laps: [] }; save(); },
    lap() { st.sw.laps.unshift(swElapsed()); st.sw.laps = st.sw.laps.slice(0, 50); save(); },
  };

  AY.alarm(() => {
    if (st.timer.running && tLeft() <= 0 && !AY.secondary) {
      st.timer.running = false; st.timer.left = 0; save();
      chime();
      AY.notify('AyBar · Minuteur', `Minuteur de ${durLabel(st.timer.total)} terminé`);
    }
    if (!AY.asleep) AY.bus.emit('timer');
  }, 500);
  AY.bus.on('asleep', (v) => { if (!v) AY.bus.emit('timer'); }); // dock réveillé : le temps juste tout de suite

  // un autre dock (autre écran) a changé le minuteur : on reprend son état
  window.addEventListener('storage', (e) => { if (e.key === 'ay.timer' && e.newValue) { try { Object.assign(st, JSON.parse(e.newValue)); AY.bus.emit('timer'); } catch {} } });

  const P = () => Pomo;
  const MODES = [['focus', 'Focus'], ['timer', 'Minuteur'], ['sw', 'Chrono']];
  if (!MODES.some(([m]) => m === st.mode)) st.mode = 'timer';
  // Mode affiché dans la tuile : celui qui tourne, sinon le dernier choisi
  const shown = () => (P() && P().state.running ? 'focus' : st.timer.running ? 'timer' : st.sw.running ? 'sw' : st.mode);
  const setMode = (m) => { st.mode = m; save(); AY.bus.emit('timer'); };

  AY.register({
    id: 'timer', icon: 'timer', name: 'Focus, minuteur & chrono', category: 'Productivité', panelWidth: 320, tile: true,
    render(el, ctx) {
      // Tuile : libellé coloré + temps + boutons ronds (passer, lecture)
      el.innerHTML = `<div class="t-col"><span class="tm-l"><b></b><span class="tm-k num"></span></span><span class="t-val num tm-v"></span></div>
        <button class="tm-skip" aria-label="Passer">${Icons.get('skip', 11)}</button><button class="t-play tm-p"></button>`;
      const lb = el.querySelector('.tm-l b'), k = el.querySelector('.tm-k'), v = el.querySelector('.tm-v'), b = el.querySelector('.tm-p'), sk = el.querySelector('.tm-skip');
      b.addEventListener('click', (e) => {
        e.preventDefault(); e.stopPropagation();
        const m = shown();
        if (m === 'focus') P().toggle();
        else if (m === 'sw') SW.toggle();
        else if (!st.timer.running && st.timer.left <= 0) T.set(st.timer.total);
        else T.toggle();
        AY.bus.emit('timer'); AY.bus.emit('pomo');
      });
      sk.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); if (shown() === 'focus') P().skip(); });
      // molette : change de mode (Focus → Minuteur → Chrono)
      el.addEventListener('wheel', (e) => {
        const i = MODES.findIndex(([m]) => m === st.mode);
        setMode(MODES[(i + (e.deltaY > 0 ? 1 : MODES.length - 1)) % MODES.length][0]);
      }, { passive: true });
      let last = '';
      const draw = () => {
        const m = shown();
        let label, val, running, done = false, color = 'var(--accent)', extra = '';
        if (m === 'focus' && P()) {
          const ps = P().state; label = P().LABEL[ps.mode]; val = ctx.fmt.duration(P().remaining()); running = ps.running;
          color = ps.mode === 'work' ? 'var(--bad)' : 'var(--good)';
          extra = ps.mode === 'work' ? `${(ps.done % 4) + 1}/4` : '';
        } else if (m === 'sw') { label = 'Chrono'; val = ctx.fmt.clock(swElapsed() / 1000); running = st.sw.running; }
        else { label = 'Minuteur'; val = ctx.fmt.clock(tLeft()); running = st.timer.running; done = !running && st.timer.left <= 0; }
        // rien n'a changé : on ne touche pas au DOM (pas de redessin de la barre)
        const sig = [m, label, val, running, done, color, extra].join('|');
        if (sig === last) return;
        last = sig;
        lb.textContent = label; k.textContent = extra;
        v.textContent = done ? 'Terminé' : val;
        el.style.setProperty('--tm-c', done ? 'var(--warn)' : color);
        el.classList.toggle('running', !!running);
        el.classList.toggle('done', done);
        sk.classList.toggle('on', m === 'focus');
        ctx.set(b, Icons.get(done ? 'reset' : running ? 'pauseFill' : 'playFill', 12));
        el.dataset.tip = `${label} · ${val}  (molette : changer de mode)`;
        // replié : anneau du temps restant tant qu'un décompte est en cours (ou en pause), sinon l'icône
        let pct = null;
        if (m === 'focus' && P() && (running || P().remaining() < P().POMO[P().state.mode])) pct = (P().remaining() / (P().POMO[P().state.mode])) * 100;
        else if (m === 'timer' && !done && (running || st.timer.left < st.timer.total)) pct = (tLeft() / Math.max(1, st.timer.total)) * 100;
        else if (m === 'sw' && (running || swElapsed() > 0)) pct = ((swElapsed() / 1000) % 60) / 0.6;
        ctx.mini(el, pct == null ? null : { pct, color: color, text: val.length > 5 ? val.replace(/:\d\d$/, '') : val });
      };
      draw();
      const offs = [ctx.bus.on('timer', draw), ctx.bus.on('pomo', draw)];
      return () => offs.forEach((o) => o());
    },
    panel(p, ctx) {
      const draw = () => {
        const mode = st.mode;
        let body;
        if (mode === 'focus' && P()) {
          const ps = P().state, left = P().remaining();
          body = `
            <div class="seg" style="display:flex;margin-top:10px">${Object.keys(P().POMO).map((m) => `<button style="flex:1" class="${m === ps.mode ? 'on' : ''}" data-pm="${m}">${P().LABEL[m]}</button>`).join('')}</div>
            <div class="dial">${ctx.ring((1 - left / P().POMO[ps.mode]) * 100, 168, 7, P().color())}
              <div class="dial-in"><div class="big pm-big" style="font-size:40px">${ctx.fmt.duration(left)}</div><div class="muted small">${ps.done} session${ps.done > 1 ? 's' : ''} aujourd'hui</div></div></div>
            <div class="row" style="justify-content:center">
              <button class="icon-btn" data-act="preset" title="Réinitialiser">${Icons.get('reset', 17)}</button>
              <button class="btn primary" data-act="ptoggle" style="min-width:120px;background:${P().color()}">${ps.running ? 'Pause' : 'Démarrer'}</button>
              <button class="icon-btn" data-act="pskip" title="Passer">${Icons.get('skip', 17)}</button>
            </div>`;
        } else if (mode === 'timer') {
          const t = st.timer, l = tLeft();
          body = `
            <div class="dial">${ctx.ring(t.total ? (1 - l / t.total) * 100 : 0, 168, 7, 'var(--accent)')}
              <div class="dial-in"><div class="big tm-big" style="font-size:40px">${ctx.fmt.clock(l)}</div><div class="muted small">sur ${ctx.fmt.clock(t.total)}</div></div></div>
            <div class="chips" style="justify-content:center">${PRESETS.map((m) => `<button class="chip ${t.total === m * 60 ? 'on' : ''}" data-min="${m}">${m < 60 ? m + ' min' : '1 h'}</button>`).join('')}</div>
            <form class="row tm-custom"><input class="input" name="m" type="number" min="1" max="600" placeholder="Durée personnalisée (min)"><button class="btn">Régler</button></form>
            <div class="row" style="justify-content:center;margin-top:14px">
              <button class="icon-btn" data-act="reset" title="Réinitialiser">${Icons.get('reset', 17)}</button>
              <button class="btn primary" data-act="toggle" style="min-width:120px">${t.running ? 'Pause' : l > 0 && l < t.total ? 'Reprendre' : 'Démarrer'}</button>
              <button class="btn" data-act="plus1">+1 min</button>
            </div>`;
        } else {
          const s = st.sw;
          body = `
            <div class="sw-big big">${swFmt(swElapsed())}</div>
            <div class="row" style="justify-content:center;gap:8px">
              <button class="btn" data-act="lap" ${s.running ? '' : 'disabled'} style="min-width:84px">Tour</button>
              <button class="btn primary" data-act="sw" style="min-width:110px">${s.running ? 'Pause' : s.acc ? 'Reprendre' : 'Démarrer'}</button>
              <button class="btn" data-act="swreset" style="min-width:84px">Effacer</button>
            </div>
            ${s.laps.length ? `<div class="laps" data-keep-scroll>${s.laps.map((ms, i) => `<div class="row" style="justify-content:space-between"><span class="muted">Tour ${s.laps.length - i}</span><span class="muted">+${ctx.fmt.clock((ms - (s.laps[i + 1] || 0)) / 1000)}</span><b class="num">${swFmt(ms)}</b></div>`).join('')}</div>` : ''}`;
        }
        const ico = { focus: 'timer', timer: 'timer', sw: 'stopwatch' }[mode];
        p.innerHTML = ctx.ui.head(Icons.get(ico, 17), MODES.find(([m]) => m === mode)[1]) + `
          <div class="pad"><div class="seg tm-modes" style="display:flex">${MODES.map(([m, l]) => `<button style="flex:1" data-mode="${m}" class="${m === mode ? 'on' : ''}">${l}</button>`).join('')}</div>
          ${body}</div>`;
        p.querySelectorAll('[data-mode]').forEach((b) => (b.onclick = () => { setMode(b.dataset.mode); draw(); }));
        const on = (sel, fn) => { const n = p.querySelector(sel); if (n) n.onclick = () => { fn(); draw(); AY.bus.emit('timer'); AY.bus.emit('pomo'); }; };
        on('[data-act=toggle]', T.toggle);
        on('[data-act=reset]', () => T.set(st.timer.total));
        on('[data-act=plus1]', () => T.add(60));
        on('[data-act=sw]', SW.toggle);
        on('[data-act=lap]', SW.lap);
        on('[data-act=swreset]', SW.reset);
        on('[data-act=ptoggle]', () => P().toggle());
        on('[data-act=preset]', () => P().reset());
        on('[data-act=pskip]', () => P().skip());
        p.querySelectorAll('[data-pm]').forEach((b) => (b.onclick = () => { P().setMode(b.dataset.pm); draw(); AY.bus.emit('pomo'); }));
        p.querySelectorAll('[data-min]').forEach((b) => (b.onclick = () => { T.set(+b.dataset.min * 60); T.toggle(); draw(); }));
        const f = p.querySelector('.tm-custom');
        if (f) f.onsubmit = (e) => { e.preventDefault(); const m = +f.m.value; if (m > 0) { T.set(Math.round(m * 60)); T.toggle(); draw(); } };
      };
      draw();
      // compteurs mis à jour sans reconstruire le panneau
      let sig = '';
      const iv = setInterval(() => {
        const now = JSON.stringify([st.mode, st.timer.running, P() && P().state.mode, P() && P().state.running]);
        if (sig && now !== sig) { sig = now; return draw(); }
        sig = now;
        if (st.mode === 'timer') {
          const n = p.querySelector('.tm-big'); if (!n) return;
          const l = tLeft(); n.textContent = AY.fmt.clock(l);
          if (st.timer.total) ctx.updateRing(p.querySelector('.dial svg'), (1 - l / st.timer.total) * 100);
        } else if (st.mode === 'focus' && P()) {
          const n = p.querySelector('.pm-big'); if (!n) return;
          const l = P().remaining(); n.textContent = AY.fmt.duration(l);
          ctx.updateRing(p.querySelector('.dial svg'), (1 - l / P().POMO[P().state.mode]) * 100);
        } else { const n = p.querySelector('.sw-big'); if (n) n.innerHTML = swFmt(swElapsed()); }
      }, 50);
      return () => clearInterval(iv);
    },
  });

  const css = document.createElement('style');
  css.textContent = `
    /* cadran pomodoro / minuteur */
    .dial { display: grid; place-items: center; margin: 16px 0; position: relative; }
    .dial-in { position: absolute; text-align: center; }
    .w-timer { width: calc(138 * var(--u)); gap: 5px; padding-right: 4px !important; }
    .tm-l { display: flex; align-items: baseline; gap: 5px; font-size: 11px; line-height: 1.15; }
    .tm-l b { color: var(--tm-c); font-weight: 700; }
    .tm-k { color: var(--fg2); font-size: 10.5px; font-weight: 600; }
    .w-timer .t-play { background: var(--tm-c); width: calc(var(--item-h) - 8px); height: calc(var(--item-h) - 8px); }
    .tm-skip { width: calc(var(--item-h) - 14px); height: calc(var(--item-h) - 14px); border-radius: 50%; background: var(--hover); color: var(--fg); display: grid; place-items: center; flex: none; margin-left: auto; visibility: hidden; transition: background .15s; }
    .tm-skip.on { visibility: visible; }
    .tm-skip:hover { background: var(--tile-hover); }
    .w-timer .t-play { margin-left: 0; }
    .w-timer.running { box-shadow: inset 0 0 0 1.5px var(--tm-c); }
    .w-timer.done .t-val { color: var(--warn); font-size: 12.5px; }
    .tm-modes { margin-bottom: 4px; }
    .tm-custom { margin-top: 10px; gap: 6px; }
    .sw-big { font-size: 46px; text-align: center; margin: 26px 0 22px; }
    .sw-big small, .laps small { font-size: .55em; color: var(--fg2); }
    .laps { margin-top: 14px; max-height: 150px; overflow: auto; display: flex; flex-direction: column; gap: 6px; font-variant-numeric: tabular-nums; border-top: 1px solid var(--sep); padding-top: 10px; }
  `;
  document.head.appendChild(css);
})();
