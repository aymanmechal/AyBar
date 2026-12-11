// Barres enregistrées (mode personnalisation) : la barre de cet écran est gardée sous un nom (« Jeu », « Travail »),
// remise en un clic sur n'importe quel écran, et partagée en petit fichier .aybar.
// Une barre contient seulement ce qui est propre à une barre : ses widgets, ceux en icône seule et le nombre de
// boutons Raccourcis posés dedans. Jamais de tâches, notes ni comptes.
(() => {
  const K = AY._;
  const { esc, SCREEN_KEY, widgetsOf, iconsOf } = K;
  const FORMAT = 1;                       // version du fichier .aybar
  const MULTI = new Set(['sep', 'space']); // peuvent apparaître plusieurs fois
  let naming = null;                       // 'new' ou id de la barre renommée
  let msg = null;                          // { text, bad } : dernier résultat montré sous la liste
  let busy = '';                           // 'import' ou id exporté : boîte de dialogue ouverte
  let shown = '';                          // liste affichée (pour ne redessiner que si elle change)

  const saved = () => (K.config && K.config.savedBars) || [];
  const setSaved = (l) => window.ay.setConfig({ savedBars: l });
  const tray = () => document.getElementById('edit-tray');
  const deckOf = (c) => {
    const own = (c.deckBarScreens || {})[SCREEN_KEY];
    return Math.min(4, Math.max(0, Number(SCREEN_KEY ? (own ?? c.deckBarSecondary) : c.deckBar) || 0));
  };
  const current = () => {
    const c = K.config, widgets = [...widgetsOf(c)];
    return { widgets, iconWidgets: iconsOf(c).filter((x) => widgets.includes(x)), deckBar: deckOf(c) };
  };
  // ne garde que les widgets connus de cette version (une seule fois chacun, réglages toujours là)
  function known(list) {
    const widgets = [], unknown = [];
    for (const id of list) {
      if (!K.registry.has(id)) { if (!unknown.includes(id)) unknown.push(id); } else if (MULTI.has(id) || !widgets.includes(id)) widgets.push(id);
    }
    if (widgets.length && !widgets.includes('settings')) widgets.push('settings');
    return { widgets, unknown };
  }
  // remplace la barre de CET écran (les autres écrans ne changent pas)
  function setBar(b) {
    const c = K.config;
    window.ay.setConfig(SCREEN_KEY
      ? { widgetsScreens: { ...c.widgetsScreens, [SCREEN_KEY]: b.widgets }, iconWidgetsScreens: { ...c.iconWidgetsScreens, [SCREEN_KEY]: b.iconWidgets }, deckBarScreens: { ...c.deckBarScreens, [SCREEN_KEY]: b.deckBar } }
      : { widgets: b.widgets, iconWidgets: b.iconWidgets, deckBar: b.deckBar });
  }
  const say = (text, bad = false) => { msg = { text, bad }; };

  function saveNew(title) {
    const l = saved(), same = l.find((b) => b.title.toLowerCase() === title.toLowerCase());
    if (same) {
      const before = l;
      setSaved(l.map((b) => (b === same ? { ...b, ...current(), created: Date.now() } : b)));
      AY.undo(tray(), `« ${same.title} » remplacée par cette barre`, () => setSaved(before));
      msg = null;
    } else {
      setSaved([...l, { id: AY.uid(), title, created: Date.now(), ...current() }]);
      say(`« ${title} » enregistrée. Elle se remet avec Appliquer, sur cet écran ou un autre.`);
    }
  }
  function apply(b) {
    const { widgets, unknown } = known(b.widgets);
    const before = current();
    setBar({ widgets, iconWidgets: b.iconWidgets.filter((x) => widgets.includes(x)), deckBar: b.deckBar });
    AY.undo(tray(), `Barre « ${b.title} » mise sur cet écran`, () => setBar(before));
    msg = unknown.length ? { text: `Ignorés, inconnus de cette version d'AyBar : ${unknown.join(', ')}.` } : null;
  }
  function remove(b) {
    const before = saved();
    setSaved(before.filter((x) => x.id !== b.id));
    AY.undo(tray(), `« ${b.title} » supprimée`, () => setSaved(AY.undo.reinsert(saved(), before, new Set([b.id]))));
    msg = null;
  }

  // Fichier .aybar : JSON lisible et versionné
  const barFile = (b) => JSON.stringify({ aybar: 'barre', version: FORMAT, title: b.title, created: new Date(b.created).toISOString().slice(0, 10),
    widgets: b.widgets, iconWidgets: b.iconWidgets, deckBar: b.deckBar }, null, 2) + '\n';
  // -> { bar, unknown } ou { error } ; fallbackTitle : nom du fichier, si le titre manque
  function parseBarFile(text, fallbackTitle = 'Barre importée') {
    let j;
    try { j = JSON.parse(text); } catch { return { error: 'Ce fichier ne se lit pas comme une barre AyBar (.aybar) : il est peut-être abîmé.' }; }
    if (j && j.aybar === 1 && j.config) return { error: 'C\'est une sauvegarde complète d\'AyBar : ouvre-la depuis Réglages, « Importer les données ».' };
    if (!j || j.aybar !== 'barre') return { error: 'Ce fichier n\'est pas une barre AyBar (.aybar).' };
    if (!(Number(j.version) <= FORMAT)) return { error: 'Cette barre vient d\'une version plus récente d\'AyBar. Mets AyBar à jour pour l\'importer.' };
    if (!Array.isArray(j.widgets)) return { error: 'Ce fichier ne contient pas de liste de widgets.' };
    const { widgets, unknown } = known(j.widgets.filter((x) => typeof x === 'string'));
    if (widgets.length <= 1) return { error: `Aucun widget de cette barre n'existe dans cette version d'AyBar${unknown.length ? ` (${unknown.join(', ')})` : ''}.` };
    const title = (typeof j.title === 'string' && j.title.trim() ? j.title : fallbackTitle).trim().slice(0, 40);
    const icons = Array.isArray(j.iconWidgets) ? j.iconWidgets.filter((x) => widgets.includes(x)) : [];
    return { bar: { title, widgets, iconWidgets: icons, deckBar: Math.min(4, Math.max(0, Math.round(Number(j.deckBar)) || 0)) }, unknown };
  }
  async function exportBar(b) {
    busy = b.id; msg = null; render();
    const r = await window.ay.exportBar(b.title, barFile(b)).catch((e) => ({ error: e.message }));
    busy = '';
    if (r && r.error) say(`Export impossible : ${r.error}. Essaie un autre dossier.`, true);
    else if (r) say(`« ${b.title} » exportée dans ${r.file}. Ce fichier s'ouvre avec « Importer une barre… » sur un autre PC.`);
    render();
  }
  async function importBar() {
    busy = 'import'; msg = null; render();
    const r = await window.ay.importBar().catch((e) => ({ error: e.message }));
    busy = '';
    if (r && r.error) say(r.error, true);
    else if (r) {
      const p = parseBarFile(r.text, r.file.replace(/\.[^.]*$/, ''));
      if (p.error) say(`${r.file} : ${p.error}`, true);
      else {
        const l = saved(), taken = (t) => l.some((b) => b.title.toLowerCase() === t.toLowerCase());
        let title = p.bar.title;
        for (let i = 2; taken(title); i++) title = `${p.bar.title.slice(0, 36)} (${i})`;
        setSaved([...l, { id: AY.uid(), created: Date.now(), ...p.bar, title }]);
        say(`« ${title} » importée : Appliquer la met sur cet écran.${p.unknown.length ? ` Ignorés, inconnus de cette version d'AyBar : ${p.unknown.join(', ')}.` : ''}`);
      }
    }
    render();
  }

  const plural = (n, one, many) => `${n} ${n > 1 ? many : one}`;
  function meta(b) {
    const n = b.widgets.filter((x) => !MULTI.has(x) && x !== 'settings').length;
    const parts = [plural(n, 'widget', 'widgets')];
    if (b.deckBar) parts.push(plural(b.deckBar, 'bouton Raccourcis', 'boutons Raccourcis'));
    parts.push(new Date(b.created).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }));
    return parts.join(' · ');
  }
  const nameForm = (value, label) => `<form class="eb-name"><input class="input" maxlength="40" value="${esc(value)}" placeholder="Nom court, ex. Jeu ou Travail" aria-label="${label}">
    <button class="btn small primary">Enregistrer</button><button type="button" class="btn small" data-b="cancel">Annuler</button></form>`;

  // ---------- Barre « plein écran » (écrans secondaires) ----------
  // Quand l'écran principal est en plein écran depuis plus de 3 s (jeu, film), cette barre est remplacée par une barre
  // enregistrée (base.js fsBarOf). « Modifier » la montre tout de suite : les widgets ajoutés ou retirés vont dans elle.
  const fsId = () => ((K.config && K.config.fsBarScreens) || {})[SCREEN_KEY] || '';
  const setFs = (id) => { const m = { ...(K.config.fsBarScreens || {}) }; if (id) m[SCREEN_KEY] = id; else delete m[SCREEN_KEY]; window.ay.setConfig({ fsBarScreens: m }); };
  function preview(on) {
    if (!!K.fsPreview === on) return;
    K.fsPreview = on;
    K.mountDock(); if (K.editing) K.renderTray();
    requestAnimationFrame(() => K.fitDock());
  }
  function newFsBar() {
    const l = saved();
    let title = 'Plein écran';
    for (let i = 2; l.some((b) => b.title.toLowerCase() === title.toLowerCase()); i++) title = `Plein écran (${i})`;
    const id = AY.uid();
    window.ay.setConfig({ savedBars: [...l, { id, title, created: Date.now(), ...current() }], fsBarScreens: { ...(K.config.fsBarScreens || {}), [SCREEN_KEY]: id } });
    K.fsPreview = true; // même contenu que la barre actuelle : rien à redessiner, les modifications iront dans la nouvelle barre
    say(`« ${title} » créée. Ajoute ou retire des widgets : ils vont dans cette barre, montrée quand l'écran principal est en plein écran.`);
  }
  function fsSection(l) {
    const id = fsId(), has = l.some((b) => b.id === id);
    return `<div class="eb-fs"><small>Écran principal en plein écran (jeu, film) depuis plus de 3 s : cette barre devient</small>
      <select class="input eb-fs-sel" aria-label="Barre quand l'écran principal est en plein écran"><option value="">Cette barre (rien ne change)</option>
        ${l.map((b) => `<option value="${esc(b.id)}"${b.id === id ? ' selected' : ''}>${esc(b.title)}</option>`).join('')}</select>
      ${has ? `<button class="btn small" data-b="fsedit">${K.fsPreview ? 'Revenir à la barre habituelle' : 'Modifier cette barre'}</button>`
        : '<button class="btn small" data-b="fsnew">Créer une barre plein écran</button>'}</div>`;
  }

  // contenu de la section (dans #edit-tray, redessinée seule)
  function render() {
    const box = document.querySelector('#edit-tray .et-bars'); if (!box) return;
    const l = saved(), cur = current().widgets.join(',');
    shown = JSON.stringify([l, fsId()]);
    const fa = document.activeElement, keep = fa && box.contains(fa) && fa.dataset.b ? [fa.dataset.b, (fa.closest('[data-id]') || {}).dataset?.id] : null;
    box.innerHTML = `<div class="eb-top"><small>Garde les widgets de cette barre sous un nom, pour la remettre en un clic ici ou sur un autre écran.</small>
        <button class="btn small primary" data-b="new"${naming === 'new' ? ' hidden' : ''}>Enregistrer cette barre…</button>
        <button class="btn small" data-b="import"${busy === 'import' ? ' disabled' : ''}>${busy === 'import' ? 'Choix du fichier…' : 'Importer une barre…'}</button></div>
      ${naming === 'new' ? nameForm('', 'Nom de la barre') : ''}
      ${l.length ? `<ul class="eb-list">${l.map((b) => `<li data-id="${esc(b.id)}">${naming === b.id ? nameForm(b.title, 'Nouveau nom') : `
        <span class="eb-t"><b class="ellipsis">${esc(b.title)}</b><small>${esc(meta(b))}${b.widgets.join(',') === cur ? ' · <em>sur cet écran</em>' : ''}</small></span>
        <button class="btn small" data-b="apply">Appliquer</button><button class="btn small" data-b="rename">Renommer</button>
        <button class="btn small" data-b="export"${busy === b.id ? ' disabled' : ''}>${busy === b.id ? 'Export…' : 'Exporter'}</button><button class="btn small danger" data-b="del">Supprimer</button>`}</li>`).join('')}</ul>`
        : naming === 'new' ? '' : '<p class="eb-empty">Aucune barre enregistrée pour l\'instant. Exemple : enregistre celle-ci sous « Travail », compose une barre « Jeu », puis passe de l\'une à l\'autre avec Appliquer.</p>'}
      ${msg ? `<p class="eb-msg${msg.bad ? ' bad' : ''}" role="${msg.bad ? 'alert' : 'status'}">${esc(msg.text)}</p>` : ''}
      ${SCREEN_KEY ? fsSection(l) : ''}`;
    const byId = (n) => l.find((b) => b.id === (n.closest('[data-id]') || {}).dataset?.id);
    box.querySelectorAll('[data-b]').forEach((n) => (n.onclick = () => {
      const b = byId(n), act = n.dataset.b;
      if (act === 'new') { naming = 'new'; msg = null; }
      else if (act === 'cancel') naming = null;
      else if (act === 'rename') { naming = b.id; msg = null; }
      else if (act === 'apply') apply(b);
      else if (act === 'del') remove(b);
      else if (act === 'export') return exportBar(b);
      else if (act === 'import') return importBar();
      else if (act === 'fsnew') newFsBar();
      else if (act === 'fsedit') { preview(!K.fsPreview); msg = null; }
      render();
    }));
    const sel = box.querySelector('.eb-fs-sel');
    if (sel) sel.onchange = () => { setFs(sel.value); if (!sel.value) preview(false); msg = null; };
    const form = box.querySelector('.eb-name');
    if (form) {
      const input = form.querySelector('input');
      form.onsubmit = (e) => {
        e.preventDefault();
        const t = input.value.trim();
        if (!t) { say('Donne un nom à la barre, par exemple « Jeu ».', true); render(); return; }
        if (naming === 'new') saveNew(t);
        else { setSaved(saved().map((b) => (b.id === naming ? { ...b, title: t } : b))); msg = null; }
        naming = null; render();
      };
      input.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); naming = null; render(); } });
      input.focus(); input.select();
    } else if (keep) {
      const n = box.querySelector(keep[1] ? `[data-id="${CSS.escape(keep[1])}"] [data-b="${keep[0]}"]` : `[data-b="${keep[0]}"]`) || box.querySelector('[data-b="new"]');
      if (n) n.focus();
    }
  }
  // la liste a changé ailleurs (autre écran, Annuler, import d'une sauvegarde) : redessinée
  AY.bus.on('config', (c) => { if (K.editing && JSON.stringify([c.savedBars || [], (c.fsBarScreens || {})[SCREEN_KEY] || '']) !== shown) render(); });
  const resetBars = () => { naming = null; msg = null; busy = ''; preview(false); };
  Object.assign(K, { renderBars: render, resetBars, barFile, parseBarFile });
})();
