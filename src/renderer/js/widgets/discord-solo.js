// Rien que Discord : mini bouton du dock. Un clic coupe le son de toutes les apps sauf Discord (jeu, musique) pour
// entendre la conversation, un second remet tout (features/discord/solo.js). Corail tant que les autres apps sont coupées.
(() => {
  let on = false;
  window.ay.discordSolo().then((v) => { on = v; AY.bus.emit('discord-solo'); }).catch(() => {});
  window.ay.onDiscordSolo((v) => { on = v; AY.bus.emit('discord-solo'); });

  AY.register({
    id: 'discordsolo', icon: 'headphones', name: 'Rien que Discord', category: 'Son et musique',
    render(el, ctx) {
      el.classList.add('clickable');
      el.innerHTML = Icons.get('headphones', 17);
      const draw = () => {
        el.classList.toggle('ds-on', on);
        el.dataset.tip = on ? 'Seul Discord s\'entend · clic pour remettre le son des autres apps' : 'Rien que Discord : couper le son des autres apps';
        el.setAttribute('aria-pressed', String(on));
      };
      el.addEventListener('click', async () => { on = await window.ay.discordSoloToggle(); draw(); });
      const off = ctx.bus.on('discord-solo', draw);
      draw();
      return off;
    },
  });

  const css = document.createElement('style');
  css.textContent = '.w-discordsolo.ds-on { color: var(--accent); }';
  document.head.appendChild(css);
})();
