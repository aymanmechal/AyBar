// Calcul rapide : une ligne pour calculer ou convertir (moteur : js/calc-engine.js). Entrée copie le résultat.
(() => {
  const { esc } = AY;
  Icons.add({
    calculator: '<rect width="16" height="20" x="4" y="2" rx="2"/><line x1="8" x2="16" y1="6" y2="6"/><line x1="16" x2="16" y1="14" y2="18"/><path d="M16 10h.01"/><path d="M12 10h.01"/><path d="M8 10h.01"/><path d="M12 14h.01"/><path d="M8 14h.01"/><path d="M12 18h.01"/><path d="M8 18h.01"/>',
    copy: '<rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>',
  });
  AY._.WICON.calc = ['calculator'];
  const EXAMPLES = ['(12 + 8) × 3', '15 % de 80', '2,5 km en mi', '20 °C en °F', '4 Go en Mo'];
  let draft = '';

  AY.register({
    id: 'calc', name: 'Calcul rapide', category: 'Productivité', tip: 'Calculer ou convertir', panelWidth: 330,
    render(el) { el.innerHTML = Icons.get('calculator', 17); },
    panel(p, ctx) {
      p.innerHTML = ctx.ui.head(Icons.get('calculator', 16), 'Calcul rapide')
        + `<div class="ca-box"><input class="input ca-in" spellcheck="false" autocomplete="off" placeholder="Calcul ou conversion…" aria-label="Calcul ou conversion">
            <div class="ca-out" aria-live="polite"><b class="num"></b><span class="muted small"></span></div></div>
          <div class="ca-hist"></div>`;
      const inp = p.querySelector('.ca-in'), out = p.querySelector('.ca-out b'), hint = p.querySelector('.ca-out span'), hist = p.querySelector('.ca-hist');
      let res = null;
      const copy = async (text) => { await window.ay.clipWrite(text); hint.textContent = 'Copié'; };
      const show = () => {
        res = window.AyCalc.evaluate(inp.value);
        out.textContent = res && !res.error ? '= ' + res.text : '';
        hint.textContent = !res ? 'Exemples : ' + EXAMPLES.join(' · ') : res.error ? res.error : 'Entrée pour copier';
        // calcul en cours de saisie (« 12 + », parenthèse ouverte) : pas de rouge
        p.querySelector('.ca-box').classList.toggle('err', !!(res && res.error) && !/incomplète|non fermée/.test(res.error));
      };
      const drawHist = () => {
        const l = ctx.store.get('calc.history', []);
        hist.innerHTML = l.length ? ctx.ui.sec('Récents', l.map((x, i) => `<div class="ca-row"><button class="ca-e" data-i="${i}" title="Reprendre"><span class="ellipsis">${esc(x.expr)}</span><b class="num">= ${esc(x.text)}</b></button>
            <button class="icon-btn" data-copy="${i}" title="Copier">${Icons.get('copy', 13)}</button></div>`).join('')) : '';
        hist.querySelectorAll('[data-i]').forEach((b) => (b.onclick = () => { inp.value = draft = l[+b.dataset.i].expr; show(); inp.focus(); }));
        hist.querySelectorAll('[data-copy]').forEach((b) => (b.onclick = () => copy(l[+b.dataset.copy].copy)));
      };
      inp.value = draft;
      inp.oninput = () => { draft = inp.value; show(); };
      inp.onkeydown = (e) => {
        if (e.key !== 'Enter' || !res || res.error) return;
        e.preventDefault();
        copy(res.copy);
        const expr = inp.value.trim();
        ctx.store.set('calc.history', [{ expr, text: res.text, copy: res.copy }, ...ctx.store.get('calc.history', []).filter((x) => x.expr !== expr)].slice(0, 6));
        drawHist();
      };
      show(); drawHist();
      setTimeout(() => { inp.focus(); inp.select(); }, 60);
    },
  });

  const css = document.createElement('style');
  css.textContent = `
    .ca-box { margin: 2px 10px 8px; }
    .ca-in { font-size: 15px; padding: 10px 12px; font-variant-numeric: tabular-nums; }
    .ca-out { display: flex; flex-direction: column; gap: 2px; padding: 8px 4px 0; min-height: 44px; }
    .ca-out b { font-size: 20px; font-weight: 700; word-break: break-all; }
    .ca-out b:empty { display: none; }
    .ca-box.err .ca-in { border-color: var(--bad); }
    .ca-row { display: flex; align-items: center; gap: 4px; }
    .ca-e { flex: 1; min-width: 0; display: flex; align-items: baseline; gap: 8px; padding: 7px 8px; border-radius: 9px; text-align: left; font-size: 12.5px; }
    .ca-e:hover { background: var(--hover); } .ca-e span { flex: 1; min-width: 0; color: var(--fg2); } .ca-e b { font-weight: 600; flex: none; }
  `;
  document.head.appendChild(css);
})();
