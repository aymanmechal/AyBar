// Notes : une note libre gardée dans le stockage local et copiée sur le disque (features/notes), mise au clair par l'IA.
(() => {
  // La note vit dans le stockage local (ay.notes, partagé par les docks de tous les écrans) et, à chaque modification,
  // dans une copie sur le disque écrite par le processus principal (features/notes : notes.md, stockage local écrit
  // sur le disque au passage). Au démarrage, la plus récente des deux gagne (ay.notesAt : heure de la dernière frappe).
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
    id: 'notes', icon: 'note', name: 'Notes', category: 'Productivité', panelWidth: 360, tip: 'Notes',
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
        view.innerHTML = ta.value.trim() ? AY.md(ta.value) : '<span class="muted">Note vide : repasse en édition pour écrire.</span>';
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
        msg.querySelector('[data-reveal]').onclick = (e) => { e.preventDefault(); window.ay.notesReveal(r.path); };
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
