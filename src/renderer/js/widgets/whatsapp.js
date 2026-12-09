// Mini WhatsApp : la tuile ouvre et cache WhatsApp Web dans une petite fenêtre au-dessus du dock (features/whatsapp).
// Pastille : nombre de discussions non lues, lu dans le titre de la page.
(() => {
  Icons.add({
    whatsapp: '<path stroke="none" transform="scale(10.667)" d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z"/>',
  });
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
      el.addEventListener('click', (e) => { if (e.detail === 0 || el.contains(AY._.pressAt)) toggle(el); });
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
