// Bulles d'AyBar au-dessus du dock : rappels de l'agenda, alertes (Foot, Bouger), nouveautés, sonnerie du minuteur.
// AY.toast(t) demande la bulle ; le processus principal choisit le dock qui la montre (dock/toasts.js : écran choisi dans
// Réglages, ou un autre écran quand le principal est en plein écran). Un bouton cliqué revient au dock qui l'a demandée,
// qui exécute son action. Renvoie l'id de la bulle (AY.toast.close(id) la retire).
// t : { title, body, color, icon, img (image à la place de l'icône), keep (jamais poussée dehors par les suivantes),
//       cls, buttons: [{ label, primary, run }] } ; sans bouton : « Fermer ».
(() => {
  const K = AY._;
  const { esc } = K;
  const box = document.createElement('div');
  box.id = 'ag-toasts';
  box.className = 'interactive';
  document.body.appendChild(box);

  const mine = new Map(); // id -> boutons (avec leur action), bulles demandées par ce dock
  function toast(t) {
    const id = AY.uid();
    const buttons = t.buttons && t.buttons.length ? t.buttons : [{ label: 'Fermer', primary: true }];
    mine.set(id, buttons);
    window.ay.toastShow({ id, title: t.title, body: t.body || '', color: t.color || '#0a84ff', icon: t.icon || 'calendar', img: t.img || '',
      keep: !!t.keep, cls: t.cls || '', buttons: buttons.map((b) => ({ label: b.label, primary: !!b.primary })) });
    return id;
  }
  toast.close = (id) => { if (mine.delete(id)) window.ay.toastClose(id); };

  // bulle à montrer dans ce dock (demandée ici ou par un autre dock)
  window.ay.onToast((t) => {
    const n = document.createElement('div');
    n.className = 'ag-toast' + (t.cls ? ' ' + t.cls : '');
    n.dataset.tid = t.id;
    if (t.keep) n.dataset.keep = '1';
    n.innerHTML = `${t.img ? `<img class="k-tile" src="${esc(t.img)}" alt="">` : `<span class="k-tile" style="background:${esc(t.color)}">${Icons.get(t.icon, 16)}</span>`}
      <div class="ag-body"><b class="ellipsis">${esc(t.title)}</b><span class="ellipsis">${esc(t.body)}</span></div>
      <div class="ag-tact">${t.buttons.map((b, i) => `<button class="btn small${b.primary ? ' primary' : ''}" data-i="${i}">${esc(b.label)}</button>`).join('')}</div>`;
    n.onclick = (e) => {
      const b = e.target.closest('button[data-i]');
      if (!b) return;
      n.remove();
      K.updatePointer();
      window.ay.toastAct(t.id, +b.dataset.i, t.from);
    };
    box.appendChild(n);
    // trois bulles au plus : les plus anciennes partent (sauf une sonnerie en cours)
    const old = [...box.children].filter((x) => !x.dataset.keep);
    while (box.children.length > 3 && old.length) old.shift().remove();
    K.updatePointer();
  });
  window.ay.onToastAct(({ id, i }) => {
    const buttons = mine.get(id);
    if (!buttons) return;
    mine.delete(id);
    if (buttons[i] && buttons[i].run) buttons[i].run();
  });
  window.ay.onToastClose((id) => {
    const n = [...box.children].find((x) => x.dataset.tid === id);
    if (n) { n.remove(); K.updatePointer(); }
  });

  Object.assign(AY, { toast });
})();
