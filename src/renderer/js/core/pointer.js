// Souris : zones transparentes = clic traversant. Le rendu envoie ses zones cliquables au processus principal,
// qui décide seul si la fenêtre capte la souris (un événement perdu ne peut plus bloquer les clics ailleurs).
(() => {
  const K = AY._;
  let interactive = false;
  let lastX = -1, lastY = -1;
  function updatePointer(x = lastX, y = lastY) {
    const el = x >= 0 ? document.elementFromPoint(x, y) : null;
    const want = (!!(el && el.closest('.interactive')) || document.body.classList.contains('ay-drag')) && document.body.dataset.away !== '1';
    if (want !== interactive) { interactive = want; window.ay.setInteractive(want); }
    scheduleHits();
  }
  // Zones cliquables envoyées au processus principal (rectangles des éléments .interactive de premier niveau)
  let hitRaf = 0, lastHits = '';
  function scheduleHits() { if (!hitRaf) hitRaf = requestAnimationFrame(reportHits); }
  function reportHits() {
    hitRaf = 0;
    const out = [];
    if (document.body.dataset.away !== '1') for (const el of document.querySelectorAll('.interactive')) {
      if (el.hidden || (el.parentElement && el.parentElement.closest('.interactive'))) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) continue;
      const cs = getComputedStyle(el);
      if (cs.pointerEvents === 'none' || cs.visibility === 'hidden' || cs.display === 'none') continue;
      out.push([Math.floor(r.left), Math.floor(r.top), Math.ceil(r.width) + 1, Math.ceil(r.height) + 1]);
    }
    const s = JSON.stringify(out);
    if (s !== lastHits) { lastHits = s; window.ay.hitRects(out); }
  }
  new MutationObserver(scheduleHits).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['hidden', 'class', 'style'] });
  for (const ev of ['transitionend', 'animationend', 'resize']) window.addEventListener(ev, scheduleHits, true);
  setInterval(scheduleHits, 1000);
  // Glisser : la fenêtre entière capte la souris. Filet de sécurité : bouton relâché sans « pointerup »
  // (élément redessiné pendant le glisser) => on annule tout, la fenêtre redevient traversable.
  let dragOn = false, dragPing = 0;
  new MutationObserver(() => {
    const on = document.body.classList.contains('ay-drag');
    if (on !== dragOn) { dragOn = on; dragPing = Date.now(); window.ay.dragState(on); }
  }).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  document.addEventListener('pointermove', (e) => {
    if (!dragOn) return;
    if ((e.buttons & 1) === 0) return abortDrags(e);
    if (Date.now() - dragPing > 1000) { dragPing = Date.now(); window.ay.dragState(true); }
  }, true);
  function abortDrags(e) {
    for (const n of document.querySelectorAll('.dragging, .wdrag')) {
      try { n.dispatchEvent(new PointerEvent('pointercancel', { pointerId: e ? e.pointerId : 1, bubbles: true })); } catch {}
    }
    document.body.classList.remove('ay-drag');
    document.querySelectorAll('#fd-ghost, #et-ghost').forEach((n) => n.remove());
    updatePointer();
  }
  // élément où a commencé le dernier appui du bouton gauche : une tuile n'ouvre son panneau que si l'appui a commencé sur elle
  document.addEventListener('pointerdown', (e) => { if (e.button === 0) K.pressAt = e.target; }, true);
  document.addEventListener('mousemove', (e) => { lastX = e.clientX; lastY = e.clientY; updatePointer(e.clientX, e.clientY); });
  document.addEventListener('mouseleave', () => { lastX = lastY = -1; updatePointer(); });
  Object.assign(K, { updatePointer });
})();
