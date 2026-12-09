// Mini WhatsApp : la tuile ouvre et cache WhatsApp Web dans une fenêtre au-dessus du dock (features/whatsapp).
// Pastille : nombre de discussions non lues, lu dans le titre de la page.
(() => {
  let st = { loaded: false, shown: false, unread: 0 };
  const set = (s) => { st = s; AY.bus.emit('wa'); };
  window.ay.onWa(set);
  const toggle = (el) => { const r = el.getBoundingClientRect(); window.ay.waToggle(window.screenX + r.left + r.width / 2); };

  AY.register({
    id: 'whatsapp', icon: 'whatsapp', name: 'WhatsApp', category: 'Apps', win: true,
    actions: (el) => [
      { label: st.shown ? 'Cacher WhatsApp' : 'Ouvrir WhatsApp', run: () => toggle(el) },
      { label: 'Fermer WhatsApp (plus de notifications)', enabled: st.loaded, run: () => window.ay.waQuit() },
      { label: 'Se déconnecter de WhatsApp sur ce PC', enabled: st.loaded, run: () => window.ay.waLogout() },
    ],
    render(el, ctx) {
      el.classList.add('clickable');
      // comme les autres tuiles (core/dock) : seulement si l'appui a commencé sur elle ; un relâchement venu d'ailleurs
      // (bouton d'un panneau qui se ferme, tuile voisine qui bouge) n'ouvre rien
      el.addEventListener('click', (e) => { if (e.detail === 0 || AY.pressedOn(el)) toggle(el); });
      const draw = () => {
        const n = st.unread;
        ctx.set(el, `<span class="wa-ic${st.shown ? ' on' : ''}"><span class="wa-logo">${Icons.get('whatsapp', 15)}</span>${n ? `<i class="wa-badge">${n > 99 ? '99+' : n}</i>` : ''}</span>`);
        el.dataset.tip = `WhatsApp${n ? ` · ${n} discussion${n > 1 ? 's' : ''} non lue${n > 1 ? 's' : ''}` : ''}`;
      };
      const off = ctx.bus.on('wa', draw);
      window.ay.waGet().then(set).catch(() => {});
      draw();
      return off;
    },
  });

  const css = document.createElement('style');
  css.textContent = `
    .wa-ic { position: relative; display: grid; flex: none; }
    .wa-logo { display: grid; place-items: center; width: calc(var(--item-h) - 10px); height: calc(var(--item-h) - 10px); border-radius: calc(var(--tile-r) - 3px);
      background: #25D366; color: #fff; box-shadow: inset 0 1px 0 rgba(255,255,255,.2); }
    .wa-ic.on::after { content: ''; position: absolute; bottom: -5px; left: 50%; width: 4px; height: 4px; margin-left: -2px; border-radius: 50%; background: var(--accent); }
    .wa-badge { position: absolute; top: -4px; right: -5px; min-width: 16px; height: 16px; padding: 0 4px; box-sizing: border-box; border-radius: 8px; background: #f23f43; color: #fff;
      font: 700 10px/16px system-ui, sans-serif; font-style: normal; text-align: center; box-shadow: 0 0 0 2px var(--panel, #000); }
  `;
  document.head.appendChild(css);
})();
