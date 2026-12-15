// Agenda : éditeur d'événement (répétition, anniversaire, rappels, « cette fois / toutes ») et vue Calendriers
// (calendriers connectés, assistant Google / iCloud / Outlook, export .ics, import des anniversaires .vcf). Ouverts par agenda.js.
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
    const icloudCal = cd.configured && cd.calendars.find((c) => c.url === cd.write); // calendrier qui reçoit les nouveaux événements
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
    let dest = !src && icloudCal && ctx.config.agendaDest === 'icloud' ? 'icloud' : 'local', ask = null;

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
      if (f.quiet) d.quiet = f.quiet.checked;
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
          ${dest === 'icloud' ? '' : `<label class="ed-check"><input type="checkbox" name="quiet" ${d.quiet ? 'checked' : ''}> Ne pas mettre en avant</label>
          <p class="ed-hint">Pour ce qui n'est pas urgent : reste dans l'agenda avec ses rappels, mais pas sous l'heure ni dans la tuile Agenda.</p>`}
          ${!src && !bday && icloudCal ? `<label class="ed-l">Enregistrer dans</label><select class="input" name="dest"><option value="local">AyBar (ce PC)</option>
            <option value="icloud" ${dest === 'icloud' ? 'selected' : ''}>iCloud · ${esc(icloudCal.name)}</option></select>` : ''}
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
      if (d.quiet) out.quiet = true;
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
      // le choix « Enregistrer dans » est gardé pour les prochains événements (et l'ajout rapide)
      if (!src && icloudCal && d.kind !== 'birthday' && dest !== (ctx.config.agendaDest || 'local')) window.ay.setConfig({ agendaDest: dest });
      if (dest === 'icloud' && d.kind !== 'birthday') {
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

  // Événement iCloud (modification d'un événement simple, suppression) ou anniversaire d'un contact iCloud (lecture seule)
  function remoteView(right, e, back, reload) {
    const contact = e.ref && e.ref.contact, editable = !contact && !e.recur;
    const pad = (n) => String(n).padStart(2, '0'), st = new Date(e.start);
    const day = C.key(st), time = e.allDay ? '' : `${pad(st.getHours())}:${pad(st.getMinutes())}`;
    right.innerHTML = `<div class="ag-head"><button class="icon-btn" data-back title="Retour">${Icons.get('chevL', 15)}</button><span class="ag-title">${editable ? 'Modifier l\'événement' : esc(e.title)}</span></div>
      ${editable ? `<form class="ed" data-keep-scroll>
          <input class="input" name="title" maxlength="120" autocomplete="off" value="${esc(e.title)}">
          <div class="ed-row"><input class="input" type="date" name="date" required value="${day}"><input class="input" type="time" name="time" value="${time || '09:00'}" ${time ? '' : 'disabled'}></div>
          <label class="ed-check"><input type="checkbox" name="allday" ${time ? '' : 'checked'}> Toute la journée</label>
          <p class="ed-hint">${esc(e.sub)}. Enregistré dans iCloud : la modification arrive aussi sur ton iPhone. Le lieu, les notes et les alertes ne changent pas.</p>
          <small class="cal-err"></small></form>`
      : `<div class="ed"><p class="ed-hint">${esc(e.sub)}<br>${contact ? C.birthdayLine(e.ref, e.key, today()) : e.allDay ? 'Toute la journée' : st.toLocaleString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}</p>
        <p class="ed-hint">${contact ? 'Lu dans tes contacts iCloud. Pour changer la date, modifie la fiche du contact (Contacts sur iPhone, Mac ou icloud.com) : AyBar la relit dans l\'heure.'
          : 'Il se répète : pour le modifier, utilise Calendrier sur ton iPhone, ton Mac ou icloud.com. Supprimer retire aussi ses autres dates.'}</p><small class="cal-err"></small></div>`}
      ${contact ? '' : `<div class="ed-foot"><button class="btn small danger" data-del>Supprimer de iCloud</button>${editable ? '<button class="btn small primary" data-save>Enregistrer</button>' : ''}</div>`}`;
    right.querySelector('[data-back]').onclick = back;
    if (contact) return;
    const fail = (t) => { right.querySelector('.cal-err').textContent = t; };
    right.querySelector('[data-del]').onclick = async () => {
      const r = await window.ay.caldavDelete(e.href);
      if (r.error) return fail(r.error);
      reload(); back();
    };
    if (!editable) return;
    const f = right.querySelector('.ed');
    f.allday.onchange = () => { f.time.disabled = f.allday.checked; };
    const save = async () => {
      const title = f.title.value.trim();
      if (!title) { f.title.focus(); return fail('Écris un titre.'); }
      const b = right.querySelector('[data-save]'); b.disabled = true;
      const r = await window.ay.caldavUpdate({ href: e.href, title, date: f.date.value || day, time: f.allday.checked ? '' : f.time.value || '09:00' });
      b.disabled = false;
      if (r.error) return fail(r.error);
      reload(); back();
    };
    f.onsubmit = (ev) => { ev.preventDefault(); save(); };
    right.querySelector('[data-save]').onclick = save;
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
  // Les trois services sont présentés de la même façon : ce qu'ils permettent, trois étapes, un bouton, les champs.
  const PROV = {
    google: { name: 'Google', access: 'lecture seule', need: 'adresse secrète iCal', can: 'Google : lecture seule, par l\'adresse secrète iCal de ton agenda.', url: 'https://calendar.google.com/calendar/r/settings', open: 'Ouvrir les paramètres Google Agenda', steps: [
      'Ouvre les paramètres de Google Agenda (bouton ci-dessous).',
      'À gauche, clique sur ton agenda, puis sur « Intégrer l\'agenda ».',
      'Copie l\'« Adresse secrète au format iCal » et colle-la ici.'] },
    icloud: { name: 'iCloud', access: 'lecture et écriture', need: 'identifiant Apple et mot de passe pour app', can: 'iCloud : lecture et écriture, avec ton identifiant Apple et un mot de passe pour app.', url: 'https://appleid.apple.com/account/manage', open: 'Ouvrir appleid.apple.com', steps: [
      'Ouvre appleid.apple.com (bouton ci-dessous) et connecte-toi.',
      'Dans « Connexion et sécurité », ouvre « Mots de passe pour app » et crée-en un nommé « AyBar ».',
      'Entre ici ton identifiant Apple et ce mot de passe.'] },
    outlook: { name: 'Outlook', access: 'lecture seule', need: 'lien ICS publié', can: 'Outlook : lecture seule, par le lien ICS publié de ton calendrier.', url: 'https://outlook.live.com/calendar/0/options/calendar/SharedCalendars', open: 'Ouvrir les calendriers partagés Outlook', steps: [
      'Ouvre Paramètres → Calendrier → Calendriers partagés (bouton ci-dessous).',
      'Sous « Publier un calendrier », choisis le calendrier et « Peut afficher tous les détails », puis « Publier ».',
      'Copie le lien ICS et colle-le ici.'] },
  };
  const COLORS = ['#7d7aff', '#30d158', '#ff9f0a', '#ff453a', '#64d2ff', '#ffd60a'];
  const plural = (n, w) => `${n} ${w}${n > 1 ? 's' : ''}`;

  AY.agendaCalendars = (right, ctx, o) => {
    let wiz = null, check = null, color = null, msg = '', pushMsg = '';
    let destNow = ''; // choix fait ici, avant que la config ne revienne du processus principal
    const dest = () => destNow || (ctx.config.agendaDest === 'icloud' ? 'icloud' : 'local');
    const mine = () => events().filter((e) => e.kind === 'event'); // les anniversaires restent dans AyBar
    let ic = o.remote().icloud || { configured: false };
    right.innerHTML = `<div class="ag-head"><button class="icon-btn" data-back title="Retour">${Icons.get('chevL', 15)}</button><span class="ag-title">Calendriers</span>
        <button class="btn small" data-reload>${Icons.get('refresh', 13)} Actualiser</button></div>
      <div class="cals-cols" data-keep-scroll><div class="cals-a"><div class="cals-list"></div>
        <div class="ag-day">Agenda AyBar</div>
        <div class="cals-btns"><button class="btn small" data-export>Exporter (.ics)</button><button class="btn small" data-vcf>Importer des anniversaires (.vcf)</button></div>
        <small class="ag-vcf ag-sub"></small></div>
      <div class="cals-wiz"></div></div>`;
    const listEl = right.querySelector('.cals-list'), wizEl = right.querySelector('.cals-wiz');
    const q = (s) => right.querySelector(s);
    q('[data-back]').onclick = o.back;
    q('[data-reload]').onclick = () => o.reload();
    q('[data-export]').onclick = async () => {
      const r = await window.ay.calendarExport(C.toICS(events()));
      if (r) q('.ag-vcf').textContent = r.error || 'Enregistré : ' + r.path;
    };
    q('[data-vcf]').onclick = () => AY.agendaImportVcf(q('.ag-vcf'));
    const setIcloud = async (patch) => { ic = await window.ay.caldavSet(patch); drawList(); o.reload(); };

    // Un compte : nom, service et accès, état, puis ses calendriers à cocher avec leur couleur
    const account = (a) => `<section class="acc">
        <div class="acc-h"><span class="acc-n ellipsis">${esc(a.name)}</span><span class="acc-svc">${a.service}</span>
          <button class="icon-btn" ${a.rm} title="${a.rmTitle}">${Icons.get('trash', 13)}</button></div>
        <p class="acc-st ${a.bad ? 'bad' : ''}">${a.state}</p>
        ${a.cals.map((c) => `<label class="acc-cal"><input type="checkbox" ${c.on ? 'checked' : ''} ${c.attr}><i style="background:${c.color}"></i><span class="ellipsis">${esc(c.name)}</span>${quietBtn(c.url)}</label>`).join('')}
        ${a.extra || ''}</section>`;
    // calendrier « pas mis en avant » : ses événements restent dans l'agenda mais jamais sous l'heure ni dans la tuile Agenda
    const quietBtn = (url) => { const q = (ctx.config.quietCals || []).includes(url);
      return `<button type="button" class="acc-q ${q ? 'on' : ''}" data-quiet="${esc(url)}" aria-pressed="${q}" title="${q ? 'Ses événements ne sont jamais montrés sous l\'heure ni dans la tuile Agenda. Clique pour les remettre.' : 'Clique si ce calendrier n\'est pas urgent : ses événements ne seront plus montrés sous l\'heure ni dans la tuile Agenda.'}">${q ? 'Pas mis en avant' : 'Mis en avant'}</button>`; };
    const stateOf = (s, loading) => (!s ? (loading ? 'Lecture en cours…' : 'Pas encore lu')
      : s.error ? esc(s.error) : `${plural(s.count, 'événement')} · lu à ${AY.fmt.time(s.ok)}`);

    function drawList() {
      const cals = ctx.config.calendars || [], st = o.remote().status || [], loading = o.loading();
      q('[data-reload]').classList.toggle('spin', loading);
      const accs = cals.map((c, i) => {
        const s = !c.off && st.find((x) => x.url === c.url);
        return { sortKey: AY.calendarService(c.url), name: c.name || 'Calendrier', service: AY.calendarService(c.url) + ' · lecture seule', rm: `data-rm="${i}"`, rmTitle: 'Retirer',
          bad: s && s.error, state: c.off ? 'Décoché : AyBar ne le lit pas' : stateOf(s, loading),
          cals: [{ on: !c.off, color: c.color || COLORS[i % COLORS.length], name: c.name || 'Calendrier', attr: `data-sub="${i}"`, url: c.url }] };
      });
      if (ic.configured) {
        const on = ic.calendars.filter((c) => c.on), ct = ic.contacts;
        accs.push({ sortKey: 'iCloud', name: ic.user, service: 'iCloud · lecture et écriture', rm: 'data-logout', rmTitle: 'Déconnecter iCloud',
          bad: ic.status && ic.status.error, state: on.length ? stateOf(ic.status, loading) : 'Aucun calendrier coché : AyBar ne lit rien',
          cals: ic.calendars.map((c) => ({ ...c, attr: `data-ical="${esc(c.url)}"` })),
          extra: `${on.length ? `<label class="acc-row"><span>Ajouter les nouveaux événements dans<small>${dest() === 'icloud' ? 'Ils arrivent aussi sur ton iPhone, et tu peux les modifier ici' : 'Ils restent sur ce PC : ton iPhone ne les voit pas'}</small></span><select class="input" name="write">
              <option value="" ${dest() === 'local' ? 'selected' : ''}>AyBar (ce PC)</option>
              ${on.map((c) => `<option value="${esc(c.url)}" ${dest() === 'icloud' && c.url === ic.write ? 'selected' : ''}>iCloud · ${esc(c.name)}</option>`).join('')}</select></label>
            ${mine().length ? `<div class="acc-row"><span>${plural(mine().length, 'événement')} AyBar sur ce PC seulement<small class="acc-push">${esc(pushMsg) || 'Les envoyer dans iCloud les rend visibles sur ton iPhone'}</small></span>
              <button class="btn small" data-push ${dest() === 'icloud' ? '' : 'hidden'}>Envoyer dans iCloud</button></div>` : pushMsg ? `<p class="acc-st">${esc(pushMsg)}</p>` : ''}` : ''}
            <div class="acc-row"><span>Anniversaires des contacts<small class="${ct && ct.error ? 'bad' : ''}">${!ic.birthdays ? 'Coupé : les contacts ne sont pas lus'
              : !ct ? 'Lecture des contacts…' : ct.error ? esc(ct.error) : `${plural(ct.count, 'contact')} avec une date de naissance · lecture seule`}</small></span>
              ${ic.birthdays ? quietBtn('icloud-contacts') : ''}<button class="switch ${ic.birthdays ? 'on' : ''}" data-bdays role="switch" aria-checked="${!!ic.birthdays}"></button></div>` });
      }
      accs.sort((a, b) => a.sortKey.localeCompare(b.sortKey));
      ctx.set(listEl, `<div class="ag-day">Calendriers connectés</div>${accs.length ? accs.map(account).join('')
        : '<p class="ag-sub cals-empty">Aucun calendrier connecté. Choisis un service à droite : ses événements s\'afficheront dans la grille, à côté de ceux d\'AyBar.</p>'}`);
      listEl.querySelectorAll('[data-rm]').forEach((b) => (b.onclick = () => window.ay.setConfig({ calendars: cals.filter((_, i) => i !== +b.dataset.rm) })));
      listEl.querySelectorAll('[data-sub]').forEach((b) => (b.onchange = () => window.ay.setConfig({ calendars: cals.map((c, i) => (i === +b.dataset.sub ? { ...c, off: !b.checked } : c)) })));
      listEl.querySelectorAll('[data-ical]').forEach((b) => (b.onchange = () => setIcloud({ on: [...listEl.querySelectorAll('[data-ical]:checked')].map((x) => x.dataset.ical) })));
      // « Ajouter les nouveaux événements dans » : AyBar (ce PC) ou un calendrier iCloud
      const w = listEl.querySelector('[name=write]');
      if (w) w.onchange = () => { destNow = w.value ? 'icloud' : 'local'; window.ay.setConfig({ agendaDest: destNow }); if (w.value) setIcloud({ write: w.value }); else drawList(); };
      const push = listEl.querySelector('[data-push]');
      if (push) push.onclick = async () => {
        // un par un : chaque événement envoyé est retiré de ce PC, un échec laisse le reste en place (rien en double)
        push.disabled = true;
        let n = 0, error = '';
        for (const ev of mine()) {
          const r = await window.ay.caldavPut(ev.id, C.toICS([ev]));
          if (r.error) { error = r.error; break; }
          saveEvents(events().filter((x) => x.id !== ev.id)); n++;
        }
        pushMsg = (n ? `${plural(n, 'événement')} envoyé${n > 1 ? 's' : ''} dans iCloud.` : '') + (error ? ' ' + error : '');
        drawList(); o.reload();
      };
      const bd = listEl.querySelector('[data-bdays]'); if (bd) bd.onclick = () => setIcloud({ birthdays: !ic.birthdays });
      listEl.querySelectorAll('[data-quiet]').forEach((b) => (b.onclick = (e) => {
        e.preventDefault();
        const l = ctx.config.quietCals || [], u = b.dataset.quiet;
        window.ay.setConfig({ quietCals: l.includes(u) ? l.filter((x) => x !== u) : [...l, u] });
      }));
      const lo = listEl.querySelector('[data-logout]'); if (lo) lo.onclick = async () => { ic = await window.ay.caldavLogout(); msg = ''; drawList(); drawWiz(); o.reload(); };
    }

    function drawWiz() {
      const p = wiz && PROV[wiz];
      wizEl.innerHTML = `<div class="ag-day">Ajouter un calendrier</div>
        <div class="seg cals-prov">${Object.entries(PROV).map(([k, v]) => `<button data-prov="${k}" class="${wiz === k ? 'on' : ''}">${v.name}</button>`).join('')}</div>
        ${!p ? `<table class="cals-cmp"><thead><tr><th>Service</th><th>Accès</th><th>Il faut</th></tr></thead><tbody>
            ${Object.values(PROV).map((v) => `<tr><td>${v.name}</td><td>${v.access}</td><td>${v.need}</td></tr>`).join('')}</tbody></table>
          <p class="ed-hint">Choisis le service de ton agenda ci-dessus. Tu peux en connecter plusieurs.</p>`
        : `<p class="cals-can">${p.can}</p>
          <ol class="cals-steps">${p.steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>
          <button class="btn small" data-open>${Icons.get('external', 12)} ${p.open}</button>
          ${wiz === 'icloud' ? (ic.configured ? `<p class="ag-sub">Connecté : ${esc(ic.user)}. Un seul compte iCloud à la fois : déconnecte-le à gauche pour en changer.</p>`
            : `<form class="cals-icloud"><input class="input" name="user" placeholder="Identifiant Apple (e-mail)" autocomplete="off">
              <input class="input" name="pass" type="password" placeholder="Mot de passe pour app (xxxx-xxxx-xxxx-xxxx)" autocomplete="off">
              <button class="btn small primary">Connecter</button></form>`)
            + `<p class="ag-sub cals-msg">${esc(msg)}</p>
              <p class="ed-hint">Actualisé toutes les ${ctx.config.calendarRefresh || 15} min (Réglages → Agenda). Le mot de passe est chiffré sur ce PC et n'est jamais exporté.</p>`
          : `<input class="input" name="url" placeholder="Colle le lien ici (https://… ou webcal://…)" autocomplete="off" spellcheck="false">
          <p class="cals-check ag-sub"></p>
          <div class="cals-name" hidden><input class="input" name="name" maxlength="40" placeholder="Nom">
            <span class="cals-colors">${COLORS.map((c) => `<button data-color="${c}" style="background:${c}" title="Couleur"></button>`).join('')}</span>
            <button class="btn small primary" data-add>Ajouter</button></div>
          <p class="ed-hint">Actualisé toutes les ${ctx.config.calendarRefresh || 15} min (Réglages → Agenda). AyBar affiche ces événements sans pouvoir les changer.</p>`}`}`;
      wizEl.querySelectorAll('[data-prov]').forEach((b) => (b.onclick = () => {
        wiz = wiz === b.dataset.prov ? null : b.dataset.prov; check = null; msg = ''; drawWiz();
        const f = wizEl.querySelector('[name=url], [name=user]'); if (f) f.focus();
      }));
      if (!p) return;
      wizEl.querySelector('[data-open]').onclick = () => window.ay.open(p.url);
      if (wiz === 'icloud') {
        const form = wizEl.querySelector('.cals-icloud');
        if (form) form.onsubmit = async (e) => {
          e.preventDefault();
          const user = form.user.value;
          msg = 'Connexion à iCloud…'; wizEl.querySelector('.cals-msg').textContent = msg;
          const r = await window.ay.caldavConnect(user, form.pass.value);
          msg = r.error || `${plural(r.calendars.length, 'calendrier')} iCloud trouvé${r.calendars.length > 1 ? 's' : ''}, tous cochés.`;
          if (!r.error) { ic = r; drawList(); o.reload(); }
          drawWiz();
          if (r.error) wizEl.querySelector('[name=user]').value = user;
        };
        return;
      }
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

    drawList(); drawWiz();
    if (!o.remote().icloud) window.ay.caldavState().then((s) => { ic = s; drawList(); });
    // relecture terminée : l'état iCloud (cases, contacts, erreurs) vient avec les événements
    return { update: () => { if (!o.loading() && o.remote().icloud) ic = o.remote().icloud; drawList(); } };
  };
})();
