// Moteur du widget Calcul : expressions, fonctions, variables, bases, fractions, pourcentages, unités et dates.
// Sans eval (interdit par la politique de sécurité du dock) : petit analyseur récursif.
// AyCalc.evaluate('2,5 km en mi', { angle: 'deg', vars: { x: 2 }, ans: 42 })
//   → { value, text, copy, unit, alts: [{ label, text }], assign? } ; texte vide → null ; erreur → { error, partial? }.
// Unités : js/calc-units.js, dates : js/calc-dates.js (chargés avant ce fichier).
window.AyCalc = (() => {
  const U = window.AyCalcUnits, D = window.AyCalcDates;

  // ---------- Fonctions ----------
  const snap = (x) => (Math.abs(x) < 1e-12 ? 0 : x); // sin(180°) = 0, pas 1,2e-16
  const need = (ok, msg) => { if (!ok) throw new Error(msg); };
  const int = (x, what) => { need(Number.isInteger(x), what + ' : nombre entier attendu'); return x; };
  function gamma(x) { // Lanczos : factorielle des nombres non entiers
    if (x < 0.5) return Math.PI / (Math.sin(Math.PI * x) * gamma(1 - x));
    const g = 7, c = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059,
      12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
    x -= 1;
    let a = c[0];
    for (let i = 1; i < g + 2; i++) a += c[i] / (x + i);
    const t = x + g + 0.5;
    return Math.sqrt(2 * Math.PI) * Math.pow(t, x + 0.5) * Math.exp(-t) * a;
  }
  function fact(n) {
    need(n >= 0, 'Factorielle d\'un nombre négatif');
    if (!Number.isInteger(n)) return gamma(n + 1);
    if (n > 170) return Infinity;
    let f = 1;
    for (let k = 2; k <= n; k++) f *= k;
    return f;
  }
  const gcd2 = (a, b) => { a = Math.abs(a); b = Math.abs(b); while (b) [a, b] = [b, a % b]; return a; };
  const comb = (n, k) => { int(n, 'Combinaisons'); int(k, 'Combinaisons'); if (k < 0 || k > n) return 0; k = Math.min(k, n - k); let r = 1; for (let i = 1; i <= k; i++) r = r * (n - k + i) / i; return Math.round(r); };
  const perm = (n, k) => { int(n, 'Arrangements'); int(k, 'Arrangements'); if (k < 0 || k > n) return 0; let r = 1; for (let i = 0; i < k; i++) r *= n - i; return r; };
  const mean = (a) => a.reduce((s, x) => s + x, 0) / a.length;
  const variance = (a) => { need(a.length > 1, 'Au moins deux valeurs'); const m = mean(a); return a.reduce((s, x) => s + (x - m) ** 2, 0) / (a.length - 1); };
  const median = (a) => { const s = [...a].sort((x, y) => x - y), h = s.length >> 1; return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2; };
  const isPrime = (n) => { if (!Number.isInteger(n) || n < 2) return 0; if (n < 4) return 1; if (n % 2 === 0) return 0; for (let d = 3; d * d <= n; d += 2) if (n % d === 0) return 0; return 1; };
  const bits = (f) => (...a) => { a.forEach((x) => int(x, 'Opération binaire')); return Number(a.map(BigInt).reduce(f)); };
  const nroot = (x, n) => { need(n !== 0, 'Racine d\'ordre 0'); if (x < 0 && Number.isInteger(n) && n % 2) return -Math.pow(-x, 1 / n); return Math.pow(x, 1 / n); };
  const round = (x, n = 0) => { int(n, 'Arrondi'); const p = 10 ** n; return Math.round(x * p) / p; };

  // nom : [fonction, arguments min, max (Infinity = liste), angle ('in' : reçoit un angle, 'out' : rend un angle)]
  const F = {};
  const def = (names, f, min = 1, max = min, angle = '') => { for (const n of names.split(' ')) F[n] = { f, min, max, angle }; };
  def('sin', Math.sin, 1, 1, 'in'); def('cos', Math.cos, 1, 1, 'in'); def('tan', (x) => { need(snap(Math.cos(x)) !== 0, 'Tangente indéfinie'); return Math.tan(x); }, 1, 1, 'in');
  def('asin arcsin', Math.asin, 1, 1, 'out'); def('acos arccos', Math.acos, 1, 1, 'out'); def('atan arctan', Math.atan, 1, 1, 'out');
  def('atan2', Math.atan2, 2, 2, 'out');
  def('sinh sh', Math.sinh); def('cosh ch', Math.cosh); def('tanh th', Math.tanh); def('asinh', Math.asinh); def('acosh', Math.acosh); def('atanh', Math.atanh);
  def('sqrt racine rac', (x, n = 2) => { need(x >= 0 || n !== 2, 'Racine d\'un nombre négatif'); return nroot(x, n); }, 1, 2);
  def('cbrt', Math.cbrt);
  def('ln', (x) => { need(x > 0, 'Logarithme d\'un nombre négatif ou nul'); return Math.log(x); });
  def('log', (x, b = 10) => { need(x > 0 && b > 0 && b !== 1, 'Logarithme impossible'); return b === 10 ? Math.log10(x) : Math.log(x) / Math.log(b); }, 1, 2);
  def('log2', (x) => { need(x > 0, 'Logarithme d\'un nombre négatif ou nul'); return Math.log2(x); });
  def('exp', Math.exp);
  def('abs', Math.abs); def('sign signe', Math.sign);
  def('round arrondi', round, 1, 2); def('floor plancher ent', Math.floor); def('ceil plafond', Math.ceil); def('trunc tronque', Math.trunc);
  def('fact', fact); def('gamma', gamma);
  def('ncr comb combinaison', comb, 2); def('npr arr arrangement', perm, 2);
  def('pgcd gcd', (...a) => a.reduce(gcd2), 2, Infinity);
  def('ppcm lcm', (...a) => a.reduce((x, y) => (x && y ? Math.abs(x * y) / gcd2(x, y) : 0)), 2, Infinity);
  def('mod', (a, b) => { need(b !== 0, 'Modulo par zéro'); return ((a % b) + b) % b; }, 2);
  def('hypot', Math.hypot, 2, Infinity);
  def('min', Math.min, 1, Infinity); def('max', Math.max, 1, Infinity);
  def('somme sum', (...a) => a.reduce((s, x) => s + x, 0), 1, Infinity);
  def('moy moyenne mean avg', (...a) => mean(a), 1, Infinity);
  def('med médiane mediane median', (...a) => median(a), 1, Infinity);
  def('var variance', (...a) => variance(a), 2, Infinity);
  def('ecart écart ecartype stdev', (...a) => Math.sqrt(variance(a)), 2, Infinity);
  def('premier prime', isPrime);
  // alea() : entre 0 et 1 ; alea(6) : entier de 1 à 6 ; alea(10; 20) : entier de 10 à 20
  const randInt = (lo, hi) => { lo = Math.ceil(lo); hi = Math.floor(hi); need(hi >= lo, 'Intervalle vide'); return lo + Math.floor(Math.random() * (hi - lo + 1)); };
  def('alea rand random', (a, b) => (a == null ? Math.random() : b == null ? randInt(1, a) : randInt(a, b)), 0, 2);
  def('and et', bits((x, y) => x & y), 2, Infinity); def('or ou', bits((x, y) => x | y), 2, Infinity); def('xor', bits((x, y) => x ^ y), 2, Infinity);
  def('rad', (x) => x * Math.PI / 180); def('deg', (x) => x * 180 / Math.PI);
  const CONSTS = { pi: Math.PI, 'π': Math.PI, tau: 2 * Math.PI, 'τ': 2 * Math.PI, e: Math.E, phi: (1 + Math.sqrt(5)) / 2, 'φ': (1 + Math.sqrt(5)) / 2 };
  const RESERVED = new Set([...Object.keys(F), ...Object.keys(CONSTS), 'ans', 'mod', 'sur', 'de', 'en']);

  // ---------- Lecture ----------
  // lettres, accents compris (sans × ni ÷, qui sont dans la même plage Unicode)
  const L = 'a-zA-Z_\u00C0-\u00D6\u00D8-\u00F6\u00F8-\u017F';
  const ID = new RegExp(`[${L}πτφ][${L}0-9]*`, 'y');
  const NUM = /(?:0x[0-9a-f]+|0b[01]+|0o[0-7]+)(?![0-9a-z])|(?:\d{1,3}(?:[ \u00a0\u202f]\d{3})+(?!\d)|\d+)(?:[.,]\d+)?(?:e[-+]?\d+)?|[.,]\d+/iy;
  const OP = /\*\*|[-+*/×÷^%()!;,√∛²³°·⋅]/y;
  function tokenize(s) {
    const out = [];
    let i = 0;
    s = s.replace(/[\u2212\u2013]/g, '-');
    while (i < s.length) {
      if (/\s/.test(s[i])) { i++; continue; }
      const prev = out[out.length - 1];
      NUM.lastIndex = i;
      let m = NUM.exec(s);
      if (m) {
        const t = m[0].toLowerCase();
        const n = /^0x/.test(t) ? parseInt(t.slice(2), 16) : /^0b/.test(t) ? parseInt(t.slice(2), 2) : /^0o/.test(t) ? parseInt(t.slice(2), 8)
          : parseFloat(t.replace(/[ \u00a0\u202f]/g, '').replace(',', '.'));
        out.push({ n }); i = NUM.lastIndex; continue;
      }
      ID.lastIndex = i;
      if ((m = ID.exec(s))) {
        const id = m[0].toLowerCase();
        // « 3 x 4 », « 3x4 », « 2x(1+1) » : multiplication ; « 2x » avec une variable x : 2 × x
        if (id[0] === 'x' && prev && prev.n != null && (/^x\d+$/.test(id) || (id === 'x' && /^\s*[\d(.,√]/.test(s.slice(ID.lastIndex))))) {
          out.push({ op: '*' }); i++; continue;
        }
        out.push({ id, at: i, end: ID.lastIndex === s.trimEnd().length }); i = ID.lastIndex; continue;
      }
      OP.lastIndex = i;
      if ((m = OP.exec(s))) {
        out.push({ op: { '×': '*', '·': '*', '⋅': '*', '÷': '/', '**': '^', ',': ';' }[m[0]] || m[0] });
        i = OP.lastIndex; continue;
      }
      throw new Error('Caractère inattendu : ' + s[i]);
    }
    return out;
  }

  function parse(tokens, env) {
    let i = 0;
    const peek = () => tokens[i];
    const isOp = (o) => peek() && peek().op === o;
    const isId = (n) => peek() && peek().id === n;
    const take = (o) => { if (!isOp(o)) throw partial(o === ')' ? 'Parenthèse non fermée' : 'Expression incomplète'); i++; };
    const toRad = (x) => (env.angle === 'rad' ? x : x * Math.PI / 180);
    const fromRad = (x) => (env.angle === 'rad' ? x : x * 180 / Math.PI);
    // a + b % = a augmenté de b % (comme une calculatrice de poche)
    function expr() {
      let v = term().v;
      while (isOp('+') || isOp('-')) {
        const o = tokens[i++].op, r = term();
        const b = r.pct ? v * r.v : r.v;
        v = o === '+' ? v + b : v - b;
      }
      return v;
    }
    function term() {
      let r = unary();
      for (;;) {
        if (isOp('*') || isOp('/') || isId('mod') || isId('sur')) {
          const t = tokens[i++], o = t.op || t.id, b = unary().v;
          if (o === 'mod') r = { v: F.mod.f(r.v, b) };
          else r = { v: o === '*' ? r.v * b : r.v / b };
        }
        // multiplication implicite : 2(3+1), 2pi, 3√2, 2 sin(30)
        else if (peek() && (isOp('(') || isOp('√') || isOp('∛') || peek().id)) r = { v: r.v * unary().v };
        else return r;
      }
    }
    function unary() {
      if (isOp('-')) { i++; const r = unary(); return { v: -r.v, pct: r.pct }; }
      if (isOp('+')) { i++; return unary(); }
      if (isOp('√')) { i++; const v = unary().v; need(v >= 0, 'Racine d\'un nombre négatif'); return { v: Math.sqrt(v) }; }
      if (isOp('∛')) { i++; return { v: Math.cbrt(unary().v) }; }
      return power();
    }
    function power() {
      const r = postfix();
      if (isOp('^')) { i++; return { v: Math.pow(r.v, unary().v) }; }
      return r;
    }
    function postfix() {
      let v = primary(), pct = false;
      for (;;) {
        if (isOp('%')) { i++; v /= 100; pct = true; }
        else if (isOp('!')) { i++; v = fact(v); pct = false; }
        else if (isOp('²')) { i++; v *= v; pct = false; }
        else if (isOp('³')) { i++; v = v * v * v; pct = false; }
        else if (isOp('°')) { i++; if (env.angle === 'rad') v = v * Math.PI / 180; pct = false; } // 30° : toujours des degrés
        else return { v, pct };
      }
    }
    function args() {
      take('(');
      const list = [];
      if (isOp(')')) { i++; return list; }
      for (;;) {
        list.push(expr());
        if (isOp(';')) { i++; continue; }
        take(')');
        return list;
      }
    }
    function primary() {
      const t = tokens[i++];
      if (!t) throw partial('Expression incomplète');
      if (t.n != null) return t.n;
      if (t.op === '(') { const v = expr(); take(')'); return v; }
      if (t.id) {
        if (t.id === 'ans') { need(env.ans != null, 'Pas encore de résultat précédent'); return env.ans; }
        if (env.vars && Object.prototype.hasOwnProperty.call(env.vars, t.id) && !isOp('(')) return env.vars[t.id];
        if (t.id in CONSTS) return CONSTS[t.id];
        const fn = F[t.id];
        if (fn) {
          // sin 30, √ sans parenthèses : un seul argument, le terme qui suit
          const a = isOp('(') ? args() : [postfix().v];
          if (a.length < fn.min || a.length > fn.max) throw new Error(`${t.id} : ${fn.min === fn.max ? fn.min : fn.min + ' à ' + (fn.max === Infinity ? 'n' : fn.max)} valeur${fn.max > 1 ? 's' : ''} attendue${fn.max > 1 ? 's' : ''} (séparées par ;)`);
          const v = fn.f(...(fn.angle === 'in' ? a.map(toRad) : a));
          return fn.angle === 'in' ? snap(v) : fn.angle === 'out' ? fromRad(v) : v;
        }
        // nom en cours de frappe (« si » pour sin) : pas une vraie erreur
        const e = new Error(`« ${t.id} » inconnu`);
        if (t.end) e.partial = true;
        throw e;
      }
      throw partial('Expression incomplète');
    }
    const v = expr();
    if (i < tokens.length) throw new Error(isOp(')') ? 'Parenthèse en trop' : isOp(';') ? '« ; » hors d\'une fonction' : 'Expression incomplète');
    return v;
  }
  const partial = (msg) => { const e = new Error(msg); e.partial = true; return e; };
  const calc = (s, env) => parse(tokenize(s), env);

  // ---------- Écritures ----------
  // 12 chiffres significatifs : 0,1 + 0,2 = 0,3 (pas 0,30000000000000004)
  const clean = (n) => Number(n.toPrecision(12));
  function format(n, grouping = true) {
    const a = Math.abs(n);
    if (a !== 0 && (a >= 1e15 || a < 1e-6)) return n.toExponential(6).replace(/\.?0+e/, 'e').replace('.', ',');
    return clean(n).toLocaleString('fr-FR', { maximumFractionDigits: 8, useGrouping: grouping });
  }
  const sup = (s) => String(s).replace(/[-0-9]/g, (c) => '⁻⁰¹²³⁴⁵⁶⁷⁸⁹'['-0123456789'.indexOf(c)]);
  function sci(n) {
    if (!n) return '0';
    const e = Math.floor(Math.log10(Math.abs(n))), m = clean(n / 10 ** e);
    return `${String(Number(m.toPrecision(8))).replace('.', ',')} × 10${sup(e)}`;
  }
  // fraction la plus simple à 1e-9 près (fractions continues), dénominateur ≤ 10 000
  function fraction(x) {
    if (!Number.isFinite(x) || Number.isInteger(x)) return null;
    const sign = x < 0 ? '-' : '';
    let a = Math.abs(x), h1 = 1, h0 = 0, k1 = 0, k0 = 1, b = a;
    for (let k = 0; k < 30; k++) {
      const q = Math.floor(b);
      [h1, h0] = [q * h1 + h0, h1]; [k1, k0] = [q * k1 + k0, k1];
      if (k1 > 10000) return null;
      if (Math.abs(a - h1 / k1) < 1e-9 * Math.max(1, a)) return { n: h1, d: k1, text: `${sign}${h1}/${k1}` };
      b = 1 / (b - q);
      if (!Number.isFinite(b)) break;
    }
    return null;
  }
  const BASES = { hex: [16, '0x'], hexa: [16, '0x'], 'hexadécimal': [16, '0x'], bin: [2, '0b'], binaire: [2, '0b'], oct: [8, '0o'], octal: [8, '0o'] };
  function inBase(v, base) {
    need(Number.isInteger(v) && Math.abs(v) <= Number.MAX_SAFE_INTEGER, 'Conversion de base : nombre entier attendu');
    const [b, p] = BASES[base];
    let d = Math.abs(v).toString(b).toUpperCase();
    if (b === 2) d = d.replace(/\B(?=(\d{4})+$)/g, ' '); // 1111 0000 : lisible
    return (v < 0 ? '-' : '') + p + d;
  }
  function factors(v) {
    need(Number.isInteger(v) && v >= 2 && v <= Number.MAX_SAFE_INTEGER, 'Facteurs : nombre entier à partir de 2');
    const out = [];
    let n = v;
    for (let d = 2; d * d <= n; d += d === 2 ? 1 : 2) { let k = 0; while (n % d === 0) { n /= d; k++; } if (k) out.push(d + (k > 1 ? sup(k) : '')); }
    if (n > 1) out.push(String(n));
    return out.join(' × ');
  }
  const ROMAN = [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
  function roman(v) {
    need(Number.isInteger(v) && v > 0 && v < 4000, 'Chiffres romains : de 1 à 3999');
    let s = '';
    for (const [n, r] of ROMAN) while (v >= n) { s += r; v -= n; }
    return s;
  }

  // Autres écritures d'un nombre (mode Complet) : fraction, hexadécimal, binaire, notation scientifique
  function alts(v) {
    const out = [];
    const fr = fraction(v);
    if (fr && fr.d > 1 && fr.d <= 1000) {
      out.push({ label: 'Fraction', text: fr.text });
      if (Math.abs(fr.n) > fr.d) out.push({ label: 'Mixte', text: `${v < 0 ? '-' : ''}${Math.floor(fr.n / fr.d)} ${fr.n % fr.d}/${fr.d}` });
    }
    const pf = fraction(v / Math.PI);
    if (pf && pf.d <= 12 && Math.abs(pf.n) <= 24 && v) out.push({ label: 'En π', text: (pf.n === 1 ? '' : pf.n === -1 ? '-' : (v < 0 ? '-' : '') + Math.abs(pf.n)) + 'π' + (pf.d > 1 ? '/' + pf.d : '') });
    if (Number.isInteger(v) && Math.abs(v) >= 2 && Math.abs(v) <= Number.MAX_SAFE_INTEGER) {
      out.push({ label: 'Hex', text: inBase(v, 'hex') });
      if (Math.abs(v) < 2 ** 32) out.push({ label: 'Bin', text: inBase(v, 'bin') });
    }
    const a = Math.abs(v);
    if (a && (a >= 1e6 || a < 1e-3)) out.push({ label: 'Scientifique', text: sci(v) });
    return out;
  }

  // ---------- Évaluation ----------
  const CONV = /^(.*\S)\s*(?:\s(?:en|in|to|vers)\s|->|→)\s*(\S+)$/i;
  const TRAIL = /^(.*?)\s*([a-zA-Zµ°œà][a-zA-Zµ°œà/]*[23²³]?)$/;
  const PCT_OF = /^(.+?)\s*%\s*(?:de|of|du|des|d')\s*(.+)$/i;
  const CHANGE = /^de\s+(.+?)\s+(?:à|a|->|→)\s+(.+?)(?:\s+en\s+%)?$/i;
  const ASSIGN = new RegExp(`^([${L}][${L}0-9]*)\\s*:?=\\s*(.+)$`);
  const done = (v, unit = '', extra = {}) => {
    if (Number.isNaN(v)) throw new Error('Résultat indéfini');
    if (!Number.isFinite(v)) throw new Error('Division par zéro ou nombre trop grand');
    v = clean(v); // sin(30) = 0,5 tout rond, aussi dans « ans » et les variables
    return { value: v, unit, text: format(v) + (unit ? ' ' + unit : ''), copy: format(v, false), alts: unit ? [] : alts(v), ...extra };
  };
  // « 5000 s en hms », « 255 en hex », « 0,375 en fraction », « 360 en facteurs », « 2026 en romain », « 0,25 en % »
  function special(left, target, env) {
    const t = target.toLowerCase();
    const num = () => calc(left, env);
    if (BASES[t]) { const v = num(); const s = inBase(v, t); return { ...done(v), text: s, copy: s }; }
    if (t === 'déc' || t === 'dec' || t === 'décimal') return done(num());
    if (t === 'fraction' || t === 'frac') {
      const v = num(); const fr = fraction(v);
      const s = Number.isInteger(v) ? String(v) : fr ? fr.text : null;
      need(s, 'Pas de fraction simple pour ce nombre');
      return { ...done(v), text: s, copy: s };
    }
    if (t === 'sci' || t === 'scientifique') { const v = num(); return { ...done(v), text: sci(v), copy: v.toExponential().replace('.', ',') }; }
    if (t === 'facteurs' || t === 'premiers') { const v = num(); const s = factors(v); return { ...done(v), text: s, copy: s.replace(/[⁰-⁹¹²³]+/g, (x) => '^' + [...x].map((c) => '⁰¹²³⁴⁵⁶⁷⁸⁹'.indexOf(c)).join('')) }; }
    if (t === 'romain' || t === 'romains') { const v = num(); const s = roman(v); return { ...done(v), text: s, copy: s }; }
    if (t === '%' || t === 'pourcent') { const v = num() * 100; return done(v, '%'); }
    if (t === 'hms' || t === 'durée') {
      const tr = TRAIL.exec(left);
      const q = U.sumOf(left) || (tr && tr[1] && U.find(tr[2]) ? { v: calc(tr[1], env), unit: tr[2] } : { v: num(), unit: 's' });
      const sec = U.convert(q.v, q.unit, 's').v;
      const s = U.hms(sec);
      return { ...done(sec, 's'), text: s, copy: s };
    }
    return null;
  }

  function evaluate(input, opts = {}) {
    const env = { angle: opts.angle === 'rad' ? 'rad' : 'deg', vars: opts.vars || {}, ans: opts.ans ?? null };
    let s = String(input || '').trim().replace(/\s*=\s*$/, '');
    if (!s) return null;
    try {
      // variable : « tva = 20 », « prix := 49,90 × 2 »
      const as = ASSIGN.exec(s);
      if (as && !/[=<>]/.test(as[2])) {
        const name = as[1].toLowerCase();
        need(!RESERVED.has(name), `« ${name} » est réservé`);
        const r = evaluate(as[2], opts);
        if (!r || r.error) return r || { error: 'Expression incomplète', partial: true };
        need(!r.noAns && !r.unit, 'Une variable garde un nombre seul');
        return { ...r, assign: name, text: `${name} = ${r.text}` };
      }
      // monnaie : « 49,90 € × 3 » → 149,7 €
      const cur = /[€$£]/.exec(s);
      if (cur) { const r = evaluate(s.replace(/[€$£]/g, ' ').trim(), opts); return r && !r.error && !r.unit ? { ...r, unit: cur[0], text: r.text + ' ' + cur[0] } : r; }
      const date = D && D.evaluate(s);
      if (date) return date;
      let m;
      if ((m = PCT_OF.exec(s))) return done(calc(m[1], env) / 100 * calc(m[2], env));
      if ((m = CHANGE.exec(s))) {
        const a = calc(m[1], env), b = calc(m[2], env);
        need(a !== 0, 'Variation depuis zéro impossible');
        const v = (b - a) / Math.abs(a) * 100;
        return { ...done(v, '%'), text: (v > 0 ? '+' : '') + format(v) + ' %', alts: [{ label: 'Écart', text: (b - a > 0 ? '+' : '') + format(b - a) }, { label: 'Rapport', text: '× ' + format(b / a) }] };
      }
      const conv = CONV.exec(s);
      if (conv) {
        const sp = special(conv[1], conv[2], env);
        // autres écritures : pas celle déjà affichée en résultat
        if (sp) return { ...sp, alts: (sp.alts || []).filter((a) => a.text !== sp.text) };
        const sum = U.sumOf(conv[1]);
        const left = !sum && TRAIL.exec(conv[1]);
        if (sum || (left && left[1])) {
          const r = U.convert(sum ? sum.v : calc(left[1], env), sum ? sum.unit : left[2], conv[2]);
          const out = done(r.v, r.label);
          if (U.find(conv[2]) && U.find(conv[2]).kind === 'durée' && Math.abs(U.convert(r.v, conv[2], 's').v) >= 60) out.alts = [{ label: 'Durée', text: U.hms(U.convert(r.v, conv[2], 's').v) }];
          return out;
        }
        if (U.known(conv[2])) throw new Error('Unité de départ manquante (ex. : 5 km en mi)');
      }
      try { return done(calc(s, env)); }
      catch (e) {
        // « 5 km », « 1 h 30 min », « 20 °C » : la quantité et ses autres écritures
        const sum = U.sumOf(s), q = !sum && TRAIL.exec(s);
        if (sum || (q && q[1] && U.known(q[2]))) {
          const v = sum ? sum.v : calc(q[1], env), unit = sum ? sum.unit : q[2];
          const label = U.isTemp(unit) ? U.convert(v, unit, unit).label : U.find(unit).label;
          return { ...done(v, label), alts: U.others(v, unit, format) };
        }
        throw e;
      }
    } catch (e) {
      return e.partial ? { error: e.message, partial: true } : { error: e.message };
    }
  }

  // Noms connus (aide du widget) et lecture seule des noms réservés
  const reserved = (n) => RESERVED.has(String(n).toLowerCase());
  return { evaluate, format, fraction, reserved, FUNCS: Object.keys(F) };
})();
