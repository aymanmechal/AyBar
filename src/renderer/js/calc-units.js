// Unités du widget Calcul : familles, facteurs vers l'unité de base, températures, sommes « 1 h 30 min ».
// Utilisé par js/calc-engine.js (chargé avant lui par index.html).
window.AyCalcUnits = (() => {
  // Recherche : nom exact d'abord (MW ≠ mW), puis en minuscules
  const UNITS = {}, LOWER = {};
  const FAMILIES = [];
  const fam = (kind, list) => {
    FAMILIES.push({ kind, units: list.map((x) => ({ key: x[0].split(' ')[0], label: x[2] || x[0].split(' ')[0] })) });
    for (const [names, f, label] of list) {
      for (const n of names.split(' ')) {
        const u = { kind, f, label: label || names.split(' ')[0] };
        UNITS[n] = u;
        if (!(n.toLowerCase() in LOWER)) LOWER[n.toLowerCase()] = u;
      }
    }
  };
  fam('longueur', [['nm', 1e-9], ['µm um', 1e-6, 'µm'], ['mm', 1e-3], ['cm', 1e-2], ['dm', 0.1], ['m mètre mètres metre', 1, 'm'], ['km', 1e3],
    ['in po pouce pouces', 0.0254, 'po'], ['ft pi pied pieds', 0.3048, 'pi'], ['yd yard yards', 0.9144, 'yd'], ['mi mile miles', 1609.344, 'mi'],
    ['nmi', 1852, 'mille marin'], ['ua au', 149597870700, 'ua'], ['al ly', 9460730472580800, 'al']]);
  fam('masse', [['µg ug', 1e-9, 'µg'], ['mg', 1e-6], ['g gramme grammes', 1e-3, 'g'], ['kg', 1], ['t tonne tonnes', 1e3, 't'],
    ['lb lbs livre livres', 0.45359237, 'lb'], ['oz once onces', 0.028349523125, 'oz'], ['st stone', 6.35029318, 'st'], ['ct carat carats', 2e-4, 'ct']]);
  fam('volume', [['ml', 1e-3], ['cl', 1e-2], ['dl', 0.1], ['l litre litres', 1, 'L'], ['m3 m³', 1e3, 'm³'], ['cm3 cm³ cc', 1e-3, 'cm³'],
    ['gal gallon gallons', 3.785411784, 'gal'], ['tasse tasses cup cups', 0.2365882365, 'tasse'], ['floz', 0.0295735295625, 'fl oz'],
    ['càs cas', 0.015, 'c. à s.'], ['càc cac', 0.005, 'c. à c.']]);
  fam('surface', [['mm2 mm²', 1e-6, 'mm²'], ['cm2 cm²', 1e-4, 'cm²'], ['m2 m²', 1, 'm²'], ['a are ares', 100, 'a'], ['ha hectare hectares', 1e4, 'ha'],
    ['km2 km²', 1e6, 'km²'], ['ft2 ft²', 0.09290304, 'ft²'], ['acre acres', 4046.8564224, 'acre']]);
  // mêmes multiples que l'Explorateur de fichiers (1 Ko = 1024 octets) ; « po » seul : pouce, « Po » : pétaoctet
  fam('données', [['bit bits', 1 / 8, 'bit'], ['o octet octets b', 1, 'o'], ['ko kb', 1024, 'Ko'], ['mo mb', 1024 ** 2, 'Mo'], ['go gb', 1024 ** 3, 'Go'],
    ['to tb', 1024 ** 4, 'To'], ['Po pb', 1024 ** 5, 'Po'], ['kbit', 1e3 / 8, 'kbit'], ['Mbit mbit', 1e6 / 8, 'Mbit'], ['Gbit gbit', 1e9 / 8, 'Gbit']]);
  // débits des box et des tests de vitesse : multiples de 1000 (1 Gbit/s = 125 Mo/s)
  fam('débit', [['kbit/s kbps', 1e3, 'kbit/s'], ['Mbit/s mbit/s mbps', 1e6, 'Mbit/s'], ['Gbit/s gbit/s gbps', 1e9, 'Gbit/s'],
    ['ko/s', 8e3, 'Ko/s'], ['mo/s', 8e6, 'Mo/s'], ['go/s', 8e9, 'Go/s']]);
  fam('durée', [['ns', 1e-9], ['µs us', 1e-6, 'µs'], ['ms', 1e-3], ['s sec seconde secondes', 1, 's'], ['min minute minutes', 60, 'min'], ['h heure heures', 3600, 'h'],
    ['j jour jours d', 86400, 'j'], ['sem semaine semaines', 604800, 'sem.'], ['mois', 2629800, 'mois'], ['an ans année années', 31557600, 'an']]);
  fam('vitesse', [['m/s', 1], ['km/h kmh', 1 / 3.6, 'km/h'], ['mph', 0.44704], ['nd noeud noeuds nœud nœuds kn', 1852 / 3600, 'nœud'], ['mach', 340.29, 'Mach']]);
  fam('énergie', [['J joule joules', 1, 'J'], ['kJ kj', 1e3, 'kJ'], ['cal', 4.184], ['kcal', 4184], ['Wh wh', 3600, 'Wh'], ['kWh kwh', 3.6e6, 'kWh'], ['eV ev', 1.602176634e-19, 'eV']]);
  fam('puissance', [['mW', 1e-3], ['W w watt watts', 1, 'W'], ['kW kw', 1e3, 'kW'], ['MW', 1e6], ['ch cv', 735.49875, 'ch'], ['hp', 745.69987158227, 'hp']]);
  fam('pression', [['Pa pa', 1, 'Pa'], ['hPa hpa', 100, 'hPa'], ['kPa kpa', 1e3, 'kPa'], ['bar', 1e5], ['mbar', 100], ['psi', 6894.757293168, 'psi'],
    ['atm', 101325], ['mmHg mmhg', 133.322387415, 'mmHg']]);
  fam('angle', [['deg degré degrés', Math.PI / 180, '°'], ['rad radian radians', 1, 'rad'], ['grad gon', Math.PI / 200, 'grad'], ['tr tour tours', 2 * Math.PI, 'tr']]);
  fam('fréquence', [['Hz hz', 1, 'Hz'], ['kHz khz', 1e3, 'kHz'], ['MHz mhz', 1e6, 'MHz'], ['GHz ghz', 1e9, 'GHz'], ['rpm', 1 / 60, 'tr/min']]);

  const TEMP = { c: 'C', '°c': 'C', celsius: 'C', f: 'F', '°f': 'F', fahrenheit: 'F', k: 'K', kelvin: 'K' };
  const toK = { C: (v) => v + 273.15, F: (v) => (v - 32) * 5 / 9 + 273.15, K: (v) => v };
  const fromK = { C: (v) => v - 273.15, F: (v) => (v - 273.15) * 9 / 5 + 32, K: (v) => v };

  const find = (n) => UNITS[n] || LOWER[n.toLowerCase()];
  const isTemp = (n) => !!TEMP[n.toLowerCase()];
  const known = (n) => !!(find(n) || isTemp(n));

  function convert(v, from, to) {
    const a = from.toLowerCase(), b = to.toLowerCase();
    if (TEMP[a] && TEMP[b]) return { v: fromK[TEMP[b]](toK[TEMP[a]](v)), label: TEMP[b] === 'K' ? 'K' : '°' + TEMP[b] };
    const ua = find(from), ub = find(to);
    if (!ua) throw new Error('Unité inconnue : ' + from);
    if (!ub) throw new Error('Unité inconnue : ' + to);
    if (ua.kind !== ub.kind) throw new Error(`Impossible : ${ua.kind} vers ${ub.kind}`);
    return { v: v * ua.f / ub.f, label: ub.label };
  }

  // « 1 h 30 min », « 5 pi 10 po », « 1,5 kg 200 g » : somme dans l'unité du premier terme (même famille, sans température)
  const QTY = /\s*(\d+(?:[.,]\d+)?)\s*([a-zA-Zµ°œà][a-zA-Zµ°œà/]*[23²³]?)/y;
  function sumOf(s) {
    const parts = [];
    let i = 0;
    s = s.trim();
    while (i < s.length) {
      QTY.lastIndex = i;
      const m = QTY.exec(s);
      if (!m) return null;
      i = QTY.lastIndex;
      const u = find(m[2]);
      if (!u) return null;
      parts.push({ n: parseFloat(m[1].replace(',', '.')), u, name: m[2] });
    }
    if (parts.length < 2 || parts.some((p) => p.u.kind !== parts[0].u.kind)) return null;
    return { v: parts.reduce((t, p) => t + p.n * p.u.f, 0) / parts[0].u.f, unit: parts[0].name };
  }

  // Durée en secondes → « 1 h 23 min 20 s »
  function hms(sec) {
    const neg = sec < 0; sec = Math.abs(sec);
    const out = [];
    for (const [n, l] of [[86400, 'j'], [3600, 'h'], [60, 'min']]) { const q = Math.floor(sec / n + 1e-9); if (q) { out.push(q + ' ' + l); sec -= q * n; } }
    const s = Number(sec.toFixed(3));
    if (s || !out.length) out.push(String(s).replace('.', ',') + ' s');
    return (neg ? '−' : '') + out.join(' ');
  }

  // Autres écritures d'une quantité : les unités de sa famille qui donnent un nombre lisible
  function others(v, from, format) {
    if (isTemp(from)) {
      return ['C', 'F', 'K'].filter((k) => k !== TEMP[from.toLowerCase()]).map((k) => { const r = convert(v, from, k === 'K' ? 'k' : '°' + k); return { label: '', text: format(r.v) + ' ' + r.label }; });
    }
    const u = find(from);
    if (!u) return [];
    const fam = FAMILIES.find((f) => f.kind === u.kind), out = [];
    for (const x of fam.units) {
      if (x.label === u.label) continue;
      const n = v * u.f / find(x.key).f, a = Math.abs(n);
      if (a >= 0.01 && a < 1e6) out.push({ label: '', text: format(n) + ' ' + x.label, d: Math.abs(Math.log10(a) - 1.5) });
    }
    // les plus lisibles (ni minuscules ni énormes), dans l'ordre de la famille
    const keep = new Set(out.slice().sort((p, q) => p.d - q.d).slice(0, 4));
    return out.filter((x) => keep.has(x)).map(({ label, text }) => ({ label, text }));
  }

  return { convert, find, known, isTemp, sumOf, hms, others, FAMILIES };
})();
