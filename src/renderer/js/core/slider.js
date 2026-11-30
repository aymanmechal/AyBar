// Curseur de volume ou de luminosité (son, mélangeur, Média, Luminosité, Discord) : glisser, molette, clavier.
// AY.sliderHtml(classe, icône, libellé) donne le HTML ; AY.slider(élément, { get, onSet, onMute }) le rend vivant.
// Styles : styles/slider.css.
(() => {
  const { clamp } = AY;
  // onSet est limité (~25/s) ; la valeur affichée suit le doigt sans attendre Windows.
  function slider(sl, { get, onSet, onMute }) {
    let drag = false, last = 0, pending = null, hold = 0;
    const fill = sl.querySelector('.sl-fill'), pct = sl.querySelector('.sl-pct');
    const show = (v) => { fill.style.width = `${v * 100}%`; if (pct) pct.textContent = `${Math.round(v * 100)}\u202f%`; };
    const flush = () => { if (pending != null) { onSet(pending); pending = null; last = performance.now(); } };
    const set = (v, now) => {
      v = clamp(Math.round(v * 100) / 100);
      show(v); sl._v = v; hold = performance.now() + 900;
      pending = v;
      if (now || performance.now() - last > 40) flush(); else setTimeout(flush, 45);
    };
    const at = (e) => { const r = sl.getBoundingClientRect(); return (e.clientX - r.left) / r.width; };
    sl.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      if (e.target.closest('[data-mute]')) { e.preventDefault(); onMute && onMute(); return; }
      drag = true; sl.setPointerCapture(e.pointerId); sl.classList.add('drag'); set(at(e));
    });
    sl.addEventListener('pointermove', (e) => { if (drag) set(at(e)); });
    const end = () => { if (!drag) return; drag = false; sl.classList.remove('drag'); flush(); };
    sl.addEventListener('pointerup', end); sl.addEventListener('pointercancel', end);
    sl.addEventListener('wheel', (e) => { e.preventDefault(); e.stopPropagation(); set((sl._v ?? get()) + (e.deltaY < 0 ? 0.02 : -0.02), true); }, { passive: false });
    sl.addEventListener('keydown', (e) => {
      const d = { ArrowRight: 0.02, ArrowUp: 0.02, ArrowLeft: -0.02, ArrowDown: -0.02, PageUp: 0.1, PageDown: -0.1 }[e.key];
      if (d) { e.preventDefault(); set((sl._v ?? get()) + d, true); }
    });
    sl.tabIndex = 0;
    // valeur venue de Windows (ignorée pendant qu'on manipule le curseur)
    sl.sync = (v) => { if (drag || performance.now() < hold) return; sl._v = v; show(v); };
    sl.sync(get());
    return sl;
  }
  const sliderHtml = (cls, icon, label) => `<div class="sl ${cls}" role="slider">
    <div class="sl-fill"></div><div class="sl-peak"></div>
    <button class="sl-ico" data-mute title="Couper / rétablir">${icon}</button>
    ${label != null ? `<span class="sl-name ellipsis">${label}</span>` : ''}<span class="sl-pct num"></span></div>`;
  Object.assign(AY, { slider, sliderHtml });
})();
