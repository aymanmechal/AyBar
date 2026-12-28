// Widget En ce moment : une seule tuile qui montre ce qui compte maintenant (alarme, volume qui change, minuteur, événement
// proche, musique, tâche en retard, sinon le jour). L'ordre est décidé par js/now-engine.js. Molette : passer à la suite.
// Son panneau réunit musique, minuteur, prochain événement et tâches. Aucun sondage à lui : il écoute les autres widgets.
(() => {
  const { fmt, sys, esc } = AY;
  const engine = window.AyNow;
  const M = AY.mediaNow, T = AY.timerNow, A = AY.timerAlarm;
  const today = () => fmt.cap(new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }));
  const late = () => AY.Todos.all().filter(AY.Todos.overdue).length;

  // prochain événement : relu quand l'agenda change ou à chaque minute (le calcul parcourt les calendriers)
  let next = null;
  const readNext = () => { const n = AY.agendaNext(); next = n && { ...n, at: Date.now() + n.soon }; };
  const nextNow = () => next && { ...next, soon: next.at - Date.now() };
  // volume : montré 2 s après un changement (pas au premier relevé ni en changeant de sortie audio)
  let vol = null, volWas = null;
  AY.bus.on('sys', (st) => {
    const a = st.audio && st.audio.out; if (!a) return;
    const now = { id: a.id, key: Math.round(a.vol * 100) + (a.mute ? 'x' : '') };
    if (volWas && volWas.id === now.id && volWas.key !== now.key) vol = { until: Date.now() + 2000 };
    volWas = now;
  });

  // ce que la tuile montre pour chaque sujet : { icon | art, title, sub, right, fill (0 à 1), color, act (bouton), actIcon, actLabel }
  const VIEW = {
    ring() { const r = A.ring(), on = A.ringing(); return { icon: 'bell', title: r.title.split(' · ')[0], sub: on ? 'Ça sonne' : 'Reportée', color: 'var(--warn)', act: () => A.stop(), actIcon: 'stop', actLabel: 'Arrêter' }; },
    vol() { const a = sys.status.audio.out; return { art: sys.volIcon(a, 17), title: a.mute ? 'Son coupé' : 'Volume', sub: sys.devName(a.name), right: Math.round(a.vol * 100) + '\u202f%', fill: a.mute ? 0 : a.vol }; },
    timer() {
      const t = T.get();
      return { icon: 'timer', title: t.label, sub: t.running ? 'Fini à ' + fmt.time(Date.now() + t.left * 1000) : 'En pause', right: fmt.clock(t.left), fill: t.left / Math.max(1, t.total), color: t.color,
        act: () => T.toggle(), actIcon: t.running ? 'pauseFill' : 'playFill', actLabel: t.running ? 'Pause' : 'Reprendre' };
    },
    next() { const n = nextNow(); return { icon: 'calendar', title: n.title, sub: n.when, color: n.color }; },
    media() {
      const m = M.get();
      return { art: M.art(m, 16), title: m.title || 'Lecture', sub: m.artist || M.app(m.app), fill: m.dur > 1 ? M.pos(m) / m.dur : null, playing: true,
        act: () => M.act('toggle'), actIcon: 'pauseFill', actLabel: 'Pause' };
    },
    late() { const n = late(); return { icon: 'checksq', title: `${n} tâche${n > 1 ? 's' : ''} en retard`, sub: 'Clic pour les voir', color: 'var(--bad)' }; },
    idle() { const h = new Date().getHours(); return { icon: h >= 7 && h < 20 ? 'sun' : 'moon', title: fmt.greet(), sub: today() }; },
  };
  const rank = () => engine.rank({ ring: A.ring(), vol, timer: T.get(), next: nextNow(), media: M.get(), late: late() }, Date.now());

  AY.register({
    id: 'now', icon: 'sparkles', name: 'En ce moment', category: 'Productivité', tile: true, panelWidth: 330,
    render(el, ctx) {
      el.innerHTML = `<i class="nw-fill"></i><i class="nw-dots"></i><span class="nw-ic"></span><span class="nw-t"><b class="ellipsis"></b><span class="ellipsis"></span></span>
        <span class="nw-r num"></span><button class="nw-b"></button>`;
      const q = (s) => el.querySelector(s), btn = q('.nw-b');
      let kind = '', shown = '', act = null, volT = 0, top = '';
      let pick = { kind: '', until: 0 }; // sujet choisi à la molette, gardé 30 s ou jusqu'à ce que le sujet principal change
      btn.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); if (act) act(); draw(); });
      el.addEventListener('wheel', (e) => {
        const l = rank().filter((k) => k !== 'vol');
        if (l.length < 2) return;
        pick = { kind: l[(Math.max(0, l.indexOf(kind)) + (e.deltaY > 0 ? 1 : l.length - 1)) % l.length], until: Date.now() + 30e3 };
        draw();
      }, { passive: true });
      const draw = () => {
        const l = rank(), main = l.find((x) => x !== 'vol');
        if (main !== top) { top = main; pick.until = 0; }
        const k = l[0] !== 'ring' && l[0] !== 'vol' && Date.now() < pick.until && l.includes(pick.kind) ? pick.kind : l[0];
        const v = VIEW[k]();
        if (k === 'vol') { clearTimeout(volT); volT = setTimeout(draw, Math.max(50, vol.until - Date.now() + 20)); }
        act = v.act;
        const subject = k + (k === 'media' || k === 'next' ? v.title : '');
        if (subject !== shown) { // nouveau sujet : le contenu arrive en glissant (pas au premier affichage)
          if (shown) { el.classList.remove('nw-in'); void el.offsetWidth; el.classList.add('nw-in'); }
          shown = subject; kind = k;
        }
        el.dataset.now = k;
        el.style.setProperty('--nw-c', v.color || 'var(--accent)');
        ctx.set(q('.nw-ic'), v.art || Icons.get(v.icon, 17));
        q('.nw-t b').textContent = v.title; q('.nw-t span').textContent = v.sub;
        q('.nw-r').textContent = v.right || '';
        // au centième : la barre n'est pas redessinée pour un quart de pixel
        el.style.setProperty('--nw-p', v.fill == null ? '0' : fmt2(v.fill));
        btn.hidden = !v.act;
        if (v.act) { ctx.set(btn, Icons.get(v.actIcon, 13)); btn.setAttribute('aria-label', v.actLabel); }
        const others = l.filter((x) => x !== 'idle' && x !== 'vol' && x !== k).length;
        el.dataset.tip = [v.title, v.sub, v.right].filter(Boolean).join(' · ') + (others ? `  (molette : ${others} autre${others > 1 ? 's' : ''})` : '');
        ctx.mini(el, k === 'timer' || k === 'vol' ? { pct: v.fill * 100, text: v.right.replace('\u202f%', ''), color: v.color } : { icon: v.icon || (k === 'media' ? 'music' : 'vol2') });
      };
      const fmt2 = (x) => AY.clamp(x).toFixed(2);
      const onNext = () => { readNext(); draw(); };
      readNext(); draw();
      const stops = [sys.use(), M.use(), ...['timer', 'pomo', 'sys', 'media', 'store:todos'].map((e) => ctx.bus.on(e, draw)),
        ...['agenda:tick', 'calendar', 'store:events', 'config'].map((e) => ctx.bus.on(e, onNext))];
      return () => { clearTimeout(volT); stops.forEach((f) => f()); };
    },

    panel(p, ctx) {
      p.innerHTML = `${ctx.ui.head(Icons.get('sparkles', 16), fmt.greet(), today())}<div class="nw-p">
        <div class="nw-card nw-md"><button class="nw-art" title="Afficher la fenêtre qui joue"></button><div class="nw-t"><b class="ellipsis"></b><span class="ellipsis"></span></div>
          <button class="icon-btn" data-m="prev" title="Précédent">${Icons.get('skipBack', 16)}</button><button class="icon-btn nw-play" data-m="toggle"></button><button class="icon-btn" data-m="next" title="Suivant">${Icons.get('skip', 16)}</button></div>
        <div class="nw-card nw-tm"></div>
        <button class="nw-card nw-nx"></button>
        <div class="nw-td"><div class="nw-list"></div>
          <form><input class="input" name="t" maxlength="200" autocomplete="off" placeholder="Ajouter : Dentiste demain 15h" aria-label="Nouvelle tâche"><small class="muted"></small></form></div></div>`;
      const q = (s) => p.querySelector(s), input = q('input');
      const drawMedia = () => {
        const m = M.get();
        q('.nw-md').hidden = !m;
        if (!m) return;
        ctx.set(q('.nw-art'), M.art(m, 20));
        q('.nw-md b').textContent = m.title || 'Lecture'; q('.nw-md .nw-t span').textContent = [m.artist, M.app(m.app)].filter(Boolean).join(' · ');
        ctx.set(q('.nw-play'), Icons.get(m.playing ? 'pauseFill' : 'playFill', 18)); q('.nw-play').title = m.playing ? 'Pause' : 'Lecture';
        q('[data-m=prev]').disabled = !m.canPrev; q('[data-m=next]').disabled = !m.canNext;
      };
      const drawTimer = () => {
        const t = T.get();
        ctx.set(q('.nw-tm'), t
          ? `${Icons.get('timer', 18)}<div class="nw-t"><b class="num nw-left"></b><span>${esc(t.label)}${t.running ? '' : ' · en pause'}</span></div>
             <button class="btn small" data-t="toggle">${t.running ? 'Pause' : 'Reprendre'}</button><button class="btn small" data-t="stop">Arrêter</button>`
          : `${Icons.get('timer', 18)}<div class="nw-t"><b>Minuteur</b></div>${[5, 10, 25].map((n) => `<button class="btn small" data-t="${n}">${n} min</button>`).join('')}`);
        if (t) q('.nw-left').textContent = fmt.clock(t.left);
      };
      const drawNext = () => {
        readNext();
        ctx.set(q('.nw-nx'), next ? `<i style="background:${esc(next.color)}"></i><span class="nw-t"><b class="ellipsis">${esc(next.title)}</b><span>${esc(next.when)}</span></span>`
          : `${Icons.get('calendar', 18)}<span class="nw-t"><b>Rien de prévu</b><span>Ouvrir l'agenda</span></span>`);
      };
      const when = (t) => { // le jour, sauf pour aujourd'hui, puis l'heure
        const d = !t.due || t.due === fmt.dayKey(Date.now()) ? '' : t.due === fmt.dayKey(Date.now() + 864e5) ? 'demain' : fmt.fromKey(t.due).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
        return [d, t.time].filter(Boolean).join(' ');
      };
      const drawTodos = () => {
        const l = AY.Todos.sorted(AY.Todos.all().filter((t) => !t.done)), more = l.length - 3;
        ctx.set(q('.nw-list'), (l.slice(0, 3).map((t) => `<div class="nw-row"><button class="check" data-id="${esc(t.id)}" aria-label="Terminer : ${esc(t.text)}"></button>
            <span class="ellipsis">${esc(t.text)}</span>${AY.Todos.overdue(t) ? '<small class="nw-late">en retard</small>' : `<small class="muted num">${esc(when(t))}</small>`}</div>`).join('')
          || '<p class="muted small">Aucune tâche à faire</p>') + (more > 0 ? `<p class="muted small">et ${more} autre${more > 1 ? 's' : ''}</p>` : ''));
      };
      p.addEventListener('click', onClick);
      function onClick(e) {
        const b = e.target.closest('[data-m], [data-t], [data-id], .nw-art, .nw-nx'); if (!b) return;
        const m = M.get();
        if (b.dataset.m) M.act(b.dataset.m);
        else if (b.dataset.id) { b.classList.add('on'); b.innerHTML = Icons.get('check', 11); setTimeout(() => AY.Todos.update(b.dataset.id, { done: true, doneAt: Date.now() }), 300); }
        else if (b.dataset.t) { if (b.dataset.t === 'toggle') T.toggle(); else if (b.dataset.t === 'stop') T.stop(); else T.start(+b.dataset.t); drawTimer(); }
        else if (b.matches('.nw-nx')) AY.calendarOpen();
        else if (m && m.hwnd) window.ay.raiseWindow(m.hwnd);
      }
      // la date comprise s'affiche pendant la frappe
      const read = () => engine.quick(input.value, Date.now());
      const day = (k) => (k === fmt.dayKey(Date.now()) ? "Aujourd'hui" : fmt.cap(fmt.fromKey(k).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })));
      const hint = () => { const r = read(); q('form small').textContent = r.due ? `${day(r.due)}${r.time ? ` à ${r.time}, avec un rappel` : ''}` : ''; };
      input.addEventListener('input', hint);
      q('form').addEventListener('submit', (e) => {
        e.preventDefault();
        if (!input.value.trim()) return;
        AY.Todos.add(read());
        input.value = ''; hint();
      });
      drawMedia(); drawTimer(); drawNext(); drawTodos();
      const offs = [ctx.bus.on('media', drawMedia), ctx.bus.on('timer', drawTimer), ctx.bus.on('store:todos', drawTodos),
        ...['agenda:tick', 'calendar', 'store:events'].map((e) => ctx.bus.on(e, drawNext))];
      return () => { offs.forEach((f) => f()); p.removeEventListener('click', onClick); };
    },
  });

  const css = document.createElement('style');
  css.textContent = `
    .w-now { width: calc(188 * var(--u)); padding-left: 6px !important; gap: 8px !important; }
    .w-now > * { position: relative; }
    /* avancement (minuteur, morceau, volume) : la tuile se remplit */
    .w-now > .nw-fill { position: absolute; inset: 0; background: color-mix(in srgb, var(--nw-c) 17%, transparent); transform-origin: left; transform: scaleX(var(--nw-p, 0)); }
    .w-now[data-now="vol"] > .nw-fill { transition: transform .14s var(--ease); }
    /* trame de points qui s'éteint autour de l'icône */
    .w-now > .nw-dots { position: absolute; inset: 0; background: radial-gradient(circle, var(--nw-c) .8px, transparent 1.1px) 0 0 / 6px 6px; opacity: .5;
      -webkit-mask: radial-gradient(circle 52px at 20px 50%, #000, transparent); mask: radial-gradient(circle 52px at 20px 50%, #000, transparent); }
    .nw-ic { width: calc(var(--item-h) - 12px); height: calc(var(--item-h) - 12px); flex: none; border-radius: calc(var(--tile-r) - 4px); display: grid; place-items: center; overflow: hidden; }
    .nw-ic > *, .nw-art > * { grid-area: 1 / 1; }
    .w-now[data-now="media"] .nw-ic, .nw-art { background: var(--hover); }
    .nw-ic img, .nw-art img { width: 100%; height: 100%; object-fit: cover; }
    .nw-ic .md-ico, .nw-art .md-ico { width: 72%; height: 72%; object-fit: contain; }
    .nw-ic .md-blur, .nw-art .md-blur { filter: blur(8px) saturate(1.6) brightness(.75); transform: scale(2.2); }
    .nw-t { flex: 1; min-width: 0; display: flex; flex-direction: column; line-height: 1.2; text-align: left; }
    .w-now .nw-t b { font-size: 11.5px; } .w-now .nw-t span { font-size: 10.5px; color: var(--fg2); }
    .nw-r { font-size: 13.5px; font-weight: 700; font-variant-numeric: tabular-nums; } .nw-r:empty { display: none; }
    .nw-b { width: 24px; height: 24px; border-radius: 50%; background: var(--hover); display: grid; place-items: center; flex: none; }
    .nw-b[hidden] { display: none; } .nw-b:hover { background: var(--tile-hover); }
    .w-now.nw-in > :is(.nw-ic, .nw-t, .nw-r) { animation: nw-in .32s var(--ease) both; }
    @keyframes nw-in { from { opacity: 0; transform: translateY(9px); } }
    /* panneau */
    .nw-p { padding: 2px 14px 14px; display: flex; flex-direction: column; gap: 8px; }
    .nw-card { display: flex; align-items: center; gap: 10px; min-height: 52px; padding: 8px 10px; border-radius: 12px; background: var(--row); color: var(--fg); width: 100%; }
    .nw-card[hidden] { display: none; }
    .nw-card > svg { flex: none; color: var(--fg2); }
    .nw-card .nw-t b { font-size: 13px; } .nw-card .nw-t span { font-size: 11.5px; color: var(--fg2); }
    .nw-card .nw-left { font-size: 19px; }
    .nw-md .icon-btn:disabled { opacity: .35; } .nw-md { gap: 6px; }
    .nw-art { width: 42px; height: 42px; margin-right: 4px; border-radius: 8px; overflow: hidden; display: grid; place-items: center; flex: none; }
    .nw-nx { transition: background .12s; } .nw-nx:hover { background: var(--hover); }
    .nw-nx > i { width: 4px; height: 30px; border-radius: 2px; flex: none; }
    .nw-td { padding: 6px 2px 0; } .nw-td p { margin: 4px 0; }
    .nw-row { display: flex; align-items: center; gap: 10px; min-height: 32px; font-size: 13px; } .nw-row .ellipsis { flex: 1; min-width: 0; }
    .nw-late { color: var(--bad); font-weight: 600; }
    .nw-td form { margin-top: 8px; } .nw-td .input { width: 100%; } .nw-td form small { display: block; min-height: 16px; margin-top: 4px; font-size: 11.5px; }
  `;
  document.head.appendChild(css);
})();
