// Widget Claude : limites du plan (session 5 h, semaine, Opus/Sonnet) pour un ou plusieurs comptes Claude Code,
// avec l'heure précise de retour, le rythme de consommation, et un mini chat (via la CLI Claude Code du compte choisi).
(() => {
  let data = null; // { accounts: [...], at }
  const { fmt, esc } = AY;

  Icons.add({
    chat: '<path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"/>',
    send: '<path d="m5 12 7-7 7 7"/><path d="M12 19V5"/>',
    copy: '<rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>',
    stop: '<rect width="12" height="12" x="6" y="6" rx="2"/>',
    compose: '<path d="M12 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.4 2.6a1 1 0 0 1 3 3l-9 9a2 2 0 0 1-.85.5l-2.87.84a.5.5 0 0 1-.62-.62l.84-2.87a2 2 0 0 1 .5-.85z"/>',
    star: '<path d="M11.5 2.3a.6.6 0 0 1 1 0l2.6 5.3 5.8.9a.6.6 0 0 1 .3 1l-4.2 4.1 1 5.8a.6.6 0 0 1-.8.6L12 17.3l-5.2 2.7a.6.6 0 0 1-.8-.6l1-5.8L2.8 9.5a.6.6 0 0 1 .3-1l5.8-.9z"/>',
    gauge2: '<path d="M3 3v16a2 2 0 0 0 2 2h16"/><path d="m19 9-5 5-4-4-3 3"/>',
  });

  const ERR = { nocreds: 'Pas connecté', expired: 'Connexion expirée', network: 'Hors ligne', ratelimit: 'En attente' };
  const errText = (a) => (a.error === 'ratelimit' && a.retryAt ? `Réessai à ${fmt.time(a.retryAt)}` : ERR[a.error] || 'Erreur');
  const color = (p) => (p >= 90 ? 'var(--bad)' : p >= 70 ? 'var(--warn)' : 'var(--good)');
  const all = () => (data && data.accounts) || [];
  const okAccounts = () => all().filter((a) => a.session);
  // compte principal choisi dans le panneau : c'est lui que la tuile et l'anneau montrent
  const mainAcc = () => okAccounts().find((a) => a.dir === (AY.config && AY.config.claudeMain));
  const label = (a, i = all().indexOf(a)) => {
    if (a.name) return a.name;
    const dn = a.displayName && fmt.cap(a.displayName.split(' ')[0]);
    if (dn && all().filter((x) => x.displayName && x.displayName.split(' ')[0].toLowerCase() === a.displayName.split(' ')[0].toLowerCase()).length < 2) return dn;
    return (a.email ? a.email.split('@')[0] : '') || `Compte ${i + 1}`;
  };
  AY.claudeLabel = (a) => label(a);

  // ---------- Temps ----------
  const H = 3600e3, WIN = { session: 5 * H, weekly: 7 * 24 * H, opus: 7 * 24 * H, sonnet: 7 * 24 * H };
  const live = (l) => l && l.resetsAt && l.resetsAt > Date.now();
  const left = (ts) => {
    const m = Math.max(1, Math.ceil((ts - Date.now()) / 60e3));
    if (m < 60) return `${m} min`;
    const h = Math.floor(m / 60);
    if (h < 24) return `${h} h ${fmt.pad(m % 60)}`;
    return `${Math.floor(h / 24)} j ${h % 24} h`;
  };
  const when = (ts) => {
    const d = new Date(ts), day = (x) => new Date(x).setHours(0, 0, 0, 0);
    const n = Math.round((day(ts) - day(Date.now())) / 864e5);
    if (n === 0) return `aujourd’hui à ${fmt.time(ts)}`;
    if (n === 1) return `demain à ${fmt.time(ts)}`;
    return `${d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'short' }).replace('.', '')} à ${fmt.time(ts)}`;
  };
  // Rythme : part du temps écoulée dans la fenêtre, et heure où la limite serait atteinte à ce rythme
  function pace(l, key) {
    if (!live(l)) return null;
    const win = WIN[key], start = l.resetsAt - win, now = Date.now();
    const el = Math.min(Math.max((now - start) / win, 0), 1);
    let hit = null;
    if (l.pct > 0 && l.pct < 100 && now - start > win * 0.03) {
      const t = now + ((100 - l.pct) * (now - start)) / l.pct;
      if (t < l.resetsAt - 15 * 60e3) hit = t;
    }
    return { el: el * 100, hit };
  }
  const worst = (a) => Math.max(a.session ? a.session.pct : 0, a.weekly ? a.weekly.pct : 0);
  // Heure à laquelle le compte redevient utilisable s'il est bloqué
  const backAt = (a) => {
    const b = [a.session, a.weekly].filter((l) => l && l.pct >= 100 && live(l)).map((l) => l.resetsAt);
    return b.length ? Math.max(...b) : 0;
  };

  // ---------- Alertes : une par compte, par fenêtre et par seuil ----------
  function checkAlerts() {
    if (AY.secondary) return; // une seule alerte, depuis le dock principal
    const seuil = AY.config && AY.config.claudeAlert;
    if (!seuil || !data) return;
    const sent = AY.store.get('claude.alerts', {});
    const many = data.accounts.length > 1;
    data.accounts.forEach((a) => {
      for (const [key, txt] of [['session', 'session'], ['weekly', 'semaine']]) {
        const l = a[key]; if (!l) continue;
        for (const level of [seuil, 100]) {
          const win = l.resetsAt ? Math.round(new Date(l.resetsAt).getTime() / 6e5) : 0;
          const id = `${a.dir}:${key}:${win}:${level}`;
          if (l.pct >= level && !sent[id]) {
            sent[id] = Date.now();
            AY.notify(`Claude${many ? ' · ' + label(a) : ''} · ${level >= 100 ? 'limite atteinte' : l.pct + '\u202f% utilisés'}`,
              `Limite ${txt}${live(l) ? ` · revient ${when(l.resetsAt)} (dans ${left(l.resetsAt)})` : ''}`);
          }
        }
      }
    });
    for (const k of Object.keys(sent)) if (Date.now() - sent[k] > 10 * 86400e3) delete sent[k];
    AY.store.set('claude.alerts', sent);
  }

  function setData(d) { data = d; checkAlerts(); AY.claude = d; AY.bus.emit('claude', d); }
  async function load(force) {
    // pas de widget Claude dans la barre actuelle (ex. mode Jeu) : pas de requête réseau
    const c = AY._.config;
    if (!force && c && !AY._.widgetsOf(c).includes('claude')) return;
    try { setData(await window.ay.claudeUsage(force)); } catch (e) { console.error('claude', e); }
  }
  AY.__setClaude = (d) => { data = d; AY.claude = d; AY.bus.emit('claude', d); }; // tests (captures)
  setTimeout(load, 1200);
  window.ay.onClaude(setData);
  window.ay.onClaudeLogin((r) => { if (!r.ok && !AY.secondary) AY.notify('AyBar', 'Connexion Claude annulée ou impossible.'); });
  setInterval(load, 60e3);
  AY.bus.on('config', (() => { let k = ''; return (c) => { const n = JSON.stringify([c.claudeDirs, c.claudeHidden]); if (k && n !== k) load(true); k = n; }; })());
  AY.bus.on('config', (() => { let m; return (c) => { if (m !== undefined && c.claudeMain !== m && data) AY.bus.emit('claude', data); m = c.claudeMain; }; })());

  // ---------- Tuile : logo + une ligne par limite (1 compte) ou par compte ----------
  const row = (name, l) => `<div class="cl-row"><span class="cl-n ellipsis">${esc(name)}</span>
      <span class="t-bar"><i style="width:${Math.min(l.pct, 100)}%;background:${color(l.pct)}"></i></span>
      <span class="cl-r num">${live(l) ? fmt.reset(l.resetsAt).replace(/^(\w+)\.? \d\d:\d\d$/, '$1') : ''}</span><b class="num">${l.pct}%</b></div>`;
  function tileHTML() {
    const acc = okAccounts();
    const logo = `<span class="cl-logo">${Icons.claude(18, '#fff')}</span>`;
    if (!data) return `${logo}<div class="t-col"><span class="t-label">Claude</span><span class="t-sub">Chargement…</span></div>`;
    if (!acc.length) {
      const a = data.accounts[0];
      return `${logo}<div class="t-col"><span class="t-label">Claude</span><span class="t-sub">${a ? errText(a) : 'Aucun compte'}</span></div>`;
    }
    const one = acc.length === 1 ? acc[0] : mainAcc();
    if (one) {
      const s = one.session, w = one.weekly;
      return `${logo}<div class="cl-rows">${row('Session', s)}${w ? row('Semaine', w) : ''}</div>`;
    }
    // plusieurs comptes : les deux plus utiles (le plus disponible d'abord)
    const pick = [...acc].sort((a, b) => worst(a) - worst(b)).slice(0, 2);
    return `${logo}<div class="cl-rows">${pick.map((a) => row(label(a), a.session)).join('')}</div>`;
  }

  // ---------- Vue « Limites » ----------
  function gauge(key, title, l) {
    if (!l) return '';
    const p = pace(l, key);
    const blocked = l.pct >= 100;
    let sub;
    if (key === 'session' && !live(l)) sub = `<span>${l.pct ? 'Fenêtre terminée' : 'Aucune session en cours'} · <em>démarre à ton prochain message</em></span>`;
    else if (!live(l)) sub = '<span>—</span>';
    else sub = `<span>${blocked ? '<b class="cl-bad">Bloqué</b> · revient ' : 'Se réinitialise '}${when(l.resetsAt)}</span><span class="cl-in num">dans ${left(l.resetsAt)}</span>`;
    const warn = p && p.hit && !blocked && l.pct >= 40 ? `<div class="cl-warn">${Icons.get('gauge', 12)} À ce rythme, limite atteinte ${when(p.hit)}</div>` : '';
    return `<div class="cl-g">
      <div class="cl-gt"><span>${title}</span><b class="num" style="color:${color(l.pct)}">${l.pct}\u202f%</b></div>
      <div class="cl-bar"><i style="width:${Math.min(l.pct, 100)}%;background:${color(l.pct)}"></i>${p ? `<em style="left:${p.el.toFixed(1)}%" title="Temps écoulé dans la fenêtre : ${Math.round(p.el)}\u202f%"></em>` : ''}</div>
      <div class="cl-gs">${sub}</div>${warn}</div>`;
  }

  const hue = (s) => { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };
  function card(a, i, many) {
    const name = label(a, i), main = many && mainAcc() === a;
    const av = `<span class="cl-av" style="--h:${hue(a.email || a.dir)}">${esc(name.charAt(0).toUpperCase())}</span>`;
    let chip = '';
    if (a.session) {
      const b = backAt(a), w = worst(a);
      chip = b ? `<span class="cl-chip bad">Bloqué · ${fmt.time(b)}</span>` : w >= 80 ? '<span class="cl-chip warn">Presque plein</span>' : '<span class="cl-chip good">Disponible</span>';
    } else chip = `<span class="cl-chip">${errText(a)}</span>`;
    const acts = `<span class="cl-acts">
        ${many && a.session ? `<button class="icon-btn cl-star${main ? ' on' : ''}" data-main="${i}" aria-pressed="${main}" title="${main ? 'Compte principal (affiché dans le dock) · cliquer pour revenir à l’affichage de tous les comptes' : 'Afficher ce compte dans le dock'}">${Icons.get('star', 14)}</button>` : ''}
        ${a.session ? `<button class="icon-btn" data-chat="${i}" title="Discuter avec ce compte">${Icons.get('chat', 14)}</button>` : ''}
        <button class="icon-btn" data-ren="${i}" title="Renommer">${Icons.get('edit', 14)}</button>
        ${many ? `<button class="icon-btn" data-rm="${i}" title="Retirer d'AyBar">${Icons.get('trash', 14)}</button>` : ''}</span>`;
    const head = `<div class="cl-ch">${av}<span class="cl-who"><span class="cl-nm"><b class="ellipsis" data-name="${i}">${esc(name)}</b>${a.plan ? `<span class="cl-plan">${esc(a.plan)}</span>` : ''}${main ? `<span class="cl-main" title="Compte principal : affiché dans le dock">${Icons.get('star', 11)}</span>` : ''}</span>
        <small class="ellipsis">${esc(a.email || a.dir)}</small></span>${chip}${acts}</div>`;
    if (!a.session) {
      const why = a.error === 'network' ? 'Impossible de joindre Anthropic.' : a.error === 'ratelimit' ? 'Anthropic limite les requêtes, nouvel essai automatique.' : 'Reconnecte ce compte pour voir ses limites.';
      return `<div class="cl-card">${head}<div class="cl-err"><span>${why}</span>${a.error === 'nocreds' || a.error === 'expired' ? `<button class="btn small primary" data-login="${i}">Se connecter</button>` : ''}</div></div>`;
    }
    const extra = a.extra ? `<div class="cl-x"><span>Usage supplémentaire</span><b class="num">${a.extra.pct ?? 0}\u202f%</b></div>` : '';
    return `<div class="cl-card${backAt(a) ? ' blocked' : ''}">${head}
      ${gauge('session', 'Session · 5 h', a.session)}${gauge('weekly', 'Semaine · 7 j', a.weekly)}${gauge('opus', 'Opus · semaine', a.opus)}${gauge('sonnet', 'Sonnet · semaine', a.sonnet)}${extra}
      ${a.stale ? '<div class="cl-stale">Dernières valeurs connues (hors ligne)</div>' : ''}</div>`;
  }

  function summary() {
    const ok = okAccounts();
    if (ok.length < 2) return '';
    const free = ok.filter((a) => !backAt(a)).sort((a, b) => worst(a) - worst(b));
    if (free.length) {
      const a = free[0];
      return `<div class="cl-best">${Icons.get('check', 13)}<span>Le plus disponible : <b>${esc(label(a))}</b> · session ${a.session.pct}\u202f%${a.weekly ? `, semaine ${a.weekly.pct}\u202f%` : ''} utilisés</span></div>`;
    }
    const first = [...ok].sort((a, b) => backAt(a) - backAt(b))[0];
    return `<div class="cl-best bad">${Icons.get('clock', 13)}<span>Tous les comptes sont bloqués · <b>${esc(label(first))}</b> revient ${when(backAt(first))}</span></div>`;
  }

  function limitsHTML() {
    if (!data) return '<p class="empty">Chargement…</p>';
    const acc = all();
    if (!acc.length) return `<div class="cl-card"><div class="cl-err"><span>Aucun compte Claude Code trouvé.</span><button class="btn small primary" data-act="add">Se connecter</button></div></div>`;
    return summary() + acc.map((a, i) => card(a, i, acc.length > 1)).join('');
  }

  // ---------- Mini chat ----------
  const chat = Object.assign({ messages: [], session: null, dir: null, model: 'sonnet' }, AY.store.get('claude.chat', {}));
  chat.busy = null; // id de la requête en cours
  const saveChat = () => AY.store.set('claude.chat', { messages: chat.messages.slice(-40), session: chat.session, dir: chat.dir, model: chat.model });
  const MODELS = [['haiku', 'Haiku'], ['sonnet', 'Sonnet'], ['opus', 'Opus']];
  const chatAccount = () => {
    const ok = okAccounts();
    let a = ok.find((x) => x.dir === chat.dir);
    if (!a && mainAcc() && !backAt(mainAcc())) a = mainAcc();
    if (!a) a = [...ok].filter((x) => !backAt(x)).sort((x, y) => worst(x) - worst(y))[0] || ok[0];
    return a || null;
  };

  // Markdown léger : blocs de code, `code`, **gras**, *italique*, listes, titres
  function md(src) {
    const parts = String(src).split(/```[\w-]*\n?/);
    return parts.map((p, i) => {
      if (i % 2) return `<pre><code>${esc(p.replace(/\n$/, ''))}</code></pre>`;
      return esc(p)
        .replace(/`([^`\n]+)`/g, '<code>$1</code>')
        .replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>')
        .replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<i>$2</i>')
        .replace(/^#{1,6} (.+)$/gm, '<b>$1</b>')
        .replace(/^\s*[-*•] (.+)$/gm, '<span class="cc-li">$1</span>')
        .replace(/\n/g, '<br>')
        .replace(/(<\/span>)<br>/g, '$1');
    }).join('');
  }

  const msgHTML = (m, i) => m.role === 'note'
    ? `<div class="cc-note">${esc(m.text)}</div>`
    : `<div class="cc-msg ${m.role}${m.err ? ' err' : ''}${m.missing ? ' missing' : ''}" data-i="${i}">${m.role === 'assistant' ? `<span class="cc-av">${Icons.claude(12, '#fff')}</span>` : ''}
        <div class="cc-txt">${m.text ? md(m.text) : '<span class="cc-dots"><i></i><i></i><i></i></span>'}${m.missing ? '<button class="btn small primary cc-install" data-install>Installer Claude Code</button>' : ''}</div>
        ${m.role === 'assistant' && m.text && !m.err ? `<button class="cc-copy" data-copy="${i}" title="Copier">${Icons.get('copy', 12)}</button>` : ''}</div>`;

  const SUGG = ['Explique-moi simplement…', 'Corrige ce texte : ', 'Traduis en anglais : ', 'Donne-moi une idée de…'];
  function chatLogHTML() {
    if (!chat.messages.length) {
      return `<div class="cc-empty"><span class="cl-logo big">${Icons.claude(22, '#fff')}</span><b>Une question rapide ?</b>
        <span class="muted small">Réponse directe, sans ouvrir de fenêtre.</span>
        <div class="cc-sugg">${SUGG.map((s) => `<button class="chip" data-sugg="${esc(s)}">${esc(s)}</button>`).join('')}</div></div>`;
    }
    return chat.messages.map(msgHTML).join('');
  }

  function chatTopHTML() {
    const ok = okAccounts(), a = chatAccount();
    const accSel = ok.length > 1
      ? `<select class="cc-sel" data-acc title="Compte utilisé · % de la session déjà consommé">${ok.map((x) => `<option value="${esc(x.dir)}"${a && x.dir === a.dir ? ' selected' : ''}>${esc(label(x))} · ${backAt(x) ? 'bloqué → ' + fmt.time(backAt(x)) : x.session.pct + '\u202f%'}</option>`).join('')}</select>`
      : a ? `<span class="cc-acc"><span class="dot" style="background:${color(a.session.pct)}"></span>${esc(label(a))}<small class="muted">${a.session.pct}\u202f%</small></span>` : '';
    return `${accSel}<div class="seg cc-models">${MODELS.map(([k, n]) => `<button class="${chat.model === k ? 'on' : ''}" data-model="${k}">${n}</button>`).join('')}</div>
      <button class="icon-btn" data-act="new" title="Nouvelle discussion"${chat.messages.length ? '' : ' disabled'}>${Icons.get('compose', 15)}</button>`;
  }

  function chatHTML() {
    const a = chatAccount();
    if (!a) return `<div class="cl-card"><div class="cl-err"><span>Connecte un compte Claude pour discuter.</span></div></div>`;
    const blocked = backAt(a);
    return `<div class="cc-top">${chatTopHTML()}</div>
      <div class="cc-log" data-keep-scroll>${chatLogHTML()}</div>
      ${blocked ? `<div class="cl-best bad">${Icons.get('clock', 13)}<span>${esc(label(a))} est bloqué · revient ${when(blocked)}</span></div>` : ''}
      <div class="cc-comp"><textarea class="cc-in" rows="1" placeholder="Demander à Claude…" spellcheck="true"></textarea>
        <button class="cc-send${chat.busy ? ' stop' : ''}" title="${chat.busy ? 'Arrêter' : 'Envoyer (Entrée)'}">${Icons.get(chat.busy ? 'stop' : 'send', 15)}</button></div>`;
  }

  let panelEl = null; // panneau ouvert (pour les mises à jour en direct)
  const logEl = () => panelEl && panelEl.querySelector('.cc-log');
  const scrollLog = () => { const l = logEl(); if (l) l.scrollTop = l.scrollHeight; };

  function send(text) {
    text = String(text || '').trim();
    const a = chatAccount();
    if (!text || chat.busy || !a) return;
    if (chat.dir && chat.dir !== a.dir) chat.session = null;
    chat.dir = a.dir;
    chat.messages.push({ role: 'user', text }, { role: 'assistant', text: '' });
    chat.busy = AY.uid();
    window.ay.claudeChat(chat.busy, { dir: a.dir, text, session: chat.session, model: chat.model });
    saveChat();
    AY.bus.emit('claude:chatui');
  }
  window.ay.onClaudeChat((ev) => {
    if (ev.id !== chat.busy) return;
    const last = chat.messages[chat.messages.length - 1];
    if (ev.type === 'session') chat.session = ev.session;
    else if (ev.type === 'delta' && last) {
      last.text += ev.text;
      const n = panelEl && panelEl.querySelector(`.cc-msg[data-i="${chat.messages.length - 1}"] .cc-txt`);
      if (n) { const l = logEl(); const stick = l && l.scrollHeight - l.scrollTop - l.clientHeight < 40; n.innerHTML = md(last.text); if (stick) scrollLog(); }
    } else if (ev.type === 'done') { if (ev.session) chat.session = ev.session; }
    else if (ev.type === 'error' && last) { if (!last.text) { last.text = ev.text; last.err = true; last.missing = !!ev.missing; } }
    else if (ev.type === 'end') {
      if (last && !last.text) { last.text = 'Réponse interrompue.'; last.err = true; }
      chat.busy = null; saveChat(); AY.bus.emit('claude:chatui');
    }
  });

  // ---------- Enregistrement ----------
  AY.register({
    id: 'claude', name: 'Claude', category: 'IA', panelWidth: 380, tile: true,
    render(el, ctx) {
      const draw = () => {
        el.classList.toggle('multi', okAccounts().length > 1 && !mainAcc());
        ctx.set(el, tileHTML());
        el.dataset.tip = [...okAccounts()].sort((a, b) => (b === mainAcc()) - (a === mainAcc())).map((a) => `${label(a)} · session ${a.session.pct}\u202f%` + (a.weekly ? ` · semaine ${a.weekly.pct}\u202f%` : '')).join('  |  ') || 'Claude';
        // replié : anneau de la session du premier compte
        const a0 = mainAcc() || okAccounts()[0];
        ctx.mini(el, a0 && { pct: a0.session.pct, color: ctx.levelColor(a0.session.pct), text: a0.session.pct + '%' });
      };
      draw();
      const off = ctx.bus.on('claude', draw);
      const t = setInterval(draw, 30e3);
      return () => { off(); clearInterval(t); };
    },
    panel(p, ctx) {
      const view = () => ctx.store.get('claude.view', 'limits');
      const ok = okAccounts();
      const badge = ok.length > 1 ? `${ok.length} comptes` : ok[0] && ok[0].plan ? esc(ok[0].plan) : '';
      const alert = ctx.config.claudeAlert;
      p.innerHTML = ctx.ui.head(Icons.claudeTile(22), 'Claude', badge, `<button class="icon-btn" data-act="refresh" title="Actualiser">${Icons.get('refresh', 15)}</button>`) +
        `<div class="cl-tabs seg"><button data-view="limits">${Icons.get('gauge2', 13)} Limites</button><button data-view="chat">${Icons.get('chat', 13)} Discuter</button></div>
        <div class="cl-body"></div>
        <div class="cl-foot"></div>`;
      panelEl = p;
      const body = p.querySelector('.cl-body'), foot = p.querySelector('.cl-foot');

      const drawFoot = () => {
        foot.innerHTML = view() === 'limits'
          ? `<span class="muted">${data && data.at ? `Mis à jour à ${fmt.time(data.at)}` : ''}</span>
             <span class="cl-fb"><button class="icon-btn" data-act="alert" title="${alert ? `Alerte à ${alert}\u202f%` : 'Alerte désactivée'} (Réglages)">${Icons.get('bell', 14)}</button>
             <button class="icon-btn" data-act="open" title="Utilisation sur claude.ai">${Icons.get('external', 14)}</button>
             <button class="btn small" data-act="add">${Icons.get('userplus', 12)} Ajouter un compte</button></span>`
          : `<span class="muted">Via Claude Code · texte seulement · ${Object.fromEntries(MODELS)[chat.model] || chat.model}</span>`;
        foot.querySelector('[data-act=add]') && (foot.querySelector('[data-act=add]').onclick = (e) => { e.currentTarget.textContent = 'Connexion dans le navigateur…'; window.ay.claudeAdd(); });
        foot.querySelector('[data-act=open]') && (foot.querySelector('[data-act=open]').onclick = () => window.ay.open('https://claude.ai/settings/usage'));
        foot.querySelector('[data-act=alert]') && (foot.querySelector('[data-act=alert]').onclick = () => AY.togglePanel('settings', document.querySelector('.w-settings') || p, true));
      };

      const wireLimits = () => {
        body.querySelectorAll('[data-login]').forEach((b) => (b.onclick = () => { b.textContent = 'Dans le navigateur…'; window.ay.claudeLogin(all()[+b.dataset.login].dir); }));
        body.querySelectorAll('[data-act=add]').forEach((b) => (b.onclick = () => { b.textContent = 'Dans le navigateur…'; window.ay.claudeAdd(); }));
        body.querySelectorAll('[data-chat]').forEach((b) => (b.onclick = () => { const a = all()[+b.dataset.chat]; if (chat.dir !== a.dir && chat.messages.length) { chat.session = null; chat.messages.push({ role: 'note', text: `Nouveau fil avec ${label(a)}` }); } chat.dir = a.dir; saveChat(); setView('chat'); }));
        body.querySelectorAll('[data-main]').forEach((b) => (b.onclick = async () => {
          const a = all()[+b.dataset.main];
          await window.ay.setConfig({ claudeMain: mainAcc() === a ? '' : a.dir });
        }));
        body.querySelectorAll('[data-rm]').forEach((b) => (b.onclick = () => {
          if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.classList.add('sure'); b.title = 'Cliquer encore pour retirer'; return; }
          window.ay.claudeRemove(all()[+b.dataset.rm].dir);
        }));
        body.querySelectorAll('[data-ren]').forEach((b) => (b.onclick = () => {
          const i = +b.dataset.ren, a = all()[i], n = body.querySelector(`[data-name="${i}"]`);
          const inp = document.createElement('input');
          inp.className = 'input cl-ren'; inp.value = a.name || label(a); inp.maxLength = 30;
          n.replaceWith(inp); inp.focus(); inp.select();
          let done = false;
          const save = (keep) => { if (done) return; done = true; if (keep) { a.name = inp.value.trim(); window.ay.claudeRename(a.dir, a.name); } draw(); };
          inp.onkeydown = (e) => { if (e.key === 'Enter') save(true); if (e.key === 'Escape') { e.stopPropagation(); save(false); } };
          inp.onblur = () => save(true);
        }));
      };

      const wireChat = () => {
        const ta = body.querySelector('.cc-in'), btn = body.querySelector('.cc-send');
        const top = body.querySelector('.cc-top'), log = body.querySelector('.cc-log');
        const fit = () => { if (!ta) return; ta.style.height = 'auto'; ta.style.height = Math.min(ta.scrollHeight, 110) + 'px'; };
        if (ta) {
          ta.value = chat.draft || ''; fit();
          ta.oninput = () => { chat.draft = ta.value; fit(); };
          ta.onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); const v = ta.value; if (v.trim() && !chat.busy) { chat.draft = ''; ta.value = ''; send(v); } } };
          setTimeout(() => ta.focus(), 30);
        }
        if (btn) btn.onclick = () => { if (chat.busy) { window.ay.claudeChatStop(chat.busy); return; } const v = ta.value; if (v.trim()) { chat.draft = ''; ta.value = ''; send(v); } };
        if (log) {
          log.querySelectorAll('[data-sugg]').forEach((b) => (b.onclick = () => { ta.value = b.dataset.sugg; chat.draft = ta.value; ta.focus(); fit(); }));
          log.onclick = (e) => {
            const ins = e.target.closest('[data-install]');
            if (ins) { window.ay.claudeInstall(); ins.disabled = true; ins.textContent = 'Installation dans la fenêtre ouverte…'; return; }
            const c = e.target.closest('[data-copy]'); if (!c) return;
            navigator.clipboard.writeText(chat.messages[+c.dataset.copy].text).catch(() => {});
            c.innerHTML = Icons.get('check', 12); setTimeout(() => (c.innerHTML = Icons.get('copy', 12)), 1200);
          };
          scrollLog();
        }
        if (top) wireTop(top);
      };
      const wireTop = (top) => {
        const sel = top.querySelector('[data-acc]');
        if (sel) sel.onchange = () => { if (chat.messages.length && chat.dir !== sel.value) { chat.session = null; chat.messages.push({ role: 'note', text: `Nouveau fil avec ${label(all().find((x) => x.dir === sel.value))}` }); } chat.dir = sel.value; saveChat(); draw(); };
        top.querySelectorAll('[data-model]').forEach((b) => (b.onclick = () => { chat.model = b.dataset.model; saveChat(); top.querySelectorAll('[data-model]').forEach((x) => x.classList.toggle('on', x === b)); drawFoot(); }));
        const nw = top.querySelector('[data-act=new]');
        if (nw) nw.onclick = () => { if (chat.busy) window.ay.claudeChatStop(chat.busy); chat.busy = null; chat.messages = []; chat.session = null; saveChat(); draw(); };
      };

      const draw = () => {
        const v = view();
        p.querySelectorAll('[data-view]').forEach((b) => b.classList.toggle('on', b.dataset.view === v));
        body.dataset.view = v;
        if (v === 'limits') { body.innerHTML = limitsHTML(); wireLimits(); } else { body.innerHTML = chatHTML(); wireChat(); }
        drawFoot();
        requestAnimationFrame(() => AY.refreshPosition && AY.refreshPosition());
      };
      const setView = (v) => { ctx.store.set('claude.view', v); draw(); };
      p.querySelectorAll('[data-view]').forEach((b) => (b.onclick = () => setView(b.dataset.view)));
      p.querySelector('[data-act=refresh]').onclick = (e) => { e.currentTarget.classList.add('spin'); load(true).then(() => p.querySelector('[data-act=refresh]') && p.querySelector('[data-act=refresh]').classList.remove('spin')); };
      draw();

      // Mises à jour en direct sans tout reconstruire : la saisie et le défilement du chat sont préservés
      const offData = ctx.bus.on('claude', () => {
        if (view() === 'limits') { if (!body.querySelector('.cl-ren')) { body.innerHTML = limitsHTML(); wireLimits(); drawFoot(); } }
        else { const top = body.querySelector('.cc-top'); if (top && okAccounts().length) { top.innerHTML = chatTopHTML(); wireTop(top); } else if (!top || !okAccounts().length) draw(); }
      });
      const offUi = ctx.bus.on('claude:chatui', () => {
        if (view() !== 'chat') return;
        const log = body.querySelector('.cc-log'), btn = body.querySelector('.cc-send'), top = body.querySelector('.cc-top');
        if (!log) return draw();
        log.innerHTML = chatLogHTML(); scrollLog();
        if (btn) { btn.classList.toggle('stop', !!chat.busy); btn.innerHTML = Icons.get(chat.busy ? 'stop' : 'send', 15); btn.title = chat.busy ? 'Arrêter' : 'Envoyer (Entrée)'; }
        if (top) { top.innerHTML = chatTopHTML(); wireTop(top); }
        log.querySelectorAll('[data-sugg]').forEach((b) => (b.onclick = () => { const ta = body.querySelector('.cc-in'); ta.value = chat.draft = b.dataset.sugg; ta.focus(); }));
      });
      const tick = setInterval(() => { if (view() === 'limits' && !body.querySelector('.cl-ren')) { body.innerHTML = limitsHTML(); wireLimits(); } }, 30e3);
      return () => { offData(); offUi(); clearInterval(tick); panelEl = null; };
    },
  });

  const css = document.createElement('style');
  css.textContent = `
    .w-claude { width: calc(232 * var(--u)); gap: calc(8 * var(--u)); padding-left: 3px !important; }
    .cl-logo { width: calc(var(--item-h) - 6px); height: calc(var(--item-h) - 6px); border-radius: calc(var(--tile-r) - 2px); background: var(--claude); display: grid; place-items: center; flex: none; box-shadow: inset 0 1px 0 rgba(255,255,255,.2); }
    .cl-logo .ico { width: 62%; height: 62%; color: #fff; fill: #fff; }
    .cl-rows { flex: 1; min-width: 0; display: flex; flex-direction: column; justify-content: center; gap: 3px; }
    .cl-row { display: grid; grid-template-columns: calc(50 * var(--u)) 1fr calc(30 * var(--u)) calc(30 * var(--u)); align-items: center; gap: calc(6 * var(--u)); line-height: 1.1; }
    .cl-n { font-size: 11px; font-weight: 650; }
    .cl-row .t-bar { margin: 0; }
    .cl-r { font-size: 10.5px; color: var(--fg2); text-align: right; }
    .cl-row b { font-size: 11.5px; font-weight: 700; text-align: right; }
    body[data-size="large"] .cl-n, body[data-size="large"] .cl-row b { font-size: 12.5px; }
    body[data-size="small"] .cl-n, body[data-size="small"] .cl-row b { font-size: 10px; } body[data-size="small"] .cl-r { font-size: 9.5px; }

    /* Panneau */
    .cl-tabs { display: flex; margin: 0 12px 10px; }
    .cl-tabs button { flex: 1; display: inline-flex; align-items: center; justify-content: center; gap: 6px; padding: 6px 10px; }
    .cl-body { padding: 0 10px; display: flex; flex-direction: column; gap: 8px; }
    .cl-body[data-view=limits] { max-height: 440px; overflow-y: auto; }
    .cl-foot { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 10px 12px 12px; font-size: 11.5px; }
    .cl-fb { display: flex; align-items: center; gap: 2px; }
    .cl-fb .btn { display: inline-flex; align-items: center; gap: 5px; margin-left: 4px; }

    .cl-card { background: var(--row); border-radius: 14px; padding: 11px 12px; display: flex; flex-direction: column; gap: 10px; flex: none; border: 1px solid transparent; }
    .cl-card.blocked { border-color: color-mix(in srgb, var(--bad) 35%, transparent); }
    .cl-ch { display: flex; align-items: center; gap: 10px; min-width: 0; }
    .cl-av { width: 34px; height: 34px; border-radius: 50%; flex: none; display: grid; place-items: center; font-weight: 700; font-size: 14px; color: #fff;
      background: linear-gradient(140deg, hsl(var(--h) 70% 62%), hsl(calc(var(--h) + 40) 65% 48%)); box-shadow: inset 0 1px 0 rgba(255,255,255,.25); }
    .cl-who { display: flex; flex-direction: column; min-width: 0; flex: 1; line-height: 1.25; }
    .cl-nm { display: flex; align-items: center; gap: 6px; min-width: 0; }
    .cl-nm b { font-size: 13.5px; font-weight: 650; }
    .cl-who small { color: var(--fg2); font-size: 11px; }
    .cl-plan { font-size: 10px; font-weight: 700; padding: 1px 6px; border-radius: 5px; background: color-mix(in srgb, var(--claude) 22%, transparent); color: var(--claude); flex: none; }
    .cl-chip { font-size: 10.5px; font-weight: 650; padding: 3px 8px; border-radius: 99px; background: var(--hover); color: var(--fg2); flex: none; white-space: nowrap; }
    .cl-chip.good { background: color-mix(in srgb, var(--good) 16%, transparent); color: var(--good); }
    .cl-chip.warn { background: color-mix(in srgb, var(--warn) 16%, transparent); color: var(--warn); }
    .cl-chip.bad { background: color-mix(in srgb, var(--bad) 16%, transparent); color: var(--bad); }
    .cl-acts { display: none; gap: 0; flex: none; }
    .cl-card:hover .cl-acts { display: flex; } .cl-card:hover .cl-chip { display: none; }
    body.kbd .cl-acts { display: flex; }
    .cl-acts .icon-btn { width: 26px; height: 26px; }
    .cl-star.on { color: var(--accent); } .cl-star.on svg, .cl-main svg { fill: currentColor; }
    .cl-main { display: inline-flex; color: var(--accent); flex: none; }
    .cl-acts .icon-btn.sure { color: var(--bad); background: color-mix(in srgb, var(--bad) 14%, transparent); }
    .cl-ren { padding: 3px 7px; font-size: 13px; font-weight: 650; }

    .cl-g { display: flex; flex-direction: column; gap: 5px; }
    .cl-gt { display: flex; align-items: baseline; justify-content: space-between; font-size: 12px; font-weight: 600; }
    .cl-gt b { font-size: 15px; font-weight: 700; font-family: var(--font-num); }
    .cl-bar { position: relative; height: 7px; border-radius: 99px; background: var(--hover); }
    .cl-bar i { position: absolute; inset: 0 auto 0 0; border-radius: 99px; transition: width .5s var(--ease); }
    .cl-bar em { position: absolute; top: -3px; bottom: -3px; width: 2px; margin-left: -1px; border-radius: 2px; background: var(--fg); opacity: .55; }
    .cl-gs { display: flex; justify-content: space-between; gap: 8px; font-size: 11.5px; color: var(--fg2); }
    .cl-gs em { font-style: normal; color: var(--fg3); }
    .cl-in { color: var(--fg); font-weight: 600; white-space: nowrap; }
    .cl-bad { color: var(--bad); }
    .cl-warn { display: flex; align-items: center; gap: 6px; font-size: 11px; color: var(--warn); }
    .cl-x { display: flex; justify-content: space-between; font-size: 12px; color: var(--fg2); }
    .cl-stale { font-size: 11px; color: var(--fg3); }
    .cl-err { display: flex; align-items: center; justify-content: space-between; gap: 10px; font-size: 12px; color: var(--fg2); }
    .cl-best { flex: none; display: flex; align-items: center; gap: 8px; padding: 9px 12px; border-radius: 12px; font-size: 12px;
      background: color-mix(in srgb, var(--good) 12%, transparent); color: var(--fg); }
    .cl-best .ico { color: var(--good); flex: none; }
    .cl-best.bad { background: color-mix(in srgb, var(--bad) 12%, transparent); } .cl-best.bad .ico { color: var(--bad); }

    /* Chat */
    .cc-top { display: flex; align-items: center; gap: 8px; }
    .cc-sel { flex: 1; min-width: 0; padding: 5px 8px; border-radius: 9px; background: var(--hover); border: 0; color: var(--fg); font: inherit; font-size: 12px; outline: none; }
    .cc-sel option { background: var(--panel-solid, #222); }
    .cc-acc { flex: 1; display: flex; align-items: center; gap: 7px; font-size: 12.5px; font-weight: 600; min-width: 0; }
    .cc-acc .dot { width: 7px; height: 7px; border-radius: 50%; }
    .cc-models button { padding: 4px 8px; }
    .cc-log { height: 300px; overflow-y: auto; display: flex; flex-direction: column; gap: 10px; padding: 10px 4px; border-radius: 14px; background: var(--row); scroll-behavior: auto; }
    .cc-msg { position: relative; display: flex; gap: 8px; max-width: 100%; padding: 0 8px; user-select: text; }
    .cc-msg.user { justify-content: flex-end; }
    .cc-msg.user .cc-txt { background: var(--accent); color: var(--accent-fg, #fff); border-radius: 14px 14px 4px 14px; padding: 7px 11px; max-width: 82%; }
    .cc-msg.assistant .cc-txt { max-width: calc(100% - 30px); padding-top: 2px; }
    .cc-msg.err .cc-txt { color: var(--bad); }
    .cc-msg.missing .cc-txt { color: var(--fg); }
    .cc-install { display: block; margin-top: 8px; }
    .cc-av { width: 22px; height: 22px; border-radius: 7px; background: var(--claude); display: grid; place-items: center; flex: none; }
    .cc-txt { font-size: 12.5px; line-height: 1.5; overflow-wrap: anywhere; min-width: 0; }
    .cc-txt code { font-family: ui-monospace, Consolas, monospace; font-size: 11.5px; background: var(--hover); padding: 1px 4px; border-radius: 4px; }
    .cc-txt pre { margin: 6px 0; padding: 8px 10px; border-radius: 8px; background: rgba(0,0,0,.28); overflow-x: auto; }
    .cc-txt pre code { background: none; padding: 0; white-space: pre; }
    .cc-li { display: block; padding-left: 14px; position: relative; } .cc-li::before { content: '•'; position: absolute; left: 3px; color: var(--fg3); }
    .cc-copy { position: absolute; right: 6px; bottom: -6px; width: 22px; height: 22px; border-radius: 6px; display: grid; place-items: center; color: var(--fg2); background: var(--panel); opacity: 0; transition: opacity .15s; }
    .cc-msg:hover .cc-copy, .cc-copy:focus-visible { opacity: 1; } .cc-copy:hover { color: var(--fg); }
    .cc-note { align-self: center; font-size: 10.5px; color: var(--fg3); padding: 2px 8px; border-radius: 99px; background: var(--hover); }
    .cc-dots { display: inline-flex; gap: 3px; padding: 6px 0; }
    .cc-dots i { width: 6px; height: 6px; border-radius: 50%; background: var(--fg3); animation: cc-dot 1s infinite ease-in-out; }
    .cc-dots i:nth-child(2) { animation-delay: .15s; } .cc-dots i:nth-child(3) { animation-delay: .3s; }
    @keyframes cc-dot { 0%, 80%, 100% { opacity: .3; transform: translateY(0); } 40% { opacity: 1; transform: translateY(-3px); } }
    .cc-empty { margin: auto; display: flex; flex-direction: column; align-items: center; gap: 6px; text-align: center; padding: 10px; }
    .cl-logo.big { width: 40px; height: 40px; border-radius: 12px; margin-bottom: 4px; }
    .cc-empty b { font-size: 14px; }
    .cc-sugg { display: flex; flex-wrap: wrap; justify-content: center; gap: 6px; margin-top: 8px; }
    .cc-sugg .chip { font-size: 11.5px; }
    .cc-comp { display: flex; align-items: flex-end; gap: 6px; padding: 5px 5px 5px 12px; border-radius: 14px; background: var(--row); border: 1px solid var(--border); transition: border-color .15s; }
    .cc-comp:focus-within { border-color: color-mix(in srgb, var(--accent) 70%, transparent); }
    .cc-in { flex: 1; resize: none; border: 0; outline: none; background: none; color: var(--fg); font: inherit; font-size: 12.5px; line-height: 1.45; padding: 5px 0; max-height: 110px; }
    .cc-in::placeholder { color: var(--fg3); }
    .cc-send { width: 28px; height: 28px; border-radius: 9px; background: var(--claude); color: #fff; display: grid; place-items: center; flex: none; transition: filter .15s, transform .15s; }
    .cc-send:hover { filter: brightness(1.1); } .cc-send:active { transform: scale(.94); }
    .cc-send.stop { background: var(--fg); color: var(--panel-solid, #111); }
  `;
  document.head.appendChild(css);
})();
