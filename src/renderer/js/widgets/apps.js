// Widget Apps : applications épinglées de la barre Windows + fenêtres ouvertes
(() => {
  const norm = (p) => (p || '').toLowerCase();

  AY.register({
    id: 'apps', name: 'Apps', category: 'Système',
    render(el, ctx) {
      el.classList.add('apps');
      let pinned = [];
      let windows = [];

      async function loadPinned() {
        try { pinned = await window.ay.pinnedApps(); } catch { pinned = []; }
        draw();
      }

      function draw() {
        // Regroupe les fenêtres par exécutable
        const groups = new Map();
        for (const w of windows) {
          const k = norm(w.path) || 'hwnd:' + w.hwnd;
          if (!groups.has(k)) groups.set(k, []);
          groups.get(k).push(w);
        }
        const items = [];
        for (const p of pinned) {
          const k = norm(p.target);
          const wins = (k && groups.get(k)) || [];
          if (k) groups.delete(k);
          items.push({ name: p.name, icon: p.icon, lnk: p.lnk, target: p.target, wins });
        }
        for (const [, wins] of groups) {
          const w = wins[0];
          const name = w.path ? w.path.split('\\').pop().replace(/\.exe$/i, '') : w.title;
          items.push({ name: wins.length === 1 ? w.title : name, icon: w.icon, path: w.path, wins });
        }

        el.innerHTML = '';
        for (const it of items) {
          const active = it.wins.some((w) => w.active);
          const b = ctx.h(`<button class="app ${it.wins.length ? 'running' : ''} ${active ? 'focused' : ''}">
            ${it.icon ? `<img src="${it.icon}" draggable="false">` : `<span class="app-fallback">${ctx.esc((it.name || '?')[0])}</span>`}
            <span class="dots">${it.wins.slice(0, 3).map(() => '<i></i>').join('')}</span>
          </button>`);
          b.dataset.tip = it.wins.length === 1 ? it.wins[0].title : it.name;
          b.addEventListener('click', (e) => {
            e.preventDefault();
            if (!it.wins.length) return window.ay.launch(it.lnk || it.path);
            // Plusieurs fenêtres : on passe à la suivante
            const idx = it.wins.findIndex((w) => w.active);
            const next = it.wins[(idx + 1) % it.wins.length];
            window.ay.focusWindow(next.hwnd);
          });
          b.addEventListener('auxclick', (e) => { if (e.button === 1) window.ay.launch(it.lnk || it.path); });
          b.addEventListener('contextmenu', (e) => {
            e.preventDefault();
            const w = it.wins.find((x) => x.active) || it.wins[0];
            window.ay.appMenu({ lnk: it.lnk, target: it.target, path: it.path || (w && w.path), hwnd: w && w.hwnd });
          });
          el.appendChild(b);
        }
      }

      loadPinned();
      const off = window.ay.onWindows((list) => { windows = list; draw(); });
      const t = setInterval(loadPinned, 60000);
      return () => { off(); clearInterval(t); };
    },
  });

  const css = document.createElement('style');
  css.textContent = `
    .w.apps { gap: 2px; padding: 0 2px; }
    .app { position: relative; width: 40px; height: 40px; border-radius: 11px; display: grid; place-items: center; transition: background .15s, transform .15s; }
    .app:hover { background: var(--hover); }
    .app:active img { transform: scale(.88); }
    .app img { width: 26px; height: 26px; transition: transform .15s; }
    .app.focused { background: var(--hover); }
    .app-fallback { width: 26px; height: 26px; border-radius: 7px; background: var(--accent); color: #fff; display: grid; place-items: center; font-weight: 700; }
    .app .dots { position: absolute; bottom: 2px; display: flex; gap: 3px; }
    .app .dots i { width: 4px; height: 4px; border-radius: 4px; background: var(--fg2); transition: width .2s; }
    .app.focused .dots i:first-child { width: 12px; background: var(--accent); }
  `;
  document.head.appendChild(css);
})();
