// Luminosité des écrans : écran intégré du portable (WMI) et écrans externes (DDC/CI)
(() => {
  const { esc } = AY;
  let screens = null; // null : pas encore lu
  const load = async () => { try { screens = await window.ay.brightness(); } catch { screens = []; } AY.bus.emit('brightness', screens); };
  const clamp = (v) => Math.max(0, Math.min(100, Math.round(v)));
  const label = (s, i) => (s.kind === 'internal' ? 'Écran intégré'
    : s.name && !/generic|générique|pnp/i.test(s.name) ? s.name : `Écran externe ${i + 1}`);
  const setValue = (s, v) => { s.value = clamp(v); window.ay.setBrightness(s.id, s.value); AY.bus.emit('brightness', screens); };

  AY.register({
    id: 'brightness', icon: 'sun', name: 'Luminosité', category: 'Système', tile: true, panelWidth: 320,
    render(el, ctx) {
      const draw = () => {
        const s = screens && screens[0];
        ctx.set(el, `${Icons.get('sun', 16)}<b class="num">${s ? s.value + '%' : '—'}</b>`);
        el.dataset.tip = !screens ? 'Luminosité'
          : s ? `${screens.map((x, i) => `${label(x, i)} ${x.value}\u202f%`).join(' · ')} · molette pour régler` : 'Luminosité non réglable sur cet écran';
      };
      // molette : tous les écrans ensemble, par pas de 5 %
      el.addEventListener('wheel', (e) => {
        e.preventDefault();
        if (screens) screens.forEach((s) => setValue(s, s.value + (e.deltaY < 0 ? 5 : -5)));
      }, { passive: false });
      const off = ctx.bus.on('brightness', draw);
      load();
      const t = setInterval(load, 60e3); // les touches Fn du portable la changent aussi
      draw();
      return () => { off(); clearInterval(t); };
    },
    panel(p, ctx) {
      p.innerHTML = ctx.ui.head(Icons.get('sun', 16), 'Luminosité', '', `<button class="icon-btn" data-open="ms-settings:display" title="Paramètres d'affichage">${Icons.get('settings', 15)}</button>`)
        + '<div class="br-list"></div>'
        + `<div class="sy-actions"><button class="btn small" data-open="ms-settings:nightlight">${Icons.get('moon', 12)} Éclairage nocturne</button><button class="btn small" data-open="ms-settings:display">${Icons.get('desktop', 12)} Affichage</button></div>`;
      p.querySelectorAll('[data-open]').forEach((b) => (b.onclick = () => { window.ay.open(b.dataset.open); ctx.closePanel(); }));
      const list = p.querySelector('.br-list');
      let ids = '', sliders = [];
      const draw = () => {
        const l = screens || [];
        const k = l.map((s) => s.id).join();
        if (screens && k === ids) { sliders.forEach((sl, i) => sl.sync(l[i].value / 100)); return; }
        ids = k;
        list.innerHTML = !screens ? '<p class="empty">Lecture…</p>'
          : l.length ? l.map((s, i) => `<div class="br-row"><span class="br-name ellipsis">${esc(label(s, i))}</span>${AY.sliderHtml('br-sl', Icons.get('sun', 16), null)}</div>`).join('')
          : '<p class="empty br-empty">Windows ne donne la luminosité d\'aucun écran.<br><small>Écran de portable : mets à jour le pilote graphique. Écran externe : active « DDC/CI » dans son menu.</small></p>';
        sliders = [...list.querySelectorAll('.sl')].map((n, i) => {
          n.querySelector('[data-mute]').removeAttribute('title');
          return AY.slider(n, { get: () => screens[i].value / 100, onSet: (v) => setValue(screens[i], v * 100) });
        });
      };
      draw();
      load();
      return ctx.bus.on('brightness', draw);
    },
  });

  const css = document.createElement('style');
  css.textContent = `
    .w-brightness { width: calc(64 * var(--u)); gap: 5px; justify-content: center !important; padding: 0 !important; }
    .w-brightness b { font-size: 12px; font-weight: 600; min-width: 3.4ch; }
    .br-list { display: flex; flex-direction: column; gap: 10px; padding: 2px 12px 4px; }
    .br-row { display: flex; flex-direction: column; gap: 5px; }
    .br-name { font-size: 11.5px; font-weight: 600; color: var(--fg2); padding-left: 2px; }
    .br-empty small { display: block; margin-top: 4px; font-size: 11px; }
  `;
  document.head.appendChild(css);
})();
