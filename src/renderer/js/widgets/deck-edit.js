// Raccourcis : éditeur d'un bouton (libellé, icône, couleur, une ou plusieurs actions), modèles prêts à l'emploi
// et icônes des boutons. Publie AY.deckEditor pour le widget (widgets/deck.js).
(() => {
  const { esc } = AY;
  // icônes proposées dans « Bibliothèque »
  const LIB = ['micoff', 'mic', 'headphones', 'vol2', 'volx', 'playFill', 'skip', 'dkPrev', 'dkRec', 'dkLive', 'dkCamera', 'dkCut', 'dkPad', 'dkKeys',
    'dkChat', 'dkMail', 'dkTerm', 'dkCode', 'dkCalc', 'dkHome', 'globe', 'folder', 'desktop', 'bolt', 'lock', 'moon', 'power', 'note'];
  // pastilles de couleur (vide : fond de la tuile)
  const COLORS = ['', '#ffcc00', '#ff453a', '#ff9f0a', '#30d158', '#0a84ff', '#5865f2', '#f2f0ea', '#141414'];
  const TYPES = [
    ['app', 'Ouvrir une app, un fichier ou un dossier'], ['url', 'Ouvrir un lien'], ['keys', 'Appuyer sur un raccourci clavier'],
    ['text', 'Taper un texte'], ['media', 'Multimédia'], ['aybar', 'Action AyBar'], ['cmd', 'Lancer une commande (avancé)'],
  ];
  const MEDIA = [['play', 'Lecture / pause'], ['next', 'Morceau suivant'], ['prev', 'Morceau précédent'], ['volUp', 'Volume +'], ['volDown', 'Volume −'], ['mute', 'Couper / remettre le son']];
  const AYBAR = [['mic', 'Couper / rétablir le micro'], ['sound', 'Couper / remettre le son'], ['discordsolo', 'Rien que Discord / tout remettre'],
    ...(AY.win ? [['boost', 'Boost (mode Jeu) marche / arrêt']] : []), ['desktop', 'Afficher le bureau'], ['cinema', 'Mode cinéma : voiler / rallumer'],
    ['awake', 'Garder éveillé marche / arrêt'], ['autohide', 'Masquer le dock marche / arrêt']];
  const TEMPLATES = [
    { label: 'Micro Discord', icon: 'lib:micoff', color: '#5865f2', steps: [{ type: 'keys', value: 'Ctrl+Maj+M' }],
      hint: 'Ctrl+Maj+M coupe ou rétablit ton micro dans Discord (raccourci de base). Tu l\'as changé ? Discord → Paramètres → Raccourcis.' },
    { label: 'OBS · enregistrer', icon: 'lib:dkRec', color: '#ff453a', steps: [{ type: 'keys', value: 'Ctrl+Alt+F9' }],
      hint: 'OBS n\'a aucun raccourci au départ. Dans OBS : Paramètres → Raccourcis clavier → « Démarrer l\'enregistrement », appuie sur Ctrl+Alt+F9.' },
    { label: 'Capture', icon: 'lib:dkCut', color: '', steps: [{ type: 'keys', value: 'Win+Maj+S' }],
      hint: 'Win+Maj+S ouvre l\'outil Capture de Windows : tu choisis la zone, l\'image part dans le presse-papiers.' },
    { label: 'Calculatrice', icon: 'lib:dkCalc', color: '', steps: [{ type: 'url', value: 'ms-calculator:' }] },
    { label: 'Rien que Discord', icon: 'lib:headphones', color: '#5865f2', steps: [{ type: 'aybar', value: 'discordsolo' }],
      hint: 'Coupe le son de toutes les apps sauf Discord (jeu, musique) pour entendre la conversation. Rappuie pour tout remettre. Donne-lui une touche du clavier pour le faire en jeu.' },
    { label: 'Couper mon micro', icon: 'lib:micoff', color: '#141414', steps: [{ type: 'aybar', value: 'mic' }],
      hint: 'Coupe le micro de Windows : plus aucune app ne t\'entend, Discord compris.' },
    { label: 'Lecture / pause', icon: 'lib:playFill', color: '', steps: [{ type: 'media', value: 'play' }] },
  ];
  const label = (list, v) => (list.find(([k]) => k === v) || [, ''])[1];
  // ce que fait une étape, en clair (modèles, infobulles)
  const say = (s) => (s.type === 'media' ? label(MEDIA, s.value) : s.type === 'aybar' ? label(AYBAR, s.value)
    : s.type === 'text' ? `« ${String(s.value).slice(0, 24)} »` : s.type === 'app' ? String(s.value).split(/[\\/]/).pop() : String(s.value || ''));
  const summary = (b) => (b.steps || []).map(say).filter(Boolean).join(' puis ');

  // ---------- Icône d'un bouton ----------
  const typeIcon = (s) => {
    if (!s) return 'deck';
    if (s.type === 'media') return { play: 'playFill', next: 'skip', prev: 'dkPrev', volUp: 'vol2', volDown: 'vol1', mute: 'volx' }[s.value] || 'playFill';
    if (s.type === 'aybar') return { mic: 'micoff', sound: 'volx', boost: 'bolt', desktop: 'desktop', discordsolo: 'headphones', cinema: 'monitorPlay', awake: 'coffee', autohide: 'deck' }[s.value] || 'deck';
    return { app: 'folder', url: 'globe', keys: 'dkKeys', text: 'dkText', cmd: 'dkTerm' }[s.type] || 'deck';
  };
  const appIcons = new Map();
  const appIcon = (p) => { if (!appIcons.has(p)) appIcons.set(p, window.ay.appIcon(p).catch(() => null)); return appIcons.get(p); };
  // HTML de l'icône ; « auto » d'une app : son icône, posée dès qu'elle arrive (sinon celle du type d'étape)
  function iconHtml(b, size) {
    const ic = b.icon || '';
    if (ic.startsWith('data:image/')) return `<img class="dk-img" src="${esc(ic)}" width="${size}" height="${size}" alt="">`;
    if (ic.startsWith('lib:') && Icons.has(ic.slice(4))) return Icons.get(ic.slice(4), size);
    const steps = b.steps || [], first = steps[0];
    if (first && first.type === 'app' && first.value) return `<span class="dk-auto" data-app="${esc(first.value)}">${Icons.get(steps.length > 1 ? 'dkMulti' : 'folder', size)}</span>`;
    return Icons.get(steps.length > 1 ? 'dkMulti' : typeIcon(first), size);
  }
  function fillAppIcons(root, size) {
    root.querySelectorAll('.dk-auto[data-app]').forEach(async (n) => {
      const url = await appIcon(n.dataset.app);
      if (url && n.isConnected) n.innerHTML = `<img class="dk-img" src="${esc(url)}" width="${size}" height="${size}" alt="">`;
    });
  }
  // texte lisible sur la couleur du bouton
  const inkOn = (hex) => {
    const n = parseInt(String(hex).slice(1), 16);
    if (!hex || Number.isNaN(n)) return '';
    const lum = 0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255);
    return lum > 150 ? '#141414' : '#f2f0ea';
  };
  const paint = (b) => (b.color ? `background:${esc(b.color)};color:${inkOn(b.color)};` : '');

  // image choisie : réduite à 64 px (PNG) pour rester légère dans la config
  const shrink = (file) => new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas'), k = 64 / Math.max(img.width, img.height, 1);
      c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k));
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(img.src); resolve(c.toDataURL('image/png'));
    };
    img.onerror = () => resolve('');
    img.src = URL.createObjectURL(file);
  });

  // ---------- Enregistreur de raccourci : on appuie sur les touches, il écrit « Ctrl+Maj+M » ----------
  const CODE = { Space: 'Espace', Enter: 'Entrée', NumpadEnter: 'Entrée', Tab: 'Tab', Escape: 'Échap', Backspace: 'Retour', Delete: 'Suppr', Insert: 'Inser',
    Home: 'Début', End: 'Fin', PageUp: 'PgPréc', PageDown: 'PgSuiv', ArrowLeft: 'Gauche', ArrowUp: 'Haut', ArrowRight: 'Droite', ArrowDown: 'Bas', PrintScreen: 'Impr', Pause: 'Pause' };
  function keyOf(e) {
    const c = e.code || '';
    if (/^Key[A-Z]$/.test(c)) return /^[a-z]$/i.test(e.key) ? e.key.toUpperCase() : c.slice(3); // AZERTY : la lettre écrite sur la touche
    if (/^Digit\d$/.test(c)) return c.slice(5);
    if (/^Numpad\d$/.test(c)) return 'PavNum' + c.slice(6);
    if (/^F\d{1,2}$/.test(c)) return c;
    return CODE[c] || null;
  }
  const MODS = ['Ctrl', 'Maj', 'Alt', 'Win'];
  const splitKeys = (v) => { const p = String(v || '').split('+').filter(Boolean); return { mods: MODS.filter((m) => p.includes(m)), key: p.filter((x) => !MODS.includes(x)).pop() || '' }; };
  const joinKeys = (mods, key) => [...MODS.filter((m) => mods.includes(m)), key].filter(Boolean).join('+');

  // ---------- Éditeur ----------
  const blank = () => ({ id: AY.uid(), label: '', icon: '', color: '', steps: [{ type: 'app', value: '', wait: 0 }] });
  function stepField(s) {
    const v = esc(s.value || '');
    switch (s.type) {
      case 'app': return `<div class="dk-row"><input class="input" data-v placeholder="C:\\Program Files\\obs-studio\\bin\\64bit\\obs64.exe" value="${v}">
        <button type="button" class="btn small" data-pick="file">Fichier…</button><button type="button" class="btn small" data-pick="folder">Dossier…</button></div>`;
      case 'url': return `<input class="input" data-v placeholder="https://twitch.tv/… ou steam://rungameid/730" value="${v}">`;
      case 'keys': { const k = splitKeys(s.value); return `<div class="dk-row"><input class="input dk-rec" data-v readonly placeholder="Clique ici, puis appuie sur les touches" value="${v}">
        <button type="button" class="chip${k.mods.includes('Win') ? ' on' : ''}" data-winkey aria-pressed="${k.mods.includes('Win')}" title="Windows garde la touche Win pour lui : ajoute-la ici">+ Win</button></div>`; }
      case 'text': return `<textarea class="input" data-v rows="3" maxlength="2000" placeholder="gg wp, merci pour la partie">${v}</textarea>`;
      case 'cmd': return `<input class="input dk-mono" data-v placeholder='start "" "C:\\Jeux\\lanceur.exe"' value="${v}">`;
      case 'media': return `<select class="input" data-v>${MEDIA.map(([k, l]) => `<option value="${k}"${k === s.value ? ' selected' : ''}>${l}</option>`).join('')}</select>`;
      case 'aybar': return `<select class="input" data-v>${AYBAR.map(([k, l]) => `<option value="${k}"${k === s.value ? ' selected' : ''}>${l}</option>`).join('')}</select>`;
      default: return '';
    }
  }
  // un champ vide ou incomplet : ce qu'il faut faire (null si tout va bien)
  const missing = (s) => (!String(s.value || '').trim() ? { app: 'choisis une app', url: 'colle une adresse', keys: 'appuie sur un raccourci', text: 'écris le texte', cmd: 'écris la commande' }[s.type] || 'choisis une action'
    : s.type === 'keys' && !splitKeys(s.value).key ? 'il manque la touche principale (ex. M)' : null);

  // p : conteneur ; b : bouton à modifier (copie) ; o : { isNew, hint, onSave(b), onCancel(), keep(reason, on) }
  function open(p, b0, o) {
    const b = JSON.parse(JSON.stringify(b0));
    const before = JSON.stringify((b0.steps || []).filter((s) => s.type === 'cmd').map((s) => s.value));
    let iconMode = b.icon.startsWith('lib:') ? 'lib' : b.icon.startsWith('data:') ? 'img' : 'auto';
    let confirmCmd = false;
    const draw = () => {
      if (confirmCmd) {
        const cmds = b.steps.filter((s) => s.type === 'cmd').map((s) => `<code class="dk-mono">${esc(s.value)}</code>`).join('');
        p.innerHTML = `<div class="dk-ed"><div class="dk-confirm">
          <b>Ce bouton lancera sans redemander :</b>${cmds}
          <p>Une commande a les mêmes droits que toi : elle peut effacer des fichiers ou éteindre le PC. Garde-la seulement si tu sais ce qu'elle fait.</p>
          <div class="dk-foot"><button type="button" class="btn small" data-back>Revenir à la commande</button><button type="button" class="btn small primary" data-ok>Garder la commande</button></div></div></div>`;
        p.querySelector('[data-back]').onclick = () => { confirmCmd = false; draw(); };
        p.querySelector('[data-ok]').onclick = () => o.onSave(b);
        return;
      }
      p.innerHTML = `<form class="dk-ed" novalidate>
        <div class="dk-top"><span class="dk-prev" style="${paint(b)}">${iconHtml(b, 26)}</span>
          <input class="input" name="label" maxlength="24" placeholder="Libellé (ex. Micro)" value="${esc(b.label)}" aria-label="Libellé"></div>
        ${o.hint ? `<p class="dk-hint">${esc(o.hint)}</p>` : ''}
        <div class="sec-h">Icône</div>
        <div class="seg dk-imode">${[['auto', 'Auto'], ['lib', 'Bibliothèque'], ['img', 'Image…']].map(([k, l]) => `<button type="button" data-im="${k}" class="${iconMode === k ? 'on' : ''}">${l}</button>`).join('')}</div>
        ${iconMode === 'lib' ? `<div class="dk-lib">${LIB.map((n) => `<button type="button" data-lib="${n}" class="${b.icon === 'lib:' + n ? 'on' : ''}" aria-label="${n}">${Icons.get(n, 17)}</button>`).join('')}</div>` : ''}
        <div class="sec-h">Couleur</div>
        <div class="dk-colors">${COLORS.map((c) => `<button type="button" data-c="${c}" class="${b.color === c ? 'on' : ''}" style="${c ? `background:${c}` : ''}" aria-label="${c || 'Sans couleur'}"></button>`).join('')}</div>
        <div class="sec-h">${b.steps.length > 1 ? `Actions · ${b.steps.length}, dans l'ordre` : 'Action'}</div>
        <div class="dk-steps">${b.steps.map((s, i) => `<div class="dk-step" data-i="${i}">
          <div class="dk-row">${b.steps.length > 1 ? `<b class="dk-n num">${i + 1}</b>` : ''}<select class="input" data-t aria-label="Type d'action">${TYPES.map(([k, l]) => `<option value="${k}"${k === s.type ? ' selected' : ''}>${l}</option>`).join('')}</select>
            ${b.steps.length > 1 ? `<button type="button" class="icon-btn" data-del title="Retirer cette action">${Icons.get('x', 14)}</button>` : ''}</div>
          ${stepField(s)}
          ${i < b.steps.length - 1 ? `<label class="dk-wait">puis attendre <input class="input num" type="number" min="0" max="10000" step="100" data-w value="${Number(s.wait) || 0}"> ms</label>` : ''}
        </div>`).join('')}</div>
        ${b.steps.length < 10 ? '<button type="button" class="btn small dk-more" data-more>Enchaîner une autre action</button>' : ''}
        <div class="sec-h">Touche du clavier</div>
        <div class="dk-row"><input class="input dk-hk" data-hk placeholder="Aucune : clique ici, puis appuie sur les touches" value="${esc(b.hotkey || '')}" aria-label="Touche du clavier">
          ${b.hotkey ? '<button type="button" class="btn small" data-hk-del>Retirer</button>' : ''}</div>
        ${o.taken ? '<p class="dk-hint">Cette touche est déjà prise par une autre app (ou un autre bouton) : elle ne lance rien. Choisis-en une autre.</p>' : '<p class="muted small dk-hkt">Lance le bouton de partout, même en jeu. Avec Ctrl, Alt ou Win (ex. Ctrl+Alt+M), ou une touche F seule.</p>'}
        <p class="dk-err" role="alert" hidden></p>
        <div class="dk-foot"><button type="button" class="btn small" data-cancel>Annuler</button><button class="btn small primary">${o.isNew ? 'Ajouter le bouton' : 'Enregistrer le bouton'}</button></div>
      </form>`;
      fillAppIcons(p, 26);
      wire();
    };
    const refreshPreview = () => { const n = p.querySelector('.dk-prev'); if (n) { n.setAttribute('style', paint(b)); n.innerHTML = iconHtml(b, 26); fillAppIcons(n, 26); } };
    function wire() {
      const f = p.querySelector('form');
      f.label.oninput = () => { b.label = f.label.value; };
      p.querySelectorAll('[data-im]').forEach((x) => (x.onclick = async () => {
        const m = x.dataset.im;
        if (m === 'auto') { b.icon = ''; iconMode = m; draw(); return; }
        if (m === 'lib') { iconMode = m; if (!b.icon.startsWith('lib:')) b.icon = 'lib:' + typeIcon(b.steps[0]).replace(/^deck$/, 'bolt'); draw(); return; }
        const inp = document.createElement('input');
        inp.type = 'file'; inp.accept = 'image/png,image/jpeg,image/gif,image/webp,image/svg+xml,image/x-icon';
        o.keep('deck-file', true);
        const done = () => setTimeout(() => o.keep('deck-file', false), 300);
        inp.addEventListener('cancel', done);
        inp.onchange = async () => {
          done();
          const url = inp.files[0] ? await shrink(inp.files[0]) : '';
          if (!url) { showErr('Image illisible : choisis un PNG, un JPEG ou un SVG.'); return; }
          b.icon = url; iconMode = 'img'; draw();
        };
        inp.click();
      }));
      p.querySelectorAll('[data-lib]').forEach((x) => (x.onclick = () => { b.icon = 'lib:' + x.dataset.lib; p.querySelectorAll('[data-lib]').forEach((y) => y.classList.toggle('on', y === x)); refreshPreview(); }));
      p.querySelectorAll('[data-c]').forEach((x) => (x.onclick = () => { b.color = x.dataset.c; p.querySelectorAll('[data-c]').forEach((y) => y.classList.toggle('on', y === x)); refreshPreview(); }));
      p.querySelectorAll('.dk-step').forEach((row) => {
        const i = +row.dataset.i, s = b.steps[i], v = row.querySelector('[data-v]');
        row.querySelector('[data-t]').onchange = (e) => {
          s.type = e.target.value;
          s.value = s.type === 'media' ? 'play' : s.type === 'aybar' ? 'mic' : '';
          draw();
        };
        if (v && !v.classList.contains('dk-rec')) v.oninput = v.onchange = () => { s.value = v.value; if (i === 0) refreshPreview(); };
        const del = row.querySelector('[data-del]');
        if (del) del.onclick = () => { b.steps.splice(i, 1); draw(); };
        const w = row.querySelector('[data-w]');
        if (w) w.oninput = () => { s.wait = Math.min(10000, Math.max(0, Math.round(+w.value || 0))); };
        row.querySelectorAll('[data-pick]').forEach((x) => (x.onclick = async () => {
          o.keep('deck-pick', true);
          const path = await window.ay.deckPick(x.dataset.pick).catch(() => '');
          setTimeout(() => o.keep('deck-pick', false), 300);
          if (!path) return;
          s.value = path; v.value = path;
          if (!b.label) { b.label = path.split(/[\\/]/).pop().replace(/\.(exe|lnk|url)$/i, '').slice(0, 24); f.label.value = b.label; }
          refreshPreview();
        }));
        if (v && v.classList.contains('dk-rec')) {
          v.addEventListener('keydown', (e) => {
            e.preventDefault(); e.stopPropagation();
            const k = splitKeys(s.value), mods = [e.ctrlKey && 'Ctrl', e.shiftKey && 'Maj', e.altKey && 'Alt', (e.metaKey || k.mods.includes('Win')) && 'Win'].filter(Boolean);
            const key = keyOf(e);
            v.value = key ? joinKeys(mods, key) : mods.length ? joinKeys(mods, '') + '+…' : v.value;
            if (key) s.value = v.value;
          });
          v.addEventListener('blur', () => { v.value = s.value || ''; });
          const win = row.querySelector('[data-winkey]');
          win.onclick = () => {
            const k = splitKeys(s.value), on = !k.mods.includes('Win');
            s.value = joinKeys(on ? [...k.mods, 'Win'] : k.mods.filter((m) => m !== 'Win'), k.key);
            v.value = s.value; win.classList.toggle('on', on); win.setAttribute('aria-pressed', on);
          };
        }
      });
      const more = p.querySelector('[data-more]');
      if (more) more.onclick = () => { const last = b.steps[b.steps.length - 1]; if (!last.wait) last.wait = 500; b.steps.push({ type: 'keys', value: '', wait: 0 }); draw(); };
      p.querySelector('[data-cancel]').onclick = () => o.onCancel();
      const hk = p.querySelector('[data-hk]');
      hk.addEventListener('keydown', (e) => {
        if (e.key === 'Tab') return;
        e.preventDefault(); e.stopPropagation();
        const mods = [e.ctrlKey && 'Ctrl', e.shiftKey && 'Maj', e.altKey && 'Alt', e.metaKey && 'Win'].filter(Boolean);
        const key = keyOf(e);
        hk.value = key ? joinKeys(mods, key) : mods.length ? joinKeys(mods, '') + '+…' : hk.value;
        if (key) { b.hotkey = hk.value; o.taken = false; }
      });
      hk.addEventListener('blur', () => { hk.value = b.hotkey || ''; });
      const hkDel = p.querySelector('[data-hk-del]');
      if (hkDel) hkDel.onclick = () => { b.hotkey = ''; o.taken = false; draw(); };
      f.onsubmit = (e) => {
        e.preventDefault();
        const bad = b.steps.map((s, i) => [i, missing(s)]).find(([, m]) => m);
        if (bad) { showErr(b.steps.length > 1 ? `Action ${bad[0] + 1} : ${bad[1]}.` : AY.fmt.cap(bad[1]) + '.'); return; }
        const hkk = splitKeys(b.hotkey);
        if (b.hotkey && !hkk.mods.some((m) => m !== 'Maj') && !/^F\d+$/.test(hkk.key)) { showErr('Touche du clavier : ajoute Ctrl, Alt ou Win (une touche seule gênerait la frappe), ou prends une touche F.'); return; }
        b.label = b.label.trim() || say(b.steps[0]).slice(0, 24);
        b.steps.forEach((s, i) => { if (i === b.steps.length - 1) s.wait = 0; });
        const cmds = JSON.stringify(b.steps.filter((s) => s.type === 'cmd').map((s) => s.value));
        if (cmds !== '[]' && cmds !== before) { confirmCmd = true; draw(); return; }
        o.onSave(b);
      };
    }
    const showErr = (t) => { const n = p.querySelector('.dk-err'); if (n) { n.textContent = t; n.hidden = false; } };
    draw();
  }

  AY.deckEditor = { open, blank, iconHtml, fillAppIcons, paint, summary, TEMPLATES };

  const css = document.createElement('style');
  css.textContent = `
    .dk-ed { display: flex; flex-direction: column; gap: 8px; padding: 2px 14px 14px; }
    .dk-ed .sec-h { margin: 6px 0 0; padding: 0; }
    .dk-top { display: flex; align-items: center; gap: 10px; }
    .dk-prev { flex: none; width: 46px; height: 46px; display: grid; place-items: center; border-radius: var(--tile-r); background: var(--row); box-shadow: inset 0 0 0 1px var(--border); }
    .dk-img { display: block; object-fit: contain; }
    .dk-auto { display: grid; place-items: center; }
    .dk-hint { margin: 0; padding: 8px 10px; border-left: 3px solid var(--accent); background: var(--row); font-size: 12px; line-height: 1.45; color: var(--fg2); }
    .dk-imode { align-self: flex-start; }
    .dk-lib { display: grid; grid-template-columns: repeat(7, 1fr); gap: 4px; }
    .dk-lib button { height: 34px; display: grid; place-items: center; border-radius: var(--r-ctl); color: var(--fg2); }
    .dk-lib button:hover { background: var(--hover); color: var(--fg); }
    .dk-lib button.on { background: var(--fg); color: var(--panel); }
    .dk-colors { display: flex; gap: 6px; flex-wrap: wrap; }
    .dk-colors button { width: 24px; height: 24px; border-radius: 50%; background: var(--row); box-shadow: inset 0 0 0 1px var(--border); }
    .dk-colors button[data-c=""] { background: none; box-shadow: inset 0 0 0 1px var(--fg3); }
    .dk-colors button[data-c=""].on { box-shadow: inset 0 0 0 1px var(--fg3), 0 0 0 2px var(--panel), 0 0 0 4px var(--fg); }
    .dk-colors button.on { box-shadow: 0 0 0 2px var(--panel), 0 0 0 4px var(--fg); }
    .dk-steps { display: flex; flex-direction: column; gap: 10px; }
    .dk-step { display: flex; flex-direction: column; gap: 6px; }
    .dk-step + .dk-step { padding-top: 10px; border-top: 1px solid var(--border); }
    .dk-row { display: flex; align-items: center; gap: 6px; }
    .dk-row .input { min-width: 0; flex: 1; }
    .dk-row .btn, .dk-row .chip { flex: none; }
    .dk-ed select.input { padding: 8px 10px; }
    .dk-n { flex: none; width: 18px; font-size: 15px; color: var(--accent); }
    .dk-rec { cursor: pointer; font-weight: 600; }
    .dk-rec:focus { border-color: var(--accent); }
    .dk-mono { font-family: Consolas, "Cascadia Mono", monospace; font-size: 12px; }
    .dk-wait { display: flex; align-items: center; gap: 6px; font-size: 12px; color: var(--fg2); }
    .dk-wait .input { width: 84px; padding: 5px 8px; }
    .dk-more { align-self: flex-start; }
    .dk-err { margin: 0; color: var(--bad); font-size: 12px; }
    .dk-foot { display: flex; justify-content: flex-end; gap: 6px; margin-top: 4px; }
    .dk-confirm { display: flex; flex-direction: column; gap: 10px; font-size: 12.5px; line-height: 1.45; }
    .dk-confirm code { display: block; padding: 8px 10px; background: var(--row); border-left: 3px solid var(--bad); white-space: pre-wrap; word-break: break-all; }
    .dk-confirm p { margin: 0; color: var(--fg2); }
  `;
  document.head.appendChild(css);
})();
