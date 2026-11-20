// Widgets productivité : Pomodoro, Todos, Notes
(() => {
  // ---------------- Pomodoro ----------------
  const POMO = { work: 25 * 60, short: 5 * 60, long: 15 * 60 };
  const LABEL = { work: 'Focus', short: 'Pause courte', long: 'Pause longue' };
  const TAB = { work: 'Focus', short: 'Pause', long: 'Longue pause' };
  const pomo = AY.store.get('pomo', { mode: 'work', left: POMO.work, running: false, endAt: 0, done: 0 });
  const remaining = () => (pomo.running ? Math.max(0, (pomo.endAt - Date.now()) / 1000) : pomo.left);
  const savePomo = () => AY.store.set('pomo', pomo);

  function beep() {
    try {
      const ac = new AudioContext();
      [0, 0.25, 0.5].forEach((t) => {
        const o = ac.createOscillator(), g = ac.createGain();
        o.frequency.value = 880; o.connect(g); g.connect(ac.destination);
        g.gain.setValueAtTime(0.0001, ac.currentTime + t);
        g.gain.exponentialRampToValueAtTime(0.25, ac.currentTime + t + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + t + 0.2);
        o.start(ac.currentTime + t); o.stop(ac.currentTime + t + 0.22);
      });
    } catch {}
  }
  function setMode(m) { pomo.mode = m; pomo.left = POMO[m]; pomo.running = false; savePomo(); }
  function toggle() {
    if (pomo.running) { pomo.left = remaining(); pomo.running = false; }
    else { pomo.endAt = Date.now() + pomo.left * 1000; pomo.running = true; }
    savePomo();
  }
  function tick() {
    if (pomo.running && remaining() <= 0) {
      beep();
      new Notification('AyBar · Pomodoro', { body: pomo.mode === 'work' ? 'Bravo ! Place à une pause.' : 'Pause terminée, on reprend.' });
      if (pomo.mode === 'work') { pomo.done++; setMode(pomo.done % 4 === 0 ? 'long' : 'short'); }
      else setMode('work');
    }
    AY.bus.emit('pomo');
  }
  setInterval(tick, 1000);

  AY.register({
    id: 'pomodoro', name: 'Pomodoro', category: 'Productivité', panelWidth: 290,
    render(el, ctx) {
      const draw = () => {
        const left = remaining(); const pct = (1 - left / POMO[pomo.mode]) * 100;
        const color = pomo.mode === 'work' ? 'var(--bad)' : 'var(--good)';
        el.innerHTML = `<div class="ring-wrap">${ctx.ring(pct, 26, 3, color)}${Icons.get(pomo.running ? 'pause' : 'timer', 11)}</div>` +
          (pomo.running || left < POMO[pomo.mode] ? `<span class="val">${ctx.fmt.duration(left)}</span>` : '');
        el.dataset.tip = `${LABEL[pomo.mode]} · ${ctx.fmt.duration(left)}`;
      };
      draw();
      return ctx.bus.on('pomo', () => { draw(); ctx.refreshPanel(); });
    },
    panel(p, ctx) {
      const left = remaining(); const pct = (1 - left / POMO[pomo.mode]) * 100;
      p.innerHTML = `
        <div class="p-head"><div class="p-title">Pomodoro</div><span class="p-sub">${pomo.done} session${pomo.done > 1 ? 's' : ''} aujourd'hui</span></div>
        <div class="seg" style="width:100%;display:flex">${Object.keys(POMO).map((m) => `<button style="flex:1" class="${m === pomo.mode ? 'on' : ''}" data-m="${m}">${TAB[m]}</button>`).join('')}</div>
        <div style="display:grid;place-items:center;margin:18px 0;position:relative">
          ${ctx.ring(pct, 170, 8, pomo.mode === 'work' ? 'var(--bad)' : 'var(--good)')}
          <div style="position:absolute;text-align:center"><div class="big" style="font-size:38px">${ctx.fmt.duration(left)}</div><div class="muted">${LABEL[pomo.mode]}</div></div>
        </div>
        <div class="row" style="justify-content:center">
          <button class="icon-btn" data-act="reset" title="Réinitialiser">${Icons.get('reset', 18)}</button>
          <button class="btn primary" data-act="toggle" style="min-width:120px">${pomo.running ? 'Pause' : 'Démarrer'}</button>
          <button class="icon-btn" data-act="skip" title="Passer">${Icons.get('chevR', 18)}</button>
        </div>`;
      p.querySelectorAll('[data-m]').forEach((b) => (b.onclick = () => { setMode(b.dataset.m); tick(); }));
      p.querySelector('[data-act=toggle]').onclick = () => { toggle(); tick(); };
      p.querySelector('[data-act=reset]').onclick = () => { setMode(pomo.mode); tick(); };
      p.querySelector('[data-act=skip]').onclick = () => { pomo.endAt = Date.now(); pomo.running = true; tick(); };
    },
  });

  // ---------------- Todos ----------------
  AY.register({
    id: 'todos', name: 'Todos', category: 'Productivité', panelWidth: 320,
    render(el, ctx) {
      const draw = () => {
        const todos = ctx.store.get('todos', []);
        const left = todos.filter((t) => !t.done).length;
        el.innerHTML = `${Icons.get('checksq', 19)}${left ? `<span class="val">${left}</span>` : ''}`;
        el.dataset.tip = left ? `${left} tâche${left > 1 ? 's' : ''} à faire` : 'Todos';
      };
      draw();
      return ctx.bus.on('store:todos', draw);
    },
    panel(p, ctx) {
      const todos = () => ctx.store.get('todos', []);
      const save = (t) => ctx.store.set('todos', t);
      p.innerHTML = `
        <div class="p-head"><div class="p-title">Todos</div><button class="btn" data-act="clear" style="font-size:12px">Effacer terminées</button></div>
        <form class="row" style="margin-bottom:8px"><input class="input" placeholder="Ajouter une tâche…" maxlength="200"><button class="icon-btn" type="submit">${Icons.get('plus', 18)}</button></form>
        <div class="todo-list"></div>`;
      const list = p.querySelector('.todo-list');
      const input = p.querySelector('input');
      const draw = () => {
        const t = todos();
        list.innerHTML = t.length ? '' : '<p class="muted" style="text-align:center;margin:18px 0">Rien à faire. Profite !</p>';
        t.forEach((todo, i) => {
          const row = ctx.h(`<div class="list-item todo ${todo.done ? 'done' : ''}">
            <button class="chk">${todo.done ? Icons.get('check', 13) : ''}</button>
            <span style="flex:1;word-break:break-word">${ctx.esc(todo.text)}</span>
            <button class="icon-btn del">${Icons.get('x', 14)}</button></div>`);
          row.querySelector('.chk').onclick = () => { const a = todos(); a[i].done = !a[i].done; save(a); draw(); };
          row.querySelector('.del').onclick = () => { const a = todos(); a.splice(i, 1); save(a); draw(); };
          list.appendChild(row);
        });
      };
      p.querySelector('form').onsubmit = (e) => {
        e.preventDefault();
        const text = input.value.trim(); if (!text) return;
        save([...todos(), { text, done: false, at: Date.now() }]); input.value = ''; draw();
      };
      p.querySelector('[data-act=clear]').onclick = () => { save(todos().filter((t) => !t.done)); draw(); };
      draw();
      setTimeout(() => input.focus(), 80);
    },
  });

  // ---------------- Notes ----------------
  AY.register({
    id: 'notes', name: 'Notes', category: 'Productivité', panelWidth: 340, tip: 'Notes',
    render(el) { el.innerHTML = Icons.get('note', 19); },
    panel(p, ctx) {
      p.innerHTML = `
        <div class="p-head"><div class="p-title">Notes</div><span class="p-sub saved"></span></div>
        <textarea class="input" rows="12" placeholder="Écris ce qui te passe par la tête…"></textarea>`;
      const ta = p.querySelector('textarea');
      const status = p.querySelector('.saved');
      ta.value = ctx.store.get('notes', '');
      let t;
      ta.oninput = () => { clearTimeout(t); status.textContent = '…'; t = setTimeout(() => { ctx.store.set('notes', ta.value); status.textContent = 'Enregistré'; }, 400); };
      setTimeout(() => { ta.focus(); ta.selectionStart = ta.selectionEnd = ta.value.length; }, 80);
      return () => { clearTimeout(t); ctx.store.set('notes', ta.value); };
    },
  });

  const css = document.createElement('style');
  css.textContent = `
    .todo .chk { width: 18px; height: 18px; border-radius: 6px; border: 1.6px solid var(--fg2); display: grid; place-items: center; flex: none; }
    .todo.done .chk { background: var(--accent); border-color: var(--accent); color: #fff; }
    .todo.done span { text-decoration: line-through; color: var(--fg2); }
    .todo .del { opacity: 0; width: 24px; height: 24px; }
    .todo:hover .del { opacity: 1; }
  `;
  document.head.appendChild(css);
})();
