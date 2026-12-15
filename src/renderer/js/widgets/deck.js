// Widget Raccourcis (facultatif), façon Stream Deck : une grille de boutons dans le panneau, et jusqu'à 4 boutons
// posés directement dans la barre. Un bouton lance une app, un lien, un raccourci clavier, un texte, une commande,
// une touche multimédia ou une action AyBar, ou enchaîne plusieurs de ces actions (features/deck exécute).
// Éditeur et modèles : widgets/deck-edit.js (AY.deckEditor).
(() => {
  const { esc } = AY;
  const E = () => AY.deckEditor;
  const MAX = 32;
  let taken = []; // boutons dont la touche du clavier est déjà prise ailleurs (features/deck/hotkeys)
  const all = () => (AY.config && AY.config.deckButtons) || [];
  // Boutons posés dans la barre : réglage propre à chaque écran (principal deckBar, secondaire deckBarScreens[clé], à défaut deckBarSecondary)
  const inBar = () => {
    const c = AY.config || {}, own = (c.deckBarScreens || {})[AY.screenKey];
    return Math.min(4, Math.max(0, Number(AY.secondary ? (own ?? c.deckBarSecondary) : c.deckBar) || 0));
  };
  const setBar = (n) => save(AY.secondary ? { deckBarScreens: { ...(AY.config.deckBarScreens || {}), [AY.screenKey]: n } } : { deckBar: n });
  const save = (patch) => { Object.assign(AY.config, patch); AY.bus.emit('config', AY.config); window.ay.setConfig(patch); };
  // touches et texte partent vers la fenêtre au premier plan : le panneau se ferme d'abord pour la lui rendre
  const needsFocus = (b) => (b.steps || []).some((s) => s.type === 'keys' || s.type === 'text');

  // Exécute un bouton ; node : l'élément qui montre le résultat (barre de l'accent « parti », rouge en cas d'échec)
  async function press(b, node, ctx, say) {
    if (needsFocus(b) && ctx.panelOpen) ctx.closePanel();
    node.classList.remove('dk-ok', 'dk-ko');
    void node.offsetWidth;
    node.classList.add('dk-ok');
    const r = await window.ay.deckRun(b.id).catch((e) => ({ error: e.message }));
    clearTimeout(node.dkT);
    if (r && r.error) {
      node.classList.remove('dk-ok'); node.classList.add('dk-ko');
      const t = `« ${b.label} » : ${(b.steps || []).length > 1 ? `action ${r.step}, ` : ''}${r.error}`;
      if (say) say(t, true); else node.dataset.tip = t;
      node.dkT = setTimeout(() => { node.classList.remove('dk-ko'); node.dataset.tip = b.label; }, 4000);
      return r;
    }
    if (say && !(r && r.busy)) say(`« ${b.label} » lancé`);
    node.dkT = setTimeout(() => node.classList.remove('dk-ok'), 700);
    return r;
  }

  // ---------- Tuile : l'icône du widget, ou les premiers boutons + l'accès à la grille ----------
  function drawTile(el, ctx) {
    const l = all(), n = Math.min(inBar(), l.length);
    if (!n) {
      ctx.set(el, Icons.get('deck', 18));
      el.dataset.tip = l.length ? `Raccourcis · ${l.length} bouton${l.length > 1 ? 's' : ''}` : 'Raccourcis · aucun bouton';
      el.classList.remove('dk-strip');
      return;
    }
    el.classList.add('dk-strip');
    delete el.dataset.tip;
    ctx.set(el, l.slice(0, n).map((b) => `<button class="dk-mini" data-id="${esc(b.id)}" data-tip="${esc(b.label + (b.hotkey ? ` (${b.hotkey})` : ''))}" aria-label="${esc(b.label)}" style="${E().paint(b)}">${E().iconHtml(b, 18)}</button>`).join('')
      + `<button class="dk-mini dk-open" data-tip="Tous les raccourcis" aria-label="Tous les raccourcis">${Icons.get('deck', 16)}</button>`);
    E().fillAppIcons(el, 18);
    el.querySelectorAll('.dk-mini[data-id]').forEach((x) => x.addEventListener('click', (e) => {
      e.preventDefault();
      const b = all().find((y) => y.id === x.dataset.id);
      if (b) press(b, x, ctx);
    }));
  }

  // ---------- Panneau ----------
  let view = 'grid', editing = false, draft = null, isNew = false, hint = '';
  AY.register({
    id: 'deck', icon: 'deck', name: 'Raccourcis', category: 'Productivité', tile: true, panelWidth: 340,
    render(el, ctx) {
      drawTile(el, ctx);
      return ctx.bus.on('config', () => drawTile(el, ctx));
    },
    panel(p, ctx) {
      window.ay.deckTaken().then((t) => { taken = t || []; }).catch(() => {});
      const keep = (reason, on) => ctx.keepPanelOnBlur(reason, on);
      const toGrid = () => { view = 'grid'; draft = null; hint = ''; ctx.refreshPanel(); };
      const edit = (b, opts = {}) => { view = 'edit'; draft = b; isNew = !!opts.isNew; hint = opts.hint || ''; ctx.refreshPanel(); };
      const head = (title, actions = '') => ctx.ui.head(Icons.get('deck', 16), title, '', actions);

      if (view === 'edit' && draft) {
        p.innerHTML = head(isNew ? 'Nouveau bouton' : 'Modifier le bouton') + '<div class="dk-body"></div>';
        E().open(p.querySelector('.dk-body'), draft, {
          isNew, hint, keep, taken: taken.includes(draft.id),
          onCancel: toGrid,
          onSave: (b) => {
            const l = all().slice(), i = l.findIndex((x) => x.id === b.id);
            if (i >= 0) l[i] = b; else l.push(b);
            save({ deckButtons: l.slice(0, MAX) });
            toGrid();
          },
        });
        return null;
      }
      if (view === 'pick' || !all().length) {
        const first = !all().length;
        p.innerHTML = head(first ? 'Raccourcis' : 'Nouveau bouton')
          + `<div class="dk-pick">${first ? '<p class="dk-intro">Aucun bouton pour l\'instant. Un bouton fait en un clic ce que tu fais d\'habitude au clavier : couper ton micro, lancer OBS, ouvrir un jeu. Pars d\'un modèle :</p>' : ''}
            ${E().TEMPLATES.map((t, i) => `<button class="dk-tpl" data-t="${i}"><span class="dk-tpl-ic" style="${E().paint(t)}">${E().iconHtml(t, 18)}</span>
              <span class="dk-tpl-l"><b class="ellipsis">${esc(t.label)}</b><small class="ellipsis">${esc(E().summary(t))}</small></span></button>`).join('')}
            <div class="dk-foot"><button class="btn small" data-blank>Bouton vide</button>${first ? '' : '<button class="btn small" data-back>Revenir</button>'}</div></div>`;
        p.querySelectorAll('[data-t]').forEach((x) => (x.onclick = () => {
          const t = E().TEMPLATES[+x.dataset.t];
          edit({ id: AY.uid(), label: t.label, icon: t.icon, color: t.color, steps: t.steps.map((s) => ({ wait: 0, ...s })) }, { isNew: true, hint: t.hint });
        }));
        p.querySelector('[data-blank]').onclick = () => edit(E().blank(), { isNew: true });
        const back = p.querySelector('[data-back]');
        if (back) back.onclick = toGrid;
        return null;
      }

      p.innerHTML = head('Raccourcis', `<button class="icon-btn${editing ? ' on' : ''}" data-mode title="${editing ? 'Terminer' : 'Modifier, réordonner, supprimer'}" aria-pressed="${editing}">${Icons.get(editing ? 'check' : 'edit', 15)}</button>`)
        + `<div class="dk-grid${editing ? ' dk-editing' : ''}"></div><p class="dk-msg" role="status"></p>`
        + (editing ? `<div class="dk-bar"><span>Dans cette barre</span><div class="seg">${[0, 1, 2, 3, 4].map((n) => `<button data-bar="${n}" class="${inBar() === n ? 'on' : ''}">${n ? n : 'Aucun'}</button>`).join('')}</div></div>` : '');
      const grid = p.querySelector('.dk-grid'), msg = p.querySelector('.dk-msg');
      const say = (t, bad) => { msg.textContent = t; msg.classList.toggle('bad', !!bad); clearTimeout(say.t); say.t = setTimeout(() => (msg.textContent = ''), bad ? 6000 : 2500); };
      p.querySelector('[data-mode]').onclick = () => { editing = !editing; ctx.refreshPanel(); };
      p.querySelectorAll('[data-bar]').forEach((x) => (x.onclick = () => { setBar(+x.dataset.bar); ctx.refreshPanel(); }));

      const draw = () => {
        const l = all(), bar = inBar();
        grid.innerHTML = l.map((b, i) => `<button class="dk-b" data-id="${esc(b.id)}" style="${E().paint(b)}" title="${esc(E().summary(b) + (b.hotkey ? ` · touche ${b.hotkey}` : ''))}">
            ${E().iconHtml(b, 24)}<span class="dk-l ellipsis">${esc(b.label)}</span>
            ${editing ? `<i class="dk-pos num${i < bar ? ' dk-onbar' : ''}">${i + 1}</i><span class="dk-x" data-x role="button" aria-label="Supprimer ${esc(b.label)}">${Icons.get('x', 12)}</span>` : ''}</button>`).join('')
          + (editing && l.length < MAX ? `<button class="dk-b dk-add" data-add>${Icons.get('plus', 20)}<span class="dk-l">Ajouter</span></button>` : '');
        E().fillAppIcons(grid, 24);
        const add = grid.querySelector('[data-add]');
        if (add) add.onclick = () => { view = 'pick'; ctx.refreshPanel(); };
        grid.querySelectorAll('.dk-b[data-id]').forEach((x) => {
          const b = l.find((y) => y.id === x.dataset.id);
          if (!editing) { x.onclick = () => press(b, x, ctx, say); return; }
          x.querySelector('[data-x]').onclick = (e) => {
            e.stopPropagation();
            const before = all();
            save({ deckButtons: before.filter((y) => y.id !== b.id) });
            draw();
            AY.undo(p, `« ${b.label} » supprimé`, () => { save({ deckButtons: AY.undo.reinsert(all(), before, new Set([b.id])) }); draw(); });
          };
          dragToReorder(x, grid, () => edit(JSON.parse(JSON.stringify(b))), (ids) => {
            const by = new Map(all().map((y) => [y.id, y]));
            save({ deckButtons: ids.map((id) => by.get(id)).filter(Boolean) });
            draw();
          });
        });
      };
      draw();
      return ctx.bus.on('config', () => { if (!grid.querySelector('.dk-drag')) draw(); });
    },
  });

  // Mode Modifier : un clic ouvre l'éditeur, un glisser (plus de 5 px) déplace le bouton dans la grille
  function dragToReorder(x, grid, onClick, onDrop) {
    x.onpointerdown = (e) => {
      if (e.button !== 0 || e.target.closest('[data-x]')) return;
      const x0 = e.clientX, y0 = e.clientY;
      let moved = false;
      x.setPointerCapture(e.pointerId);
      x.onpointermove = (m) => {
        if (!moved && Math.hypot(m.clientX - x0, m.clientY - y0) < 5) return;
        moved = true; x.classList.add('dk-drag');
        x.style.pointerEvents = 'none';
        const over = document.elementFromPoint(m.clientX, m.clientY);
        x.style.pointerEvents = '';
        const t = over && over.closest('.dk-b[data-id]');
        if (t && t !== x && t.parentNode === grid) {
          const r = t.getBoundingClientRect();
          grid.insertBefore(x, m.clientX > r.left + r.width / 2 ? t.nextSibling : t);
        }
      };
      x.onpointerup = x.onpointercancel = () => {
        x.onpointermove = x.onpointerup = x.onpointercancel = null;
        x.classList.remove('dk-drag');
        if (!moved) onClick();
        else onDrop([...grid.querySelectorAll('.dk-b[data-id]')].map((n) => n.dataset.id));
      };
    };
  }

  const css = document.createElement('style');
  css.textContent = `
    .w-deck.dk-strip { padding: 0 3px !important; gap: 2px !important; }
    .w-deck.dk-strip.clickable:active { transform: none; }
    .dk-mini { position: relative; width: calc(var(--item-h) - 6px); height: calc(var(--item-h) - 6px); display: grid; place-items: center; border-radius: var(--r-ctl); color: var(--fg); }
    .dk-mini:hover { box-shadow: inset 0 0 0 1px currentColor; }
    .dk-open { color: var(--fg2); }
    .dk-ok::after, .dk-ko::after { content: ''; position: absolute; left: 0; right: 0; bottom: 0; height: 3px; background: var(--accent); }
    .dk-ko::after { background: var(--bad); }
    .dk-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; padding: 2px 14px 4px; }
    .dk-b { position: relative; aspect-ratio: 1; min-width: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px;
      padding: 6px 4px; border-radius: var(--tile-r); background: var(--row); color: var(--fg); box-shadow: inset 0 0 0 1px var(--border); }
    .dk-b:hover { box-shadow: inset 0 0 0 2px currentColor; }
    .dk-l { max-width: 100%; font-size: 11px; font-weight: 600; line-height: 1.2; }
    .dk-editing .dk-b { cursor: grab; }
    .dk-b.dk-drag { opacity: .55; cursor: grabbing; }
    .dk-add { background: none; color: var(--fg2); box-shadow: inset 0 0 0 1px var(--fg3); }
    .dk-pos { position: absolute; top: 3px; left: 5px; font-style: normal; font-size: 10.5px; font-weight: 700; opacity: .7; }
    .dk-pos.dk-onbar { opacity: 1; padding: 0 3px; background: var(--accent); color: var(--accent-fg); }
    .dk-x { position: absolute; top: 2px; right: 2px; width: 20px; height: 20px; display: grid; place-items: center; border-radius: var(--r-sm); background: var(--panel); color: var(--fg); cursor: pointer; }
    .dk-x:hover { background: var(--bad); color: #fff; }
    .dk-msg { min-height: 16px; margin: 4px 14px 10px; font-size: 12px; color: var(--fg2); }
    .dk-msg.bad { color: var(--bad); }
    .dk-bar { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin: 0 14px 14px; padding-top: 10px; border-top: 1px solid var(--border); font-size: 12px; color: var(--fg2); }
    .dk-pick { display: flex; flex-direction: column; gap: 4px; padding: 2px 14px 14px; }
    .dk-intro { margin: 0 0 6px; font-size: 12.5px; line-height: 1.45; color: var(--fg2); }
    .dk-tpl { display: flex; align-items: center; gap: 10px; padding: 6px; border-radius: var(--r-ctl); text-align: left; min-width: 0; }
    .dk-tpl:hover { background: var(--hover); }
    .dk-tpl-ic { flex: none; width: 34px; height: 34px; display: grid; place-items: center; border-radius: var(--r-ctl); background: var(--row); box-shadow: inset 0 0 0 1px var(--border); }
    .dk-tpl-l { display: flex; flex-direction: column; min-width: 0; }
    .dk-tpl-l b { font-size: 12.5px; font-weight: 600; }
    .dk-tpl-l small { font-size: 11.5px; color: var(--fg2); }
    .dk-pick .dk-foot { margin-top: 6px; }
  `;
  document.head.appendChild(css);
})();
