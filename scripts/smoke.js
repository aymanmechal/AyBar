// Test de fumée : lance AyBar en mode capture, ouvre des panneaux, et échoue si le journal contient une erreur.
// Usage : node scripts/smoke.js [panneau ...]     (par défaut : aucun panneau + les principaux)
// Quitter AyBar (version installée ou npm start) avant : une seule instance peut tourner.
'use strict';
const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const electron = require('electron');

const ROOT = path.join(__dirname, '..');

// Petites fonctions pures du processus principal
{
  const assert = require('assert');
  const { splitArgs } = require('../src/main/core/util');
  assert.deepStrictEqual(splitArgs('--profile-directory="Profile 1" --x "C:\\a b\\c.txt"'), ['--profile-directory=Profile 1', '--x', 'C:\\a b\\c.txt']);
  assert.deepStrictEqual(splitArgs(''), []);
  // moteur du widget Calcul (rendu, sans DOM)
  const box = { window: {} };
  require('vm').runInNewContext(fs.readFileSync(path.join(ROOT, 'src', 'renderer', 'js', 'calc-engine.js'), 'utf8'), box);
  const calc = (s) => box.window.AyCalc.evaluate(s);
  assert.strictEqual(calc('(12 + 8) × 3').copy, '60');
  assert.strictEqual(calc('0,1 + 0,2').copy, '0,3');
  assert.strictEqual(calc('200 + 10 %').value, 220);
  assert.strictEqual(calc('15 % de 80').value, 12);
  assert.strictEqual(calc('20 °C en °F').text, '68 °F');
  assert.strictEqual(calc('1 Go en Mo').value, 1024);
  assert.ok(calc('5 kg en km').error && calc('1/0').error && calc('(1+2').error);
}
// Journal d'AyBar : %APPDATA%\aybar sous Windows, ~/.config/AyBar ailleurs (mode simulé, voir platform/fake-helper.js)
const WIN = process.platform === 'win32';
const LOG = WIN
  ? path.join(process.env.APPDATA || '', 'aybar', 'aybar.log')
  : path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config'), 'AyBar', 'aybar.log');
// Linux : pas de bac à sable Chromium (CI, conteneurs), comme la plupart des tests Electron
const ARGS = WIN ? ['.'] : ['.', '--no-sandbox'];
const OUT = process.env.AYBAR_SMOKE_OUT || path.join(os.tmpdir(), 'aybar-smoke');
fs.mkdirSync(OUT, { recursive: true });
const panels = process.argv.slice(2).length ? process.argv.slice(2)
  : ['', 'agenda', 'claude', 'status', 'network', 'settings', 'timer', 'todos', 'brightness', 'screentime', 'chatgpt', 'gemini', 'cursor', 'timeline', 'recycle', 'awake', 'snippets', 'calc', 'media', 'discord', 'notes'];
const BAD = /\bERR\b|uncaught|render-process-gone|renderer error|TypeError|ReferenceError|is not a function|is not defined|compilation impossible|illisible/i;

