// Notes : une note libre gardée dans le stockage local et copiée sur le disque (features/notes), mise au clair par l'IA,
// enregistrée sous un titre court dans le dossier choisi ; onglet Dessin : notes-draw.js.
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
        `<button class="icon-btn" data-save title="Enregistrer (Ctrl+S)">${Icons.get('download', 16)}</button>`) +
        `<div class="pad nt">
          <div class="seg nt-mode"><button data-m="write">Écrire</button><button data-m="view">Aperçu</button><button data-m="draw">Dessin</button></div>
          <input class="input nt-title" maxlength="80" spellcheck="false">
          <div class="nt-text">
            <textarea class="input" rows="13" placeholder="Écris ce qui te passe par la tête…" spellcheck="true"></textarea>
            <div class="nt-md md" hidden></div>
            <div class="nt-ai" hidden></div>
          </div>
          <div class="nt-draw" hidden></div>
          <div class="nt-msg" hidden></div>
          <div class="nt-foot"><span class="nt-dir ellipsis"></span><a href="#" data-dir>Changer de dossier</a></div>
        </div>`;
      const $ = (s) => p.querySelector(s);
      const ta = $('textarea'), status = $('.saved'), view = $('.nt-md'), box = $('.nt-ai'), msg = $('.nt-msg'), aiBtn = $('[data-ai]');
      const titleIn = $('.nt-title'), textBox = $('.nt-text'), drawBox = $('.nt-draw'), dirEl = $('.nt-dir');
      ta.value = Note.get();
      let ai = null, busy = false, proposal = null, draw = null, dir = null;
      let tab = AY.store.get('notesTab', 'write');

      const say = (html, bad) => { msg.hidden = !html; msg.className = 'nt-msg' + (bad ? ' bad' : ''); msg.innerHTML = html || ''; };
      // fichier écrit : lien pour l'ouvrir dans l'explorateur
      const saved = (r) => {
        say(`Enregistré : <a href="#" data-reveal title="${esc(r.path)}">${esc(r.name)}</a> dans ${esc(dir ? dir.name : '')}`);
        msg.querySelector('[data-reveal]').onclick = (e) => { e.preventDefault(); window.ay.notesReveal(r.path); };
      };
      const showDir = (d) => {
        if (!d) return;
        dir = d;
        dirEl.innerHTML = `${tab === 'draw' ? 'Dessins' : 'Notes'} : <b>${esc(d.name)}</b>`;
        dirEl.title = d.path;
      };
      const kind = () => (tab === 'draw' ? 'png' : 'md');
      const loadDir = () => window.ay.notesDir(kind()).then(showDir);
      $('[data-dir]').onclick = async (e) => {
        e.preventDefault();
        ctx.keepPanelOnBlur('notes-dir', true);
        const d = await window.ay.notesPickDir(kind()).catch(() => null);
        ctx.keepPanelOnBlur('notes-dir', false);
        if (d && p.isConnected) { showDir(d); say(`Les prochains ${tab === 'draw' ? 'dessins' : 'notes'} iront dans <b>${esc(d.path)}</b>`.replace('prochains notes', 'prochaines notes')); }
      };

      // titre court = nom du fichier ; un pour la note, un pour le dessin
      const titleKey = () => (tab === 'draw' ? 'drawTitle' : 'notesTitle');
      titleIn.oninput = () => AY.store.set(titleKey(), titleIn.value);

      const showView = (on) => {
        view.innerHTML = ta.value.trim() ? AY.md(ta.value) : '<span class="muted">Note vide : repasse en édition pour écrire.</span>';
        view.hidden = !on || !!proposal; ta.hidden = on || !!proposal;
      };
      const showTab = (t) => {
        tab = t; AY.store.set('notesTab', t); loadDir();
        p.querySelectorAll('.nt-mode button').forEach((b) => b.classList.toggle('on', b.dataset.m === t));
        titleIn.value = AY.store.get(titleKey(), '');
        titleIn.placeholder = t === 'draw' ? 'Titre du dessin (ex. Plan de la base)' : 'Titre de la note (ex. Courses de samedi)';
        textBox.hidden = t === 'draw'; drawBox.hidden = t !== 'draw'; aiBtn.hidden = t === 'draw';
        say('');
        if (t === 'draw') {
          if (!draw) draw = AY.notesDraw(drawBox, { esc, say, saved, status, title: () => titleIn.value, setTitle: (v) => { titleIn.value = v; AY.store.set('drawTitle', v); } });
          status.textContent = 'Brouillon gardé'; status.classList.remove('bad');
        } else { showView(t === 'view'); status.textContent = Note.timer ? '…' : 'Enregistré'; }
      };
      p.querySelectorAll('.nt-mode button').forEach((b) => { b.onclick = () => showTab(b.dataset.m); });

      ta.oninput = () => {
        say(''); status.textContent = '…'; Note.set(ta.value);
        if (!ta.value) AY.store.set('notesFile', ''); // note vidée : la suivante aura son propre fichier
      };
      const offDisk = ctx.bus.on('notes:disk', (r) => {
        if (tab === 'draw') return;
        status.textContent = r && r.ok ? 'Enregistré' : 'Non enregistré';
        status.classList.toggle('bad', !(r && r.ok));
        if (!(r && r.ok)) say('La copie sur le disque a échoué : la note reste dans AyBar. Enregistre-la avec Ctrl+S.', true);
      });
      // modifiée ailleurs (autre écran, copie du disque reprise au démarrage) : on l'affiche
      const offStore = ctx.bus.on('store:notes', (v) => {
        if (typeof v !== 'string' || v === ta.value || busy) return;
        const at = ta.selectionStart; ta.value = v; ta.selectionStart = ta.selectionEnd = Math.min(at, v.length);
        if (!view.hidden) showView(true);
      });

      const saveNote = async () => {
        if (!ta.value.trim()) { say('La note est vide : rien à enregistrer.'); return; }
        const r = await window.ay.notesWrite({ kind: 'md', title: AY.store.get('notesTitle', ''), text: ta.value, replace: AY.store.get('notesFile', '') })
          .catch((e) => ({ error: e.message }));
        if (!p.isConnected) return;
        if (r.error) { say(esc(r.error), true); return; }
        AY.store.set('notesFile', r.path);
        saved(r);
      };
      const save = () => (tab === 'draw' ? draw.save() : saveNote());
      $('[data-save]').onclick = save;
      p.addEventListener('keydown', (e) => {
        if (!e.ctrlKey || e.altKey) return;
        const k = e.key.toLowerCase();
        if (k === 's') { e.preventDefault(); save(); return; }
        if (tab === 'draw' && !e.target.closest('input, textarea') && draw.key(k, e.shiftKey)) e.preventDefault();
      });

      // ---------- Mettre au clair (IA) ----------
      const NO_AI = 'Mettre au clair : corriger et mettre en forme la note avec une IA (Claude Code, Codex, ou Gemini gratuit)';
      const setAi = (a) => {
        ai = a;
        aiBtn.classList.toggle('off', !a);
        aiBtn.title = a ? `Mettre au clair avec ${a.name} : orthographe, phrases plus claires, petite mise en page` : NO_AI;
      };
      window.ay.notesAi().then(setAi);
      // ni Claude Code ni Codex : Gemini gratuit avec une clé Google AI Studio, collée ici une fois
      const KEY_URL = 'https://aistudio.google.com/apikey';
      const drawKey = (msg = '') => {
        box.hidden = false;
        box.innerHTML = `<div class="nt-key"><b>Mettre au clair gratuitement avec Gemini</b>
          <span class="muted small">Crée une clé gratuite sur <a href="#" data-key-url>aistudio.google.com/apikey</a> (compte Google), puis colle-la ici.
          Ta note part chez Google seulement quand tu cliques sur Mettre au clair. Offre gratuite : Google peut s'en servir pour améliorer ses modèles.
          Avec Claude Code ou Codex installé, AyBar les utilise à la place.</span>
          <input type="password" class="input" data-key placeholder="Colle ta clé (AIza…)" autocomplete="off" spellcheck="false">
          ${msg ? `<span class="small nt-key-err">${esc(msg)}</span>` : ''}
          <div class="nt-btns"><button class="btn" data-cancel>Annuler</button><button class="btn primary" data-key-save>Enregistrer la clé</button></div></div>`;
        box.querySelector('[data-key-url]').onclick = (e) => { e.preventDefault(); window.ay.open(KEY_URL); };
        box.querySelector('[data-cancel]').onclick = () => { box.hidden = true; ta.focus(); };
        const inp = box.querySelector('[data-key]'), go = box.querySelector('[data-key-save]');
        go.onclick = async () => {
          go.disabled = true; go.textContent = 'Vérification…';
          const r = await window.ay.notesGeminiKey(inp.value).catch((e) => ({ error: e.message }));
          if (!p.isConnected) return;
          if (r.error) { drawKey(r.error); return; }
          setAi(await window.ay.notesAi());
          box.hidden = true; say('Clé enregistrée : clique sur Mettre au clair.');
        };
        inp.onkeydown = (e) => { if (e.key === 'Enter') go.click(); };
        setTimeout(() => inp.focus(), 30);
      };
      const drawProposal = (tab) => {
        box.innerHTML = `<div class="seg nt-cmp"><button data-t="after" class="${tab === 'after' ? 'on' : ''}">Après</button><button data-t="before" class="${tab === 'before' ? 'on' : ''}">Avant</button></div>
          <div class="nt-md md nt-prop">${AY.md(tab === 'after' ? proposal.after : proposal.before)}</div>
          <div class="nt-btns"><button class="btn" data-cancel>Annuler</button><button class="btn primary" data-replace>Remplacer</button></div>`;
        box.querySelectorAll('.nt-cmp button').forEach((b) => { b.onclick = () => drawProposal(b.dataset.t); });
        box.querySelector('[data-cancel]').onclick = () => { proposal = null; box.hidden = true; showTab('write'); ta.focus(); };
        box.querySelector('[data-replace]').onclick = () => {
          const before = proposal.before;
          ta.value = proposal.after; Note.set(ta.value);
          proposal = null; box.hidden = true; showTab('write');
          AY.undo(p, 'Note mise au clair', () => { ta.value = before; Note.set(before); showTab('write'); });
        };
      };
      const stopWork = () => { window.ay.notesClarifyStop(); };
      aiBtn.onclick = async () => {
        if (busy) return;
        if (!ai) { drawKey(); return; }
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
          showTab('write'); drawProposal('after');
          return;
        }
        box.hidden = true;
        if (r.forgot || r.none) { setAi(null); drawKey(r.error); return; }
        if (r.error) say(esc(r.error), true);
      };

      showTab(tab);
      if (tab !== 'draw') setTimeout(() => { ta.focus(); ta.selectionStart = ta.selectionEnd = ta.value.length; }, 60);
      return () => { offDisk(); offStore(); if (busy) stopWork(); if (Note.timer) Note.disk(); if (draw) draw.cleanup(); };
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
    .nt-key { display: flex; flex-direction: column; gap: 8px; padding: 10px; border-radius: var(--r-ctl); background: var(--row); }
    .nt-key .small { line-height: 1.45; } .nt-key-err { color: var(--bad); }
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
    .nt-text { display: flex; flex-direction: column; gap: 8px; }
    .nt-title { padding: 5px 9px; font-weight: 600; }
    .nt-foot { display: flex; align-items: baseline; gap: 10px; padding-top: 6px; border-top: 1px solid var(--border); font-size: 11.5px; color: var(--fg2); }
    .nt-dir { flex: 1; min-width: 0; }
    .nt-dir b { color: var(--fg); font-weight: 600; }
    .nt-foot a { color: var(--accent); flex: none; }
  `;
  document.head.appendChild(css);
})();
