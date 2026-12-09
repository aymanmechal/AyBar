// Widget Apps : renommer une app (dock ou dossier). Le nom choisi vaut partout où l'app apparaît :
// config.appNames, clé = celle qui relie l'app à ses fenêtres (exe en minuscules ou « aumid:… »)
(() => {
  // s : { key, def (nom d'origine), icon, back (retour au dossier, ou rien), done() }
  AY.appRenamePanel = (p, ctx, s) => {
    const custom = (ctx.config.appNames || {})[s.key] || '';
    const icon = s.icon ? `<img src="${s.icon}" draggable="false">` : Icons.get('edit', 16);
    const back = s.back ? `<button class="icon-btn ar-back" title="Retour au dossier">${Icons.get('chevL', 16)}</button>` : '';
    p.innerHTML = `<div class="ph">${back}<span class="ph-ico ar-ic">${icon}</span><span class="ph-title">Renommer</span><span class="ph-act"><button class="icon-btn" data-close title="Fermer">${Icons.get('x', 16)}</button></span></div>
      <form class="ar-form"><input class="ar-name" value="${ctx.esc(custom || s.def)}" maxlength="40" spellcheck="false" aria-label="Nom de l'app"><button class="btn small primary" type="submit">Enregistrer</button></form>
      <div class="pf"><span class="ellipsis">Nom d'origine : ${ctx.esc(s.def)}</span>${custom ? '<button class="btn small" data-reset>Remettre</button>' : ''}</div>`;
    const input = p.querySelector('.ar-name');
    const save = (v) => {
      const names = { ...(ctx.config.appNames || {}) };
      v = v.trim();
      if (!v || v === s.def) delete names[s.key]; else names[s.key] = v;
      window.ay.setConfig({ appNames: names });
      s.done();
    };
    p.querySelector('.ar-form').onsubmit = (e) => { e.preventDefault(); save(input.value); };
    input.onkeydown = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); s.done(); } };
    const reset = p.querySelector('[data-reset]');
    if (reset) reset.onclick = () => save('');
    if (s.back) p.querySelector('.ar-back').onclick = s.done;
    setTimeout(() => { input.focus(); input.select(); }, 60);
  };

  const css = document.createElement('style');
  css.textContent = `
    .ar-ic img { width: 18px; height: 18px; object-fit: contain; }
    .ar-form { display: flex; gap: 8px; padding: 4px 14px 12px; }
    .ar-name { flex: 1; min-width: 0; font: inherit; font-size: 14px; color: var(--fg); background: var(--row); border: 0; outline: none; padding: 7px 10px; border-radius: 9px; }
    .ar-name:focus { box-shadow: inset 0 0 0 1.5px var(--accent); }
  `;
  document.head.appendChild(css);
})();
