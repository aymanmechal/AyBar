// Extraits épinglés : textes que l'on colle souvent (adresse, IBAN, signature, commande…).
// Un clic les copie ; l'historique de Windows (Win+V) reste à un clic. Gardés dans le stockage local (sauvegarde comprise).
(() => {
  const { esc } = AY;
  Icons.add({
    clipList: '<rect width="8" height="4" x="8" y="2" rx="1" ry="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="M12 11h4"/><path d="M12 16h4"/><path d="M8 11h.01"/><path d="M8 16h.01"/>',
    clipPaste: '<path d="M11 14h10"/><path d="M16 4h2a2 2 0 0 1 2 2v1.344"/><path d="m17 18 4-4-4-4"/><path d="M8 4H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 1.793-1.113"/><rect x="8" y="2" width="8" height="4" rx="1"/>',
  });
  AY._.WICON.snippets = ['clipList'];
  const MAX = 30, MAX_LEN = 5000;
  const all = () => AY.store.get('snippets', []);
  const save = (l) => AY.store.set('snippets', l.slice(0, MAX));
  // un texte déjà épinglé remonte en tête au lieu d'être doublé
  const add = (text) => { const t = text.slice(0, MAX_LEN); save([{ id: AY.uid(), text: t }, ...all().filter((x) => x.text !== t)]); };

  AY.register({
    id: 'snippets', name: 'Extraits épinglés', category: 'Productivité', panelWidth: 340,
    render(el, ctx) {
      el.innerHTML = Icons.get('clipList', 17);
      const draw = () => { const n = all().length; el.dataset.tip = n ? `Extraits épinglés · ${n} · clic pour copier` : 'Extraits épinglés'; };
      draw();
      return ctx.bus.on('store:snippets', draw);
    },
    panel(p, ctx) {
      p.innerHTML = ctx.ui.head(Icons.get('clipList', 16), 'Extraits', '', `<button class="icon-btn" data-hist data-win title="Historique du presse-papiers (Win+V)">${Icons.get('clipboard', 15)}</button>`)
        + `<form class="sn-add"><input class="input" name="text" maxlength="${MAX_LEN}" placeholder="Nouvel extrait…" autocomplete="off">
            <button class="btn primary" title="Ajouter">${Icons.get('plus', 14)}</button></form>
          <div class="sn-tools"><button class="btn small" data-paste>${Icons.get('clipPaste', 13)} Épingler le presse-papiers</button><span class="muted small sn-msg"></span></div>
          <div class="sn-list"></div>`;
      const form = p.querySelector('.sn-add'), list = p.querySelector('.sn-list'), msg = p.querySelector('.sn-msg');
      const say = (t) => { msg.textContent = t; clearTimeout(say.t); say.t = setTimeout(() => (msg.textContent = ''), 2500); };
      p.querySelector('[data-hist]').onclick = () => { ctx.closePanel(); window.ay.clipboard(); };
      form.onsubmit = (e) => { e.preventDefault(); const t = form.text.value.trim(); if (!t) return; add(t); form.reset(); };
      p.querySelector('[data-paste]').onclick = async () => {
        const t = (await window.ay.clipRead().catch(() => '')).trim();
        if (!t) { say('Pas de texte dans le presse-papiers'); return; }
        add(t); say('Épinglé');
      };
      const draw = () => {
        const l = all();
        list.innerHTML = l.length ? l.map((x) => `<div class="sn" data-id="${x.id}">
            <button class="sn-t" title="Copier">${esc(x.text)}</button>
            <button class="icon-btn sn-del" title="Retirer">${Icons.get('trash', 13)}</button></div>`).join('')
          : `<div class="sn-empty">${Icons.get('clipList', 26)}<span>Épingle ici les textes que tu colles souvent : adresse, IBAN, signature…</span></div>`;
        list.querySelectorAll('.sn').forEach((row) => {
          const x = l.find((s) => s.id === row.dataset.id);
          row.querySelector('.sn-t').onclick = async () => {
            await window.ay.clipWrite(x.text);
            row.classList.add('copied'); say('Copié · Ctrl+V pour coller');
            setTimeout(() => ctx.closePanel(), 600);
          };
          row.querySelector('.sn-del').onclick = () => {
            const before = all();
            save(before.filter((s) => s.id !== x.id));
            AY.undo(p, 'Extrait retiré', () => save(AY.undo.reinsert(all(), before, new Set([x.id]))));
          };
        });
      };
      draw();
      setTimeout(() => form.text.focus(), 60);
      return ctx.bus.on('store:snippets', draw);
    },
  });

  const css = document.createElement('style');
  css.textContent = `
    .sn-add { display: flex; gap: 6px; margin: 2px 10px 6px; } .sn-add .btn { flex: none; display: grid; place-items: center; padding: 0 11px; }
    .sn-tools { display: flex; align-items: center; gap: 8px; margin: 0 10px 8px; } .sn-tools .btn { display: inline-flex; align-items: center; gap: 6px; }
    .sn-list { display: flex; flex-direction: column; gap: 4px; margin: 0 10px 10px; max-height: 320px; overflow-y: auto; }
    .sn { display: flex; align-items: center; gap: 4px; padding: 2px 4px 2px 2px; background: var(--row); border-radius: 11px; transition: background .15s; }
    .sn:hover { background: var(--hover); }
    .sn-t { flex: 1; min-width: 0; text-align: left; padding: 8px 8px; font-size: 12.5px; line-height: 1.35; white-space: pre-wrap; word-break: break-word;
      display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; border-radius: 9px; }
    .sn.copied { background: color-mix(in srgb, var(--accent) 22%, var(--row)); }
    .sn-del { opacity: 0; transition: opacity .15s; } .sn:hover .sn-del, .sn:focus-within .sn-del { opacity: 1; }
    .sn-empty { display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 16px 18px 12px; color: var(--fg2); text-align: center; font-size: 12px; }
  `;
  document.head.appendChild(css);
})();
