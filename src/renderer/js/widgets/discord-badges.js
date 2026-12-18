// Pastilles de la tuile Discord : lesquelles montrer, leurs couleurs, leur taille. Réglées dans la section
// « Pastilles » du panneau Discord et gardées sur ce PC (store « discord.badges »). Lu par discord.js.
(() => {
  const KEY = 'discord.badges';
  const DEF = { mentions: true, number: true, unread: false, voice: true, guess: true, notif: '#f23f43', vocal: '#23a55a', size: 'm' };
  const SWATCHES = ['#f23f43', '#ff6b45', '#f0b232', '#23a55a', '#00a8fc', '#5865f2', '#eb459e', '#ffffff'];
  const get = () => ({ ...DEF, ...AY.store.get(KEY, {}) });
  const set = (o) => AY.store.set(KEY, { ...get(), ...o }); // discord.js redessine sur « store:discord.badges »
  // texte posé sur la pastille : blanc s'il ressort assez, sinon encre (jamais de blanc sur le corail)
  const lum = (hex) => {
    const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  };
  const ink = (hex) => (1.05 / (lum(hex) + 0.05) >= 3 ? '#fff' : '#1a1410');
  function style(el) {
    const s = get();
    el.style.setProperty('--dcn', s.notif); el.style.setProperty('--dcn-t', ink(s.notif));
    el.style.setProperty('--dcv', s.vocal); el.style.setProperty('--dcv-t', ink(s.vocal));
    el.dataset.dcSize = s.size;
  }

  const dot = (c) => `<i class="dcb-dot" style="background:${c}"></i>`;
  const legend = (s) => {
    const pts = [s.mentions && !s.number && 'mentions et messages privés', s.unread && (s.mentions ? 'le reste de tes serveurs' : 'messages de tes serveurs')].filter(Boolean);
    return [
      s.mentions && s.number && `${dot(s.notif)}chiffre : mentions et messages privés`,
      pts.length && `${dot(s.notif)}point : ${pts.join(', ')}`,
      s.voice && `${dot(s.vocal)}en vocal`,
    ].filter(Boolean).join(' · ') || 'Aucune pastille sur la tuile';
  };
  const sw = (k, s, off) => `<button class="switch ${s[k] ? 'on' : ''}" data-bk="${k}" role="switch" aria-checked="${!!s[k]}"${off ? ' disabled' : ''}></button>`;
  const colors = (k, s) => `<div class="dcb-sw">${SWATCHES.map((c) => `<button data-col="${k}" data-c="${c}" class="${c === s[k] ? 'on' : ''}" style="--c:${c}" aria-label="${c}"></button>`).join('')}
      <label class="dcb-pick ${SWATCHES.includes(s[k]) ? '' : 'on'}" style="--c:${s[k]}" title="Autre couleur">${Icons.get('drop', 12)}<input type="color" data-pick="${k}" value="${s[k]}"></label></div>`;
  const form = (s) => {
    const { row } = AY.ui;
    return row('Mentions et messages privés', sw('mentions', s))
      + row('Avec le chiffre', sw('number', s, !s.mentions), 'Sinon un point seul')
      + row('Messages sans mention', sw('unread', s), 'Un point pour le reste de tes serveurs')
      + row('En vocal', sw('voice', s))
      + row('Deviner l\'appel au son', sw('guess', s, !s.voice), 'Sans connexion vocale : son continu depuis 15 s')
      + `<div class="dcb-col"><span>Couleur des messages</span>${colors('notif', s)}</div>`
      + `<div class="dcb-col"><span>Couleur du vocal</span>${colors('vocal', s)}</div>`
      + row('Taille', `<div class="seg dcb-seg">${[['s', 'Petite'], ['m', 'Normale'], ['l', 'Grande']].map(([k, l]) => `<button data-size="${k}" class="${s.size === k ? 'on' : ''}">${l}</button>`).join('')}</div>`)
      + '<div class="dcb-end"><button class="dc-link" data-b="reset">Remettre par défaut</button></div>';
  };

  function mount(box) {
    let open = false;
    const draw = () => {
      const s = get();
      box.innerHTML = `<div class="dcb-head"><p class="dcb-leg">${legend(s)}</p><button class="btn small" data-b="open" aria-expanded="${open}">${open ? 'Fermer' : 'Régler'}</button></div>`
        + (open ? `<div class="dcb-form">${form(s)}</div>` : '');
    };
    box.onclick = (e) => {
      const b = e.target.closest('button');
      if (!b || b.disabled) return;
      if (b.dataset.b === 'open') open = !open;
      else if (b.dataset.b === 'reset') AY.store.set(KEY, {});
      else if (b.dataset.bk) set({ [b.dataset.bk]: !get()[b.dataset.bk] });
      else if (b.dataset.col) set({ [b.dataset.col]: b.dataset.c });
      else if (b.dataset.size) set({ size: b.dataset.size });
      else return;
      draw();
    };
    // nuancier ouvert : on ne reconstruit pas la section (le sélecteur se fermerait), la tuile suit en direct
    box.oninput = (e) => {
      const k = e.target.dataset.pick;
      if (!k) return;
      set({ [k]: e.target.value });
      const pick = e.target.closest('.dcb-pick');
      pick.style.setProperty('--c', e.target.value); pick.classList.add('on');
      box.querySelectorAll(`[data-col="${k}"]`).forEach((x) => x.classList.remove('on'));
      box.querySelector('.dcb-leg').innerHTML = legend(get());
    };
    box.onchange = (e) => { if (e.target.dataset.pick) draw(); };
    draw();
  }

  AY.discordBadges = { get, style, mount };

  const css = document.createElement('style');
  css.textContent = `
    .dcb-head { display: flex; align-items: center; gap: 10px; padding: 0 12px 0 24px; }
    .dcb-leg { flex: 1; margin: 0; font-size: 11.5px; color: var(--fg2); line-height: 1.6; }
    .dcb-dot { display: inline-block; width: 8px; height: 8px; border-radius: 50%; margin-right: 5px; vertical-align: 0; box-shadow: inset 0 0 0 1px rgba(0,0,0,.15); }
    .dcb-form { margin-top: 6px; }
    .dcb-form .switch[disabled] { opacity: .4; }
    .dcb-col { display: flex; flex-direction: column; gap: 6px; padding: 8px 24px; font-size: 12.5px; }
    .dcb-sw { display: flex; flex-wrap: wrap; gap: 7px; align-items: center; }
    .dcb-sw button, .dcb-pick { position: relative; width: 22px; height: 22px; border-radius: 50%; background: var(--c); box-shadow: inset 0 0 0 1px rgba(0,0,0,.18); }
    .dcb-sw .on { box-shadow: 0 0 0 2px var(--panel), 0 0 0 4px var(--fg); }
    .dcb-pick { display: grid; place-items: center; overflow: hidden; color: var(--fg); background: conic-gradient(#f23f43, #f0b232, #23a55a, #00a8fc, #5865f2, #eb459e, #f23f43); }
    .dcb-pick.on { background: var(--c); }
    .dcb-pick input { position: absolute; inset: 0; opacity: 0; cursor: pointer; }
    .dcb-end { padding: 4px 24px 8px; }
  `;
  document.head.appendChild(css);
})();
