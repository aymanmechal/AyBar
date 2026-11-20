// Widget Horloge + Calendrier
(() => {
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

  AY.register({
    id: 'clock', name: 'Horloge & calendrier', category: 'Météo & heure', panelWidth: 310,
    render(el, ctx) {
      el.classList.add('clock');
      const draw = () => {
        const d = new Date();
        el.innerHTML = `<div class="stack" style="align-items:flex-end">
          <span class="val">${d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</span>
          <span class="sub">${d.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' })}</span></div>`;
        el.dataset.tip = cap(d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }));
      };
      draw();
      // Aligne la mise à jour sur le changement de minute
      let iv;
      const to = setTimeout(() => { draw(); iv = setInterval(draw, 60000); }, 60000 - (Date.now() % 60000) + 50);
      return () => { clearTimeout(to); clearInterval(iv); };
    },
    panel(p, ctx) {
      const now = new Date();
      let view = new Date(now.getFullYear(), now.getMonth(), 1);
      const draw = () => {
        const y = view.getFullYear(), m = view.getMonth();
        const first = (new Date(y, m, 1).getDay() + 6) % 7; // lundi = 0
        const days = new Date(y, m + 1, 0).getDate();
        const prevDays = new Date(y, m, 0).getDate();
        const cells = [];
        for (let i = 0; i < 42; i++) {
          const n = i - first + 1;
          if (n < 1) cells.push(`<span class="out">${prevDays + n}</span>`);
          else if (n > days) cells.push(`<span class="out">${n - days}</span>`);
          else {
            const today = n === now.getDate() && m === now.getMonth() && y === now.getFullYear();
            cells.push(`<span class="${today ? 'today' : ''}">${n}</span>`);
          }
        }
        p.innerHTML = `
          <div class="card" style="margin-bottom:8px">
            <div class="big" style="font-size:34px">${new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</div>
            <div class="muted">${cap(now.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }))}</div>
          </div>
          <div class="p-head" style="margin:4px 0 6px">
            <div class="p-title">${cap(view.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }))}</div>
            <div class="row" style="gap:2px">
              <button class="icon-btn" data-nav="-1">${Icons.get('chevL', 16)}</button>
              <button class="icon-btn" data-nav="0" title="Aujourd'hui">•</button>
              <button class="icon-btn" data-nav="1">${Icons.get('chevR', 16)}</button>
            </div>
          </div>
          <div class="cal">${['L', 'M', 'M', 'J', 'V', 'S', 'D'].map((d) => `<b>${d}</b>`).join('')}${cells.join('')}</div>`;
        p.querySelectorAll('[data-nav]').forEach((b) => (b.onclick = () => {
          const k = +b.dataset.nav;
          view = k === 0 ? new Date(now.getFullYear(), now.getMonth(), 1) : new Date(view.getFullYear(), view.getMonth() + k, 1);
          draw();
        }));
      };
      draw();
      const t = setInterval(() => { const c = p.querySelector('.big'); if (c) c.textContent = new Date().toLocaleTimeString('fr-FR'); }, 1000);
      return () => clearInterval(t);
    },
  });

  const css = document.createElement('style');
  css.textContent = `
    .w.clock { padding: 0 12px; }
    .cal { display: grid; grid-template-columns: repeat(7, 1fr); gap: 2px; text-align: center; }
    .cal b { font-size: 11px; color: var(--fg2); font-weight: 600; padding: 4px 0; }
    .cal span { padding: 7px 0; border-radius: 9px; font-variant-numeric: tabular-nums; }
    .cal span:hover { background: var(--hover); }
    .cal span.out { color: var(--fg2); opacity: .45; }
    .cal span.today { background: var(--accent); color: #fff; font-weight: 700; }
  `;
  document.head.appendChild(css);
})();
