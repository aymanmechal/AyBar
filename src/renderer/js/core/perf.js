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
  // Toutes les minuteries des widgets sont vraiment arrêtées (aucun réveil pendant un jeu) ; au réveil, elles repartent
  // et celles qui ont manqué un tour tournent une fois, étalées puis après une courte pause (pas de rafale si le dock ressort 1 s).
  // Les alarmes (minuteur, Pomodoro, rappels) utilisent AY.alarm et continuent de tourner.
  const rawInterval = window.setInterval.bind(window), rawClear = window.clearInterval.bind(window);
  let asleep = false, nextId = 1e6, wakeT = 0;
  const live = new Map(); // id -> { run, ms, raw }
  window.setInterval = (fn, ms, ...a) => {
    if (typeof fn !== 'function') return rawInterval(fn, ms, ...a);
    const e = { run: () => fn(...a), ms, raw: 0 };
    if (!asleep) e.raw = rawInterval(e.run, ms);
    live.set(++nextId, e);
    return nextId;
  };
  window.clearInterval = (id) => { const e = live.get(id); if (e) { rawClear(e.raw); live.delete(id); } else rawClear(id); };
  function setAsleep(v) {
    if (v === asleep) return;
    asleep = v;
    document.body.classList.toggle('ay-sleep', v);
    AY.bus.emit('asleep', v);
    clearTimeout(wakeT);
    if (v) { for (const e of live.values()) { rawClear(e.raw); e.raw = 0; } return; }
    wakeT = setTimeout(() => {
      if (asleep) return;
      [...live.values()].forEach((e, i) => {
        if (e.raw) return;
        e.raw = rawInterval(e.run, e.ms);
        setTimeout(() => { try { e.run(); } catch (err) { console.error(err); } }, 30 * i);
      });
    }, 600);
  }
  K.setAsleep = setAsleep;
  // minuterie qui continue pendant la veille (alarmes). Rappels, sonneries et fins de minuteur : dock principal seulement
  // (AY.secondary), sinon chaque rappel arriverait une fois par écran
  AY.alarm = rawInterval;
  Object.defineProperty(AY, 'asleep', { get: () => asleep });
})();
