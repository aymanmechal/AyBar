// Passage à AyBar 2 (Windows) : une bulle bien visible, puis un guide en trois étapes dessiné dans le panneau Réglages,
// comme l'accueil (mêmes styles : styles/welcome.css). Le téléchargement et la bascule sont dans main/app/passage.js.
(() => {
  const K = AY._;
  const { esc } = K;
  const DAY = 86400e3;
  let st = { on: false, step: '', error: '' };
  let toastId = '', asked = false;

  // v2Later : 0 = à proposer, date = plus tard, -1 = ne plus proposer (le bouton reste dans À propos)
  const due = () => st.on && !AY.secondary && !!K.config && K.config.welcomed && K.config.v2Later >= 0 && K.config.v2Later <= Date.now();
  const open = () => {
    const m = document.querySelector('.w-settings');
    if (!m) return;
    if (toastId) { AY.toast.close(toastId); toastId = ''; }
    if (AY.openPanelId === 'settings') AY.closePanel();
    asked = true;
    AY.togglePanel('settings', m, true);
  };
  function offer() {
    if (!due() || toastId) return;
    if (AY.asleep) { const off = AY.bus.on('asleep', (v) => { if (!v) { off(); setTimeout(offer, 3000); } }); return; } // jeu ou vidéo : au retour
    toastId = AY.toast({ title: 'AyBar 2 est là', body: 'Bien plus légère. On y passe ensemble ?', img: '../../assets/logo.svg', keep: true, cls: 'ay-v2-toast', buttons: [
      { label: 'Plus tard', run: () => { toastId = ''; window.ay.setConfig({ v2Later: Date.now() + 3 * DAY }); } },
      { label: 'Découvrir', primary: true, run: open }] });
  }
  window.ay.v2State().then((s) => { st = s; setTimeout(offer, 6000); }).catch(() => {});

  const item = (icon, name, text) => `<li>${Icons.get(icon, 18)}<div><b>${name}</b><small>${text}</small></div></li>`;
  const WORK = [['download', 'Télécharger AyBar 2', '2,3 Mo, depuis GitHub'], ['install', 'L\'installer', 'Sans droits administrateur'], ['switch', 'Lui laisser la place', 'AyBar 1 se ferme, AyBar 2 s\'ouvre avec son accueil']];
  const STEPS = ['Découvrir', 'Avant de partir', 'Passer'];
  const bodies = [
    () => `<h2 tabindex="-1">AyBar 2, en plus léger</h2><p>La même idée, réécrite de zéro. Elle est encore en alpha : il reste des bugs, et tu peux revenir ici quand tu veux.</p>
      <ul class="pas-l">${item('cpu', 'Environ 4 fois moins de mémoire', '2,3 Mo à télécharger, presque rien au repos')}
      ${item('music', 'Musique, minuteur et tâches dans la barre', 'Pause, morceau suivant, tâche à cocher : sans rien ouvrir')}
      ${item('note', 'Un pense-bête en un clic', 'Tu écris, c\'est gardé')}
      ${item('speaker', 'Le volume de chaque app en un clic', 'Et le volume général à la molette')}</ul>`,
    () => `<h2 tabindex="-1">Ce qui te suit</h2><p>AyBar 2 lit tes réglages à son premier lancement. Ceux d'AyBar 1 ne changent pas.</p>
      <ul class="pas-l">${item('check', 'Repris tout seul', 'Apps, dossiers, raccourcis, notes, tâches, réveils, équipes de foot, comptes Claude, temps d\'écran')}
      ${item('link', 'À relier une fois', 'iCloud et le vocal Discord : leurs mots de passe ne sont pas copiés')}
      ${item('x', 'Pas dans AyBar 2', 'Les autres styles, les modes Dev et Jeu, WhatsApp intégré, les limites de ChatGPT, Gemini et Cursor')}</ul>`,
    () => {
      const at = WORK.findIndex((w) => w[0] === st.step);
      return `<h2 tabindex="-1">On y va ?</h2><p>AyBar s'occupe de tout, en moins d'une minute. Ta barre disparaît quelques secondes, c'est normal.</p>
        <ol class="pas-w">${WORK.map(([, name, text], i) => `<li class="${i < at ? 'done' : i === at ? 'on' : ''}"${i === at ? ' aria-current="step"' : ''}><b>${i < at ? Icons.get('check', 14) : i + 1}</b><div>${name}<small>${text}</small></div></li>`).join('')}</ol>
        <p class="pas-back"><b>Pour revenir à AyBar 1</b> : clic droit sur la barre d'AyBar 2, « Quitter AyBar », puis relance AyBar depuis le menu Démarrer.</p>
        ${st.step || K.config.v2Later < 0 ? '' : '<button class="wel-link" data-pas="never">Ne plus me le proposer</button>'}`;
    },
  ];
  // p : le panneau (vidé) ; close() ferme le guide. Renvoie { off }.
  function passageView(p, { close }) {
    const root = document.createElement('div');
    root.className = 'wel pas';
    root.setAttribute('role', 'dialog');
    p.replaceChildren(root);
    let step = st.step ? 2 : 0;
    function draw(dir = 0) {
      const busy = !!st.step, had = root.contains(document.activeElement) && document.activeElement.dataset.pas;
      root.setAttribute('aria-label', `Passer à AyBar 2, étape ${step + 1} sur 3`);
      root.innerHTML = `<div class="wel-top">${Icons.aybar(24)}
          <ol class="wel-prog">${STEPS.map((s, i) => `<li${i === step ? ' class="on" aria-current="step"' : i < step ? ' class="done"' : ''}><b>${i + 1}</b>${s}</li>`).join('')}</ol>
          ${busy ? '' : '<button class="btn small wel-skip" data-pas="later" title="Fermer (Échap). Le guide reste dans Réglages, À propos.">Plus tard</button>'}</div>
        <div class="wel-body${dir ? (dir > 0 ? ' in-next' : ' in-back') : ''}">${bodies[step]()}</div>
        <div class="wel-foot">${step && !busy ? '<button class="btn" data-pas="back">Retour</button>' : '<span></span>'}
          <small class="wel-st" role="status">${esc(step === 2 ? st.error : '')}</small>
          <button class="btn primary" data-pas="next"${busy ? ' disabled' : ''}>${step < 2 ? 'Continuer' : busy ? 'Passage en cours…' : st.error ? 'Réessayer' : 'Passer à AyBar 2'}</button></div>`;
      if (dir) p.scrollTop = 0;
      const again = !dir && had && root.querySelector(`[data-pas="${had}"]:not([disabled])`);
      if (again) again.focus(); else root.querySelector('h2').focus({ preventScroll: true });
    }
    root.addEventListener('click', (e) => {
      const b = e.target.closest('[data-pas]');
      if (!b) return;
      const act = b.dataset.pas;
      if (act === 'next' && step < 2) { step++; draw(1); }
      else if (act === 'next') window.ay.v2Go();
      else if (act === 'back') { step--; draw(-1); }
      else {
        window.ay.setConfig({ v2Later: act === 'never' ? -1 : K.config.v2Later < 0 ? -1 : Date.now() + 3 * DAY });
        close();
      }
    });
    const off = window.ay.onV2((s) => { st = s; if (s.step || s.error) step = 2; draw(); });
    draw();
    return { off };
  }
  // asked : les Réglages s'ouvrent sur le guide (lu une fois)
  AY.passage = { open, due, get on() { return st.on; }, take: () => { const a = asked; asked = false; return a; } };
  Object.assign(AY, { passageView });
})();
