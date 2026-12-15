// Test de débit : vue du panneau Réseau (AY.speedtestView). Lancé à la main, 15 s environ, annulable ;
// les 5 derniers résultats sont gardés (AY.store 'speedtests'). Aucune IP ni ville ni fournisseur n'est affiché :
// le processus principal ne lit que les chiffres (features/system/speedtest.js).
(() => {
  const { esc } = AY;
  const KEEP = 5;
  const history = () => AY.store.get('speedtests', []);
  // au-delà de 1000 Mb/s (fibre 2 Gb/s et plus), en Gb/s : 4 chiffres ne tiennent pas dans une case
  const mbps = (bps) => {
    const v = bps / 1e6;
    if (v >= 1000) return (v / 1000).toFixed(2).replace('.', ',') + '\u202fGb/s';
    return (v < 10 ? v.toFixed(1) : String(Math.round(v))).replace('.', ',') + '\u202fMb/s';
  };
  const ms = (v, d = 0) => v.toFixed(d).replace('.', ',') + '\u202fms';
  const when = (t) => {
    const d = new Date(t), today = new Date().toDateString() === d.toDateString();
    return (today ? 'Aujourd\'hui' : d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })) + ' ' + AY.fmt.time(d);
  };
  // une phrase pour qui ne lit pas les chiffres : le jeu en ligne (latence, gigue) et le stream (montant)
  function verdict(r) {
    const game = r.ping <= 30 && r.jitter <= 5 ? 'Latence basse : parfait pour jouer en ligne.'
      : r.ping <= 60 && r.jitter <= 15 ? 'Latence correcte pour jouer en ligne.' : 'Latence élevée : tu sentiras du retard en jeu.';
    const stream = r.up >= 10e6 ? 'Montant suffisant pour streamer en 1080p 60 i/s.'
      : r.up >= 6e6 ? 'Montant suffisant pour streamer en 720p.' : 'Montant trop faible pour streamer correctement.';
    return `${game} ${stream}`;
  }
  // résumé d'une ligne (ligne « Test de débit » du panneau Réseau)
  AY.speedtestSummary = () => {
    const r = history()[0];
    return r ? `${mbps(r.down)} desc. · ${mbps(r.up)} mont. · ${ms(r.ping)}` : 'Débit et latence en 15 s';
  };

  const PHASES = { ping: 'Mesure de la latence', down: 'Mesure du débit descendant', up: 'Mesure du débit montant' };
  const STEP = { ping: 0, down: 1, up: 2 }; // part de la barre : latence 1/10, descendant puis montant 9/20 chacun
  AY.speedtestView = (p, ctx, back) => {
    p.innerHTML = `<div class="ph"><button class="icon-btn" data-back title="Retour">${Icons.get('chevL', 17)}</button><span class="ph-title">Test de débit</span>
      <span class="ph-act"><button class="icon-btn" data-close title="Fermer">${Icons.get('x', 16)}</button></span></div>
      <div class="sp">
        <div class="sp-grid">
          <div class="sp-c" data-k="down"><span>Descendant</span><b class="num"></b></div><div class="sp-c" data-k="up"><span>Montant</span><b class="num"></b></div>
          <div class="sp-c" data-k="ping"><span>Latence</span><b class="num"></b></div><div class="sp-c" data-k="jitter"><span>Gigue</span><b class="num"></b></div>
        </div>
        <div class="sp-bar" hidden><i></i></div>
        <p class="sp-msg"></p>
        <button class="btn primary sp-go"></button>
        <div class="sp-hist"></div>
        <small class="sp-note">Serveur : Cloudflare. Speedtest.net choisit un serveur tout proche de ton fournisseur : il affiche souvent 5 à 15\u202f% de plus. Ni ton IP, ni ta ville, ni ton fournisseur ne sont affichés ou enregistrés.</small>
      </div>`;
    const q = (s) => p.querySelector(s), go = q('.sp-go'), msg = q('.sp-msg');
    let alive = true, run = null; // run : { phase, live: { ping, down, up } } pendant un test
    let shown = history()[0] || null, note = null; // note : { error } ou { cancelled }
    const cell = (k, v) => { const [n, u] = String(v).split('\u202f'); q(`[data-k="${k}"] b`).innerHTML = esc(n) + (u ? `<small>${esc(u)}</small>` : ''); };
    function draw() {
      const live = run ? run.live : {};
      const val = (k) => (run ? live[k] : shown && shown[k]);
      const v = { down: val('down'), up: val('up'), ping: val('ping'), jitter: val('jitter') };
      cell('down', v.down != null ? mbps(v.down) : '—'); cell('up', v.up != null ? mbps(v.up) : '—');
      cell('ping', v.ping != null ? ms(v.ping) : '—'); cell('jitter', v.jitter != null ? ms(v.jitter, 1) : '—');
      p.querySelectorAll('.sp-c').forEach((c) => c.classList.toggle('on', !!run && (c.dataset.k === run.phase || (run.phase === 'ping' && c.dataset.k === 'jitter'))));
      q('.sp-bar').hidden = !run;
      msg.classList.toggle('bad', !!(note && note.error));
      msg.textContent = run ? `${PHASES[run.phase]}…`
        : note && note.error ? note.error
          : note && note.cancelled ? 'Test arrêté. Rien n\'a été enregistré.'
            : shown ? verdict(shown)
              : 'Aucun test pour l\'instant. Il dure 15 s et peut télécharger plusieurs centaines de Mo sur la fibre : évite de le lancer en pleine partie.';
      go.textContent = run ? 'Arrêter le test' : note && note.error ? 'Relancer le test' : 'Lancer le test (15 s)';
      go.classList.toggle('primary', !run);
      const h = history();
      q('.sp-hist').innerHTML = h.length ? `<div class="sp-h">${h.length > 1 ? `${h.length} derniers tests` : 'Dernier test'}</div>
        <table><tr><th></th><th>Desc.</th><th>Mont.</th><th>Latence</th></tr>${h.map((r) => `<tr><td>${esc(when(r.at))}</td><td class="num">${mbps(r.down)}</td><td class="num">${mbps(r.up)}</td><td class="num">${ms(r.ping)}</td></tr>`).join('')}</table>` : '';
    }
    const off = window.ay.onSpeedtest(({ phase, value, part }) => {
      if (!run || !alive) return;
      run.phase = phase;
      if (phase === 'ping') run.live.ping = value; else run.live[phase] = value;
      q('.sp-bar i').style.width = `${(phase === 'ping' ? part * 0.1 : 0.1 + (STEP[phase] - 1 + part) * 0.45) * 100}%`;
      draw();
    });
    async function start() {
      run = { phase: 'ping', live: {} }; note = null;
      q('.sp-bar i').style.width = '0%';
      draw();
      const r = await window.ay.speedtest().catch(() => ({ error: 'Le test n\'a pas pu démarrer. Réessaie.' }));
      run = null;
      if (r.error || r.cancelled) note = r;
      else { shown = r; AY.store.set('speedtests', [r, ...history()].slice(0, KEEP)); }
      if (alive) draw();
    }
    go.onclick = () => { if (run) window.ay.speedtestCancel(); else start(); };
    q('[data-back]').onclick = back;
    draw();
    // panneau fermé ou retour : le test s'arrête (rien ne tourne sans qu'on le voie)
    return () => { alive = false; off(); if (run) window.ay.speedtestCancel(); };
  };

  const css = document.createElement('style');
  css.textContent = `
    .sp { display: flex; flex-direction: column; gap: 10px; padding: 2px 14px 12px; }
    .sp-grid { display: grid; grid-template-columns: 1fr 1fr; border-top: 1px solid var(--tile-line); }
    .sp-c { display: flex; flex-direction: column; gap: 2px; padding: 8px 10px 9px; border-bottom: 1px solid var(--tile-line); box-shadow: inset 3px 0 0 transparent; }
    .sp-c:nth-child(odd) { border-right: 1px solid var(--tile-line); }
    .sp-c.on { box-shadow: inset 3px 0 0 var(--accent); }
    .sp-c span { font-size: 10.5px; font-weight: 700; color: var(--fg2); text-transform: uppercase; letter-spacing: .06em; }
    .sp-c b { font-family: var(--font-num); font-size: 22px; font-weight: 650; font-variant-numeric: tabular-nums; white-space: nowrap; }
    .sp-c b small { margin-left: 4px; font-size: 13px; font-weight: 600; color: var(--fg2); }
    .sp-bar { height: 3px; background: var(--row); }
    .sp-bar i { display: block; height: 100%; width: 0; background: var(--accent); }
    .sp-msg { margin: 0; font-size: 12px; line-height: 1.4; color: var(--fg2); min-height: 34px; }
    .sp-msg.bad { color: var(--bad); }
    .sp-go { align-self: flex-start; }
    .sp-h { font-size: 10.5px; font-weight: 700; color: var(--fg2); text-transform: uppercase; letter-spacing: .06em; margin-bottom: 2px; }
    .sp-hist table { width: 100%; border-collapse: collapse; font-size: 11.5px; }
    .sp-hist th { text-align: right; font-weight: 600; color: var(--fg3); padding: 2px 0; }
    .sp-hist td { text-align: right; padding: 3px 0; border-top: 1px solid var(--tile-line); white-space: nowrap; }
    .sp-hist td:first-child { text-align: left; color: var(--fg2); }
    .sp-note { font-size: 11px; color: var(--fg3); line-height: 1.35; }
  `;
  document.head.appendChild(css);
})();
