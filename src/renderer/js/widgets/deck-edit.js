// Raccourcis : éditeur d'un bouton (libellé, icône, couleur, une ou plusieurs actions), modèles prêts à l'emploi
// et icônes des boutons. Publie AY.deckEditor pour le widget (widgets/deck.js).
(() => {
  const { esc } = AY;
  Icons.add({
    dkKeys: '<path d="M10 8h.01"/><path d="M12 12h.01"/><path d="M14 8h.01"/><path d="M16 12h.01"/><path d="M18 8h.01"/><path d="M6 8h.01"/><path d="M7 16h10"/><path d="M8 12h.01"/><rect width="20" height="16" x="2" y="4" rx="2"/>',
    dkPad: '<line x1="6" x2="10" y1="11" y2="11"/><line x1="8" x2="8" y1="9" y2="13"/><line x1="15" x2="15.01" y1="12" y2="12"/><line x1="18" x2="18.01" y1="10" y2="10"/><path d="M17.32 5H6.68a4 4 0 0 0-3.978 3.59C2.604 9.416 2 14.456 2 16a3 3 0 0 0 3 3c1 0 1.5-.5 2-1l1.414-1.414A2 2 0 0 1 9.828 16h4.344a2 2 0 0 1 1.414.586L17 18c.5.5 1 1 2 1a3 3 0 0 0 3-3c0-1.545-.604-6.584-.685-7.258A4 4 0 0 0 17.32 5z"/>',
    dkCamera: '<path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/>',
    dkTerm: '<polyline points="4 17 10 11 4 5"/><line x1="12" x2="20" y1="19" y2="19"/>',
    dkText: '<polyline points="4 7 4 4 20 4 20 7"/><line x1="9" x2="15" y1="20" y2="20"/><line x1="12" x2="12" y1="4" y2="20"/>',
    dkMulti: '<path d="M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z"/><path d="m22 17.65-9.17 4.16a2 2 0 0 1-1.66 0L2 17.65"/><path d="m22 12.65-9.17 4.16a2 2 0 0 1-1.66 0L2 12.65"/>',
    dkRec: '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="4" fill="currentColor"/>',
    dkCut: '<circle cx="6" cy="6" r="3"/><path d="M8.12 8.12 12 12"/><path d="M20 4 8.12 15.88"/><circle cx="6" cy="18" r="3"/><path d="M14.8 14.8 20 20"/>',
    dkCalc: '<rect width="16" height="20" x="4" y="2" rx="2"/><line x1="8" x2="16" y1="6" y2="6"/><line x1="16" x2="16" y1="14" y2="18"/><path d="M16 10h.01"/><path d="M12 10h.01"/><path d="M8 10h.01"/><path d="M12 14h.01"/><path d="M8 14h.01"/><path d="M12 18h.01"/><path d="M8 18h.01"/>',
    dkChat: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
    dkMail: '<rect width="20" height="16" x="2" y="4" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/>',
    dkCode: '<polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/>',
    dkHome: '<path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/><path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
    dkLive: '<path d="M4.9 19.1C1 15.2 1 8.8 4.9 4.9"/><path d="M7.8 16.2c-2.3-2.3-2.3-6.1 0-8.5"/><circle cx="12" cy="12" r="2"/><path d="M16.2 7.8c2.3 2.3 2.3 6.1 0 8.5"/><path d="M19.1 4.9C23 8.8 23 15.1 19.1 19"/>',
    dkPrev: '<polygon points="19 20 9 12 19 4 19 20"/><line x1="5" x2="5" y1="19" y2="5"/>',
    dkPic: '<rect width="18" height="18" x="3" y="3" rx="2" ry="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/>',
  });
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
  const AYBAR = [['mic', 'Couper / rétablir le micro'], ['sound', 'Couper / remettre le son'], ...(AY.win ? [['boost', 'Boost (mode Jeu) marche / arrêt']] : []), ['desktop', 'Afficher le bureau']];
  const TEMPLATES = [
    { label: 'Micro Discord', icon: 'lib:micoff', color: '#5865f2', steps: [{ type: 'keys', value: 'Ctrl+Maj+M' }],
      hint: 'Ctrl+Maj+M coupe ou rétablit ton micro dans Discord (raccourci de base). Tu l\'as changé ? Discord → Paramètres → Raccourcis.' },
    { label: 'OBS · enregistrer', icon: 'lib:dkRec', color: '#ff453a', steps: [{ type: 'keys', value: 'Ctrl+Alt+F9' }],
      hint: 'OBS n\'a aucun raccourci au départ. Dans OBS : Paramètres → Raccourcis clavier → « Démarrer l\'enregistrement », appuie sur Ctrl+Alt+F9.' },
    { label: 'Capture', icon: 'lib:dkCut', color: '', steps: [{ type: 'keys', value: 'Win+Maj+S' }],
      hint: 'Win+Maj+S ouvre l\'outil Capture de Windows : tu choisis la zone, l\'image part dans le presse-papiers.' },
    { label: 'Calculatrice', icon: 'lib:dkCalc', color: '', steps: [{ type: 'url', value: 'ms-calculator:' }] },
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
    if (s.type === 'aybar') return { mic: 'micoff', sound: 'volx', boost: 'bolt', desktop: 'desktop' }[s.value] || 'deck';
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
      f.onsubmit = (e) => {
        e.preventDefault();
        const bad = b.steps.map((s, i) => [i, missing(s)]).find(([, m]) => m);
        if (bad) { showErr(b.steps.length > 1 ? `Action ${bad[0] + 1} : ${bad[1]}.` : AY.fmt.cap(bad[1]) + '.'); return; }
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
