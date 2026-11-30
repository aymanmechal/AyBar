// Widget Apps : applications épinglées de la barre Windows + fenêtres ouvertes
// Widget Épingles : apps et dossiers d'apps épinglés dans AyBar
(() => {
  const norm = (p) => (p || '').toLowerCase();
  // lancement qui échoue (app désinstallée ou déplacée) : on le dit, au lieu d'un clic sans effet
  const launchApp = (p, it, admin) => window.ay.launch(p, admin).then((r) => {
    const name = (it && (it.appName || it.name)) || 'cette app';
    if (r === 'introuvable') AY.notify('AyBar', `${name} est introuvable (désinstallée ou déplacée). Clic droit pour la désépingler.`);
    else if (r) AY.notify('AyBar', `${AY.win ? 'Windows n\'a' : 'Le système n\'a'} pas pu ouvrir ${name}.`);
  }).catch(() => {});
  // Clé de regroupement d'une fenêtre : les apps du Store (hébergées) par AppUserModelID, les autres par exécutable
  const winKey = (w) => (w.aumid && /ApplicationFrameHost|\\WindowsApps\\/i.test(w.path || '') ? 'aumid:' + norm(w.aumid) : norm(w.path) || 'hwnd:' + w.hwnd);
  let windows = [];
  const winListeners = new Set();
  // ordre d'apparition des fenêtres (stable, contrairement à l'ordre de premier plan) : sert au Ctrl+clic
  const seen = new Map(); let seq = 0;
  window.ay.onWindows((list) => {
    windows = list;
    const live = new Set(list.map((w) => w.hwnd));
    for (const h of seen.keys()) if (!live.has(h)) { seen.delete(h); thumbCache.delete(String(h)); }
    for (const w of list) if (!seen.has(w.hwnd)) seen.set(w.hwnd, seq++);
    winListeners.forEach((f) => f());
  });
  // Raccourcis d'apps acceptés à l'épinglage (comme le bouton « Ajouter »)
  const APP_RE = /\.(exe|lnk|url|appref-ms|bat|cmd)$/i;
  let lastPinned = []; // dernière rangée épinglée (le panneau d'un dossier y lit les clés de ses apps)

  const appIcon = (ctx, icon, name) => (icon ? `<img src="${icon}" draggable="false">` : `<span class="app-fallback">${ctx.esc((name || '?')[0].toUpperCase())}</span>`);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

  // ---------- Aperçu des fenêtres au survol (comme la barre Windows, en plus propre) ----------
  const pv = document.createElement('div');
  pv.id = 'win-preview'; pv.className = 'interactive'; pv.hidden = true;
  document.getElementById('root').appendChild(pv);
  let pvFor = null, pvShowT = null, pvHideT = null, pvSig = '';
  const thumbCache = new Map(); // hwnd -> dataURL (le dernier aperçu connu, utile pour les fenêtres réduites)
  function pvEnter(b) {
    clearTimeout(pvHideT);
    if (!b._it || !b._it.wins.length || document.body.classList.contains('ay-edit')) return;
    if (pvFor === b && !pv.hidden) return;
    clearTimeout(pvShowT);
    pvShowT = setTimeout(() => pvShow(b), pv.hidden ? 420 : 40);
  }
  function pvLeave() { clearTimeout(pvShowT); clearTimeout(pvHideT); pvHideT = setTimeout(pvHide, 240); }
  function pvHide() {
    clearTimeout(pvShowT); pvFor = null; pvSig = '';
    pv.classList.remove('show');
    setTimeout(() => { if (!pvFor) { pv.hidden = true; pv.innerHTML = ''; } }, 140);
  }
  pv.addEventListener('mouseenter', () => clearTimeout(pvHideT));
  pv.addEventListener('mouseleave', pvLeave);
  function pvPlace(b) {
    const r = b.getBoundingClientRect();
    const top = AY.config && AY.config.position === 'top';
    pv.style.left = Math.max(8, Math.min(r.left + r.width / 2 - pv.offsetWidth / 2, innerWidth - pv.offsetWidth - 8)) + 'px';
    pv.style.top = (top ? r.bottom + 10 : r.top - pv.offsetHeight - 10) + 'px';
  }
  async function pvShow(b) {
    const it = b._it;
    if (!it || !it.wins.length || !b.isConnected || document.querySelector('#panel:not([hidden])')) return;
    pvFor = b;
    pvRender(b);
    pv.hidden = false; pvPlace(b);
    requestAnimationFrame(() => pv.classList.add('show'));
    const th = await window.ay.windowThumbs(it.wins.map((w) => w.hwnd)).catch(() => ({}));
    for (const [h, u] of Object.entries(th)) thumbCache.set(h, u);
    if (pvFor !== b) return;
    pv.querySelectorAll('.pv-card').forEach((c) => {
      const u = thumbCache.get(c.dataset.h);
      if (u) { const box = c.querySelector('.pv-img'); const cur = box.querySelector('.pv-shot, .pv-ic'); const img = Object.assign(document.createElement('img'), { className: 'pv-shot', src: u, draggable: false }); cur ? cur.replaceWith(img) : box.prepend(img); }
    });
  }
  function pvRender(b) {
    const it = b._it;
    pvSig = it.wins.map((w) => w.hwnd + w.title + w.active + w.minimized).join('|');
    pv.innerHTML = it.wins.map((w) => {
      const ic = w.icon || it.icon || '';
      const shot = thumbCache.get(String(w.hwnd));
      return `<div class="pv-card ${w.active ? 'on' : ''}" data-h="${w.hwnd}">
        <div class="pv-top">${ic ? `<img src="${ic}" draggable="false">` : ''}<span class="ellipsis">${esc(w.title)}</span>
          <span class="pv-ctl"><button class="pv-b pv-min" title="Réduire">${Icons.get('minus', 12)}</button><button class="pv-b pv-max" title="Agrandir / restaurer">${Icons.get('maximize', 11)}</button><button class="pv-b pv-x" title="Fermer la fenêtre">${Icons.get('x', 12)}</button></span></div>
        <div class="pv-img">${shot ? `<img class="pv-shot" src="${shot}" draggable="false">` : ic ? `<img class="pv-ic" src="${ic}" draggable="false">` : ''}${w.minimized ? '<span class="pv-badge">Réduite</span>' : ''}</div></div>`;
    }).join('');
    pv.querySelectorAll('.pv-card').forEach((c) => {
      const h = +c.dataset.h;
      const close = () => { window.ay.closeWindow(h); c.classList.add('gone'); };
      c.addEventListener('click', (e) => {
        if (e.target.closest('.pv-x')) return close();
        if (e.target.closest('.pv-min')) { window.ay.minimizeWindow(h); return pvHide(); }
        if (e.target.closest('.pv-max')) { window.ay.maximizeWindow(h); return pvHide(); }
        window.ay.raiseWindow(h); pvHide();
      });
      c.addEventListener('auxclick', (e) => { if (e.button === 1) close(); });
    });
  }
  // Fenêtres ouvertes/fermées pendant l'aperçu : on le met à jour (ou on le ferme)
  winListeners.add(() => {
    if (!pvFor) return;
    if (!pvFor.isConnected || !pvFor._it || !pvFor._it.wins.length) return pvHide();
    const sig = pvFor._it.wins.map((w) => w.hwnd + w.title + w.active + w.minimized).join('|');
    if (sig !== pvSig) { pvRender(pvFor); pvPlace(pvFor); }
  });
  window.addEventListener('blur', () => pvHide());

  // ---------- Icônes (dossiers) ----------
  const iconCache = new Map();
  const getIcon = (p) => {
    if (!iconCache.has(p)) iconCache.set(p, window.ay.appIcon(p).catch(() => null));
    return iconCache.get(p);
  };
  const FOLDER_COLORS = ['', '#0a84ff', '#5e5ce6', '#bf5af2', '#ff375f', '#ff453a', '#ff9f0a', '#ffd60a', '#30d158', '#64d2ff', '#8e8e93'];
  let openFolder = null;      // id du dossier affiché dans le panneau
  let pendingOpen = null;     // dossier à ouvrir dès qu'il apparaît dans la rangée (création)
  let pendingRename = false;  // et son nom à éditer tout de suite
  const HOLD_MS = 420;        // maintien d'une icône sur une autre avant de créer un dossier

  AY.register({
    id: 'apps', name: 'Apps', category: 'Système', panelWidth: 352, panelManual: true,
    render(el, ctx) {
      el.classList.add('apps');
      el.classList.remove('btn-w');
      let pinned = [];

      async function loadPinned() {
        try { pinned = await window.ay.pinnedApps(); } catch { pinned = []; }
        lastPinned = pinned;
        draw();
      }
      let pinSig = '';
      let outside = !!ctx.config.folderAppsOutside;
      const onConfig = (c) => {
        const s = JSON.stringify([c.pins, c.hiddenPins, c.pinOrder]); if (s !== pinSig) { const first = !pinSig; pinSig = s; if (!first) loadPinned(); }
        if (!!c.folderAppsOutside !== outside) { outside = !!c.folderAppsOutside; draw(); }
      };
      onConfig(ctx.config);
      const offCfg = ctx.bus.on('config', onConfig);
      const offOpen = window.ay.onFolderOpen((v) => { const [id, mode] = String(v).split('#'); pendingOpen = id; pendingRename = mode === 'rename'; draw(); });

      const openFolderPanel = (b, rename) => {
        openFolder = b._it.id; pendingRename = !!rename;
        if (ctx.panelAnchor === b && !rename) return ctx.closePanel();
        ctx.openPanel(b);
      };

      function draw() {
        if (drag && drag.on) return; // pas de réorganisation pendant un glisser-déposer
        const groups = new Map();
        for (const w of windows) {
          const k = winKey(w);
          if (!groups.has(k)) groups.set(k, []);
          groups.get(k).push(w);
        }
        const items = [];
        const folders = [];
        for (const p of pinned) {
          if (p.folder) { const it = { folder: true, id: p.id, name: p.name, color: p.color, apps: p.apps, lnk: p.lnk, wins: [], pinned: true }; items.push(it); folders.push(it); continue; }
          const k = p.key || norm(p.target);
          const wins = (k && groups.get(k)) || [];
          if (k) groups.delete(k);
          items.push({ name: p.name, icon: p.icon, lnk: p.lnk, target: p.target, wins, pinned: true });
        }
        // un dossier montre un point si une de ses apps est ouverte ; ses fenêtres restent dans le dossier
        // (sauf réglage « Apps d'un dossier ouvertes : aussi dans le dock »), sinon Spotify apparaîtrait deux fois
        for (const f of folders) {
          f.run = f.apps.some((a) => a.key && groups.has(a.key));
          if (ctx.config.folderAppsOutside) continue;
          for (const a of f.apps) if (a.key && groups.has(a.key)) { f.wins.push(...groups.get(a.key)); groups.delete(a.key); }
        }
        for (const [, wins] of groups) {
          const w = wins[0];
          const name = w.path && !/ApplicationFrameHost/i.test(w.path) ? w.path.split(/[\\/]/).pop().replace(/\.exe$/i, '') : w.title;
          items.push({ name: wins.length === 1 ? w.title : name, appName: name, icon: w.icon, path: w.path, aumid: w.aumid, wins });
        }

        // Mise à jour clé par clé : les icônes existantes ne sont pas recréées (pas de clignotement)
        const keyOf = (it) => norm(it.lnk) || (it.wins[0] ? winKey(it.wins[0]) : norm(it.path));
        const old = new Map([...el.children].map((n) => [n.dataset.key, n]));
        items.forEach((it, i) => {
          const key = keyOf(it);
          let b = old.get(key);
          old.delete(key);
          const sig = it.folder ? 'F' : (it.icon || '').length + '|' + (it.icon ? '' : it.name);
          if (!b || b.dataset.sig !== sig) {
            const nb = it.folder
              ? ctx.h('<button class="app folder"><span class="fd-tile"><span class="fd-grid"></span></span><span class="dots"></span></button>')
              : ctx.h(`<button class="app"><span class="app-ic">${appIcon(ctx, it.icon, it.appName || it.name)}</span><span class="app-lbl"></span><span class="dots"></span></button>`);
            nb.dataset.key = key; nb.dataset.sig = sig;
            if (b) { if (ctx.panelAnchor === b) ctx.closePanel(); b.replaceWith(nb); }
            b = nb;
            b.addEventListener('click', (e) => {
              e.preventDefault();
              if (suppressClick) return;
              pvHide();
              const cur = b._it;
              if (cur.folder) return openFolderPanel(b);
              if (e.ctrlKey && e.shiftKey) return launchApp(pinPathOf(cur), cur, true); // en administrateur
              if (!cur.wins.length || e.shiftKey) return launchApp(pinPathOf(cur), cur);
              // Ctrl+clic : passe d'une fenêtre à l'autre (comme Windows), dans l'ordre d'ouverture
              if (e.ctrlKey && cur.wins.length > 1) {
                const ring = [...cur.wins].sort((x, z) => seen.get(x.hwnd) - seen.get(z.hwnd));
                const i = ring.findIndex((w) => w.active);
                return window.ay.raiseWindow(ring[(i + 1) % ring.length].hwnd);
              }
              window.ay.toggleApp(cur.wins.map((w) => w.hwnd));
            });
            b.addEventListener('auxclick', (e) => { if (e.button === 1 && !b._it.folder) launchApp(pinPathOf(b._it), b._it); });
            b.addEventListener('mouseenter', () => { if (!drag) pvEnter(b); });
            b.addEventListener('mouseleave', pvLeave);
            b.addEventListener('pointerdown', (e) => dragDown(e, b));
            b.addEventListener('pointermove', (e) => dragMove(e, b));
            b.addEventListener('pointerup', (e) => dragUp(e, b, false));
            b.addEventListener('pointercancel', (e) => dragUp(e, b, true));
            b.addEventListener('contextmenu', (e) => {
              e.preventDefault();
              pvHide();
              const cur = b._it;
              if (cur.folder) return window.ay.pinMenu(cur.id);
              const w = cur.wins.find((x) => x.active) || cur.wins[0];
              window.ay.appMenu({ pinned: !!cur.pinned, lnk: cur.lnk, target: cur.target, path: cur.path || (w && w.path), aumid: cur.aumid || (w && w.aumid), name: cur.appName || cur.name, hwnd: w && w.hwnd, hwnds: cur.wins.map((x) => x.hwnd), pids: cur.wins.map((x) => x.pid) });
            });
          }
          b._it = it;
          b.classList.remove('poof', 'merge-target', 'drop-into');
          if (it.folder) {
            // mini-icônes mises à jour sur place (le bouton, et donc le panneau ouvert, reste le même)
            ctx.set(b.querySelector('.fd-grid'), it.apps.slice(0, 4).map((a) => (a.icon ? `<img src="${a.icon}" draggable="false">` : '<i></i>')).join(''));
            b.style.setProperty('--fc', it.color || 'var(--fg3)');
            b.classList.toggle('tinted', !!it.color);
            b.classList.toggle('running', !!it.run);
            ctx.set(b.querySelector('.dots'), it.run ? '<i></i>' : '');
            b.dataset.tip = `${it.name} · ${it.apps.length} app${it.apps.length > 1 ? 's' : ''}`;
          } else {
            const active = it.wins.some((w) => w.active);
            b.classList.toggle('running', !!it.wins.length);
            b.classList.toggle('focused', active);
            const attn = !active && it.wins.some((w) => w.flash);
            if (attn !== b.classList.contains('attn')) {
              b.classList.toggle('attn', attn);
              if (attn) { b.classList.remove('bounce'); void b.offsetWidth; b.classList.add('bounce'); }
            }
            ctx.set(b.querySelector('.dots'), it.wins.slice(0, 3).map(() => '<i></i>').join(''));
            // avec des fenêtres ouvertes, l'aperçu remplace l'infobulle (comme Windows)
            if (it.wins.length) delete b.dataset.tip; else b.dataset.tip = it.name;
            const lw = it.wins.find((w) => w.active) || it.wins[0];
            const lb = b.querySelector('.app-lbl');
            if (lb) ctx.set(lb, lw ? ctx.esc(lw.title || it.appName || it.name || '') : '');
          }
          const label = it.folder ? b.dataset.tip : (it.appName || it.name) + (it.wins.length ? ` · ${it.wins.length} fenêtre${it.wins.length > 1 ? 's' : ''}` : '');
          if (b.getAttribute('aria-label') !== label) b.setAttribute('aria-label', label); // Narrateur
          if (el.children[i] !== b) el.insertBefore(b, el.children[i] || null);
        });
        for (const n of old.values()) { if (ctx.panelAnchor === n) ctx.closePanel(); n.remove(); }
        // dossier tout juste créé : on l'ouvre (nom à saisir)
        if (pendingOpen) {
          const fb = [...el.children].find((n) => n._it && n._it.folder && n._it.id === pendingOpen);
          if (fb) { pendingOpen = null; const r = pendingRename; requestAnimationFrame(() => fb.isConnected && openFolderPanel(fb, r)); }
        }
      }

      // ---------- Glisser-déposer (comme le Dock du Mac et l'écran d'accueil de l'iPhone) ----------
      // • glisser une app épinglée : la range ailleurs ; la tirer hors du dock : la désépingle
      // • glisser une app ouverte non épinglée dans la zone épinglée : l'épingle à cet endroit
      // • lâcher une app sur un dossier : elle y entre
      // • maintenir une app sur une autre : un dossier se crée avec les deux
      let drag = null, suppressClick = false;
      const isPin = (n) => n !== (drag && drag.b) && n._it && n._it.pinned;
      const pinPathOf = (it) => {
        if (it.pinned) return it.lnk;
        const w = it.wins[0]; if (!w) return it.path || '';
        return w.aumid && /ApplicationFrameHost|\\WindowsApps\\/i.test(w.path || '') ? 'shell:AppsFolder\\' + w.aumid : w.path;
      };
      const appOf = (it) => ({ path: pinPathOf(it), name: it.appName || it.name, icon: it.icon });
      function flip(move) {
        const before = new Map([...el.children].map((n) => [n, n.offsetLeft]));
        move();
        for (const [n, x] of before) {
          if (n === drag.b) continue;
          const d = x - n.offsetLeft; if (!d) continue;
          n.style.transition = 'none'; n.style.transform = `translateX(${d}px)`;
          n.getBoundingClientRect();
          n.style.transition = 'transform .24s var(--ease)'; n.style.transform = '';
        }
      }
      function setMerge(n, mode) {
        if (drag.mergeOn === n && drag.mergeMode === mode) return;
        clearMerge();
        drag.mergeOn = n; drag.mergeMode = mode;
        n.classList.add(mode === 'into' ? 'drop-into' : 'merge-target');
        drag.b.classList.add('merging');
      }
      function clearMerge() {
        clearTimeout(drag.holdT); drag.holdT = null; drag.holdOn = null;
        if (drag.mergeOn) drag.mergeOn.classList.remove('drop-into', 'merge-target');
        drag.mergeOn = null; drag.mergeMode = null;
        drag.b.classList.remove('merging');
      }
      function dragDown(e, b) {
        if (e.button !== 0 || !b._it || e.altKey || document.body.classList.contains('ay-edit')) return;
        drag = { b, x0: e.clientX, y0: e.clientY, on: false };
      }
      // appui relâché ailleurs (icône voisine, hors du dock, icône recréée) : sans ça, plus aucun aperçu au survol
      window.addEventListener('pointerup', () => { if (drag && !drag.on) drag = null; }, true);
      function dragStart(e, b) {
        drag.on = true;
        drag.wasPinned = !!b._it.pinned;
        drag.scale = (b.getBoundingClientRect().width / b.offsetWidth) || 1;
        drag.left0 = b.offsetLeft; drag.w = b.offsetWidth;
        drag.origNext = b.nextSibling;
        drag.order0 = [...el.children].filter((n) => n._it && n._it.pinned).map((n) => norm(n._it.lnk)).join('|');
        try { b.setPointerCapture(e.pointerId); } catch {}
        pvHide();
        if (ctx.panelAnchor) ctx.closePanel();
        const tip = document.getElementById('tooltip'); if (tip) { tip.classList.remove('show'); tip.hidden = true; }
        document.body.classList.add('ay-drag');
        b.classList.add('dragging');
      }
      function dragMove(e, b) {
        if (!drag || drag.b !== b) return;
        if (!drag.on) { if (Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < 5) return; dragStart(e, b); }
        const dx = (e.clientX - drag.x0) / drag.scale, dy = (e.clientY - drag.y0) / drag.scale;
        const top = ctx.config.position === 'top';
        drag.removing = drag.wasPinned && (top ? dy > 48 : dy < -48);
        b.classList.toggle('removing', drag.removing);
        const c = drag.left0 + dx + drag.w / 2; // centre de l'icône tirée, dans la rangée
        // icône survolée, et où : bord gauche / centre / bord droit
        let over = null, zone = null;
        if (!drag.removing) for (const n of el.children) {
          if (n === b || !n._it) continue;
          const L = n.offsetLeft, W = n.offsetWidth;
          if (c >= L && c <= L + W) { const r = (c - L) / W; over = n; zone = b._it.folder ? (r < 0.5 ? 'before' : 'after') : r < 0.27 ? 'before' : r > 0.73 ? 'after' : 'center'; break; }
        }
        if (over && zone === 'center') {
          if (over._it.folder) setMerge(over, 'into');
          else if (drag.mergeOn !== over && drag.holdOn !== over) {
            clearMerge();
            drag.holdOn = over;
            drag.holdT = setTimeout(() => { if (drag && drag.holdOn === over) setMerge(over, 'merge'); }, HOLD_MS);
          }
        } else {
          if (drag.mergeOn || drag.holdOn) clearMerge();
          // place dans la rangée épinglée
          const pins = [...el.children].filter(isPin);
          const last = pins[pins.length - 1];
          let ref;
          if (drag.removing) ref = undefined;
          else if (over && over._it.pinned) { drag.inZone = true; ref = zone === 'before' ? over : over.nextSibling; }
          else if (!over) {
            const zoneEnd = last ? last.offsetLeft + last.offsetWidth : 0;
            drag.inZone = drag.wasPinned || c < zoneEnd + drag.w * 0.5;
            if (!drag.wasPinned && !drag.inZone) ref = drag.origNext;
          } else if (!drag.wasPinned) { drag.inZone = false; ref = drag.origNext; }
          if (ref !== undefined && b.nextSibling !== ref && ref !== b) flip(() => el.insertBefore(b, ref));
        }
        b.style.transform = `translate(${drag.left0 + dx - b.offsetLeft}px, ${drag.removing ? dy : dy * 0.18}px)`;
      }
      function dragUp(e, b, cancel) {
        if (!drag || drag.b !== b) return;
        const d = drag;
        if (!d.on) { drag = null; return; }
        const merge = !cancel && d.mergeOn ? { n: d.mergeOn, mode: d.mergeMode } : null;
        clearMerge();
        drag = null;
        suppressClick = true; setTimeout(() => (suppressClick = false), 0);
        document.body.classList.remove('ay-drag');
        b.classList.remove('dragging', 'removing');
        b.style.transition = 'transform .28s var(--spring)'; b.style.transform = '';
        setTimeout(() => { b.style.transition = ''; }, 300);
        if (cancel) { if (d.origNext !== undefined) el.insertBefore(b, d.origNext); return draw(); }
        // ---- dans un dossier ----
        if (merge) {
          const t = merge.n, me = appOf(b._it);
          if (!me.path) return draw();
          b.classList.add('poof');
          const drop = (n) => { pinned = pinned.filter((p) => norm(p.lnk) !== norm(n._it.lnk)); };
          if (b._it.pinned) drop(b);
          if (merge.mode === 'into') {
            const f = pinned.find((p) => p.folder && p.id === t._it.id);
            if (f) f.apps = [...f.apps.filter((a) => norm(a.path) !== norm(me.path)), me];
            t.classList.add('drop-done'); setTimeout(() => t.classList.remove('drop-done'), 600);
            setTimeout(draw, 160);
            return window.ay.folderAdd({ id: t._it.id, apps: [me] });
          }
          const other = appOf(t._it); if (!other.path) return draw();
          const id = AY.uid(), fk = 'folder:' + id;
          const keys = [...el.children].filter((n) => n._it && n._it.pinned && n !== b).map((n) => (n === t ? fk : norm(n._it.lnk)));
          if (!keys.includes(fk)) keys.push(fk);
          // affichage immédiat : le dossier prend la place de l'app visée
          // les deux apps gardent leur ordre du dock (supprimer le dossier les remet exactement en place)
          const pair = d.left0 < t.offsetLeft ? [me, other] : [other, me];
          const fake = { folder: true, id, name: 'Dossier', color: '', apps: pair.map((a) => ({ ...a, key: '' })), lnk: fk, pkey: fk };
          const i = pinned.findIndex((p) => norm(p.lnk) === norm(t._it.lnk));
          if (i >= 0) pinned.splice(i, 1, fake); else pinned.push(fake);
          pendingOpen = id; pendingRename = true;
          setTimeout(draw, 160);
          return window.ay.folderAdd({ id, apps: pair, order: keys });
        }
        if (d.removing) {
          b.classList.add('poof');
          if (b._it.folder) { pinned = pinned.filter((p) => !(p.folder && p.id === b._it.id)); window.ay.folderDelete(b._it.id); return setTimeout(draw, 180); }
          pinned = pinned.filter((p) => norm(p.lnk) !== norm(b._it.lnk));
          window.ay.unpinApp(b._it.lnk);
          return setTimeout(draw, 180);
        }
        const keys = () => [...el.children].filter((n) => n._it && (n._it.pinned || n === b)).map((n) => norm(n === b ? pinPathOf(n._it) : n._it.lnk));
        if (!d.wasPinned) {
          if (!d.inZone) return draw();
          const p = pinPathOf(b._it); if (!p) return draw();
          const order = keys();
          window.ay.setConfig({ pins: [...(ctx.config.pins || []), { id: AY.uid(), type: 'app', path: p, name: b._it.appName || b._it.name }], pinOrder: order });
          return;
        }
        const order = keys();
        if (order.join('|') === d.order0) return draw();
        pinned.sort((a, z) => order.indexOf(norm(a.lnk)) - order.indexOf(norm(z.lnk)));
        window.ay.setConfig({ pinOrder: order });
        draw();
      }

      // ---------- Fichiers glissés depuis l'Explorateur (comme la barre Windows / le Dock) ----------
      // • sur une icône : l'ouvre avec cette app ; rester dessus un instant ramène sa fenêtre devant
      // • une app (.exe / .lnk) lâchée à côté des icônes : l'épingle ; sur un dossier : l'y range
      const dropTip = document.getElementById('drop-tip') || document.getElementById('root').appendChild(Object.assign(document.createElement('div'), { id: 'drop-tip' }));
      let dropOn = null, dropRaiseT = null;
      const isFiles = (e) => [...(e.dataTransfer && e.dataTransfer.types || [])].includes('Files');
      function dropTarget(b) {
        if (dropOn === b) return;
        if (dropOn) dropOn.classList.remove('drop-over');
        clearTimeout(dropRaiseT);
        dropOn = b;
        if (!b) { dropTip.classList.remove('show'); el.classList.remove('drop-pin'); return; }
        el.classList.remove('drop-pin');
        b.classList.add('drop-over');
        const it = b._it;
        dropTip.textContent = it.folder ? 'Ranger dans « ' + it.name + ' »' : 'Ouvrir avec ' + (it.appName || it.name || 'cette app');
        dropTip.classList.add('show');
        const r = b.getBoundingClientRect(), top = ctx.config.position === 'top';
        dropTip.style.left = Math.max(6, Math.min(r.left + r.width / 2 - dropTip.offsetWidth / 2, innerWidth - dropTip.offsetWidth - 6)) + 'px';
        // au-dessus de l'image du fichier glissé (environ 100 px au-dessus du curseur)
        dropTip.style.top = (top ? r.bottom + 110 : r.top - dropTip.offsetHeight - 110) + 'px';
        if (it.wins.length) dropRaiseT = setTimeout(() => { const w = it.wins.find((x) => x.active) || it.wins[0]; window.ay.peekWindow(w.hwnd); }, 900);
      }
      // Toute la bande du dock accepte les apps (pas seulement les 2 px entre les icônes)
      const zone = el.closest('#dock') || el;
      const onDragOver = (e) => {
        if (!isFiles(e)) return;
        e.preventDefault();
        const b = el.contains(e.target) && e.target.closest('.app');
        if (b && b._it) { e.dataTransfer.dropEffect = b._it.folder ? 'link' : 'copy'; dropTarget(b); }
        else { e.dataTransfer.dropEffect = 'link'; dropTarget(null); el.classList.add('drop-pin'); }
      };
      const onDragLeave = (e) => { if (!zone.contains(e.relatedTarget)) { dropTarget(null); el.classList.remove('drop-pin'); } };
      const onDrop = (e) => {
        if (!isFiles(e)) return;
        e.preventDefault();
        const b = dropOn; dropTarget(null); el.classList.remove('drop-pin');
        const files = [...e.dataTransfer.files].map((f) => window.ay.filePath(f)).filter(Boolean);
        if (!files.length) return;
        const apps = files.filter((f) => APP_RE.test(f));
        if (b && b._it && b._it.folder) {
          if (apps.length) window.ay.folderAdd({ id: b._it.id, apps: apps.map((f) => ({ path: f })) });
          return;
        }
        // des fichiers ordinaires lâchés sur une icône : ouverts avec cette app
        if (b && b._it && apps.length < files.length) {
          const it = b._it, w = it.wins[0];
          b.classList.add('drop-done'); setTimeout(() => b.classList.remove('drop-done'), 500);
          return window.ay.openWith({ lnk: it.lnk, target: it.target, path: it.path || (w && w.path), aumid: it.aumid || (w && w.aumid), files });
        }
        // des apps (sur une icône ou à côté) : épinglées à l'endroit visé, jamais lancées
        const next = [...el.children].find((n) => n._it && n._it.pinned && n.getBoundingClientRect().left + n.getBoundingClientRect().width / 2 > e.clientX);
        window.ay.pinsAdd({ files: apps, before: next ? next._it.lnk : null });
      };
      zone.addEventListener('dragover', onDragOver);
      zone.addEventListener('dragleave', onDragLeave);
      zone.addEventListener('drop', onDrop);

      loadPinned();
      winListeners.add(draw);
      const t = setInterval(loadPinned, 10 * 60e3); // épingles de Windows (reg.exe) : rarement modifiées ; celles d'AyBar arrivent par la config
      return () => { winListeners.delete(draw); clearInterval(t); offCfg(); offOpen(); zone.removeEventListener('dragover', onDragOver); zone.removeEventListener('dragleave', onDragLeave); zone.removeEventListener('drop', onDrop); };
    },

    // ---------- Panneau d'un dossier : grille façon Launchpad ----------
    // nom modifiable, couleur, apps réorganisables par glisser ; tirer une app hors du panneau la remet dans le dock
    panel(p, ctx) {
      const f = (ctx.config.pins || []).find((x) => x.id === openFolder && x.type === 'folder');
      if (!f) {
        // dossier tout juste créé : la config arrive dans un instant
        p.innerHTML = ctx.ui.head(Icons.get('folder', 16), 'Dossier');
        return ctx.bus.on('config', () => { if ((ctx.config.pins || []).some((x) => x.id === openFolder)) ctx.refreshPanel(); });
      }
      const save = (patch) => window.ay.setConfig({ pins: (ctx.config.pins || []).map((x) => (x.id === f.id ? { ...x, ...patch } : x)) });
      const keys = new Map(((lastPinned.find((x) => x.folder && x.id === f.id) || {}).apps || []).map((a) => [norm(a.path), a.key]));
      const running = (a) => { const k = keys.get(norm(a.path)) || norm(a.path); return windows.some((w) => winKey(w) === k); };
      p.innerHTML = `<div class="ph fd-head"><span class="fd-swatch" style="--fc:${f.color || 'var(--fg3)'}">${Icons.get('folder', 15)}</span><input class="fd-name" value="${ctx.esc(f.name)}" maxlength="30" spellcheck="false"><span class="ph-act"><button class="icon-btn" data-close title="Fermer">${Icons.get('x', 16)}</button></span></div>
        <div class="fd-colors">${FOLDER_COLORS.map((c) => `<button class="fd-c ${(f.color || '') === c ? 'on' : ''}" data-c="${c}" style="--c:${c || 'transparent'}" title="${c ? 'Couleur' : 'Aucune couleur'}">${c ? '' : Icons.get('x', 10)}</button>`).join('')}</div>
        <div class="fd-apps">${f.apps.map((a, i) => `<button class="fd-app ${running(a) ? 'run' : ''}" data-i="${i}"><img draggable="false"><span class="ellipsis">${ctx.esc(a.name)}</span><i class="fd-dot"></i></button>`).join('')}
          <button class="fd-app add" data-add><span class="fd-plus">${Icons.get('plus', 20)}</span><span>Ajouter</span></button></div>
        <div class="pf"><span>Glisse une app hors du panneau pour la remettre dans le dock</span></div>`;
      const grid = p.querySelector('.fd-apps');
      grid.style.position = 'relative'; // offsetLeft/Top des apps relatifs à la grille
      p.querySelectorAll('.fd-app[data-i]').forEach((b) => {
        const a = f.apps[+b.dataset.i];
        getIcon(a.path).then((u) => { if (u) b.querySelector('img').src = u; });
        b.addEventListener('click', (e) => {
          if (sup) return;
          const k = keys.get(norm(a.path)) || norm(a.path);
          const wins = windows.filter((w) => winKey(w) === k);
          // ouverte : ramène ses fenêtres (Maj+clic : nouvelle fenêtre), comme une icône du dock
          if (wins.length && !e.shiftKey) window.ay.toggleApp(wins.map((w) => w.hwnd)); else launchApp(a.path, a);
          ctx.closePanel();
        });
        b.addEventListener('contextmenu', (e) => { e.preventDefault(); window.ay.pinMenu(f.id, +b.dataset.i); });
        b.addEventListener('pointerdown', (e) => { if (e.button === 0) dg = { b, x0: e.clientX, y0: e.clientY, on: false }; });
        b.addEventListener('pointermove', (e) => move(e, b));
        b.addEventListener('pointerup', (e) => up(e, b));
        b.addEventListener('pointercancel', (e) => up(e, b, true));
      });
      // glisser une app dans la grille
      let dg = null, sup = false;
      const cells = () => [...grid.querySelectorAll('.fd-app[data-i]')];
      function move(e, b) {
        if (!dg || dg.b !== b) return;
        if (!dg.on) {
          if (Math.hypot(e.clientX - dg.x0, e.clientY - dg.y0) < 5) return;
          dg.on = true; b.setPointerCapture(e.pointerId); b.classList.add('dragging'); document.body.classList.add('ay-drag');
          const r = b.getBoundingClientRect(); dg.ox = e.clientX - r.left; dg.oy = e.clientY - r.top;
          // copie de l'icône sous le curseur, hors du panneau : elle n'est jamais coupée par ses bords
          // (sous Windows, la souris traverse les pixels transparents de la fenêtre)
          dg.ghost = Object.assign(document.createElement('div'), { id: 'fd-ghost', innerHTML: b.querySelector('img').outerHTML });
          document.getElementById('root').appendChild(dg.ghost);
        }
        dg.ghost.style.transform = `translate(${e.clientX - 26}px, ${e.clientY - 26}px)`;
        const pr = p.getBoundingClientRect();
        dg.out = e.clientX < pr.left - 16 || e.clientX > pr.right + 16 || e.clientY < pr.top - 16 || e.clientY > pr.bottom + 16;
        b.classList.toggle('out', dg.out);
        if (!dg.out) {
          // cellule sous le curseur, d'après sa place « au repos » (pas sa position animée : sinon l'ordre oscille)
          const g = grid.getBoundingClientRect();
          const x = e.clientX - g.left, y = e.clientY - g.top;
          let best = null;
          for (const n of cells()) { if (n === b) continue; if (x >= n.offsetLeft && x <= n.offsetLeft + n.offsetWidth && y >= n.offsetTop && y <= n.offsetTop + n.offsetHeight) { best = n; break; } }
          const bd = best ? 0 : 1e9;
          if (best && bd === 0) {
            const all = cells(), bi = all.indexOf(b), ti = all.indexOf(best);
            const ref = bi < ti ? best.nextSibling : best;
            if (ref !== b && b.nextSibling !== ref) {
              const before = new Map(all.map((n) => [n, n.getBoundingClientRect()]));
              grid.insertBefore(b, ref);
              for (const [n, r0] of before) {
                if (n === b) continue;
                const r1 = n.getBoundingClientRect(); const dx = r0.left - r1.left, dy = r0.top - r1.top; if (!dx && !dy) continue;
                n.style.transition = 'none'; n.style.transform = `translate(${dx}px,${dy}px)`; n.getBoundingClientRect();
                n.style.transition = 'transform .22s var(--ease)'; n.style.transform = '';
              }
            }
          }
        }
        dg.ghost.classList.toggle('out', dg.out);
      }
      function up(e, b, cancel) {
        if (!dg || dg.b !== b) return;
        const d = dg; dg = null;
        if (!d.on) return;
        sup = true; setTimeout(() => (sup = false), 0);
        document.body.classList.remove('ay-drag');
        b.classList.remove('dragging', 'out');
        if (d.ghost) { d.ghost.classList.add(d.out && !cancel ? 'drop' : 'back'); setTimeout(() => d.ghost.remove(), 180); }
        if (cancel) return ctx.refreshPanel();
        if (d.out) { b.classList.add('gone'); return window.ay.folderRemoveApp(f.id, +b.dataset.i); }
        const order = cells().map((n) => +n.dataset.i);
        if (order.some((v, i) => v !== i)) save({ apps: order.map((i) => f.apps[i]) });
      }
      p.querySelector('[data-add]').onclick = async () => {
        const l = await window.ay.pickApps();
        if (l.length) window.ay.folderAdd({ id: f.id, apps: l });
      };
      p.querySelectorAll('.fd-c').forEach((b) => (b.onclick = () => save({ color: b.dataset.c })));
      const name = p.querySelector('.fd-name');
      const commit = () => { const v = name.value.trim() || 'Dossier'; if (v !== f.name) save({ name: v }); };
      name.onchange = commit;
      // Entrée : on valide et on rend le focus au panneau (blur() ferait perdre le focus à toute la fenêtre)
      name.onkeydown = (e) => { if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (e.key === 'Escape') name.value = f.name; commit(); p.tabIndex = -1; p.focus({ preventScroll: true }); } };
      if (pendingRename) { pendingRename = false; setTimeout(() => { name.focus(); name.select(); }, 60); }
      const off = ctx.bus.on('config', () => {
        const nf = (ctx.config.pins || []).find((x) => x.id === f.id);
        if (!nf) return ctx.closePanel();
        if (JSON.stringify(nf) !== JSON.stringify(f) && document.activeElement !== name) ctx.refreshPanel();
      });
      return off;
    },
  });

  const css = document.createElement('style');
  css.textContent = `
    .w.apps { gap: 2px; padding: 0; overflow: visible; min-width: 24px; }
    .w.apps.clickable:hover { background: none; }
    .w.apps.clickable:active { transform: none; }
    .app { position: relative; width: var(--item-h); height: var(--item-h); border-radius: var(--tile-r); display: grid; place-items: center; transition: background .15s; flex: none; }
    .app:hover { background: var(--hover); }
    .app-lbl { display: none; }
    /* largeur fixe : le dock ne bouge pas quand un titre change (onglet, morceau…) */
    body.app-labels .app.running { width: calc(var(--item-h) * var(--lbl-w, 4.2)); grid-template-columns: auto minmax(0, 1fr); grid-auto-flow: column; justify-content: stretch; gap: 7px; padding: 0 8px 0 calc(var(--item-h) * .13); }
    body.app-labels #dock:not(.lbl-off) .app.running .dots { left: calc(var(--item-h) * .13 + 13.5px); transform: translateX(-50%); }
    body.app-labels #dock.lbl-off .app.running { width: var(--item-h); grid-template-columns: auto; justify-content: center; padding: 0; gap: 0; }
    body.app-labels #dock.lbl-off .app.running .app-lbl { display: none; }
    body.app-labels .app.running .app-lbl { display: block; justify-self: stretch; text-align: left; min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; font-size: 12.5px; color: var(--fg); }
    .app-ic { display: grid; place-items: center; transform: translateY(-1px); }
    .app img { width: calc(var(--item-h) * .74); height: calc(var(--item-h) * .74); object-fit: contain; transition: transform .25s var(--spring); }
    .app:hover img { transform: scale(1.07); }
    .app:active img { transform: scale(.86); }
    /* glisser-déposer */
    body.ay-drag, body.ay-drag * { cursor: grabbing !important; }
    .app.dragging { z-index: 5; transition: none !important; background: rgba(128,128,128,.03) !important; } /* jamais 100 % transparent : sinon la souris traverse la fenêtre */
    .app.dragging img { transform: scale(1.14) !important; filter: drop-shadow(0 6px 10px rgba(0,0,0,.35)); }
    .app.dragging .dots { opacity: 0; }
    .app.removing img { opacity: .45; transform: scale(.9) !important; }
    .app.removing::after { content: ''; position: absolute; top: 2px; right: 2px; width: 14px; height: 14px; border-radius: 50%;
      background: #ff453a url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 14 14'%3E%3Cpath d='M4 7h6' stroke='white' stroke-width='1.8' stroke-linecap='round'/%3E%3C/svg%3E") center/14px no-repeat; box-shadow: 0 2px 6px rgba(0,0,0,.3); }
    .app.poof { transition: opacity .18s, transform .18s !important; opacity: 0; transform: scale(.6) !important; }
    .app.focused { background: var(--hover); }
    .app-fallback { width: calc(var(--item-h) * .66); height: calc(var(--item-h) * .66); border-radius: 8px; background: linear-gradient(180deg, #5e8bff, #2f5bdc); color: #fff; display: grid; place-items: center; font-weight: 700; font-size: 14px; }
    .app .dots { position: absolute; bottom: 0; display: flex; gap: 2px; }
    .app .dots i { width: 4px; height: 4px; border-radius: 4px; background: var(--fg3); transition: width .25s var(--ease), background .2s; }
    .app.running .dots i { background: var(--accent); }
    .app.focused .dots i:first-child { width: 10px; }
    /* fichier glissé sur une icône */
    .app.drop-over { background: color-mix(in srgb, var(--accent) 22%, transparent); box-shadow: inset 0 0 0 1.5px var(--accent); }
    .app.drop-over .app-ic { transform: scale(1.12); transition: transform .18s var(--ease); }
    .app.drop-done .app-ic { animation: ay-bounce 0.7s cubic-bezier(.3,.7,.4,1) 1; }
    .w.apps.drop-pin { box-shadow: inset 0 0 0 1.5px color-mix(in srgb, var(--accent) 60%, transparent); border-radius: 12px; }
    #drop-tip { position: absolute; z-index: 10; padding: 5px 10px; border-radius: 8px; font-size: 12px; font-weight: 600; color: var(--fg); background: var(--panel);
      border: 1px solid var(--dock-border); box-shadow: 0 8px 24px rgba(0,0,0,.35); pointer-events: none; opacity: 0; transform: translateY(4px); transition: opacity .12s, transform .18s var(--ease); white-space: nowrap; }
    #drop-tip.show { opacity: 1; transform: none; }
    /* app qui demande l'attention : rebond façon Dock + halo et point orange qui pulse */
    .app.attn { background: color-mix(in srgb, #ff9f0a 16%, transparent); box-shadow: inset 0 0 0 1px color-mix(in srgb, #ff9f0a 45%, transparent); }
    .app.attn .dots i { background: #ff9f0a !important; animation: ay-attn 1.2s ease-in-out infinite; }
    .app.attn.bounce .app-ic { animation: ay-bounce 1.1s cubic-bezier(.3,.7,.4,1) 3; }
    @keyframes ay-attn { 50% { opacity: .35; } }
    @keyframes ay-bounce { 0%, 100% { transform: none; } 30% { transform: translateY(-7px); } 55% { transform: translateY(0); } 70% { transform: translateY(-2.5px); } 82% { transform: none; } }
    body[data-position="top"] .app.attn.bounce .app-ic { animation-name: ay-bounce-down; }
    @keyframes ay-bounce-down { 0%, 100% { transform: none; } 30% { transform: translateY(7px); } 55% { transform: none; } 70% { transform: translateY(2.5px); } 82% { transform: none; } }
    /* dossier d'apps : tuile teintée (couleur au choix) avec 4 mini-icônes, comme l'iPhone */
    .app.folder { --fc: var(--fg3); }
    .fd-tile { width: calc(var(--item-h) * .78); height: calc(var(--item-h) * .78); border-radius: calc(var(--item-h) * .22); display: grid; place-items: center;
      background: color-mix(in srgb, var(--fc) 16%, var(--tile)); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--fc) 30%, var(--tile-line)), inset 0 1px 0 rgba(255,255,255,.08);
      transition: transform .25s var(--spring), background .2s, box-shadow .2s; }
    .app.folder.tinted .fd-tile { background: linear-gradient(180deg, color-mix(in srgb, var(--fc) 48%, transparent), color-mix(in srgb, var(--fc) 30%, transparent)); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--fc) 60%, transparent), inset 0 1px 0 rgba(255,255,255,.18); }
    .app.folder:hover .fd-tile { transform: scale(1.05); }
    .app.folder.active { background: var(--hover); }
    .fd-grid { display: grid; grid-template-columns: 1fr 1fr; gap: calc(var(--item-h) * .045); width: 72%; height: 72%; }
    .fd-grid img, .fd-grid i { width: 100% !important; height: 100% !important; object-fit: contain; transform: none !important; }
    .fd-grid i { border-radius: 3px; background: var(--hover); }
    /* glisser une app sur un dossier / maintenir sur une autre app */
    .app.drop-into .fd-tile { transform: scale(1.22); box-shadow: inset 0 0 0 2px var(--accent), 0 0 0 4px color-mix(in srgb, var(--accent) 25%, transparent); }
    .app.merge-target { z-index: 1; }
    .app.merge-target .app-ic { transform: scale(.82); transition: transform .2s var(--ease); }
    .app.merge-target::before { content: ''; position: absolute; inset: 1px; border-radius: calc(var(--item-h) * .26); background: color-mix(in srgb, var(--accent) 22%, var(--tile)); box-shadow: inset 0 0 0 2px var(--accent); animation: ay-merge .3s var(--spring); z-index: -1; }
    @keyframes ay-merge { from { transform: scale(.6); opacity: 0; } }
    .app.dragging.merging img { transform: scale(.8) !important; opacity: .85; }
    .app.folder.drop-done .fd-tile { animation: ay-bounce .6s cubic-bezier(.3,.7,.4,1) 1; }
    /* panneau dossier */
    .fd-head { gap: 8px; }
    #panel[data-panel="apps"]:focus, #panel:focus { outline: none; }
    .fd-swatch { width: 26px; height: 26px; border-radius: 8px; display: grid; place-items: center; flex: none; color: #fff; background: color-mix(in srgb, var(--fc) 80%, transparent); }
    .fd-name { flex: 1; min-width: 0; background: none; border: 0; outline: none; font-family: var(--font-num); font-size: 16px; font-weight: 700; padding: 3px 6px; border-radius: 7px; }
    .fd-name:hover { background: var(--row); }
    .fd-name:focus { background: var(--row); box-shadow: inset 0 0 0 1.5px var(--accent); }
    .fd-colors { display: flex; gap: 7px; padding: 0 14px 8px; }
    .fd-c { width: 18px; height: 18px; border-radius: 50%; background: var(--c); display: grid; place-items: center; color: var(--fg3); box-shadow: inset 0 0 0 1px rgba(128,128,128,.35); transition: transform .2s var(--spring); }
    .fd-c:hover { transform: scale(1.15); }
    .fd-c.on { box-shadow: 0 0 0 2px var(--panel), 0 0 0 3.5px var(--fg); }
    .fd-apps { display: grid; grid-template-columns: repeat(4, 1fr); gap: 4px; padding: 2px 10px 6px; }
    .fd-app { position: relative; display: flex; flex-direction: column; align-items: center; gap: 5px; padding: 10px 4px 9px; border-radius: 12px; font-size: 11px; color: var(--fg2); min-width: 0; transition: background .12s, opacity .2s; touch-action: none; }
    .fd-app:hover { background: var(--hover); color: var(--fg); }
    .fd-app img { width: 40px; height: 40px; object-fit: contain; pointer-events: none; }
    .fd-app span.ellipsis { max-width: 100%; }
    .fd-app .fd-dot { position: absolute; top: 50px; width: 4px; height: 4px; border-radius: 4px; background: var(--accent); opacity: 0; }
    .fd-app.run .fd-dot { opacity: 1; }
    .fd-app.dragging { background: none; opacity: .25; }
    .fd-app.out { opacity: 0; }
    #fd-ghost { position: absolute; left: 0; top: 0; z-index: 12; width: 52px; height: 52px; pointer-events: none; display: grid; place-items: center;
      border-radius: 14px; background: color-mix(in srgb, var(--panel) 70%, transparent); }
    #fd-ghost img { width: 46px; height: 46px; object-fit: contain; filter: drop-shadow(0 8px 14px rgba(0,0,0,.4)); transition: transform .2s var(--spring); }
    #fd-ghost.out img { transform: scale(.88); }
    #fd-ghost.drop, #fd-ghost.back { transition: opacity .16s; opacity: 0; }
    .fd-app.gone { opacity: 0; }
    .fd-plus { width: 40px; height: 40px; border-radius: 11px; border: 1.5px dashed var(--border); display: grid; place-items: center; }
    /* aperçu des fenêtres */
    #win-preview { position: absolute; z-index: 9; display: flex; gap: 8px; padding: 8px; border-radius: 16px; max-width: calc(100vw - 16px); overflow-x: auto;
      background: var(--panel); border: 1px solid var(--dock-border); box-shadow: var(--dock-hl), 0 18px 50px rgba(0,0,0,.4); backdrop-filter: blur(40px) saturate(1.9);
      opacity: 0; transform: translateY(6px) scale(.98); transition: opacity .14s ease, transform .25s var(--ease), left .2s var(--ease); }
    #win-preview.show { opacity: 1; transform: none; }
    #win-preview::-webkit-scrollbar { display: none; }
    .pv-card { width: 212px; flex: none; border-radius: 11px; padding: 6px; cursor: default; transition: background .12s, opacity .2s, transform .2s; }
    .pv-card:hover { background: var(--hover); }
    .pv-card.on { background: color-mix(in srgb, var(--accent) 14%, transparent); }
    .pv-card.gone { opacity: 0; transform: scale(.94); pointer-events: none; }
    .pv-top { display: flex; align-items: center; gap: 7px; height: 22px; padding: 0 0 0 2px; font-size: 12px; font-weight: 600; }
    .pv-top > img { width: 16px; height: 16px; flex: none; }
    .pv-top .ellipsis { flex: 1; min-width: 0; }
    .pv-ctl { display: flex; gap: 2px; flex: none; opacity: 0; transition: opacity .12s; }
    .pv-card:hover .pv-ctl { opacity: 1; }
    .pv-b { width: 22px; height: 22px; border-radius: 7px; display: grid; place-items: center; color: var(--fg2); flex: none; transition: background .12s, color .12s; }
    .pv-b:hover { background: var(--hover); color: var(--fg); }
    .pv-x:hover { background: #e81123; color: #fff; }
    .pv-img { position: relative; }
    .pv-badge { position: absolute; right: 6px; bottom: 6px; padding: 2px 7px; border-radius: 6px; font-size: 10px; font-weight: 600; color: var(--fg2); background: var(--panel); border: 1px solid var(--border); }
    .pv-img { height: 124px; margin-top: 6px; border-radius: 8px; display: grid; place-items: center; overflow: hidden; background: rgba(0,0,0,.5); }
    .pv-shot { max-width: 100%; max-height: 100%; object-fit: contain; border-radius: 6px; }
    .pv-ic { width: 44px; height: 44px; opacity: .9; }
  `;
  document.head.appendChild(css);
})();
