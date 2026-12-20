// Liste des apps les plus gourmandes (processeur, mémoire ou carte graphique) : icône, nom, barre, valeur, fin de tâche en deux clics.
// Utilisée par les panneaux Processeur / Mémoire / GPU (widgets/system.js) et Processus actifs (widgets/extras.js).
// AY.procList(boîte, { by: 'cpu' | 'mem' | 'gpu', max, every, empty(erreur) }) -> fonction d'arrêt. Styles : styles/proclist.css.
(() => {
  const { esc, fmt } = AY;
  const last = {}; // dernière liste lue par tri : affichée dès l'ouverture, puis remplacée par la mesure suivante
  const icons = new Map();
  function procList(box, { by = 'cpu', max = Infinity, every, empty }) {
    let alive = true, timer = null;
    const draw = (l, err) => {
      const top = l.slice(0, max);
      const val = (x) => (by === 'mem' ? x.mem : by === 'gpu' ? x.gpu : x.cpu);
      const pct = (v) => `${v.toFixed(v < 10 ? 1 : 0).replace('.', ',')}\u202f%`;
      const most = Math.max(1, ...top.map(val));
      box.innerHTML = top.map((x, i) => `<div class="x-pr" data-i="${i}"><span class="x-pi">${icons.get(x.path) ? `<img src="${icons.get(x.path)}">` : Icons.get('activity', 14)}</span>
          <span class="x-pn"><b class="ellipsis" title="${esc(x.name)}">${esc(x.title || x.name)}</b><span class="x-pb"><i style="width:${Math.min(100, (val(x) / most) * 100)}%"></i></span></span>
          <span class="x-pv num">${by === 'mem' ? `<b>${fmt.bytes(x.mem, 0)}</b><small>${x.cpu.toFixed(1).replace('.', ',')}\u202f%</small>` : `<b>${pct(val(x))}</b><small>${fmt.bytes(x.mem, 0)}</small>`}</span>
          <button class="icon-btn x-pk" title="Fin de tâche">${Icons.get('x', 14)}</button></div>`).join('') || empty(err);
      box.querySelectorAll('.x-pr').forEach((r) => {
        const x = top[+r.dataset.i];
        r.querySelector('.x-pk').onclick = async (e) => {
          const b = e.currentTarget;
          if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.classList.add('sure'); b.title = 'Cliquer encore pour forcer l\'arrêt'; return; }
          r.style.opacity = '.4'; await window.ay.killProcs(x.ids); load(true);
        };
      });
      for (const x of top) if (x.path && !icons.has(x.path)) {
        icons.set(x.path, '');
        window.ay.appIcon(x.path).then((u) => { if (u) { icons.set(x.path, u); const r = box.querySelector(`.x-pr[data-i="${top.indexOf(x)}"] .x-pi`); if (r) r.innerHTML = `<img src="${u}">`; } }).catch(() => {});
      }
    };
    // sous la souris, la liste ne bouge pas (sinon la confirmation de fin de tâche saute)
    const load = async (force) => {
      clearTimeout(timer);
      if (!force && box.matches(':hover')) { timer = setTimeout(load, every); return; }
      let l, err = null;
      try { l = await window.ay.topProcs(by); last[by] = l; } catch (e) { l = []; err = e; }
      if (!alive) return;
      draw(l, err);
      clearTimeout(timer);
      timer = setTimeout(load, every);
    };
    if (last[by]) draw(last[by]);
    load();
    return () => { alive = false; clearTimeout(timer); };
  }
  AY.procList = procList;
})();
