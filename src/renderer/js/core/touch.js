// La barre réagit à la souris : lumière sous le pointeur, loupe sur la rangée d'apps, saut de l'icône au lancement.
// Réglage config.fx : 'full' (tout), 'calm' (lumière seule), 'off'. Coupé en mode économie et si Windows demande moins
// d'animations. Rien ne tourne quand la souris est ailleurs. Styles : styles/touch.css.
(() => {
  const K = AY._;
  const { $ } = K;
  const ZOOM = 0.26, REACH = 2.4; // agrandissement au centre ; portée, en largeurs d'icône
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const level = () => (K.eco.on || calm.matches ? 'off' : (K.config && K.config.fx) || 'full');
  const dock = $('#dock');
  let lit = null, zoomed = [], raf = 0, at = null;

  function unlight() { if (lit) { lit.classList.remove('lit'); lit = null; } }
  function unzoom() { zoomed.forEach((b) => b.style.removeProperty('--zoom')); zoomed = []; }
  function clear() { cancelAnimationFrame(raf); raf = 0; unlight(); unzoom(); }

  function paint() {
    raf = 0;
    const { x, y, target } = at, busy = document.body.classList.contains('ay-drag') || K.editing;
    if (busy || !target.isConnected) return clear();
    const el = target.closest('.app, #dock > .w:not(.apps, .w-sep)');
    if (el !== lit) { unlight(); if (el) { el.classList.add('lit'); lit = el; } }
    if (el) {
      const r = el.getBoundingClientRect();
      el.style.setProperty('--lx', Math.round(x - r.left) + 'px');
      el.style.setProperty('--ly', Math.round(y - r.top) + 'px');
    }
    const row = level() === 'full' && target.closest('.w.apps');
    if (!row) return unzoom();
    // tout est mesuré avant d'écrire : une seule mise en page par image
    const apps = [...row.querySelectorAll('.app')], boxes = apps.map((b) => b.getBoundingClientRect());
    zoomed = apps;
    apps.forEach((b, i) => {
      const r = boxes[i], out = Math.max(0, Math.abs(x - r.left - r.width / 2) - (r.width - r.height) / 2); // app avec son titre : tout le bouton compte
      const near = Math.max(0, 1 - out / (r.height * REACH));
      b.style.setProperty('--zoom', (1 + ZOOM * near * near * (3 - 2 * near)).toFixed(3));
    });
  }
  dock.addEventListener('pointermove', (e) => {
    if (level() === 'off') return;
    at = { x: e.clientX, y: e.clientY, target: e.target };
    if (!raf) raf = requestAnimationFrame(paint);
  }, { passive: true });
  dock.addEventListener('pointerleave', clear);
  window.ay.onDockLeave(clear); // la souris a quitté la fenêtre sans « pointerleave »

  // L'icône b saute jusqu'à ce que count() augmente (nouvelle fenêtre), 5 s au plus. Renvoie de quoi l'arrêter.
  function hop(b, count) {
    if (level() !== 'full') return () => {};
    const before = count(), end = Date.now() + 5000;
    const stop = () => { // au sol, à la fin du saut en cours
      clearInterval(t);
      b.addEventListener('animationiteration', () => b.classList.remove('launching'), { once: true });
    };
    b.classList.add('launching');
    const t = setInterval(() => { if (!b.isConnected || count() > before || Date.now() > end) stop(); }, 250);
    return stop;
  }

  const apply = () => { document.body.dataset.fx = level(); if (level() === 'off') clear(); };
  K.bus.on('config', apply);
  K.bus.on('eco', apply);
  calm.addEventListener('change', apply);
  Object.assign(AY, { hop });
})();
