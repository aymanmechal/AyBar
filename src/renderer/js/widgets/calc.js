// Calculatrice : une ligne pour calculer, convertir ou compter les jours (moteur : js/calc-engine.js).
// Deux modes, gardés d'une ouverture à l'autre : Simple (pavé de base) et Complet (fonctions, degrés / radians,
// autres écritures du résultat, variables, aide). Entrée valide le calcul et copie le résultat.
(() => {
  const { esc } = AY;
  const EXAMPLES = ['(12 + 8) × 3', '15 % de 80', '2,5 km en mi', 'jusqu\'à noël', '255 en hex'];
  const HELP = [
    ['Calcul', ['(12 + 8) × 3', '2^10', '5!', '√2', '200 + 10 %', '15 % de 80', 'de 80 à 100']],
    ['Fonctions', ['sin(30)', 'log(8; 2)', 'racine(27; 3)', 'moy(12; 15; 9)', 'pgcd(12; 18)', 'ncr(49; 6)', 'alea(6)']],
    ['Conversions', ['2,5 km en mi', '20 °C en °F', '1 h 30 min en min', '5000 s en hms', '1 Gbit/s en Mo/s', '100 ch en kW']],
    ['Écritures', ['255 en hex', '0b1010 en déc', '0,375 en fraction', '360 en facteurs', '2026 en romain']],
    ['Dates', ['jusqu\'à noël', 'âge 14/07/1989', 'dans 90 jours', 'entre 01/03 et 15/04', 'semaine']],
    ['Variables', ['tva = 20', '100 × (1 + tva %)', 'ans × 2']],
  ];
  // [libellé, texte inséré ou action, classe, infobulle]
  const NUM_PAD = [
    ['C', '@clear', 'fn', 'Tout effacer'], ['(', '('], [')', ')'], ['÷', ' ÷ ', 'op'],
    ['7', '7'], ['8', '8'], ['9', '9'], ['×', ' × ', 'op'],
    ['4', '4'], ['5', '5'], ['6', '6'], ['−', ' - ', 'op'],
    ['1', '1'], ['2', '2'], ['3', '3'], ['+', ' + ', 'op'],
    ['%', ' %', 'op', 'Pour cent : 200 + 10 % = 220'], ['0', '0'], [',', ','], ['=', '@eq', 'eq', 'Valider (Entrée valide et copie)'],
  ];
  const SCI_PAD = [
    ['sin', 'sin('], ['cos', 'cos('], ['tan', 'tan('], ['π', 'π'],
    ['asin', 'asin(', '', 'Arc sinus'], ['acos', 'acos(', '', 'Arc cosinus'], ['atan', 'atan(', '', 'Arc tangente'], ['e', 'e', '', 'Nombre d\'Euler'],
    ['ln', 'ln(', '', 'Logarithme népérien'], ['log', 'log(', '', 'Logarithme décimal ; log(x; base)'], ['√', '√', '', 'Racine carrée ; racine(x; n)'], ['x²', '²', 'op', 'Au carré'],
    ['xʸ', '^', 'op', 'Puissance'], ['n!', '!', 'op', 'Factorielle'], ['mod', ' mod ', 'op', 'Reste de la division (modulo)'], ['ans', 'ans', '', 'Dernier résultat validé'],
    ['eˣ', 'e^', ''], ['10ˣ', '10^', ''], ['1/x', '@inv', '', 'Inverse de tout le calcul'], [';', '; ', '', 'Sépare les valeurs d\'une fonction : max(3; 9)'],
  ];
  // touches qui continuent un calcul validé : « ans » devant (comme une calculatrice de poche)
  const CONTINUES = /^\s*([-+×÷^%²!]|mod\b)/;
  let draft = '', fresh = false, histAt = -1;
  // touche « effacer » (dessin au trait, même grille 256 que Phosphor)
  Icons.add({
    caBack: '<path fill="none" stroke-width="16" stroke-linecap="round" stroke-linejoin="round" d="M216 48H72L16 128l56 80h144a8 8 0 0 0 8-8V56a8 8 0 0 0-8-8ZM108 100l56 56M164 100l-56 56"/>',
  });

  const mode = () => AY.store.get('calc.mode', 'simple');

  AY.register({
    id: 'calc', icon: 'calculator', name: 'Calculatrice', category: 'Productivité', tip: 'Calculer, convertir, compter les jours',
    get panelWidth() { return mode() === 'full' ? 440 : 330; },
    render(el) { el.innerHTML = Icons.get('calculator', 17); },
    panel(p, ctx) {
      const full = mode() === 'full';
      const angle = ctx.store.get('calc.angle', 'deg');
      const key = ([l, v, cls = '', tip = '']) => `<button class="ca-k ${cls}" data-v="${esc(v)}"${tip ? ` title="${esc(tip)}"` : ''}>${esc(l)}</button>`;
      p.innerHTML = ctx.ui.head(Icons.get('calculator', 16), 'Calculatrice', !full && angle === 'rad' ? 'RAD' : '',
        `<div class="seg ca-mode" role="group" aria-label="Mode"><button data-m="simple" aria-pressed="${!full}" class="${full ? '' : 'on'}">Simple</button><button data-m="full" aria-pressed="${full}" class="${full ? 'on' : ''}">Complet</button></div>`)
        + `<div class="ca-box"><div class="ca-field"><input class="input ca-in" spellcheck="false" autocomplete="off" placeholder="Calcul, conversion ou date…" aria-label="Calcul, conversion ou date">
              <button class="icon-btn ca-bs" title="Effacer le dernier caractère" aria-label="Effacer le dernier caractère">${Icons.get('caBack', 16)}</button></div>
            <div class="ca-out" aria-live="polite"><div class="ca-res"><b class="num"></b><button class="icon-btn ca-cp" title="Copier le résultat" aria-label="Copier le résultat">${Icons.get('copy', 14)}</button></div><span class="muted small ca-hint"></span></div>
            ${full ? '<div class="ca-alts"></div>' : ''}</div>`
        + (full ? `<div class="ca-tools"><div class="seg ca-angle" role="group" aria-label="Angles"><button data-a="deg" class="${angle === 'deg' ? 'on' : ''}" aria-pressed="${angle === 'deg'}">Degrés</button><button data-a="rad" class="${angle === 'rad' ? 'on' : ''}" aria-pressed="${angle === 'rad'}">Radians</button></div>
            <button class="btn small ca-help-btn" aria-expanded="${!!ctx.store.get('calc.help', false)}">Exemples</button></div>` : '')
        + `<div class="ca-pad${full ? ' full' : ''}">${full ? `<div class="ca-sci">${SCI_PAD.map(key).join('')}</div>` : ''}<div class="ca-num">${NUM_PAD.map(key).join('')}</div></div>`
        + (full ? '<div class="ca-help"></div><div class="ca-vars"></div>' : '')
        + '<div class="ca-hist"></div>';

      const $ = (s) => p.querySelector(s);
      const inp = $('.ca-in'), out = $('.ca-res b'), hint = $('.ca-hint'), cp = $('.ca-cp'), bs = $('.ca-bs');
      const altsBox = $('.ca-alts'), hist = $('.ca-hist'), varsBox = $('.ca-vars'), helpBox = $('.ca-help');
      let res = null, hintTimer = 0;
      const vars = () => ctx.store.get('calc.vars', {});
      const env = () => ({ angle: full ? ctx.store.get('calc.angle', 'deg') : angle, vars: vars(), ans: ctx.store.get('calc.ans', null) });
      const flash = (text) => { clearTimeout(hintTimer); hint.textContent = text; hintTimer = setTimeout(show, 1400); };
      const copy = async (text) => { await window.ay.clipWrite(String(text)); flash('Copié : ' + text); };

      function show() {
        res = window.AyCalc.evaluate(inp.value, env());
        const ok = res && !res.error;
        out.textContent = ok ? (res.assign ? res.text : '= ' + res.text) : '';
        cp.hidden = !ok;
        bs.hidden = !inp.value;
        hint.textContent = !res ? 'Exemples : ' + EXAMPLES.join(' · ') : res.error ? res.error : res.assign ? 'Entrée pour garder la variable' : 'Entrée pour valider et copier';
        // calcul en cours de saisie (« 12 + », parenthèse ouverte, nom à moitié tapé) : pas de rouge
        $('.ca-box').classList.toggle('err', !!(res && res.error && !res.partial));
        if (altsBox) {
          const list = ok ? res.alts || [] : [];
          altsBox.innerHTML = list.map((a) => `<button class="ca-alt" data-copy="${esc(a.text)}" title="Copier">${a.label ? `<span>${esc(a.label)}</span>` : ''}<b class="num">${esc(a.text)}</b></button>`).join('');
          altsBox.querySelectorAll('[data-copy]').forEach((b) => (b.onclick = () => copy(b.dataset.copy)));
        }
      }

      // Valide : historique, « ans », variable ; Entrée copie aussi le résultat
      function commit(andCopy) {
        if (!res || res.error) { if (res && res.error) flash(res.error); return; }
        const expr = inp.value.trim(), r = res;
        if (r.assign) {
          ctx.store.set('calc.vars', { ...vars(), [r.assign]: r.value });
          inp.value = draft = '';
          show(); drawVars();
          flash(`Variable « ${r.assign} » gardée`);
          return;
        }
        if (!r.noAns) ctx.store.set('calc.ans', r.value);
        ctx.store.set('calc.history', [{ expr, text: r.text, copy: r.copy }, ...ctx.store.get('calc.history', []).filter((x) => x.expr !== expr)].slice(0, 20));
        drawHist(); drawVars();
        fresh = true; histAt = -1;
        inp.focus(); inp.select();
        if (andCopy) copy(r.copy);
      }

      // Insère au curseur (remplace la sélection) ; après une validation, un opérateur continue depuis « ans »
      function insert(text) {
        inp.focus();
        if (fresh && CONTINUES.test(text) && ctx.store.get('calc.ans', null) != null) inp.value = 'ans' + text.replace(/^ ?/, ' ').replace(/^ (²|!|%)/, '$1');
        else inp.setRangeText(text, inp.selectionStart, inp.selectionEnd, 'end');
        if (fresh && CONTINUES.test(text)) inp.setSelectionRange(inp.value.length, inp.value.length);
        changed();
      }
      function changed() { fresh = false; draft = inp.value; inp.dataset.touched = '1'; show(); }
      function backspace() {
        inp.focus();
        const a = inp.selectionStart, b = inp.selectionEnd;
        if (a !== b) inp.setRangeText('', a, b, 'end');
        else if (a > 0) { const n = inp.value.slice(0, a).endsWith(' ') && a > 1 ? 2 : 1; inp.setRangeText('', a - n, a, 'end'); }
        changed();
      }
      function press(v) {
        if (v === '@clear') { inp.value = ''; changed(); inp.focus(); return; }
        if (v === '@eq') { commit(false); return; }
        if (v === '@inv') {
          const s = inp.value.trim();
          inp.value = !s ? '1/' : /^[\w.,]+$/.test(s) ? '1/' + s : `1/(${s})`;
          changed(); inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); return;
        }
        insert(v);
      }

      const drawHist = () => {
        const all = ctx.store.get('calc.history', []), l = all.slice(0, full ? 5 : 4);
        hist.innerHTML = l.length ? ctx.ui.sec('Récents', l.map((x, i) => `<div class="ca-row"><button class="ca-e" data-i="${i}" title="Reprendre"><span class="ellipsis">${esc(x.expr)}</span><b class="num ellipsis">= ${esc(x.text)}</b></button>
            <button class="icon-btn" data-copy="${i}" title="Copier" aria-label="Copier ${esc(x.text)}">${Icons.get('copy', 13)}</button></div>`).join(''),
          '<button class="ca-link" data-clear-hist>Effacer</button>') : '';
        hist.querySelectorAll('[data-i]').forEach((b) => (b.onclick = () => { inp.value = l[+b.dataset.i].expr; changed(); inp.focus(); }));
        hist.querySelectorAll('[data-copy]').forEach((b) => (b.onclick = () => copy(l[+b.dataset.copy].copy)));
        const clr = hist.querySelector('[data-clear-hist]');
        if (clr) clr.onclick = () => { ctx.store.set('calc.history', []); drawHist(); AY.undo(p, 'Historique effacé', () => { ctx.store.set('calc.history', all); drawHist(); }); };
      };
      const drawVars = () => {
        if (!varsBox) return;
        const v = vars(), ans = ctx.store.get('calc.ans', null), names = Object.keys(v).sort();
        const fmt = (n) => window.AyCalc.format(n);
        const rows = (ans != null ? [`<div class="ca-row"><button class="ca-e" data-ins="ans" title="Insérer"><span>ans</span><b class="num ellipsis">${esc(fmt(ans))}</b></button><span class="ca-gap"></span></div>`] : [])
          .concat(names.map((n) => `<div class="ca-row"><button class="ca-e" data-ins="${esc(n)}" title="Insérer"><span>${esc(n)}</span><b class="num ellipsis">${esc(fmt(v[n]))}</b></button>
            <button class="icon-btn" data-del="${esc(n)}" title="Supprimer" aria-label="Supprimer ${esc(n)}">${Icons.get('x', 13)}</button></div>`));
        varsBox.innerHTML = ctx.ui.sec('Variables', rows.length ? rows.join('') : '<p class="muted small ca-empty">Écris « tva = 20 » puis Entrée pour garder une valeur.</p>');
        varsBox.querySelectorAll('[data-ins]').forEach((b) => (b.onclick = () => insert(b.dataset.ins)));
        varsBox.querySelectorAll('[data-del]').forEach((b) => (b.onclick = () => {
          const before = vars(), n = b.dataset.del, rest = { ...before };
          delete rest[n];
          ctx.store.set('calc.vars', rest); drawVars(); show();
          AY.undo(p, `Variable « ${n} » supprimée`, () => { ctx.store.set('calc.vars', before); drawVars(); show(); });
        }));
      };
      const drawHelp = () => {
        if (!helpBox) return;
        const open = ctx.store.get('calc.help', false);
        helpBox.innerHTML = open ? ctx.ui.sec('Exemples', `<div class="ca-ex">${HELP.map(([t, l]) => `<div class="ca-ex-g"><span>${t}</span><div>${l.map((x) => `<button class="ca-chip" data-ex="${esc(x)}">${esc(x)}</button>`).join('')}</div></div>`).join('')}</div>`, 'Clique pour essayer') : '';
        helpBox.querySelectorAll('[data-ex]').forEach((b) => (b.onclick = () => { inp.value = b.dataset.ex; changed(); inp.focus(); }));
        const hb = $('.ca-help-btn');
        if (hb) { hb.setAttribute('aria-expanded', String(open)); hb.classList.toggle('on', open); }
      };

      // ---------- Événements ----------
      p.querySelectorAll('.ca-mode [data-m]').forEach((b) => (b.onclick = () => { if (b.dataset.m !== mode()) { ctx.store.set('calc.mode', b.dataset.m); AY.refreshPanel(); } }));
      p.querySelectorAll('.ca-angle [data-a]').forEach((b) => (b.onclick = () => {
        ctx.store.set('calc.angle', b.dataset.a);
        p.querySelectorAll('.ca-angle [data-a]').forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', String(x === b)); });
        show(); inp.focus();
      }));
      const hb = $('.ca-help-btn');
      if (hb) hb.onclick = () => { ctx.store.set('calc.help', !ctx.store.get('calc.help', false)); drawHelp(); };
      // touches du pavé : le champ garde le focus (et sa sélection)
      p.querySelectorAll('.ca-k, .ca-bs').forEach((b) => b.addEventListener('pointerdown', (e) => e.preventDefault()));
      p.querySelectorAll('.ca-k').forEach((b) => (b.onclick = () => press(b.dataset.v)));
      bs.onclick = backspace;
      cp.onclick = () => { if (res && !res.error) copy(res.copy); };

      inp.value = draft;
      inp.oninput = () => { histAt = -1; changed(); };
      inp.onkeydown = (e) => {
        if (e.key === 'Enter') { e.preventDefault(); commit(true); return; }
        // après une validation, « + 5 » continue depuis le résultat
        if (fresh && e.key.length === 1 && /[-+*/×÷^%!²]/.test(e.key) && inp.selectionStart === 0 && inp.selectionEnd === inp.value.length) {
          e.preventDefault(); insert({ '*': ' × ', '/': ' ÷ ', '-': ' - ', '+': ' + ' }[e.key] || e.key); return;
        }
        // flèches haut / bas : calculs récents
        if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && !e.shiftKey) {
          const l = ctx.store.get('calc.history', []);
          if (!l.length) return;
          e.preventDefault();
          histAt = Math.max(-1, Math.min(l.length - 1, histAt + (e.key === 'ArrowUp' ? 1 : -1)));
          inp.value = histAt < 0 ? draft : l[histAt].expr;
          fresh = false; show();
          inp.setSelectionRange(inp.value.length, inp.value.length);
          if (histAt >= 0) inp.dataset.touched = '1';
        }
      };
      show(); drawHist(); drawVars(); drawHelp();
      setTimeout(() => { inp.focus(); inp.select(); }, 60);
      return () => clearTimeout(hintTimer);
    },
  });

  const css = document.createElement('style');
  css.textContent = `
    .ca-mode button { padding: 4px 10px; font-size: 11.5px; }
    .ca-box { margin: 2px 14px 6px; }
    .ca-field { position: relative; }
    .ca-in { font-size: 15px; padding: 10px 40px 10px 12px; font-variant-numeric: tabular-nums; }
    .ca-bs { position: absolute; right: 4px; top: 50%; translate: 0 -50%; width: 28px; height: 28px; }
    .ca-out { display: flex; flex-direction: column; gap: 2px; padding: 8px 4px 0; min-height: 46px; }
    .ca-res { display: flex; align-items: center; gap: 6px; min-width: 0; }
    .ca-res b { font-family: var(--font-num); font-size: 21px; font-weight: 700; word-break: break-word; letter-spacing: -.3px; }
    .ca-res b:empty { display: none; }
    .ca-res .icon-btn { width: 26px; height: 26px; }
    .ca-hint { min-height: 1.3em; }
    .ca-box.err .ca-in { border-color: var(--bad); }
    .ca-box.err .ca-hint { color: var(--bad); }
    .ca-alts { display: flex; flex-wrap: wrap; gap: 4px; padding-top: 6px; }
    .ca-alts:empty { display: none; }
    .ca-alt { display: inline-flex; align-items: baseline; gap: 6px; max-width: 100%; padding: 4px 8px; border-radius: var(--r-sm); background: var(--hover); font-size: 12px; }
    .ca-alt:hover { background: var(--tile-hover); }
    .ca-alt span { color: var(--fg3); font-size: 11px; } .ca-alt b { font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .ca-tools { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 2px 14px 8px; }
    .ca-tools .seg button { padding: 4px 10px; font-size: 11.5px; }
    .ca-help-btn.on { background: var(--tile-hover); }
    .ca-pad { display: flex; gap: 10px; padding: 0 14px 10px; }
    .ca-num, .ca-sci { display: grid; grid-template-columns: repeat(4, 1fr); gap: 5px; flex: 1; }
    .ca-k { height: 34px; border-radius: var(--r-ctl); background: var(--hover); font-family: var(--font-num); font-size: 15px; font-weight: 500; font-variant-numeric: tabular-nums;
      transition: background .12s, scale var(--t-fast) var(--ease); }
    .ca-k:hover { background: var(--tile-hover); }
    .ca-k:active { scale: .96; }
    .ca-k.op, .ca-k.fn { color: var(--fg2); font-weight: 600; }
    .ca-k.eq { background: var(--accent); color: var(--accent-fg); font-weight: 700; }
    .ca-k.eq:hover { background: var(--fg); color: var(--panel); }
    .ca-sci .ca-k { font-size: 12.5px; color: var(--fg2); background: color-mix(in srgb, var(--hover) 60%, transparent); }
    .ca-sci .ca-k:hover { color: var(--fg); background: var(--tile-hover); }
    .ca-hist .sec-b, .ca-vars .sec-b, .ca-help .sec-b { padding: 0 6px 8px; }
    .ca-row { display: flex; align-items: center; gap: 4px; }
    .ca-gap { width: 32px; flex: none; }
    .ca-e { flex: 1; min-width: 0; display: flex; align-items: baseline; gap: 8px; padding: 7px 8px; border-radius: var(--r-ctl); text-align: left; font-size: 12.5px; }
    .ca-e:hover { background: var(--hover); } .ca-e span { flex: 1; min-width: 0; color: var(--fg2); } .ca-e b { font-weight: 600; flex: none; max-width: 60%; }
    .ca-link { font-size: 11px; color: var(--fg3); } .ca-link:hover { color: var(--fg); text-decoration: underline; }
    .ca-empty { padding: 4px 8px; margin: 0; }
    .ca-ex { display: flex; flex-direction: column; gap: 8px; padding: 0 8px; }
    .ca-ex-g > span { display: block; font-size: 11px; color: var(--fg3); margin-bottom: 4px; }
    .ca-ex-g > div { display: flex; flex-wrap: wrap; gap: 4px; }
    .ca-chip { padding: 4px 8px; border-radius: var(--r-sm); background: var(--hover); font-size: 12px; font-variant-numeric: tabular-nums; }
    .ca-chip:hover { background: var(--tile-hover); }
  `;
  document.head.appendChild(css);
})();
