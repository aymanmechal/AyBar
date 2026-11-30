// Limites des autres IA : ChatGPT (via Codex CLI), Gemini (via Gemini CLI) et Cursor — une tuile par IA
(() => {
  const { fmt, esc } = AY;
  Icons.add({
    sparkles: '<path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z"/><path d="M20 3v4"/><path d="M22 5h-4"/><path d="M4 17v2"/><path d="M5 18H3"/>',
    star4: '<path d="M12 2c.6 5.4 4.6 9.4 10 10-5.4.6-9.4 4.6-10 10-.6-5.4-4.6-9.4-10-10 5.4-.6 9.4-4.6 10-10z"/>',
    download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/><path d="M12 15V3"/>',
    cube: '<path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><path d="M3.3 7 12 12l8.7-5"/><path d="M12 22V12"/>',
  });
  const AIS = [
    { id: 'chatgpt', src: 'codex', name: 'ChatGPT', label: 'ChatGPT (Codex)', icon: 'sparkles', color: '#10a37f', usage: 'https://chatgpt.com/codex/settings/usage',
      tool: 'Codex CLI',
      help: "AyBar lit les limites de ton abonnement ChatGPT (5 h et semaine) dans les journaux de <b>Codex CLI</b>. Installe Codex, connecte-toi avec ton compte ChatGPT, puis envoie un message : les limites s'affichent ici.",
      login: "Ton navigateur s'ouvre : connecte-toi avec ton compte ChatGPT." },
    { id: 'gemini', src: 'gemini', name: 'Gemini', label: 'Gemini (CLI)', icon: 'star4', color: '#4f7cf7', usage: 'https://aistudio.google.com/usage',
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

  for (const ai of AIS) {
    const get = () => (list || []).find((x) => x.id === ai.src);
    AY.register({
      id: ai.id, name: ai.label, category: 'IA', tile: true, panelWidth: 360,
      render(el, ctx) {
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
        const draw = () => {
          const a = get(), l = (a && a.limits) || [], t = tools[ai.src] || {}, j = jobs[ai.src];
          const busy = j && !j.done, installed = (a && a.installed) || t.installed;
          const gq = p.querySelector('[data-gq]'), typed = gq ? gq.value : '', focused = gq && document.activeElement === gq;
          // installation / connexion : étape en cours, résultat, boutons
          const job = !j ? '' : busy
            ? `<div class="ai-job"><span>${esc(j.text || '')}</span>${j.login ? `<p>${ai.login || ''}</p>` : ''}<span class="t-bar ${j.pct == null ? 'ai-wait' : ''}"><i style="width:${j.pct == null ? 35 : j.pct}%"></i></span>
                ${j.url ? '<button class="btn small" data-act="url">Ouvrir la page de connexion</button>' : ''}</div>`
            : j.error ? `<div class="ai-job err">${esc(j.error)}</div>` : j.text ? `<div class="ai-job ok">${Icons.get('check', 13)} ${esc(j.text)}</div>` : '';
          const btns = busy ? '' : !installed ? `<button class="btn small primary" data-act="install">${Icons.get('download', 12)} Installer ${ai.tool}</button>`
            : ai.login && a && !a.signedIn ? `<button class="btn small primary" data-act="login">Se connecter</button>` : '';
          const upd = t.update && !busy ? `<div class="ai-upd muted small">${ai.tool} ${esc(t.version)} · <button class="btn small" data-act="install">Mettre à jour (${esc(t.update)})</button></div>` : '';
          const google = ai.id === 'gemini' ? `<div class="ai-gq">${Icons.get('search', 14)}<input class="input" data-gq placeholder="Demander au mode IA de Google" aria-label="Demander au mode IA de Google" spellcheck="false" autocomplete="off"></div>
              <div class="ai-who muted small">Sans compte : la réponse s'ouvre dans ton navigateur (Recherche Google, mode IA).</div>` : '';
          p.innerHTML = ctx.ui.head(logo(ai, 22), ai.name, a && plan(a) ? esc(plan(a)) : '',
            `<button class="icon-btn" data-act="refresh" title="Actualiser">${Icons.get('refresh', 15)}</button><button class="icon-btn" data-act="open" title="Utilisation sur le site">${Icons.get('external', 15)}</button>`)
            + google
            + (l.length
              ? `${a.email ? `<div class="ai-who muted small">${esc(a.email)}</div>` : ''}${ctx.ui.sec('Limites', l.map((x) => ctx.ui.meter(x.name === 'Session' ? 'Session (5 h)' : x.name,
                  [x.used, x.resetsAt ? `revient ${back(x.resetsAt)}` : x.pct ? '' : 'pas de fenêtre en cours'].filter(Boolean).join(' · '), x.pct, ctx.levelColor(x.pct))).join(''))}`
                + (a.extra ? `<div class="ai-who muted small">${esc(a.extra)}</div>` : '') + (j && (busy || j.error) ? `<div class="ai-help">${job}</div>` : '') + upd
                + ctx.ui.foot(`Relevé à ${a.at ? fmt.time(a.at) : '—'}${a.at && Date.now() - a.at > 864e5 ? ` (${new Date(a.at).toLocaleDateString('fr-FR')})` : ''}`)
              : `<div class="ai-help"><b>${esc(status(ai, a))}</b><p>${ai.help}</p>${job}${btns}</div>${upd}`);
          const q = (s) => p.querySelector(s);
          q('[data-act=open]').onclick = () => { window.ay.open(ai.usage); ctx.closePanel(); };
          q('[data-act=refresh]').onclick = () => { load(true); loadTool(ai.src); };
          const ins = q('[data-act=install]');
          if (ins) ins.onclick = () => { jobs[ai.src] = { text: 'Préparation…' }; draw(); window.ay.aiInstall(ai.src); };
          if (q('[data-act=login]')) q('[data-act=login]').onclick = () => { jobs[ai.src] = { login: true, text: 'Ouverture de la connexion…' }; draw(); window.ay.aiLogin(ai.src).then((r) => { if (r && r.error) { jobs[ai.src] = { done: true, error: r.error }; draw(); } else if (ai.src !== 'codex') { jobs[ai.src] = { done: true, text: 'Fenêtre de connexion ouverte' }; draw(); } }); };
          if (q('[data-act=url]')) q('[data-act=url]').onclick = () => window.ay.open(j.url);
          const g = q('[data-gq]');
          if (g) {
            g.value = typed;
            if (focused) g.focus();
            g.onkeydown = (e) => { if (e.key === 'Enter' && g.value.trim()) { window.ay.open('https://www.google.com/search?udm=50&q=' + encodeURIComponent(g.value.trim())); g.value = ''; ctx.closePanel(); } };
          }
        };
        draw();
        load();
        loadTool(ai.src);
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
    .ai-gq { display: flex; align-items: center; gap: 8px; margin: 0 12px 4px; color: var(--fg2); }
    .ai-gq .input { flex: 1; }
  `;
  document.head.appendChild(css);
})();
