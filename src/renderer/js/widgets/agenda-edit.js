// Agenda : éditeur d'événement (répétition, anniversaire, rappels, « cette fois / toutes ») et vue Calendriers
// (assistant Google / iCloud / Outlook, iCloud en écriture, export .ics, import des anniversaires .vcf). Ouverts par agenda.js.
(() => {
  const { esc } = AY;
  const C = window.AyCal;
  const events = () => AY.store.get('events', []);
  const saveEvents = (l) => AY.store.set('events', l);
  const today = () => C.key(new Date());
  const diffDays = (a, b) => Math.round((C.fromKey(b) - C.fromKey(a)) / 864e5);
  const TIMED = [[0, "À l'heure"], [10, '10 min avant'], [60, '1 h avant'], [1440, '1 jour avant'], [10080, '1 semaine avant']];
  const ALLDAY = [0, 1440, 10080].map((m) => [m, C.reminderLabel(m, true)]);
  const DAYS = [[1, 'L'], [2, 'M'], [3, 'M'], [4, 'J'], [5, 'V'], [6, 'S'], [0, 'D']];

  // ---------- Éditeur ----------
  AY.agendaEditor = async (right, ctx, { ev, occ, draft, remote, date, back, reload }) => {
    if (remote) return remoteView(right, remote, back, reload);
    const cd = await window.ay.caldavState();
    const src = ev ? JSON.parse(JSON.stringify(ev)) : null;
    const d = src ? { ...src, date: occ || C.next(src, today()) || src.date }
      : { id: AY.uid(), title: '', date, time: '', kind: 'event', repeat: null, year: null, ...draft };
    d.allDay = !d.time; d.timeVal = d.time || '09:00';
    d.freq = d.repeat ? d.repeat.freq : '';
    d.days = (d.repeat && d.repeat.days) || [C.fromKey(d.date).getDay()];
    d.by = d.repeat && d.repeat.by === 'nth' ? (d.repeat.n === -1 ? 'last' : 'nth') : 'day';
    d.until = (d.repeat && d.repeat.until) || '';
    d.reminders = Array.isArray(d.reminders) ? [...d.reminders] : C.reminders(d, ctx.config.eventReminder);
    if (!src && !draft?.reminders) d.reminders = C.defaults(d, ctx.config.eventReminder);
    let dest = 'local', ask = null;

    function read() {
      const f = right.querySelector('.ed');
      if (!f) return;
      d.title = f.title.value; d.date = f.date.value || d.date;
      if (f.time) d.timeVal = f.time.value || d.timeVal;
      if (f.allday) d.allDay = f.allday.checked;
      if (f.year) d.year = f.year.value ? +f.year.value : null;
      if (f.freq) d.freq = f.freq.value;
      if (f.by) d.by = f.by.value;
      if (f.until) d.until = f.until.value;
      if (f.dest) dest = f.dest.value;
    }
    function draw() {
      const bday = d.kind === 'birthday', allDay = bday || d.allDay, rk = C.rank(d.date), wd = C.WD[rk.wd];
      const dd = C.fromKey(d.date).getDate();
      const rems = (allDay ? ALLDAY : TIMED);
      right.innerHTML = `<div class="ag-head"><button class="icon-btn" data-back title="Retour">${Icons.get('chevL', 15)}</button>
          <span class="ag-title">${src ? (bday ? "Modifier l'anniversaire" : "Modifier l'événement") : bday ? 'Nouvel anniversaire' : 'Nouvel événement'}</span></div>
        <form class="ed" data-keep-scroll>
          ${src ? '' : `<div class="seg ed-kind"><button type="button" data-kind="event" class="${bday ? '' : 'on'}">Événement</button><button type="button" data-kind="birthday" class="${bday ? 'on' : ''}">Anniversaire</button></div>`}
          <input class="input" name="title" maxlength="120" autocomplete="off" placeholder="${bday ? 'Prénom (ex. Léa)' : 'Titre (ex. Dentiste)'}" value="${esc(d.title)}">
          <div class="ed-row"><input class="input" type="date" name="date" required value="${d.date}">
            ${bday ? `<input class="input" type="number" name="year" min="1900" max="${new Date().getFullYear()}" placeholder="Année de naissance" value="${d.year || ''}">`
              : `<input class="input" type="time" name="time" value="${d.timeVal}" ${allDay ? 'disabled' : ''}>`}</div>
          ${bday ? '<p class="ed-hint">Revient chaque année. Avec l\'année de naissance : « Léa a 25 ans aujourd\'hui ».</p>'
            : `<label class="ed-check"><input type="checkbox" name="allday" ${allDay ? 'checked' : ''}> Toute la journée</label>
          <label class="ed-l">Répétition</label>
          <select class="input" name="freq">${[['', 'Jamais'], ['daily', 'Chaque jour'], ['weekly', 'Chaque semaine'], ['monthly', 'Chaque mois'], ['yearly', 'Chaque année']].map(([v, l]) => `<option value="${v}" ${d.freq === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
          ${d.freq === 'weekly' ? `<div class="chips ed-days">${DAYS.map(([n, l]) => `<button type="button" class="chip ${d.days.includes(n) ? 'on' : ''}" data-wd="${n}" title="${C.WD[n]}">${l}</button>`).join('')}</div>` : ''}
          ${d.freq === 'monthly' ? `<select class="input" name="by"><option value="day">Le ${dd === 1 ? '1er' : dd} de chaque mois</option>
            <option value="nth" ${d.by === 'nth' ? 'selected' : ''}>Le ${C.ordinal(rk.n)} ${wd} du mois</option>
            ${rk.last ? `<option value="last" ${d.by === 'last' ? 'selected' : ''}>Le dernier ${wd} du mois</option>` : ''}</select>` : ''}
          ${d.freq ? `<label class="ed-l">Fin (facultatif)</label><input class="input" type="date" name="until" min="${d.date}" value="${d.until}">` : ''}`}
          <label class="ed-l">Rappels</label>
          <div class="chips ed-rem">${rems.map(([m, l]) => `<button type="button" class="chip ${d.reminders.includes(m) ? 'on' : ''}" data-rem="${m}">${l}</button>`).join('')}</div>
          ${!src && !bday && cd.configured ? `<label class="ed-l">Enregistrer dans</label><select class="input" name="dest"><option value="local">AyBar (ce PC)</option>
            <option value="icloud" ${dest === 'icloud' ? 'selected' : ''}>iCloud · ${esc(cd.cal.name)}</option></select>` : ''}
          <small class="cal-err"></small>
        </form>
        <div class="ed-foot">
          ${ask ? `<span class="ed-ask ellipsis">${ask === 'del' ? 'Supprimer' : 'Modifier'} :</span><button class="btn small" data-scope="one">Cette fois</button><button class="btn small" data-scope="all">Toutes</button>`
            : `${src ? '<button class="btn small danger" data-del>Supprimer</button>' : ''}<button class="btn small primary" data-save>Enregistrer</button>`}
        </div>`;
      const f = right.querySelector('.ed');
      right.querySelector('[data-back]').onclick = back;
      f.addEventListener('change', (e) => { read(); if (['allday', 'freq', 'date', 'by', 'dest'].includes(e.target.name)) draw(); });
      f.onsubmit = (e) => { e.preventDefault(); save(); };
      right.querySelectorAll('[data-kind]').forEach((b) => (b.onclick = () => { read(); d.kind = b.dataset.kind; d.reminders = C.defaults({ ...d, time: d.allDay ? '' : d.timeVal }, ctx.config.eventReminder); draw(); }));
      right.querySelectorAll('[data-wd]').forEach((b) => (b.onclick = () => {
        read(); const n = +b.dataset.wd;
        d.days = d.days.includes(n) ? (d.days.length > 1 ? d.days.filter((x) => x !== n) : d.days) : [...d.days, n];
        draw();
      }));
      right.querySelectorAll('[data-rem]').forEach((b) => (b.onclick = () => { read(); const m = +b.dataset.rem; d.reminders = d.reminders.includes(m) ? d.reminders.filter((x) => x !== m) : [...d.reminders, m]; draw(); }));
      const s = right.querySelector('[data-save]'); if (s) s.onclick = save;
      const del = right.querySelector('[data-del]'); if (del) del.onclick = remove;
      right.querySelectorAll('[data-scope]').forEach((b) => (b.onclick = () => (ask === 'del' ? removeScope(b.dataset.scope) : saveScope(b.dataset.scope))));
      if (!src && !d.title) f.title.focus();
    }
    const err = (t) => { const e = right.querySelector('.cal-err'); if (e) e.textContent = t; };

    // L'événement tel que saisi
    function build() {
      const out = { id: d.id, title: d.title.trim(), date: d.date, time: d.kind === 'birthday' || d.allDay ? '' : d.timeVal, kind: d.kind,
        repeat: null, year: null, reminders: [...new Set(d.reminders)].sort((a, b) => a - b), skip: d.skip || [] };
      if (d.kind === 'birthday') {
        out.year = d.year || null;
        out.date = (out.year || 2000) + d.date.slice(4); // sans année : 2000, une année bissextile (né un 29 février)
      } else if (d.freq) {
        out.repeat = { freq: d.freq, until: d.until && d.until >= d.date ? d.until : '' };
        if (d.freq === 'weekly') out.repeat.days = [...d.days].sort();
        if (d.freq === 'monthly' && d.by !== 'day') Object.assign(out.repeat, { by: 'nth', n: d.by === 'last' ? -1 : C.rank(d.date).n });
      }
      return out;
    }
    async function save() {
      read();
      if (!d.title.trim()) { right.querySelector('.ed').title.focus(); return err(d.kind === 'birthday' ? 'Écris le prénom.' : 'Écris un titre.'); }
      if (src && src.repeat && occ) { ask = 'save'; return draw(); }
      const out = build();
      if (dest === 'icloud') {
        const r = await window.ay.caldavPut(out.id, C.toICS([out]));
        if (r.error) return err(r.error);
        reload(); return back();
      }
      if (src && d.kind === 'birthday' && !d.year && src.year == null) out.date = src.date.slice(0, 4) + d.date.slice(4);
      saveEvents(src ? events().map((x) => (x.id === src.id ? out : x)) : [...events(), out]);
      back();
    }
    function saveScope(scope) {
      const out = build();
      if (scope === 'all') {
        out.date = C.addDays(src.date, diffDays(occ, d.date));
        if (out.repeat && out.repeat.until && out.repeat.until < out.date) out.repeat.until = '';
        saveEvents(events().map((x) => (x.id === src.id ? out : x)));
      } else {
        saveEvents([...events().map((x) => (x.id === src.id ? { ...x, skip: [...(x.skip || []), occ] } : x)), { ...out, id: AY.uid(), repeat: null, skip: [] }]);
      }
      back();
    }
    function remove() {
      if (src.repeat && occ) { ask = 'del'; return draw(); }
      removeScope('all');
    }
    function removeScope(scope) {
      const before = events();
      if (scope === 'one') saveEvents(before.map((x) => (x.id === src.id ? { ...x, skip: [...(x.skip || []), occ] } : x)));
      else saveEvents(before.filter((x) => x.id !== src.id));
      back();
      AY.undo(right, scope === 'one' ? 'Date supprimée' : d.kind === 'birthday' ? 'Anniversaire supprimé' : 'Événement supprimé',
        () => saveEvents(scope === 'one' ? events().map((x) => (x.id === src.id ? src : x)) : AY.undo.reinsert(events(), before, new Set([src.id]))));
    }
    draw();
  };

  // Événement iCloud : lecture, suppression
  function remoteView(right, e, back, reload) {
    right.innerHTML = `<div class="ag-head"><button class="icon-btn" data-back title="Retour">${Icons.get('chevL', 15)}</button><span class="ag-title">${esc(e.title)}</span></div>
      <div class="ed"><p class="ed-hint">${esc(e.sub)}<br>${e.allDay ? 'Toute la journée' : new Date(e.start).toLocaleString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}</p>
        <p class="ed-hint">Pour le modifier, utilise Calendrier sur ton iPhone, ton Mac ou icloud.com. Supprimer retire aussi ses autres dates.</p><small class="cal-err"></small></div>
      <div class="ed-foot"><button class="btn small danger" data-del>Supprimer de iCloud</button></div>`;
    right.querySelector('[data-back]').onclick = back;
    right.querySelector('[data-del]').onclick = async () => {
      const r = await window.ay.caldavDelete(e.href);
      if (r.error) { right.querySelector('.cal-err').textContent = r.error; return; }
      reload(); back();
    };
  }

  // ---------- Import des anniversaires (.vcf) ----------
  AY.agendaImportVcf = async (out) => {
    const r = await window.ay.calendarImportVcf();
    if (!r) return;
    if (r.error) { out.textContent = r.error; return; }
    const found = C.parseVcf(r.text), list = events();
    const have = new Set(list.filter((e) => e.kind === 'birthday').map((e) => e.title.toLowerCase() + e.date.slice(4)));
    const add = found.filter((b) => !have.has(b.title.toLowerCase() + b.date.slice(4)))
      .map((b) => ({ id: AY.uid(), title: b.title, date: b.date, time: '', kind: 'birthday', year: b.year, repeat: null, reminders: [0, 1440] }));
    if (add.length) saveEvents([...list, ...add]);
    out.textContent = !found.length ? 'Aucune date de naissance dans ce fichier.'
      : `${add.length} anniversaire${add.length > 1 ? 's' : ''} ajouté${add.length > 1 ? 's' : ''}${found.length > add.length ? ` (${found.length - add.length} déjà là)` : ''}.`;
  };

  // ---------- Vue Calendriers ----------
  const PROV = {
    google: { name: 'Google', url: 'https://calendar.google.com/calendar/r/settings', open: 'Ouvrir les paramètres Google Agenda', steps: [
      'Ouvre les paramètres de Google Agenda (bouton ci-dessous).',
      'À gauche, clique sur ton agenda, puis sur « Intégrer l\'agenda ».',
      'Copie l\'« Adresse secrète au format iCal » et colle-la ici.'] },
    icloud: { name: 'iCloud', url: 'https://www.icloud.com/calendar/', open: 'Ouvrir Calendrier sur icloud.com', steps: [
      'Ouvre Calendrier sur icloud.com (bouton ci-dessous).',
      'À côté du calendrier, clique sur le bouton de partage et coche « Calendrier public ».',
      'Copie le lien qui commence par webcal:// et colle-le ici.'] },
    outlook: { name: 'Outlook', url: 'https://outlook.live.com/calendar/0/options/calendar/SharedCalendars', open: 'Ouvrir les calendriers partagés Outlook', steps: [
      'Ouvre Paramètres → Calendrier → Calendriers partagés (bouton ci-dessous).',
      'Sous « Publier un calendrier », choisis le calendrier et « Peut afficher tous les détails », puis « Publier ».',
      'Copie le lien ICS et colle-le ici.'] },
  };
  const COLORS = ['#7d7aff', '#30d158', '#ff9f0a', '#ff453a', '#64d2ff', '#ffd60a'];

  AY.agendaCalendars = (right, ctx, o) => {
    let wiz = null, check = null, color = null, cd = { configured: false }, msg = '';
    right.innerHTML = `<div class="ag-head"><button class="icon-btn" data-back title="Retour">${Icons.get('chevL', 15)}</button><span class="ag-title">Calendriers</span>
        <button class="btn small" data-reload>${Icons.get('refresh', 13)} Actualiser</button></div>
      <div class="cals-cols" data-keep-scroll><div class="cals-a"><div class="cals-list"></div><div class="cals-wiz"></div></div><div class="cals-b"></div></div>`;
    const listEl = right.querySelector('.cals-list'), wizEl = right.querySelector('.cals-wiz'), bEl = right.querySelector('.cals-b');
    right.querySelector('[data-back]').onclick = o.back;
    right.querySelector('[data-reload]').onclick = () => o.reload();

    function drawList() {
      const cals = ctx.config.calendars || [], st = o.remote().status || [];
      right.querySelector('[data-reload]').classList.toggle('spin', o.loading());
      ctx.set(listEl, `<div class="ag-day">Abonnements · lecture seule</div>${cals.length ? cals.map((c, i) => {
        const s = st.find((x) => x.url === c.url);
        const line = !s ? (o.loading() ? 'Chargement…' : 'Pas encore lu')
          : s.error ? `<span class="bad">${esc(s.error)}</span>` : `${s.count} événement${s.count > 1 ? 's' : ''} · à jour à ${AY.fmt.time(s.ok)}`;
        return `<div class="cals-row"><i style="background:${c.color || COLORS[i % COLORS.length]}"></i>
          <div class="ag-body"><span class="ag-name ellipsis">${esc(c.name || 'Calendrier')}</span><span class="ag-sub ${s && s.error ? 'wrap' : 'ellipsis'}">${line}</span></div>
          <button class="icon-btn" data-rm="${i}" title="Retirer">${Icons.get('trash', 13)}</button></div>`;
      }).join('') : '<p class="ag-sub" style="padding:2px 6px 6px">Aucun calendrier. Choisis ton service ci-dessous : AyBar montrera ses événements ici, à côté des tiens.</p>'}`);
      listEl.querySelectorAll('[data-rm]').forEach((b) => (b.onclick = () => window.ay.setConfig({ calendars: cals.filter((_, i) => i !== +b.dataset.rm) })));
    }

    function drawWiz() {
      const p = wiz && PROV[wiz];
      wizEl.innerHTML = `<div class="ag-day">Ajouter un calendrier</div>
        <div class="seg cals-prov">${Object.entries(PROV).map(([k, v]) => `<button data-prov="${k}" class="${wiz === k ? 'on' : ''}">${v.name}</button>`).join('')}</div>
        ${p ? `<ol class="cals-steps">${p.steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>
          <button class="btn small" data-open>${Icons.get('external', 12)} ${p.open}</button>
          <input class="input" name="url" placeholder="Colle le lien ici (https://… ou webcal://…)" autocomplete="off" spellcheck="false">
          <p class="cals-check ag-sub"></p>
          <div class="cals-name" hidden><input class="input" name="name" maxlength="40" placeholder="Nom">
            <span class="cals-colors">${COLORS.map((c) => `<button data-color="${c}" style="background:${c}" title="Couleur"></button>`).join('')}</span>
            <button class="btn small primary" data-add>Ajouter</button></div>
          <p class="ed-hint">Lecture seule : AyBar affiche ces événements, actualisés toutes les 15 min, sans pouvoir les changer. Pour en ajouter, utilise ${p.name} ou l'agenda AyBar.</p>`
        : '<p class="ag-sub" style="padding:6px 2px">Choisis le service de ton agenda. Trois étapes, sans mot de passe.</p>'}`;
      wizEl.querySelectorAll('[data-prov]').forEach((b) => (b.onclick = () => { wiz = b.dataset.prov; check = null; drawWiz(); wizEl.querySelector('[name=url]').focus(); }));
      if (!p) return;
      wizEl.querySelector('[data-open]').onclick = () => window.ay.open(p.url);
      const url = wizEl.querySelector('[name=url]'), out = wizEl.querySelector('.cals-check'), nm = wizEl.querySelector('.cals-name');
      color = color || COLORS[(ctx.config.calendars || []).length % COLORS.length];
      const paint = () => wizEl.querySelectorAll('[data-color]').forEach((b) => b.classList.toggle('on', b.dataset.color === color));
      paint();
      wizEl.querySelectorAll('[data-color]').forEach((b) => (b.onclick = () => { color = b.dataset.color; paint(); }));
      let t = 0, seq = 0;
      url.oninput = () => {
        clearTimeout(t); check = null; nm.hidden = true; out.className = 'cals-check ag-sub';
        if (!url.value.trim()) { out.textContent = ''; return; }
        const v = AY.newCalendar('', url.value, ctx.config.calendars || []);
        if (v.error) { out.textContent = v.error; out.classList.add('bad'); return; }
        out.textContent = 'Vérification du lien…';
        t = setTimeout(async () => {
          const n = ++seq, r = await window.ay.calendarCheck(v.cal.url);
          if (n !== seq) return;
          if (r.error) { out.textContent = r.error; out.classList.add('bad'); return; }
          check = { ...r, url: v.cal.url };
          out.innerHTML = `${Icons.get('check', 12)} ${r.name ? `« ${esc(r.name)} » · ` : ''}${r.count} événement${r.count > 1 ? 's' : ''} trouvé${r.count > 1 ? 's' : ''}, dont ${r.upcoming} à venir`;
          out.classList.add('good');
          nm.hidden = false;
          const name = wizEl.querySelector('[name=name]');
          if (!name.value) name.value = (r.name || AY.newCalendar('', v.cal.url, []).cal.name).slice(0, 40);
        }, 350);
      };
      wizEl.querySelector('[data-add]').onclick = () => {
        if (!check) return;
        const r = AY.newCalendar(wizEl.querySelector('[name=name]').value, check.url, ctx.config.calendars || [], color);
        if (r.error) { out.textContent = r.error; out.className = 'cals-check ag-sub bad'; return; }
        window.ay.setConfig({ calendars: [...(ctx.config.calendars || []), r.cal] });
        wiz = null; check = null; color = null; drawWiz();
      };
    }

    // iCloud en écriture, export et import
    function drawB() {
      bEl.innerHTML = `<div class="ag-day">Ajouter dans iCloud depuis AyBar</div>
        ${cd.configured ? `<p class="ag-sub">Connecté : ${esc(cd.user)}</p>
          <select class="input" name="cal">${cd.calendars.map((c) => `<option value="${esc(c.url)}" ${c.url === cd.cal.url ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select>
          <p class="ed-hint">Les nouveaux événements peuvent aller dans ce calendrier (« Enregistrer dans »).</p>
          <button class="btn small" data-logout>Déconnecter iCloud</button>`
        : `<p class="ed-hint">Facultatif. Sur appleid.apple.com : Connexion et sécurité → Mots de passe pour app → créer « AyBar ».</p>
          <button class="btn small" data-apple>${Icons.get('external', 12)} Ouvrir appleid.apple.com</button>
          <form class="cals-icloud"><input class="input" name="user" placeholder="Identifiant Apple (e-mail)" autocomplete="off">
            <input class="input" name="pass" type="password" placeholder="Mot de passe pour app (xxxx-xxxx-xxxx-xxxx)" autocomplete="off">
            <button class="btn small primary">Connecter</button></form>
          <p class="ed-hint">Le mot de passe est chiffré sur ce PC. Il n'est jamais exporté.</p>`}
        <p class="ag-sub cals-msg">${esc(msg)}</p>
        <p class="ed-hint">Google et Outlook restent en lecture seule : y écrire demande une app validée par Google ou Microsoft.</p>
        <div class="ag-day">Agenda AyBar</div>
        <div class="cals-btns"><button class="btn small" data-export>Exporter (.ics)</button><button class="btn small" data-vcf>Importer des anniversaires (.vcf)</button></div>
        <small class="ag-vcf ag-sub"></small>`;
      const q = (s) => bEl.querySelector(s);
      if (q('[data-apple]')) q('[data-apple]').onclick = () => window.ay.open('https://appleid.apple.com/account/manage');
      if (q('.cals-icloud')) q('.cals-icloud').onsubmit = async (e) => {
        e.preventDefault();
        const f = e.target; msg = 'Connexion à iCloud…'; q('.cals-msg').textContent = msg;
        const r = await window.ay.caldavConnect(f.user.value, f.pass.value);
        msg = r.error || `${r.calendars.length} calendrier${r.calendars.length > 1 ? 's' : ''} iCloud trouvé${r.calendars.length > 1 ? 's' : ''}.`;
        if (!r.error) { cd = r; o.reload(); }
        drawB();
        if (r.error) { bEl.querySelector('[name=user]').value = f.user.value; }
      };
      if (q('[name=cal]')) q('[name=cal]').onchange = async (e) => { cd = await window.ay.caldavPick(e.target.value); o.reload(); };
      if (q('[data-logout]')) q('[data-logout]').onclick = async () => { cd = await window.ay.caldavLogout(); msg = ''; o.reload(); drawB(); };
      q('[data-export]').onclick = async () => {
        const r = await window.ay.calendarExport(C.toICS(events()));
        if (r) q('.ag-vcf').textContent = r.error || 'Enregistré : ' + r.path;
      };
      q('[data-vcf]').onclick = () => AY.agendaImportVcf(q('.ag-vcf'));
    }

    drawList(); drawWiz(); drawB();
    window.ay.caldavState().then((s) => { cd = s; drawB(); });
    return { update: drawList };
  };
})();
