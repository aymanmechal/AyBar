// Légèreté du rendu : écritures DOM inutiles ignorées, minuteries suspendues pendant la veille (mode jeu).
(() => {
  const K = AY._;
  // ---------- Légèreté : ne jamais réécrire une valeur identique ----------
  // Chaque écriture dans le DOM force Chromium à recalculer et redessiner la barre (flou compris, côté GPU).
  // Les widgets se rafraîchissent souvent avec les mêmes valeurs : ces gardes rendent ces rafraîchissements gratuits.
  (() => {
    const tc = Object.getOwnPropertyDescriptor(Node.prototype, 'textContent');
    Object.defineProperty(Node.prototype, 'textContent', {
      configurable: true, enumerable: tc.enumerable, get: tc.get,
      set(v) {
        const s = v == null ? '' : String(v), c = this.childNodes;
        if (this.nodeType === 1 && (c.length === 0 ? s === '' : c.length === 1 && c[0].nodeType === 3 && c[0].data === s)) return;
        tc.set.call(this, v);
      },
    });
    const sa = Element.prototype.setAttribute;
    Element.prototype.setAttribute = function (n, v) { if (this.getAttribute(n) !== String(v)) sa.call(this, n, v); };
    const ds = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'dataset');
    const proxies = new WeakMap();
    const trap = {
      get: (t, p) => t[p],
      set: (t, p, v) => { if (t[p] !== String(v)) t[p] = v; return true; },
    };
    Object.defineProperty(HTMLElement.prototype, 'dataset', {
      configurable: true, enumerable: ds.enumerable,
      get() { let p = proxies.get(this); if (!p) { p = new Proxy(ds.get.call(this), trap); proxies.set(this, p); } return p; },
    });
  })();
  // ---------- Veille (mode jeu) : dock rangé ou session verrouillée ----------
  // Toutes les minuteries des widgets sont suspendues ; au réveil, chacune ayant manqué un tour est relancée une fois.
  // Les alarmes (minuteur, Pomodoro, rappels) utilisent AY.alarm et continuent de tourner.
  const rawInterval = window.setInterval.bind(window);
  let asleep = false;
  const missed = new Set();
  window.setInterval = (fn, ms, ...a) => {
    if (typeof fn !== 'function') return rawInterval(fn, ms, ...a);
    const run = () => fn(...a);
    return rawInterval(() => { if (asleep) missed.add(run); else run(); }, ms);
  };
  function setAsleep(v) {
    if (v === asleep) return;
    asleep = v;
    document.body.classList.toggle('ay-sleep', v);
    AY.bus.emit('asleep', v);
    if (v) return;
    const l = [...missed]; missed.clear();
    l.forEach((f, i) => setTimeout(() => { try { f(); } catch (e) { console.error(e); } }, 30 * i));
  }
  K.setAsleep = setAsleep;
  // minuterie qui continue pendant la veille (alarmes) ; sur un écran secondaire, elle tourne aussi (état à jour)
  // mais sans notification : sinon chaque rappel arriverait une fois par écran
  AY.alarm = !AY.secondary ? rawInterval
    : (fn, ms) => rawInterval(() => { K.muteNotify = true; try { fn(); } finally { K.muteNotify = false; } }, ms);
  Object.defineProperty(AY, 'asleep', { get: () => asleep });
})();
