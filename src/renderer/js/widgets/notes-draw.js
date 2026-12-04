// Notes, onglet Dessin : petit Paint (pinceau, gomme, pot de peinture, pipette, trait, rectangle, ellipse, couleurs,
// 3 tailles, annuler / rétablir), souris, stylet et tactile.
// Le dessin en cours est gardé (stockage local ay.drawDraft) : fermer le panneau ne perd rien. Enregistrer écrit un PNG
// dans le dossier des notes (features/notes) ; les derniers dessins se rouvrent d'un clic pour être continués.
(() => {
  Icons.add({
    ndUndo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
    ndRedo: '<path d="m15 14 5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/>',
    ndBrush: '<path d="M19 3 9.5 12.5"/><path d="M9.5 12.5c-2.5 0-4 1.6-4 4 0 1.7-1 2.8-2.5 3.5 4.6.9 8.5-.6 8.5-5.5Z"/>',
    ndEraser: '<path d="m7 21-4-4L14 6l6 6-9 9Z"/><path d="M7 21h14"/><path d="m9 11 6 6"/>',
    ndFill: '<path d="m4 11 7-7 8 8-7 7a1.5 1.5 0 0 1-2 0l-6-6a1.5 1.5 0 0 1 0-2Z"/><path d="M4.5 12h14"/><path d="M21 16c.8 1.2 1.2 2 1.2 2.6a1.2 1.2 0 0 1-2.4 0c0-.6.4-1.4 1.2-2.6Z"/>',
    ndPick: '<path d="m14 7 3 3"/><path d="m16 5 1.5-1.5a2.1 2.1 0 0 1 3 3L19 8l1 1-2 2-6-6 2-2Z"/><path d="M13 8 5 16v3h3l8-8"/>',
    ndLine: '<path d="M5 19 19 5"/>',
    ndRect: '<rect x="4" y="6" width="16" height="12"/>',
    ndEllipse: '<ellipse cx="12" cy="12" rx="9" ry="7"/>',
  });
  // Toile en pixels fixes (2 × la taille affichée) : même rendu et même PNG quelle que soit l'échelle de l'écran
  const W = 744, H = 520, PAPER = '#ffffff';
  const COLORS = [['#141414', 'Noir'], ['#868e96', 'Gris'], ['#e03131', 'Rouge'], ['#f76707', 'Orange'], ['#ffcc00', 'Jaune'],
    ['#2f9e44', 'Vert'], ['#1971c2', 'Bleu'], ['#8b5a2b', 'Marron']];
  const SIZES = [[2, 'Fin'], [6, 'Moyen'], [16, 'Épais']];
  const MAX_UNDO = 25, MAX_RECENT = 6;
  // outil, icône, infobulle, touche ; les formes (trait, rectangle, ellipse) se tracent en glissant
  const TOOLS = [['brush', 'ndBrush', 'Pinceau', 'B'], ['eraser', 'ndEraser', 'Gomme', 'E'],
    ['fill', 'ndFill', 'Pot de peinture : remplit la zone fermée sous le clic', 'G'], ['pick', 'ndPick', 'Pipette : prend une couleur du dessin', 'I'],
    ['line', 'ndLine', 'Trait droit · Maj : horizontal, vertical ou à 45°', 'L'], ['rect', 'ndRect', 'Rectangle · Maj : carré', 'R'],
    ['ellipse', 'ndEllipse', 'Ellipse · Maj : cercle', 'O']];
  const SHAPES = ['line', 'rect', 'ellipse'];
  // écart de couleur (somme des 3 canaux) encore rempli par le pot : couvre le bord adouci des traits
  const FILL_TOL = 192;
  // Gardés tant qu'AyBar tourne : annuler marche encore après avoir fermé puis rouvert le panneau
  const S = { tool: 'brush', last: 'brush', color: COLORS[0][0], custom: '', size: 1, hist: [], pos: -1, file: AY.store.get('drawFile', '') };

  AY.notesDraw = (box, io) => {
    const { esc } = io;
    box.innerHTML = `
      <div class="nd-bar">
        <div class="nd-tools">${TOOLS.map(([t, ic, n, k]) => `<button data-tool="${t}" title="${n} (${k})" aria-label="${n}">${Icons.get(ic, 16)}</button>`).join('')}</div>
        <span class="nd-sp"></span>
        <button class="icon-btn" data-undo title="Annuler (Ctrl+Z)">${Icons.get('ndUndo', 16)}</button>
        <button class="icon-btn" data-redo title="Rétablir (Ctrl+Y)">${Icons.get('ndRedo', 16)}</button>
        <button class="icon-btn" data-clear title="Tout effacer (Ctrl+Z pour revenir)">${Icons.get('trash', 16)}</button>
      </div>
      <div class="nd-bar">
        ${COLORS.map(([c, n]) => `<button class="nd-sw" data-color="${c}" title="${n}" style="background:${c}"></button>`).join('')}
        <label class="nd-other" title="Choisir une autre couleur">Autre<input type="color"></label>
        <span class="nd-sp"></span>
        <div class="nd-sizes">${SIZES.map(([px, n], i) => `<button data-size="${i}" title="${n}"><i style="width:${px + 2}px;height:${px + 2}px"></i></button>`).join('')}</div>
      </div>
      <canvas class="nd-cv" width="${W}" height="${H}" tabindex="0"></canvas>
      <div class="nd-recent"></div>`;
    const $ = (s) => box.querySelector(s);
    const cv = $('canvas'), g = cv.getContext('2d', { willReadFrequently: true }), other = $('.nd-other'), picker = other.querySelector('input');
    g.lineCap = 'round'; g.lineJoin = 'round';

    // ---------- état, historique, brouillon ----------
    const blank = () => { g.globalCompositeOperation = 'source-over'; g.fillStyle = PAPER; g.fillRect(0, 0, W, H); };
    const snap = () => g.getImageData(0, 0, W, H);
    let draftT = null;
    const keepDraft = () => {
      clearTimeout(draftT);
      draftT = setTimeout(() => { draftT = null; AY.store.set('drawDraft', cv.toDataURL('image/png')); }, 300);
    };
    const flushDraft = () => { if (draftT) { clearTimeout(draftT); draftT = null; AY.store.set('drawDraft', cv.toDataURL('image/png')); } };
    const commit = () => {
      S.hist = S.hist.slice(0, S.pos + 1);
      S.hist.push(snap());
      if (S.hist.length > MAX_UNDO) S.hist.shift();
      S.pos = S.hist.length - 1;
      paintBar(); keepDraft();
    };
    const go = (d) => {
      const i = S.pos + d;
      if (i < 0 || i >= S.hist.length) return false;
      S.pos = i; g.putImageData(S.hist[i], 0, 0);
      paintBar(); keepDraft();
      return true;
    };
    const drawImage = (url) => new Promise((resolve) => {
      const img = new Image();
      img.onload = () => { blank(); g.drawImage(img, 0, 0, W, H); resolve(true); };
      img.onerror = () => resolve(false);
      img.src = url;
    });

    // ---------- outils ----------
    const paintBar = () => {
      box.querySelectorAll('[data-tool]').forEach((b) => b.classList.toggle('on', b.dataset.tool === S.tool));
      box.querySelectorAll('[data-size]').forEach((b) => b.classList.toggle('on', +b.dataset.size === S.size));
      const inked = S.tool !== 'eraser';
      box.querySelectorAll('[data-color]').forEach((b) => b.classList.toggle('on', inked && !S.custom && b.dataset.color === S.color));
      other.classList.toggle('on', inked && !!S.custom);
      other.style.background = S.custom || '';
      other.style.color = S.custom ? (lum(S.custom) > 0.55 ? '#141414' : '#fff') : '';
      $('[data-undo]').disabled = S.pos <= 0; $('[data-redo]').disabled = S.pos >= S.hist.length - 1;
    };
    const lum = (hex) => { const n = parseInt(hex.slice(1), 16); return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255; };
    // choisir une couleur garde l'outil qui peint (pot, formes) et quitte la gomme ou la pipette
    const setTool = (t) => { if (t !== 'pick') S.last = t; S.tool = t; paintBar(); };
    const setColor = (c) => {
      S.color = c; S.custom = COLORS.some(([x]) => x === c) ? '' : c;
      if (S.custom) picker.value = c;
      if (S.tool === 'eraser' || S.tool === 'pick') setTool(S.last === 'eraser' ? 'brush' : S.last); else paintBar();
    };
    box.querySelectorAll('[data-tool]').forEach((b) => { b.onclick = () => setTool(b.dataset.tool); });
    box.querySelectorAll('[data-size]').forEach((b) => { b.onclick = () => { S.size = +b.dataset.size; paintBar(); }; });
    box.querySelectorAll('[data-color]').forEach((b) => { b.onclick = () => setColor(b.dataset.color); });
    picker.oninput = () => setColor(picker.value);
    const KEYS = Object.fromEntries(TOOLS.map(([t, , , k]) => [k.toLowerCase(), t]));
    box.addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.altKey || e.metaKey || e.target.closest('input, textarea') || !KEYS[e.key.toLowerCase()]) return;
      e.preventDefault(); setTool(KEYS[e.key.toLowerCase()]);
    });
    $('[data-undo]').onclick = () => go(-1);
    $('[data-redo]').onclick = () => go(1);
    $('[data-clear]').onclick = () => {
      blank(); commit();
      S.file = ''; AY.store.set('drawFile', ''); // dessin neuf : il aura son propre fichier
      io.say('Toile effacée · Ctrl+Z pour la retrouver');
    };

    // ---------- tracé (pointer events : souris, stylet avec pression, doigt) ----------
    let stroke = null;
    const at = (e) => { const r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left) * W / r.width, y: (e.clientY - r.top) * H / r.height }; };
    // le bout gomme d'un stylet (bouton 32) gomme quel que soit l'outil choisi
    const width = (e) => SIZES[S.size][0] * 2 * (e.pointerType === 'pen' && e.pressure > 0 ? 0.35 + e.pressure * 1.3 : 1);
    const ink = (e) => {
      const erase = S.tool === 'eraser' || (e.buttons & 32) === 32;
      g.strokeStyle = g.fillStyle = erase ? PAPER : S.color;
      return erase;
    };
    const line = (a, b, w) => { g.lineWidth = w; g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke(); };
    // pot de peinture : remplissage par lignes (pile, sans récursion) des pixels proches de la couleur cliquée, puis
    // un pixel de plus tout autour pour recouvrir le bord adouci des traits (sinon un liseré clair reste visible)
    const fill = (p) => {
      const x0 = Math.floor(p.x), y0 = Math.floor(p.y);
      if (x0 < 0 || y0 < 0 || x0 >= W || y0 >= H) return false;
      const img = snap(), px = img.data, d32 = new Uint32Array(px.buffer), k0 = (y0 * W + x0) * 4;
      const n = parseInt(S.color.slice(1), 16), c32 = new Uint32Array(new Uint8ClampedArray([n >> 16, (n >> 8) & 255, n & 255, 255]).buffer)[0];
      if (d32[k0 / 4] === c32) return false;
      const tr = px[k0], tg = px[k0 + 1], tb = px[k0 + 2], seen = new Uint8Array(W * H);
      const near = (i) => !seen[i] && Math.abs(px[i * 4] - tr) + Math.abs(px[i * 4 + 1] - tg) + Math.abs(px[i * 4 + 2] - tb) <= FILL_TOL;
      const stack = [y0 * W + x0];
      while (stack.length) {
        let l = stack.pop();
        if (!near(l)) continue;
        const row = l - (l % W), y = row / W;
        while (l > row && near(l - 1)) l--;
        let up = false, down = false;
        for (let i = l; i < row + W && near(i); i++) {
          seen[i] = 1;
          const a = y > 0 && near(i - W), b = y < H - 1 && near(i + W);
          if (a && !up) stack.push(i - W);
          if (b && !down) stack.push(i + W);
          up = a; down = b;
        }
      }
      for (let i = 0; i < W * H; i++) {
        if (!seen[i]) continue;
        const x = i % W;
        d32[i] = c32;
        if (x > 0) d32[i - 1] = c32;
        if (x < W - 1) d32[i + 1] = c32;
        if (i >= W) d32[i - W] = c32;
        if (i < W * (H - 1)) d32[i + W] = c32;
      }
      g.putImageData(img, 0, 0);
      return true;
    };
    const pick = (p) => {
      const [r, gr, b] = g.getImageData(Math.min(W - 1, Math.max(0, Math.floor(p.x))), Math.min(H - 1, Math.max(0, Math.floor(p.y))), 1, 1).data;
      setColor('#' + ((1 << 24) | (r << 16) | (gr << 8) | b).toString(16).slice(1));
    };
    // forme en cours : redessinée à chaque mouvement sur l'image d'avant ; Maj contraint (45°, carré, cercle)
    const shape = (s, p, even) => {
      g.putImageData(s.base, 0, 0);
      let dx = p.x - s.p0.x, dy = p.y - s.p0.y;
      if (even && s.shape === 'line') {
        const a = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4), len = Math.hypot(dx, dy);
        dx = Math.cos(a) * len; dy = Math.sin(a) * len;
      } else if (even) {
        const m = Math.max(Math.abs(dx), Math.abs(dy));
        dx = Math.sign(dx || 1) * m; dy = Math.sign(dy || 1) * m;
      }
      g.lineWidth = SIZES[S.size][0] * 2; g.strokeStyle = S.color;
      g.beginPath();
      if (s.shape === 'line') { g.moveTo(s.p0.x, s.p0.y); g.lineTo(s.p0.x + dx, s.p0.y + dy); }
      else if (s.shape === 'rect') g.rect(s.p0.x, s.p0.y, dx, dy);
      else g.ellipse(s.p0.x + dx / 2, s.p0.y + dy / 2, Math.abs(dx / 2), Math.abs(dy / 2), 0, 0, Math.PI * 2);
      g.lineJoin = s.shape === 'rect' ? 'miter' : 'round';
      g.stroke();
      g.lineJoin = 'round';
      s.drawn = true;
    };
    cv.onpointerdown = (e) => {
      if (stroke || (e.button !== 0 && e.button !== 5)) return; // 5 : bout gomme du stylet
      e.preventDefault();
      cv.focus({ preventScroll: true });
      const p0 = at(e), penEraser = (e.buttons & 32) === 32;
      if (!penEraser && S.tool === 'fill') { if (fill(p0)) { commit(); io.say(''); } return; }
      if (!penEraser && S.tool === 'pick') { pick(p0); return; }
      cv.setPointerCapture(e.pointerId);
      if (!penEraser && SHAPES.includes(S.tool)) { stroke = { id: e.pointerId, shape: S.tool, p0, base: snap() }; return; }
      const erase = ink(e), w = width(e) * (erase ? 2 : 1);
      g.beginPath(); g.arc(p0.x, p0.y, w / 2, 0, Math.PI * 2); g.fill();
      stroke = { id: e.pointerId, last: p0, erase };
    };
    cv.onpointermove = (e) => {
      if (!stroke || e.pointerId !== stroke.id) return;
      if (stroke.shape) { shape(stroke, at(e), e.shiftKey); return; }
      for (const ev of (e.getCoalescedEvents && e.getCoalescedEvents().length ? e.getCoalescedEvents() : [e])) {
        const p1 = at(ev);
        line(stroke.last, p1, width(ev) * (stroke.erase ? 2 : 1));
        stroke.last = p1;
      }
    };
    const end = (e) => {
      if (!stroke || (e && e.pointerId !== stroke.id)) return;
      const s = stroke; stroke = null;
      if (!s.shape || s.drawn) commit();
      io.say(''); // au lever seulement : le message sous la toile ne la fait pas bouger pendant le tracé
    };
    cv.onpointerup = end; cv.onpointercancel = end; cv.onlostpointercapture = end;

    // ---------- enregistrer, derniers dessins ----------
    const recent = () => AY.store.get('drawRecent', []).filter((x) => x && typeof x.path === 'string');
    const paintRecent = async () => {
      const list = recent();
      const alive = new Set(list.length ? await window.ay.notesExists(list.map((x) => x.path)).catch(() => list.map((x) => x.path)) : []);
      if (!box.isConnected) return;
      const l = list.filter((x) => alive.has(x.path));
      if (l.length !== list.length) AY.store.set('drawRecent', l);
      const el = $('.nd-recent');
      el.innerHTML = `<div class="nd-rh">Derniers dessins</div>` + (l.length
        ? l.map((x) => `<div class="nd-ri"><a href="#" data-open="${esc(x.path)}" class="ellipsis" title="Reprendre ce dessin">${esc(x.name)}</a>
            <a href="#" data-show="${esc(x.path)}" title="${esc(x.path)}">Voir le fichier</a></div>`).join('')
        : '<div class="nd-empty">Aucun dessin enregistré. Dessine, donne un titre, puis Ctrl+S : le PNG va dans le dossier des notes.</div>');
      el.querySelectorAll('[data-show]').forEach((a) => { a.onclick = (e) => { e.preventDefault(); window.ay.notesReveal(a.dataset.show); }; });
      el.querySelectorAll('[data-open]').forEach((a) => { a.onclick = async (e) => {
        e.preventDefault();
        const f = a.dataset.open, url = await window.ay.notesReadPng(f).catch(() => null);
        if (!box.isConnected) return;
        if (!url || !(await drawImage(url))) { io.say(`Impossible d'ouvrir ${esc(f)} : le fichier a été déplacé ou abîmé.`, true); paintRecent(); return; }
        commit();
        S.file = f; AY.store.set('drawFile', f);
        io.setTitle(a.textContent.replace(/\.png$/i, ''));
        io.say(`${esc(a.textContent)} repris · Ctrl+S le met à jour, Ctrl+Z revient au dessin d'avant`);
      }; });
    };
    paintRecent();

    const save = async () => {
      const r = await window.ay.notesWrite({ kind: 'png', title: io.title(), png: cv.toDataURL('image/png'), replace: S.file }).catch((e) => ({ error: e.message }));
      if (!box.isConnected) return;
      if (r.error) { io.say(esc(r.error), true); return; }
      S.file = r.path; AY.store.set('drawFile', r.path);
      AY.store.set('drawRecent', [{ path: r.path, name: r.name }, ...recent().filter((x) => x.path !== r.path)].slice(0, MAX_RECENT));
      io.saved(r);
      paintRecent();
    };
    // Ctrl+Z, Ctrl+Y, Ctrl+Maj+Z
    const key = (k, shift) => {
      if (k === 'z' && !shift) { go(-1); return true; }
      if (k === 'y' || (k === 'z' && shift)) { go(1); return true; }
      return false;
    };
    // reprise : état de cette session, sinon brouillon gardé, sinon toile blanche
    if (S.pos >= 0) g.putImageData(S.hist[S.pos], 0, 0);
    else {
      blank();
      const draft = AY.store.get('drawDraft', '');
      if (typeof draft === 'string' && draft.startsWith('data:image/png')) drawImage(draft).then((ok) => { if (ok) commit(); else { blank(); commit(); } });
      else commit();
    }
    paintBar();
    return { save, key, cleanup: () => { end(); flushDraft(); } };
  };

  const css = document.createElement('style');
  css.textContent = `
    .nt-draw { display: flex; flex-direction: column; gap: 6px; }
    .nd-bar { display: flex; align-items: center; gap: 4px; }
    .nd-sp { flex: 1; }
    .nd-tools { display: flex; gap: 1px; padding: 1px; border: 1px solid var(--border); border-radius: var(--r-ctl); }
    .nd-tools button { width: 28px; height: 26px; display: grid; place-items: center; color: var(--fg2); border-radius: var(--r-sm); }
    .nd-tools button:hover { color: var(--fg); background: var(--hover); }
    .nd-tools button.on { background: var(--accent); color: var(--accent-fg); }
    .nd-sizes { display: flex; gap: 2px; }
    .nd-sizes button { width: 24px; height: 24px; display: grid; place-items: center; border-radius: var(--r-ctl); border: 1px solid transparent; }
    .nd-sizes button i { display: block; border-radius: 50%; background: var(--fg); }
    .nd-sizes button.on { border-color: var(--fg); }
    .nd-bar .icon-btn { width: 28px; height: 28px; }
    .nd-bar .icon-btn:disabled { opacity: .3; pointer-events: none; }
    .nd-sw { width: 20px; height: 20px; border-radius: 50%; flex: none; box-shadow: inset 0 0 0 1px rgba(0,0,0,.25); }
    .nd-sw.on, .nd-other.on { outline: 2px solid var(--fg); outline-offset: 2px; }
    .nd-other { position: relative; height: 20px; padding: 0 7px; display: grid; place-items: center; font-size: 11px; color: var(--fg2);
      border: 1px solid var(--border); border-radius: var(--r-sm); cursor: pointer; margin-left: 4px; }
    .nd-other input { position: absolute; inset: 0; opacity: 0; width: 100%; height: 100%; cursor: pointer; }
    .nd-cv { display: block; width: 100%; aspect-ratio: ${W} / ${H}; background: ${PAPER}; border: 1px solid var(--border); border-radius: var(--r-ctl);
      touch-action: none; cursor: crosshair; outline: none; }
    .nd-cv:focus-visible { border-color: var(--accent); }
    .nd-recent { display: flex; flex-direction: column; gap: 2px; font-size: 11.5px; }
    .nd-rh { font-size: 10.5px; text-transform: uppercase; letter-spacing: .06em; color: var(--fg3); padding: 2px 0; }
    .nd-ri { display: flex; gap: 10px; align-items: baseline; }
    .nd-ri [data-open] { flex: 1; min-width: 0; color: var(--fg); }
    .nd-ri [data-show] { color: var(--fg2); flex: none; }
    .nd-ri a:hover { color: var(--accent); }
    .nd-empty { color: var(--fg2); }
  `;
  document.head.appendChild(css);
})();
