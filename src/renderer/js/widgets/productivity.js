// Widgets productivité : Todos, Pomodoro, Notes
(() => {
  const { fmt } = AY;

  // =============== Todos ===============
  // { id, text, done, at, due: 'YYYY-MM-DD' | null, time: 'HH:MM' | '', prio: 0..2, doneAt }
  const PRIO = ['', 'var(--warn)', 'var(--bad)'];
  const PRIO_LABEL = ['Normale', 'Haute', 'Urgente'];
  const Todos = AY.Todos = {
    all() {
      const list = AY.store.get('todos', []);
      let fixed = false;
      for (const t of list) if (!t.id) { t.id = AY.uid(); fixed = true; }
      if (fixed) AY.store.set('todos', list);
      return list;
    },
    save(list) { AY.store.set('todos', list); },
    update(id, patch) { const l = Todos.all(); const t = l.find((x) => x.id === id); if (t) Object.assign(t, patch); Todos.save(l); },
    remove(id) { Todos.save(Todos.all().filter((x) => x.id !== id)); },
    add(t) { Todos.save([...Todos.all(), { id: AY.uid(), done: false, at: Date.now(), due: null, time: '', prio: 0, ...t }]); },
    dueTs(t) { if (!t.due) return null; const d = fmt.fromKey(t.due); if (t.time) { const [h, m] = t.time.split(':'); d.setHours(+h, +m); } else d.setHours(23, 59); return d.getTime(); },
    overdue(t) { const ts = Todos.dueTs(t); return !t.done && ts != null && ts < Date.now(); },
    sorted(list) {
      const key = (t) => [t.done ? 1 : 0, Todos.overdue(t) ? 0 : 1, -(t.prio || 0), Todos.dueTs(t) ?? Infinity, t.at];
      return list.slice().sort((a, b) => { const x = key(a), y = key(b); for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i] < y[i] ? -1 : 1; return 0; });
    },
  };

  // Rappel à l'heure d'échéance (continue pendant la veille)
  AY.alarm(() => {
    if (AY.secondary) return; // le dock principal s'en charge (sinon un écran marque « rappelé » sans notifier)
    const l = Todos.all(); let ch = false;
    for (const t of l) {
      if (t.done || !t.due || !t.time || t.notified) continue;
      if (Todos.dueTs(t) <= Date.now()) { t.notified = true; ch = true; AY.notify('AyBar · Rappel', t.text); }
    }
    if (ch) Todos.save(l);
  }, 30e3);

  function dueLabel(t) {
    if (!t.due) return '';
    const today = fmt.dayKey(Date.now());
    const tomorrow = fmt.dayKey(Date.now() + 86400e3);
    let s = t.due === today ? "Aujourd'hui" : t.due === tomorrow ? 'Demain'
      : fmt.fromKey(t.due).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' }).replace('.', '');
    if (t.time) s += ' · ' + t.time;
    return s;
  }

  AY.register({
    id: 'todos', name: 'Tâches', category: 'Productivité', panelWidth: 360, tile: true,
    render(el, ctx) {
      // Anneau (tâches faites aujourd'hui / total) + prochaine tâche cochable
      el.innerHTML = `<div class="ring-wrap">${ctx.ring(0, 28, 3)}<div class="ring-in"><b class="num td-n" style="font-size:12px">0</b></div></div>
        <button class="check td-chk" aria-label="Terminer"></button><span class="td-text ellipsis"></span>`;
      const svg = el.querySelector('svg.ring'), n = el.querySelector('.td-n'), chk = el.querySelector('.td-chk'), txt = el.querySelector('.td-text');
      let first = null;
      chk.addEventListener('click', (e) => {
        e.preventDefault(); e.stopPropagation();
        if (!first) return;
        chk.classList.add('on'); chk.innerHTML = Icons.get('check', 11);
        setTimeout(() => Todos.update(first.id, { done: true, doneAt: Date.now() }), 380);
      });
      const draw = () => {
        const all = Todos.all();
        const open = Todos.sorted(all.filter((t) => !t.done));
        const doneToday = all.filter((t) => t.done && t.doneAt && fmt.dayKey(t.doneAt) === fmt.dayKey(Date.now())).length;
        const late = open.filter(Todos.overdue).length;
        first = open[0] || null;
        n.textContent = open.length;
        ctx.updateRing(svg, open.length + doneToday ? (doneToday / (open.length + doneToday)) * 100 : 0, late ? 'var(--bad)' : 'var(--accent)');
        n.style.color = late ? 'var(--bad)' : '';
        chk.classList.remove('on'); chk.innerHTML = '';
        chk.style.display = first ? '' : 'none';
        txt.textContent = first ? first.text : 'Tâches';
        el.classList.toggle('empty', !first);
        el.dataset.tip = open.length ? `${open.length} à faire${late ? ` · ${late} en retard` : ''}` : 'Tâches';
      };
      draw();
      const t = setInterval(draw, 60e3);
      const off = ctx.bus.on('store:todos', draw);
      return () => { off(); clearInterval(t); };
    },
    panel(p, ctx) {
      let filter = ctx.store.get('todos.filter', 'all');
      let editing = null;
      const FILTERS = [['all', 'À faire'], ['today', "Aujourd'hui"], ['upcoming', 'Planifiées'], ['done', 'Terminées']];
      p.innerHTML = ctx.ui.head(Icons.get('checksq', 17), 'Tâches', '<span class="td-count"></span>') + `
        <form class="td-add">
          <input name="text" placeholder="Nouvelle tâche…" maxlength="200" autocomplete="off">
          <label class="td-opt" title="Échéance">${Icons.get('calendar', 14)}<input type="date" name="due"></label>
          <label class="td-opt" title="Heure">${Icons.get('clock', 14)}<input type="time" name="time"></label>
          <button type="button" class="td-opt prio" data-p="0" title="Priorité : Normale">${Icons.get('flag', 14)}</button>
          <button class="td-plus" title="Ajouter">${Icons.get('plus', 16)}</button>
        </form>
        <div class="seg td-filters">${FILTERS.map(([k, l]) => `<button data-f="${k}">${l}</button>`).join('')}</div>
        <div class="td-list" data-keep-scroll></div>
        <div class="pf"><span>Double-clic pour modifier</span><button class="btn small" data-act="clear">Effacer terminées</button></div>`;
      const list = p.querySelector('.td-list');
      const form = p.querySelector('.td-add');
      const prioBtn = form.querySelector('.prio');
      const setPrio = (v) => { prioBtn.dataset.p = v; prioBtn.title = 'Priorité : ' + PRIO_LABEL[v]; prioBtn.style.color = PRIO[v] || ''; prioBtn.innerHTML = Icons.get(v ? 'flagFill' : 'flag', 14); };
      prioBtn.onclick = () => setPrio((+prioBtn.dataset.p + 1) % 3);
      // les champs date/heure s'ouvrent au clic sur la pastille
      form.querySelectorAll('label.td-opt').forEach((l) => l.addEventListener('click', () => { try { l.querySelector('input').showPicker(); } catch {} }));
      const syncOpts = () => form.querySelectorAll('label.td-opt').forEach((l) => l.classList.toggle('set', !!l.querySelector('input').value));
      form.addEventListener('input', syncOpts);

      const visible = (t) => {
        const today = fmt.dayKey(Date.now());
        if (filter === 'done') return t.done;
        if (t.done) return false;
        if (filter === 'today') return t.due && t.due <= today;
        if (filter === 'upcoming') return !!t.due;
        return true;
      };

      const draw = () => {
        const all = Todos.all();
        const t = Todos.sorted(all.filter(visible));
        p.querySelector('.td-count').textContent = `${all.filter((x) => !x.done).length} à faire`;
        p.querySelector('[data-act=clear]').disabled = !all.some((x) => x.done);
        p.querySelectorAll('[data-f]').forEach((b) => b.classList.toggle('on', b.dataset.f === filter));
        list.innerHTML = t.length ? '' : `<div class="td-empty">${Icons.get('checksq', 26)}<span>${filter === 'done' ? 'Rien de coché pour l\'instant' : 'Tout est fait, profite'}</span></div>`;
        for (const todo of t) {
          if (editing === todo.id) {
            const row = ctx.h(`<form class="td-edit">
              <input class="input" name="text" maxlength="200" value="${ctx.esc(todo.text)}">
              <div class="row" style="gap:6px">
                <input class="input" type="date" name="due" value="${todo.due || ''}" style="flex:1.3">
                <input class="input" type="time" name="time" value="${todo.time || ''}" style="flex:1">
                <select class="input" name="prio" style="flex:1">${PRIO_LABEL.map((l, i) => `<option value="${i}" ${i === (todo.prio || 0) ? 'selected' : ''}>${l}</option>`).join('')}</select>
              </div>
              <div class="row" style="justify-content:flex-end;gap:6px"><button type="button" class="btn small" data-cancel>Annuler</button><button class="btn primary small">Enregistrer</button></div></form>`);
            row.onsubmit = (e) => {
              e.preventDefault();
              const f = new FormData(row);
              const text = String(f.get('text')).trim();
              editing = null;
              if (text) Todos.update(todo.id, { text, due: f.get('due') || null, time: f.get('due') ? f.get('time') || '' : '', prio: +f.get('prio'), notified: false });
              else draw();
            };
            row.querySelector('[data-cancel]').onclick = () => { editing = null; draw(); };
            row.onkeydown = (e) => { if (e.key === 'Escape') { e.stopPropagation(); editing = null; draw(); } };
            list.appendChild(row);
            setTimeout(() => row.querySelector('input').focus(), 0);
            continue;
          }
          const late = Todos.overdue(todo);
          const row = ctx.h(`<div class="td ${todo.done ? 'done' : ''}">
            <button class="check ${todo.done ? 'on' : ''}">${todo.done ? Icons.get('check', 11) : ''}</button>
            <div class="td-body"><span class="td-t">${ctx.esc(todo.text)}</span>
              ${todo.due || todo.prio ? `<span class="td-meta">${todo.due ? `<span class="${late ? 'late' : ''}">${Icons.get('calendar', 11)}${dueLabel(todo)}</span>` : ''}
              ${todo.prio ? `<span style="color:${PRIO[todo.prio]}">${Icons.get('flagFill', 11)}${PRIO_LABEL[todo.prio]}</span>` : ''}</span>` : ''}</div>
            <button class="icon-btn edit" title="Modifier">${Icons.get('edit', 13)}</button>
            <button class="icon-btn del" title="Supprimer">${Icons.get('trash', 13)}</button></div>`);
          const chk = row.querySelector('.check');
          chk.onclick = () => {
            if (!todo.done) { chk.classList.add('on'); chk.innerHTML = Icons.get('check', 11); row.classList.add('done'); }
            setTimeout(() => Todos.update(todo.id, { done: !todo.done, doneAt: Date.now() }), todo.done ? 0 : 300);
          };
          row.querySelector('.del').onclick = () => { const before = Todos.all(); Todos.remove(todo.id); AY.undo(p, 'Tâche supprimée', () => Todos.save(AY.undo.reinsert(Todos.all(), before, new Set([todo.id])))); };
          const edit = () => { editing = todo.id; draw(); };
          row.querySelector('.edit').onclick = edit;
          row.querySelector('.td-t').ondblclick = edit;
          list.appendChild(row);
        }
      };
      form.onsubmit = (e) => {
        e.preventDefault();
        const text = form.text.value.trim(); if (!text) return;
        const due = form.due.value || null;
        Todos.add({ text, due, time: due ? form.time.value || '' : '', prio: +prioBtn.dataset.p });
        form.reset(); setPrio(0); syncOpts();
        if (filter === 'done') { filter = 'all'; ctx.store.set('todos.filter', filter); }
      };
      p.querySelectorAll('[data-f]').forEach((b) => (b.onclick = () => { filter = b.dataset.f; ctx.store.set('todos.filter', filter); editing = null; draw(); }));
      p.querySelector('[data-act=clear]').onclick = () => { const before = Todos.all(), gone = new Set(before.filter((t) => t.done).map((t) => t.id));
        if (!gone.size) return;
        Todos.save(before.filter((t) => !t.done)); AY.undo(p, 'Tâches terminées effacées', () => Todos.save(AY.undo.reinsert(Todos.all(), before, gone))); };
      draw();
      const off = ctx.bus.on('store:todos', () => { if (!editing) draw(); });
      setTimeout(() => form.text.focus(), 60);
      return off;
    },
  });

  // =============== Pomodoro ===============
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
    const today = fmt.dayKey(Date.now());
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

  // Le Pomodoro s'affiche dans la tuile Minuteur (timer.js) : Focus / Minuteur / Chrono au même endroit
  AY.Pomo = {
    state: pomo, POMO, LABEL, remaining, setMode, toggle: togglePomo, color: pomoColor,
    skip() { pomo.endAt = Date.now(); pomo.running = true; savePomo(); }, // enregistré : le dock principal (alarmes) voit la fin même si l'on passe depuis un autre écran
    reset() { setMode(pomo.mode); },
  };

  // =============== Notes ===============
  // La note vit dans le stockage local (ay.notes, partagé par les docks de tous les écrans) et, à chaque modification,
  // dans une copie sur le disque écrite par le processus principal (features/notes : notes.md, stockage local écrit
  // sur le disque au passage). Au démarrage, la plus récente des deux gagne (ay.notesAt : heure de la dernière frappe).
  Icons.add({
    download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/><path d="M12 15V3"/>',
    sparkles: '<path d="M9.94 15.5A2 2 0 0 0 8.5 14.06l-6.14-1.58a.5.5 0 0 1 0-.96L8.5 9.94A2 2 0 0 0 9.94 8.5l1.58-6.14a.5.5 0 0 1 .96 0L14.06 8.5A2 2 0 0 0 15.5 9.94l6.14 1.58a.5.5 0 0 1 0 .96L15.5 14.06a2 2 0 0 0-1.44 1.44l-1.58 6.14a.5.5 0 0 1-.96 0z"/><path d="M20 3v4"/><path d="M22 5h-4"/><path d="M4 17v2"/><path d="M5 18H3"/>',
  });
  const Note = {
    get() { const v = AY.store.get('notes', ''); return typeof v === 'string' ? v : ''; },
    // stockage local tout de suite, disque 400 ms après la dernière frappe
    set(text) { AY.store.set('notes', text); AY.store.set('notesAt', Date.now()); clearTimeout(Note.timer); Note.timer = setTimeout(Note.disk, 400); },
    disk() { clearTimeout(Note.timer); Note.timer = null; return window.ay.notesSave(Note.get()).catch(() => ({ error: 'IPC' })).then((r) => { AY.bus.emit('notes:disk', r); return r; }); },
  };
  window.addEventListener('beforeunload', () => { if (Note.timer) Note.disk(); });
  // un autre dock (autre écran) a modifié la note
  window.addEventListener('storage', (e) => { if (e.key === 'ay.notes') AY.bus.emit('store:notes', Note.get()); });
  if (!AY.secondary) {
    window.ay.notesLoad().then((f) => {
      const local = Note.get();
      if (f && f.text !== local && (f.at > AY.store.get('notesAt', 0) || !local)) {
        AY.store.set('notes', f.text); AY.store.set('notesAt', f.at);
        console.warn('notes : copie du disque reprise (stockage local vide ou en retard)');
      } else if (local && (!f || f.text !== local)) Note.disk();
    });
  }

  AY.register({
    id: 'notes', name: 'Notes', category: 'Productivité', panelWidth: 360, tip: 'Notes',
    render(el) { el.innerHTML = Icons.get('note', 18); },
    panel(p, ctx) {
      const { esc } = ctx;
      p.innerHTML = ctx.ui.head(Icons.get('note', 17), 'Notes', '<span class="saved">Enregistré</span>',
        `<button class="icon-btn" data-ai title="Mettre au clair">${Icons.get('sparkles', 16)}</button>` +
        `<button class="icon-btn" data-saveas title="Enregistrer sous… (Ctrl+S)">${Icons.get('download', 16)}</button>`) +
        `<div class="pad nt">
          <div class="seg nt-mode"><button data-m="write" class="on">Écrire</button><button data-m="view">Aperçu</button></div>
          <textarea class="input" rows="13" placeholder="Écris ce qui te passe par la tête…" spellcheck="true"></textarea>
          <div class="nt-md md" hidden></div>
          <div class="nt-ai" hidden></div>
          <div class="nt-msg" hidden></div>
        </div>`;
      const $ = (s) => p.querySelector(s);
      const ta = $('textarea'), status = $('.saved'), view = $('.nt-md'), box = $('.nt-ai'), msg = $('.nt-msg'), aiBtn = $('[data-ai]');
      ta.value = Note.get();
      let ai = null, busy = false, proposal = null;

      const say = (html, bad) => { msg.hidden = !html; msg.className = 'nt-msg' + (bad ? ' bad' : ''); msg.innerHTML = html || ''; };
      const showView = (on) => {
        p.querySelectorAll('.nt-mode button').forEach((b) => b.classList.toggle('on', (b.dataset.m === 'view') === on));
        view.innerHTML = ta.value.trim() ? AY.md(ta.value) : '<span class="muted">Rien à afficher</span>';
        view.hidden = !on || !!proposal; ta.hidden = on || !!proposal;
      };
      p.querySelectorAll('.nt-mode button').forEach((b) => { b.onclick = () => showView(b.dataset.m === 'view'); });

      ta.oninput = () => { say(''); status.textContent = '…'; Note.set(ta.value); };
      const offDisk = ctx.bus.on('notes:disk', (r) => {
        status.textContent = r && r.ok ? 'Enregistré' : 'Non enregistré';
        status.classList.toggle('bad', !(r && r.ok));
        if (!(r && r.ok)) say('La copie sur le disque a échoué : la note reste dans AyBar. Essaie « Enregistrer sous… ».', true);
      });
      // modifiée ailleurs (autre écran, copie du disque reprise au démarrage) : on l'affiche
      const offStore = ctx.bus.on('store:notes', (v) => {
        if (typeof v !== 'string' || v === ta.value || busy) return;
        const at = ta.selectionStart; ta.value = v; ta.selectionStart = ta.selectionEnd = Math.min(at, v.length);
        if (!view.hidden) showView(true);
      });

      const saveAs = async () => {
        const r = await window.ay.notesSaveAs(ta.value);
        if (!r) return;
        if (r.error) { say(esc(r.error), true); return; }
        say(`Enregistré dans <a href="#" data-reveal>${esc(r.path)}</a>`);
        $('[data-reveal]').onclick = (e) => { e.preventDefault(); window.ay.notesReveal(r.path); };
      };
      $('[data-saveas]').onclick = saveAs;
      ta.onkeydown = (e) => { if (e.ctrlKey && e.key.toLowerCase() === 's') { e.preventDefault(); saveAs(); } };

      // ---------- Mettre au clair (IA) ----------
      const NO_AI = 'Mettre au clair : installe Claude Code (ou Codex CLI) sur ce PC pour corriger et mettre en forme la note';
      window.ay.notesAi().then((a) => {
        ai = a;
        aiBtn.classList.toggle('off', !a);
        aiBtn.title = a ? `Mettre au clair avec ${a.name} : orthographe, phrases plus claires, petite mise en page` : NO_AI;
      });
      const drawProposal = (tab) => {
        box.innerHTML = `<div class="seg nt-cmp"><button data-t="after" class="${tab === 'after' ? 'on' : ''}">Après</button><button data-t="before" class="${tab === 'before' ? 'on' : ''}">Avant</button></div>
          <div class="nt-md md nt-prop">${AY.md(tab === 'after' ? proposal.after : proposal.before)}</div>
          <div class="nt-btns"><button class="btn" data-cancel>Annuler</button><button class="btn primary" data-replace>Remplacer</button></div>`;
        box.querySelectorAll('.nt-cmp button').forEach((b) => { b.onclick = () => drawProposal(b.dataset.t); });
        box.querySelector('[data-cancel]').onclick = () => { proposal = null; box.hidden = true; showView(false); ta.focus(); };
        box.querySelector('[data-replace]').onclick = () => {
          const before = proposal.before;
          ta.value = proposal.after; Note.set(ta.value);
          proposal = null; box.hidden = true; showView(false);
          AY.undo(p, 'Note mise au clair', () => { ta.value = before; Note.set(before); showView(false); });
        };
      };
      const stopWork = () => { window.ay.notesClarifyStop(); };
      aiBtn.onclick = async () => {
        if (busy) return;
        if (!ai) { say(esc(NO_AI)); return; }
        if (!ta.value.trim()) { say('La note est vide.'); return; }
        say('');
        busy = true; ta.readOnly = true; aiBtn.classList.add('busy');
        box.hidden = false;
        box.innerHTML = `<div class="nt-wait"><span class="nt-spark">${Icons.get('sparkles', 15)}</span><span>${esc(ai.name)} réfléchit…</span><button class="btn small" data-stop>Annuler</button></div>`;
        box.querySelector('[data-stop]').onclick = stopWork;
        const before = ta.value;
        const r = await window.ay.notesClarify(before).catch((e) => ({ error: e.message }));
        busy = false; ta.readOnly = false; aiBtn.classList.remove('busy');
        if (!p.isConnected) return;
        if (r.text && ta.value === before) {
          if (r.text === before) { box.hidden = true; say('Rien à corriger.'); return; }
          proposal = { before, after: r.text };
          showView(false); drawProposal('after');
          return;
        }
        box.hidden = true;
        if (r.error) say(esc(r.error), true);
      };

      showView(false);
      setTimeout(() => { ta.focus(); ta.selectionStart = ta.selectionEnd = ta.value.length; }, 60);
      return () => { offDisk(); offStore(); if (busy) stopWork(); if (Note.timer) Note.disk(); };
    },
  });

  const css = document.createElement('style');
  css.textContent = `
    /* tuile todos */
    .w-todos { width: calc(172 * var(--u)); gap: 8px; padding-left: 4px !important; transition: width .3s var(--ease), background .15s; }
    .w-todos.empty { width: auto; padding-right: 12px !important; }
    .w-todos.empty .td-text { color: var(--fg2); flex: none; overflow: visible; }
    .td-chk { width: 16px; height: 16px; }
    .td-text { flex: 1; min-width: 0; font-weight: 600; font-size: 12px; }
    /* panneau todos */
    .td-add { display: flex; align-items: center; gap: 4px; margin: 0 12px 10px; padding: 4px 4px 4px 10px; border-radius: 11px; background: var(--row); border: 1px solid var(--border); transition: border-color .15s, box-shadow .15s; }
    .td-add:focus-within { border-color: var(--accent); box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 20%, transparent); }
    .td-add input[name=text] { flex: 1; min-width: 0; background: none; border: 0; outline: none; padding: 5px 0; }
    .td-add input[name=text]::placeholder { color: var(--fg3); }
    .td-opt { position: relative; width: 28px; height: 28px; border-radius: 8px; display: grid; place-items: center; color: var(--fg2); cursor: pointer; transition: background .15s, color .15s; flex: none; }
    .td-opt:hover { background: var(--hover); color: var(--fg); }
    .td-opt.set { color: var(--accent); background: color-mix(in srgb, var(--accent) 14%, transparent); }
    .td-opt input { position: absolute; inset: 0; opacity: 0; pointer-events: none; width: 100%; }
    .td-plus { width: 28px; height: 28px; border-radius: 8px; background: var(--accent); color: var(--accent-fg); display: grid; place-items: center; flex: none; }
    .td-filters { display: flex; margin: 0 12px 6px; }
    .td-filters button { flex: 1; }
    .td-list { max-height: 300px; overflow: auto; padding: 2px 6px; display: flex; flex-direction: column; }
    .td { display: flex; align-items: flex-start; gap: 10px; padding: 8px; border-radius: 10px; transition: background .12s, opacity .3s; }
    .td:hover { background: var(--hover); }
    .td .check { margin-top: 1px; }
    .td-body { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px; }
    .td-t { word-break: break-word; line-height: 1.35; }
    .td.done .td-t { text-decoration: line-through; color: var(--fg2); }
    .td-meta { display: flex; gap: 10px; font-size: 11px; color: var(--fg2); }
    .td-meta > span { display: inline-flex; align-items: center; gap: 4px; }
    .td-meta .late { color: var(--bad); font-weight: 600; }
    .td .icon-btn { opacity: 0; width: 24px; height: 24px; margin-top: -3px; }
    .td:hover .icon-btn, .td:focus-within .icon-btn { opacity: 1; }
    .td .del:hover { color: var(--bad); }
    .td-edit { display: flex; flex-direction: column; gap: 6px; padding: 8px; border-radius: 10px; background: var(--row); margin: 2px 0; }
    .td-edit .input { padding: 6px 8px; font-size: 12.5px; }
    .td-empty { animation: ay-fade-up .35s var(--ease); display: flex; flex-direction: column; align-items: center; gap: 8px; color: var(--fg3); padding: 26px 0; }
    /* cadran pomodoro / minuteur */
    .dial { display: grid; place-items: center; margin: 16px 0; position: relative; }
    .dial-in { position: absolute; text-align: center; }
    .saved { font-weight: 500; }
    /* notes */
    .nt { display: flex; flex-direction: column; gap: 8px; }
    .nt-mode { align-self: flex-start; }
    .nt-mode button, .nt-cmp button { padding: 3px 10px; font-size: 11.5px; }
    .nt textarea { resize: none; }
    .nt-md { min-height: 272px; max-height: 360px; overflow: auto; padding: 8px 10px; border-radius: var(--r-ctl); background: var(--row); border: 1px solid var(--border); line-height: 1.5; overflow-wrap: anywhere; user-select: text; }
    .nt-ai { display: flex; flex-direction: column; gap: 8px; }
    .nt-cmp { align-self: flex-start; }
    .nt-prop { min-height: 160px; max-height: 260px; }
    .nt-btns { display: flex; justify-content: flex-end; gap: 6px; }
    .nt-wait { display: flex; align-items: center; gap: 8px; color: var(--fg2); font-size: 12px; }
    .nt-wait .btn { margin-left: auto; }
    .nt-spark { display: grid; color: var(--accent); animation: nt-pulse 1.2s ease-in-out infinite; }
    @keyframes nt-pulse { 50% { opacity: .35; transform: scale(.85); } }
    .icon-btn.off { opacity: .4; }
    .icon-btn.busy { color: var(--accent); }
    .nt-msg { font-size: 11.5px; color: var(--fg2); overflow-wrap: anywhere; }
    .nt-msg.bad, .saved.bad { color: var(--bad); }
    .nt-msg a { color: var(--accent); }
  `;
  document.head.appendChild(css);
})();
