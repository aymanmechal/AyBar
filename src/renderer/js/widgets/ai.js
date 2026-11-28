// Limites des autres IA : ChatGPT (fenêtre de 5 h et semaine), lues dans les journaux de Codex CLI
(() => {
  const { fmt, esc } = AY;
  Icons.add({
    sparkles: '<path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z"/><path d="M20 3v4"/><path d="M22 5h-4"/><path d="M4 17v2"/><path d="M5 18H3"/>',
  });
  let list = null;
  const load = async () => { try { list = await window.ay.aiLimits(); } catch {} AY.bus.emit('ailimits', list); };
  const gpt = () => (list || []).find((x) => x.id === 'codex');
  const PLANS = { plus: 'Plus', pro: 'Pro', team: 'Team', business: 'Business', enterprise: 'Enterprise', edu: 'Edu', free: 'Free' };
  const plan = (a) => PLANS[(a.plan || '').toLowerCase()] || a.plan || '';
  // nom d'une fenêtre d'après sa durée (5 h = session, 7 j = semaine)
  const winName = (l, def) => (!l.minutes ? def : l.minutes <= 600 ? 'Session' : l.minutes >= 9000 ? 'Semaine' : `${Math.round(l.minutes / 1440)} jours`);
  const limits = (a) => [[a.session, 'Session'], [a.weekly, 'Semaine']].filter(([l]) => l).map(([l, def]) => [winName(l, def), l]);
  const status = (a) => (!a ? 'Chargement…' : !a.installed ? 'Codex CLI absent' : !a.signedIn ? 'Non connecté' : a.apiKey ? 'Clé API (sans limites)' : 'Pas encore de relevé');
  const logo = (size) => `<span class="ai-logo" style="width:${size}px;height:${size}px">${Icons.get('sparkles', Math.round(size * 0.6))}</span>`;

  AY.register({
    id: 'chatgpt', name: 'ChatGPT (Codex)', category: 'IA', tile: true, panelWidth: 360,
    render(el, ctx) {
      const draw = () => {
        const a = gpt(), l = a ? limits(a) : [];
        ctx.set(el, `${logo(26)}${l.length ? `<div class="cl-rows">${l.map(([n, x]) => `<div class="cl-row"><span class="cl-n ellipsis">${n}</span>
            <span class="t-bar"><i style="width:${Math.min(x.pct, 100)}%;background:${ctx.levelColor(x.pct)}"></i></span>
            <span class="cl-r num">${x.resetsAt ? fmt.reset(x.resetsAt).replace(/^(\w+)\.? \d\d:\d\d$/, '$1') : ''}</span><b class="num">${x.pct}%</b></div>`).join('')}</div>`
          : `<div class="t-col"><span class="t-label">ChatGPT</span><span class="t-sub">${status(a)}</span></div>`}`);
        el.dataset.tip = l.length ? `ChatGPT · ${l.map(([n, x]) => `${n.toLowerCase()} ${x.pct}%`).join(' · ')}` : `ChatGPT · ${status(a)}`;
      };
      const off = ctx.bus.on('ailimits', draw);
      load();
      const t = setInterval(load, 60e3);
      draw();
      return () => { off(); clearInterval(t); };
    },
    panel(p, ctx) {
      const draw = () => {
        const a = gpt(), l = a ? limits(a) : [];
        p.innerHTML = ctx.ui.head(logo(22), 'ChatGPT', a && plan(a) ? esc(plan(a)) : '', `<button class="icon-btn" data-act="open" title="Utilisation sur chatgpt.com">${Icons.get('external', 15)}</button>`)
          + (l.length
            ? `${a.email ? `<div class="ai-who muted small">${esc(a.email)}</div>` : ''}${ctx.ui.sec('Limites', l.map(([n, x]) => ctx.ui.meter(n === 'Session' ? 'Session (5 h)' : n,
              x.resetsAt ? `revient ${fmt.reset(x.resetsAt).replace(/^(\d)/, 'dans $1')}` : x.pct ? '' : 'pas de fenêtre en cours', x.pct, ctx.levelColor(x.pct))).join(''))}`
              + ctx.ui.foot(`Relevé de Codex à ${a.at ? fmt.time(a.at) : '—'}${a.at && Date.now() - a.at > 864e5 ? ` (${new Date(a.at).toLocaleDateString('fr-FR')})` : ''}`)
            : `<div class="ai-help"><b>${status(a)}</b><p>AyBar lit les limites de ton abonnement ChatGPT (5 h et semaine) dans les journaux de <b>Codex CLI</b>.
                Installe Codex, connecte-toi avec ton compte ChatGPT, puis envoie un message : les limites s'affichent ici.</p>
                <button class="btn small" data-act="codex">${Icons.get('external', 12)} Installer Codex CLI</button></div>`);
        const q = (s) => p.querySelector(s);
        q('[data-act=open]').onclick = () => { window.ay.open('https://chatgpt.com/codex/settings/usage'); ctx.closePanel(); };
        if (q('[data-act=codex]')) q('[data-act=codex]').onclick = () => { window.ay.open('https://github.com/openai/codex'); ctx.closePanel(); };
      };
      draw();
      load();
      return ctx.bus.on('ailimits', draw);
    },
  });

  const css = document.createElement('style');
  css.textContent = `
    .w-chatgpt { width: calc(200 * var(--u)); gap: calc(8 * var(--u)); padding-left: 3px !important; }
    .w-chatgpt .ai-logo { width: calc(var(--item-h) - 6px) !important; height: calc(var(--item-h) - 6px) !important; border-radius: calc(var(--tile-r) - 2px); }
    .ai-logo { display: grid; place-items: center; flex: none; border-radius: 8px; background: #10a37f; color: #fff; box-shadow: inset 0 1px 0 rgba(255,255,255,.2); }
    .ai-who { padding: 0 14px 8px; }
    .ai-help { margin: 0 12px 12px; padding: 12px; border-radius: 14px; background: var(--row); font-size: 12px; line-height: 1.45; }
    .ai-help p { margin: 6px 0 10px; color: var(--fg2); }
  `;
  document.head.appendChild(css);
})();
