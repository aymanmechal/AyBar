// Historique du presse-papiers : ce qui a été copié (textes et images), lu dans l'historique de Windows (Win+V) quand le
// panneau est ouvert. Un clic recopie. L'épingle garde un texte en haut, même après un redémarrage (stockage local, sauvegarde comprise).
(() => {
  const { esc } = AY;
  const NAME = 'Historique du presse-papiers', MAX = 30;
  const pins = () => AY.store.get('snippets', []);
  const save = (l) => AY.store.set('snippets', l.slice(0, MAX));
  // un texte déjà épinglé remonte en tête au lieu d'être doublé
  const pin = (text) => save([{ id: AY.uid(), text }, ...pins().filter((x) => x.text !== text)]);
  const ago = (ts) => {
    const m = Math.floor((Date.now() - ts) / 60000);
    if (m < 1) return 'À l\'instant';
    if (m < 60) return `Il y a ${m} min`;
    const day = AY.fmt.dayKey(ts) === AY.fmt.dayKey(Date.now()) ? '' : AY.fmt.cap(new Date(ts).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric' })) + ' ';
    return day + AY.fmt.time(ts);
  };

  AY.register({
    id: 'snippets', icon: 'clipList', name: NAME, category: 'Productivité', panelWidth: 340,
    render(el) { el.innerHTML = Icons.get('clipList', 17); el.dataset.tip = NAME; },
    panel(p, ctx) {
      p.innerHTML = ctx.ui.head(Icons.get('clipList', 16), NAME) + '<div class="sn-msg" role="status"></div><div class="sn-list"></div>';
      const list = p.querySelector('.sn-list'), msg = p.querySelector('.sn-msg');
      let hist, failed = false, rows = new Map(); // hist : undefined = lecture en cours, null = pas d'historique sur ce système
      const say = (t) => { msg.textContent = t; clearTimeout(say.t); say.t = setTimeout(() => (msg.textContent = ''), 2500); };
      const unpin = (text) => {
        const before = pins(), gone = before.filter((s) => s.text === text);
        save(before.filter((s) => s.text !== text));
        AY.undo(p, 'Épingle retirée', () => save(AY.undo.reinsert(pins(), before, new Set(gone.map((s) => s.id)))));
      };
      const row = (key, x, pinned) => {
        rows.set(key, x);
        const body = x.img ? `<img src="${x.img}" alt="Image copiée">` : `<span class="sn-x">${esc(x.text.trim().slice(0, 400))}</span>`;
        const meta = x.at ? `<small>${ago(x.at)}${x.img ? ` · ${x.w} × ${x.h}` : ''}</small>` : '';
        return `<div class="sn" data-key="${esc(key)}"><button class="sn-t" title="Copier">${body}${meta}</button>
          ${x.at ? `<button class="icon-btn sn-del" title="Effacer de l'historique">${Icons.get('trash', 13)}</button>` : ''}
          ${x.img || x.long ? '' : `<button class="icon-btn sn-pin${pinned ? ' on' : ''}" aria-pressed="${pinned}" title="${pinned ? 'Retirer l\'épingle' : 'Épingler'}">${Icons.get('pin', 13)}</button>`}</div>`;
      };
      const empty = (text, btn = '') => `<div class="sn-empty">${Icons.duo('clipList', 26)}<span>${text}</span>${btn}</div>`;
      const recent = () => {
        if (failed) return empty('AyBar n\'arrive pas à lire l\'historique de Windows.', '<button class="btn small" data-winv>Ouvrir celui de Windows (Win+V)</button>');
        if (hist === undefined) return '';
        if (!hist) return empty('L\'historique n\'existe que sous Windows. Ici, tu peux garder le texte que tu viens de copier.', '<button class="btn small" data-paste>Épingler le texte copié</button>');
        if (!hist.enabled) return empty('L\'historique du presse-papiers est désactivé dans Windows.', '<button class="btn primary small" data-enable>Activer l\'historique</button>');
        if (!hist.items.length) return empty('Rien pour l\'instant. Ce que tu copies apparaîtra ici.');
        const have = new Set(pins().map((s) => s.text));
        return hist.items.map((x) => row('h' + x.id, x, have.has(x.text))).join('');
      };
      const draw = () => {
        const l = pins();
        rows = new Map();
        ctx.set(list, (l.length ? `<div class="sn-h">Épinglés</div>${l.map((s) => row('p' + s.id, { text: s.text }, true)).join('')}<div class="sn-h">Récents</div>` : '') + recent());
      };
      const load = async () => {
        try { hist = await window.ay.clipHistory(); failed = false; } catch (e) { if (!failed) console.warn('presse-papiers', e.message); failed = true; }
        draw();
      };
      list.onclick = async (e) => {
        const b = e.target.closest('button');
        if (!b) return;
        if (b.matches('[data-winv]')) { ctx.closePanel(); window.ay.clipboard(); return; }
        if (b.matches('[data-paste]')) { const t = await window.ay.clipRead(); if (t.trim()) pin(t); else say('Pas de texte dans le presse-papiers'); return; }
        if (b.matches('[data-enable]')) {
          await window.ay.clipEnable(); await new Promise((r) => setTimeout(r, 1000)); await load();
          if (hist && !hist.enabled) say('Windows refuse d\'activer l\'historique');
          return;
        }
        const n = b.closest('.sn'), x = rows.get(n.dataset.key);
        if (b.matches('.sn-pin')) { if (b.classList.contains('on')) unpin(x.text); else pin(x.text); return; }
        if (b.matches('.sn-del')) { if (!await window.ay.clipDel(x.id).catch(() => false)) say('Windows n\'a pas pu effacer cet élément'); load(); return; }
        // recopié par Windows (mise en forme et image gardées) ; s'il refuse, AyBar copie le texte
        const ok = (x.id && await window.ay.clipUse(x.id).catch(() => false)) || (x.text && !x.long && await window.ay.clipWrite(x.text));
        if (!ok) { say('Windows n\'a pas pu recopier cet élément'); load(); return; }
        n.classList.add('copied'); say('Copié · Ctrl+V pour coller');
        setTimeout(() => ctx.closePanel(), 600);
      };
      draw(); load();
      const t = setInterval(load, 2000), off = ctx.bus.on('store:snippets', draw);
      return () => { clearInterval(t); off(); };
    },
  });

  const css = document.createElement('style');
  css.textContent = `
    .sn-msg { margin: 0 18px; font-size: 12px; color: var(--fg2); } .sn-msg:not(:empty) { margin-bottom: 8px; }
    .sn-list { display: flex; flex-direction: column; gap: 4px; margin: 0 14px 14px; max-height: 400px; overflow-y: auto; }
    .sn-h { padding: 6px 4px 2px; font-size: 11.5px; font-weight: 600; color: var(--fg2); }
    .sn { display: flex; align-items: center; flex: none; padding: 2px 4px 2px 2px; background: var(--row); border-radius: 11px; transition: background .15s; }
    .sn:hover { background: var(--hover); }
    .sn-t { flex: 1; min-width: 0; text-align: left; padding: 8px; font-size: 12.5px; line-height: 1.35; border-radius: 9px; }
    .sn-x { white-space: pre-wrap; word-break: break-word; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
    .sn-t img { display: block; max-width: 100%; max-height: 90px; border-radius: 7px; }
    .sn-t small { display: block; margin-top: 3px; font-size: 11px; color: var(--fg2); }
    .sn.copied { background: color-mix(in srgb, var(--accent) 22%, var(--row)); }
    .sn .icon-btn { width: 28px; height: 28px; opacity: 0; transition: opacity .15s; }
    .sn:hover .icon-btn, .sn:focus-within .icon-btn, .sn .sn-pin.on { opacity: 1; } .sn .sn-pin.on { color: var(--accent); }
    .sn-empty { display: flex; flex-direction: column; align-items: center; gap: 10px; padding: 16px 18px 12px; color: var(--fg2); text-align: center; font-size: 12px; }
  `;
  document.head.appendChild(css);
})();
