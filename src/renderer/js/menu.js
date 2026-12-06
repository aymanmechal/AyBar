// Menu du clic droit (fenêtre menu.html) : dessine les entrées envoyées par le processus principal (dock/menu.js),
// calcule sa place près du curseur (dans l'écran, sous-menu à droite ou à gauche) et gère la souris et le clavier.
'use strict';
(() => {
  const root = document.getElementById('menu-root');
  const CHECK = '<svg viewBox="0 0 24 24"><path d="M20 6 9 17l-5-5"/></svg>';
  const CARET = '<svg class="go" viewBox="0 0 24 24"><path d="m9 18 6-6-6-6"/></svg>';
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  let main = null, open = null, subTimer = 0; // open : sous-menu affiché { panel, parent }

  function panel(items) {
    const p = document.createElement('div');
    p.className = 'mn';
    p.setAttribute('role', 'menu');
    p.classList.toggle('marks', items.some((i) => i.type === 'checkbox' || i.type === 'radio' || i.icon));
    p.innerHTML = items.map((i) => {
      if (i.type === 'separator') return '<div class="sep" role="separator"></div>';
      if (i.type === 'header') return `<div class="hd" role="presentation">${esc(i.label)}</div>`;
      const role = i.type === 'checkbox' ? 'menuitemcheckbox' : i.type === 'radio' ? 'menuitemradio' : 'menuitem';
      const mark = i.checked ? (i.type === 'radio' ? '<i></i>' : CHECK) : i.icon ? `<img src="${i.icon}" alt="">` : '';
      return `<div class="it${i.enabled ? '' : ' off'}${i.danger ? ' dg' : ''}" role="${role}" data-id="${i.id}"`
        + `${i.type === 'checkbox' || i.type === 'radio' ? ` aria-checked="${i.checked}"` : ''}${i.enabled ? '' : ' aria-disabled="true"'}`
        + `${i.sub ? ' aria-haspopup="menu" aria-expanded="false"' : ''}${i.tip ? ` title="${esc(i.tip)}"` : ''}>`
        + `<span class="ch">${mark}</span><span class="lb">${esc(i.label)}</span>${i.accel ? `<span class="ac">${esc(i.accel)}</span>` : ''}${i.sub ? CARET : ''}</div>`;
    }).join('');
    return p;
  }

  async function show({ items, at, area, theme }) {
    const b = document.body;
    b.dataset.style = theme.style; b.dataset.scheme = theme.scheme;
    if (theme.accent) b.style.setProperty('--accent', theme.accent); else b.style.removeProperty('--accent');
    b.classList.remove('kbd');
    clearTimeout(subTimer); open = null;
    main = panel(items);
    const subs = [];
    root.replaceChildren(main);
    for (const i of items) {
      if (!i.sub) continue;
      const s = panel(i.sub);
      s.dataset.of = i.id;
      root.append(s);
      subs.push(s);
    }
    const maxH = area.height - 16;
    for (const p of [main, ...subs]) p.style.maxHeight = maxH + 'px';
    await document.fonts.ready; // tailles justes avec les polices du style
    // Menu en bas à droite du curseur, retourné vers le haut ou la gauche s'il manque de place (comme Windows)
    const fit = (v, size, lo, len) => Math.max(lo, Math.min(v, lo + len - size));
    const rect = (p) => ({ w: Math.ceil(p.offsetWidth), h: Math.ceil(p.offsetHeight) });
    const m = rect(main);
    const x = fit(at.x + m.w > area.x + area.width ? at.x - m.w : at.x, m.w, area.x, area.width);
    const y = fit(at.y + m.h > area.y + area.height ? at.y - m.h : at.y, m.h, area.y, area.height);
    const boxes = [{ p: main, x, y, ...m }];
    // sous-menus : à droite du menu, à gauche s'il n'y a pas la place ; à la hauteur de leur entrée
    const subW = Math.max(0, ...subs.map((s) => rect(s).w));
    const right = x + m.w - 4 + subW <= area.x + area.width;
    for (const s of subs) {
      const r = rect(s), it = main.querySelector(`[data-id="${s.dataset.of}"]`);
      boxes.push({ p: s, x: right ? x + m.w - 4 : x - r.w + 4, y: fit(y + it.offsetTop - main.scrollTop - 6, r.h, area.y, area.height), ...r });
    }
    // fenêtre : tous les menus, plus une marge pour l'ombre (bornée à l'écran)
    const PAD = 16;
    const x0 = Math.max(area.x, Math.min(...boxes.map((q) => q.x)) - PAD), y0 = Math.max(area.y, Math.min(...boxes.map((q) => q.y)) - PAD);
    const x1 = Math.min(area.x + area.width, Math.max(...boxes.map((q) => q.x + q.w)) + PAD);
    const y1 = Math.min(area.y + area.height, Math.max(...boxes.map((q) => q.y + q.h)) + PAD);
    for (const q of boxes) { q.p.style.left = q.x - x0 + 'px'; q.p.style.top = q.y - y0 + 'px'; }
    for (const s of subs) s.hidden = true;
    main.tabIndex = -1;
    window.ay.menuOpen({ x: x0, y: y0, width: x1 - x0, height: y1 - y0 });
    main.focus();
  }

  // ---------- Entrée active, sous-menus ----------
  const itemsOf = (p) => [...p.querySelectorAll('.it:not(.off)')];
  const panelOf = (it) => it.closest('.mn');
  const subOf = (it) => root.querySelector(`.mn[data-of="${it.dataset.id}"]`);
  const current = () => root.querySelector('.it.on');
  function activate(it) {
    const was = current();
    if (was && was !== it) was.classList.remove('on');
    if (!it) return;
    it.classList.add('on');
    it.scrollIntoView({ block: 'nearest' });
    // dans le menu principal, l'entrée qui porte le sous-menu ouvert reste marquée
    if (open && panelOf(it) === open.panel) open.parent.classList.add('on');
  }
  function openSub(it, focusFirst) {
    clearTimeout(subTimer);
    const s = subOf(it);
    if (!s || it.classList.contains('off')) return;
    if (!open || open.panel !== s) {
      closeSub();
      s.hidden = false;
      it.setAttribute('aria-expanded', 'true');
      open = { panel: s, parent: it };
    }
    it.classList.add('on');
    if (focusFirst) activate(itemsOf(s)[0]);
  }
  function closeSub() {
    clearTimeout(subTimer);
    if (!open) return;
    open.panel.hidden = true;
    open.parent.setAttribute('aria-expanded', 'false');
    for (const n of open.panel.querySelectorAll('.it.on')) n.classList.remove('on');
    open = null;
  }
  function choose(it) {
    if (!it || it.classList.contains('off')) return;
    if (subOf(it)) { openSub(it, true); return; }
    window.ay.menuPick(+it.dataset.id);
  }

  // ---------- Souris ----------
  root.addEventListener('mousemove', (e) => {
    const it = e.target.closest('.it');
    if (document.body.classList.contains('kbd')) document.body.classList.remove('kbd');
    if (!it) return;
    if (it.classList.contains('off')) { activate(null); return; }
    if (current() === it) return;
    if (open && panelOf(it) === main && it !== open.parent) open.parent.classList.remove('on');
    activate(it);
    clearTimeout(subTimer);
    if (subOf(it)) subTimer = setTimeout(() => openSub(it), 200);
    else if (open && panelOf(it) === main) subTimer = setTimeout(closeSub, 300);
  });
  document.addEventListener('mousedown', (e) => { if (e.button === 0 && !e.target.closest('.mn')) window.ay.menuClose(); }); // marge de l'ombre : comme un clic ailleurs
  root.addEventListener('click', (e) => choose(e.target.closest('.it')));
  // clic droit sur une entrée : la choisit (comme les menus de Windows)
  document.addEventListener('contextmenu', (e) => { e.preventDefault(); const it = e.target.closest('.it'); if (it) choose(it); else window.ay.menuClose(); });

  // ---------- Clavier ----------
  document.addEventListener('keydown', (e) => {
    if (!main) return;
    const it = current(), p = open && it && panelOf(it) === open.panel ? open.panel : main;
    const list = itemsOf(p), i = list.indexOf(it);
    const go = (j) => { document.body.classList.add('kbd'); if (list.length) activate(list[(j + list.length) % list.length]); };
    if (e.key === 'ArrowDown') go(i + 1);
    else if (e.key === 'ArrowUp') go(i < 0 ? -1 : i - 1);
    else if (e.key === 'Home') go(0);
    else if (e.key === 'End') go(-1);
    else if (e.key === 'ArrowRight') { if (it && subOf(it)) { document.body.classList.add('kbd'); openSub(it, true); } }
    else if (e.key === 'ArrowLeft' || (e.key === 'Escape' && open)) {
      if (open) { const back = open.parent; closeSub(); document.body.classList.add('kbd'); activate(back); }
    } else if (e.key === 'Escape') window.ay.menuClose();
    else if (e.key === 'Enter' || e.key === ' ') { if (it) { document.body.classList.add('kbd'); choose(it); } }
    else if (e.key.length === 1 && /\S/.test(e.key)) {
      // première lettre : entrée suivante qui commence par elle
      const k = e.key.toLowerCase(), norm = (n) => n.querySelector('.lb').textContent.normalize('NFD').replace(/[^\w]/g, '').toLowerCase();
      const next = [...list.slice(i + 1), ...list.slice(0, i + 1)].find((n) => norm(n).startsWith(k));
      if (next) { document.body.classList.add('kbd'); activate(next); }
    } else if (e.key !== 'Tab') return;
    e.preventDefault();
  });

  // menu fermé (choix, Échap, perte du focus) : plus rien à l'écran jusqu'au prochain
  window.addEventListener('blur', () => { closeSub(); root.replaceChildren(); main = null; });
  window.ay.onMenuShow(show);
})();
