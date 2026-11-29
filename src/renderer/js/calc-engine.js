// Moteur du widget Calcul : expressions (+ − × ÷ ^ %, parenthèses, fonctions) et conversions d'unités.
// Sans eval (interdit par la politique de sécurité du dock) : petit analyseur récursif.
// AyCalc.evaluate('2,5 km en mi') → { value, text, copy, unit } ; texte vide → null ; erreur → { error }.
window.AyCalc = (() => {
  const FUNCS = {
    sqrt: Math.sqrt, racine: Math.sqrt, abs: Math.abs, round: Math.round, arrondi: Math.round, floor: Math.floor, ceil: Math.ceil,
    ln: Math.log, log: Math.log10, exp: Math.exp,
    // angles en degrés, comme une calculatrice de poche
    sin: (x) => Math.sin(x * Math.PI / 180), cos: (x) => Math.cos(x * Math.PI / 180), tan: (x) => Math.tan(x * Math.PI / 180),
  };
  const CONSTS = { pi: Math.PI, 'π': Math.PI, e: Math.E };

  function tokenize(s) {
    const out = [];
    // nombres : « 1 000 » (espaces des milliers), virgule ou point décimal, « 1e3 »
    const re = /\s*(?:((?:\d{1,3}(?:[ \u00a0\u202f]\d{3})+|\d+)(?:[.,]\d+)?(?:e[-+]?\d+)?|[.,]\d+)|([a-zA-Zπ]+)|(\*\*|[-+*/×÷x^%()!]))/y;
    let i = 0;
    s = s.replace(/[\u2212\u2013]/g, '-').trim();
    while (i < s.length) {
      re.lastIndex = i;
      const m = re.exec(s);
      if (!m) throw new Error('Caractère inattendu : ' + s.slice(i).trim()[0]);
      i = re.lastIndex;
      if (m[1]) out.push({ n: parseFloat(m[1].replace(/[ \u00a0\u202f]/g, '').replace(',', '.')) });
      else if (m[2]) out.push(m[2] === 'x' && out.length && out[out.length - 1].n != null ? { op: '*' } : { id: m[2].toLowerCase() });
      else out.push({ op: { '×': '*', 'x': '*', '÷': '/', '**': '^' }[m[3]] || m[3] });
    }
    return out;
  }

  function parse(tokens) {
    let i = 0;
    const peek = () => tokens[i];
    const isOp = (o) => peek() && peek().op === o;
    const take = (o) => { if (!isOp(o)) throw new Error(o === ')' ? 'Parenthèse non fermée' : 'Expression incomplète'); i++; };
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
        if (isOp('*') || isOp('/')) { const o = tokens[i++].op, b = unary().v; r = { v: o === '*' ? r.v * b : r.v / b }; }
        // multiplication implicite : 2(3+1), 2pi
        else if (peek() && (isOp('(') || peek().id)) r = { v: r.v * unary().v };
        else return r;
      }
    }
    function unary() {
      if (isOp('-')) { i++; const r = unary(); return { v: -r.v, pct: r.pct }; }
      if (isOp('+')) { i++; return unary(); }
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
        else if (isOp('!')) { i++; if (v < 0 || v > 170 || !Number.isInteger(v)) throw new Error('Factorielle impossible'); let f = 1; for (let k = 2; k <= v; k++) f *= k; v = f; pct = false; }
        else return { v, pct };
      }
    }
    function primary() {
      const t = tokens[i++];
      if (!t) throw new Error('Expression incomplète');
      if (t.n != null) return t.n;
      if (t.op === '(') { const v = expr(); take(')'); return v; }
      if (t.id) {
        if (t.id in CONSTS) return CONSTS[t.id];
        if (t.id in FUNCS) { take('('); const v = expr(); take(')'); return FUNCS[t.id](v); }
        throw new Error('Inconnu : ' + t.id);
      }
      throw new Error('Expression incomplète');
    }
    const v = expr();
    if (i < tokens.length) throw new Error(isOp(')') ? 'Parenthèse en trop' : 'Expression incomplète');
    return v;
  }

  // ---------- Unités : facteur vers l'unité de base de chaque famille ----------
  const UNITS = {};
  const fam = (kind, list) => { for (const [names, f, label] of list) for (const n of names.split(' ')) UNITS[n] = { kind, f, label: label || names.split(' ')[0] }; };
  fam('longueur', [['mm', 1e-3], ['cm', 1e-2], ['dm', 0.1], ['m mètre mètres metre', 1, 'm'], ['km', 1e3],
    ['in po pouce pouces', 0.0254, 'po'], ['ft pied pieds', 0.3048, 'pi'], ['yd yard yards', 0.9144, 'yd'], ['mi mile miles', 1609.344, 'mi']]);
  fam('masse', [['mg', 1e-6], ['g gramme grammes', 1e-3, 'g'], ['kg', 1], ['t tonne tonnes', 1e3, 't'], ['lb lbs livre livres', 0.45359237, 'lb'], ['oz once onces', 0.028349523125, 'oz']]);
  fam('volume', [['ml', 1e-3], ['cl', 1e-2], ['dl', 0.1], ['l litre litres', 1, 'L'], ['m3 m³', 1e3, 'm³'], ['gal gallon gallons', 3.785411784, 'gal'], ['tasse tasses cup cups', 0.2365882365, 'tasse']]);
  fam('surface', [['cm2 cm²', 1e-4, 'cm²'], ['m2 m²', 1, 'm²'], ['ha hectare hectares', 1e4, 'ha'], ['km2 km²', 1e6, 'km²'], ['ft2 ft²', 0.09290304, 'ft²'], ['acre acres', 4046.8564224, 'acre']]);
  // mêmes multiples que l'Explorateur de fichiers (1 Ko = 1024 octets)
  fam('données', [['o octet octets b', 1, 'o'], ['ko kb', 1024, 'Ko'], ['mo mb', 1024 ** 2, 'Mo'], ['go gb', 1024 ** 3, 'Go'], ['to tb', 1024 ** 4, 'To']]);
  fam('durée', [['ms', 1e-3], ['s sec seconde secondes', 1, 's'], ['min minute minutes', 60, 'min'], ['h heure heures', 3600, 'h'],
    ['j jour jours d', 86400, 'j'], ['sem semaine semaines', 604800, 'sem.'], ['an ans année années', 31557600, 'an']]);
  fam('vitesse', [['m/s', 1], ['km/h kmh', 1 / 3.6, 'km/h'], ['mph', 0.44704], ['nd noeud noeuds nœud nœuds kn', 1852 / 3600, 'nœud']]);
  const TEMP = { c: 'C', '°c': 'C', celsius: 'C', f: 'F', '°f': 'F', fahrenheit: 'F', k: 'K', kelvin: 'K' };
  const toK = { C: (v) => v + 273.15, F: (v) => (v - 32) * 5 / 9 + 273.15, K: (v) => v };
  const fromK = { C: (v) => v - 273.15, F: (v) => (v - 273.15) * 9 / 5 + 32, K: (v) => v };

  // « <expression> <unité> en <unité> » ; l'unité de départ est collée à la fin de l'expression
  const CONV = /^(.*\S)\s*(?:\s(?:en|in|to|vers)\s|->|→)\s*(\S+)$/i;
  const TRAIL = /^(.*?)\s*([a-zA-Zµ°œ][a-zA-Zµ°œ/]*[23²³]?)$/;

  function convert(v, from, to) {
    const a = from.toLowerCase(), b = to.toLowerCase();
    if (TEMP[a] && TEMP[b]) return { v: fromK[TEMP[b]](toK[TEMP[a]](v)), label: TEMP[b] === 'K' ? 'K' : '°' + TEMP[b] };
    const ua = UNITS[a] || UNITS[from], ub = UNITS[b] || UNITS[to];
    if (!ua) throw new Error('Unité inconnue : ' + from);
    if (!ub) throw new Error('Unité inconnue : ' + to);
    if (ua.kind !== ub.kind) throw new Error(`Impossible : ${ua.kind} vers ${ub.kind}`);
    return { v: v * ua.f / ub.f, label: ub.label };
  }

  // 12 chiffres significatifs : 0,1 + 0,2 = 0,3 (pas 0,30000000000000004)
  const clean = (n) => Number(n.toPrecision(12));
  function format(n, grouping = true) {
    const a = Math.abs(n);
    if (a !== 0 && (a >= 1e15 || a < 1e-6)) return n.toExponential(6).replace(/\.?0+e/, 'e').replace('.', ',');
    return clean(n).toLocaleString('fr-FR', { maximumFractionDigits: 8, useGrouping: grouping });
  }

  function evaluate(input) {
    const s = String(input || '').trim();
    if (!s) return null;
    try {
      let v, unit = '';
      const pctOf = /^(.+?)\s*%\s*(?:de|of|du|des)\s+(.+)$/i.exec(s);
      const conv = !pctOf && CONV.exec(s);
      const left = conv && TRAIL.exec(conv[1]);
      if (pctOf) v = parse(tokenize(pctOf[1])) / 100 * parse(tokenize(pctOf[2]));
      else if (left && left[1]) { const r = convert(parse(tokenize(left[1])), left[2], conv[2]); v = r.v; unit = r.label; }
      else v = parse(tokenize(s));
      if (Number.isNaN(v)) return { error: 'Résultat indéfini' };
      if (!Number.isFinite(v)) return { error: 'Division par zéro ou nombre trop grand' };
      return { value: v, unit, text: format(v) + (unit ? ' ' + unit : ''), copy: format(v, false) };
    } catch (e) {
      return { error: e.message };
    }
  }

  return { evaluate, format };
})();
