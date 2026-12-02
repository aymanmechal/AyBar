// Autres IA, une tuile par IA : limites de ChatGPT (via Codex CLI) et de Cursor ; Gemini = barre de recherche Google IA
// (quota du jour via Gemini CLI sous la recherche, seulement quand il est lu : comptes Workspace)
(() => {
  const { fmt, esc } = AY;
  Icons.add({
    star4: '<path d="M12 2c.6 5.4 4.6 9.4 10 10-5.4.6-9.4 4.6-10 10-.6-5.4-4.6-9.4-10-10 5.4-.6 9.4-4.6 10-10z"/>',
    expand: '<path d="M15 3h6v6"/><path d="M9 21H3v-6"/><path d="m21 3-7 7"/><path d="m3 21 7-7"/>',
    cube: '<path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><path d="M3.3 7 12 12l8.7-5"/><path d="M12 22V12"/>',
  });
  const AIS = [
    { id: 'chatgpt', src: 'codex', name: 'ChatGPT', label: 'ChatGPT (Codex)', icon: 'sparkles', color: '#10a37f', usage: 'https://chatgpt.com/codex/settings/usage',
      tool: 'Codex CLI',
      help: "AyBar lit les limites de ton abonnement ChatGPT (5 h et semaine) dans les journaux de <b>Codex CLI</b>. Installe Codex, connecte-toi avec ton compte ChatGPT, puis envoie un message : les limites s'affichent ici.",
      login: "Ton navigateur s'ouvre : connecte-toi avec ton compte ChatGPT." },
    { id: 'gemini', src: 'gemini', name: 'Gemini', label: 'Gemini', icon: 'star4', color: '#4f7cf7', usage: 'https://aistudio.google.com/usage',
      tool: 'Gemini CLI',
      help: "AyBar lit le quota du jour (modèles Pro et Flash) avec la connexion Google de <b>Gemini CLI</b>. Installe-la puis connecte-toi avec Google. Les comptes Google Workspace et Code Assist sont pris en charge ; les comptes personnels ne le sont plus depuis juin 2026.",
      login: "Une fenêtre s'ouvre : valide avec Entrée la connexion avec Google (« Sign in with Google »), connecte-toi dans le navigateur, puis ferme la fenêtre." },
    { id: 'cursor', src: 'cursor', name: 'Cursor', label: 'Cursor', icon: 'cube', color: '#3b3b3b', usage: 'https://cursor.com/dashboard?tab=usage',
      tool: 'Cursor',
      help: "AyBar utilise la session de l'app <b>Cursor</b> pour lire l'usage de ton forfait sur le mois. Ouvre Cursor et connecte-toi : l'usage s'affiche ici." },
  ];
  let list = null;
  const load = async (force) => { try { list = await window.ay.aiLimits(force); } catch {} AY.bus.emit('ailimits', list); };
  // Outils (installé, version, mise à jour) et dernière étape d'installation ou de connexion, par outil
  const tools = {}, jobs = {};
  const loadTool = async (src) => { try { tools[src] = await window.ay.aiTool(src); } catch {} AY.bus.emit('ailimits', list); };
  window.ay.onAiInstall((e) => {
    if (!AIS.some((ai) => ai.src === e.id)) return;
    jobs[e.id] = e;
    if (e.done && !e.error) { loadTool(e.id); load(true); } else AY.bus.emit('ailimits', list);
  });
  const PLANS = { plus: 'Plus', pro: 'Pro', pro_plus: 'Pro+', ultra: 'Ultra', team: 'Team', business: 'Business', enterprise: 'Enterprise', edu: 'Edu', free: 'Free', free_trial: 'Essai' };
  const plan = (a) => PLANS[(a.plan || '').toLowerCase()] || a.plan || '';
  const status = (ai, a) => (!a ? 'Chargement…' : a.error ? a.error : !a.installed && !(tools[ai.src] || {}).installed ? `${ai.tool} absent` : !a.signedIn ? 'Non connecté'
    : a.apiKey ? 'Clé API (sans limites)' : 'Pas encore de relevé');
  const short = (s) => (s.length > 34 ? s.replace(/ :.*$/, '') : s);
  const logo = (ai, size) => `<span class="ai-logo" style="width:${size}px;height:${size}px;background:${ai.color}">${Icons.get(ai.icon, Math.round(size * 0.6))}</span>`;
  // retour d'une limite : « dans 1h58 » si proche, sinon jour et heure
  const back = (t) => fmt.reset(t).replace(/^(\d)/, 'dans $1');

  // Gemini : barre de recherche rapide dans le dock (mode IA de Google), grande barre de recherche dans le panneau.
  // Gemini n'a pas de paramètre d'adresse pour une question : elle est copiée, l'utilisateur la colle.
  const TARGETS = [
    { id: 'ai', name: 'Mode IA Google', url: (q) => 'https://www.google.com/search?udm=50&q=' + encodeURIComponent(q),
      hint: "La réponse s'ouvre dans ton navigateur (Recherche Google, mode IA), sans compte." },
    { id: 'gemini', name: 'Gemini', url: () => 'https://gemini.google.com/app', copy: true,
      hint: 'Gemini s\'ouvre dans ton navigateur, ta question est copiée : colle-la avec Ctrl+V.' },
    { id: 'web', name: 'Recherche Google', url: (q) => 'https://www.google.com/search?q=' + encodeURIComponent(q),
      hint: 'Recherche Google classique, dans ton navigateur.' },
  ];
  const target = (id) => TARGETS.find((t) => t.id === id) || TARGETS[0];
  // texte en cours, partagé entre la barre du dock et le grand champ du panneau
  let draft = '';
  const setDraft = (v, from) => { draft = v; AY.bus.emit('gemini:draft', from); };
  const history = () => AY.store.get('gemini.hist', []);
  const ask = (text, t) => {
    const q = text.trim();
    if (!q) return false;
    const tg = target(t);
    if (tg.copy) window.ay.clipWrite(q);
    window.ay.open(tg.url(q));
    AY.store.set('gemini.hist', [{ q, t: tg.id }, ...history().filter((h) => h.q !== q)].slice(0, 10));
    setDraft('');
    return true;
  };

  // Barre du dock : le dock ne prend pas le clavier d'habitude ; il le prend le temps de la saisie
  function searchBar(el, ctx, ai) {
    el.innerHTML = `${logo(ai, 26)}<input class="gb-in" placeholder="Demander à Google IA…" aria-label="Demander au mode IA de Google" spellcheck="false" autocomplete="off">
      <button class="gb-big" title="Recherche complète" aria-label="Recherche complète">${Icons.get('expand', 13)}</button>`;
    const inp = el.querySelector('.gb-in');
    const show = () => { inp.value = draft.replace(/\s*\n\s*/g, ' '); }; // champ d'une ligne : les retours deviennent des espaces
    show();
    let held = false;
    const grab = () => {
      if (held) return;
      held = true;
      ctx.closePanel();
      window.ay.setFocusable(true); window.ay.panelState(true);
      setTimeout(() => inp.focus(), 30);
    };
    const release = () => {
      if (!held) return;
      held = false;
      if (!document.querySelector('#panel.show')) { window.ay.setFocusable(false); window.ay.panelState(false); }
    };
    inp.addEventListener('mousedown', grab);
    inp.addEventListener('focus', grab);
    inp.addEventListener('click', (e) => e.preventDefault()); // la tuile n'ouvre pas son panneau
    inp.addEventListener('blur', () => setTimeout(() => { if (document.activeElement !== inp || !document.hasFocus()) release(); }, 0));
    inp.addEventListener('input', () => setDraft(inp.value, inp));
    inp.addEventListener('keydown', (e) => {
      e.stopPropagation(); // ni navigation du dock au clavier, ni Échap global
      if (e.key === 'Enter' && !e.isComposing) { if (ask(inp.value, 'ai')) inp.blur(); }
      else if (e.key === 'Escape') { if (inp.value) { inp.value = ''; setDraft('', inp); } else inp.blur(); }
    });
    const off = ctx.bus.on('gemini:draft', (from) => { if (from !== inp) show(); });
    return () => { off(); release(); };
  }

  // Panneau Gemini : grand champ, cible, dernières recherches ; renvoie la zone du quota Gemini CLI (vide sans relevé)
  function searchPanel(p, ctx, ai) {
    let t = ctx.store.get('gemini.target', 'ai');
    p.innerHTML = ctx.ui.head(logo(ai, 22), 'Gemini', '', '')
      + `<div class="gs"><div class="seg gs-t">${TARGETS.map((x) => `<button data-t="${x.id}">${x.name}</button>`).join('')}</div>
        <div class="gs-box"><textarea class="gs-in" rows="3" placeholder="Pose ta question…" aria-label="Question" spellcheck="true"></textarea>
          <button class="gs-go" title="Chercher (Entrée)" aria-label="Chercher">${Icons.get('arrowUp', 16)}</button></div>
        <div class="gs-hint muted small"></div></div><div data-hist></div><div class="gs-cli" data-cli></div>`;
    const ta = p.querySelector('.gs-in'), hint = p.querySelector('.gs-hint'), hist = p.querySelector('[data-hist]');
    const pick = (id) => {
      t = target(id).id;
      ctx.store.set('gemini.target', t);
      p.querySelectorAll('.gs-t button').forEach((b) => b.classList.toggle('on', b.dataset.t === t));
      hint.textContent = target(t).hint;
    };
    const go = () => { if (ask(ta.value, t)) ctx.closePanel(); };
    const drawHist = () => {
      const l = history();
      hist.innerHTML = l.length ? ctx.ui.sec('Dernières recherches', `<div class="gs-hl">${l.map((h, i) => `<div class="gs-h" data-i="${i}" title="${esc(h.q)}">
          <span class="gs-hq ellipsis">${esc(h.q)}</span><span class="gs-ht">${target(h.t).name}</span>
          <button class="icon-btn" data-del="${i}" title="Effacer" aria-label="Effacer cette recherche">${Icons.get('x', 13)}</button></div>`).join('')}</div>`,
        '<button class="btn small" data-clear>Tout effacer</button>') : '';
      hist.querySelectorAll('.gs-h').forEach((n) => (n.onclick = (e) => {
        const h = l[+n.dataset.i];
        if (e.target.closest('[data-del]')) { ctx.store.set('gemini.hist', l.filter((x) => x !== h)); return drawHist(); }
        ta.value = h.q; setDraft(h.q, ta); pick(h.t); ta.focus();
      }));
      const c = hist.querySelector('[data-clear]');
      if (c) c.onclick = () => { ctx.store.set('gemini.hist', []); drawHist(); };
    };
    p.querySelectorAll('.gs-t button').forEach((b) => (b.onclick = () => { pick(b.dataset.t); ta.focus(); }));
    p.querySelector('.gs-go').onclick = go;
    ta.value = draft;
    ta.oninput = () => setDraft(ta.value, ta);
    ta.onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); go(); } };
    pick(t);
    drawHist();
    setTimeout(() => { ta.focus(); ta.selectionStart = ta.selectionEnd = ta.value.length; }, 60);
    return p.querySelector('[data-cli]');
  }

  for (const ai of AIS) {
    const get = () => (list || []).find((x) => x.id === ai.src);
    AY.register({
      id: ai.id, icon: ai.icon, name: ai.label, category: 'IA', tile: true, panelWidth: 360,
      render(el, ctx) {
        if (ai.id === 'gemini') return searchBar(el, ctx, ai);
        const draw = () => {
          const a = get(), l = (a && a.limits) || [];
          ctx.set(el, `${logo(ai, 26)}${l.length ? `<div class="cl-rows">${l.map((x) => `<div class="cl-row"><span class="cl-n ellipsis">${esc(x.name)}</span>
              <span class="t-bar"><i style="width:${Math.min(x.pct, 100)}%;background:${ctx.levelColor(x.pct)}"></i></span>
              <span class="cl-r num">${x.resetsAt ? fmt.reset(x.resetsAt).replace(/^(\w+)\.? \d\d:\d\d$/, '$1') : ''}</span><b class="num">${x.pct}%</b></div>`).join('')}</div>`
            : `<div class="t-col"><span class="t-label">${ai.name}</span><span class="t-sub ellipsis">${esc(short(status(ai, a)))}</span></div>`}`);
          el.dataset.tip = l.length ? `${ai.name} · ${l.map((x) => `${x.name.toLowerCase()} ${x.pct}\u202f%`).join(' · ')}` : `${ai.name} · ${status(ai, a)}`;
          ctx.mini(el, l[0] && { pct: l[0].pct, color: ctx.levelColor(l[0].pct), text: l[0].pct + '%' }); // replié : anneau de la 1re limite
        };
        const off = ctx.bus.on('ailimits', draw);
        if (!list) load();
        const t = setInterval(load, 60e3);
        draw();
        return () => { off(); clearInterval(t); };
      },
      panel(p, ctx) {
        const root = ai.id === 'gemini' ? searchPanel(p, ctx, ai) : p;
        const draw = () => {
          const a = get(), l = (a && a.limits) || [], t = tools[ai.src] || {}, j = jobs[ai.src];
          // Gemini : le quota ne s'affiche que s'il est vraiment lu (compte Workspace) ; sinon rien, la recherche prend toute la place
          if (root !== p && !l.length) { root.innerHTML = ''; return; }
          const busy = j && !j.done, installed = (a && a.installed) || t.installed;
          // installation / connexion : étape en cours, résultat, boutons
          const job = !j ? '' : busy
            ? `<div class="ai-job"><span>${esc(j.text || '')}</span>${j.login ? `<p>${ai.login || ''}</p>` : ''}<span class="t-bar ${j.pct == null ? 'ai-wait' : ''}"><i style="width:${j.pct == null ? 35 : j.pct}%"></i></span>
                ${j.url ? '<button class="btn small" data-act="url">Ouvrir la page de connexion</button>' : ''}</div>`
            : j.error ? `<div class="ai-job err">${esc(j.error)}</div>` : j.text ? `<div class="ai-job ok">${Icons.get('check', 13)} ${esc(j.text)}</div>` : '';
          const btns = busy ? '' : !installed ? `<button class="btn small primary" data-act="install">${Icons.get('download', 12)} Installer ${ai.tool}</button>`
            : ai.login && a && !a.signedIn ? `<button class="btn small primary" data-act="login">Se connecter</button>` : '';
          const upd = t.update && !busy ? `<div class="ai-upd muted small">${ai.tool} ${esc(t.version)} · <button class="btn small" data-act="install">Mettre à jour (${esc(t.update)})</button></div>` : '';
          const acts = `<button class="icon-btn" data-act="refresh" title="Actualiser">${Icons.get('refresh', 15)}</button><button class="icon-btn" data-act="open" title="Utilisation sur le site">${Icons.get('external', 15)}</button>`;
          // Gemini : la partie CLI vient sous la recherche, avec un simple intertitre
          root.innerHTML = (root === p ? ctx.ui.head(logo(ai, 22), ai.name, a && plan(a) ? esc(plan(a)) : '', acts)
            : `<div class="gs-cli-h"><span>${ai.tool}${a && plan(a) ? ` · ${esc(plan(a))}` : ''}</span><span class="ph-act">${acts}</span></div>`)
            + (l.length
              ? `${a.email ? `<div class="ai-who muted small">${esc(a.email)}</div>` : ''}${ctx.ui.sec('Limites', l.map((x) => ctx.ui.meter(x.name === 'Session' ? 'Session (5 h)' : x.name,
                  [x.used, x.resetsAt ? `revient ${back(x.resetsAt)}` : x.pct ? '' : 'pas de fenêtre en cours'].filter(Boolean).join(' · '), x.pct, ctx.levelColor(x.pct))).join(''))}`
                + (a.extra ? `<div class="ai-who muted small">${esc(a.extra)}</div>` : '') + (j && (busy || j.error) ? `<div class="ai-help">${job}</div>` : '') + upd
                + ctx.ui.foot(`Relevé à ${a.at ? fmt.time(a.at) : '—'}${a.at && Date.now() - a.at > 864e5 ? ` (${new Date(a.at).toLocaleDateString('fr-FR')})` : ''}`)
              : `<div class="ai-help"><b>${esc(status(ai, a))}</b><p>${ai.help}</p>${job}${btns}</div>${upd}`);
          const q = (s) => root.querySelector(s);
          q('[data-act=open]').onclick = () => { window.ay.open(ai.usage); ctx.closePanel(); };
          q('[data-act=refresh]').onclick = () => { load(true); loadTool(ai.src); };
          const ins = q('[data-act=install]');
          if (ins) ins.onclick = () => { jobs[ai.src] = { text: 'Préparation…' }; draw(); window.ay.aiInstall(ai.src); };
          if (q('[data-act=login]')) q('[data-act=login]').onclick = () => { jobs[ai.src] = { login: true, text: 'Ouverture de la connexion…' }; draw(); window.ay.aiLogin(ai.src).then((r) => { if (r && r.error) { jobs[ai.src] = { done: true, error: r.error }; draw(); } else if (ai.src !== 'codex') { jobs[ai.src] = { done: true, text: 'Fenêtre de connexion ouverte' }; draw(); } }); };
          if (q('[data-act=url]')) q('[data-act=url]').onclick = () => window.ay.open(j.url);
        };
        draw();
        load();
        if (root === p) loadTool(ai.src);
        return ctx.bus.on('ailimits', draw);
      },
    });
  }

  const css = document.createElement('style');
  css.textContent = `
    .w-chatgpt, .w-gemini, .w-cursor { width: calc(200 * var(--u)); gap: calc(8 * var(--u)); padding-left: 3px !important; }
    :is(.w-chatgpt, .w-gemini, .w-cursor) .ai-logo { width: calc(var(--item-h) - 6px) !important; height: calc(var(--item-h) - 6px) !important; border-radius: calc(var(--tile-r) - 2px); }
    .ai-logo { display: grid; place-items: center; flex: none; border-radius: 8px; color: #fff; box-shadow: inset 0 1px 0 rgba(255,255,255,.2); }
    .ai-who { padding: 0 14px 8px; }
    .ai-help { margin: 0 12px 12px; padding: 12px; border-radius: 14px; background: var(--row); font-size: 12px; line-height: 1.45; }
    .ai-help p { margin: 6px 0 10px; color: var(--fg2); }
    .ai-job { display: grid; gap: 6px; margin: 0 0 10px; }
    .ai-job p { margin: 0; }
    .ai-job.err { color: var(--bad); }
    .ai-job.ok { display: flex; align-items: center; gap: 6px; color: var(--good); }
    .ai-job .t-bar { width: 100%; }
    .ai-job .t-bar i { background: var(--accent); transition: width .3s; }
    .ai-wait i { animation: ai-wait 1.2s ease-in-out infinite alternate; }
    @keyframes ai-wait { from { margin-left: 0; } to { margin-left: 65%; } }
    .ai-upd { display: flex; align-items: center; gap: 8px; padding: 0 14px 10px; }
    .w-gemini { width: calc(240 * var(--u)); gap: calc(6 * var(--u)); padding-right: 3px !important; }
    .w-gemini.clickable { cursor: default; }
    .w-gemini.fold { --fold-c: #4f7cf7; }
    .w-gemini .ai-logo { cursor: pointer; }
    .gb-in { flex: 1; min-width: 0; height: calc(var(--item-h) - 10px); padding: 0 calc(8 * var(--u)); border-radius: calc(var(--tile-r) - 3px);
      border: 1px solid transparent; background: color-mix(in srgb, var(--fg) 7%, transparent); color: var(--fg); font: inherit; font-size: 12.5px; outline: none; cursor: text;
      transition: border-color var(--t-fast), background var(--t-fast); }
    .gb-in::placeholder { color: var(--fg3); }
    .gb-in:hover { background: color-mix(in srgb, var(--fg) 10%, transparent); }
    .gb-in:focus { border-color: color-mix(in srgb, var(--accent) 70%, transparent); }
    .gb-big { flex: none; display: grid; place-items: center; width: calc(var(--item-h) - 14px); height: calc(var(--item-h) - 14px); border-radius: var(--r-sm);
      color: var(--fg3); transition: color var(--t-fast), background var(--t-fast); }
    .gb-big:hover { color: var(--fg); background: var(--hover); }
    body[data-size="small"] .gb-in { font-size: 12px; }
    .gs { display: grid; gap: 8px; padding: 0 12px 10px; }
    .gs-t { display: flex; }
    .gs-t button { flex: 1; }
    .gs-box { display: flex; align-items: flex-end; gap: 6px; padding: 6px 6px 6px 12px; border-radius: 14px; background: var(--row); border: 1px solid var(--border); transition: border-color .15s; }
    .gs-box:focus-within { border-color: color-mix(in srgb, var(--accent) 70%, transparent); }
    .gs-in { flex: 1; resize: none; border: 0; outline: none; background: none; color: var(--fg); font: inherit; font-size: 13.5px; line-height: 1.45; padding: 4px 0; min-height: 64px; max-height: 160px; }
    .gs-in::placeholder { color: var(--fg3); }
    .gs-go { flex: none; display: grid; place-items: center; width: 30px; height: 30px; border-radius: 10px; background: var(--accent); color: var(--accent-fg); transition: filter var(--t-fast); }
    .gs-go:hover { filter: brightness(1.1); }
    .gs-hint { line-height: 1.4; }
    .gs-hl { display: grid; gap: 2px; }
    .gs-h { display: flex; align-items: center; gap: 8px; min-width: 0; padding: 3px 4px 3px 10px; border-radius: var(--r-sm); cursor: pointer; font-size: 12.5px; }
    .gs-h:hover { background: var(--hover); }
    .gs-hq { flex: 1; min-width: 0; }
    .gs-ht { flex: none; font-size: 11px; color: var(--fg3); }
    .gs-h .icon-btn { opacity: 0; }
    .gs-h:hover .icon-btn, .gs-h .icon-btn:focus-visible { opacity: 1; }
    .gs-cli { margin-top: 4px; border-top: 1px solid var(--border); opacity: .92; }
    .gs-cli:empty { display: none; }
    .gs-cli-h { display: flex; align-items: center; justify-content: space-between; padding: 8px 10px 6px 14px; font-size: 11px; font-weight: 650; color: var(--fg3); text-transform: uppercase; letter-spacing: .4px; }
  `;
  document.head.appendChild(css);
})();
