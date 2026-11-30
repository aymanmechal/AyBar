// Langue du clavier : disposition en cours, un clic passe à la suivante.
(() => {
  const sys = AY.sys;

  AY.register({
    id: 'lang', icon: 'globe', name: 'Langue du clavier', category: 'Système', tile: true,
    render(el, ctx) {
      el.innerHTML = '<b class="lg-code num"></b>';
      el.classList.add('clickable');
      el.addEventListener('click', sys.nextLayout);
      const draw = () => { const k = sys.status && sys.status.kbd; if (!k) return; el.querySelector('.lg-code').textContent = k.cur.code; el.dataset.tip = `${k.cur.name}${k.list.length > 1 ? ' · clic pour changer' : ''}`; };
      draw(); const stop = sys.use(); const off = ctx.bus.on('sys', draw);
      return () => { off(); stop(); };
    },
  });

  const css = document.createElement('style');
  css.textContent = `
    /* langue seule */
    .w-lang { width: calc(48 * var(--u)); justify-content: center !important; }
    .lg-code { font-size: 13px; font-weight: 800; letter-spacing: .03em; }
  `;
  document.head.appendChild(css);
})();
