// Apps au démarrage : tout ce qui se lance avec la session, mesuré (mémoire, processeur), à désactiver et réactiver.
// Les entrées nécessaires (Windows, pilotes, sécurité, anti-triche, AyBar) sont listées à part, sans interrupteur
// sauf en mode expert (deux clics). Utilisée par le panneau Processus actifs et par le widget Démarrage (widgets/extras.js).
// AY.startupView(boîte) -> fonction d'arrêt. Styles : styles/startup.css.
(() => {
  const { esc, fmt } = AY;
  const icons = new Map();
  let last = null; // dernier relevé : affiché tout de suite à la réouverture, puis remplacé
  const SOURCE = { run: 'Registre', folder: 'Dossier Démarrage', task: 'Tâche planifiée', service: 'Service', xdg: 'Autostart' };
  const secs = (s) => (s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')}`);

  function startupView(box) {
    let alive = true, retry = null, showNeed = false, busy = '', err = {}, sure = '';
    const expert = () => !!(AY.config && AY.config.startupExpert);
    const where = AY.win ? 'avec Windows' : 'avec ta session';

    const measure = (x) => {
      const m = x.impact;
      if (!m.n) return `<span class="su-m num" title="Pas lancée en ce moment"><small>arrêtée</small><i class="su-lv"><i></i><i></i><i></i></i></span>`;
      const tip = `${fmt.bytes(m.mem, 0)} de mémoire et ${secs(m.cpu)} de processeur depuis son lancement (${m.n} processus)`;
      return `<span class="su-m num" title="${esc(tip)}"><b>${fmt.bytes(m.mem, 0)}</b><i class="su-lv l${m.level}"><i></i><i></i><i></i></i></span>`;
    };
    const sub = (x) => {
      if (err[x.id]) return `<small class="ellipsis err">${esc(err[x.id])}</small>`;
      if (busy === x.id) return `<small class="ellipsis">${x.admin ? 'Windows demande l’autorisation administrateur…' : 'Changement en cours…'}</small>`;
      if (sure === x.id) return `<small class="ellipsis err">Clique encore pour la désactiver quand même</small>`;
      const who = x.company || x.desc;
      return `<small class="ellipsis">${esc([x.protect ? x.why : who, SOURCE[x.source], x.admin && !x.protect ? 'demande l’admin' : ''].filter(Boolean).join(' · '))}</small>`;
    };
    const row = (x, ctl) => `<div class="su-r${x.on ? '' : ' su-off'}" data-id="${esc(x.id)}">
        <span class="su-i">${icons.get(x.path) ? `<img src="${icons.get(x.path)}" alt="">` : Icons.get('power', 14)}</span>
        <span class="su-n"><b class="ellipsis" title="${esc(x.name + ' : ' + x.cmd)}">${esc(x.title)}</b>${sub(x)}</span>${measure(x)}${ctl}</div>`;
    const sw = (x) => `<button class="switch${x.on ? ' on' : ''}" role="switch" aria-checked="${x.on}" aria-label="${esc(x.name)}" data-set="${x.on ? 0 : 1}"${busy ? ' disabled' : ''}></button>`;

    const draw = () => {
      if (!alive || !last) return;
      const l = last.items;
      const on = l.filter((x) => !x.protect && x.on), off = l.filter((x) => !x.on), need = l.filter((x) => x.protect && x.on);
      const mem = on.reduce((s, x) => s + x.impact.mem, 0);
      box.innerHTML = `<p class="su-sum">${on.length
        ? `<b class="num">${on.length}</b> app${on.length > 1 ? 's' : ''} se lance${on.length > 1 ? 'nt' : ''} ${where} en plus de l’essentiel${mem ? `, <b class="num">${fmt.bytes(mem, 1)}</b> de mémoire en ce moment` : ''}.`
        : `Rien d’autre que l’essentiel ne se lance ${where}. Ton PC démarre déjà léger.`}</p>`
        + (on.length ? `<div class="su-h">Se lancent <span class="num">${on.length}</span></div>${on.map((x) => row(x, sw(x))).join('')}` : '')
        + (off.length ? `<div class="su-h">Désactivées <span class="num">${off.length}</span></div>${off.map((x) => row(x, `<button class="btn small" data-set="1"${busy ? ' disabled' : ''}>Réactiver</button>`)).join('')}` : '')
        + (need.length ? `<button class="su-more" data-more aria-expanded="${showNeed}">${showNeed ? 'Masquer' : 'Voir'} les ${need.length} nécessaires au PC</button>
          <div class="su-need"${showNeed ? '' : ' hidden'}>${need.map((x) => row(x, expert() ? sw(x) : `<span class="su-tag">${esc(x.label)}</span>`)).join('')}</div>` : '')
        + `<button class="su-expert" data-expert role="checkbox" aria-checked="${expert()}"><span class="check${expert() ? ' on' : ''}">${expert() ? Icons.get('check', 12) : ''}</span>
          Mode expert : pouvoir désactiver aussi les nécessaires</button>
        <p class="su-foot">Désactiver ne ferme pas l’app ouverte : ça compte au prochain démarrage. Rien n’est supprimé, tout se réactive ici.</p>`;
      box.querySelector('[data-more]')?.addEventListener('click', () => { showNeed = !showNeed; draw(); });
      box.querySelector('[data-expert]').onclick = () => {
        AY.config.startupExpert = !expert(); sure = '';
        window.ay.setConfig({ startupExpert: AY.config.startupExpert });
        draw();
      };
      box.querySelectorAll('[data-set]').forEach((b) => (b.onclick = () => toggle(b.closest('.su-r').dataset.id, b.dataset.set === '1')));
      for (const x of l) if (x.path && !icons.has(x.path)) {
        icons.set(x.path, '');
        window.ay.appIcon(x.path).then((u) => {
          if (!u || !alive) return;
          icons.set(x.path, u);
          const i = [...box.querySelectorAll('.su-r')].find((r) => r.dataset.id === x.id);
          if (i) i.querySelector('.su-i').innerHTML = `<img src="${u}" alt="">`;
        }).catch(() => {});
      }
    };

    async function toggle(id, on) {
      const x = last.items.find((i) => i.id === id);
      if (!x || busy) return;
      if (x.protect && !on && sure !== id) { sure = id; draw(); return; }
      sure = ''; busy = id; delete err[id]; draw();
      try { last = await window.ay.startupSet(id, on, expert()); } catch (e) {
        err[id] = String(e.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
      }
      busy = ''; draw();
    }

    async function load() {
      clearTimeout(retry);
      try { last = await window.ay.startupList(); } catch (e) {
        console.error('démarrage', e);
        if (!alive) return;
        if (!last) box.innerHTML = '<p class="su-msg">Lecture des apps au démarrage impossible pour le moment · nouvel essai dans 5 s</p>';
        retry = setTimeout(load, 5000);
        return;
      }
      err = {}; draw();
    }

    // squelette à la forme des lignes pendant la première lecture (registre, tâches, services : jusqu'à 2 s sous Windows)
    if (last) draw();
    else box.innerHTML = '<p class="su-sum">Lecture du registre, des tâches et des services…</p>' + '<div class="su-r su-sk"><span class="su-i"></span><span class="su-n"><b></b><small></small></span></div>'.repeat(5);
    load();
    return () => { alive = false; clearTimeout(retry); };
  }
  AY.startupView = startupView;
})();
