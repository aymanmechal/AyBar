// Réglages → Idées et bugs : proposer une idée ou signaler un bug à Ayman. Le texte part dans un ticket GitHub
// pré-rempli (src/main/app/feedback.js) que la personne relit et valide ; un bug peut emporter les infos techniques.
(() => {
  const FORMS = {
    idea: { sec: 'Proposer une idée', ph: 'Ce que tu aimerais voir dans AyBar : un widget, un réglage, un changement…' },
    bug: { sec: 'Signaler un bug', ph: 'Ce que tu faisais, ce qui s\'est passé, ce que tu attendais' },
  };
  // gardés quand le panneau se redessine : brouillons, infos techniques jointes, aperçu ouvert, dernier résultat [type, texte, échec]
  const draft = { idea: '', bug: '' };
  let tech = true, shown = '', msg = null;

  const form = (ui, kind) => {
    const f = FORMS[kind], st = msg && msg[0] === kind ? msg : null;
    return `<div class="li fb-form"><textarea class="input" data-fb="${kind}" rows="4" maxlength="3000" spellcheck="true" placeholder="${f.ph}" aria-label="${f.sec}">${AY.esc(draft[kind])}</textarea></div>` +
      (kind !== 'bug' ? '' : ui.row('Joindre les infos techniques', `<button class="switch ${tech ? 'on' : ''}" data-fb-tech role="switch" aria-checked="${tech}"></button>`,
        'Version, système, écrans et dernières erreurs du journal. Ni nom, ni dossier perso, ni fenêtres ouvertes')) +
      `<div class="li fb-act"><button class="btn small" data-fb-see="${kind}">${shown === kind ? 'Masquer l\'aperçu' : 'Voir ce qui sera envoyé'}</button>
        <button class="btn small primary" data-fb-send="${kind}" ${draft[kind].trim() ? '' : 'disabled'}>Envoyer sur GitHub</button></div>` +
      `<div class="fb-more" data-fb-more="${kind}"><pre class="fb-pre" ${shown === kind ? '' : 'hidden'}></pre>
        <small class="fb-st" style="color:${st && st[2] ? 'var(--bad)' : 'var(--fg2)'}">${st ? AY.esc(st[1]) : ''}</small></div>`;
  };

  // home : adresse du dépôt GitHub (package.json), pour la liste des tickets déjà envoyés
  const sections = (ui, home) => ui.sec(FORMS.idea.sec, form(ui, 'idea'), 'par GitHub') + ui.sec(FORMS.bug.sec, form(ui, 'bug'), 'par GitHub') +
    ui.sec('Suivre les envois', ui.row('Comment ça part', '', 'GitHub s\'ouvre dans ton navigateur avec ton texte déjà rempli : tu relis, puis tu valides. Il faut un compte GitHub (gratuit)') +
      (home ? `<div class="li click" tabindex="0" role="button" data-url="${AY.esc(home + '/issues')}"><span class="li-l" style="flex:1">Idées et bugs déjà envoyés<small>Sur GitHub : où en est chaque demande, et les réponses</small></span>${Icons.get('external', 14)}</div>` : ''));

  function wire(p) {
    const more = (kind) => p.querySelector(`[data-fb-more="${kind}"]`);
    const status = (kind, text, bad) => {
      msg = [kind, text, bad];
      const n = more(kind).querySelector('.fb-st'); n.textContent = text; n.style.color = bad ? 'var(--bad)' : 'var(--fg2)';
    };
    const preview = async (kind) => {
      const pre = more(kind).querySelector('.fb-pre');
      pre.hidden = shown !== kind;
      if (pre.hidden) return;
      const r = await window.ay.feedbackPreview({ kind, text: draft[kind], tech }).catch(() => null);
      if (pre.isConnected && r) pre.textContent = `${r.title}\n\n${r.body}`;
    };
    let wait = 0;
    p.querySelectorAll('[data-fb]').forEach((t) => (t.oninput = () => {
      const kind = t.dataset.fb;
      draft[kind] = t.value;
      if (msg && msg[0] === kind && msg[1]) status(kind, '', false);
      p.querySelector(`[data-fb-send="${kind}"]`).disabled = !t.value.trim();
      clearTimeout(wait); wait = setTimeout(() => preview(kind), 600); // l'aperçu suit sans relire le journal à chaque touche
    }));
    const sw = p.querySelector('[data-fb-tech]');
    sw.onclick = () => { tech = !tech; sw.classList.toggle('on', tech); sw.setAttribute('aria-checked', tech); preview('bug'); };
    p.querySelectorAll('[data-fb-see]').forEach((b) => (b.onclick = () => {
      const kind = b.dataset.fbSee;
      shown = shown === kind ? '' : kind;
      p.querySelectorAll('[data-fb-see]').forEach((x) => (x.textContent = shown === x.dataset.fbSee ? 'Masquer l\'aperçu' : 'Voir ce qui sera envoyé'));
      p.querySelectorAll('.fb-pre').forEach((x) => (x.hidden = true));
      preview(kind);
    }));
    p.querySelectorAll('[data-fb-send]').forEach((b) => (b.onclick = async () => {
      const kind = b.dataset.fbSend;
      b.disabled = true;
      const r = await window.ay.feedbackSend({ kind, text: draft[kind], tech }).catch((e) => ({ error: e.message }));
      if (!p.isConnected) return;
      if (r.error) { b.disabled = false; return status(kind, r.error, true); }
      draft[kind] = ''; p.querySelector(`[data-fb="${kind}"]`).value = '';
      shown = ''; more(kind).querySelector('.fb-pre').hidden = true;
      p.querySelector(`[data-fb-see="${kind}"]`).textContent = 'Voir ce qui sera envoyé';
      status(kind, 'GitHub s\'ouvre dans ton navigateur : relis, puis valide. Merci !', false);
    }));
  }

  AY.settingsFeedback = { sections, wire };

  const css = document.createElement('style');
  css.textContent = `
    .fb-form { padding: 10px 14px; }
    .fb-form textarea { width: 100%; }
    .fb-act { justify-content: flex-end; gap: 8px; min-height: 0; padding: 10px 14px; }
    .fb-more { padding: 0 18px; }
    .fb-pre { margin: 8px 0 0; max-height: 220px; overflow: auto; padding: 10px; border-radius: var(--r-sm); background: var(--row); color: var(--fg2);
      font: 11px/1.45 Consolas, monospace; white-space: pre-wrap; word-break: break-word; user-select: text; }
    .fb-pre[hidden] { display: none; }
    .fb-st { display: block; padding: 6px 0 2px; font-size: 11.5px; }
    .fb-st:empty { display: none; }
  `;
  document.head.appendChild(css);
})();
