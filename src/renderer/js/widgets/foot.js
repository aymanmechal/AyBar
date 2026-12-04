// Widget Foot (facultatif) : une ou plusieurs équipes suivies, lues sur ESPN par le processus principal (features/foot).
// Tuile : blason, score en direct, sinon prochain match à 7 jours, sinon dernier résultat. Panneau : direct, 5 prochains
// matchs, 5 derniers résultats, classement, et gestion des équipes (recherche, rappels, agenda, alertes « But ! »).
(() => {
  const { esc, fmt } = AY;
  Icons.add({
    ball: '<circle cx="12" cy="12" r="10"/><path d="m12 7 4.8 3.5-1.8 5.6H9l-1.8-5.6z"/><path d="M12 2v5M21.6 9.4l-4.8 1.1M18 20.2l-3-4.1M6 20.2l3-4.1M2.4 9.4l4.8 1.1"/>',
  });
  const FOTMOB = 'https://www.fotmob.com/fr';
  let st = { teams: [], problem: null };
  let loaded = false;
  const set = (s) => { st = s; loaded = true; AY.bus.emit('foot'); };
  window.ay.footState().then(set).catch((e) => console.error('foot', e));
  window.ay.onFoot(set);
  // alertes du processus principal (rappel, but, score final) : bulle de l'agenda, à la couleur de l'équipe
  window.ay.onFootAlert((a) => AY.agendaToast({ title: a.title, body: a.body }, { color: a.color ? '#' + a.color : '', crest: a.crest }));
  window.ay.onFootShow(() => { const el = document.querySelector('.w-foot'); if (el) AY.togglePanel('foot', el, true); });

  const DAY = 864e5;
  const upcoming = (t) => t.fixtures.filter((m) => m.state === 'pre' && !m.off && m.start > Date.now() - 3 * 36e5);
  const live = (t) => t.fixtures.filter((m) => m.state === 'in');
  const lastResult = (t) => [...t.fixtures.filter((m) => m.state === 'post' && m.score), ...t.results].sort((a, b) => b.start - a.start)[0];
  const vs = (m, short) => (m.home ? 'vs ' : 'à ') + (short ? m.opp.short : m.opp.name);
  const us = (m) => (m.score ? `${m.score[0]}–${m.score[1]}` : '');
  const minute = (m) => (m.half ? 'Mi-temps' : m.clock || m.detail);
  // Anti-spoil (une équipe ou toutes) : score masqué tant que « Voir le score » n'a pas été cliqué pour ce match
  const noSpoil = (t) => !!(st.noSpoil || t.nospoil);
  const seen = () => new Set(AY.store.get('foot.seen', []));
  const masked = (t, m) => noSpoil(t) && !seen().has(m.id);
  const reveal = (id) => { AY.store.set('foot.seen', [...seen(), id].slice(-200)); AY.bus.emit('foot'); };
  // « 21:00 », « demain 21:00 », « sam 21:00 », « 14 déc. » (au-delà d'une semaine) ; heure inconnue : le jour seul
  function when(m) {
    const d = new Date(m.start), k = fmt.dayKey(d), t = m.timeValid ? ' ' + fmt.time(d) : '';
    if (k === fmt.dayKey(Date.now())) return m.timeValid ? 'auj.' + t : "aujourd'hui";
    if (k === fmt.dayKey(Date.now() + DAY)) return 'demain' + t;
    if (m.start - Date.now() < 6 * DAY) return d.toLocaleDateString('fr-FR', { weekday: 'short' }).replace('.', '') + t;
    return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
  }
  const dateLong = (ts) => (fmt.dayKey(ts) === fmt.dayKey(Date.now()) ? "Aujourd'hui" : fmt.dayKey(ts) === fmt.dayKey(Date.now() + DAY) ? 'Demain'
    : fmt.cap(new Date(ts).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' })));
  const crest = (t, size) => (t.crest ? `<img class="ft-crest" src="${esc(t.crest)}" width="${size}" height="${size}" alt="">`
    : `<span class="ft-nocrest" style="width:${size}px;height:${size}px;background:${t.color ? '#' + t.color : 'var(--hover)'}">${esc((t.abbr || t.name).slice(0, 3))}</span>`);

  // Ce que montre la tuile : un match en direct, sinon le prochain match à 7 jours, sinon le dernier résultat
  function pick() {
    for (const t of st.teams) { const m = live(t)[0]; if (m) return { t, m, kind: 'live' }; }
    const soon = st.teams.map((t) => ({ t, m: upcoming(t)[0] })).filter((x) => x.m && x.m.start - Date.now() < 7 * DAY).sort((a, b) => a.m.start - b.m.start)[0];
    if (soon) return { ...soon, kind: 'next' };
    const last = st.teams.map((t) => ({ t, m: lastResult(t) })).filter((x) => x.m).sort((a, b) => b.m.start - a.m.start)[0];
    if (last) return { ...last, kind: 'last' };
    const later = st.teams.map((t) => ({ t, m: upcoming(t)[0] })).find((x) => x.m);
    return later ? { ...later, kind: 'next' } : st.teams[0] ? { t: st.teams[0], kind: 'none' } : null;
  }

  // ---------- Tuile ----------
  function drawTile(el, ctx) {
    const p = pick();
    el.classList.toggle('ft-on-air', !!p && p.kind === 'live');
    if (!p) {
      ctx.set(el, `${Icons.get('ball', 20, 'style="color:var(--fg2)"')}<div class="t-col"><span class="t-val">Foot</span><span class="t-sub">Choisir une équipe</span></div>`);
      el.dataset.tip = 'Foot · aucune équipe suivie';
      return;
    }
    const { t, m, kind } = p;
    const off = st.problem && st.problem.offline ? ' · hors ligne' : '';
    let val, sub;
    if (kind === 'live' && masked(t, m)) { val = esc(vs(m, true)); sub = `<span class="ft-min">${esc(minute(m))}</span> · score masqué`; }
    else if (kind === 'live') { val = `<b class="ft-tscore">${us(m)}</b>`; sub = `<span class="ft-min">${esc(minute(m))}</span> · ${esc(vs(m, true))}`; }
    else if (kind === 'next') { val = esc(vs(m, true)); sub = esc(when(m)); }
    else if (kind === 'last' && masked(t, m)) { val = esc(vs(m, true)); sub = 'Terminé · score masqué'; }
    else if (kind === 'last') { val = `<span class="ft-res r-${m.result}">${m.result}</span> ${us(m)}`; sub = esc(vs(m, true)); }
    else { val = esc(t.name); sub = t.at ? 'Aucun match annoncé' : 'Chargement…'; }
    ctx.set(el, `${crest(t, 24)}<div class="t-col"><span class="t-val ellipsis">${val}</span><span class="t-sub ellipsis">${sub}${off}</span></div>`);
    el.dataset.tip = st.teams.map((x) => {
      const l = live(x)[0], n = upcoming(x)[0];
      return `${x.name} : ${l ? `${masked(x, l) ? '' : us(l) + ' '}${minute(l)} ${vs(l)}` : n ? `${vs(n)} · ${when(n)}` : 'rien à venir'}`;
    }).join('\n') + off;
  }

  // ---------- Panneau : une équipe ----------
  const res = (m) => `<span class="ft-res r-${m.result}" title="${{ V: 'Victoire', N: 'Nul', D: 'Défaite' }[m.result]}">${m.result}</span>`;
  const scorers = (m, ours) => m.goals.filter((g) => g.ours === ours).map((g) => `${esc(g.name)} ${esc(g.min)}${g.pen ? ' (pen.)' : ''}${g.og ? ' (csc)' : ''}`).join(', ');
  const seeBtn = (id, what = 'le score') => `<button class="btn small ft-see" data-see="${esc(id)}">Voir ${what}</button>`;
  function liveBlock(t, m) {
    const hide = masked(t, m), home = m.home ? t.name : m.opp.name, away = m.home ? m.opp.name : t.name;
    const [hs, as] = m.home ? m.score || [0, 0] : [...(m.score || [0, 0])].reverse();
    const hg = scorers(m, m.home), ag = scorers(m, !m.home);
    return `<div class="ft-live" style="--team:${t.color ? '#' + t.color : 'var(--fg)'}">
      <div class="ft-live-h"><span class="ft-min">${esc(minute(m))}</span><span>${esc(m.comp)}</span><span>En direct</span></div>
      <div class="ft-live-s"><span class="ellipsis">${esc(home)}</span>${hide ? seeBtn(m.id) : `<b class="num">${hs}–${as}</b>`}<span class="ellipsis">${esc(away)}</span></div>
      ${!hide && (hg || ag) ? `<div class="ft-live-g"><span>${hg}</span><span>${ag}</span></div>` : ''}</div>`;
  }
  const fixtureRow = (m) => `<div class="ft-row">
      <span class="ft-when num">${esc(dateLong(m.start))}<small>${m.timeValid ? fmt.time(m.start) : 'heure à venir'}</small></span>
      <span class="ft-what"><span class="ellipsis">${esc(vs(m))}</span><small class="ellipsis">${esc([m.comp, m.home ? 'domicile' : 'extérieur', m.tv.join(', ')].filter(Boolean).join(' · '))}</small></span></div>`;
  const resultRow = (t) => (m) => `<div class="ft-row">${masked(t, m) ? '<span class="ft-res ft-hid"></span><b class="ft-sc"></b>' : `${res(m)}<b class="ft-sc num">${us(m)}</b>`}
      <span class="ft-what"><span class="ellipsis">${esc(vs(m))}</span><small class="ellipsis">${esc(m.comp)} · ${esc(dateLong(m.start))}</small></span>${masked(t, m) ? seeBtn(m.id) : ''}</div>`;
  // en anti-spoil, le classement trahit les derniers résultats : masqué jusqu'au clic, et de nouveau après le match suivant
  const tableKey = (t) => `table:${t.id}:${(lastResult(t) || {}).id || ''}`;
  const tableHidden = (t) => noSpoil(t) && !seen().has(tableKey(t));
  function table(t) {
    const tb = t.table, i = tb ? tb.rows.findIndex((r) => r.id === t.id) : -1;
    if (i < 0) return '';
    if (tableHidden(t)) return AY.ui.sec(`Classement · ${esc(tb.league)}`, `<div class="ft-row"><span class="ft-what"><span>Masqué par l'anti-spoil</span><small>Les points donnent les derniers résultats.</small></span>${seeBtn(tableKey(t), 'le classement')}</div>`);
    const from = Math.max(0, Math.min(i - 2, tb.rows.length - 5));
    return AY.ui.sec(`Classement · ${esc(tb.league)}`, `<table class="ft-table"><tr><th>#</th><th>Équipe</th><th>J</th><th>Diff.</th><th>Pts</th></tr>${tb.rows.slice(from, from + 5).map((r) =>
      `<tr class="${r.id === t.id ? 'me' : ''}"><td class="num">${r.rank}</td><td class="ellipsis">${esc(r.name)}</td><td class="num">${r.played}</td><td class="num">${r.diff > 0 ? '+' : ''}${r.diff}</td><td class="num"><b>${r.points}</b></td></tr>`).join('')}</table>`);
  }
  const skeleton = () => `<div class="ft-sk">${'<i></i>'.repeat(6)}</div>`;
  function teamView(t) {
    const tb = t.table && t.table.rows.find((r) => r.id === t.id);
    const head = `<div class="ft-team" style="--team:${t.color ? '#' + t.color : 'var(--fg)'}">${crest(t, 30)}
      <span class="ft-name"><b class="ellipsis">${esc(t.name)}</b><small>${tb && !tableHidden(t) ? `${tb.rank}${tb.rank === 1 ? 'er' : 'e'} · ${tb.points} pts · ${esc(t.table.league)}` : esc(t.comp || '')}${noSpoil(t) ? ' · anti-spoil' : ''}</small></span>
      <button class="btn small" data-fotmob="${esc(t.id)}" title="${t.fotmob ? esc(t.fotmob) : 'Accueil de FotMob (colle la page de l\'équipe dans « Équipes »)'}">Ouvrir dans FotMob</button></div>`;
    if (!t.at) return head + (st.problem ? `<p class="ft-note">${esc(st.problem.text)} : matchs pas encore lus. AyBar réessaie dans 10 min.</p>` : skeleton());
    const next = upcoming(t).slice(0, 5), past = [...t.fixtures.filter((m) => m.state === 'post' && m.score), ...t.results]
      .filter((m, i, a) => a.findIndex((x) => x.id === m.id) === i).sort((a, b) => b.start - a.start).slice(0, 5);
    return head + live(t).map((m) => liveBlock(t, m)).join('')
      + AY.ui.sec('À venir', next.length ? next.map(fixtureRow).join('') : '<p class="ft-note">ESPN n\'annonce aucun match pour le moment.</p>')
      + AY.ui.sec('Derniers résultats', past.length ? past.map(resultRow(t)).join('') : '<p class="ft-note">Pas encore de résultat cette saison.</p>')
      + table(t);
  }

  // ---------- Panneau : équipes suivies ----------
  const MINUTES = [15, 30, 60, 120];
  const sw = (on, k, id, label, off) => `<button class="switch ${on && !off ? 'on' : ''}" data-opt="${k}" data-team="${esc(id)}" role="switch" aria-checked="${!!on && !off}" aria-label="${label}" ${off ? 'disabled' : ''}></button>`;
  const cut = '<small>coupé par l\'anti-spoil</small>';
  function manageView(found) {
    const list = st.teams.map((t) => `<div class="ft-follow" data-row="${esc(t.id)}">
        <div class="ft-follow-h">${crest(t, 22)}<b class="ellipsis">${esc(t.name)}</b><small class="ellipsis">${esc(t.comp || t.league)}</small><button class="btn small danger" data-rm="${esc(t.id)}">Retirer</button></div>
        <label class="ft-opt"><span>Rappels des matchs</span><select class="ft-sel" data-min="${esc(t.id)}" ${t.remind ? '' : 'disabled'}>${MINUTES.map((n) => `<option value="${n}" ${n === (t.remind || 30) ? 'selected' : ''}>${n < 60 ? n + ' min' : n / 60 + ' h'} avant</option>`).join('')}</select>${sw(t.remind, 'remind', t.id, 'Rappels des matchs')}</label>
        <label class="ft-opt"><span>Afficher les matchs dans l'agenda</span>${sw(t.agenda, 'agenda', t.id, 'Afficher les matchs dans l\'agenda')}</label>
        <label class="ft-opt"><span>Anti-spoil<small>Scores et résultats masqués jusqu'à « Voir le score »</small></span>${st.noSpoil ? '<small class="muted">toutes les équipes</small>' : sw(t.nospoil, 'nospoil', t.id, 'Anti-spoil')}</label>
        <label class="ft-opt"><span>Notification « But ! »${noSpoil(t) ? cut : ''}</span>${sw(t.goals, 'goals', t.id, 'Notification But', noSpoil(t))}</label>
        <label class="ft-opt"><span>Score final${noSpoil(t) ? cut : ''}</span>${sw(t.final, 'final', t.id, 'Score final', noSpoil(t))}</label>
        <label class="ft-opt ft-url"><span>Page FotMob</span><input data-fm="${esc(t.id)}" value="${esc(t.fotmob || '')}" placeholder="https://www.fotmob.com/fr/teams/…" spellcheck="false"></label>
      </div>`).join('');
    const results = found ? found.error ? `<p class="ft-note bad">${esc(found.error)} : recherche impossible. Réessaie quand la connexion revient.</p>`
      : found.items.length ? found.items.map((x) => `<div class="ft-found"><span class="ft-what"><span class="ellipsis">${esc(x.name)}</span><small class="ellipsis">${esc([x.comp, x.place !== x.name ? x.place : ''].filter(Boolean).join(' · '))}</small></span>
          ${st.teams.some((t) => t.id === x.id) ? '<span class="muted small">Suivie</span>' : `<button class="btn small primary" data-add="${esc(x.id)}">Suivre</button>`}</div>`).join('')
        : `<p class="ft-note">Aucune équipe « ${esc(found.q)} » chez ESPN. Essaie le nom anglais ou le nom de la ville (ex. Bayern Munich, Lyon).</p>` : '';
    const all = `<label class="ft-opt ft-all"><span>Anti-spoil pour toutes les équipes<small>Pour regarder un match en différé : ni score ni résultat dans la tuile, le panneau, l'agenda et les notifications</small></span>
        <button class="switch ${st.noSpoil ? 'on' : ''}" data-nospoil role="switch" aria-checked="${!!st.noSpoil}" aria-label="Anti-spoil pour toutes les équipes"></button></label>`;
    return (st.teams.length ? AY.ui.sec('Équipes suivies', all + list) : `<p class="ft-intro">Aucune équipe suivie. Cherche un club par son nom : AyBar lit ses matchs sur ESPN, sans compte. Rappel 30 min avant chaque match, à régler ensuite.</p>`)
      + AY.ui.sec('Ajouter une équipe', `<form class="ft-search"><input name="q" placeholder="Nom du club, ex. Barcelona" autocomplete="off" spellcheck="false"><button class="btn small">Chercher</button></form>
        ${found ? '' : '<div class="ft-ex"><span class="muted small">Exemples :</span><button class="btn small" data-ex="Barcelona">Barcelona</button><button class="btn small" data-ex="Lens">Lens</button><button class="btn small" data-ex="Arsenal">Arsenal</button></div>'}
        <div class="ft-results" data-keep-scroll>${results}</div>`);
  }

  function panel(p, ctx) {
    let view = st.teams.length ? 'team' : 'manage', found = null, searching = false;
    let tab = AY.store.get('foot.tab', '');
    const save = (teams) => window.ay.setConfig({ footTeams: teams });
    const patch = (id, o) => save(st.teams.map(({ crest: _c, at: _a, fixtures: _f, results: _r, table: _t, ...t }) => (t.id === id ? { ...t, ...o } : t)));
    const bare = () => st.teams.map(({ crest: _c, at: _a, fixtures: _f, results: _r, table: _t, ...t }) => t);
    async function search(q) {
      searching = true; found = null; draw();
      const r = await window.ay.footSearch(q);
      searching = false; found = { q, ...r, items: r.items || [] }; draw();
    }
    function draw() {
      const typed = p.querySelector('.ft-search [name=q]'), q = typed ? typed.value : '';
      const v = st.teams.length ? view : 'manage';
      const cur = st.teams.find((t) => t.id === tab) || st.teams[0];
      const pr = st.problem, at = Math.max(0, ...st.teams.map((t) => t.at));
      p.innerHTML = AY.ui.head(cur ? crest(cur, 18) : Icons.get('ball', 18), 'Foot', '',
        `${st.teams.length ? `<button class="btn small" data-view>${v === 'manage' ? 'Matchs' : 'Équipes'}</button>` : ''}<button class="icon-btn" data-refresh title="Relire maintenant">${Icons.get('refresh', 15)}</button>`)
        + (pr ? `<p class="ft-problem">${esc(pr.offline ? 'Hors ligne' : pr.text)}${at ? ` · données de ${fmt.time(at)}` : ''} · nouvel essai dans 10 min</p>` : '')
        + (v === 'team' && st.teams.length > 1 ? `<div class="ft-tabs">${st.teams.map((t) => `<button class="${t === cur ? 'on' : ''}" data-tab="${esc(t.id)}">${esc(t.name)}${live(t).length ? ' <i class="ft-dot"></i>' : ''}</button>`).join('')}</div>` : '')
        + `<div class="ft-body" data-keep-scroll>${v === 'team' ? teamView(cur) : manageView(searching ? null : found)}${searching ? '<p class="ft-note">Recherche sur ESPN…</p>' : ''}</div>`
        + AY.ui.foot(`Source : ESPN${at ? ' · lu à ' + fmt.time(at) : ''}`);
      const input = p.querySelector('.ft-search [name=q]');
      if (input) { input.value = q || (found && found.q) || ''; if (!st.teams.length) setTimeout(() => input.focus(), 50); }
    }
    // #panel est permanent : ces écouteurs partent avec le panneau, sinon un bouton data-view d'un autre panneau
    // (Image / Vidéo de Média) redessinait Foot par-dessus
    const ac = new AbortController(), on = { signal: ac.signal };
    p.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.view != null) { view = view === 'manage' && st.teams.length ? 'team' : 'manage'; draw(); }
      else if (b.dataset.refresh != null) { b.disabled = true; window.ay.footRefresh().then(set); }
      else if (b.dataset.tab) { tab = b.dataset.tab; AY.store.set('foot.tab', tab); draw(); }
      else if (b.dataset.fotmob) { const t = st.teams.find((x) => x.id === b.dataset.fotmob); window.ay.open((t && t.fotmob) || FOTMOB); }
      else if (b.dataset.ex) search(b.dataset.ex);
      else if (b.dataset.see) reveal(b.dataset.see);
      else if (b.dataset.nospoil != null) window.ay.setConfig({ footNoSpoil: !st.noSpoil });
      else if (b.dataset.add) {
        const x = found.items.find((i) => i.id === b.dataset.add);
        tab = x.id; AY.store.set('foot.tab', tab);
        save([...bare(), { id: x.id, name: x.name, abbr: x.abbr, league: x.league, comp: x.comp, color: x.color, logo: x.logo, remind: 30, agenda: false, goals: false, final: false, nospoil: false, fotmob: '' }]);
        found = null; view = 'team';
        document.activeElement.blur(); // le panneau se redessine dès que l'équipe arrive (pas pendant une saisie)
      } else if (b.dataset.rm) save(bare().filter((t) => t.id !== b.dataset.rm));
      else if (b.dataset.opt) {
        const t = st.teams.find((x) => x.id === b.dataset.team), k = b.dataset.opt;
        patch(t.id, { [k]: k === 'remind' ? (t.remind ? 0 : +p.querySelector(`[data-min="${t.id}"]`).value || 30) : !t[k] });
      }
    }, on);
    p.addEventListener('submit', (e) => { e.preventDefault(); const q = e.target.q.value.trim(); if (q.length >= 2) search(q); }, on);
    p.addEventListener('change', (e) => {
      const s = e.target;
      if (s.dataset.min) patch(s.dataset.min, { remind: +s.value });
      else if (s.dataset.fm != null) {
        const v = s.value.trim();
        if (v && !/^https:\/\/(www\.)?fotmob\.com\//.test(v)) { s.setCustomValidity('Adresse de fotmob.com attendue'); s.reportValidity(); return; }
        s.setCustomValidity(''); patch(s.dataset.fm, { fotmob: v });
      }
    }, on);
    draw();
    // redessiné à chaque nouvel état, sauf pendant une saisie (recherche, page FotMob)
    const off = ctx.bus.on('foot', () => { const a = document.activeElement; if (!(a && p.contains(a) && a.matches('input'))) draw(); });
    return () => { off(); ac.abort(); };
  }

  AY.register({
    id: 'foot', icon: 'ball', name: 'Foot', category: 'Sport', panelWidth: 360, tile: true,
    render(el, ctx) {
      const draw = () => drawTile(el, ctx);
      if (loaded) draw(); else ctx.set(el, `${Icons.get('ball', 20, 'style="color:var(--fg2)"')}<div class="t-col"><span class="t-val">Foot</span><span class="t-sub">Chargement…</span></div>`);
      const off = ctx.bus.on('foot', draw);
      const t = setInterval(draw, 60e3); // « demain » devient « 21:00 » à minuit
      return () => { off(); clearInterval(t); };
    },
    panel,
  });

  const css = document.createElement('style');
  css.textContent = `
    .w-foot { width: calc(132 * var(--u)); gap: 8px; }
    .ft-crest { flex: none; object-fit: contain; }
    .ft-nocrest { flex: none; display: grid; place-items: center; border-radius: 2px; color: #fff; font-size: 9px; font-weight: 700; letter-spacing: .02em; }
    .w-foot .ft-tscore { font-size: 1.2em; font-weight: 800; letter-spacing: .02em; }
    .ft-min { color: var(--good); font-weight: 700; }
    .ft-res { display: inline-grid; place-items: center; width: 18px; height: 18px; border-radius: 2px; font-size: 11px; font-weight: 800; color: #141414; flex: none; }
    .ft-res.r-V { background: var(--good); } .ft-res.r-N { background: var(--fg3); } .ft-res.r-D { background: var(--bad); }
    .w-foot .ft-res { width: 15px; height: 15px; font-size: 10px; vertical-align: 1px; }
    .ft-problem { margin: 0 18px 8px; padding: 6px 0; border-top: 1px solid var(--sep); border-bottom: 1px solid var(--sep); color: var(--warn); font-size: 12px; }
    .ft-tabs { display: flex; gap: 0; margin: 0 18px 6px; border-bottom: 1px solid var(--sep); overflow-x: auto; }
    .ft-tabs button { padding: 7px 12px 6px; font-size: 12px; color: var(--fg2); border-bottom: 3px solid transparent; margin-bottom: -1px; }
    .ft-tabs button.on { color: var(--fg); font-weight: 650; border-bottom-color: var(--accent); }
    .ft-dot { display: inline-block; width: 6px; height: 6px; background: var(--good); vertical-align: 1px; }
    .ft-body { max-height: 520px; overflow-y: auto; }
    .ft-team { display: flex; align-items: center; gap: 10px; margin: 4px 18px 10px; padding-left: 10px; border-left: 3px solid var(--team); }
    .ft-name { display: flex; flex-direction: column; min-width: 0; flex: 1; }
    .ft-name b { font-size: 15px; font-weight: 650; } .ft-name small { color: var(--fg2); font-size: 11.5px; font-variant-numeric: tabular-nums; }
    .ft-live { margin: 0 18px 12px; padding: 10px 0; border-top: 3px solid var(--team); border-bottom: 1px solid var(--sep); }
    .ft-live-h { display: flex; gap: 10px; font-size: 11px; color: var(--fg2); text-transform: uppercase; letter-spacing: .06em; }
    .ft-live-h span:last-child { margin-left: auto; }
    .ft-live-s { display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; gap: 12px; margin-top: 4px; font-weight: 600; }
    .ft-live-s span:last-child { text-align: right; }
    .ft-live-s b { font-family: var(--font-num); font-size: 34px; font-weight: 800; line-height: 1.05; letter-spacing: .02em; }
    .ft-live-g { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; font-size: 11.5px; color: var(--fg2); }
    .ft-live-g span:last-child { text-align: right; }
    .ft-row, .ft-found { display: flex; align-items: center; gap: 10px; padding: 8px 18px; border-top: 1px solid var(--sep); min-height: 44px; }
    .ft-when { display: flex; flex-direction: column; width: 86px; flex: none; font-size: 12px; }
    .ft-when small, .ft-what small { color: var(--fg2); font-size: 11px; }
    .ft-what { display: flex; flex-direction: column; min-width: 0; flex: 1; }
    .ft-sc { width: 34px; flex: none; font-family: var(--font-num); }
    .ft-table { width: calc(100% - 36px); margin: 0 18px; border-collapse: collapse; font-size: 12px; table-layout: fixed; }
    .ft-table th { text-align: left; font-size: 10px; font-weight: 650; letter-spacing: .06em; text-transform: uppercase; color: var(--fg3); padding: 4px 4px 4px 0; }
    .ft-table th:first-child, .ft-table td:first-child { width: 26px; } .ft-table th:nth-child(n+3), .ft-table td:nth-child(n+3) { width: 38px; text-align: right; }
    .ft-table td { padding: 6px 4px 6px 0; border-top: 1px solid var(--sep); color: var(--fg2); }
    .ft-table tr.me td { color: var(--fg); font-weight: 650; }
    .ft-table tr.me td:first-child { box-shadow: inset 3px 0 0 var(--accent); padding-left: 6px; }
    .ft-note { color: var(--fg2); font-size: 12px; margin: 8px 18px; line-height: 1.45; } .ft-note.bad { color: var(--bad); }
    .ft-intro { margin: 4px 18px 12px; line-height: 1.5; color: var(--fg2); }
    .ft-search { display: flex; gap: 8px; padding: 8px 18px; }
    .ft-search input { flex: 1; }
    .ft-ex { display: flex; align-items: center; gap: 6px; padding: 0 18px 8px; }
    .ft-follow { border-top: 1px solid var(--sep); padding: 8px 18px; }
    .ft-follow-h { display: flex; align-items: center; gap: 8px; margin-bottom: 4px; }
    .ft-follow-h small { color: var(--fg2); flex: 1; }
    .ft-opt { display: flex; align-items: center; gap: 8px; padding: 4px 0; font-size: 12.5px; }
    .ft-opt > span { flex: 1; min-width: 0; }
    .ft-sel { padding: 3px 6px; font-size: 12px; }
    .ft-opt small { display: block; color: var(--fg2); font-size: 11px; line-height: 1.35; }
    .ft-all { padding: 8px 18px; border-top: 1px solid var(--sep); }
    .ft-res.ft-hid { background: none; box-shadow: inset 0 0 0 1px var(--sep); }
    .ft-row .ft-see { flex: none; }
    .ft-live-s .ft-see { justify-self: center; }
    .ft-url input { width: 190px; font-size: 11.5px; }
    .ft-sk { padding: 4px 18px; } .ft-sk i { display: block; height: 30px; margin: 8px 0; background: var(--hover); border-radius: 2px; }
    .ft-sk i:nth-child(2n) { width: 70%; }
  `;
  document.head.appendChild(css);
})();