// Faux dossier Codex (limites ChatGPT) : un journal de session avec un relevé récent
const CODEX = path.join(OUT, 'codex');
const now = new Date();
const day = path.join(CODEX, 'sessions', String(now.getFullYear()), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0'));
fs.mkdirSync(day, { recursive: true });
const rl = { primary: { used_percent: 37, window_minutes: 300, resets_at: Math.round(Date.now() / 1000) + 2 * 3600 },
  secondary: { used_percent: 82, window_minutes: 10080, resets_at: Math.round(Date.now() / 1000) + 3 * 86400 }, plan_type: 'plus' };
fs.writeFileSync(path.join(day, 'rollout-smoke.jsonl'), [
  { timestamp: now.toISOString(), type: 'session_meta', payload: {} },
  { timestamp: now.toISOString(), type: 'event_msg', payload: { type: 'token_count', info: null, rate_limits: rl } },
].map((l) => JSON.stringify(l)).join('\n') + '\n');
// Fausse base de Cursor (jeton expiré : lue, mais rien n'est envoyé sur le réseau)
fs.mkdirSync(path.join(OUT, 'cursor'), { recursive: true });
fs.rmSync(path.join(OUT, 'cursor', 'state.vscdb'), { force: true });
const cursorDb = new (require('node:sqlite').DatabaseSync)(path.join(OUT, 'cursor', 'state.vscdb'));
cursorDb.exec('CREATE TABLE ItemTable (key TEXT UNIQUE ON CONFLICT REPLACE, value BLOB)');
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
cursorDb.prepare('INSERT INTO ItemTable VALUES (?, ?)').run('cursorAuth/accessToken', `e.${b64({ sub: 'auth0|user_smoke', exp: 1 })}.s`);
cursorDb.close();

let failed = 0;
for (const panel of panels) {
  const png = path.join(OUT, (panel || 'dock') + '.png');
  try { fs.unlinkSync(png); } catch {}
  const t = Date.now();
  const run = spawnSync(electron, ARGS, {
    cwd: ROOT, timeout: 90e3, windowsHide: true, encoding: 'utf8',
    // hors Windows : toujours le mode simulé (données connues), même là où le vrai helper Linux existe
    env: { ...process.env, ...(WIN ? {} : { AYBAR_FAKE: '1' }), CODEX_HOME: CODEX, GEMINI_CLI_HOME: path.join(OUT, 'gemini'), CURSOR_STATE_DB: path.join(OUT, 'cursor', 'state.vscdb'), AYBAR_SNAPSHOT: png, AYBAR_SNAPSHOT_PANEL: panel, AYBAR_SNAPSHOT_DELAY: '6000' },
  });
  const log = fs.existsSync(LOG) ? fs.readFileSync(LOG, 'utf8') : '';
  try { fs.writeFileSync(path.join(OUT, (panel || 'dock') + '.log'), log); } catch {}
  const errors = log.split('\n').filter((l) => BAD.test(l));
  const ok = fs.existsSync(png) && fs.statSync(png).size > 1000 && !errors.length;
  if (!ok) failed++;
  console.log(`${ok ? '✓' : '✗'} ${panel || 'dock'} (${((Date.now() - t) / 1000).toFixed(1)} s)${fs.existsSync(png) ? '' : ' : pas de capture'}`);
  for (const e of errors.slice(0, 8)) console.log('    ' + e.slice(0, 300));
  if (!ok) { // contexte : messages du helper (sortie d'erreur) et fin du journal
    for (const l of String(run.stderr || '').split('\n').filter((x) => /helper/i.test(x)).slice(-8)) console.log('    stderr ' + l.slice(0, 300));
    for (const l of log.trim().split('\n').slice(-6)) console.log('    journal ' + l.slice(0, 300));
  }
}
// Trois écrans (deux docks secondaires simulés) : chaque dock a sa barre, « Copier la barre de… » marche,
// et une config d'avant (une seule liste pour les écrans secondaires) s'affiche sans changement.
{
  const dir = path.join(OUT, 'ecrans');
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const old = ['start', 'apps', 'clock', 'settings'];
  const widgets = ['start', 'search', 'apps', 'cpu', 'clock', 'settings'];
  const seenWidgets = ['claude', 'timer', 'agenda', 'status', 'media', 'taskview', 'discord', 'settings@secondary', 'battery@tray', 'battery@right']; // anciennes migrations déjà faites
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({ widgets, widgetsSecondary: old, seenWidgets, welcomed: true }));
  // dans chaque dock secondaire, l'un après l'autre (Écran 2 à gauche, puis Écran 3 à droite)
  const SEC_JS = `(async () => {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const ids = () => [...document.querySelectorAll('#dock > .w')].map((n) => n.dataset.id).filter(Boolean).join(',');
    const before = ids(), screens = await window.ay.screens(), me = screens.find((s) => s.mine);
    AY.editDock(true); await wait(900);
    let opened = null;
    if (me.name === 'Écran 2') document.querySelector('#edit-tray [data-add="cpu"]').click();
    else {
      document.querySelector('#edit-tray .et-copy').click();
      opened = !document.querySelector('#edit-tray .et-copy-list').hidden;
      [...document.querySelectorAll('#edit-tray [data-copy]')].find((b) => b.textContent.startsWith('Écran 2')).click();
    }
    await wait(900);
    const after = ids(), undo = !!document.querySelector('#edit-tray .undo-bar');
    AY.editDock(false); await wait(400);
    // verrou du coin : présent sur chaque barre ; sur l'écran 3, un clic déverrouille cette barre seulement
    const lock = !!document.querySelector('#dock-hide b');
    if (me.name === 'Écran 3') { document.querySelector('#dock-hide').click(); await wait(800); }
    return { name: me.name, before, after, opened, undo, lock, auto: document.body.dataset.autohide, labels: screens.filter((s) => !s.mine).map((s) => [s.name, s.where, s.size].filter(Boolean).join(' · ')) };
  })()`;
  const t = Date.now();
  spawnSync(electron, [...ARGS, '--user-data-dir=' + dir], {
    cwd: ROOT, timeout: 90e3, windowsHide: true, encoding: 'utf8',
    env: { ...process.env, ...(WIN ? {} : { AYBAR_FAKE: '1' }), AYBAR_FAKE_SECONDARY: '2', AYBAR_SNAPSHOT: path.join(OUT, 'ecrans.png'), AYBAR_SNAPSHOT_SEC_JS: SEC_JS, AYBAR_SNAPSHOT_DELAY: '6000' },
  });
  const log = fs.existsSync(path.join(dir, 'aybar.log')) ? fs.readFileSync(path.join(dir, 'aybar.log'), 'utf8') : '';
  const res = Object.fromEntries([...log.matchAll(/snapshot écran \S+ (\{.*\})$/gm)].map((m) => JSON.parse(m[1])).map((r) => [r.name, r]));
  let cfgAfter = {};
  try { cfgAfter = JSON.parse(fs.readFileSync(path.join(dir, 'config.json'), 'utf8')); } catch {}
  const e2 = res['Écran 2'] || {}, e3 = res['Écran 3'] || {};
  const copied = [...old.slice(0, -1), 'cpu', 'settings'].join(',');
  const checks = [
    ['3 docks (2 secondaires)', Object.keys(res).length === 2],
    ['config d\'avant : même barre sur les écrans 2 et 3', e2.before === old.join(',') && e3.before === old.join(',')],
    ['ajout sur l\'écran 2 seulement', e2.after === copied],
    ['repères des autres écrans', String(e3.labels).includes('Écran 2 · à gauche') && String(e3.labels).includes('Écran principal')],
    ['copie de l\'écran 2 vers l\'écran 3 (liste ouverte, Annuler proposé)', e3.opened === true && e3.after === copied && e3.undo === true],
    ['config : barre principale et barre par défaut intactes, 2 barres d\'écran', JSON.stringify(cfgAfter.widgets) === JSON.stringify(widgets)
      && JSON.stringify(cfgAfter.widgetsSecondary) === JSON.stringify(old) && Object.keys(cfgAfter.widgetsScreens || {}).length === 2],
    ['verrou sur chaque barre, déverrouillage propre à l\'écran 3', e2.lock && e3.lock && e2.auto === '0' && e3.auto === '1'
      && Object.values(cfgAfter.autoHideScreens || {}).filter(Boolean).length === 1 && !cfgAfter.autoHide],
    ['journal sans erreur', !log.split('\n').some((l) => BAD.test(l))],
  ];
  const bad = checks.filter(([, ok]) => !ok);
  if (bad.length) failed++;
  console.log(`${bad.length ? '✗' : '✓'} 3 écrans (${((Date.now() - t) / 1000).toFixed(1)} s)`);
  for (const [name] of bad) console.log('    échec : ' + name);
  if (bad.length) console.log('    résultats ' + JSON.stringify(res).slice(0, 600));
  for (const l of log.split('\n').filter((x) => BAD.test(x)).slice(0, 8)) console.log('    ' + l.slice(0, 300));
}
// Tous les panneaux, l'un après l'autre (écran 1366x768) : chacun s'ouvre dans la fenêtre, sans défilement horizontal,
// sans texte qui dépasse de sa boîte ni texte coupé sans « … », sans élément [hidden] affiché, et Échap le ferme.
{
  const dir = path.join(OUT, 'panneaux');
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({ welcomed: true }));
  const JS = `(async () => {
    const w = (ms) => new Promise((r) => setTimeout(r, ms)), K = AY._, out = {};
    const vis = (n) => { const r = n.getBoundingClientRect(), s = getComputedStyle(n); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden'; };
    const name = (n) => n.tagName.toLowerCase() + '.' + String(n.className).trim().replace(/\\s+/g, '.') + ' «' + n.textContent.trim().slice(0, 30) + '»';
    const ownText = (n) => [...n.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim());
    for (const id of [...K.registry.values()].filter((d) => d.panel).map((d) => d.id)) {
      if (!document.querySelector('.w-' + id)) { K.config.widgets.splice(-1, 0, id); K.mountDock(); await w(300); }
      K.closePanel(); await w(250);
      AY.togglePanel(id, document.querySelector('.w-' + id), true); await w(1300);
      const p = document.querySelector('#panel'), r = p.getBoundingClientRect(), bad = [];
      if (!K.openPanel || K.openPanel.id !== id) {
        // tuile masquée faute de contenu (rien en lecture sur un vrai Windows) : rien à ouvrir
        if (!document.querySelector('.w-' + id + ':not(.none)')) continue;
        out[id] = ['pas ouvert']; continue;
      }
      if (r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight) bad.push('hors de la fenêtre');
      if (p.scrollWidth > p.clientWidth + 1) bad.push('défilement horizontal');
      for (const n of [...p.querySelectorAll('*')].filter((x) => ownText(x) && vis(x) && x.clientWidth > 0 && x.scrollWidth > x.clientWidth + 2)) {
        const s = getComputedStyle(n);
        if (s.overflowX === 'visible') bad.push('dépasse : ' + name(n));
        else if (s.textOverflow !== 'ellipsis') bad.push('coupé : ' + name(n));
      }
      for (const n of p.querySelectorAll('[hidden]')) if (getComputedStyle(n).display !== 'none') bad.push('[hidden] affiché : ' + name(n));
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await w(300);
      if (K.openPanel) bad.push('Échap ne ferme pas');
      out[id] = bad;
    }
    console.warn('PANELS-RESULT', JSON.stringify(out));
    return 1;
  })()`;
  const t = Date.now();
  spawnSync(electron, [...ARGS, '--user-data-dir=' + dir], {
    cwd: ROOT, timeout: 180e3, windowsHide: true, encoding: 'utf8',
    env: { ...process.env, ...(WIN ? {} : { AYBAR_FAKE: '1' }), AYBAR_TEST_SCREEN: '1366x768', AYBAR_SNAPSHOT: path.join(OUT, 'panneaux.png'), AYBAR_SNAPSHOT_JS2: JS, AYBAR_SNAPSHOT_DELAY: '4000' },
  });
  const log = fs.existsSync(path.join(dir, 'aybar.log')) ? fs.readFileSync(path.join(dir, 'aybar.log'), 'utf8') : '';
  let res = null;
  try { res = JSON.parse(/PANELS-RESULT (\{.*\})/.exec(log)[1]); } catch {}
  const bad = res ? Object.entries(res).filter(([, l]) => l.length) : [['résultat', ['absent du journal']]];
  const errors = log.split('\n').filter((l) => BAD.test(l));
  const ok = res && Object.keys(res).length >= 20 && !bad.length && !errors.length;
  if (!ok) failed++;
  console.log(`${ok ? '✓' : '✗'} ${res ? Object.keys(res).length : 0} panneaux : dans la fenêtre, aucun texte coupé, Échap (${((Date.now() - t) / 1000).toFixed(1)} s)`);
  for (const [id, l] of bad) console.log(`    ${id} : ${l.slice(0, 4).join(' ; ')}`);
  for (const e of errors.slice(0, 8)) console.log('    ' + e.slice(0, 300));
}
// Réactivité : chaque panneau s'ouvre au clic sur sa tuile (premier dessin < 150 ms, seuil large pour Xvfb ; but : < 50 ms),
// un interrupteur répond dans le même instant ; un panneau en cours de saisie (champ cliqué ou rempli) reste ouvert quand la
// fenêtre perd le focus (Échap, sa tuile ou un clic dans le dock le ferment), les autres se ferment.
{
  const dir = path.join(OUT, 'reactivite');
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({ welcomed: true }));
  const JS = `(async () => {
    const w = (ms) => new Promise((r) => setTimeout(r, ms)), K = AY._, base = K.config.widgets.slice(), lat = {}, r = {};
    const painted = () => new Promise((res) => { const ch = new MessageChannel(); ch.port1.onmessage = () => res(performance.now()); requestAnimationFrame(() => ch.port2.postMessage(0)); });
    const mount = async (id) => { K.config.widgets = base.includes(id) ? base.slice() : [...base.slice(0, -1), id, base[base.length - 1]]; K.mountDock(); await w(300); return document.querySelector('.w-' + id); };
    const click = (n) => n.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    for (const def of [...K.registry.values()].filter((d) => d.panel && !d.panelManual)) {
      const tile = await mount(def.id);
      K.closePanel(); await w(250);
      const t0 = performance.now();
      click((def.id === 'status' && tile.querySelector('[data-seg]')) || tile);
      const ms = (await painted()) - t0;
      lat[def.id] = K.openPanel && K.openPanel.id === def.id ? Math.round(ms) : 'pas ouvert';
      await w(300);
    }
    // perte du focus de la fenêtre, simulée
    const leave = async () => { document.hasFocus = () => false; window.dispatchEvent(new Event('blur')); await w(150); delete document.hasFocus; };
    const open = async (id) => { const t = await mount(id); K.closePanel(); await w(250); click(t); await w(300); return t; };
    const esc = () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await open('settings');
    const sw = document.querySelector('#panel [data-sw]'), was = sw.classList.contains('on');
    click(sw); r.switchNow = sw.classList.contains('on') !== was; await w(400);
    click(document.querySelector('#panel [data-sw="' + sw.dataset.sw + '"]')); await w(400);
    await open('cpu'); await leave(); r.plainCloses = !K.openPanel;
    await open('todos'); await leave(); r.autoFocusCloses = !K.openPanel; // focus automatique, rien touché
    await open('calc');
    const ci = document.querySelector('#panel input'); ci.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); ci.focus();
    await leave(); r.focusKeeps = K.openPanel && K.openPanel.id === 'calc';
    document.querySelector('#dock').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); r.dockCloses = !K.openPanel;
    await open('todos');
    const inp = document.querySelector('#panel input[type=text], #panel input:not([type])');
    inp.focus(); inp.value = 'Code 4821'; inp.dispatchEvent(new Event('input', { bubbles: true })); inp.blur();
    await leave(); r.typedKeeps = K.openPanel && K.openPanel.id === 'todos';
    esc(); await w(200); r.escCloses = !K.openPanel;
    const notes = await open('notes'), ta = document.querySelector('#panel textarea');
    ta.value += ' suite'; ta.dispatchEvent(new Event('input', { bubbles: true }));
    await leave(); r.notesKeeps = K.openPanel && K.openPanel.id === 'notes';
    click(notes); await w(200); r.tileCloses = !K.openPanel;
    K.config.widgets = base; K.mountDock();
    console.warn('REACT-RESULT', JSON.stringify({ lat, r }));
    return 1;
  })()`;
  const t = Date.now();
  spawnSync(electron, [...ARGS, '--user-data-dir=' + dir], {
    cwd: ROOT, timeout: 180e3, windowsHide: true, encoding: 'utf8',
    env: { ...process.env, ...(WIN ? {} : { AYBAR_FAKE: '1' }), AYBAR_SNAPSHOT: path.join(OUT, 'reactivite.png'), AYBAR_SNAPSHOT_JS2: JS, AYBAR_SNAPSHOT_DELAY: '4000' },
  });
  const log = fs.existsSync(path.join(dir, 'aybar.log')) ? fs.readFileSync(path.join(dir, 'aybar.log'), 'utf8') : '';
  let res = { lat: {}, r: {} };
  try { res = JSON.parse(/REACT-RESULT (\{.*\})/.exec(log)[1].replace(/ \S+:\d+$/, '')); } catch {}
  const slow = Object.entries(res.lat).filter(([, v]) => !(v < 150));
  const { r } = res;
  const checks = [
    ['au moins 25 panneaux mesurés', Object.keys(res.lat).length >= 25],
    ['chaque panneau ouvert au clic en moins de 150 ms : ' + (slow.map(([k, v]) => `${k} ${v}`).join(', ') || 'oui'), !slow.length],
    ['interrupteur des Réglages basculé dès le clic', r.switchNow === true],
    ['panneau sans saisie fermé quand la fenêtre perd le focus (même avec un champ au focus automatique)', r.plainCloses === true && r.autoFocusCloses === true],
    ['focus dans un champ : panneau gardé, puis fermé par un clic dans le dock', r.focusKeeps === true && r.dockCloses === true],
    ['champ rempli non validé : panneau gardé, puis fermé par Échap', r.typedKeeps === true && r.escCloses === true],
    ['notes en cours : panneau gardé, puis fermé par sa tuile', r.notesKeeps === true && r.tileCloses === true],
    ['journal sans erreur', !log.split('\n').some((l) => BAD.test(l))],
  ];
  const bad = checks.filter(([, ok]) => !ok);
  if (bad.length) failed++;
  const vals = Object.values(res.lat).filter((v) => typeof v === 'number');
  console.log(`${bad.length ? '✗' : '✓'} réactivité : ${vals.length} panneaux au clic (pire ${vals.length ? Math.max(...vals) : '?'} ms), saisie gardée hors focus (${((Date.now() - t) / 1000).toFixed(1)} s)`);
  for (const [name] of bad) console.log('    échec : ' + name);
  if (bad.length) console.log('    résultats ' + JSON.stringify(res).slice(0, 800));
}
// Plein écran sur l'écran principal (simulé, hors Windows) : son dock est rangé et dort, mais le minuteur lancé depuis
// l'écran 2 avance sur les docks des écrans 2 et 3 ; la fin du minuteur est notifiée une seule fois et s'affiche partout.
if (!WIN) {
  const dir = path.join(OUT, 'plein-ecran');
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({ widgetsSecondary: ['start', 'apps', 'timer', 'clock'], welcomed: true }));
  const NOTIF = `const n0 = AY.notify; AY.notify = (t, b) => { console.warn('NOTIF-TEST ' + t); return n0(t, b); };`;
  const SEC_JS = `(async () => {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const me = (await window.ay.screens()).find((s) => s.mine), tile = document.querySelector('.w-timer'), val = () => tile.querySelector('.tm-v').textContent;
    ${NOTIF}
    if (me.name === 'Écran 2') { tile.querySelector('.tm-p').click(); await wait(300); }
    const a = val(); await wait(2200);
    const res = { name: me.name, a, b: val(), asleep: AY.asleep, running: tile.classList.contains('running') };
    if (me.name === 'Écran 3') {
      const st = JSON.parse(localStorage.getItem('ay.timer'));
      st.timer = { total: 2, left: 2, running: true, endAt: Date.now() + 1500 };
      localStorage.setItem('ay.timer', JSON.stringify(st)); // vu par les autres docks : le principal sonne la fin
      await wait(3500);
      res.end = val();
    }
    return res;
  })()`;
  const t = Date.now();
  spawnSync(electron, [...ARGS, '--user-data-dir=' + dir], {
    cwd: ROOT, timeout: 90e3, windowsHide: true, encoding: 'utf8',
    env: { ...process.env, AYBAR_FAKE: '1', AYBAR_FAKE_FULLSCREEN: '1', AYBAR_FAKE_SECONDARY: '2', AYBAR_SNAPSHOT: path.join(OUT, 'plein-ecran.png'),
      AYBAR_SNAPSHOT_JS: `${NOTIF} console.warn('PRINCIPAL-ASLEEP ' + AY.asleep)`, AYBAR_SNAPSHOT_SEC_JS: SEC_JS, AYBAR_SNAPSHOT_DELAY: '6000' },
  });
  const log = fs.existsSync(path.join(dir, 'aybar.log')) ? fs.readFileSync(path.join(dir, 'aybar.log'), 'utf8') : '';
  const res = Object.fromEntries([...log.matchAll(/snapshot écran \S+ (\{.*\})$/gm)].map((m) => JSON.parse(m[1])).map((r) => [r.name, r]));
  const e2 = res['Écran 2'] || {}, e3 = res['Écran 3'] || {};
  const moves = (e) => /^\d+:\d\d$/.test(e.a) && /^\d+:\d\d$/.test(e.b) && e.a !== e.b && e.running && e.asleep === false;
  const checks = [
    ['dock principal rangé et en veille', /plein écran : dock masqué/.test(log) && /PRINCIPAL-ASLEEP true/.test(log)],
    ['écran 2 : minuteur lancé, la tuile avance', moves(e2)],
    ['écran 3 : même minuteur, la tuile avance', moves(e3)],
    ['fin affichée sur l\'écran 3, notifiée une seule fois', e3.end === 'Terminé' && (log.match(/NOTIF-TEST AyBar · Minuteur/g) || []).length === 1],
    ['journal sans erreur', !log.split('\n').some((l) => BAD.test(l))],
  ];
  const bad = checks.filter(([, ok]) => !ok);
  if (bad.length) failed++;
  console.log(`${bad.length ? '✗' : '✓'} plein écran : docks des autres écrans à jour (${((Date.now() - t) / 1000).toFixed(1)} s)`);
  for (const [name] of bad) console.log('    échec : ' + name);
  if (bad.length) console.log('    résultats ' + JSON.stringify(res).slice(0, 600));
  for (const l of log.split('\n').filter((x) => BAD.test(x)).slice(0, 8)) console.log('    ' + l.slice(0, 300));
}
// À propos (Réglages) : logo et mot-symbole chargés depuis assets/, promesse, version, liens ; barre de marque sous le widget ouvert
{
  const dir = path.join(OUT, 'a-propos');
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({ welcomed: true }));
  const JS2 = `(async () => {
    const a = document.querySelector('#panel .ay-about');
    a.scrollIntoView(); await new Promise((r) => setTimeout(r, 300));
    const img = (s) => { const i = a.querySelector(s); return !!i && i.complete && i.naturalWidth > 0 && i.getBoundingClientRect().height > 0; };
    const mark = getComputedStyle(document.querySelector('.w-settings.active'), '::after');
    console.warn('A-PROPOS ' + JSON.stringify({ logo: img('.ay-logo'), wordmark: img('.ay-wordmark'), text: a.innerText,
      links: [...a.querySelectorAll('[data-url]')].map((l) => l.dataset.url), mark: mark.content !== 'none' && mark.width === '14px' }));
    return 1;
  })()`;
  const t = Date.now();
  spawnSync(electron, [...ARGS, '--user-data-dir=' + dir], {
    cwd: ROOT, timeout: 90e3, windowsHide: true, encoding: 'utf8',
    env: { ...process.env, ...(WIN ? {} : { AYBAR_FAKE: '1' }), AYBAR_SNAPSHOT: path.join(OUT, 'a-propos.png'), AYBAR_SNAPSHOT_PANEL: 'settings', AYBAR_SNAPSHOT_JS2: JS2, AYBAR_SNAPSHOT_DELAY: '5000' },
  });
  const log = fs.existsSync(path.join(dir, 'aybar.log')) ? fs.readFileSync(path.join(dir, 'aybar.log'), 'utf8') : '';
  let r = {};
  try { r = JSON.parse(/A-PROPOS (\{.*\})/.exec(log)[1]); } catch {}
  const { version, homepage } = require('../package.json');
  const checks = [
    ['logo et mot-symbole affichés', r.logo === true && r.wordmark === true],
    ['promesse et version', /Tout ton bureau, dans une barre calme\./.test(r.text) && String(r.text).includes('Version ' + version)],
    ['liens Site, Nouveautés, Signaler un souci', JSON.stringify(r.links) === JSON.stringify([homepage, homepage + '/releases', homepage + '/issues'])],
    ['barre de marque sous le widget ouvert', r.mark === true],
    ['journal sans erreur', !log.split('\n').some((l) => BAD.test(l))],
  ];
  const bad = checks.filter(([, ok]) => !ok);
  if (bad.length) failed++;
  console.log(`${bad.length ? '✗' : '✓'} à propos : logo, mot-symbole, version, liens (${((Date.now() - t) / 1000).toFixed(1)} s)`);
  for (const [name] of bad) console.log('    échec : ' + name);
  if (bad.length) console.log('    résultats ' + JSON.stringify(r).slice(0, 600));
}
// Notes (hors Windows ; sous Windows : robust-test.py) : la note survit à AyBar tué 1 s après la frappe, la copie
// notes.md existe ; « Mettre au clair » avec un faux Claude Code (dans le PATH) propose, remplace, puis Annuler la remet.
async function notesTest() {
  const dir = path.join(OUT, 'notes');
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(path.join(dir, 'bin'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({ welcomed: true }));
  fs.writeFileSync(path.join(dir, 'fake-claude.js'), `let s = ''; process.stdin.on('data', (d) => { s += d; }); process.stdin.on('end', () => {
    const note = (/<note>\\n([\\s\\S]*)\\n<\\/note>/.exec(s) || [, ''])[1];
    process.stdout.write(JSON.stringify({ type: 'result', is_error: false, result: '## Note\\n\\n- ' + note.trim() }) + '\\n'); });`);
  fs.writeFileSync(path.join(dir, 'bin', 'claude'), `#!/bin/sh\nexec "${process.execPath}" "${path.join(dir, 'fake-claude.js')}"\n`, { mode: 0o755 });
  const log = () => { try { return fs.readFileSync(path.join(dir, 'aybar.log'), 'utf8'); } catch { return ''; } };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const launch = (js2) => require('child_process').spawn(electron, [...ARGS, '--user-data-dir=' + dir], {
    cwd: ROOT, stdio: 'ignore', env: { ...process.env, AYBAR_FAKE: '1', PATH: path.join(dir, 'bin') + path.delimiter + process.env.PATH,
      AYBAR_SNAPSHOT: path.join(OUT, 'notes-kill.png'), AYBAR_SNAPSHOT_PANEL: 'notes', AYBAR_SNAPSHOT_QUIT: '0', AYBAR_SNAPSHOT_DELAY: '3000', AYBAR_SNAPSHOT_JS2: js2 } });
  const waitLog = async (re, s) => { for (let i = 0; i < s * 4; i++) { const m = re.exec(log()); if (m) return m; await sleep(250); } return null; };
  const stop = async (p, sig) => { p.kill(sig); for (let i = 0; i < 40 && p.exitCode === null && p.signalCode === null; i++) await sleep(250); await sleep(500); };
  const t = Date.now();
  const text = 'Note écrite puis AyBar tué ' + Date.now();
  let p = launch(`(() => { const ta = document.querySelector('.nt textarea'); ta.value = ${JSON.stringify(text)}; ta.dispatchEvent(new Event('input')); console.warn('NOTE-TYPED'); return 1; })()`);
  const typed = await waitLog(/NOTE-TYPED/, 40);
  await sleep(1000);
  await stop(p, 'SIGKILL');
  const file = fs.existsSync(path.join(dir, 'notes.md')) ? fs.readFileSync(path.join(dir, 'notes.md'), 'utf8') : '';
  p = launch(`(async () => {
    const w = (ms) => new Promise((r) => setTimeout(r, ms)), ta = document.querySelector('.nt textarea'), after = ta.value;
    document.querySelector('[data-ai]').click(); await w(2500);
    const prop = !!document.querySelector('.nt-ai [data-replace]');
    if (prop) document.querySelector('.nt-ai [data-replace]').click(); await w(300);
    const replaced = ta.value;
    const undo = document.querySelector('.undo-bar button'); if (undo) undo.click(); await w(300);
    console.warn('NOTE-RESULT', JSON.stringify({ after, prop, replaced, back: ta.value }));
    return 1; })()`);
  const m = await waitLog(/NOTE-RESULT (\{.*\})/, 40);
  await stop(p, 'SIGTERM');
  let r = {};
  try { r = JSON.parse(m[1].replace(/ \S+:\d+$/, '')); } catch {}
  const checks = [
    ['note tapée dans le panneau', !!typed],
    ['copie notes.md écrite avant l\'arrêt brutal', file === text],
    ['note retrouvée après AyBar tué (kill -9)', r.after === text],
    ['« Mettre au clair » : proposition puis Remplacer', r.prop === true && r.replaced === '## Note\n\n- ' + text],
    ['Annuler remet la note d\'avant', r.back === text],
    ['journal sans erreur', !log().split('\n').some((l) => BAD.test(l))],
  ];
  const bad = checks.filter(([, ok]) => !ok);
  console.log(`${bad.length ? '✗' : '✓'} notes : arrêt brutal, copie sur le disque, mise au clair (${((Date.now() - t) / 1000).toFixed(1)} s)`);
  for (const [name] of bad) console.log('    échec : ' + name);
  if (bad.length) console.log('    ' + JSON.stringify({ file, r }).slice(0, 400));
  return bad.length ? 1 : 0;
}

// Vocal Discord (hors Windows) : faux Discord (scripts/fake-discord.js, socket Unix + faux échange OAuth2).
// 1er lancement : guide, Client ID refusé, connexion (Autoriser), salon de 3 personnes, parole, micro, volume, clic droit.
// 2e lancement : Discord fermé puis ouvert => reconnexion seule avec jeton renouvelé (sans nouvel « Autoriser »), Quitter, Se déconnecter.
async function discordVoiceTest() {
  const fakeDiscord = require('./fake-discord');
  const dir = path.join(OUT, 'dv'), run = path.join(dir, 'run');
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(run, { recursive: true });
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({ welcomed: true, widgets: ['start', 'apps', 'discord', 'clock', 'settings'] }));
  const log = () => { try { return fs.readFileSync(path.join(dir, 'aybar.log'), 'utf8'); } catch { return ''; } };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const result = async (tag) => { for (let i = 0; i < 240; i++) { const m = new RegExp(tag + ' (\\{.*\\})').exec(log()); if (m) return JSON.parse(m[1].replace(/ \S+:\d+$/, '')); await sleep(250); } return {}; };
  const launch = (png, js2, tokenUrl) => new Promise((done) => {
    const p = require('child_process').spawn(electron, [...ARGS, '--user-data-dir=' + dir], { cwd: ROOT, stdio: 'ignore',
      env: { ...process.env, AYBAR_FAKE: '1', XDG_RUNTIME_DIR: run, AYBAR_DISCORD_TOKEN_URL: tokenUrl, AYBAR_SNAPSHOT: path.join(OUT, png), AYBAR_SNAPSHOT_PANEL: 'discord', AYBAR_SNAPSHOT_DELAY: '3000', AYBAR_SNAPSHOT_JS2: js2 } });
    const t = setTimeout(() => p.kill('SIGKILL'), 120e3);
    p.on('exit', () => { clearTimeout(t); done(); });
  });
  const t0 = Date.now();
  let fake = await fakeDiscord.start(run);
  const tokenUrl = fake.tokenUrl;
  const talk = setInterval(() => fake && fake.speak('200', true), 500);
  const js1 = `(async () => {
    const w = (ms) => new Promise((r) => setTimeout(r, ms)), q = (x) => document.querySelector(x), r = {};
    const until = async (f, s = 8) => { for (let i = 0; i < s * 10 && !f(); i++) await w(100); return !!f(); };
    r.setup = !!q('#panel .dc-setup');
    const p0 = q('#panel').getBoundingClientRect(), b0 = q('[data-v=login]').getBoundingClientRect();
    r.setupFits = p0.top >= 0 && p0.bottom <= innerHeight && b0.bottom <= p0.bottom && b0.height > 20;
    q('.dc-id').value = '42'; q('.dc-secret').value = 'x'; q('[data-v=login]').click(); await w(400);
    r.localError = q('.dc-err').textContent;
    q('.dc-id').value = '999999999999999999'; q('.dc-secret').value = 'x'; q('[data-v=login]').click();
    await until(() => q('.dc-msg.bad'));
    r.badId = q('.dc-msg.bad') ? q('.dc-msg.bad').textContent : '';
    q('[data-v=logout]').click(); await until(() => q('.dc-setup'));
    q('.dc-id').value = '${fake.CLIENT_ID}'; q('.dc-secret').value = '${fake.SECRET}'; q('[data-v=login]').click();
    r.joined = await until(() => q('.dc-ch'));
    r.channel = q('.dc-ch b').textContent + ' / ' + q('.dc-ch span').textContent;
    r.names = [...document.querySelectorAll('.dc-m .dc-mn')].map((n) => n.textContent);
    r.tomMuted = !!q('.dc-m[data-uid="300"] .dc-mi svg');
    r.talk = await until(() => q('.dc-m[data-uid="200"].talk'));
    const tile = q('.w-discord'), dot = q('.w-discord .dc-vc');
    r.dotOn = !!dot && !dot.classList.contains('off');
    const tr = tile.getBoundingClientRect(), dr = dot.getBoundingClientRect();
    r.dotInTile = dr.width === 9 && dr.left >= tr.left - 2 && dr.bottom <= tr.bottom + 2;
    r.tip = tile.dataset.tip;
    q('[data-v=mute]').click();
    r.muted = await until(() => q('[data-v=mute]').classList.contains('on') && q('.w-discord .dc-vc.off'));
    r.menu = AY.registry.get('discord').actions(tile).map((a) => a.label).slice(0, 3);
    const range = q('.dc-m[data-uid="200"] .dc-mv');
    range.value = 150; range.dispatchEvent(new Event('input')); await w(300);
    r.selfNoVolume = !q('.dc-m[data-uid="100"] .dc-mv');
    const av = q('.dc-m .dc-av').getBoundingClientRect(), pr = q('#panel').getBoundingClientRect();
    r.layout = av.width === 24 && av.height === 24 && [...document.querySelectorAll('.dc-m')].every((m) => m.getBoundingClientRect().height === 32) && pr.width === 320;
    console.warn('DV-1', JSON.stringify(r));
    return 1; })()`;
  await launch('discord-vocal.png', js1, tokenUrl);
  const r1 = await result('DV-1');
  const seen1 = fake.seen.slice();
  fake.close(); fake = null;
  const files = ['config.json', 'aybar.log'].map((f) => { try { return fs.readFileSync(path.join(dir, f), 'utf8'); } catch { return ''; } }).join('\n');
  const bin = fs.existsSync(path.join(dir, 'discord-voice.bin')) ? fs.readFileSync(path.join(dir, 'discord-voice.bin')).toString('latin1') : '';

  const js2 = `(async () => {
    const w = (ms) => new Promise((r) => setTimeout(r, ms)), q = (x) => document.querySelector(x), r = {};
    const until = async (f, s = 8) => { for (let i = 0; i < s * 10 && !f(); i++) await w(100); return !!f(); };
    r.closed = q('.dc-msg') ? q('.dc-msg').textContent : '';
    r.noDot = !q('.w-discord .dc-vc');
    console.warn('DV-CLOSED {}');
    r.back = await until(() => q('.dc-ch'), 25);
    q('[data-v=leave]').click();
    r.left = await until(() => !q('.dc-ch') && /aucun salon/.test((q('.dc-msg') || {}).textContent));
    r.leftMenu = AY.registry.get('discord').actions(q('.w-discord')).some((a) => /micro|vocal/.test(a.label));
    q('[data-v=logout]').click();
    r.loggedOut = await until(() => q('.dc-setup'));
    console.warn('DV-2', JSON.stringify(r));
    return 1; })()`;
  const second = launch('discord-vocal-2.png', js2, tokenUrl);
  await result('DV-CLOSED');
  await sleep(1500);
  fake = await fakeDiscord.start(run, { expired: true, port: new URL(tokenUrl).port });
  await second;
  const r2 = await result('DV-2');
  const seen2 = fake.seen.slice();
  clearInterval(talk);
  fake.close();
  const checks = [
    ['guide affiché (bouton visible dans la fenêtre), Client ID mal formé refusé', r1.setup && r1.setupFits && /Client ID invalide/.test(r1.localError)],
    ['Client ID refusé par Discord (4000)', /Client ID invalide/.test(r1.badId)],
    ['connexion : Autoriser puis échange du code', r1.joined && seen1.filter((c) => c === 'AUTHORIZE').length === 1 && seen1.includes('token authorization_code')],
    ['salon, serveur et 3 personnes', r1.channel === 'Général / Les copains' && JSON.stringify(r1.names) === JSON.stringify(['Ayman (toi)', 'Lina 🎮', 'tom'])],
    ['micro coupé de tom, anneau de parole de Lina', r1.tomMuted && r1.talk],
    ['point vert sur la tuile, infobulle « En vocal »', r1.dotOn && r1.dotInTile && /En vocal : Général/.test(r1.tip)],
    ['bouton Micro : coupé (bouton et point rouge)', r1.muted && seen1.includes('SET_VOICE_SETTINGS')],
    ['clic droit : micro, sourdine, quitter', JSON.stringify(r1.menu) === JSON.stringify(['Rétablir le micro', 'Sourdine', 'Quitter le vocal'])],
    ['volume par personne (pas pour soi)', seen1.includes('volume 200 150') && r1.selfNoVolume],
    ['mesures : avatars 24 px, lignes 32 px, panneau 320 px', r1.layout],
    ['secret et jetons absents de config.json et du journal, fichier chiffré', !/secret-de-test|jeton-/.test(files) && bin.length > 20 && !/secret-de-test|jeton-|clientSecret/.test(bin)],
    ['Discord fermé : message, pas de point', /Discord est fermé/.test(r2.closed) && r2.noDot],
    ['Discord ouvert : reconnexion seule, jeton renouvelé, sans Autoriser', r2.back && seen2.includes('token refresh_token') && !seen2.includes('AUTHORIZE')],
    ['Quitter le vocal', r2.left && seen2.includes('SELECT_VOICE_CHANNEL') && r2.leftMenu === false],
    ['Se déconnecter efface tout', r2.loggedOut && !fs.existsSync(path.join(dir, 'discord-voice.bin'))],
    ['journal sans erreur', !log().split('\n').some((l) => BAD.test(l))],
  ];
  const bad = checks.filter(([, ok]) => !ok);
  console.log(`${bad.length ? '✗' : '✓'} vocal Discord : faux RPC, connexion, salon, micro, reconnexion, déconnexion (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
  for (const [name] of bad) console.log('    échec : ' + name);
  if (bad.length) console.log('    ' + JSON.stringify({ r1, r2, seen1, seen2 }).slice(0, 1500));
  return bad.length ? 1 : 0;
}

(async () => {
  if (!WIN) failed += await notesTest();
  if (!WIN) failed += await discordVoiceTest();
  console.log(failed ? `${failed} échec(s)` : `Tout est bon. Captures dans ${OUT}`);
  process.exit(failed ? 1 : 0);
})();
