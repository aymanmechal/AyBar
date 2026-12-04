// Curseur de volume ou de luminosité (son, mélangeur, Média, Luminosité, Discord) : glisser, molette, clavier.
// AY.sliderHtml(classe, icône, libellé) donne le HTML ; AY.slider(élément, { get, onSet, onMute }) le rend vivant.
// AY.dragBar(élément, évènement, suivre, fin) : le glisser commun à toutes les réglettes (aussi la progression de Média
// et la barre de la tuile Son). Styles : styles/slider.css.
(() => {
  const { clamp } = AY;
  // Glisser depuis un « pointerdown » : suit le bouton gauche jusqu'au relâchement, même hors de la réglette ou de la
  // fenêtre (body.ay-drag : le dock garde la souris), même si la réglette est redessinée en route. Bouton relâché sans
  // « pointerup » (hors de la fenêtre) : fin au premier mouvement. Le clic qui suit le relâchement est avalé : lâcher
  // sur une tuile ou un autre bouton n'ouvre rien.
  function dragBar(el, e, move, done) {
    const pid = e.pointerId;
    try { el.setPointerCapture(pid); } catch {}
    el.classList.add('drag');
    document.body.classList.add('ay-drag', 'sl-drag');
    const onMove = (ev) => { if (ev.pointerId !== pid) return; if (ev.buttons & 1) move(ev); else finish(ev); };
    const onLost = (ev) => { if (!(ev.buttons & 1)) finish(ev); };
    const finish = (ev) => {
      window.removeEventListener('pointermove', onMove, true);
      window.removeEventListener('pointerup', finish, true);
      window.removeEventListener('pointercancel', finish, true);
      el.removeEventListener('lostpointercapture', onLost);
      el.classList.remove('drag');
      document.body.classList.remove('ay-drag', 'sl-drag');
      try { el.releasePointerCapture(pid); } catch {}
      const eat = (c) => { c.preventDefault(); c.stopPropagation(); };
      window.addEventListener('click', eat, { capture: true, once: true });
      setTimeout(() => window.removeEventListener('click', eat, true), 50);
      if (done) done(ev);
    };
    window.addEventListener('pointermove', onMove, true);
    window.addEventListener('pointerup', finish, true);
    window.addEventListener('pointercancel', finish, true);
    el.addEventListener('lostpointercapture', onLost);
    move(e);
  }
  // position du pointeur sur la réglette, bornée à 0–1 (au-delà des bords : 0 ou 1 exactement)
  const ratioAt = (el, e) => { const r = el.getBoundingClientRect(); return clamp((e.clientX - r.left) / r.width); };

  // onSet est limité (~25/s) ; la valeur affichée suit le doigt sans attendre Windows.
  function slider(sl, { get, onSet, onMute }) {
    let drag = false, last = 0, pending = null, hold = 0;
    const fill = sl.querySelector('.sl-fill'), pct = sl.querySelector('.sl-pct');
    const show = (v) => {
      fill.style.width = `${v * 100}%`;
      if (pct) pct.textContent = `${Math.round(v * 100)}\u202f%`;
      sl.setAttribute('aria-valuenow', Math.round(v * 100));
    };
    const flush = () => { if (pending != null) { onSet(pending); pending = null; last = performance.now(); } };
    const set = (v, now) => {
      v = clamp(Math.round(v * 100) / 100);
      show(v); sl._v = v; hold = performance.now() + 900;
      pending = v;
      if (now || performance.now() - last > 40) flush(); else setTimeout(flush, 45);
    };
    sl.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || drag) return;
      if (e.target.closest('[data-mute]')) { e.preventDefault(); onMute && onMute(); return; }
      drag = true;
      dragBar(sl, e, (ev) => set(ratioAt(sl, ev)), () => { drag = false; flush(); });
    });
    sl.addEventListener('wheel', (e) => {
      e.preventDefault(); e.stopPropagation();
      if (e.deltaY) set((sl._v ?? get()) + (e.deltaY < 0 ? 0.02 : -0.02), true);
    }, { passive: false });
    sl.addEventListener('keydown', (e) => {
      const d = { ArrowRight: 0.02, ArrowUp: 0.02, ArrowLeft: -0.02, ArrowDown: -0.02, PageUp: 0.1, PageDown: -0.1 }[e.key];
      if (d) { e.preventDefault(); set((sl._v ?? get()) + d, true); }
    });
    sl.tabIndex = 0;
    sl.setAttribute('aria-valuemin', 0); sl.setAttribute('aria-valuemax', 100);
    // valeur venue de Windows (ignorée pendant qu'on manipule le curseur)
    sl.sync = (v) => { if (drag || performance.now() < hold) return; sl._v = v; show(v); };
    sl.sync(get());
    return sl;
  }
  const sliderHtml = (cls, icon, label) => `<div class="sl ${cls}" role="slider">
    <div class="sl-fill"></div><div class="sl-peak"></div>
    <button class="sl-ico" data-mute title="Couper / rétablir">${icon}</button>
    ${label != null ? `<span class="sl-name ellipsis">${label}</span>` : ''}<span class="sl-pct num"></span></div>`;
  Object.assign(AY, { slider, sliderHtml, dragBar, ratioAt });
})();
