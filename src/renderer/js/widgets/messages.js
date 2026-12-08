// Messagerie : WhatsApp et Lien avec le mobile (messages et appels de l'iPhone ou d'Android). Ni l'un ni l'autre n'a d'API :
// AyBar lit leurs notifications dans le centre de notifications de Windows (features/notifications), en mémoire seulement.
// Pastille = notifications arrivées depuis la dernière visite ; clic sur une discussion = ouvrir l'app (pas de lien direct).
(() => {
  const { esc } = AY;
  Icons.add({
    whatsapp: '<path stroke="none" transform="scale(10.667)" d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z"/>',
  });
  const APPS = {
    whatsapp: {
      name: 'WhatsApp', color: '#25D366', logo: 'whatsapp', store: 'https://apps.microsoft.com/detail/9NKSQGP7F2NH', web: 'https://web.whatsapp.com',
      isWin: (w) => /WhatsAppDesktop/i.test(w.aumid || '') || /\\whatsapp(\.root)?\.exe$/i.test(w.path || ''),
      empty: 'Aucun message dans les notifications de Windows.',
    },
    phone: {
      name: 'Lien avec le mobile', short: 'Téléphone', color: '#0f6cbd', logo: 'phone', store: 'https://apps.microsoft.com/detail/9NMPJ99VJBWV',
      isWin: (w) => /YourPhone/i.test(w.aumid || '') || /\\(PhoneExperienceHost|YourPhone)\.exe$/i.test(w.path || ''),
      empty: 'Aucun message ni appel dans les notifications de Windows.',
      help: 'iPhone : connecte-le dans Lien avec le mobile (Bluetooth), puis sur l\'iPhone, Réglages → Bluetooth → ton PC → active « Afficher les notifications ».',
    },
  };
  const SETTINGS = 'ms-settings:privacy-notifications';
  let data = null;                 // { access, apps: { whatsapp: { installed, items }, phone: … } } ; null : pas encore lu
  const wins = { whatsapp: [], phone: [] };
  const seen = () => AY.store.get('msg.seen', {});
  const hidden = () => !!AY.store.get('msg.hide', false);

  const load = async (ask) => {
    try { data = await window.ay.msgNotifs(!!ask); } catch { return; }
    AY.bus.emit('msg');
  };
  window.ay.onWindows((list) => {
    let changed = false;
    for (const k of Object.keys(APPS)) {
      const l = list.filter(APPS[k].isWin);
      if (l.map((w) => w.hwnd + w.title + !!w.flash).join() !== wins[k].map((w) => w.hwnd + w.title + !!w.flash).join()) changed = true;
      wins[k] = l;
    }
    if (changed) AY.bus.emit('msg');
  });

  const app = (k) => (data && data.apps[k]) || { installed: true, items: [] };
  const installed = (k) => wins[k].length > 0 || app(k).installed;
  // Lien avec le mobile : « Appel manqué », « Appel entrant », « Missed call »… sur une ligne courte de la notification
  const CALL = /^(appel\b|(missed |incoming )?call\b|calling\b)/i;
  const callLine = (n) => n.texts.find((t) => t.length < 40 && CALL.test(t.trim()));
  // nouveaux : arrivés depuis la dernière visite ; WhatsApp met parfois le nombre de non-lus dans son titre, « (3) WhatsApp »
  const fresh = (k) => app(k).items.filter((n) => n.time > (seen()[k] || 0)).length;
  const unread = (k) => {
    let n = fresh(k);
    for (const w of wins[k]) { const m = /^\((\d+)\)/.exec(w.title || ''); if (m) n = Math.max(n, +m[1]); }
    return n || wins[k].some((w) => w.flash) ? { n } : null;
  };
  const markSeen = (k) => { AY.store.set('msg.seen', { ...seen(), [k]: Date.now() }); AY.bus.emit('msg'); };
  const show = (k) => {
    markSeen(k);
    return wins[k].length ? window.ay.raiseWindow(wins[k][0].hwnd) : window.ay.msgOpen(k);
  };

  // discussions : une ligne par expéditeur ou groupe (premier texte de la notification), la plus récente en haut ; appels à part
  function threads(k) {
    const out = [], by = new Map();
    for (const n of app(k).items) {
      const call = k === 'phone' ? callLine(n) : '';
      const name = (call ? n.texts.find((t) => t !== call) : n.texts[0]) || (call ? 'Appel' : APPS[k].name);
      const key = (call ? 'call:' : 'msg:') + name;
      let t = by.get(key);
      if (!t) { t = { name, call, text: call || n.texts.slice(1).join(' · '), time: n.time, count: 0 }; by.set(key, t); out.push(t); }
      t.count++;
    }
    return out;
  }
  const ago = (t) => {
    const m = Math.round((Date.now() - t) / 60e3);
    if (m < 1) return 'à l\'instant';
    if (m < 60) return `${m} min`;
    return new Date(t).toDateString() === new Date().toDateString() ? AY.fmt.time(t) : new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
  };
  const logo = (k, size) => `<span class="mg-logo" style="width:${size}px;height:${size}px;background:${APPS[k].color}">${Icons.get(APPS[k].logo, Math.round(size * 0.62))}</span>`;
  const plural = (n, w) => `${n} ${w}${n > 1 ? 's' : ''}`;

  function accessHtml() {
    const a = data && data.access;
    if (a === 'Denied') return `<div class="mg-card"><p>Windows bloque l'accès d'AyBar aux notifications.</p><button class="btn small primary" data-url="${SETTINGS}">Ouvrir les paramètres</button></div>`;
    if (a === 'Unspecified') return '<div class="mg-card"><p>AyBar lit les notifications de Windows pour montrer tes derniers messages ici. Rien n\'est enregistré ni envoyé.</p><button class="btn small primary" data-act="ask">Autoriser</button></div>';
    if (a === 'absent') return `<div class="mg-card"><p>${AY.win ? 'Cette version de Windows ne permet pas de lire les notifications.' : 'Lecture des notifications : Windows seulement.'}</p></div>`;
    return '';
  }
  // since : dernière visite avant l'ouverture du panneau (ses nouveautés restent marquées tant qu'il est ouvert)
  function listHtml(k, since) {
    const l = threads(k), hide = hidden();
    if (!l.length) return `<p class="mg-empty">${APPS[k].empty}</p>${APPS[k].help ? `<p class="mg-help">${APPS[k].help}</p>` : ''}`;
    return l.map((t) => `<button class="mg-it${t.time > since ? ' new' : ''}" data-act="show" title="Ouvrir ${esc(APPS[k].name)}">
        <span class="mg-av${t.call ? ' call' : ''}">${t.call ? Icons.get('phone', 14) : esc((t.name.trim()[0] || '?').toUpperCase())}</span>
        <span class="mg-tx"><b class="ellipsis">${esc(t.name)}${t.count > 1 ? ` <small>${t.count}</small>` : ''}</b>
          <small class="ellipsis">${esc(t.call ? t.text : hide ? (t.count > 1 ? plural(t.count, 'message') : 'Message') : t.text || 'Message')}</small></span>
        <time>${ago(t.time)}</time></button>`).join('');
  }

  function register(k) {
    const A = APPS[k], label = A.short || A.name;
    const state = () => {
      const u = unread(k);
      if (u && u.n) return k === 'phone' ? plural(u.n, 'nouveauté') : `${u.n} nouveau${u.n > 1 ? 'x' : ''} message${u.n > 1 ? 's' : ''}`;
      if (u) return 'Nouveaux messages';
      if (wins[k].length) return 'Ouvert';
      return !data ? '' : installed(k) ? 'Fermé' : 'Non installé';
    };
    AY.register({
      id: k, icon: k === 'phone' ? 'phone' : 'whatsapp', name: label, category: 'Apps', panelWidth: 340,
      actions: () => [
        installed(k) ? { label: wins[k].length ? `Afficher ${A.name}` : `Ouvrir ${A.name}`, run: () => show(k) } : { label: `Installer ${A.name}`, run: () => window.ay.open(A.store) },
        { label: 'Marquer comme vu', enabled: !!fresh(k), run: () => markSeen(k) },
      ],
      render(el, ctx) {
        const draw = () => {
          const u = unread(k), s = state();
          ctx.set(el, `<span class="mg-ic">${logo(k, 24)}${u ? `<i class="mg-badge ${u.n ? '' : 'dot'}">${u.n ? (u.n > 99 ? '99+' : u.n) : ''}</i>` : ''}</span>`);
          el.dataset.tip = `${A.name}${s ? ' · ' + s : ''}`;
        };
        const off = ctx.bus.on('msg', draw);
        load();
        const t = setInterval(() => { if (installed(k)) load(); }, 10e3);
        draw();
        return () => { off(); clearInterval(t); };
      },
      panel(p, ctx) {
        const since = seen()[k] || 0;
        markSeen(k);
        let sig = '';
        const draw = () => {
          const s = [JSON.stringify(data && data.access), installed(k), wins[k].length, hidden(), JSON.stringify(app(k).items), Math.floor(Date.now() / 60e3)].join('|');
          if (s === sig) return;
          sig = s;
          const body = !data ? '<p class="mg-empty mg-pad">Lecture des notifications…</p>'
            : !installed(k) ? `<div class="mg-card"><b>${A.name} n'est pas installé</b><p>Installe l'app officielle depuis le Microsoft Store : elle apparaîtra ici toute seule.</p>
                <button class="btn small primary" data-url="${A.store}">Installer</button></div>`
              : `<div class="mg-card mg-app"><span class="mg-dot ${wins[k].length ? 'on' : ''}"></span><span class="mg-app-t"><b class="ellipsis">${A.name} est ${wins[k].length ? 'ouvert' : 'fermé'}</b>
                  <small class="ellipsis">${esc(state())}</small></span><button class="btn small primary" data-act="show">${wins[k].length ? 'Afficher' : 'Ouvrir'}</button></div>`
                + (accessHtml() || ctx.ui.sec(k === 'phone' ? 'Messages et appels' : 'Discussions récentes', `<div class="mg-list">${listHtml(k, since)}</div>`));
          p.innerHTML = ctx.ui.head(logo(k, 22), A.name) + body
            + `<div class="pf mg-foot"><label class="mg-hide"><button class="switch ${hidden() ? 'on' : ''}" data-act="hide" role="switch" aria-checked="${hidden()}" aria-label="Masquer le texte des messages"></button>Masquer le texte des messages</label>
                ${A.web ? `<button class="mg-link" data-url="${A.web}">Version web</button>` : ''}</div>`;
        };
        p.onclick = (e) => {
          const b = e.target.closest('[data-act],[data-url]');
          if (!b) return;
          if (b.dataset.url) { window.ay.open(b.dataset.url); ctx.closePanel(); return; }
          const a = b.dataset.act;
          if (a === 'show') { show(k); ctx.closePanel(); } else if (a === 'ask') load(true);
          else if (a === 'hide') { AY.store.set('msg.hide', !hidden()); draw(); }
        };
        draw();
        load();
        const t = setInterval(() => { load(); draw(); }, 3000);
        const off = ctx.bus.on('msg', draw);
        return () => { off(); clearInterval(t); markSeen(k); };
      },
    });
  }
  register('whatsapp');
  register('phone');

  const css = document.createElement('style');
  css.textContent = `
    .mg-ic { position: relative; display: grid; flex: none; }
    .w-whatsapp .mg-logo, .w-phone .mg-logo { width: calc(var(--item-h) - 10px) !important; height: calc(var(--item-h) - 10px) !important; border-radius: calc(var(--tile-r) - 3px); }
    .mg-logo { display: grid; place-items: center; flex: none; border-radius: 8px; color: #fff; box-shadow: inset 0 1px 0 rgba(255,255,255,.2); }
    .mg-badge { position: absolute; top: -4px; right: -5px; min-width: 16px; height: 16px; padding: 0 4px; box-sizing: border-box; border-radius: 8px; background: #f23f43; color: #fff;
      font: 700 10px/16px system-ui, sans-serif; font-style: normal; text-align: center; box-shadow: 0 0 0 2px var(--panel, #000); }
    .mg-badge.dot { min-width: 9px; width: 9px; height: 9px; padding: 0; top: -2px; right: -3px; background: var(--fg); }
    .mg-card { margin: 0 12px; padding: 12px; border: 1px solid var(--sep); border-radius: var(--r-panel); background: var(--row); font-size: 12px; line-height: 1.45; }
    .mg-card + .mg-card, .mg-card + .sec { margin-top: 12px; }
    .mg-card p { margin: 0 0 10px; color: var(--fg2); }
    .mg-card > b { display: block; margin-bottom: 6px; font-size: 13px; }
    .mg-app { display: flex; align-items: center; gap: 12px; }
    .mg-dot { width: 8px; height: 8px; border-radius: 50%; flex: none; background: var(--fg3); }
    .mg-dot.on { background: var(--good); }
    .mg-app-t { display: flex; flex-direction: column; flex: 1; min-width: 0; line-height: 1.3; }
    .mg-app-t b { font-size: 13px; font-weight: 600; }
    .mg-app-t small { color: var(--fg2); font-size: 11.5px; }
    .mg-app .btn { flex: none; min-width: 76px; }
    .mg-list { display: flex; flex-direction: column; gap: 2px; max-height: 320px; overflow-y: auto; }
    .mg-it { display: flex; align-items: center; gap: 10px; width: 100%; padding: 6px 8px; border: 0; border-radius: var(--r-sm); background: none; color: var(--fg); font: inherit; text-align: left; cursor: pointer; }
    .mg-it:hover { background: var(--hover); }
    .mg-av { display: grid; place-items: center; flex: none; width: 30px; height: 30px; border-radius: 50%; background: var(--hover); font-weight: 700; font-size: 12px; }
    .mg-av.call { color: var(--bad); }
    .mg-it.new .mg-av { box-shadow: 0 0 0 2px var(--accent); }
    .mg-tx { display: flex; flex-direction: column; flex: 1; min-width: 0; line-height: 1.3; }
    .mg-tx b { font-size: 12.5px; font-weight: 600; } .mg-tx b small { color: var(--fg3); font-weight: 500; }
    .mg-tx > small { color: var(--fg2); font-size: 11.5px; }
    .mg-it time { flex: none; align-self: flex-start; margin-top: 2px; color: var(--fg3); font-size: 11px; }
    .mg-it.new time { color: var(--accent); font-weight: 600; }
    .mg-empty { margin: 4px 8px; color: var(--fg2); font-size: 12px; } .mg-pad { margin: 4px 24px 12px; }
    .mg-help { margin: 8px 8px 4px; color: var(--fg3); font-size: 11.5px; line-height: 1.45; }
    .mg-foot { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
    .mg-hide { display: flex; align-items: center; gap: 8px; font-size: 11.5px; color: var(--fg2); cursor: pointer; }
    .mg-link { padding: 0; border: 0; background: none; color: var(--fg2); font: inherit; font-size: 11.5px; cursor: pointer; }
    .mg-link:hover { color: var(--fg); text-decoration: underline; }
  `;
  document.head.appendChild(css);
})();
