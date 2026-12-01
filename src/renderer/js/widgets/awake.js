// Garder éveillé : l'écran reste allumé et le PC ne se met pas en veille, pour une durée choisie
// (présentation, téléchargement, lecture). L'état vit dans le processus principal (un seul pour tous les écrans).
(() => {
  const { fmt } = AY;
  Icons.add({
    coffee: '<path d="M10 2v2"/><path d="M14 2v2"/><path d="M16 8a1 1 0 0 1 1 1v8a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V9a1 1 0 0 1 1-1h14a4 4 0 1 1 0 8h-1"/><path d="M6 2v2"/>',
  });
  const CHOICES = [[30, '30 min'], [60, '1 h'], [120, '2 h'], [240, '4 h'], [-1, 'Sans limite']];
  let st = { on: false, minutes: 0, from: 0, until: 0 };
  window.ay.awake().then((s) => { st = s; AY.bus.emit('awake'); }).catch(() => {});
  window.ay.onAwake((s) => { st = s; AY.bus.emit('awake'); });
  const remain = () => (st.until ? fmt.until(st.until) : '');
  const status = () => (!st.on ? 'Veille normale' : st.until ? `Éveillé jusqu'à ${fmt.time(st.until)} · encore ${remain()}` : 'Éveillé sans limite');

  AY.register({
    id: 'awake', icon: 'coffee', name: 'Garder éveillé', category: 'Système', panelWidth: 300,
    render(el, ctx) {
      el.innerHTML = Icons.get('coffee', 17) + '<i class="aw-dot"></i>';
      const draw = () => {
        el.classList.toggle('aw-on', st.on);
        el.dataset.tip = st.on ? `${status()} · l'écran ne s'éteint pas` : "Garder l'écran allumé";
        el.setAttribute('aria-label', st.on ? 'Garder éveillé · actif' : 'Garder éveillé');
        // replié en icône : anneau du temps qui reste
        ctx.mini(el, st.on && st.until ? { pct: (st.until - Date.now()) / (st.until - st.from) * 100, text: remain() } : null);
      };
      const off = ctx.bus.on('awake', draw);
      const t = setInterval(() => { if (st.on && st.until) draw(); }, 30e3);
      draw();
      return () => { off(); clearInterval(t); };
    },
    panel(p, ctx) {
      p.innerHTML = ctx.ui.head(Icons.get('coffee', 16), 'Garder éveillé', '', `<button class="icon-btn" data-open data-win title="Alimentation et mise en veille">${Icons.get('settings', 15)}</button>`)
        + `<div class="aw-state"><span class="aw-ico">${Icons.get('coffee', 26)}</span><div><b></b><span class="muted small"></span></div></div>
          <div class="sec"><div class="sec-h">Écran allumé pendant</div><div class="chips aw-chips">${CHOICES.map(([m, l]) => `<button class="chip" data-m="${m}">${l}</button>`).join('')}</div></div>
          <div class="aw-actions"><button class="btn" data-stop>Revenir à la veille normale</button></div>`;
      p.querySelector('[data-open]').onclick = () => { window.ay.open('ms-settings:powersleep'); ctx.closePanel(); };
      // la durée choisie s'allume tout de suite, l'état renvoyé par le processus principal confirme
      p.querySelectorAll('[data-m]').forEach((b) => (b.onclick = async () => {
        p.querySelectorAll('[data-m]').forEach((x) => x.classList.toggle('on', x === b));
        st = await window.ay.setAwake(+b.dataset.m); AY.bus.emit('awake');
      }));
      p.querySelector('[data-stop]').onclick = async () => {
        p.querySelector('.aw-actions').hidden = true; p.querySelectorAll('[data-m]').forEach((x) => x.classList.remove('on'));
        st = await window.ay.setAwake(0); AY.bus.emit('awake');
      };
      const draw = () => {
        p.querySelector('.aw-state').classList.toggle('on', st.on);
        p.querySelector('.aw-state b').textContent = st.on ? "L'écran reste allumé" : 'Veille normale';
        p.querySelector('.aw-state span.small').textContent = !st.on ? `L'écran s'éteint selon les réglages ${AY.win ? 'de Windows' : 'du système'}`
          : st.until ? `Jusqu'à ${fmt.time(st.until)} · encore ${remain()}` : "Jusqu'à l'arrêt, ou la fermeture d'AyBar";
        p.querySelectorAll('[data-m]').forEach((b) => { const on = st.on && +b.dataset.m === st.minutes; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
        p.querySelector('.aw-actions').hidden = !st.on;
      };
      draw();
      const off = ctx.bus.on('awake', draw);
      const t = setInterval(draw, 15e3);
      return () => { off(); clearInterval(t); };
    },
  });

  const css = document.createElement('style');
  css.textContent = `
    .w-awake { position: relative; }
    .w-awake.aw-on { color: var(--accent); }
    .aw-dot { display: none; position: absolute; bottom: 5px; left: 50%; width: 4px; height: 4px; margin-left: -2px; border-radius: 50%; background: var(--accent); }
    .w-awake.aw-on .aw-dot { display: block; }
    .aw-state { display: flex; align-items: center; gap: 14px; padding: 14px; margin: 4px 10px 6px; background: var(--row); border-radius: 14px; }
    .aw-ico { width: 52px; height: 52px; border-radius: 14px; display: grid; place-items: center; background: var(--hover); color: var(--fg2); flex: none; transition: background .2s, color .2s; }
    .aw-state.on .aw-ico { background: var(--accent); color: var(--accent-fg); }
    .aw-state b { display: block; font-size: 15px; } .aw-state span.small { display: block; margin-top: 2px; }
    .aw-chips { padding: 0 2px 4px; }
    .aw-actions { display: flex; margin: 0 10px 12px; } .aw-actions .btn { flex: 1; }
  `;
  document.head.appendChild(css);
})();
