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
  // widget Raccourcis : noms de touches (français ou anglais) -> codes Windows
  const { parseKeys, toAccel } = require('../src/main/features/deck/keys');
  assert.strictEqual(toAccel('Ctrl+Alt+M'), 'Control+Alt+M');
  assert.strictEqual(toAccel('Win+Maj+PavNum5'), 'Super+Shift+num5');
  assert.strictEqual(toAccel('F13'), 'F13');
  assert.strictEqual(toAccel('Ctrl+Truc'), '');
  assert.deepStrictEqual(parseKeys('Ctrl+Maj+M').vks, [0x11, 0x10, 0x4d]);
  assert.deepStrictEqual(parseKeys('win+shift+s').vks, [0x5b, 0x10, 0x53]);
  assert.deepStrictEqual(parseKeys('Ctrl+Alt+F9').vks, [0x11, 0x12, 0x78]);
  assert.deepStrictEqual(parseKeys('Alt+PgPréc').vks, [0x12, 0x21]);
  assert.strictEqual(parseKeys('Ctrl+Truc').bad, 'Truc');
  // moteur du widget Calcul (rendu, sans DOM)
  const box = { window: {} };
  for (const f of ['calc-units', 'calc-dates', 'calc-engine']) require('vm').runInNewContext(fs.readFileSync(path.join(ROOT, 'src', 'renderer', 'js', f + '.js'), 'utf8'), box);
  const calc = (s, o) => box.window.AyCalc.evaluate(s, o);
  assert.strictEqual(calc('(12 + 8) × 3').copy, '60');
  assert.strictEqual(calc('0,1 + 0,2').copy, '0,3');
  assert.strictEqual(calc('200 + 10 %').value, 220);
  assert.strictEqual(calc('15 % de 80').value, 12);
  assert.strictEqual(calc('20 °C en °F').text, '68 °F');
  assert.strictEqual(calc('1 Go en Mo').value, 1024);
  assert.ok(calc('5 kg en km').error && calc('1/0').error && calc('(1+2').error);
  // Calculatrice complète : fonctions, angles, bases, écritures, variables, ans, unités, dates
  assert.strictEqual(calc('3x4').value, 12);
  assert.strictEqual(calc('sin(30)').value, 0.5);
  assert.strictEqual(calc('cos(180)').value, -1);
  assert.strictEqual(calc('sin(pi/2)', { angle: 'rad' }).value, 1);
  assert.strictEqual(calc('asin(1)').value, 90);
  assert.ok(calc('tan(90)').error);
  assert.strictEqual(calc('max(3; 9; 2)').value, 9);
  assert.strictEqual(calc('log(8; 2)').value, 3);
  assert.strictEqual(calc('racine(-8; 3)').value, -2);
  assert.strictEqual(calc('-7 mod 3').value, 2);
  assert.strictEqual(calc('ncr(5; 2)').value, 10);
  assert.strictEqual(calc('pgcd(12; 18)').value, 6);
  assert.strictEqual(calc('2√9 + 3²').value, 15);
  assert.strictEqual(calc('0xFF + 0b1').value, 256);
  assert.strictEqual(calc('255 en hex').text, '0xFF');
  assert.strictEqual(calc('0,375 en fraction').text, '3/8');
  assert.strictEqual(calc('360 en facteurs').text, '2³ × 3² × 5');
  assert.strictEqual(calc('2026 en romain').text, 'MMXXVI');
  assert.strictEqual(calc('de 80 à 100').text, '+25 %');
  assert.ok(calc('1/3').alts.some((a) => a.text === '1/3') && calc('pi/2').alts.some((a) => a.text === 'π/2'));
  assert.strictEqual(calc('tva = 20').assign, 'tva');
  assert.ok(calc('pi = 3').error && calc('x = 5 km').error);
  assert.strictEqual(calc('100 × (1 + tva %)', { vars: { tva: 20 } }).value, 120);
  assert.strictEqual(calc('2x', { vars: { x: 4 } }).value, 8);
  assert.strictEqual(calc('ans × 2', { ans: 21 }).value, 42);
  assert.ok(calc('si').partial && !calc('sinus(2)').partial);
  assert.strictEqual(calc('5000 s en hms').text, '1 h 23 min 20 s');
  assert.strictEqual(calc('1 h 30 min en min').value, 90);
  assert.strictEqual(calc('1 Gbit/s en Mo/s').value, 125);
  assert.strictEqual(calc('6 pi en m').value, 1.8288);
  assert.strictEqual(calc('49,90 € × 3').text, '149,7 €');
  const D = box.window.AyCalcDates, now = new Date(2026, 11, 19, 15);
  assert.strictEqual(D.evaluate('jusqu\'à noël', now).value, 6);
  assert.strictEqual(D.evaluate('jusqu\'au 14/02', now).value, 57);
  assert.strictEqual(D.evaluate('âge 14/07/1989', now).value, 37);
  assert.strictEqual(D.evaluate('entre 01/03 et 15/04', now).value, 45);
  assert.strictEqual(D.evaluate('31/01/2026 + 1 mois', now).copy, '28/02/2026');
  assert.strictEqual(D.evaluate('dans 90 jours', now).copy, '19/03/2027');
  assert.ok(D.evaluate('25/12', now) === null && D.evaluate('1/2/24', now) === null && calc('25/12').copy === '2,08333333');
  // apps au démarrage : ce qui est protégé (Windows, pilote, sécurité, anti-triche, AyBar), impact mesuré, nom affiché
  const SR = require('../src/main/features/system/startup-rules');
  const senv = { windir: 'C:\\Windows', self: 'C:\\Apps\\AyBar\\AyBar.exe' };
  const sit = (o) => ({ id: 'run:user:' + o.name, source: 'run', scope: 'user', cmd: '', company: '', desc: '', on: true, ...o });
  const prot = (o) => SR.protectOf(sit(o), senv);
  assert.strictEqual(prot({ name: 'Steam', path: 'C:\\Program Files (x86)\\Steam\\steam.exe', company: 'Valve Corporation' }), '');
  assert.strictEqual(prot({ name: 'OneDrive', path: 'C:\\Program Files\\Microsoft OneDrive\\OneDrive.exe', company: 'Microsoft Corporation' }), '');
  assert.strictEqual(prot({ name: 'BigData', path: 'C:\\Apps\\bd\\bd.exe', company: 'Big Data Corp', desc: 'IntelliJ reset tool' }), '');
  assert.strictEqual(prot({ name: 'ctfmon', path: 'C:\\WINDOWS\\system32\\ctfmon.exe' }), 'windows');
  assert.strictEqual(prot({ name: 'Office', source: 'service', path: 'C:\\Program Files\\Common Files\\microsoft shared\\ClickToRun\\OfficeClickToRun.exe', company: 'Microsoft Corporation' }), 'windows');
  assert.strictEqual(prot({ name: 'RtkAudUService', path: 'C:\\Windows\\System32\\DriverStore\\FileRepository\\r\\RtkAudUService64.exe', company: 'Realtek Semiconductor' }), 'driver');
  assert.strictEqual(prot({ name: 'SynTPEnh', path: 'C:\\Program Files\\Synaptics\\SynTP\\SynTPEnh.exe' }), 'driver');
  assert.strictEqual(prot({ name: 'MBAMService', source: 'service', path: 'C:\\Program Files\\Malwarebytes\\Anti-Malware\\MBAMService.exe', company: 'Malwarebytes' }), 'security');
  assert.strictEqual(prot({ name: 'EasyAntiCheat', path: 'C:\\Program Files (x86)\\EasyAntiCheat\\EasyAntiCheat.exe' }), 'anticheat');
  assert.strictEqual(prot({ name: 'electron.app.Electron', path: 'C:\\Apps\\AyBar\\AyBar.exe' }), 'aybar');
  assert.strictEqual(SR.protectOf(sit({ id: 'xdg:nm-applet.desktop', source: 'xdg', name: 'Network', path: '/usr/bin/nm-applet' }), senv), 'session');
  // impact : processus du dossier propre à l'app (Discord lancé par Update.exe), jamais tout un dossier partagé
  const sprocs = [{ path: 'C:\\Users\\d\\AppData\\Local\\Discord\\app-1.0\\Discord.exe', mem: 300 * 1048576, cpu: 12 }, { path: 'C:\\Program Files\\Other\\o.exe', mem: 2e9, cpu: 999 },
    { path: '/usr/bin/other', mem: 2e9, cpu: 999 }, { path: '/usr/bin/tool', mem: 20 * 1048576, cpu: 2 }];
  assert.deepStrictEqual(SR.impactOf(sit({ name: 'Discord', path: 'C:\\Users\\d\\AppData\\Local\\Discord\\Update.exe' }), sprocs, senv), { level: 3, mem: 300 * 1048576, cpu: 12, n: 1 });
  assert.deepStrictEqual(SR.impactOf(sit({ name: 'Tool', path: 'C:\\Program Files\\tool.exe' }), sprocs, senv), { level: 0, mem: 0, cpu: 0, n: 0 });
  assert.deepStrictEqual(SR.impactOf(sit({ name: 'tool', path: '/usr/bin/tool' }), sprocs, senv), { level: 1, mem: 20 * 1048576, cpu: 2, n: 1 });
  const sb = SR.build({ items: [sit({ name: 'com.squirrel.Teams.Teams', desc: 'Microsoft Teams', path: 'C:\\T\\Update.exe' }), sit({ name: 'Discord', desc: 'Update', path: 'C:\\Users\\d\\AppData\\Local\\Discord\\Update.exe' })], procs: sprocs }, senv);
  assert.deepStrictEqual(sb.items.map((x) => [x.title, x.impact.level]), [['Discord', 3], ['Microsoft Teams', 0]]);
  // moteur de l'agenda (rendu, sans DOM) : dates injectées
  const cbox = { window: {} };
  require('vm').runInNewContext(fs.readFileSync(path.join(ROOT, 'src', 'renderer', 'js', 'calendar-engine.js'), 'utf8'), cbox);
  // J : tableaux du contexte vm comparés par valeur
  const C = cbox.window.AyCal, J = (x) => JSON.parse(JSON.stringify(x)), at = (y, mo, d, h = 0, mi = 0) => new Date(y, mo - 1, d, h, mi).getTime();
  // anniversaire annuel : prochaine date l'an prochain, âge, rappels le jour même à 9 h et la veille
  const lea = { id: 'lea', title: 'Léa', date: '2001-03-14', time: '', kind: 'birthday', year: 2001 };
  assert.strictEqual(C.next(lea, '2026-12-01'), '2027-03-14');
  assert.strictEqual(C.birthdayLine(lea, '2027-03-14', '2027-03-14'), "Léa a 26 ans aujourd'hui");
  assert.strictEqual(C.title(lea, true), 'Anniv. de Léa');
  assert.deepStrictEqual(J(C.due([lea], at(2027, 3, 13, 8, 59), at(2027, 3, 13, 9, 0), 10).map((r) => r.id)), ['lea@2027-03-14#1440']);
  assert.deepStrictEqual(J(C.due([lea], at(2027, 3, 14, 8, 59), at(2027, 3, 14, 9, 1), 10).map((r) => r.id)), ['lea@2027-03-14#0']);
  assert.deepStrictEqual(J(C.occurrences({ id: 'i', title: 'Inès', date: '2000-02-29', kind: 'birthday' }, '2027-01-01', '2028-12-31')), ['2027-02-28', '2028-02-29']);
  // « le 2e mardi » de chaque mois, export .ics relu par le lecteur iCal du processus principal
  const club = { id: 'club', title: 'Club', date: '2026-12-08', time: '18:30', repeat: { freq: 'monthly', by: 'nth', n: 2 } };
  assert.deepStrictEqual(J(C.occurrences(club, '2026-12-01', '2027-03-31')), ['2026-12-08', '2027-01-12', '2027-02-09', '2027-03-09']);
  assert.strictEqual(C.repeatLabel(club), 'Chaque mois, le 2e mardi');
  const ics = C.toICS([club, lea], at(2026, 12, 1));
  assert.ok(/RRULE:FREQ=MONTHLY;BYDAY=2TU/.test(ics) && /RRULE:FREQ=YEARLY/.test(ics));
  const back = require('../src/main/features/calendar/ical').parse(ics, new Date(2026, 11, 1), new Date(2027, 2, 31)).filter((e) => e.title === 'Club');
  assert.deepStrictEqual(back.map((e) => new Date(e.start).getDate()), [8, 12, 9, 9]);
  assert.deepStrictEqual(J(C.occurrences({ id: 'x', title: 'x', date: '2026-12-29', time: '', repeat: { freq: 'monthly', by: 'nth', n: -1 } }, '2027-01-01', '2027-03-31')), ['2027-01-26', '2027-02-23', '2027-03-30']);
  // semaine (lundi et jeudi) jusqu'à une date, date retirée (« cette fois seulement »)
  assert.deepStrictEqual(J(C.occurrences({ id: 's', title: 's', date: '2026-12-01', time: '19:00', repeat: { freq: 'weekly', days: [1, 4], until: '2026-12-14' }, skip: ['2026-12-07'] }, '2026-11-01', '2027-01-31')), ['2026-12-03', '2026-12-10', '2026-12-14']);
  // rattrapage : un rappel passé pendant qu'AyBar était fermé ressort une fois (fenêtre depuis la dernière vérification)
  const rdv = { id: 'rdv', title: 'Dentiste', date: '2026-12-02', time: '10:00', reminders: [10, 0] };
  assert.deepStrictEqual(J(C.due([rdv], at(2026, 12, 2, 8), at(2026, 12, 2, 11), 10).map((r) => r.id)), ['rdv@2026-12-02#10', 'rdv@2026-12-02#0']);
  assert.deepStrictEqual(J(C.due([rdv], at(2026, 12, 2, 11), at(2026, 12, 2, 12), 10)), []);
  // contacts .vcf : anniversaires avec ou sans année (iCloud : X-APPLE-OMIT-YEAR)
  assert.deepStrictEqual(J(C.parseVcf('BEGIN:VCARD\r\nFN:Léa Martin\r\nBDAY:2001-03-14\r\nEND:VCARD\r\nBEGIN:VCARD\r\nN:Durand;Paul;;;\r\nitem1.BDAY;X-APPLE-OMIT-YEAR=1604:1604-07-02\r\nEND:VCARD\r\nBEGIN:VCARD\r\nFN:Sans date\r\nEND:VCARD')),
    [{ title: 'Léa Martin', date: '2001-03-14', year: 2001 }, { title: 'Paul Durand', date: '2000-07-02', year: null }]);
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
  : ['', ...(WIN ? ['search'] : []), 'agenda', 'claude', 'status', 'network', 'settings', 'timer', 'todos', 'brightness', 'screentime', 'chatgpt', 'gemini', 'cursor', 'timeline', 'recycle', 'awake', 'snippets', 'calc', 'everything', 'gpu', 'media', 'discord', 'notes', 'lueur', 'move', 'cinema', 'airpods'];
const BAD = /\bERR\b|Icône inconnue|uncaught|render-process-gone|renderer error|TypeError|ReferenceError|is not a function|is not defined|compilation impossible|illisible/i;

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
// Trois écrans (deux docks secondaires simulés) : chaque dock a sa barre, « Barre d'un autre écran » marche,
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
      document.querySelector('#edit-tray [data-tab="bars"]').click(); await wait(300);
      opened = !document.querySelector('#edit-tray .et-bars').hidden && !!document.querySelector('#edit-tray .et-copy-list');
      [...document.querySelectorAll('#edit-tray .et-copy-list .eb-row')].find((r) => r.textContent.trim().startsWith('Écran 2')).querySelector('[data-copy]').click();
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
// Barres enregistrées (3 écrans simulés) : enregistrer la barre principale, l'appliquer sur l'écran 2 (Annuler, puis de nouveau,
// coche du clic droit, barre plein écran créée et modifiée),
// renommer, supprimer puis Annuler sur l'écran 3, fichier .aybar relu (widgets inconnus ignorés, fichiers invalides refusés),
// et tout tient après un redémarrage. (La boîte de dialogue Windows : scripts/robust-test.py.)
{
  const dir = path.join(OUT, 'barres');
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const seenWidgets = ['claude', 'timer', 'agenda', 'status', 'media', 'taskview', 'discord', 'settings@secondary', 'battery@tray', 'battery@right'];
  const main = ['start', 'apps', 'deck', 'cpu', 'ram', 'clock', 'settings'], sec = ['start', 'apps', 'clock', 'settings'];
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({ widgets: main, widgetsSecondary: sec, iconWidgets: ['cpu'], deckBar: 2, deckBarSecondary: 0,
    seenWidgets, welcomed: true }));
  const H = `const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const until = async (ok, ms = 4000) => { for (const t = Date.now(); !ok() && Date.now() - t < ms;) await wait(100); return !!ok(); };
    const ids = () => [...document.querySelectorAll('#dock > .w')].map((n) => n.dataset.id).filter(Boolean).join(',');
    const B = (act, title) => [...document.querySelectorAll('.eb-list li')].find((li) => li.querySelector('b').textContent === title)?.querySelector('[data-b="' + act + '"]');
    const click = async (find, what) => { if (!(await until(find))) throw new Error('absent : ' + what); find().click(); };
    const tap = (sel) => click(() => document.querySelector(sel), sel), tapB = (act, title) => click(() => B(act, title), act + ' ' + title);
    const name = async (t) => { const f = document.querySelector('.eb-name'); f.querySelector('input').value = t; f.requestSubmit(); await wait(700); };
    const rows = () => [...document.querySelectorAll('.eb-list li b')].map((n) => n.textContent).join(',');
    const open = async () => { AY.editDock(true, 'bars'); await wait(900); };`;
  const PRIM = `(async () => { ${H}
    await open();
    const r = { empty: !!document.querySelector('.eb-empty') };
    await tap('[data-b="new"]'); await wait(100);
    await name('   '); r.noName = (document.querySelector('.eb-msg.bad') || {}).textContent || '';
    await name('Travail'); r.rows = rows(); r.here = !!document.querySelector('.eb-list li em');
    const t = document.querySelector('#edit-tray').getBoundingClientRect();
    r.inside = t.top >= 0 && [...document.querySelectorAll('.eb-list li')].every((li) => li.scrollWidth <= li.clientWidth + 1);
    AY.editDock(false); await wait(300);
    console.warn('BARRES-PRINCIPAL ' + JSON.stringify(r));
  })()`;
  const SEC = `(async () => { ${H}
    const me = (await window.ay.screens()).find((s) => s.mine), r = { name: me.name };
    await open(); await until(() => document.querySelector('.eb-list li')); // la barre enregistrée arrive par la config
    if (me.name === 'Écran 2') {
      await tapB('apply', 'Travail'); await wait(900);
      r.applied = ids(); r.undo = !!document.querySelector('#edit-tray .undo-bar');
      await tap('#edit-tray .undo-bar button'); await wait(900);
      r.undone = ids();
      await tapB('apply', 'Travail'); await wait(900);
      r.again = ids(); r.here = !!document.querySelector('.eb-list li em');
      // clic droit : la barre affichée est cochée
      await until(() => AY._.barMenuActs().some((a) => a.checked));
      r.menu = AY._.barMenuActs().map((a) => a.label + (a.checked ? '*' : '')).join(',');
      // barre plein écran : créée puis modifiée (bandeau, ajout dans elle seule), puis retour à la barre habituelle
      await tap('[data-b="fsnew"]');
      r.fsBanner = await until(() => document.querySelector('#edit-tray .et-fsbar') && AY._.fsPreview);
      await tap('#edit-tray [data-tab="widgets"]'); await wait(200);
      await tap('#edit-tray [data-add="notes"]'); await until(() => ids().includes('notes'));
      r.fsDock = ids();
      await tap('#edit-tray .et-fsback'); await until(() => !ids().includes('notes'));
      r.fsBack = ids(); r.fsBannerGone = !document.querySelector('#edit-tray .et-fsbar');
    } else {
      await tapB('rename', 'Travail'); await wait(100); await name('Bureau');
      await tap('[data-b="new"]'); await wait(100); await name('Jeu');
      r.rows = rows();
      await tapB('del', 'Jeu'); await wait(800); r.afterDel = rows();
      await tap('#edit-tray .undo-bar button'); await wait(800); r.restored = rows();
      const K = AY._, file = K.barFile({ title: 'Partagée', created: Date.now(), widgets: ['start', 'inconnu-x', 'cpu', 'cpu', 'settings'], iconWidgets: ['cpu'], deckBar: 9 });
      const p = K.parseBarFile(file);
      r.file = JSON.parse(file); r.parsed = p;
      r.errs = [K.parseBarFile('pas du json'), K.parseBarFile('{"aybar":1,"config":{}}'), K.parseBarFile('{"aybar":"barre","version":2,"widgets":["cpu"]}'),
        K.parseBarFile('{"aybar":"barre","version":1,"widgets":["zz"]}')].map((x) => x.error || '');
    }
    AY.editDock(false); await wait(300);
    return r;
  })()`;
  const run = (png, prim, sec) => {
    spawnSync(electron, [...ARGS, '--user-data-dir=' + dir], {
      cwd: ROOT, timeout: 90e3, windowsHide: true, encoding: 'utf8',
      env: { ...process.env, AYBAR_FAKE: '1', AYBAR_FAKE_SECONDARY: '2', AYBAR_SNAPSHOT: path.join(OUT, png), AYBAR_SNAPSHOT_JS: prim, AYBAR_SNAPSHOT_SEC_JS: sec, AYBAR_SNAPSHOT_DELAY: '6000' },
    });
    const log = fs.existsSync(path.join(dir, 'aybar.log')) ? fs.readFileSync(path.join(dir, 'aybar.log'), 'utf8') : '';
    const prin = (log.match(/BARRES-PRINCIPAL (\{.*\})/g) || []).map((l) => JSON.parse(l.slice(l.indexOf('{')))).pop() || {};
    const secs = Object.fromEntries([...log.matchAll(/snapshot écran \S+ (\{.*\})$/gm)].map((m) => JSON.parse(m[1])).map((r) => [r.name, r]));
    let c = {};
    try { c = JSON.parse(fs.readFileSync(path.join(dir, 'config.json'), 'utf8')); } catch {}
    return { prin, secs, log, c };
  };
  const t = Date.now();
  const a = run('barres.png', PRIM, SEC);
  const b = run('barres-2.png', `(async () => { ${H} await open(); console.warn('BARRES-PRINCIPAL ' + JSON.stringify({ rows: rows(), dock: ids() })); })()`, 'null');
  const p = a.prin, e2 = a.secs['Écran 2'] || {}, e3 = a.secs['Écran 3'] || {}, c = b.c;
  const k2 = Object.keys(c.widgetsScreens || {}).find((k) => JSON.stringify(c.widgetsScreens[k]) === JSON.stringify(main));
  const pr = e3.parsed || {};
  const checks = [
    ['état vide, nom obligatoire, « Travail » enregistrée et marquée « sur cet écran »', p.empty && /Donne un nom/.test(p.noName) && p.rows === 'Travail' && p.here && p.inside],
    ['écran 2 : Appliquer met la barre principale, Annuler la retire, de nouveau Appliquer', e2.applied === main.join(',') && e2.undo && e2.undone === sec.join(',') && e2.again === main.join(',') && e2.here],
    ['écran 2 : clic droit, la barre affichée est cochée', e2.menu === 'Travail*'],
    ['écran 2 : barre plein écran créée, bandeau, widget ajouté dans elle seule, retour à la barre habituelle', e2.fsBanner === true
      && e2.fsDock === 'start,apps,deck,cpu,ram,clock,notes,settings' && e2.fsBack === main.join(',') && e2.fsBannerGone === true],
    ['écran 3 : renommer, enregistrer, supprimer puis Annuler', e3.rows === 'Bureau,Plein écran,Jeu' && e3.afterDel === 'Bureau,Plein écran' && e3.restored === 'Bureau,Plein écran,Jeu'],
    ['fichier .aybar : versionné, widget inconnu ignoré et listé, doublon retiré, 4 boutons au plus', e3.file && e3.file.aybar === 'barre' && e3.file.version === 1
      && pr.bar && pr.bar.widgets.join(',') === 'start,cpu,settings' && String(pr.unknown) === 'inconnu-x' && pr.bar.deckBar === 4 && pr.bar.title === 'Partagée'],
    ['fichiers refusés avec un message clair (abîmé, sauvegarde complète, version plus récente, aucun widget connu)', (e3.errs || []).length === 4
      && /abîmé/.test(e3.errs[0]) && /sauvegarde complète/.test(e3.errs[1]) && /plus récente/.test(e3.errs[2]) && /Aucun widget/.test(e3.errs[3])],
    ['relance : 3 barres gardées, écran 2 garde la barre appliquée (icône seule et 2 boutons Raccourcis) et sa barre plein écran, barre principale intacte', b.prin.rows === 'Bureau,Plein écran,Jeu'
      && !!k2 && JSON.stringify(c.iconWidgetsScreens[k2]) === '["cpu"]' && c.deckBarScreens[k2] === 2 && JSON.stringify(c.widgets) === JSON.stringify(main) && b.prin.dock === main.join(',')
      && (c.savedBars || []).some((x) => x.id === (c.fsBarScreens || {})[k2] && x.widgets.includes('notes'))],
    ['barre enregistrée sans donnée privée (widgets, icônes seules, boutons Raccourcis)', (c.savedBars || []).length === 3
      && c.savedBars.every((x) => JSON.stringify(Object.keys(x).sort()) === '["created","deckBar","iconWidgets","id","title","widgets"]') && c.savedBars[0].deckBar === 2],
    ['journal sans erreur', ![a.log, b.log].some((l) => l.split('\n').some((x) => BAD.test(x)))],
  ];
  const bad = checks.filter(([, ok]) => !ok);
  if (bad.length) failed++;
  console.log(`${bad.length ? '✗' : '✓'} barres enregistrées : enregistrer, appliquer sur un autre écran, Annuler, renommer, supprimer, fichier .aybar, relance (${((Date.now() - t) / 1000).toFixed(1)} s)`);
  for (const [n] of bad) console.log('    échec : ' + n);
  if (bad.length) console.log('    ' + JSON.stringify({ p, e2, e3, rows: b.prin, saved: c.savedBars }).slice(0, 2500));
  for (const l of [a.log, b.log].join('\n').split('\n').filter((x) => BAD.test(x)).slice(0, 8)) console.log('    ' + l.slice(0, 300));
}
// Icône seule propre à chaque barre (3 écrans simulés) : une config d'avant (réglage commun) garde son affichage partout,
// le pied du panneau change seulement la barre où on clique, et tout tient après un redémarrage.
{
  const dir = path.join(OUT, 'icone-seule');
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const seenWidgets = ['claude', 'timer', 'agenda', 'status', 'media', 'taskview', 'discord', 'settings@secondary', 'battery@tray', 'battery@right'];
  const bar = ['start', 'apps', 'cpu', 'ram', 'clock', 'settings'];
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({ widgets: bar, widgetsSecondary: bar, iconWidgets: ['cpu'], seenWidgets, welcomed: true }));
  const STATE = `const pinned = () => [...document.querySelectorAll('#dock > .w[data-pin-fold]')].map((n) => n.dataset.id).sort().join(',');`;
  // pied du panneau : bouton « Normal » ou « Icône seule » de la tuile id ; renvoie l'état du pied avant le clic
  const PICK = `const pick = async (id, label) => {
    AY.togglePanel(id, document.querySelector('.w-' + id), true); await wait(700);
    const f = document.querySelector('#panel .pview'), on = f && f.querySelector('button.on').textContent;
    [...f.querySelectorAll('button')].find((b) => b.textContent === label).click(); await wait(900);
    const last = document.querySelector('#panel').lastElementChild === f;
    AY.closePanel(); await wait(300);
    return { on, last };
  };`;
  const run = (png, prim, sec) => {
    spawnSync(electron, [...ARGS, '--user-data-dir=' + dir], {
      cwd: ROOT, timeout: 90e3, windowsHide: true, encoding: 'utf8',
      env: { ...process.env, AYBAR_FAKE: '1', AYBAR_FAKE_SECONDARY: '2', AYBAR_SNAPSHOT: path.join(OUT, png), AYBAR_SNAPSHOT_JS: prim, AYBAR_SNAPSHOT_SEC_JS: sec, AYBAR_SNAPSHOT_DELAY: '6000' },
    });
    const log = fs.existsSync(path.join(dir, 'aybar.log')) ? fs.readFileSync(path.join(dir, 'aybar.log'), 'utf8') : '';
    const prin = (log.match(/ICONE-PRINCIPAL (\{.*\})/g) || []).map((l) => JSON.parse(l.slice(l.indexOf('{')))).pop() || {};
    const secs = Object.fromEntries([...log.matchAll(/snapshot écran \S+ (\{.*\})$/gm)].map((m) => JSON.parse(m[1])).map((r) => [r.name, r]));
    return { prin, secs, log };
  };
  const t = Date.now();
  // 1er lancement : barre principale, Ram passe en icône seule ; écran 2, Processeur revient en normal
  const a = run('icone-seule-1.png', `(async () => { const wait = (ms) => new Promise((r) => setTimeout(r, ms)); ${STATE} ${PICK}
    const before = pinned(), r = await pick('ram', 'Icône seule'), clock = (AY.togglePanel('clock', document.querySelector('.w-clock'), true), await wait(600), !!document.querySelector('#panel .pview'));
    AY.closePanel(); await wait(300);
    console.warn('ICONE-PRINCIPAL ' + JSON.stringify({ before, ram: r, after: pinned(), clock }));
  })()`, `(async () => { const wait = (ms) => new Promise((r) => setTimeout(r, ms)); ${STATE} ${PICK}
    const me = (await window.ay.screens()).find((s) => s.mine), before = pinned();
    const r = me.name === 'Écran 2' ? await pick('cpu', 'Normal') : null;
    return { name: me.name, before, cpu: r, after: pinned() };
  })()`);
  const cfg1 = JSON.parse(fs.readFileSync(path.join(dir, 'config.json'), 'utf8'));
  // 2e lancement : chaque barre a gardé son réglage
  const STATE_ONLY = `(async () => { ${STATE} return { name: (await window.ay.screens()).find((s) => s.mine).name, after: pinned() }; })()`;
  const b = run('icone-seule-2.png', `(async () => { ${STATE} console.warn('ICONE-PRINCIPAL ' + JSON.stringify({ after: pinned() })); })()`, STATE_ONLY);
  const e2 = a.secs['Écran 2'] || {}, e3 = a.secs['Écran 3'] || {};
  const checks = [
    ['config d\'avant : Processeur en icône seule sur les 3 barres', a.prin.before === 'cpu' && e2.before === 'cpu' && e3.before === 'cpu'],
    ['pied du panneau : état juste, toujours en bas, absent pour l\'horloge', a.prin.ram && a.prin.ram.on === 'Normal' && a.prin.ram.last && e2.cpu && e2.cpu.on === 'Icône seule' && a.prin.clock === false],
    ['barre principale seule changée par son pied', a.prin.after === 'cpu,ram' && e2.before === 'cpu' && e3.before === 'cpu'],
    ['écran 2 seul changé par son pied', e2.after === '' && e3.after === 'cpu'],
    ['config enregistrée par barre', JSON.stringify(cfg1.iconWidgets) === '["cpu","ram"]' && JSON.stringify(cfg1.iconWidgetsSecondary) === '["cpu"]'
      && JSON.stringify(Object.values(cfg1.iconWidgetsScreens || {})) === '[[]]'],
    ['après redémarrage : chaque barre garde son réglage', b.prin.after === 'cpu,ram' && (b.secs['Écran 2'] || {}).after === '' && (b.secs['Écran 3'] || {}).after === 'cpu'],
    ['journal sans erreur', ![a.log, b.log].some((l) => l.split('\n').some((x) => BAD.test(x)))],
  ];
  const bad = checks.filter(([, ok]) => !ok);
  if (bad.length) failed++;
  console.log(`${bad.length ? '✗' : '✓'} icône seule par barre (${((Date.now() - t) / 1000).toFixed(1)} s)`);
  for (const [name] of bad) console.log('    échec : ' + name);
  if (bad.length) console.log('    résultats ' + JSON.stringify({ a: [a.prin, a.secs], b: [b.prin, b.secs] }).slice(0, 900));
}
// Raccourcis dans la barre, propres à chaque écran (3 écrans simulés) : une config d'avant (réglage commun) garde ses
// 2 boutons partout ; « Dans cette barre » de l'écran 2 ne change que lui ; tout tient après un redémarrage.
{
  const dir = path.join(OUT, 'raccourcis-ecrans');
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const seenWidgets = ['claude', 'timer', 'agenda', 'status', 'media', 'taskview', 'discord', 'settings@secondary', 'battery@tray', 'battery@right'];
  const bar = ['start', 'apps', 'deck', 'clock', 'settings'];
  const deckButtons = ['Un', 'Deux', 'Trois'].map((label, i) => ({ id: 'b' + i, label, icon: '', color: '', steps: [{ type: 'url', value: 'https://example.com/' + i, wait: 0 }] }));
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({ widgets: bar, widgetsSecondary: bar, deckButtons, deckBar: 2, seenWidgets, welcomed: true }));
  const STRIP = `const strip = () => document.querySelectorAll('.w-deck .dk-mini[data-id]').length;`;
  const run = (png, prim, sec) => {
    spawnSync(electron, [...ARGS, '--user-data-dir=' + dir], {
      cwd: ROOT, timeout: 90e3, windowsHide: true, encoding: 'utf8',
      env: { ...process.env, AYBAR_FAKE: '1', AYBAR_FAKE_SECONDARY: '2', AYBAR_SNAPSHOT: path.join(OUT, png), AYBAR_SNAPSHOT_JS: prim, AYBAR_SNAPSHOT_SEC_JS: sec, AYBAR_SNAPSHOT_DELAY: '6000' },
    });
    const log = fs.existsSync(path.join(dir, 'aybar.log')) ? fs.readFileSync(path.join(dir, 'aybar.log'), 'utf8') : '';
    const prin = (log.match(/DECK-PRINCIPAL (\{.*\})/g) || []).map((l) => JSON.parse(l.slice(l.indexOf('{')).replace(/ \S+:\d+$/, ''))).pop() || {};
    const secs = Object.fromEntries([...log.matchAll(/snapshot écran \S+ (\{.*\})$/gm)].map((m) => JSON.parse(m[1])).map((r) => [r.name, r]));
    return { prin, secs, log };
  };
  const t = Date.now();
  const a = run('raccourcis-ecrans-1.png', `(async () => { const w = (ms) => new Promise((r) => setTimeout(r, ms)); ${STRIP}
    await w(4000); console.warn('DECK-PRINCIPAL ' + JSON.stringify({ after: strip() }));
  })()`, `(async () => { const w = (ms) => new Promise((r) => setTimeout(r, ms)); ${STRIP}
    const me = (await window.ay.screens()).find((s) => s.mine), before = strip();
    let label = null;
    if (me.name === 'Écran 2') {
      AY.togglePanel('deck', document.querySelector('.w-deck'), true); await w(600);
      document.querySelector('#panel [data-mode]').click(); await w(300);
      label = document.querySelector('#panel .dk-bar span').textContent;
      document.querySelector('#panel [data-bar="1"]').click(); await w(500);
      AY.closePanel(); await w(500);
    }
    return { name: me.name, before, label, after: strip() };
  })()`);
  const cfg1 = JSON.parse(fs.readFileSync(path.join(dir, 'config.json'), 'utf8'));
  const b = run('raccourcis-ecrans-2.png', `(async () => { ${STRIP} console.warn('DECK-PRINCIPAL ' + JSON.stringify({ after: strip() })); })()`,
    `(async () => { ${STRIP} return { name: (await window.ay.screens()).find((s) => s.mine).name, after: strip() }; })()`);
  const e2 = a.secs['Écran 2'] || {}, e3 = a.secs['Écran 3'] || {};
  const checks = [
    ['config d\'avant : 2 boutons dans les 3 barres', e2.before === 2 && e3.before === 2],
    ['écran 2 seul passé à 1 bouton (« Dans cette barre »)', e2.label === 'Dans cette barre' && e2.after === 1 && e3.after === 2 && a.prin.after === 2],
    ['config enregistrée par écran', cfg1.deckBar === 2 && cfg1.deckBarSecondary === 2 && JSON.stringify(Object.values(cfg1.deckBarScreens || {})) === '[1]'],
    ['après redémarrage : chaque barre garde son réglage', b.prin.after === 2 && (b.secs['Écran 2'] || {}).after === 1 && (b.secs['Écran 3'] || {}).after === 2],
    ['journal sans erreur', ![a.log, b.log].some((l) => l.split('\n').some((x) => BAD.test(x)))],
  ];
  const bad = checks.filter(([, ok]) => !ok);
  if (bad.length) failed++;
  console.log(`${bad.length ? '✗' : '✓'} raccourcis dans la barre par écran (${((Date.now() - t) / 1000).toFixed(1)} s)`);
  for (const [name] of bad) console.log('    échec : ' + name);
  if (bad.length) console.log('    résultats ' + JSON.stringify({ a: [a.prin, a.secs], b: [b.prin, b.secs], cfg: [cfg1.deckBar, cfg1.deckBarSecondary, cfg1.deckBarScreens] }).slice(0, 900));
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
      if (!tile || tile.classList.contains('none')) continue; // rien à montrer (ex. Média sans lecture sous Windows réel)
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
// Nouveautés après une mise à jour (version installée simulée : AYBAR_TEST_NEWS) : une bulle sur l'écran principal, une seule
// fois ; « Voir les nouveautés » ouvre la liste (version installée dépliée, les autres repliées) dans la fenêtre, sans
// débordement, texte sélectionnable ; le point de l'engrenage s'éteint ; relancé, AyBar ne remontre rien.
{
  const dir = path.join(OUT, 'nouveautes');
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({ welcomed: true, seenVersion: '1.0.0' }));
  const version = require('../package.json').version;
  const FIRST = `(async () => {
    const w = (ms) => new Promise((r) => setTimeout(r, ms)), K = AY._, out = {};
    for (let i = 0; i < 40 && !document.querySelector('.ay-news-toast'); i++) await w(250);
    const t = document.querySelector('.ay-news-toast'), dot = () => document.querySelector('.w-settings').classList.contains('has-update');
    for (let i = 0; i < 12 && !dot(); i++) await w(250); // le point suit la relecture de la config, un peu après la bulle
    out.toasts = document.querySelectorAll('.ay-news-toast').length; out.dot = dot();
    if (t) {
      const r = t.getBoundingClientRect();
      out.title = t.querySelector('b').textContent;
      out.buttons = [...t.querySelectorAll('button')].map((b) => b.textContent);
      out.toastInside = r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight;
      [...t.querySelectorAll('button')].find((b) => b.textContent === 'Voir les nouveautés').click();
      await w(1200);
    }
    const p = document.querySelector('#panel'), pr = p.getBoundingClientRect(), rels = [...p.querySelectorAll('.ay-rel')];
    out.open = !!(K.openPanel && K.openPanel.id === 'settings');
    out.rels = rels.map((d) => [d.querySelector('summary b').textContent, d.open]);
    out.select = rels.length ? getComputedStyle(rels[0].querySelector('li')).userSelect : '';
    out.inside = pr.left >= 0 && pr.top >= 0 && pr.right <= innerWidth && pr.bottom <= innerHeight && p.scrollWidth <= p.clientWidth + 1;
    out.over = [...p.querySelectorAll('*')].filter((n) => n.clientWidth > 0 && n.scrollWidth > n.clientWidth + 2 && getComputedStyle(n).overflowX === 'visible').length;
    p.querySelector('[data-act=news-back]').click(); await w(300);
    out.back = !!p.querySelector('[data-act=news]') && !p.querySelector('.ay-rel');
    K.closePanel(); await w(600);
    out.dotAfter = dot(); out.toastsAfter = document.querySelectorAll('.ay-news-toast').length;
    console.warn('NEWS-1 ' + JSON.stringify(out));
  })()`;
  const AGAIN = `(async () => {
    await new Promise((r) => setTimeout(r, 7000));
    console.warn('NEWS-2 ' + JSON.stringify({ toasts: document.querySelectorAll('.ay-news-toast').length, dot: document.querySelector('.w-settings').classList.contains('has-update') }));
  })()`;
  const t = Date.now();
  const logs = [FIRST, AGAIN].map((js, i) => {
    spawnSync(electron, [...ARGS, '--user-data-dir=' + dir], {
      cwd: ROOT, timeout: 90e3, windowsHide: true, encoding: 'utf8',
      env: { ...process.env, ...(WIN ? {} : { AYBAR_FAKE: '1' }), AYBAR_TEST_NEWS: '1', AYBAR_SNAPSHOT: path.join(OUT, `nouveautes-${i + 1}.png`), AYBAR_SNAPSHOT_JS2: js, AYBAR_SNAPSHOT_DELAY: '3000' },
    });
    return fs.existsSync(path.join(dir, 'aybar.log')) ? fs.readFileSync(path.join(dir, 'aybar.log'), 'utf8') : '';
  });
  const res = (re, log) => { try { return JSON.parse(re.exec(log)[1].replace(/ \S+:\d+$/, '')); } catch { return {}; } };
  const a = res(/NEWS-1 (\{.*\})/, logs[0]), b = res(/NEWS-2 (\{.*\})/, logs[1]);
  let cfgAfter = {};
  try { cfgAfter = JSON.parse(fs.readFileSync(path.join(dir, 'config.json'), 'utf8')); } catch {}
  const rels = a.rels || [];
  const checks = [
    ['une bulle « AyBar X installée » + point sur l\'engrenage', a.toasts === 1 && a.title === `AyBar ${version} installée` && a.dot === true && a.toastInside === true],
    ['boutons de la bulle : Fermer, Voir les nouveautés', JSON.stringify(a.buttons) === '["Fermer","Voir les nouveautés"]'],
    ['liste ouverte : version installée dépliée en tête, les autres repliées', a.open === true && rels.length >= 2 && rels[0][0] === version && rels[0][1] === true && rels.slice(1).every(([, o]) => !o)],
    ['liste dans la fenêtre, sans débordement, texte sélectionnable', a.inside === true && a.over === 0 && a.select === 'text'],
    ['retour aux Réglages', a.back === true],
    ['lue : point éteint, bulle partie, config à jour', a.dotAfter === false && a.toastsAfter === 0 && cfgAfter.seenVersion === version && cfgAfter.newsRead === version],
    ['relancé : ni bulle ni point', b.toasts === 0 && b.dot === false],
    ['journal sans erreur', !logs.some((l) => l.split('\n').some((x) => BAD.test(x)))],
  ];
  const bad = checks.filter(([, ok]) => !ok);
  if (bad.length) failed++;
  console.log(`${bad.length ? '✗' : '✓'} nouveautés après une mise à jour (${((Date.now() - t) / 1000).toFixed(1)} s)`);
  for (const [name] of bad) console.log('    échec : ' + name);
  if (bad.length) console.log('    résultats ' + JSON.stringify({ a, b }).slice(0, 800));
}
// Passage à AyBar 2 (AYBAR_TEST_V2 : proposé et simulé, rien n'est téléchargé ni lancé) : bulle qui reste, guide en trois
// étapes, bascule ; « Plus tard » le repousse, le bouton reste dans Réglages.
{
  const js = (n, scheme) => `(async () => {
    const w = (ms) => new Promise((r) => setTimeout(r, ms)), K = AY._, out = {}, p = document.querySelector('#panel');
    await window.ay.setConfig({ mode: '${scheme}' });
    const toast = () => document.querySelector('.ay-v2-toast'), btn = (el, t) => [...el.querySelectorAll('button')].find((b) => b.textContent === t);
    const fits = (n) => { const r = n.getBoundingClientRect(); return r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight; };
    const cut = (n) => [...n.querySelectorAll('*')].filter((x) => x.clientWidth > 0 && x.scrollWidth > x.clientWidth + 2).map((x) => x.className || x.tagName);
    for (let i = 0; i < 60 && !toast(); i++) await w(250);
    out.toast = !!toast() && fits(toast()) && !cut(toast()).length; out.one = document.querySelectorAll('.ag-toast').length;
    if (${n} > 0) {
      btn(toast(), 'Découvrir').click(); await w(1200);
      out.gone = !toast(); out.steps = [];
      for (let i = 1; i <= 3; i++) {
        out.steps.push([p.querySelector('.wel-prog li.on').textContent, fits(p), cut(p)]);
        if (i === ${n}) break;
        p.querySelector('[data-pas=next]').click(); await w(500);
      }
      if (${n} === 3) {
        out.go = p.querySelector('[data-pas=next]').textContent;
        p.querySelector('[data-pas=next]').click(); await w(1500);
        out.busy = p.querySelector('[data-pas=next]').disabled; out.done = p.querySelectorAll('.pas-w .done').length; out.now = p.querySelector('.pas-w .on').textContent;
      }
      if (${n} === 2) {
        p.querySelector('[data-pas=later]').click(); await w(600);
        out.closed = !K.openPanel; out.later = K.config.v2Later > Date.now() + 86400e3;
        AY.togglePanel('settings', document.querySelector('.w-settings')); await w(1200);
        out.rows = p.querySelectorAll('[data-act=v2]').length;
        p.querySelector('[data-act=v2]').click(); await w(1000);
        out.again = !!p.querySelector('.pas'); p.querySelector('[data-pas=next]').click(); await w(500);
      }
    }
    console.warn('V2-RES ' + JSON.stringify(out));
  })()`;
  const t = Date.now(), logs = [];
  const run = (n, scheme) => {
    const dir = path.join(OUT, 'passage-' + n);
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({ welcomed: true }));
    spawnSync(electron, [...ARGS, '--user-data-dir=' + dir], {
      cwd: ROOT, timeout: 90e3, windowsHide: true, encoding: 'utf8',
      env: { ...process.env, ...(WIN ? {} : { AYBAR_FAKE: '1' }), AYBAR_TEST_V2: '1', AYBAR_SNAPSHOT: path.join(OUT, `passage-${n}.png`), AYBAR_SNAPSHOT_JS2: js(n, scheme), AYBAR_SNAPSHOT_DELAY: '3000' },
    });
    const log = fs.existsSync(path.join(dir, 'aybar.log')) ? fs.readFileSync(path.join(dir, 'aybar.log'), 'utf8') : '';
    logs.push(log);
    try { return JSON.parse(/V2-RES (\{.*\})/.exec(log)[1].replace(/ \S+:\d+$/, '')); } catch { return {}; }
  };
  const res = [run(0, 'light'), run(1, 'light'), run(2, 'dark'), run(3, 'light')], [a, , c, d] = res;
  const checks = [
    ['une bulle, seule, entière', a.toast === true && a.one === 1],
    ['« Découvrir » : la bulle part, trois étapes entières', d.gone === true && (d.steps || []).length === 3 && d.steps.every(([name, ok, cut], i) => name.startsWith(String(i + 1)) && ok && !cut.length)],
    ['« Passer à AyBar 2 » : étapes suivies, bouton bloqué pendant le passage', d.go === 'Passer à AyBar 2' && d.busy === true && d.done === 2 && /^3/.test(d.now)],
    ['« Plus tard » : repoussé, guide toujours dans Réglages', c.closed === true && c.later === true && c.rows === 1 && c.again === true],
    ['journal sans erreur', !logs.some((l) => l.split('\n').some((x) => BAD.test(x)))],
  ];
  const bad = checks.filter(([, ok]) => !ok);
  if (bad.length) failed++;
  console.log(`${bad.length ? '✗' : '✓'} passage à AyBar 2 (${((Date.now() - t) / 1000).toFixed(1)} s)`);
  for (const [name] of bad) console.log('    échec : ' + name);
  if (bad.length) console.log('    résultats ' + JSON.stringify(res).slice(0, 1200));
}
// Premier lancement (version installée simulée : AYBAR_TEST_WELCOME ; les autres tests ne le voient jamais) : accueil en
// trois étapes à l'installation neuve. Chaque choix s'applique tout de suite à la barre (clair / sombre, style, écrans, côté,
// barre Windows, pack de widgets) ; Retour, flèches au clavier ; Terminer, Passer et Échap le ferment et le notent vu ;
// relançable depuis Réglages ; chaque étape tient dans le panneau, sans débordement, lisible en clair et en sombre.
// Pas d'accueil pour une config existante (mise à jour), ni au lancement suivant, ni sans AYBAR_TEST_WELCOME.
{
  const t = Date.now();
  const launch = (name, cfg, js, env = {}) => {
    const dir = path.join(OUT, 'accueil-' + name);
    if (cfg !== undefined) {
      fs.rmSync(dir, { recursive: true, force: true });
      fs.mkdirSync(dir, { recursive: true });
      if (cfg) fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify(cfg));
    }
    spawnSync(electron, [...ARGS, '--user-data-dir=' + dir], {
      cwd: ROOT, timeout: 90e3, windowsHide: true, encoding: 'utf8',
      env: { ...process.env, ...(WIN ? {} : { AYBAR_FAKE: '1' }), AYBAR_SNAPSHOT: path.join(OUT, `accueil-${name}.png`), AYBAR_SNAPSHOT_JS2: js, AYBAR_SNAPSHOT_DELAY: '3000', ...env },
    });
    const log = fs.existsSync(path.join(dir, 'aybar.log')) ? fs.readFileSync(path.join(dir, 'aybar.log'), 'utf8') : '';
    let c = {};
    try { c = JSON.parse(fs.readFileSync(path.join(dir, 'config.json'), 'utf8')); } catch {}
    return { log, cfg: c };
  };
  const res = (re, log) => { try { return JSON.parse(re.exec(log)[1].replace(/ \S+:\d+$/, '')); } catch { return {}; } };
  // hors Windows : un 2e écran simulé (une barre par écran, puis seulement le principal)
  const scr = path.join(OUT, 'accueil-ecrans.json');
  fs.writeFileSync(scr, JSON.stringify({ screens: [{ id: 901, at: 'right', w: 1920, h: 1080, s: 1 }] }));
  const ON = { AYBAR_TEST_WELCOME: '1', ...(WIN ? {} : { AYBAR_FAKE_SCREENS: scr }) };
  const FLOW = `(async () => {
  const w = (ms) => new Promise((r) => setTimeout(r, ms)), K = AY._, out = { steps: [] };
  for (let i = 0; i < 40 && !document.querySelector('.wel'); i++) await w(250);
  const p = document.querySelector('#panel'), q = (s) => p.querySelector(s), click = async (s) => { const b = q(s); if (b) b.click(); await w(500); return !!b; };
  const lum = (c) => { const v = c.match(/[\\d.]+/g).slice(0, 3).map((x) => { x /= 255; return x <= .03928 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4; }); return .2126 * v[0] + .7152 * v[1] + .0722 * v[2]; };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return +((Math.max(x, y) + .05) / (Math.min(x, y) + .05)).toFixed(2); };
  const cs = (n) => getComputedStyle(n);
  const spill = (n) => [...n.childNodes].some((c) => (c.nodeType === 3 && c.textContent.trim())
    || (c.nodeType === 1 && !/absolute|fixed/.test(cs(c).position) && c.getBoundingClientRect().right > n.getBoundingClientRect().right + 1));
  // une étape, en clair puis en sombre : dans la fenêtre, sans débordement, textes lisibles (AA)
  const measure = async () => {
    const r = { step: (q('.wel-prog li.on') || {}).textContent };
    for (const mode of ['light', 'dark']) {
      await window.ay.setConfig({ mode }); await w(500);
      const pr = p.getBoundingClientRect();
      const over = [...p.querySelectorAll('*')].filter((n) => n.clientWidth > 0 && n.scrollWidth > n.clientWidth + 2 && cs(n).overflowX === 'visible' && spill(n)).map((n) => String(n.className).slice(0, 24));
      if (pr.left < 0 || pr.top < 0 || pr.right > innerWidth || pr.bottom > innerHeight || p.scrollWidth > p.clientWidth + 1) over.push('#panel');
      const bg = cs(p).backgroundColor, opt = q('.wel-opt'), next = q('[data-wel=next]');
      r[mode] = { over, scheme: document.body.dataset.scheme, title: ratio(cs(q('h2')).color, bg), text: ratio(cs(q('.wel-body > p')).color, bg),
        opt: opt.querySelector('small') ? ratio(cs(opt.querySelector('small')).color, cs(opt).backgroundColor) : ratio(cs(opt.querySelector('b')).color, cs(opt).backgroundColor),
        next: ratio(cs(next).color, cs(next).backgroundColor), fits: p.scrollHeight <= p.clientHeight + 1 };
    }
    await window.ay.setConfig({ mode: 'auto' }); await w(400);
    out.steps.push(r);
  };
  out.shown = !!q('.wel'); out.first = (q('.wel-prog li.on') || {}).textContent;
  out.buttons = ['skip', 'next'].every((k) => q(\`[data-wel=\${k}]\`)) && !q('[data-wel=back]');
  out.logo = !!q('.wel-top img.ay-logo');
  await measure();
  // étape 1 : clair / sombre et style, appliqués à la barre
  await click('[data-k=mode][data-v=dark]'); out.dark = document.body.dataset.scheme;
  await click('[data-k=style][data-v=glass]'); out.glass = document.body.dataset.style;
  // clavier : flèche dans le groupe = choix voisin
  q('[data-k=style].on').focus(); q('[data-k=style].on').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true })); await w(500);
  out.arrow = document.body.dataset.style; out.arrowFocus = document.activeElement.dataset.v;
  await click('[data-k=mode][data-v=auto]');
  await click('[data-wel=next]');
  out.second = (q('.wel-prog li.on') || {}).textContent; out.focusTitle = document.activeElement.tagName;
  await w(600);
  out.screensBefore = (await window.ay.screens()).length;
  out.screensHint = q('.wel-l small').textContent;
  await measure();
  await click('[data-k=multiDock][data-v=false]'); await w(1500); out.screensAfter = (await window.ay.screens()).length;
  await click('[data-k=position][data-v=top]'); out.top = document.body.dataset.position;
  await click('[data-k=position][data-v=bottom]');
  out.taskbarRow = !!q('[data-k=taskbarMode]');
  if (out.taskbarRow) { await click('[data-k=taskbarMode][data-v=off]'); out.tbOff = K.config.taskbarMode; await click('[data-k=taskbarMode][data-v=hide]'); out.tbHide = K.config.taskbarMode; }
  await click('[data-wel=back]'); out.back = (q('.wel-prog li.on') || {}).textContent;
  await click('[data-wel=next]'); await click('[data-wel=next]');
  out.third = (q('.wel-prog li.on') || {}).textContent;
  out.packs = [...p.querySelectorAll('.wel-pack')].map((b) => [b.dataset.pack, b.getAttribute('aria-checked'), b.querySelectorAll('.wel-strip i').length]);
  await measure();
  await click('[data-pack=jeu]'); await w(500);
  out.dock = [...document.querySelectorAll('#dock > [data-id]')].map((n) => n.dataset.id).filter((x) => x !== 'sep');
  out.packOn = (q('.wel-pack.on') || {}).dataset && q('.wel-pack.on').dataset.pack;
  out.last = q('[data-wel=next]').textContent;
  await click('[data-wel=next]'); await w(400);
  out.closed = !K.openPanel && !document.querySelector('.wel');
  // relance depuis Réglages, puis Échap = passer
  AY.togglePanel('settings', document.querySelector('.w-settings')); await w(1200);
  out.again = await click('[data-act=welcome]');
  out.againShown = !!q('.wel'); out.againLabel = (q('.wel-prog li.on') || {}).textContent;
  document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await w(500);
  out.escClosed = !K.openPanel && !document.querySelector('.wel');
  const c = await window.ay.getConfig();
  out.cfg = { welcomed: c.welcomed, style: c.style, mode: c.mode, multiDock: c.multiDock, position: c.position, widgets: c.widgets };
  console.warn('WEL-1 ' + JSON.stringify(out));
})()`;
  const AGAIN = `(async () => { await new Promise((r) => setTimeout(r, 4000)); console.warn('WEL-2 ' + JSON.stringify({ shown: !!document.querySelector('.wel') })); })()`;
  const SKIP = `(async () => {
  const w = (ms) => new Promise((r) => setTimeout(r, ms));
  for (let i = 0; i < 40 && !document.querySelector('.wel'); i++) await w(250);
  const shown = !!document.querySelector('.wel'), b = document.querySelector('[data-wel=skip]');
  if (b) b.click();
  await w(800);
  console.warn('WEL-3 ' + JSON.stringify({ shown, skip: b ? b.textContent : '', closed: !AY.openPanelOpen && !document.querySelector('.wel') }));
})()`;
  const flow = launch('neuve', null, FLOW, ON), again = launch('neuve', undefined, AGAIN, ON);
  const skip = launch('passer', null, SKIP, ON);
  const upd = launch('maj', { style: 'solid', mode: 'dark', seenWidgets: ['claude', 'timer'] }, AGAIN, ON);
  const dev = launch('dev', null, AGAIN);
  const a = res(/WEL-1 (\{.*\})/, flow.log), b = res(/WEL-2 (\{.*\})/, again.log), s = res(/WEL-3 (\{.*\})/, skip.log);
  const u = res(/WEL-2 (\{.*\})/, upd.log), d = res(/WEL-2 (\{.*\})/, dev.log);
  const jeu = ['start', 'apps', 'media', 'discord', 'cpu', 'ram', 'status', 'battery', 'clock', 'settings'];
  const steps = a.steps || [];
  const stepOk = (r) => ['light', 'dark'].every((m) => r[m] && r[m].scheme === m && !r[m].over.length && r[m].fits && ['title', 'text', 'opt', 'next'].every((k) => r[m][k] >= 4.5));
  const checks = [
    ['installation neuve : accueil visible à l\'étape 1, logo, Passer et Continuer (pas de Retour)', a.shown === true && /^1/.test(a.first) && a.buttons === true && a.logo === true],
    ['étape 1 : sombre et style appliqués à la barre, flèches au clavier dans un groupe', a.dark === 'dark' && a.glass === 'glass' && a.arrow === 'peche' && a.arrowFocus === 'peche'],
    ['étape 2 : focus sur le titre, une barre par écran puis seulement le principal, côté de l\'écran', /^2/.test(a.second) && a.focusTitle === 'H2' && a.top === 'top'
      && (WIN ? a.screensAfter === 1 : a.screensBefore === 2 && a.screensHint === '2 écrans branchés' && a.screensAfter === 1)],
    [WIN ? 'étape 2 : barre Windows visible puis masquée' : 'étape 2 : pas de choix « barre Windows » hors Windows', WIN ? a.tbOff === 'off' && a.tbHide === 'hide' : a.taskbarRow === false],
    ['Retour, puis étape 3 : barre actuelle et packs Essentiel, Travail, Jeu avec aperçu', /^1/.test(a.back) && /^3/.test(a.third)
      && JSON.stringify((a.packs || []).map((x) => x[0])) === '["mine","essentiel","travail","jeu"]' && (a.packs || [])[0][1] === 'true' && (a.packs || []).every((x) => x[2] > 0)],
    ['pack Jeu appliqué : la barre montre ses widgets', JSON.stringify(a.dock) === JSON.stringify(jeu) && a.packOn === 'jeu' && a.last === 'Terminer'],
    ['Terminer ferme l\'accueil ; réglages gardés', a.closed === true && a.cfg && a.cfg.welcomed === true && a.cfg.multiDock === false && a.cfg.position === 'bottom'
      && JSON.stringify(a.cfg.widgets) === JSON.stringify(jeu) && flow.cfg.welcomed === true],
    ['relance depuis Réglages (« Revoir l\'accueil »), Échap = Passer', a.again === true && a.againShown === true && /^1/.test(a.againLabel) && a.escClosed === true],
    ['chaque étape dans le panneau, sans débordement, textes AA, en clair et en sombre', steps.length === 3 && steps.every(stepOk)],
    ['relancé : pas d\'accueil', b.shown === false],
    ['Passer : fermé et noté vu, la barre garde les réglages par défaut', s.shown === true && s.skip === 'Passer' && s.closed === true && skip.cfg.welcomed === true
      && skip.cfg.style === 'peche' && skip.cfg.widgets && JSON.stringify(skip.cfg.widgets) === JSON.stringify(dev.cfg.widgets)],
    ['mise à jour d\'une config existante : pas d\'accueil, noté vu', u.shown === false && upd.cfg.welcomed === true],
    ['lancement de développement ou de test (sans AYBAR_TEST_WELCOME) : pas d\'accueil', d.shown === false && dev.cfg.welcomed === false],
    ['journal sans erreur', ![flow, again, skip, upd, dev].some((x) => x.log.split('\n').some((l) => BAD.test(l)))],
  ];
  const bad = checks.filter(([, ok]) => !ok);
  if (bad.length) failed++;
  console.log(`${bad.length ? '✗' : '✓'} premier lancement : accueil en trois étapes (${((Date.now() - t) / 1000).toFixed(1)} s)`);
  for (const [name] of bad) console.log('    échec : ' + name);
  if (bad.length) console.log('    résultats ' + JSON.stringify({ a, b, s, u, d }).slice(0, 1500));
}
// Plein écran sur l'écran principal (simulé, hors Windows) : son dock est rangé et dort, mais le minuteur lancé depuis
// l'écran 2 avance sur les docks des écrans 2 et 3 ; la fin du minuteur sonne partout, avec une seule bulle, sur un autre écran.
// Mode cinéma coché : voile noir après 3 s de plein écran, retiré par la sonnerie.
if (!WIN) {
  const dir = path.join(OUT, 'plein-ecran');
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({ widgetsSecondary: ['start', 'apps', 'timer', 'clock'], cinema: true, welcomed: true }));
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
    ['fin : « Ça sonne » sur l\'écran 3, une seule bulle, sur un écran secondaire', e3.end === 'Ça sonne' && (log.match(/bulle sur l'écran -?\d+,\d+/g) || []).length === 1],
    ['mode cinéma : écran voilé après 3 s de plein écran, rallumé par l\'alarme', /plein écran principal : barres/.test(log) && /mode cinéma : noir, principal/.test(log)
      && log.indexOf('mode cinéma : allumé') > log.indexOf('mode cinéma : noir')],
    ['journal sans erreur', !log.split('\n').some((l) => BAD.test(l))],
  ];
  const bad = checks.filter(([, ok]) => !ok);
  if (bad.length) failed++;
  console.log(`${bad.length ? '✗' : '✓'} plein écran : docks des autres écrans à jour (${((Date.now() - t) / 1000).toFixed(1)} s)`);
  for (const [name] of bad) console.log('    échec : ' + name);
  if (bad.length) console.log('    résultats ' + JSON.stringify(res).slice(0, 600));
  for (const l of log.split('\n').filter((x) => BAD.test(x)).slice(0, 8)) console.log('    ' + l.slice(0, 300));
}
// Média sans image (mode simulé : vidéo VLC sans pochette, onglet Netflix à la miniature illisible) : logo de l'app
// (ou du site) centré, à 34–40 % de la zone, sans badge en coin, dans la tuile et le panneau (Image et Vidéo)
{
  const dir = path.join(OUT, 'media-logo');
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({ welcomed: true }));
  const JS2 = `(async () => {
    const w = (ms) => new Promise((r) => setTimeout(r, ms)), q = (s) => document.querySelector(s), out = {};
    const logo = (box) => {
      const im = box.querySelector('.md-lay:last-child .md-ico, :scope > .md-ico'), b = box.getBoundingClientRect();
      if (!im || !im.naturalWidth) return null;
      const r = im.getBoundingClientRect(), k = Math.min(r.width / im.naturalWidth, r.height / im.naturalHeight);
      return { off: Math.max(Math.abs(r.left + r.width / 2 - b.left - b.width / 2), Math.abs(r.top + r.height / 2 - b.top - b.height / 2)),
        pct: Math.round(im.naturalHeight * k / b.height * 100), nat: im.naturalWidth, src: decodeURIComponent(im.src) };
    };
    const badge = (n) => !!n && getComputedStyle(n).display !== 'none' && n.innerHTML !== '';
    for (const id of ['vlc.exe', 'Firefox', 'Spotify.exe']) {
      q('#panel .md-src[data-id="' + id + '"]').click();
      for (const v of ['image', 'video']) {
        // Spotify : pas de choix Image / Vidéo, la pochette dans les deux réglages
        if (id === 'Spotify.exe') { AY.config.mediaView = v; AY.bus.emit('media'); } else q('#panel [data-view=' + v + ']').click();
        await w(900);
        out[id + '/' + v] = { panel: logo(q('#panel .md-art')), badge: badge(q('#panel .md-stage .md-app')), tile: logo(q('.w-media .me-img')), tileBadge: badge(q('.w-media .me-app')),
          cover: !!q('#panel .md-lay:last-child img:not(.md-blur):not(.md-ico)'), broken: [...document.querySelectorAll('#panel img, .w-media img')].some((i) => i.complete && !i.naturalWidth) };
      }
    }
    console.warn('MEDIA-LOGO ' + JSON.stringify(out));
    return 1;
  })()`;
  const t = Date.now();
  spawnSync(electron, [...ARGS, '--user-data-dir=' + dir], {
    cwd: ROOT, timeout: 90e3, windowsHide: true, encoding: 'utf8',
    env: { ...process.env, AYBAR_FAKE: '1', AYBAR_SNAPSHOT: path.join(OUT, 'media-logo.png'), AYBAR_SNAPSHOT_PANEL: 'media', AYBAR_SNAPSHOT_JS2: JS2, AYBAR_SNAPSHOT_DELAY: '5000' },
  });
  const log = fs.existsSync(path.join(dir, 'aybar.log')) ? fs.readFileSync(path.join(dir, 'aybar.log'), 'utf8') : '';
  let r = {};
  try { r = JSON.parse(/MEDIA-LOGO (\{.*\})/.exec(log)[1].replace(/ \S+:\d+$/, '')); } catch {}
  const centred = (x, lo, hi) => !!x && x.off <= 1 && x.pct >= lo && x.pct <= hi && x.nat >= 128;
  const views = (id, f) => ['image', 'video'].every((v) => r[id + '/' + v] && f(r[id + '/' + v]));
  const checks = [
    ['sans image : logo de l\'app centré (tuile + panneau Image + panneau Vidéo), sans badge', views('vlc.exe', (x) => centred(x.panel, 34, 40) && centred(x.tile, 60, 80) && !x.badge && !x.tileBadge)],
    ['image illisible (Netflix) : logo du site centré à la place, sans image cassée', views('Firefox', (x) => centred(x.panel, 34, 40) && /e50914/.test(x.panel.src) && centred(x.tile, 60, 80) && !x.badge && !x.broken)],
    ['pochette présente (Spotify) : pochette et badge', views('Spotify.exe', (x) => x.cover && !x.panel && x.badge && x.tileBadge)],
    ['journal sans erreur', !log.split('\n').some((l) => BAD.test(l))],
  ];
  const bad = checks.filter(([, ok]) => !ok);
  if (bad.length) failed++;
  console.log(`${bad.length ? '✗' : '✓'} média sans image : logo de l'app centré (${((Date.now() - t) / 1000).toFixed(1)} s)`);
  for (const [name] of bad) console.log('    échec : ' + name);
  if (bad.length) console.log('    résultats ' + JSON.stringify(r).slice(0, 800));
}
// Réglettes (son, mélangeur, Média, Luminosité, Discord, tuile Son, progression de Média) : glisser au-delà des deux bords
// donne exactement 0 et 100 %, relâcher sur une autre tuile n'ouvre rien, la molette marche encore ; Image / Vidéo de Média
// n'ouvre aucun autre panneau (même après un passage par Foot) ; Spotify : la pochette seule, aucun choix Vidéo.
{
  const dir = path.join(OUT, 'reglettes');
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({ welcomed: true,
    widgets: ['start', 'apps', 'media', 'foot', 'audio', 'brightness', 'discord', 'clock', 'settings'] }));
  const JS2 = `(async () => {
    const w = (ms) => new Promise((r) => setTimeout(r, ms)), q = (s) => document.querySelector(s), K = AY._, out = {};
    const open = async (id) => { K.closePanel(); await w(250); AY.togglePanel(id, q('.w-' + id), true); await w(1200); };
    // la vraie souris de Xvfb, immobile et sans bouton, envoie des mouvements quand la mise en page change : ignorés ici,
    // seul le pointeur simulé compte
    addEventListener('pointermove', (e) => { if (e.isTrusted) e.stopImmediatePropagation(); }, true);
    const pe = (n, type, x, y, buttons) => n.dispatchEvent(new PointerEvent(type, { pointerId: 7, isPrimary: true, button: type === 'pointermove' ? -1 : 0,
      buttons, clientX: x, clientY: y, bubbles: true, cancelable: true, composed: true }));
    // appui au milieu, sortie loin à droite puis loin à gauche (hors de la fenêtre), relâché sur une autre tuile,
    // puis le clic que le système envoie à l'endroit du relâchement
    const drag = async (n, read, other) => {
      const a = n.getBoundingClientRect(), o = other.getBoundingClientRect(), ox = o.left + o.width / 2, oy = o.top + o.height / 2;
      pe(n, 'pointerdown', a.left + a.width / 2, a.top + a.height / 2, 1); await w(60);
      pe(document, 'pointermove', innerWidth + 400, -300, 1); await w(120); const hi = read();
      pe(document, 'pointermove', -400, -300, 1); await w(120); const lo = read();
      const dragging = document.body.classList.contains('ay-drag');
      pe(other, 'pointermove', ox, oy, 1);
      pe(other, 'pointerup', ox, oy, 0);
      other.dispatchEvent(new MouseEvent('click', { detail: 1, clientX: ox, clientY: oy, bubbles: true, cancelable: true }));
      await w(300);
      return { hi, lo, end: read(), dragging, ended: !document.body.classList.contains('ay-drag') && !n.classList.contains('drag'), panel: K.openPanel && K.openPanel.id };
    };
    const pct = (n) => () => n.querySelector('.sl-pct').textContent.replace(/\\D/g, '');
    const foot = q('.w-foot');
    for (const [id, sel] of [['audio', '.mx-master'], ['media', '.md-sl'], ['brightness', '.sl'], ['discord', '.dc-sl']]) {
      await open(id);
      const n = q('#panel ' + sel);
      if (!n) { out[id] = 'absent'; continue; }
      const r = await drag(n, pct(n), foot);
      n.dispatchEvent(new WheelEvent('wheel', { deltaY: -100, bubbles: true, cancelable: true })); await w(100);
      r.wheel = pct(n)();
      r.want = id;
      out[id] = r;
    }
    // tuile Son : la barre dans le dock
    K.closePanel(); await w(300);
    const val = () => q('.w-audio .au-pct').textContent.replace(/\\D/g, '');
    out.tile = { ...(await drag(q('.w-audio .au-bar'), val, foot)), want: null };
    // progression de Média : relâchée sur Foot, le panneau Média reste seul ouvert
    await open('media');
    q('#panel .md-src[data-id="vlc.exe"]').click(); await w(900);
    const seek = q('#panel .md-seek');
    out.seek = seek ? { ...(await drag(seek, () => '', foot)), want: 'media' } : 'absent';
    // Image / Vidéo après un passage par Foot : Média reste ouvert, rien de Foot dans le panneau
    await open('foot'); await open('media');
    q('#panel .md-src[data-id="vlc.exe"]').click(); await w(900);
    const views = [];
    for (const v of ['image', 'video', 'image']) {
      q('#panel [data-view=' + v + ']').click(); await w(500);
      views.push([K.openPanel && K.openPanel.id, !!q('#panel [data-refresh], #panel .ft-results'), K.config.mediaView]);
    }
    out.views = views;
    // Spotify : aucun choix Vidéo (ni dans le panneau ni au clic droit)
    q('#panel .md-src[data-id="Spotify.exe"]').click(); await w(900);
    const seen = (n) => !!n && n.getClientRects().length > 0;
    out.spotify = { viewShown: [...document.querySelectorAll('#panel [data-view=video]')].some(seen),
      menu: K.registry.get('media').actions(q('.w-media')).map((a) => a.label).filter(Boolean) };
    console.warn('SLIDERS-RESULT ' + JSON.stringify(out));
    return 1;
  })()`;
  const t = Date.now();
  spawnSync(electron, [...ARGS, '--user-data-dir=' + dir], {
    cwd: ROOT, timeout: 120e3, windowsHide: true, encoding: 'utf8',
    env: { ...process.env, AYBAR_FAKE: '1', AYBAR_SNAPSHOT: path.join(OUT, 'reglettes.png'), AYBAR_SNAPSHOT_JS2: JS2, AYBAR_SNAPSHOT_DELAY: '5000' },
  });
  const log = fs.existsSync(path.join(dir, 'aybar.log')) ? fs.readFileSync(path.join(dir, 'aybar.log'), 'utf8') : '';
  let r = {};
  try { r = JSON.parse(/SLIDERS-RESULT (\{.*\})/.exec(log)[1].replace(/ \S+:\d+$/, '')); } catch {}
  const sl = ['audio', 'media', 'brightness', 'discord', 'tile'].filter((k) => r[k] && r[k] !== 'absent');
  const clean = (x) => x.dragging && x.ended && x.panel === x.want;
  const checks = [
    ['réglettes testées : ' + sl.join(', '), ['audio', 'media', 'brightness', 'tile'].every((k) => sl.includes(k))],
    ['au-delà des bords : exactement 100 puis 0', sl.every((k) => r[k].hi === '100' && r[k].lo === '0')],
    ['relâché sur Foot : glisser terminé, aucun autre panneau ouvert', sl.every((k) => clean(r[k])) && clean(r.seek || {})],
    ['molette encore active après le glisser (+2, plafonné à 100)', sl.filter((k) => k !== 'tile').every((k) => +r[k].wheel === Math.min(100, +r[k].end + 2))],
    ['Image / Vidéo : Média reste seul ouvert, Foot jamais redessiné', JSON.stringify(r.views) === JSON.stringify([['media', false, 'image'], ['media', false, 'video'], ['media', false, 'image']])],
    ['Spotify : aucun choix Vidéo (panneau, clic droit)', !!r.spotify && !r.spotify.viewShown && r.spotify.menu.length > 0 && !r.spotify.menu.some((l) => /vid/i.test(l))],
    ['journal sans erreur', !log.split('\n').some((l) => BAD.test(l))],
  ];
  const bad = checks.filter(([, ok]) => !ok);
  if (bad.length) failed++;
  console.log(`${bad.length ? '✗' : '✓'} réglettes et Image / Vidéo : bornes, relâché ailleurs, Spotify (${((Date.now() - t) / 1000).toFixed(1)} s)`);
  for (const [name] of bad) console.log('    échec : ' + name);
  if (bad.length) console.log('    résultats ' + JSON.stringify(r).slice(0, 1200));
}
// Spotify (mode simulé, hors Windows) : mode « voiture » du panneau Média quand la source suivie est Spotify (cibles ≥ 56 px),
// aléatoire / répétition, épingler un lien (oEmbed simulé), clic sur une tuile => adresse spotify: ouverte (faux xdg-open
// dans le PATH) avec un retour à l'écran en moins de 16 ms, puis bouton « Lire » de la page actionné (faux helper) et lecture
// confirmée ; Spotify fermé => repli « Appuie sur Lecture » à 12 s ; recherche => spotify:search, derniers lancements, retrait + Annuler.
if (!WIN) {
  const dir = path.join(OUT, 'spotify'), bin = path.join(dir, 'bin'), opened = path.join(dir, 'ouvert.txt');
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(bin, { recursive: true });
  fs.writeFileSync(path.join(bin, 'xdg-open'), `#!/bin/sh\necho "$1" >> "${opened}"\n`, { mode: 0o755 });
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({ welcomed: true }));
  const JS2 = `(async () => {
    const w = (ms) => new Promise((r) => setTimeout(r, ms)), q = (s) => document.querySelector('#panel ' + s), r = {};
    const big = (n) => !!n && n.getBoundingClientRect().width >= 56 && n.getBoundingClientRect().height >= 56;
    r.otherSource = !q('.sp:not([hidden])') && !document.querySelector('#panel').classList.contains('sp-on');
    q('.md-src[data-id="Spotify.exe"]').click(); await w(800);
    r.on = document.querySelector('#panel').classList.contains('sp-on') && q('.sp-tab').getAttribute('aria-pressed') === 'true';
    r.big = ['.sp-shuf', '[data-c=prev]', '.md-play', '[data-c=next]', '.sp-rep', '.sp-find input', '.sp-t', '.sp-plus'].filter((s) => !big(q(s)));
    q('.sp-shuf').click(); r.shufNow = q('.sp-shuf').getAttribute('aria-pressed') === 'true';
    q('.sp-rep').click(); r.repNow = q('.sp-rep').getAttribute('aria-pressed') === 'true';
    await w(3200);
    r.shufKept = q('.sp-shuf').getAttribute('aria-pressed') === 'true' && q('.sp-rep').title === 'Répéter la liste';
    q('.sp-plus').click(); await w(100);
    const link = q('.sp-link');
    link.value = 'bonjour'; q('.sp-add').requestSubmit(); await w(500);
    r.badLink = !q('.sp-err').hidden && /pas un lien Spotify/.test(q('.sp-err').textContent);
    link.value = 'https://open.spotify.com/intl-fr/playlist/37i9dQZF1DXcBWIGoYBM5M?si=abc'; q('.sp-add').requestSubmit(); await w(800);
    const pin = q('.sp-t[data-pin="0"]');
    r.pinned = !!pin && /Playlist simulée 37i9/.test(pin.textContent) && q('.sp-add').hidden && !!pin.querySelector('img');
    r.saved = ((await window.ay.getConfig()).spotifyPins || []).map((x) => x.uri);
    const t0 = performance.now(); pin.click(); r.clickMs = performance.now() - t0;
    r.feedback = pin.classList.contains('go') && /Ouverture de « Playlist simulée 37i9 »/.test(q('.sp-say').textContent);
    await w(2000);
    r.after = q('.sp-say').textContent;
    r.playing = (await window.ay.media()).sessions.find((s) => s.id === 'Spotify.exe');
    const qi = q('.sp-q'); qi.value = 'daft punk'; q('.sp-find').requestSubmit(); await w(500);
    r.searchCleared = qi.value === '';
    // Spotify fermé entre-temps : page jamais vue, message de repli au bout de 12 s
    await window.ay.closeWindow(1004); await w(1500);
    q('.sp-t[data-uri="spotify:collection:tracks"]').click(); await w(600);
    r.likedWait = q('.sp-say').textContent;
    await w(12000);
    r.liked = q('.sp-say').textContent;
    r.recent = [...document.querySelectorAll('#panel .sp-r b')].map((b) => b.textContent);
    q('.sp-t[data-pin="0"]').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })); await w(200);
    r.removed = !q('.sp-t[data-pin]') && !!q('.undo-bar');
    q('.undo-bar button').click(); await w(300);
    r.undone = !!q('.sp-t[data-pin="0"]');
    q('.sp-tab').click(); await w(100);
    r.tabOff = !document.querySelector('#panel').classList.contains('sp-on') && q('.sp').hidden;
    console.warn('SPOTIFY ' + JSON.stringify(r));
    return 1;
  })()`;
  const t = Date.now();
  spawnSync(electron, [...ARGS, '--user-data-dir=' + dir], {
    cwd: ROOT, timeout: 90e3, windowsHide: true, encoding: 'utf8',
    env: { ...process.env, AYBAR_FAKE: '1', PATH: bin + path.delimiter + process.env.PATH, AYBAR_SNAPSHOT: path.join(OUT, 'spotify.png'), AYBAR_SNAPSHOT_PANEL: 'media', AYBAR_SNAPSHOT_JS2: JS2, AYBAR_SNAPSHOT_DELAY: '4000' },
  });
  const log = fs.existsSync(path.join(dir, 'aybar.log')) ? fs.readFileSync(path.join(dir, 'aybar.log'), 'utf8') : '';
  let r = {};
  try { r = JSON.parse(/SPOTIFY (\{.*\})/.exec(log)[1].replace(/ \S+:\d+$/, '')); } catch {}
  const urls = fs.existsSync(opened) ? fs.readFileSync(opened, 'utf8').trim().split('\n') : [];
  const at = (re) => { const m = re.exec(log); return m ? +m[1] : -1; };
  const btnMs = at(/spotify bouton « Lire Playlist simulée 37i9 » actionné à (\d+) ms/), playMs = at(/spotify lecture confirmée à (\d+) ms/);
  const failMs = at(/spotify aucun bouton de lecture trouvé en (\d+) ms/);
  const checks = [
    ['autre source suivie (Chrome) : panneau Média habituel', r.otherSource],
    ['source Spotify : mode Spotify, cibles ≥ 56 px : ' + (JSON.stringify(r.big) || '?'), r.on && Array.isArray(r.big) && !r.big.length],
    ['aléatoire et répétition : basculés au clic, gardés par la source', r.shufNow && r.repNow && r.shufKept],
    ['lien refusé avec la marche à suivre', r.badLink],
    ['lien épinglé : nom et pochette (oEmbed simulé), gardé dans la config', r.pinned && JSON.stringify(r.saved) === '["spotify:playlist:37i9dQZF1DXcBWIGoYBM5M"]'],
    [`clic sur la tuile : retour à l'écran en ${r.clickMs != null ? r.clickMs.toFixed(1) : '?'} ms (< 16)`, r.feedback && r.clickMs < 16],
    ['playlist, recherche, Titres likés ouverts dans Spotify', JSON.stringify(urls) === JSON.stringify(['spotify:playlist:37i9dQZF1DXcBWIGoYBM5M', 'spotify:search:daft%20punk', 'spotify:collection:tracks'])
      && r.searchCleared],
    [`lecture : page ouverte, puis bouton « Lire » actionné (${btnMs} ms, 2e essai après le réveil de l'accessibilité), puis lecture vue par la session média (${playMs} ms)`,
      btnMs >= 800 && playMs > btnMs && playMs < 4000 && /joue dans Spotify/.test(r.after) && r.playing && r.playing.playing && r.playing.title === 'Premier titre de Playlist simulée 37i9'],
    [`repli : Spotify sans page, « Appuie sur Lecture » au bout de ${failMs} ms (12 s, Spotify était fermé)`,
      failMs >= 12000 && failMs < 13000 && /puis (lance la )?lecture…/.test(r.likedWait) && /Appuie sur Lecture dans Spotify/.test(r.liked)],
    ['derniers lancements, le plus récent d\'abord', JSON.stringify(r.recent) === JSON.stringify(['Titres likés', 'daft punk', 'Playlist simulée 37i9'])],
    ['clic droit : retirée, Annuler la remet', r.removed && r.undone],
    ['bouton Spotify : retour au panneau habituel', r.tabOff],
    ['journal sans erreur', !log.split('\n').some((l) => BAD.test(l))],
  ];
  const bad = checks.filter(([, ok]) => !ok);
  if (bad.length) failed++;
  console.log(`${bad.length ? '✗' : '✓'} Spotify : mode voiture, épingler, ouvrir, rechercher (${((Date.now() - t) / 1000).toFixed(1)} s)`);
  for (const [name] of bad) console.log('    échec : ' + name);
  if (bad.length) console.log('    ' + JSON.stringify({ r, urls }).slice(0, 900));
}
// Icônes cachées (faux helper : ordre d'arrivée, images et infobulles qui changent à chaque relevé, Teams qui disparaît et revient) :
// aucune icône ne bouge ni n'est recréée sur 20 s ; clic droit : le panneau reste ouvert pendant le menu de l'app (focus perdu),
// puis se ferme si une fenêtre s'ouvre ; sans menu, perdre le focus le ferme toujours ; flèches entre les icônes
if (!WIN) {
  const dir = path.join(OUT, 'icones-cachees');
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({ welcomed: true }));
  const JS = `(async () => {
    const w = (ms) => new Promise((r) => setTimeout(r, ms)), K = AY._;
    const a = document.querySelector('.w-tray') || document.querySelector('#dock [data-seg=tray]');
    AY.togglePanel('tray', a, true); await w(1200);
    const p = document.querySelector('#panel'), grid = p.querySelector('.tr-grid'), res = { cols: getComputedStyle(grid).gridTemplateColumns };
    p.dispatchEvent(new PointerEvent('pointerenter')); // souris dans le panneau : une icône disparue garde sa place
    let added = 0;
    new MutationObserver((l) => { for (const m of l) for (const n of m.addedNodes) if (n.classList && n.classList.contains('tr-ic')) added++; }).observe(grid, { childList: true, subtree: true });
    const app = (b) => (b.title.match(/Steam|OneDrive|Discord|Teams/) || ['?'])[0];
    const pos = () => Object.fromEntries([...grid.querySelectorAll('.tr-ic')].map((b) => { const r = b.getBoundingClientRect(); return [app(b), Math.round(r.left) + ',' + Math.round(r.top)]; }));
    // 1. 20 s : ordre d'arrivée, images et infobulles qui changent à chaque relevé (faux helper)
    let moves = 0, samples = 0, prev = pos(), tips = new Set(), imgs = new Set();
    const first = Object.keys(prev);
    for (const t0 = Date.now(); Date.now() - t0 < 20000; samples++) {
      await w(250);
      const cur = pos();
      for (const k of Object.keys(cur)) if (prev[k] && prev[k] !== cur[k]) moves++;
      for (const b of grid.querySelectorAll('.tr-ic')) { tips.add(b.title); imgs.add(b.querySelector('img').src); }
      prev = { ...prev, ...cur };
    }
    Object.assign(res, { samples, moves, added, first, tips: tips.size, imgs: imgs.size, tipOk: [...grid.querySelectorAll('.tr-ic')].every((b) => b.title && b.getAttribute('aria-label') === b.title) });
    // 2. clic droit : le menu de l'app prend le focus (simulé : document.hasFocus() faux), le panneau reste ouvert
    let focused = true;
    document.hasFocus = () => focused;
    const icon = (n) => [...grid.querySelectorAll('.tr-ic')].find((b) => app(b) === n);
    const right = (n) => icon(n).dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    const blur = () => { focused = false; window.dispatchEvent(new Event('blur')); };
    const steam = icon('Steam');
    right('Steam'); await w(50); blur(); await w(700);
    res.openDuringMenu = !!AY.openPanelOpen;
    focused = true; await w(2000); // Échap dans le menu : rien ne s'ouvre, le dock reprend le focus
    res.openAfterEsc = !!AY.openPanelOpen && icon('Steam') === steam;
    right('OneDrive'); await w(50); blur(); await w(700);
    res.openDuringMenu2 = !!AY.openPanelOpen;
    await w(2000); // entrée du menu qui ouvre une fenêtre : le panneau se ferme
    res.closedAfterWindow = !AY.openPanelOpen;
    // témoin : sans menu en cours, perdre le focus ferme le panneau
    focused = true; AY.togglePanel('tray', a, true); await w(800);
    blur(); await w(300);
    res.closedOnBlur = !AY.openPanelOpen;
    // clavier : focus sur une icône, flèche droite = icône suivante
    focused = true; AY.togglePanel('tray', a, true); await w(800);
    const g2 = document.querySelector('#panel .tr-grid'), l = [...g2.querySelectorAll('.tr-ic')];
    l[0].focus(); g2.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    res.kbd = document.activeElement === l[1];
    console.warn('TRAY-RESULT ' + JSON.stringify(res));
    return 1;
  })()`;
  const t = Date.now();
  spawnSync(electron, [...ARGS, '--user-data-dir=' + dir], {
    cwd: ROOT, timeout: 90e3, windowsHide: true, encoding: 'utf8',
    env: { ...process.env, AYBAR_FAKE: '1', AYBAR_SNAPSHOT: path.join(OUT, 'icones-cachees.png'), AYBAR_SNAPSHOT_JS: JS, AYBAR_SNAPSHOT_DELAY: '4000' },
  });
  const log = fs.existsSync(path.join(dir, 'aybar.log')) ? fs.readFileSync(path.join(dir, 'aybar.log'), 'utf8') : '';
  let r = {};
  try { r = JSON.parse(/TRAY-RESULT (\{.*\})/.exec(log)[1]); } catch {}
  const checks = [
    ['grille fixe de 6 × 40 px', r.cols === '40px 40px 40px 40px 40px 40px'],
    [`aucune icône déplacée ni recréée sur 20 s (${r.samples} relevés, ${r.tips} infobulles et ${r.imgs} images vues)`, r.samples >= 60 && r.moves === 0 && r.added <= 4 - (r.first || []).length && r.tips > 4 && r.imgs > 4],
    ['ordre alphabétique par app', ['Discord,Teams,OneDrive,Steam', 'Discord,OneDrive,Steam,Teams'].includes((r.first || []).join()) || JSON.stringify(r.first) === JSON.stringify(['Discord', 'OneDrive', 'Steam'])],
    ['infobulle et nom accessible sur chaque icône', r.tipOk],
    ['clic droit + focus perdu : panneau ouvert pendant le menu, puis ouvert après Échap (même bouton)', r.openDuringMenu && r.openAfterEsc],
    ['clic droit puis fenêtre ouverte par le menu : panneau fermé', r.openDuringMenu2 && r.closedAfterWindow],
    ['sans menu, focus perdu : panneau fermé', r.closedOnBlur],
    ['flèche droite : icône suivante', r.kbd],
    ['journal sans erreur', !log.split('\n').some((l) => BAD.test(l))],
  ];
  const bad = checks.filter(([, ok]) => !ok);
  if (bad.length) failed++;
  console.log(`${bad.length ? '✗' : '✓'} icônes cachées : grille stable, clic droit (${((Date.now() - t) / 1000).toFixed(1)} s)`);
  for (const [name] of bad) console.log('    échec : ' + name);
  if (bad.length) console.log('    résultats ' + JSON.stringify(r).slice(0, 600));
}

// Réglages : accueil par rubriques, une rubrique, retour par Échap, recherche ; recherche de la galerie des widgets
if (!WIN) {
  const dir = path.join(OUT, 'reglages-nav');
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({ welcomed: true, newsRead: require('../package.json').version }));
  const JS2 = `(async () => {
    const w = (ms) => new Promise((r) => setTimeout(r, ms)), p = document.querySelector('#panel'), r = {};
    for (let i = 0; i < 50 && !p.querySelector('[data-go]'); i++) await w(100);
    const vis = () => [...p.querySelectorAll('.sec')].filter((s) => !s.hidden).map((s) => s.dataset.t || 'widgets');
    r.home = p.querySelectorAll('[data-go]').length === 8 && !vis().some((t) => t === 'Dock');
    p.querySelector('[data-go=dock]').click(); await w(200);
    r.page = vis().join() === 'Dock,Session,Écrans' || vis().join() === 'Dock,Windows,Écrans';
    p.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await w(200);
    r.back = !p.querySelector('.st-home').hidden;
    const f = p.querySelector('.st-find'); f.value = 'plein écran'; f.dispatchEvent(new Event('input')); await w(200);
    r.find = vis().includes('Dock') && !vis().includes('Apparence') && [...p.querySelectorAll('.li')].some((l) => !l.hidden && /Masquer en plein écran/.test(l.textContent));
    f.value = 'zzzz'; f.dispatchEvent(new Event('input')); await w(100);
    r.none = !p.querySelector('.st-none').hidden;
    // Idées et bugs : texte tapé, aperçu du ticket GitHub avec les infos techniques
    f.value = ''; f.dispatchEvent(new Event('input')); p.querySelector('[data-go=ideas]').click(); await w(200);
    r.ideas = vis().join();
    const bug = p.querySelector('[data-fb=bug]'), send = p.querySelector('[data-fb-send=bug]'), off = send.disabled;
    bug.value = 'La barre clignote\\nquand je lance un jeu'; bug.dispatchEvent(new Event('input'));
    p.querySelector('[data-fb-see=bug]').click(); await w(800);
    const pre = p.querySelector('[data-fb-more=bug] .fb-pre').textContent;
    r.bug = off && !send.disabled && /^Bug : La barre clignote\\n/.test(pre) && pre.includes('Infos techniques') && pre.includes('Écrans :');
    const big = await window.ay.feedbackPreview({ kind: 'bug', text: 'x'.repeat(3000), tech: true });
    r.url = big.url.startsWith('https://github.com/aymanmechal/AyBar/issues/new?title=Bug') && big.url.length <= 7000 && !big.cut;
    AY.closePanel(); AY.editDock(true);
    for (let i = 0; i < 50 && !document.querySelector('.et-find'); i++) await w(100);
    // un widget de la galerie, cherché en majuscules sans accents : il reste, les autres sont filtrés
    const name = document.querySelector('.et-w').title, word = AY.fmt.fold(name).split(/[^a-z0-9]+/).find((x) => x.length > 2);
    const g = document.querySelector('.et-find'); g.value = word.toUpperCase(); g.dispatchEvent(new Event('input')); await w(100);
    const shown = [...document.querySelectorAll('.et-w')].filter((b) => !b.hidden).map((b) => b.title);
    r.gallery = shown.includes(name) && shown.length < document.querySelectorAll('.et-w').length ? 'ok' : name + ' : ' + shown.join();
    console.warn('NAV ' + JSON.stringify(r));
    return 1;
  })()`;
  const t = Date.now();
  spawnSync(electron, [...ARGS, '--user-data-dir=' + dir], {
    cwd: ROOT, timeout: 90e3, windowsHide: true, encoding: 'utf8',
    env: { ...process.env, AYBAR_FAKE: '1', AYBAR_SNAPSHOT: path.join(OUT, 'reglages-nav.png'), AYBAR_SNAPSHOT_PANEL: 'settings', AYBAR_SNAPSHOT_JS2: JS2, AYBAR_SNAPSHOT_DELAY: '3000' },
  });
  const log = fs.existsSync(path.join(dir, 'aybar.log')) ? fs.readFileSync(path.join(dir, 'aybar.log'), 'utf8') : '';
  let r = {};
  try { r = JSON.parse(/NAV (\{.*\})/.exec(log)[1]); } catch {}
  const checks = [
    ['accueil : 8 rubriques, sections cachées', r.home],
    ['Idées et bugs : ses sections, aperçu du ticket avec les infos techniques, adresse assez courte pour GitHub',
      r.ideas === 'Proposer une idée,Signaler un bug,Suivre les envois' && r.bug && r.url],
    ['rubrique « Dock et écrans » : ses sections seulement ; Échap revient à l\'accueil', r.page && r.back],
    ['recherche « plein écran » : la bonne ligne, rien d\'autre ; mot inconnu : message', r.find && r.none],
    ['galerie des widgets : recherche sans accents', r.gallery === 'ok'],
    ['journal sans erreur', !log.split('\n').some((l) => BAD.test(l))],
  ];
  const bad = checks.filter(([, ok]) => !ok);
  if (bad.length) failed++;
  console.log(`${bad.length ? '✗' : '✓'} réglages : rubriques et recherche (${((Date.now() - t) / 1000).toFixed(1)} s)`);
  for (const [name] of bad) console.log('    échec : ' + name);
  if (bad.length) console.log('    résultats ' + JSON.stringify(r));
}

// Rien que Discord (widget) et touche du clavier d'un bouton Raccourcis
if (!WIN) {
  const dir = path.join(OUT, 'discordsolo');
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({ widgets: ['start', 'apps', 'discordsolo', 'deck', 'clock', 'settings'], welcomed: true,
    deckButtons: [{ id: 'b1', label: 'Discord seul', icon: '', color: '', hotkey: 'Ctrl+Alt+F11', steps: [{ type: 'aybar', value: 'discordsolo', wait: 0 }] }] }));
  const JS2 = `(async () => {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const el = document.querySelector('.w-discordsolo'), r = {};
    el.click(); await wait(1500); r.on = el.classList.contains('ds-on');
    el.click(); await wait(1500); r.off = !el.classList.contains('ds-on');
    r.taken = await window.ay.deckTaken();
    console.warn('SOLO ' + JSON.stringify(r));
    return 1;
  })()`;
  const t = Date.now();
  spawnSync(electron, [...ARGS, '--user-data-dir=' + dir], {
    cwd: ROOT, timeout: 90e3, windowsHide: true, encoding: 'utf8',
    env: { ...process.env, AYBAR_FAKE: '1', AYBAR_SNAPSHOT: path.join(OUT, 'deck.png'), AYBAR_SNAPSHOT_PANEL: 'deck', AYBAR_SNAPSHOT_JS2: JS2, AYBAR_SNAPSHOT_DELAY: '4000' },
  });
  const log = fs.existsSync(path.join(dir, 'aybar.log')) ? fs.readFileSync(path.join(dir, 'aybar.log'), 'utf8') : '';
  let r = {};
  try { r = JSON.parse(/SOLO (\{.*\})/.exec(log)[1]); } catch {}
  const checks = [
    ['clic : autres apps coupées, Discord et l\'app déjà muette laissés', r.on === true && /rien que Discord : 3 app\(s\) coupée\(s\)/.test(log)],
    ['second clic : son remis', r.off === true && /rien que Discord : son des apps remis 3/.test(log)],
    ['touche du bouton prise', /raccourcis : touches 1 prise\(s\)/.test(log) && Array.isArray(r.taken) && !r.taken.length],
    ['journal sans erreur', !log.split('\n').some((l) => BAD.test(l))],
  ];
  const bad = checks.filter(([, ok]) => !ok);
  if (bad.length) failed++;
  console.log(`${bad.length ? '✗' : '✓'} rien que Discord et touches des raccourcis (${((Date.now() - t) / 1000).toFixed(1)} s)`);
  for (const [name] of bad) console.log('    échec : ' + name);
  if (bad.length) console.log('    résultats ' + JSON.stringify(r).slice(0, 600) + '\n' + log.split('\n').filter((l) => /rien que|raccourcis|rror/.test(l)).join('\n'));
}
// Pastilles Discord (mode simulé) : Discord pose sa pastille sur son bouton (image + « 3 notifications »), puis la retire
// (AYBAR_FAKE_BADGE_OFF) : la tuile la garde, découpée dans l'icône, et le panneau propose « Effacer » ; page « Pastilles »
// (forme, couleur, taille, remise à zéro, retour) ; sans « Garder », la tuile suit Discord ; Discord au premier plan l'efface.
{
  const dir = path.join(OUT, 'dcbadge');
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({ welcomed: true, widgets: ['start', 'apps', 'discord', 'clock', 'settings'] }));
  const JS2 = `(async () => {
    const w = (ms) => new Promise((r) => setTimeout(r, ms)), q = (x) => document.querySelector(x), r = {};
    const until = async (f, s = 8) => { for (let i = 0; i < s * 10 && !f(); i++) await w(100); return !!f(); };
    const tile = () => q('.w-discord .dcb-b');
    r.shown = await until(() => tile());
    r.n = tile() ? tile().textContent : '';
    r.cut = q('.w-discord .dc-ic').classList.contains('cut-n');
    // Discord retire sa pastille (AYBAR_FAKE_BADGE_OFF) : elle reste sur la tuile, « Effacer » apparaît dans le panneau
    r.offered = await until(() => q('[data-act=clear]') && !q('[data-act=clear]').hidden);
    r.kept = !!tile() && tile().textContent === '3';
    r.menu = AY.registry.get('discord').actions(q('.w-discord')).map((a) => a.label);
    // page « Pastilles » : ouverte par sa ligne, chaque réglage passe tout de suite sur la tuile et l'aperçu
    q('[data-act=badges]').click(); await w(200);
    r.page = q('#panel .ph-title').textContent;
    r.sections = [...document.querySelectorAll('#panel .sec-h')].map((n) => n.textContent);
    q('[data-set=number][data-v=""]').click(); await w(100);
    r.dot = !!q('.w-discord .dcb-b.d') && !q('.w-discord .dcb-b').textContent && q('.w-discord .dc-ic').classList.contains('cut-d');
    q('[data-col=notif][data-c="#00a8fc"]').click(); await w(100);
    r.color = getComputedStyle(tile()).backgroundColor;
    q('[data-set=size][data-v=l]').click(); await w(100);
    r.big = Math.round(tile().getBoundingClientRect().width * 10) / 10;
    r.prev = [...document.querySelectorAll('.dcb-pv small')].map((n) => n.textContent);
    q('[data-reset]').click(); await w(100);
    r.reset = tile().textContent === '3' && getComputedStyle(tile()).backgroundColor === 'rgb(242, 63, 67)';
    q('[data-back]').click(); await w(200);
    r.back = !!q('[data-act=badges]');
    // sans « Garder » : la pastille suit Discord, donc plus rien
    AY.store.set('discord.badges', { keep: false }); await w(100);
    r.live = !tile();
    AY.store.set('discord.badges', {}); await w(100);
    r.keptAgain = !!tile();
    // Afficher Discord : au premier plan, il montre lui-même ses non-lus, la pastille gardée repart de la sienne (aucune)
    q('[data-act=show]').click();
    r.seen = await until(() => !tile(), 3);
    console.warn('DCBADGE ' + JSON.stringify(r));
    return 1;
  })()`;
  const t = Date.now();
  spawnSync(electron, [...ARGS, '--user-data-dir=' + dir], {
    cwd: ROOT, timeout: 90e3, windowsHide: true, encoding: 'utf8',
    env: { ...process.env, AYBAR_FAKE: '1', AYBAR_FAKE_BADGE_OFF: '3000', AYBAR_SNAPSHOT: path.join(OUT, 'discord-pastilles.png'), AYBAR_SNAPSHOT_PANEL: 'discord',
      AYBAR_SNAPSHOT_JS2: JS2, AYBAR_SNAPSHOT_DELAY: '2500' },
  });
  const log = fs.existsSync(path.join(dir, 'aybar.log')) ? fs.readFileSync(path.join(dir, 'aybar.log'), 'utf8') : '';
  let r = {};
  try { r = JSON.parse(/DCBADGE (\{.*\})/.exec(log)[1]); } catch {}
  const checks = [
    ['pastille de Discord lue (« 3 notifications ») et découpée dans l\'icône', r.shown && r.n === '3' && r.cut && /discord pastille Discord "3 notifications" 3/.test(log)],
    ['retirée par Discord : gardée sur la tuile, « Effacer » proposé', r.offered && r.kept && (r.menu || []).includes('Effacer la pastille')],
    ['page Pastilles : quatre parties, forme point, couleur, grande taille, remise à zéro, retour', r.page === 'Pastilles' && (r.sections || []).length === 4 && r.dot
      && r.color === 'rgb(0, 168, 252)' && r.big === 12.5 && r.reset && r.back],
    ['sans « Garder » : la tuile suit Discord', r.live && r.keptAgain],
    ['Discord au premier plan : pastille gardée effacée', r.seen],
    ['journal sans erreur', !log.split('\n').some((l) => BAD.test(l))],
  ];
  const bad = checks.filter(([, ok]) => !ok);
  if (bad.length) failed++;
  console.log(`${bad.length ? '✗' : '✓'} pastilles Discord : gardées, effacées, page de réglages (${((Date.now() - t) / 1000).toFixed(1)} s)`);
  for (const [name] of bad) console.log('    échec : ' + name);
  if (bad.length) console.log('    résultats ' + JSON.stringify(r).slice(0, 600) + '\n' + log.split('\n').filter((l) => /pastille|rror/.test(l)).join('\n'));
}

// Mode cinéma (widget), sur un seul écran : assombri et utilisable, intensité, noir, rallumé (plusieurs écrans : scripts/unit.js)
if (!WIN) {
  const dir = path.join(OUT, 'cinema');
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({ widgets: ['start', 'apps', 'cinema', 'clock', 'settings'], cinemaDim: 50, welcomed: true }));
  const JS2 = `(async () => {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const p = document.querySelector('#panel'), r = {}, on = () => document.querySelector('.w-cinema').classList.contains('cn-on');
    const mode = async (m) => { p.querySelector('[data-now=' + m + ']').click(); await wait(1200); return [p.querySelector('.cn-s').className, on(), !!p.querySelector('.cn-sl')].join('|'); };
    r.map = p.querySelectorAll('.cn-s').length;
    r.dim = await mode('dim');
    p.querySelector('.cn-sl').dispatchEvent(new KeyboardEvent('keydown', { key: 'PageUp' })); await wait(1000);
    r.level = p.querySelector('.cn-sl').getAttribute('aria-valuenow');
    r.black = await mode('black'); r.on = await mode('on');
    console.warn('CINEMA ' + JSON.stringify(r));
    return 1;
  })()`;
  const t = Date.now();
  spawnSync(electron, [...ARGS, '--user-data-dir=' + dir], {
    cwd: ROOT, timeout: 90e3, windowsHide: true, encoding: 'utf8',
    env: { ...process.env, AYBAR_FAKE: '1', AYBAR_FAKE_SECONDARY: '1', AYBAR_SNAPSHOT: path.join(OUT, 'cinema.png'), AYBAR_SNAPSHOT_PANEL: 'cinema', AYBAR_SNAPSHOT_JS2: JS2, AYBAR_SNAPSHOT_DELAY: '4000' },
  });
  const log = fs.existsSync(path.join(dir, 'aybar.log')) ? fs.readFileSync(path.join(dir, 'aybar.log'), 'utf8') : '';
  let r = {}, saved = {};
  try { r = JSON.parse(/CINEMA (\{.*\})/.exec(log)[1]); } catch {}
  try { saved = Object.values(JSON.parse(fs.readFileSync(path.join(dir, 'config.json'), 'utf8')).cinemaScreens)[0]; } catch {}
  const checks = [
    ['« Assombri » : voile utilisable, tuile allumée, réglette', r.map === 1 && r.dim === 'cn-s dim sel|true|true' && /mode cinéma : assombri à 50 %, utilisable, principal/.test(log)],
    ['réglette : intensité changée et enregistrée', r.level === '60' && (saved || {}).dim === 60],
    ['« Noir », puis « Allumé »', r.black === 'cn-s black sel|true|false' && /^cn-s on sel\|false/.test(r.on) && /mode cinéma : noir, principal/.test(log)],
    ['journal sans erreur', !log.split('\n').some((l) => BAD.test(l))],
  ];
  const bad = checks.filter(([, ok]) => !ok);
  if (bad.length) failed++;
  console.log(`${bad.length ? '✗' : '✓'} mode cinéma : assombri, intensité, noir, allumé (${((Date.now() - t) / 1000).toFixed(1)} s)`);
  for (const [name] of bad) console.log('    échec : ' + name);
  if (bad.length) console.log('    résultats ' + JSON.stringify([r, saved]).slice(0, 600));
}

// Minuteur : alarme douce jusqu'à « Arrêter » (bulle, tuile qui respire, +5 min) et mode Réveil
{
  const dir = path.join(OUT, 'alarme');
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({ widgets: ['start', 'apps', 'timer', 'clock', 'settings'], welcomed: true }));
  const JS2 = `(async () => {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const p = document.querySelector('#panel'), r = {};
    p.querySelector('[data-mode=alarm]').click(); await wait(200);
    p.querySelector('.tm-rv-add').t.value = '07:30'; p.querySelector('[data-rep=weekdays]').click(); await wait(100);
    p.querySelector('.tm-rv-add').requestSubmit(); await wait(200);
    r.list = [...p.querySelectorAll('.tm-rv')].map((n) => n.querySelector('b').textContent + ' ' + n.querySelector('small').textContent.split(' · ')[0]);
    r.leds = !!p.querySelector('[data-act=leds].on');
    // réveil lumineux : profil Naturel, enregistré avec le réveil, puis modifié (même réveil)
    p.querySelector('[data-wk=profile][data-v=natural]').click(); await wait(150);
    r.wkStrip = p.querySelectorAll('.tm-wk-strip i').length;
    p.querySelector('.tm-rv-add').t.value = '06:45'; p.querySelector('.tm-rv-add').requestSubmit(); await wait(200);
    const wk = () => AY.timerAlarm.reveils().find((x) => x.time === '06:45');
    r.wake = wk() && wk().wake && [wk().wake.minutes, wk().wake.light, wk().wake.sound].join();
    p.querySelector('[data-rv="' + wk().id + '"] [data-rvedit]').click(); await wait(150);
    const mn = p.querySelector('.tm-wk [name=minutes]'); mn.value = '60'; mn.dispatchEvent(new Event('change')); await wait(150);
    p.querySelector('.tm-rv-add').requestSubmit(); await wait(200);
    r.wakeEdit = AY.timerAlarm.reveils().length === 2 && wk().wake.minutes === 60 && wk().wake.profile === 'custom';
    // arrêt en deux temps
    AY.timerAlarm.start('Réveil · 06:45', 'Il est 06:45', { ...wk().wake, challenge: true, sound: false, hold: 0 }); await wait(1500);
    AY.timerAlarm.stop(); await wait(300);
    r.challenge = AY.timerAlarm.ringing() && [...document.querySelectorAll('.ag-toast')].some((n) => /Tu es bien réveillé/.test(n.textContent));
    const yes = [...document.querySelectorAll('.ag-toast button')].find((b) => b.textContent === 'Je suis levé');
    if (yes) yes.click(); await wait(600);
    r.challengeStop = !AY.timerAlarm.ring();
    AY.timerAlarm.start('Minuteur terminé', '5 min écoulées'); await wait(1800);
    const toast = () => document.querySelector('.ag-toast.tm-ring-toast');
    r.toast = toast() ? [...toast().querySelectorAll('button')].map((b) => b.textContent) : null;
    r.ringing = !!document.querySelector('.w-timer.ringing');
    r.panelRing = !!p.querySelector('.tm-ring.on');
    toast().querySelector('button').click(); await wait(1500);
    r.snoozed = !AY.timerAlarm.ringing() && !!AY.timerAlarm.ring() && !toast() && !document.querySelector('.w-timer.ringing');
    AY.timerAlarm.stop(); await wait(600);
    r.stopped = !AY.timerAlarm.ring() && !p.querySelector('.tm-ring');
    console.warn('ALARME ' + JSON.stringify(r));
    return 1;
  })()`;
  const t = Date.now();
  spawnSync(electron, [...ARGS, '--user-data-dir=' + dir], {
    cwd: ROOT, timeout: 90e3, windowsHide: true, encoding: 'utf8',
    env: { ...process.env, ...(WIN ? {} : { AYBAR_FAKE: '1' }), AYBAR_SNAPSHOT: path.join(OUT, 'alarme.png'), AYBAR_SNAPSHOT_PANEL: 'timer', AYBAR_SNAPSHOT_JS2: JS2, AYBAR_SNAPSHOT_DELAY: '4000' },
  });
  const log = fs.existsSync(path.join(dir, 'aybar.log')) ? fs.readFileSync(path.join(dir, 'aybar.log'), 'utf8') : '';
  let r = {};
  try { r = JSON.parse(/ALARME (\{.*\})/.exec(log)[1]); } catch {}
  const checks = [
    ['réveil ajouté : 07:30, en semaine', JSON.stringify(r.list) === JSON.stringify(['07:30 En semaine'])],
    ['réveil lumineux : profil Naturel (aube 30 min, son) gardé, puis modifié (1 h)', r.wkStrip === 24 && r.wake === '30,true,true' && r.wakeEdit === true],
    ['arrêt en deux temps : « Arrêter » demande « Je suis levé »', r.challenge === true && r.challengeStop === true],
    ['LED Lueur cochées par défaut', r.leds === true],
    ['alarme : bulle +5 min / Arrêter, tuile et panneau qui respirent', JSON.stringify(r.toast) === '["+5 min","Arrêter"]' && r.ringing === true && r.panelRing === true],
    ['+5 min : se tait et reste reportée', r.snoozed === true],
    ['Arrêter : plus d\'alarme', r.stopped === true],
    ['journal sans erreur', !log.split('\n').some((l) => BAD.test(l))],
  ];
  const bad = checks.filter(([, ok]) => !ok);
  if (bad.length) failed++;
  console.log(`${bad.length ? '✗' : '✓'} minuteur : alarme douce et réveil (${((Date.now() - t) / 1000).toFixed(1)} s)`);
  for (const [name] of bad) console.log('    échec : ' + name);
  if (bad.length) console.log('    résultats ' + JSON.stringify(r).slice(0, 600));
}

// À propos (Réglages) : logo et mot-symbole chargés depuis assets/, promesse, version, liens, ligne Nouveautés ; barre de marque sous le widget ouvert
{
  const dir = path.join(OUT, 'a-propos');
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({ welcomed: true }));
  const JS2 = `(async () => {
    for (let i = 0; i < 50 && !document.querySelector('#panel [data-go=help]'); i++) await new Promise((r) => setTimeout(r, 100));
    document.querySelector('#panel [data-go=help]').click();
    const a = document.querySelector('#panel .ay-about');
    a.scrollIntoView(); await new Promise((r) => setTimeout(r, 300));
    const img = (s) => { const i = a.querySelector(s); return !!i && i.complete && i.naturalWidth > 0 && i.getBoundingClientRect().height > 0; };
    const mark = getComputedStyle(document.querySelector('.w-settings.active'), '::after');
    // style par défaut : Ay (clé 'peche', corail) ; Solide, Givre et Eau portent le jaune
    const MARK = { peche: { light: 'rgb(255, 107, 69)', dark: 'rgb(255, 118, 80)' }, solid: { light: 'rgb(107, 80, 0)', dark: 'rgb(255, 204, 0)' } }[document.body.dataset.style][document.body.dataset.scheme];
    console.warn('A-PROPOS ' + JSON.stringify({ logo: img('.ay-logo'), wordmark: img('.ay-wordmark'), text: a.innerText,
      style: (document.querySelector('#panel .style-pick[data-v=peche]') || {}).textContent,
      links: [...a.querySelectorAll('[data-url]')].map((l) => l.dataset.url), news: !!document.querySelector('#panel [data-act=news]'), mark: mark.content !== 'none' && mark.width === '16px' && mark.backgroundImage === 'none' && MARK === mark.backgroundColor ? true : [mark.width, mark.backgroundImage, mark.backgroundColor, MARK] }));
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
  const { version, homepage, aybarSite } = require('../package.json');
  const asset = (f) => fs.readFileSync(path.join(ROOT, 'assets', f), 'utf8');
  const checks = [
    ['logo et mot-symbole affichés', r.logo === true && r.wordmark === true],
    ['logo Ay : carré aux coins doux, barre corail ; mot-symbole en tracés, sans police', /<rect [^>]*rx="58"/.test(asset('logo.svg')) && asset('logo.svg').includes('#FF6B45')
      && ['wordmark.svg', 'wordmark-on-dark.svg'].every((f) => !/<text|font-family/.test(asset(f)))],
    ['style principal affiché sous le nom « Ay »', r.style === 'Ay'],
    ['texte, version et nombre de widgets', /faite par Ayman\./.test(r.text) && String(r.text).includes('Version ' + version) && / \d{2} widgets /.test(r.text)],
    ['liens Site, Signaler un souci ; ligne Nouveautés', JSON.stringify(r.links) === JSON.stringify([aybarSite, homepage + '/issues']) && r.news === true],
    ['barre plate sous le widget ouvert, couleur de l\'accent du style (corail du style Ay)', r.mark === true],
    ['journal sans erreur', !log.split('\n').some((l) => BAD.test(l))],
  ];
  const bad = checks.filter(([, ok]) => !ok);
  if (bad.length) failed++;
  console.log(`${bad.length ? '✗' : '✓'} à propos : logo, mot-symbole, version, liens (${((Date.now() - t) / 1000).toFixed(1)} s)`);
  for (const [name] of bad) console.log('    échec : ' + name);
  if (bad.length) console.log('    résultats ' + JSON.stringify(r).slice(0, 600));
}

// Clair le jour, sombre la nuit : heures saisies, soleil (calcul local), valeurs refusées, lignes des Réglages
{
  const dir = path.join(OUT, 'jour-nuit');
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({ welcomed: true }));
  const JS2 = `(async () => {
    const w = (ms) => new Promise((r) => setTimeout(r, ms)), h = (n) => new Date(Date.now() + n * 3600e3).toTimeString().slice(0, 5);
    const sc = () => document.body.dataset.scheme, q = (s) => document.querySelector('#panel ' + s), r = {};
    await window.ay.setConfig({ mode: 'hours', dayStart: h(-1), nightStart: h(1) }); await w(500);
    r.day = sc(); r.rows = document.querySelectorAll('#panel [data-time]').length;
    await window.ay.setConfig({ dayStart: h(1), nightStart: h(2) }); await w(500);
    r.night = sc();
    const was = await window.ay.getConfig(); // pas h() à nouveau : la minute peut avoir changé entre-temps
    const c = await window.ay.setConfig({ mode: 'nuit', dayStart: '25:00', nightStart: 7, sunPos: { lat: 300, lon: 2 } });
    r.bad = [c.mode, c.dayStart === was.dayStart, c.nightStart === was.nightStart, c.sunPos];
    await window.ay.setConfig({ mode: 'sun', sunPos: { lat: 48.8566, lon: 2.3522, name: 'Paris' } }); await w(500);
    const s = await window.ay.getScheme(), now = Date.now();
    r.sun = { pos: (await window.ay.getConfig()).sunPos, ok: s.set - s.rise > 7 * 3600e3 && s.set - s.rise < 17 * 3600e3, scheme: sc() === (now >= s.rise && now < s.set ? 'light' : 'dark'), hint: (q('.sun-st') || {}).textContent };
    console.warn('JOUR-NUIT ' + JSON.stringify(r));
    return 1;
  })()`;
  const t = Date.now();
  spawnSync(electron, [...ARGS, '--user-data-dir=' + dir], {
    cwd: ROOT, timeout: 90e3, windowsHide: true, encoding: 'utf8',
    env: { ...process.env, AYBAR_FAKE: '1', AYBAR_SNAPSHOT: path.join(OUT, 'jour-nuit.png'), AYBAR_SNAPSHOT_PANEL: 'settings', AYBAR_SNAPSHOT_JS2: JS2, AYBAR_SNAPSHOT_DELAY: '5000' },
  });
  const log = fs.existsSync(path.join(dir, 'aybar.log')) ? fs.readFileSync(path.join(dir, 'aybar.log'), 'utf8') : '';
  let r = {};
  try { r = JSON.parse(/JOUR-NUIT (\{.*\})/.exec(log)[1]); } catch {}
  const checks = [
    ['heures : clair entre le début du jour et celui de la nuit, sombre ensuite ; deux champs heure', r.day === 'light' && r.night === 'dark' && r.rows === 2],
    ['valeurs invalides ignorées', JSON.stringify(r.bad) === JSON.stringify(['hours', true, true, null])],
    ['soleil : position arrondie, lever et coucher plausibles, mode du moment, ligne des Réglages', !!r.sun && r.sun.ok && r.sun.scheme
      && JSON.stringify(r.sun.pos) === JSON.stringify({ lat: 48.86, lon: 2.35, name: 'Paris' }) && /^Lever .* · coucher .* · Paris$/.test(r.sun.hint)],
    ['journal sans erreur', !log.split('\n').some((l) => BAD.test(l))],
  ];
  const bad = checks.filter(([, ok]) => !ok);
  if (bad.length) failed++;
  console.log(`${bad.length ? '✗' : '✓'} clair le jour, sombre la nuit : heures, soleil, validation (${((Date.now() - t) / 1000).toFixed(1)} s)`);
  for (const [name] of bad) console.log('    échec : ' + name);
  if (bad.length) console.log('    résultats ' + JSON.stringify(r).slice(0, 600));
}

// Icônes Phosphor : toutes celles qu'AyBar nomme existent et ont un dessin ; rendu dans chaque panneau (sombre et clair),
// la barre et le mode personnalisation, en 16 / 20 / 24 px ; épaisseur Regular / Bold ; licence jointe
{
  const dir = path.join(OUT, 'icones');
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({ welcomed: true }));
  // noms écrits en dur dans le code : 1er argument de Icons.get / Icons.duo, « icon: '…' », « lib:… », bibliothèque des Raccourcis
  const RJS = path.join(ROOT, 'src', 'renderer', 'js');
  const jsFiles = fs.readdirSync(RJS, { recursive: true }).filter((f) => f.endsWith('.js')).map((f) => path.join(RJS, f));
  const sandbox = { window: {}, document: { body: { dataset: {} } }, console };
  require('vm').runInNewContext(fs.readFileSync(path.join(RJS, 'icons.js'), 'utf8'), sandbox);
  const I = sandbox.window.Icons, table = I.names.slice();
  const used = new Map();
  for (const f of jsFiles) {
    const src = fs.readFileSync(f, 'utf8'), rel = path.relative(RJS, f);
    for (const [, n] of src.matchAll(/Icons\.add\(\{\s*(\w+):/g)) I.add({ [n]: 'M0' });
    const take = (n) => { if (!used.has(n)) used.set(n, rel); };
    for (const m of src.matchAll(/Icons\.(?:get|duo)\(/g)) {
      let i = m.index + m[0].length, depth = 0, arg = '';
      for (; i < src.length; i++) { const c = src[i]; if ('([{'.includes(c)) depth++; else if (')]}'.includes(c)) { if (!depth) break; depth--; } else if (c === ',' && !depth) break; arg += c; }
      for (const [, n] of arg.matchAll(/(?<!==\s*)'(\w+)'(?!\s*\+)/g)) take(n); // ni « x === 'a' », ni préfixe « 'wifi' + n »
    }
    for (const [, n] of src.matchAll(/\bicon: '(?:lib:)?(\w+)'/g)) take(n);
    const lib = /const LIB = \[([^\]]*)\]/.exec(src);
    if (lib) for (const [, n] of lib[1].matchAll(/'(\w+)'/g)) take(n);
  }
  const unknown = [...used].filter(([n]) => !I.has(n)).map(([n, f]) => `${n} (${f})`);
  const P = fs.readFileSync(path.join(RJS, 'icons.js'), 'utf8');
  const emptyData = table.filter((n) => !/^M[\d.,\sA-Za-z-]{20,}$/.test((/ d="([^"]+)"/.exec(I.get(n, 24)) || [])[1] || ''));
  const JS2 = `(async () => {
    const K = AY._, wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const res = { panels: 0, icons: 0, empty: [], outside: [], bbox: [], sizes: {}, errs: [] };
    // toutes les icônes du tableau : dessin non vide (au moins 64 sur 256) et dans le viewBox
    const box = document.createElement('div'); box.style.cssText = 'position:fixed;left:0;top:0;opacity:0;pointer-events:none';
    document.body.append(box);
    for (const n of Icons.names) {
      box.innerHTML = Icons.get(n, 24);
      const b = box.querySelector('svg').getBBox(), m = Math.max(b.width, b.height);
      if (!(m >= 64 && b.x >= -0.5 && b.y >= -0.5 && b.x + b.width <= 256.5 && b.y + b.height <= 256.5)) res.bbox.push(n + ':' + [b.x, b.y, b.width, b.height].map(Math.round).join(','));
    }
    for (const s of [16, 20, 24]) { box.innerHTML = Icons.names.map((n) => Icons.get(n, s)).join(''); res.sizes[s] = [...box.children].filter((e) => { const r = e.getBoundingClientRect(); return r.width === s && r.height === s; }).length; }
    box.remove();
    const scan = (root, where) => {
      const pr = root.getBoundingClientRect();
      for (const svg of root.querySelectorAll('svg.ico')) {
        if (!svg.getClientRects().length) continue;
        res.icons++;
        const p = svg.querySelector('path'), r = svg.getBoundingClientRect();
        if (!p || !p.getAttribute('d') || !(p.getBBox().width > 0) || getComputedStyle(p).fill === 'none' || getComputedStyle(svg).opacity === '0') res.empty.push(where);
        if (root.id === 'panel' && r.width && (r.left < pr.left - 1 || r.right > pr.right + 1)) res.outside.push(where);
      }
    };
    const ids = [...AY.registry.keys()];
    for (const id of ids) if (!document.querySelector('.w-' + id)) K.config.widgets.splice(-1, 0, id);
    K.mountDock(); await wait(800);
    scan(document.querySelector('#dock') || document.body, 'dock');
    for (const scheme of ['dark', 'light']) {
      document.body.dataset.scheme = scheme;
      for (const [id, def] of AY.registry) {
        if (!def.panel) continue;
        const el = document.querySelector('.w-' + id);
        try { AY.togglePanel(id, el, true); } catch (e) { res.errs.push(id + ' ' + e.message); continue; }
        await wait(350);
        const p = document.querySelector('#panel'); if (p) { res.panels++; scan(p, scheme + ':' + id); }
        K.closePanel(); await wait(60);
      }
    }
    K.setEdit(true); await wait(600); scan(document.body, 'perso'); K.setEdit(false);
    // épaisseur : Regular (0) dans le style Ay, Bold (8) sur une coche et partout en Terminal
    const probe = document.createElement('div'); probe.innerHTML = Icons.get('cpu', 18) + '<span class="check">' + Icons.get('check', 18) + '</span>';
    document.body.append(probe);
    const sw = () => [...probe.querySelectorAll('svg')].map((s) => getComputedStyle(s).strokeWidth).join(' ');
    res.weight = { ay: sw() };
    const st = document.body.dataset.style; document.body.dataset.style = 'terminal'; res.weight.terminal = sw(); document.body.dataset.style = st;
    probe.remove();
    res.missing = [...Icons.missing];
    console.warn('ICONES ' + JSON.stringify(res));
  })()`;
  const t = Date.now();
  spawnSync(electron, [...ARGS, '--user-data-dir=' + dir], {
    cwd: ROOT, timeout: 150e3, windowsHide: true, encoding: 'utf8',
    env: { ...process.env, ...(WIN ? {} : { AYBAR_FAKE: '1' }), AYBAR_SNAPSHOT: path.join(OUT, 'icones.png'), AYBAR_SNAPSHOT_JS2: JS2, AYBAR_SNAPSHOT_DELAY: '4000' },
  });
  const log = fs.existsSync(path.join(dir, 'aybar.log')) ? fs.readFileSync(path.join(dir, 'aybar.log'), 'utf8') : '';
  let r = {};
  try { r = JSON.parse(/ICONES (\{.*\})/.exec(log)[1]); } catch {}
  const lic = path.join(RJS, 'LICENSE-phosphor.txt');
  const checks = [
    ['chaque icône nommée dans le code existe (' + used.size + ' noms)', !unknown.length],
    ['chaque icône du tableau a un tracé Phosphor (' + I.names.length + ')', !emptyData.length],
    ['licence MIT de Phosphor jointe, rien chargé sur Internet', fs.existsSync(lic) && /MIT License/.test(fs.readFileSync(lic, 'utf8')) && !/https?:\/\/(?!phosphoricons\.com)/.test(P.replace(/^\s*\/\/.*$/gm, ''))],
    ['dessin non vide et dans le cadre, rendu en 16 / 20 / 24 px', Array.isArray(r.bbox) && !r.bbox.length && [16, 20, 24].every((s) => r.sizes[s] === I.names.length)],
    ['tous les panneaux ouverts en sombre et en clair, aucune icône vide ni hors du panneau', r.panels >= 60 && r.icons > 300 && !r.empty.length && !r.outside.length && !r.errs.length],
    ['aucun nom inconnu demandé pendant l\'essai', Array.isArray(r.missing) && !r.missing.length],
    ['épaisseur : Regular dans le style Ay, Bold sur une coche et dans le style Terminal', !!r.weight && r.weight.ay === '0px 8px' && r.weight.terminal === '8px 8px'],
    ['journal sans erreur', !log.split('\n').some((l) => BAD.test(l))],
  ];
  const bad = checks.filter(([, ok]) => !ok);
  if (bad.length) failed++;
  console.log(`${bad.length ? '✗' : '✓'} icônes Phosphor : noms connus, dessins non vides, panneaux, épaisseurs (${((Date.now() - t) / 1000).toFixed(1)} s)`);
  for (const [name] of bad) console.log('    échec : ' + name);
  if (bad.length) console.log('    ' + JSON.stringify({ unknown, emptyData, ...r }).slice(0, 800));
}
// Style Ay (clé 'peche', style principal) : install neuve en Ay ; une ancienne config passe sur Ay une seule fois (mode et accent
// gardés, retour à l'ancien style respecté à la relance) ; couleurs calculées du dock, du panneau et du bouton principal en
// clair et en sombre ; polices embarquées chargées depuis les fichiers de l'app ; aucun débordement dans les panneaux principaux.
{
  const t = Date.now();
  const run = (name, cfg, js) => {
    const dir = path.join(OUT, 'peche-' + name);
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });
    if (cfg) fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify(cfg));
    const again = (js2) => {
      spawnSync(electron, [...ARGS, '--user-data-dir=' + dir], {
        cwd: ROOT, timeout: 90e3, windowsHide: true, encoding: 'utf8',
        env: { ...process.env, ...(WIN ? {} : { AYBAR_FAKE: '1' }), AYBAR_SNAPSHOT: path.join(OUT, `peche-${name}.png`), AYBAR_SNAPSHOT_JS2: js2, AYBAR_SNAPSHOT_DELAY: '4000' },
      });
      const log = fs.existsSync(path.join(dir, 'aybar.log')) ? fs.readFileSync(path.join(dir, 'aybar.log'), 'utf8') : '';
      let cfgAfter = {};
      try { cfgAfter = JSON.parse(fs.readFileSync(path.join(dir, 'config.json'), 'utf8')); } catch {}
      let r = {};
      try { r = JSON.parse(/PECHE (\{.*\})/.exec(log)[1].replace(/ \S+:\d+$/, '')); } catch {}
      return { log, cfg: cfgAfter, r, dir };
    };
    return Object.assign(again(js), { again });
  };
  const STYLE = `(async () => console.warn('PECHE ' + JSON.stringify({ style: document.body.dataset.style, scheme: document.body.dataset.scheme,
    dock: getComputedStyle(document.querySelector('#dock')).backgroundColor, accent: getComputedStyle(document.body).getPropertyValue('--accent').trim().toLowerCase() })))()`;
  // couleurs, polices et débordements : panneau Réglages (puis les principaux), un bouton principal posé dedans pour la mesure
  const LOOK = `(async () => {
    const w = (ms) => new Promise((r) => setTimeout(r, ms)), r = { style: document.body.dataset.style, scheme: document.body.dataset.scheme };
    const lum = (c) => { const v = c.match(/[\\d.]+/g).slice(0, 3).map((x) => { x /= 255; return x <= .03928 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4; }); return .2126 * v[0] + .7152 * v[1] + .0722 * v[2]; };
    const ratio = (a, b) => { const x = lum(a), y = lum(b); return +((Math.max(x, y) + .05) / (Math.min(x, y) + .05)).toFixed(2); };
    const cs = (s) => getComputedStyle(typeof s === 'string' ? document.querySelector(s) : s);
    const open = async (id) => { AY.togglePanel(id, document.querySelector('.w-' + id)); await w(1300); };
    await open('settings');
    const p = document.querySelector('#panel'), li = p.querySelector('.li'), btn = document.createElement('button');
    btn.className = 'btn primary'; btn.textContent = 'Enregistrer'; p.querySelector('.ph').append(btn);
    r.dock = [cs('#dock').backgroundColor, cs('.w-clock').color]; r.dockRatio = ratio(r.dock[1], r.dock[0]);
    r.panel = [cs(p).backgroundColor, cs(li).backgroundColor, cs(li).color, cs(p.querySelector('.ph-title')).color];
    r.panelRatio = Math.min(ratio(r.panel[2], r.panel[1]), ratio(r.panel[3], r.panel[0]));
    r.btn = [cs(btn).backgroundColor, cs(btn).color]; r.btnRatio = ratio(r.btn[1], r.btn[0]);
    r.mark = getComputedStyle(document.querySelector('.w-settings.active'), '::after').backgroundColor;
    r.fontText = cs(li).fontFamily.split(',')[0]; r.fontTitle = cs(p.querySelector('.ph-title')).fontFamily.split(',')[0];
    await document.fonts.ready;
    r.fonts = [...document.fonts].filter((f) => /^"?(Instrument Sans|Bricolage Grotesque)"?$/.test(f.family) && f.status === 'loaded').map((f) => f.family.replace(/"/g, ''));
    btn.remove();
    r.over = {};
    for (const id of ['settings', 'agenda', 'claude', 'status', 'todos', 'timer', 'media', 'notes']) {
      if (!document.querySelector('.w-' + id)) { r.over[id] = 'absent'; continue; }
      if (id !== 'settings') await open(id);
      const q = document.querySelector('#panel'), pr = q.getBoundingClientRect();
      const out = pr.left < 0 || pr.top < 0 || pr.right > innerWidth || pr.bottom > innerHeight || q.scrollWidth > q.clientWidth + 1;
      // débordement : du texte, ou un enfant dans le flux, qui sort de sa boîte (un badge placé en absolu exprès ne compte pas)
      const spill = (n) => [...n.childNodes].some((c) => (c.nodeType === 3 && c.textContent.trim())
        || (c.nodeType === 1 && !/absolute|fixed/.test(getComputedStyle(c).position) && c.getBoundingClientRect().right > n.getBoundingClientRect().right + 1));
      r.over[id] = [...q.querySelectorAll('*')].filter((n) => n.clientWidth > 0 && n.scrollWidth > n.clientWidth + 2 && getComputedStyle(n).overflowX === 'visible'
        && getComputedStyle(n).textOverflow !== 'ellipsis' && spill(n)).map((n) => String(n.className).slice(0, 30)).concat(out ? ['#panel'] : []);
    }
    console.warn('PECHE ' + JSON.stringify(r));
  })()`;
  const fresh = run('neuve', null, STYLE);
  const old = run('ancienne', { welcomed: true, style: 'solid', mode: 'light', accent: '#8470ff', seenWidgets: ['claude', 'timer'] }, STYLE);
  const migrated = { ...old.cfg };
  fs.writeFileSync(path.join(old.dir, 'config.json'), JSON.stringify({ ...old.cfg, style: 'solid', accent: '' }));   // retour à Solide (accent du style) dans Réglages
  const back = old.again(STYLE);
  const light = run('clair', { welcomed: true, mode: 'light' }, LOOK), dark = run('sombre', { welcomed: true, mode: 'dark' }, LOOK);
  const L = light.r, D = dark.r;
  const noOver = (r) => r.over && Object.values(r.over).every((v) => v === 'absent' || (Array.isArray(v) && !v.length)) && Object.values(r.over).filter(Array.isArray).length >= 6;
  // polices : déclarées seulement avec des fichiers de l'app (la CSP bloquerait de toute façon un serveur de polices), et chargées
  const css = fs.readFileSync(path.join(ROOT, 'src', 'renderer', 'styles', 'themes', 'peche.css'), 'utf8');
  const urls = [...css.matchAll(/url\(([^)]+)\)/g)].map((m) => m[1]);
  const local = urls.length === 4 && urls.every((u) => /^\.\.\/\.\.\/fonts\/[\w-]+\.woff2$/.test(u) && fs.existsSync(path.join(ROOT, 'src', 'renderer', 'styles', 'themes', u)))
    && ['OFL-bricolagegrotesque.txt', 'OFL-instrumentsans.txt'].every((f) => fs.existsSync(path.join(ROOT, 'src', 'renderer', 'fonts', f)));
  const fontsOk = (r) => r.fontText === '"Instrument Sans"' && r.fontTitle === '"Bricolage Grotesque"' && Array.isArray(r.fonts)
    && r.fonts.includes('Instrument Sans') && r.fonts.includes('Bricolage Grotesque');
  const checks = [
    ['install neuve : style Ay, accent corail, migration notée', fresh.r.style === 'peche' && ['#ff6b45', '#ff7650'].includes(fresh.r.accent)
      && fresh.cfg.style === 'peche' && (fresh.cfg.seenWidgets || []).includes('style@peche')],
    ['ancienne config (Solide, clair, accent Iris) : passée sur Ay, mode et accent gardés', old.r.style === 'peche' && old.r.scheme === 'light' && old.r.accent === '#8470ff'
      && migrated.style === 'peche' && migrated.mode === 'light' && migrated.accent === '#8470ff' && migrated.seenWidgets.includes('style@peche')],
    ['retour à Solide : gardé à la relance (pas de 2e migration), papier et jaune', back.r.style === 'solid' && back.cfg.style === 'solid' && back.r.dock === 'rgb(242, 240, 234)' && back.r.accent === '#6b5000'],
    ['clair : dock pêche, panneau pêche, lignes crème, encre brune', L.style === 'peche' && L.scheme === 'light' && L.dock && L.dock[0] === 'rgb(251, 226, 211)'
      && JSON.stringify(L.panel) === '["rgb(251, 226, 211)","rgb(255, 246, 239)","rgb(43, 27, 20)","rgb(43, 27, 20)"]' && L.dockRatio >= 4.5 && L.panelRatio >= 4.5],
    ['clair : bouton principal corail, texte foncé dessus (AA), barre du widget ouvert corail', JSON.stringify(L.btn) === '["rgb(255, 107, 69)","rgb(42, 16, 4)"]' && L.btnRatio >= 4.5 && L.mark === 'rgb(255, 107, 69)'],
    ['sombre : dock brun encre, lignes brunes, texte crème', D.style === 'peche' && D.scheme === 'dark' && D.dock && D.dock[0] === 'rgb(28, 21, 18)'
      && JSON.stringify(D.panel) === '["rgb(28, 21, 18)","rgb(38, 29, 24)","rgb(244, 233, 222)","rgb(244, 233, 222)"]' && D.dockRatio >= 4.5 && D.panelRatio >= 4.5],
    ['sombre : bouton principal corail, texte foncé dessus (AA), barre du widget ouvert corail', JSON.stringify(D.btn) === '["rgb(255, 118, 80)","rgb(42, 16, 4)"]' && D.btnRatio >= 4.5 && D.mark === 'rgb(255, 118, 80)'],
    ['polices Instrument Sans et Bricolage Grotesque chargées depuis les fichiers de l\'app (licence OFL jointe)', local && fontsOk(L) && fontsOk(D)],
    ['aucun débordement dans les panneaux principaux (clair et sombre)', noOver(L) && noOver(D)],
    ['journal sans erreur', ![fresh, old, back, light, dark].some((x) => x.log.split('\n').some((l) => BAD.test(l)))],
  ];
  const bad = checks.filter(([, ok]) => !ok);
  if (bad.length) failed++;
  console.log(`${bad.length ? '✗' : '✓'} style Ay : défaut, migration unique, couleurs clair / sombre, polices, débordements (${((Date.now() - t) / 1000).toFixed(1)} s)`);
  for (const [name] of bad) console.log('    échec : ' + name);
  if (bad.length) console.log('    résultats ' + JSON.stringify({ fresh: fresh.r, old: old.r, migrated: { style: migrated.style, mode: migrated.mode, accent: migrated.accent }, back: back.r, L, D }).slice(0, 1500));
}
// En ce moment, effets à la souris et accent du fond d'écran (simulé) : la tuile suit le sujet du moment, la molette passe au suivant,
// le panneau ajoute une tâche datée, les apps grossissent sous la souris, l'accent vient de l'image.
{
  const t = Date.now();
  const run = (name, cfg, js) => {
    const dir = path.join(OUT, 'moment-' + name);
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({ welcomed: true, eco: 'off', accent: 'wallpaper', seenWidgets: ['style@peche', 'claude', 'timer', 'agenda', 'status', 'media', 'taskview', 'discord'],
      widgets: ['start', 'search', 'apps', 'now', 'todos', 'status', 'clock', 'settings'], ...cfg }));
    spawnSync(electron, [...ARGS, '--user-data-dir=' + dir], { cwd: ROOT, timeout: 90e3, windowsHide: true, encoding: 'utf8',
      env: { ...process.env, AYBAR_FAKE: '1', AYBAR_FAKE_WALLPAPER: path.join(ROOT, 'assets', 'icon.png'), AYBAR_SNAPSHOT: path.join(OUT, `moment-${name}.png`), AYBAR_SNAPSHOT_JS2: js, AYBAR_SNAPSHOT_DELAY: '5000' } });
    const log = fs.existsSync(path.join(dir, 'aybar.log')) ? fs.readFileSync(path.join(dir, 'aybar.log'), 'utf8') : '';
    const m = log.match(/MOMENT (\{.*\})/);
    return { r: m ? JSON.parse(m[1]) : {}, log };
  };
  const H = `const w = (ms) => new Promise((r) => setTimeout(r, ms)), r = {};
    const until = async (ok, ms = 4000) => { for (const t = Date.now(); !ok() && Date.now() - t < ms;) await w(50); return !!ok(); };
    const el = document.querySelector('.w-now'), is = (k) => until(() => el.dataset.now === k);
    const hover = (n, x) => { const b = n.getBoundingClientRect(); n.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: b.left + b.width * (x ?? .5), clientY: b.top + b.height / 2 })); };
    const zoom = (n) => parseFloat(n.style.getPropertyValue('--zoom')) || 1;`;
  const a = run('sombre', { mode: 'dark' }, `(async () => { ${H}
    r.reduce = matchMedia('(prefers-reduced-motion: reduce)').matches; r.fx = document.body.dataset.fx;
    r.media = await is('media'); r.mediaTitle = el.querySelector('b').textContent;
    AY.timerNow.start(5); r.timer = await is('timer'); r.left = el.querySelector('.nw-r').textContent;
    el.dispatchEvent(new WheelEvent('wheel', { deltaY: 1, bubbles: true })); r.wheel = await is('media');
    AY.sys.volStep(0.1); r.vol = el.dataset.now === 'vol' && el.querySelector('.nw-r').textContent; r.volGone = await is('media');
    const width = el.offsetWidth;
    AY.timerNow.stop(); r.stopped = AY.timerNow.get() === null; r.sameWidth = el.offsetWidth === width;
    const apps = [...document.querySelectorAll('.apps .app')];
    hover(apps[1]); await w(120); r.zoom = apps.slice(0, 4).map(zoom); r.lit = apps[1].classList.contains('lit');
    document.querySelector('#dock').dispatchEvent(new PointerEvent('pointerleave')); r.unzoom = apps.every((n) => zoom(n) === 1) && !document.querySelector('.lit');
    let n = 0; AY.hop(apps[0], () => n); r.hop = apps[0].classList.contains('launching'); n = 1; r.landed = await until(() => !apps[0].classList.contains('launching'));
    r.accent = document.body.style.getPropertyValue('--accent'); r.wall = AY.config.accentWall;
    AY.togglePanel('now', el, true); await w(500);
    const f = document.querySelector('#panel form'), i = f.querySelector('input');
    i.value = 'Dentiste demain 15h'; i.dispatchEvent(new Event('input')); r.hint = f.querySelector('small').textContent;
    f.requestSubmit(); r.todo = AY.Todos.all().map((x) => [x.text, x.time, x.due === AY.fmt.dayKey(Date.now() + 864e5)].join('|')).join();
    document.querySelector('#panel [data-t="10"]').click(); r.started = await is('timer');
    await w(300);
    const p = document.querySelector('#panel'); r.when = p.querySelector('.nw-row small').textContent; r.over = p.scrollWidth > p.clientWidth + 1 || !p.querySelector('.nw-list .nw-row');
    console.warn('MOMENT ' + JSON.stringify(r));
  })()`);
  const b = run('clair', { mode: 'light', accent: '' }, `(async () => { ${H}
    await is('media'); hover(document.querySelectorAll('.apps .app')[2]); await w(400); console.warn('MOMENT ' + JSON.stringify(r)); })()`);
  const r = a.r, still = r.reduce && r.fx === 'off'; // Windows sans animations (machine de CI) : rien ne doit bouger
  const checks = [
    ['la tuile suit le sujet : musique, minuteur, molette, volume puis retour', r.media && r.mediaTitle && r.timer && /^(5:00|4:5\d)$/.test(r.left) && r.wheel && /60/.test(r.vol) && r.volGone && r.stopped && r.sameWidth],
    ['loupe : l\'app sous la souris, moins ses voisines, plus rien en sortant', still || (r.fx === 'full' && r.zoom[1] > 1.2 && r.zoom[0] > 1 && r.zoom[0] < r.zoom[1] && r.zoom[3] < r.zoom[2] && r.lit && r.unzoom)],
    ['saut au lancement jusqu\'à la nouvelle fenêtre', still || (r.hop && r.landed)],
    ['accent du fond d\'écran trouvé et appliqué', /^#[0-9a-f]{6}$/.test(r.wall) && r.accent === r.wall],
    ['panneau : tâche datée comprise et ajoutée, minuteur lancé, sans débordement', /à 15:00/.test(r.hint) && r.todo === 'Dentiste|15:00|true' && r.when === 'demain 15:00' && r.started && r.over === false],
    ['journal sans erreur', ![a, b].some((x) => x.log.split('\n').some((l) => BAD.test(l)))],
  ];
  const bad = checks.filter(([, ok]) => !ok);
  if (bad.length) failed++;
  console.log(`${bad.length ? '✗' : '✓'} En ce moment, effets à la souris, accent du fond d'écran (${((Date.now() - t) / 1000).toFixed(1)} s)`);
  for (const [name] of bad) console.log('    échec : ' + name);
  if (bad.length) console.log('    résultats ' + JSON.stringify(r).slice(0, 1500));
  for (const l of [a.log, b.log].join('\n').split('\n').filter((x) => BAD.test(x)).slice(0, 8)) console.log('    ' + l.slice(0, 300));
}
// Apps au démarrage (simulé) : une app désactivée passe dans « Désactivées » puis revient ; un service différé est remis en
// différé ; les nécessaires sont cachés et sans interrupteur, refusés par le processus principal hors mode expert ;
// en mode expert, deux clics. Accès direct depuis Processus actifs (onglet) et depuis le panneau Processeur.
if (!WIN) {
  const dir = path.join(OUT, 'demarrage');
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({ welcomed: true, widgets: ['start', 'apps', 'cpu', 'procs', 'startup', 'clock', 'settings'] }));
  const JS2 = `(async () => {
    const w = (ms) => new Promise((r) => setTimeout(r, ms)), r = {};
    const p = () => document.querySelector('#panel');
    const rowOf = (id) => [...p().querySelectorAll('.su-r')].find((x) => x.dataset.id === id);
    const section = (id) => {
      const x = rowOf(id);
      if (!x) return 'absent';
      if (x.closest('.su-need')) return 'need';
      let n = x.previousElementSibling;
      while (n && !n.classList.contains('su-h')) n = n.previousElementSibling;
      return n ? n.firstChild.textContent.trim() : '?';
    };
    await w(800);
    r.first = section('run:user:Steam');
    rowOf('run:user:Steam').querySelector('.switch').click(); await w(900);
    r.off = section('run:user:Steam');
    rowOf('run:user:Steam').querySelector('[data-set]').click(); await w(900);
    r.on = section('run:user:Steam');
    rowOf('svc:AdobeARMservice').querySelector('.switch').click(); await w(900);
    r.svcOff = section('svc:AdobeARMservice');
    r.needHidden = p().querySelector('.su-need').hidden;
    r.needSwitches = p().querySelectorAll('.su-need .switch').length;
    r.needCount = p().querySelectorAll('.su-need .su-r').length;
    try { await window.ay.startupSet('svc:vgc', false, false); r.guard = 'pas bloqué'; } catch (e) { r.guard = /nécessaire/.test(e.message); }
    p().querySelector('[data-expert]').click(); await w(300);
    r.expertSwitches = p().querySelectorAll('.su-need .switch').length;
    rowOf('svc:vgc').querySelector('.switch').click(); await w(300);
    r.sure = rowOf('svc:vgc').querySelector('small').textContent;
    rowOf('svc:vgc').querySelector('.switch').click(); await w(900);
    r.vgcOff = section('svc:vgc');
    rowOf('svc:vgc').querySelector('[data-set]').click(); await w(900);
    const l = await window.ay.startupList();
    r.vgcStart = l.items.find((x) => x.id === 'svc:vgc').start;
    r.cfg = AY.config.startupOff;
    AY.togglePanel('procs', document.querySelector('.w-procs'), true); await w(600);
    p().querySelector('[data-tab=boot]').click(); await w(800);
    r.procsTab = p().querySelectorAll('.su-r').length;
    AY.togglePanel('cpu', document.querySelector('.w-cpu'), true); await w(600);
    p().querySelector('[data-boot]').click(); await w(800);
    r.cpuLink = p().querySelectorAll('.su-r').length;
    console.warn('DEMARRAGE ' + JSON.stringify(r));
    return 1;
  })()`;
  const t = Date.now();
  spawnSync(electron, [...ARGS, '--user-data-dir=' + dir], {
    cwd: ROOT, timeout: 90e3, windowsHide: true, encoding: 'utf8',
    env: { ...process.env, AYBAR_FAKE: '1', AYBAR_TEST_SCREEN: '1366x768', AYBAR_SNAPSHOT: path.join(OUT, 'demarrage.png'), AYBAR_SNAPSHOT_PANEL: 'startup', AYBAR_SNAPSHOT_JS2: JS2, AYBAR_SNAPSHOT_DELAY: '3000' },
  });
  const log = fs.existsSync(path.join(dir, 'aybar.log')) ? fs.readFileSync(path.join(dir, 'aybar.log'), 'utf8') : '';
  let r = {};
  try { r = JSON.parse(/DEMARRAGE (\{.*\})/.exec(log)[1]); } catch {}
  const checks = [
    ['Steam désactivée puis réactivée', r.first === 'Se lancent' && r.off === 'Désactivées' && r.on === 'Se lancent'],
    ['service coupé gardé dans « Désactivées », mode d\'origine noté', r.svcOff === 'Désactivées' && r.cfg && r.cfg['svc:AdobeARMservice'] === 'auto'],
    ['nécessaires cachés et sans interrupteur', r.needHidden === true && r.needSwitches === 0 && r.needCount === 7],
    ['refus du processus principal hors mode expert', r.guard === true],
    ['mode expert : confirmation en deux clics', r.expertSwitches === 7 && /Clique encore/.test(r.sure) && r.vgcOff === 'Désactivées'],
    ['service différé remis en différé', r.vgcStart === 'delayed'],
    ['accès direct : Processus actifs et Processeur', r.procsTab === 18 && r.cpuLink === 18],
    ['journal sans erreur', !log.split('\n').some((l) => BAD.test(l) && !/nécessaire \(Anti-triche\)/.test(l))],
  ];
  const bad = checks.filter(([, ok]) => !ok);
  if (bad.length) failed++;
  console.log(`${bad.length ? '✗' : '✓'} apps au démarrage : désactiver, réactiver, nécessaires protégés, mode expert (${((Date.now() - t) / 1000).toFixed(1)} s)`);
  for (const [name] of bad) console.log('    échec : ' + name);
  if (bad.length) console.log('    résultats ' + JSON.stringify(r).slice(0, 600));
}
// Gemini (hors Windows) : barre de recherche dans le dock (frappe, Échap, Entrée => mode IA de Google), grand champ du panneau
// (texte partagé, cibles, Maj+Entrée, presse-papiers pour Gemini), dernières recherches, icône seule. Un faux xdg-open
// (dans le PATH) note les adresses au lieu d'ouvrir le navigateur.
if (!WIN) {
  const dir = path.join(OUT, 'gemini-barre'), bin = path.join(dir, 'bin'), opened = path.join(dir, 'ouvert.txt');
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(bin, { recursive: true });
  fs.writeFileSync(path.join(bin, 'xdg-open'), `#!/bin/sh\necho "$1" >> "${opened}"\n`, { mode: 0o755 });
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({ welcomed: true, widgets: ['start', 'apps', 'gemini', 'chatgpt', 'cursor', 'clock', 'settings'] }));
  const JS2 = `(async () => {
  const w = (ms) => new Promise((r) => setTimeout(r, ms)), q = (x) => document.querySelector(x), r = {}, K = AY._;
  const key = (n, k, o = {}) => n.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...o }));
  const type = (n, v) => { n.value = v; n.dispatchEvent(new Event('input')); };
  const tile = q('.w-gemini'), inp = tile.querySelector('.gb-in');
  r.bar = !!inp && !tile.querySelector('.cl-rows') && inp.placeholder === 'Demander à Google IA…';
  inp.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); inp.click(); await w(300);
  r.typing = document.activeElement === inp && !K.openPanel;
  type(inp, 'météo à Paris'); key(inp, 'Escape');
  r.escClears = inp.value === '' && document.activeElement === inp;
  key(inp, 'Escape'); r.escLeaves = document.activeElement !== inp;
  inp.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); await w(200);
  type(inp, 'météo à Paris'); key(inp, 'Enter'); await w(300);
  r.sent = inp.value === '' && document.activeElement !== inp;
  type(inp, 'texte partagé');
  tile.querySelector('.gb-big').click(); await w(600);
  const p = q('#panel'), ta = p.querySelector('.gs-in');
  r.panel = K.openPanel && K.openPanel.id === 'gemini' && ta.value === 'texte partagé' && document.activeElement === ta;
  r.segs = [...p.querySelectorAll('.gs-t button')].map((b) => b.textContent + (b.classList.contains('on') ? '*' : ''));
  await w(300); r.cli = !p.querySelector('[data-cli]').textContent.trim() && !/Gemini CLI|ne prend plus/i.test(p.innerText);
  key(ta, 'Enter', { shiftKey: true }); r.shiftEnter = K.openPanel && K.openPanel.id === 'gemini';
  p.querySelector('.gs-t [data-t=web]').click();
  type(ta, 'horaires piscine'); r.shared = inp.value === 'horaires piscine';
  key(ta, 'Enter'); await w(400);
  r.closed = !K.openPanel;
  tile.querySelector('.ai-logo').click(); await w(600);
  r.targetKept = q('#panel .gs-t .on').dataset.t === 'web';
  q('#panel .gs-t [data-t=gemini]').click();
  type(q('#panel .gs-in'), 'idée de cadeau');
  q('#panel .gs-go').click(); await w(400);
  r.clip = await window.ay.clipRead();
  tile.querySelector('.ai-logo').click(); await w(600);
  r.hist = [...q('#panel').querySelectorAll('.gs-h')].map((n) => n.querySelector('.gs-hq').textContent + ' · ' + n.querySelector('.gs-ht').textContent);
  q('#panel .gs-h[data-i="1"]').click(); await w(100);
  r.refill = q('#panel .gs-in').value === 'horaires piscine' && q('#panel .gs-t .on').dataset.t === 'web';
  q('#panel .gs-h [data-del="0"]').click(); await w(100);
  r.del = q('#panel').querySelectorAll('.gs-h').length === 2;
  q('#panel [data-clear]').click(); await w(100);
  r.cleared = !q('#panel .gs-h') && AY.store.get('gemini.hist').length === 0;
  K.closePanel(); await w(300);
  // icône seule : logo seul, clic = panneau
  await window.ay.setConfig({ iconWidgets: ['gemini'] }); await w(900);
  r.icon = tile.classList.contains('fold') && inp.offsetParent === null && tile.getBoundingClientRect().width < 50;
  tile.click(); await w(600);
  r.iconPanel = K.openPanel && K.openPanel.id === 'gemini';
  K.closePanel(); await window.ay.setConfig({ iconWidgets: [] }); await w(900);
  r.back = !tile.classList.contains('fold') && inp.offsetParent !== null;
  r.others = ['chatgpt', 'cursor'].every((id) => q('.w-' + id + ' .ai-logo') && q('.w-' + id + ' :is(.cl-rows, .t-col)') && !q('.w-' + id + ' .gb-in'));
  console.warn('GEMINI ' + JSON.stringify(r));
  return 1; })()`;
  const t = Date.now();
  spawnSync(electron, [...ARGS, '--user-data-dir=' + dir], {
    cwd: ROOT, timeout: 90e3, windowsHide: true, encoding: 'utf8',
    env: { ...process.env, AYBAR_FAKE: '1', PATH: bin + path.delimiter + process.env.PATH, AYBAR_SNAPSHOT: path.join(OUT, 'gemini-barre.png'), AYBAR_SNAPSHOT_JS2: JS2, AYBAR_SNAPSHOT_DELAY: '4000' },
  });
  const log = fs.existsSync(path.join(dir, 'aybar.log')) ? fs.readFileSync(path.join(dir, 'aybar.log'), 'utf8') : '';
  let r = {};
  try { r = JSON.parse(/GEMINI (\{.*\})/.exec(log)[1].replace(/ \S+:\d+$/, '')); } catch {}
  const urls = fs.existsSync(opened) ? fs.readFileSync(opened, 'utf8').trim().split('\n') : [];
  const checks = [
    ['tuile = barre de recherche (sans quotas)', r.bar],
    ['clic dans la barre : saisie, sans panneau', r.typing],
    ['Échap vide, puis quitte la barre', r.escClears && r.escLeaves],
    ['Entrée : mode IA de Google ouvert, barre vidée', r.sent && urls[0] === 'https://www.google.com/search?udm=50&q=m%C3%A9t%C3%A9o%20%C3%A0%20Paris'],
    ['agrandir : panneau, même texte, curseur dans le grand champ', r.panel],
    ['cibles Mode IA Google (par défaut), Gemini, Recherche Google', JSON.stringify(r.segs) === JSON.stringify(['Mode IA Google*', 'Gemini', 'Recherche Google'])],
    ['Maj+Entrée ne lance pas, texte partagé avec la barre', r.shiftEnter && r.shared],
    ['Recherche Google classique, cible gardée', r.closed && urls[1] === 'https://www.google.com/search?q=horaires%20piscine' && r.targetKept],
    ['Gemini : page ouverte, question copiée', urls[2] === 'https://gemini.google.com/app' && r.clip === 'idée de cadeau'],
    ['dernières recherches : liste, reprise, effacement', JSON.stringify(r.hist) === JSON.stringify(['idée de cadeau · Gemini', 'horaires piscine · Recherche Google', 'météo à Paris · Mode IA Google'])
      && r.refill && r.del && r.cleared],
    ['sans quota lu : aucun texte Gemini CLI dans le panneau', r.cli],
    ['icône seule : logo seul, clic = panneau, puis retour à la barre', r.icon && r.iconPanel && r.back],
    ['ChatGPT et Cursor inchangés', r.others],
    ['journal sans erreur', !log.split('\n').some((l) => BAD.test(l))],
  ];
  const bad = checks.filter(([, ok]) => !ok);
  if (bad.length) failed++;
  console.log(`${bad.length ? '✗' : '✓'} Gemini : barre de recherche du dock, grand champ, historique, icône seule (${((Date.now() - t) / 1000).toFixed(1)} s)`);
  for (const [name] of bad) console.log('    échec : ' + name);
  if (bad.length) console.log('    ' + JSON.stringify({ r, urls }).slice(0, 800));
}

// Historique du presse-papiers (simulé) : désactivé puis activé, textes et image, épingler, effacer, recopier ; un extrait
// épinglé avant la 1.0.64 est toujours là.
{
  const dir = path.join(OUT, 'presse-papiers');
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({ welcomed: true, widgets: ['start', 'apps', 'snippets', 'clock', 'settings'] }));
  const JS2 = `(async () => {
  const w = (ms) => new Promise((r) => setTimeout(r, ms)), r = {}, K = AY._;
  const tile = document.querySelector('.w-snippets'), all = (x) => [...document.querySelectorAll('#panel ' + x)];
  AY.store.set('snippets', [{ id: 'vieux', text: 'Mon IBAN' }]);
  tile.click(); await w(700);
  r.off = all('[data-enable]').length === 1 && all('.sn').length === 1;
  all('[data-enable]')[0].click(); await w(1500);
  r.rows = all('.sn').length; r.img = all('.sn img').length; r.heads = all('.sn-h').map((n) => n.textContent).join();
  r.pinsShown = all('.sn .sn-pin').length;
  all('.sn[data-key=hc3] .sn-pin')[0].click(); await w(200);
  r.pinned = AY.store.get('snippets', []).map((s) => s.text); r.on = all('.sn[data-key=hc3] .sn-pin.on').length;
  all('.sn[data-key=hc1] .sn-del')[0].click(); await w(400);
  r.deleted = !all('.sn[data-key=hc1]').length;
  all('.sn[data-key=hc3] .sn-t')[0].click(); await w(150);
  r.said = all('.sn-msg')[0].textContent; await w(900);
  r.closed = !K.openPanel;
  tile.click(); await w(700);
  r.wide = all('.sn-list')[0].scrollWidth <= all('.sn-list')[0].clientWidth;
  console.warn('PRESSE ' + JSON.stringify(r));
  return 1; })()`;
  const t = Date.now();
  spawnSync(electron, [...ARGS, '--user-data-dir=' + dir], {
    cwd: ROOT, timeout: 90e3, windowsHide: true, encoding: 'utf8',
    env: { ...process.env, AYBAR_FAKE: '1', AYBAR_FAKE_CLIP_OFF: '1', AYBAR_SNAPSHOT: path.join(OUT, 'presse-papiers.png'), AYBAR_SNAPSHOT_JS2: JS2, AYBAR_SNAPSHOT_DELAY: '4000' },
  });
  const log = fs.existsSync(path.join(dir, 'aybar.log')) ? fs.readFileSync(path.join(dir, 'aybar.log'), 'utf8') : '';
  let r = {};
  try { r = JSON.parse(/PRESSE (\{.*\})/.exec(log)[1]); } catch {}
  const checks = [
    ['désactivé : bouton Activer, anciens extraits gardés', r.off],
    ['activé : 1 épinglé, 3 textes et 1 image', r.rows === 5 && r.img === 1 && r.heads === 'Épinglés,Récents'],
    ['image et texte trop long sans épingle', r.pinsShown === 3],
    ['épingler un texte', JSON.stringify(r.pinned) === JSON.stringify(['12 rue des Lilas\n69003 Lyon', 'Mon IBAN']) && r.on === 1],
    ['effacer de l\'historique', r.deleted],
    ['clic : copié, panneau refermé', /^Copié/.test(r.said) && r.closed],
    ['rien ne déborde', r.wide],
    ['journal sans erreur', !log.split('\n').some((l) => BAD.test(l))],
  ];
  const bad = checks.filter(([, ok]) => !ok);
  if (bad.length) failed++;
  console.log(`${bad.length ? '✗' : '✓'} historique du presse-papiers (${((Date.now() - t) / 1000).toFixed(1)} s)`);
  for (const [name] of bad) console.log('    échec : ' + name);
  if (bad.length) console.log('    ' + JSON.stringify(r).slice(0, 800));
}

// Tâches en icône seule : pastille avec le nombre de tâches ouvertes (rien à 0, rouge si retard), infobulle sans le texte
// des tâches ; la tuile normale garde l'anneau et la prochaine tâche.
if (!WIN) {
  const dir = path.join(OUT, 'todos-icone');
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({ welcomed: true, widgets: ['start', 'apps', 'todos', 'clock', 'settings'] }));
  const JS2 = `(async () => {
  const w = (ms) => new Promise((r) => setTimeout(r, ms)), q = (x) => document.querySelector(x), r = {}, K = AY._;
  const tile = q('.w-todos'), badge = () => getComputedStyle(tile, '::before');
  const color = (v) => { const s = document.createElement('i'); s.style.color = v; tile.append(s); const c = getComputedStyle(s).color; s.remove(); return c; };
  const day = (d) => AY.fmt.dayKey(Date.now() + d * 86400e3);
  AY.Todos.save([]); await w(200);
  r.normalEmpty = !tile.classList.contains('fold') && tile.querySelector('.td-text').textContent === 'Tâches' && tile.dataset.tip === 'Aucune tâche à faire';
  await window.ay.setConfig({ iconWidgets: ['todos'] }); await w(900);
  r.fold = tile.classList.contains('fold') && tile.getBoundingClientRect().width < 50 && tile.querySelector('.td-text').offsetParent === null;
  r.emptyBadge = badge().content;
  r.emptyTip = tile.dataset.tip;
  AY.Todos.add({ text: 'Acheter du pain' }); AY.Todos.add({ text: 'Rappeler le garage', due: day(2) }); AY.Todos.add({ text: 'Payer la cantine', due: day(1), time: '18:00' });
  AY.Todos.add({ text: 'Déjà fait', done: true, doneAt: Date.now() });
  await w(300);
  r.count = badge().content; r.bg = badge().backgroundColor === color('var(--accent)');
  r.tip = tile.dataset.tip;
  r.noText = !/pain|garage|cantine/.test(tile.dataset.tip + tile.title + (tile.getAttribute('aria-label') || ''));
  const b = badge(), tr = tile.getBoundingClientRect();
  r.corner = parseFloat(b.top) < tr.height / 2 && parseFloat(b.right) < tr.width / 2;
  tile.click(); await w(600);
  r.panel = K.openPanel && K.openPanel.id === 'todos'; K.closePanel(); await w(300);
  const l = AY.Todos.all(); l.find((t) => t.text === 'Acheter du pain').due = day(-1); AY.Todos.save(l); await w(300);
  r.lateBg = badge().backgroundColor === color('var(--bad)'); r.lateTip = tile.dataset.tip;
  AY.Todos.save(AY.Todos.all().map((t) => ({ ...t, done: true, doneAt: Date.now() }))); await w(300);
  r.allDone = badge().content;
  await window.ay.setConfig({ iconWidgets: [] }); await w(900);
  AY.Todos.add({ text: 'Arroser les plantes' }); await w(300);
  r.back = !tile.classList.contains('fold') && tile.querySelector('.td-text').textContent === 'Arroser les plantes' && tile.querySelector('.td-n').textContent === '1'
    && badge().content === 'none';
  AY.Todos.add({ text: 'Payer la cantine', due: day(-1) }); AY.Todos.add({ text: 'Rappeler le garage' });
  await window.ay.setConfig({ iconWidgets: ['todos'] }); await w(900);
  r.final = badge().content;
  console.warn('TODOICO ' + JSON.stringify(r));
  return 1; })()`;
  const t = Date.now();
  spawnSync(electron, [...ARGS, '--user-data-dir=' + dir], {
    cwd: ROOT, timeout: 90e3, windowsHide: true, encoding: 'utf8',
    env: { ...process.env, AYBAR_FAKE: '1', AYBAR_SNAPSHOT: path.join(OUT, 'todos-icone.png'), AYBAR_SNAPSHOT_JS2: JS2, AYBAR_SNAPSHOT_DELAY: '4000' },
  });
  const log = fs.existsSync(path.join(dir, 'aybar.log')) ? fs.readFileSync(path.join(dir, 'aybar.log'), 'utf8') : '';
  let r = {};
  try { r = JSON.parse(/TODOICO (\{.*\})/.exec(log)[1].replace(/ \S+:\d+$/, '')); } catch {}
  const checks = [
    ['tuile normale sans tâche : « Tâches », infobulle « Aucune tâche à faire »', r.normalEmpty],
    ['icône seule : tuile étroite, texte masqué, clic = panneau', r.fold && r.panel],
    ['0 tâche : pas de pastille', r.emptyBadge === 'none' && r.emptyTip === 'Aucune tâche à faire'],
    ['3 tâches ouvertes : pastille « 3 » couleur d\'accent, coin haut-droit', r.count === '"3"' && r.bg && r.corner],
    ['infobulle « 3 tâches à faire », sans le texte des tâches', r.tip === '3 tâches à faire' && r.noText],
    ['tâche en retard : pastille rouge', r.lateBg && r.lateTip === '3 tâches à faire · 1 en retard'],
    ['tout coché : la pastille disparaît', r.allDone === 'none'],
    ['retour à la tuile normale : prochaine tâche et anneau, sans pastille', r.back && r.final === '"3"'],
    ['journal sans erreur', !log.split('\n').some((l) => BAD.test(l))],
  ];
  const bad = checks.filter(([, ok]) => !ok);
  if (bad.length) failed++;
  console.log(`${bad.length ? '✗' : '✓'} Tâches : pastille du nombre en icône seule (${((Date.now() - t) / 1000).toFixed(1)} s)`);
  for (const [name] of bad) console.log('    échec : ' + name);
  if (bad.length) console.log('    ' + JSON.stringify(r).slice(0, 800));
}
// Dossier d'apps (mode simulé) : une app ouverte se ferme depuis le panneau du dossier, par la croix ou le clic droit ;
// elle quitte tout de suite l'état « ouverte », et la fenêtre est vraiment fermée (relevé suivant du faux helper).
if (!WIN) {
  const dir = path.join(OUT, 'dossier');
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const app = (name, exe) => ({ name, path: exe });
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({ welcomed: true, seededPins: true, widgets: ['start', 'apps', 'clock', 'settings'],
    pins: [{ id: 'fd1', type: 'folder', name: 'Perso', color: '#30d158', apps: [
      app('Spotify', 'C:\\Users\\demo\\AppData\\Roaming\\Spotify\\Spotify.exe'),
      app('Chrome', 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'),
      app('Bloc-notes', 'C:\\Windows\\notepad.exe')] }] }));
  const JS2 = `(async () => {
    const w = (ms) => new Promise((r) => setTimeout(r, ms)), q = (x) => document.querySelector(x), r = {};
    let last = null; window.ay.onWindows((l) => { last = l.map((x) => x.hwnd); });
    const cell = (n) => [...document.querySelectorAll('#panel .fd-app[data-i]')].find((b) => b.textContent.includes(n));
    const run = () => [...document.querySelectorAll('#panel .fd-app.run')].map((b) => b.textContent.trim());
    q('#dock .app.folder').click(); await w(900);
    r.run0 = run(); r.x0 = cell('Chrome').querySelector('.fd-x').title;
    cell('Spotify').querySelector('.fd-x').click();
    r.run1 = run(); r.open1 = !!q('#panel:not([hidden]) .fd-apps');
    await w(1500); r.after1 = last;
    cell('Chrome').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    const labels = () => AY._.menuActs.filter((a) => !a.sep).map((a) => (a.group ? a.group + ' > ' : '') + a.label);
    r.menu = labels();
    cell('Bloc-notes').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    r.menuClosed = labels();
    // Renommer… : sous Windows le panneau s'est fermé avec le menu (perte du focus), il se rouvre sur le nom à saisir
    AY._.closePanel(); await w(300);
    AY._.menuActs.find((a) => a.label === 'Renommer…').run(); await w(500);
    r.ren0 = (q('#panel:not([hidden]) .ar-name') || {}).value;
    q('#panel .ar-name').value = 'Notes'; q('#panel .ar-form').requestSubmit(); await w(800);
    r.ren1 = !!cell('Notes') && !cell('Bloc-notes');
    cell('Chrome').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    AY._.menuActs.find((a) => a.label === 'Fermer toutes les fenêtres').run();
    r.run2 = run(); r.dot2 = q('#dock .app.folder').classList.contains('running');
    await w(1500); r.after2 = last; r.run3 = run();
    console.warn('DOSSIER ' + JSON.stringify(r));
    return 1;
  })()`;
  const t = Date.now();
  spawnSync(electron, [...ARGS, '--user-data-dir=' + dir], {
    cwd: ROOT, timeout: 90e3, windowsHide: true, encoding: 'utf8',
    env: { ...process.env, AYBAR_FAKE: '1', AYBAR_SNAPSHOT: path.join(OUT, 'dossier.png'), AYBAR_SNAPSHOT_JS2: JS2, AYBAR_SNAPSHOT_DELAY: '5000' },
  });
  const log = fs.existsSync(path.join(dir, 'aybar.log')) ? fs.readFileSync(path.join(dir, 'aybar.log'), 'utf8') : '';
  let r = {};
  try { r = JSON.parse(/DOSSIER (\{.*\})/.exec(log)[1].replace(/ \S+:\d+$/, '')); } catch {}
  const has = (l, h) => Array.isArray(l) && l.includes(h);
  const checks = [
    ['Spotify et Chrome ouverts dans le dossier, croix « Fermer les 2 fenêtres »', JSON.stringify(r.run0) === '["Spotify","Chrome"]' && r.x0 === 'Fermer les 2 fenêtres'],
    ['croix : Spotify n\'est plus ouverte tout de suite, le panneau reste ouvert', JSON.stringify(r.run1) === '["Chrome"]' && r.open1],
    ['croix : fenêtre fermée (absente du relevé suivant)', Array.isArray(r.after1) && !has(r.after1, 1004) && has(r.after1, 1003)],
    ['clic droit : Fermer (une fenêtre au choix) et Fermer toutes les fenêtres', JSON.stringify(r.menu) === JSON.stringify(['Fermer > GitHub — Google Chrome', 'Fermer > Lofi Girl - radio en direct - YouTube — Google Chrome', 'Fermer toutes les fenêtres', 'Renommer…'])],
    ['clic droit sur une app fermée : rien à fermer, seulement Renommer…', JSON.stringify(r.menuClosed) === '["Renommer…"]'],
    ['Renommer… : panneau rouvert sur le nom, nouveau nom montré dans le dossier', r.ren0 === 'Bloc-notes' && r.ren1],
    ['Fermer toutes les fenêtres : plus ouverte tout de suite, point du dossier éteint', JSON.stringify(r.run2) === '[]' && r.dot2 === false],
    ['fenêtres de Chrome fermées, état stable', Array.isArray(r.after2) && !has(r.after2, 1003) && !has(r.after2, 1005) && JSON.stringify(r.run3) === '[]'],
    ['journal sans erreur', !log.split('\n').some((l) => BAD.test(l))],
  ];
  const bad = checks.filter(([, ok]) => !ok);
  if (bad.length) failed++;
  console.log(`${bad.length ? '✗' : '✓'} dossier d'apps : fermer et renommer une app depuis le panneau (${((Date.now() - t) / 1000).toFixed(1)} s)`);
  for (const [name] of bad) console.log('    échec : ' + name);
  if (bad.length) console.log('    résultats ' + JSON.stringify(r).slice(0, 800));
}
// Écrans à échelles différentes (hors Windows : écrans simulés par fake-shim.js, avec le modèle du déplacement d'Electron
// sous Windows) : principal 100 %, écran 2 à gauche 125 %, écran 3 en dessous 150 %. Plein écran puis réveil sur l'écran 3,
// écran 2 débranché puis rebranché, puis tailles S, L, M : chaque dock garde la hauteur du principal (px logiques),
// collé au bas de son écran, et la bande réservée a la même hauteur logique sur chaque écran.
async function scaledScreensTest() {
  const { WIN_HEIGHT, GAP, DOCK_H } = require('../src/main/core/constants');
  const dir = path.join(OUT, 'echelles');
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({ welcomed: true, reserveSpace: true, widgets: ['start', 'apps', 'clock', 'settings'] }));
  const screensFile = path.join(dir, 'screens.json');
  const s2 = { id: 901, at: 'left', w: 1600, h: 1200, s: 1.25 }, s3 = { id: 902, at: 'below', w: 2880, h: 1620, s: 1.5 };
  const setScreens = (screens, fullscreen = '') => fs.writeFileSync(screensFile, JSON.stringify({ screens, fullscreen }));
  setScreens([s2, s3]);
  const MEASURE = `(async () => {
    const w = (ms) => new Promise((r) => setTimeout(r, ms));
    const m = () => { const r = document.querySelector('#dock').getBoundingClientRect();
      return { size: document.body.dataset.size, y: screenY, outerH: outerHeight, innerH: innerHeight, dockH: Math.round(r.height), gap: Math.round(innerHeight - r.bottom) }; };
    const out = { key: new URLSearchParams(location.search).get('key') || '', m: [m()] }; // avant tout changement de taille
    for (const s of ['small', 'large', 'medium']) { await window.ay.setConfig({ size: s }); await w(900); out.m.push(m()); }
    return out;
  })()`;
  const log = () => { try { return fs.readFileSync(path.join(dir, 'aybar.log'), 'utf8'); } catch { return ''; } };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const waitLog = async (re, n = 1) => { for (let i = 0; i < 80; i++) { if ((log().match(re) || []).length >= n) return true; await sleep(250); } return false; };
  const t = Date.now();
  const p = require('child_process').spawn(electron, [...ARGS, '--user-data-dir=' + dir], { cwd: ROOT, stdio: 'ignore',
    env: { ...process.env, AYBAR_FAKE: '1', AYBAR_FAKE_SCREENS: screensFile, AYBAR_SNAPSHOT: path.join(OUT, 'echelles.png'), AYBAR_SNAPSHOT_DELAY: '12000',
      AYBAR_SNAPSHOT_JS: `(async () => console.warn('PRINCIPAL-M ' + JSON.stringify(await ${MEASURE})))()`, AYBAR_SNAPSHOT_SEC_JS: MEASURE } });
  const exited = new Promise((r) => { const k = setTimeout(() => p.kill('SIGKILL'), 90e3); p.on('exit', () => { clearTimeout(k); r(); }); });
  const steps = { docks: await waitLog(/dock secondaire \d+/g, 2) };
  await sleep(1000);
  setScreens([s2, s3], (/dock secondaire 902 (\S+)/.exec(log()) || [])[1]); // jeu plein écran sur l'écran 3
  steps.away = await waitLog(/dock secondaire masqué/g);
  await sleep(800);
  setScreens([s2, s3]);
  steps.wake = await waitLog(/dock secondaire affiché/g);
  setScreens([s3]);
  steps.unplug = await waitLog(/dock secondaire retiré 901/g);
  setScreens([s2, s3]);
  steps.replug = await waitLog(/dock secondaire 901/g, 2);
  steps.early = !/PRINCIPAL-M/.test(log()); // toutes les étapes faites avant les mesures
  await exited;
  const L = log();
  const prim = JSON.parse((/PRINCIPAL-M (\{.*\})/.exec(L) || [, '{} '])[1].replace(/ \S+:\d+$/, ''));
  const secs = [...L.matchAll(/snapshot écran \S+ (\{.*\})$/gm)].map((m) => JSON.parse(m[1]));
  // chaque placement du journal (démarrage, réveil, rebranchement, tailles) ; le dernier par écran sert aux mesures du rendu
  const placements = [...L.matchAll(/dock placé (principal|écran \S+) (\{[^}]*\}) écran (\{[^}]*\}) ×([\d.]+)/g)]
    .map((m) => ({ key: m[1] === 'principal' ? '' : m[1].slice(6), got: JSON.parse(m[2]), disp: JSON.parse(m[3]), s: +m[4] }));
  const placed = Object.fromEntries(placements.map((q) => [q.key, q]));
  const band = {};
  for (const m of L.matchAll(/espace réservé (?:écran (\S+) )?\[([-\d,]+)\]/g)) band[m[1] || ''] = m[2].split(',').map(Number);
  const all = [prim, ...secs];
  const bottom = (b) => b.y + b.height;
  const band0 = DOCK_H.medium + GAP * 2; // taille finale : moyenne
  const P = (placed[''] || {}).disp || {};
  const physBottom = { '': bottom(P), [`${P.x - s2.w},${P.y}`]: P.y + s2.h, [`${P.x},${bottom(P)}`]: bottom(P) + s3.h };
  const checks = [
    ['étapes : plein écran puis réveil (écran 3), écran 2 débranché puis rebranché, avant les mesures', Object.values(steps).every(Boolean)],
    ['3 docks mesurés après les étapes, puis en S, L, M', secs.length === 2 && all.every((r) => r.m && r.m.length === 4)],
    ['même hauteur de dock et de fenêtre que le principal, à chaque taille', secs.every((r) => r.m.every((m, i) => ['size', 'dockH', 'gap', 'outerH', 'innerH'].every((k) => m[k] === prim.m[i][k])))
      && (prim.m || []).map((m) => m.dockH).join() === [DOCK_H.medium, DOCK_H.small, DOCK_H.large, DOCK_H.medium].join()],
    ['chaque fenêtre collée au bas de son écran, à chaque placement (processus principal) et mesurée par le rendu', placements.length >= 3
      && placements.every((q) => bottom(q.got) === bottom(q.disp) && q.got.x === q.disp.x && q.got.width === q.disp.width)
      && all.every((r) => placed[r.key] && r.m.every((m) => m.y + m.outerH === bottom(placed[r.key].disp)))],
    ['réveil sur l\'écran 150 % : place corrigée au 2e essai, aucune place refusée', /dock placé écran \S+ .*×1\.5 \(2e essai\)/.test(L) && !/⚠ place refusée/.test(L)],
    ['bande réservée : même hauteur logique sur chaque écran, collée au bord', all.every((r) => { const b = band[r.key], q = placed[r.key]; return b && q && b[3] === physBottom[r.key] && Math.abs((b[3] - b[1]) / q.s - band0) <= 0.5; })],
    ['écran principal inchangé : fenêtre au bas de l\'écran, bande du dock moyen', JSON.stringify((placed[''] || {}).got) === JSON.stringify({ x: P.x, y: bottom(P) - WIN_HEIGHT, width: P.width, height: WIN_HEIGHT })
      && String(band['']) === String([P.x, bottom(P) - band0, P.x + P.width, bottom(P)])],
    ['journal sans erreur', !L.split('\n').some((l) => BAD.test(l))],
  ];
  const bad = checks.filter(([, ok]) => !ok);
  console.log(`${bad.length ? '✗' : '✓'} écrans à échelles différentes (100 / 125 / 150 %) : docks de même hauteur, collés au bord (${((Date.now() - t) / 1000).toFixed(1)} s)`);
  for (const [name] of bad) console.log('    échec : ' + name);
  if (bad.length) console.log('    ' + JSON.stringify({ steps, all, placed, band }).slice(0, 1500));
  for (const l of L.split('\n').filter((x) => BAD.test(x)).slice(0, 8)) console.log('    ' + l.slice(0, 300));
  return bad.length ? 1 : 0;
}
// Notes (hors Windows ; sous Windows : robust-test.py) : la note survit à AyBar tué 1 s après la frappe, la copie
// notes.md existe ; « Mettre au clair » avec un faux Claude Code (dans le PATH) propose, remplace, puis Annuler la remet.
async function notesTest() {
  const dir = path.join(OUT, 'notes');
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(path.join(dir, 'bin'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'out'));
  fs.mkdirSync(path.join(dir, 'drawings'));
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({ welcomed: true, notesDir: path.join(dir, 'out'), drawDir: path.join(dir, 'drawings') }));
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
    const back = ta.value, q = (s) => document.querySelector(s), type = (el, v) => { el.value = v; el.dispatchEvent(new Event('input')); };
    type(q('.nt-title'), 'Courses: samedi?'); q('[data-save]').click(); await w(500); q('[data-save]').click(); await w(500);
    q('.nt-mode [data-m=draw]').click(); await w(300);
    const cv = q('.nd-cv'), r = cv.getBoundingClientRect();
    const pe = (t, x) => cv.dispatchEvent(new PointerEvent(t, { bubbles: true, pointerId: 1, pointerType: 'pen', pressure: 0.8, buttons: 1, clientX: r.left + x, clientY: r.top + 40 }));
    pe('pointerdown', 20); pe('pointermove', 200); pe('pointerup', 200);
    type(q('.nt-title'), 'Plan'); q('[data-save]').click(); await w(600);
    const drawn = Array.from(cv.getContext('2d').getImageData(200, Math.round(40 * cv.height / r.height), 1, 1).data.slice(0, 3)).join(',');
    q('.w-notes').click(); await w(300); q('.w-notes').click(); await w(600);
    const kept = Array.from(q('.nd-cv').getContext('2d').getImageData(200, Math.round(40 * cv.height / r.height), 1, 1).data.slice(0, 3)).join(',');
    const recent = q('.nd-recent [data-open]') && q('.nd-recent [data-open]').textContent;
    // pot de peinture : contour fermé en biais au pinceau fin, remplissage, annuler, ellipse, PNG relu
    q('.nd-bar [data-clear]').click(); await w(100);
    const c2 = q('.nd-cv'), g2 = c2.getContext('2d'), sx = c2.width / c2.getBoundingClientRect().width;
    const mo = (t, x, y, o) => { const b = c2.getBoundingClientRect(); c2.dispatchEvent(new PointerEvent(t, { bubbles: true, pointerId: 1, pointerType: 'mouse', buttons: 1, clientX: b.left + x, clientY: b.top + y, ...o })); };
    const px = (g, x, y) => Array.from(g.getImageData(Math.round(x * sx), Math.round(y * sx), 1, 1).data.slice(0, 3)).join(',');
    q('[data-tool=brush]').click(); q('[data-size="0"]').click(); q('[data-color="#141414"]').click();
    const loop = [[60, 50], [200, 40], [230, 150], [80, 170], [60, 50]];
    mo('pointerdown', ...loop[0]); for (const pt of loop.slice(1)) mo('pointermove', ...pt); mo('pointerup', ...loop[4]);
    q('[data-color="#e03131"]').click(); q('[data-tool=fill]').click(); mo('pointerdown', 140, 100); mo('pointerup', 140, 100);
    const d = g2.getImageData(0, 0, c2.width, c2.height).data;
    let halo = 0, edges = 0; // du centre vers chaque côté : aucun pixel clair avant le trait
    for (const [ex, ey] of [[130, 45], [215, 95], [150, 160], [70, 110]]) {
      for (let k = 0; k <= 200; k++) {
        const i = (Math.round((100 + (ey - 100) * k / 200) * sx) * c2.width + Math.round((140 + (ex - 140) * k / 200) * sx)) * 4;
        if (d[i] < 60 && d[i + 1] < 60 && d[i + 2] < 60) { edges++; break; }
        if (Math.min(d[i], d[i + 1], d[i + 2]) > 120) halo++;
      }
    }
    const pot = { center: px(g2, 140, 100), outside: px(g2, 300, 200), halo, edges };
    q('[data-undo]').click(); pot.undone = px(g2, 140, 100); q('[data-redo]').click();
    q('[data-tool=pick]').click(); mo('pointerdown', 200, 40); mo('pointerup', 200, 40);
    pot.picked = q('.nd-sw.on') && q('.nd-sw.on').dataset.color; pot.back = q('.nd-tools .on').dataset.tool;
    c2.dispatchEvent(new KeyboardEvent('keydown', { key: 'o', bubbles: true })); pot.key = q('.nd-tools .on').dataset.tool;
    q('[data-color="#1971c2"]').click();
    mo('pointerdown', 250, 30); mo('pointermove', 340, 90, { shiftKey: true }); mo('pointerup', 340, 90);
    pot.circle = [px(g2, 295, 30), px(g2, 295, 120), px(g2, 295, 75)];
    type(q('.nt-title'), 'Pot'); q('[data-save]').click(); await w(600);
    const f = q('.nd-recent [data-open]') && q('.nd-recent [data-open]').dataset.open, img = new Image();
    img.src = f && await window.ay.notesReadPng(f); await img.decode().catch(() => {});
    const c3 = document.createElement('canvas'); c3.width = c2.width; c3.height = c2.height;
    const g3 = c3.getContext('2d'); g3.drawImage(img, 0, 0);
    pot.png = [img.naturalWidth, img.naturalHeight, px(g3, 140, 100), px(g3, 300, 200), px(g3, 295, 30)];
    console.warn('NOTE-RESULT', JSON.stringify({ after, prop, replaced, back, drawn, kept, pot, recent }));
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
    ['titre court : « Courses samedi.md » dans le dossier choisi, réécrit au 2e enregistrement', fs.existsSync(path.join(dir, 'out', 'Courses samedi.md')) && !fs.existsSync(path.join(dir, 'out', 'Courses samedi (2).md'))],
    ['dessin au stylet enregistré en Plan.png dans son propre dossier, et listé', r.drawn === '20,20,20' && fs.existsSync(path.join(dir, 'drawings', 'Plan.png')) && !fs.existsSync(path.join(dir, 'out', 'Plan.png')) && r.recent === 'Plan.png'],
    ['dessin gardé après fermeture du panneau', r.kept === r.drawn],
    ['pot de peinture : intérieur rouge, extérieur blanc, pas de liseré au bord du trait, annulable', !!r.pot && r.pot.center === '224,49,49'
      && r.pot.outside === '255,255,255' && r.pot.halo === 0 && r.pot.edges === 4 && r.pot.undone === '255,255,255'],
    ['pipette (revient au pot), touche O, cercle à Maj', !!r.pot && r.pot.picked === '#141414' && r.pot.back === 'fill' && r.pot.key === 'ellipse'
      && r.pot.circle.join(' ') === '25,113,194 25,113,194 255,255,255'],
    ['dessin rempli enregistré en Pot.png (744 × 520, mêmes pixels)', !!r.pot && fs.existsSync(path.join(dir, 'drawings', 'Pot.png'))
      && r.pot.png.join(' ') === '744 520 224,49,49 255,255,255 25,113,194'],
    ['journal sans erreur', !log().split('\n').some((l) => BAD.test(l))],
  ];
  const bad = checks.filter(([, ok]) => !ok);
  console.log(`${bad.length ? '✗' : '✓'} notes : arrêt brutal, copie sur le disque, mise au clair, titre, dessin, pot de peinture (${((Date.now() - t) / 1000).toFixed(1)} s)`);
  for (const [name] of bad) console.log('    échec : ' + name);
  if (bad.length) console.log('    ' + JSON.stringify({ file, r }).slice(0, 400));
  return bad.length ? 1 : 0;
}

// Vocal Discord (hors Windows) : faux Discord (scripts/fake-discord.js, socket Unix + faux échange OAuth2), seule la version PTB
// « installée » (faux discord-ptb dans le PATH).
// 1er lancement : clic sur la tuile = panneau, PTB jamais montrée mais lancée, codes collés gardés panneau fermé, guide, Client ID
// refusé, connexion (Autoriser), salon de 3 personnes, parole, arrivée / départ sans reconstruire la liste, boutons icônes
// micro / casque (réaction au clic avant la réponse de Discord, sans retour en arrière), volume, clic droit, Afficher Discord.
// 2e lancement : Discord fermé puis ouvert => reconnexion seule avec jeton renouvelé (sans nouvel « Autoriser »), Quitter le salon,
// Déconnecter AyBar (avec confirmation).
async function discordVoiceTest() {
  const fakeDiscord = require('./fake-discord');
  const dir = path.join(OUT, 'dv'), run = path.join(dir, 'run'), bin = path.join(dir, 'bin'), ptbMark = path.join(dir, 'ptb-lance');
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(run, { recursive: true });
  fs.mkdirSync(bin, { recursive: true });
  fs.writeFileSync(path.join(bin, 'discord-ptb'), `#!/bin/sh\necho ptb > "${ptbMark}"\n`, { mode: 0o755 });
  // un vrai Discord (flatpak) sur la machine de test passerait avant la PTB : on ne le lance pas
  const realDiscord = [path.join(os.homedir(), '.local/share/flatpak/app'), '/var/lib/flatpak/app'].some((d) => fs.existsSync(path.join(d, 'com.discordapp.Discord')));
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({ welcomed: true, widgets: ['start', 'apps', 'discord', 'clock', 'settings'] }));
  const log = () => { try { return fs.readFileSync(path.join(dir, 'aybar.log'), 'utf8'); } catch { return ''; } };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const result = async (tag) => { for (let i = 0; i < 240; i++) { const m = new RegExp(tag + ' (\\{.*\\})').exec(log()); if (m) return JSON.parse(m[1].replace(/ \S+:\d+$/, '')); await sleep(250); } return {}; };
  const launch = (png, js2, tokenUrl) => new Promise((done) => {
    const p = require('child_process').spawn(electron, [...ARGS, '--user-data-dir=' + dir], { cwd: ROOT, stdio: 'ignore',
      env: { ...process.env, AYBAR_FAKE: '1', PATH: bin + path.delimiter + process.env.PATH, XDG_RUNTIME_DIR: run, AYBAR_DISCORD_TOKEN_URL: tokenUrl,
        AYBAR_SNAPSHOT: path.join(OUT, png), AYBAR_SNAPSHOT_PANEL: 'discord', AYBAR_SNAPSHOT_DELAY: '3000', AYBAR_SNAPSHOT_JS2: js2 } });
    const t = setTimeout(() => p.kill('SIGKILL'), 120e3);
    p.on('exit', () => { clearTimeout(t); done(); });
  });
  // Mesure d'espacement du panneau (dans la page) : chaque bouton, champ, curseur ou icône visible est à 12 px au moins des bords
  // du panneau (bas mesuré en fin de défilement) et à 6 px au moins de ses voisins ; un élément contenu dans un autre ne compte pas.
  const DC_SPACING = `const spacing = () => {
    const p = document.querySelector('#panel'), pr = p.getBoundingClientRect(), bad = [];
    const all = [...p.querySelectorAll('button, input, select, a, .sl, .dc-av, .dc-dot, .ph-ico, svg')]
      .filter((n) => { const b = n.getBoundingClientRect(); return b.width > 0 && b.height > 0 && getComputedStyle(n).visibility !== 'hidden'; });
    const els = all.filter((n) => !all.some((o) => o !== n && o.contains(n)));
    const name = (n) => n.dataset.v || n.dataset.act || (n.getAttribute('class') || n.tagName).split(' ')[0];
    const rects = els.map((n) => n.getBoundingClientRect());
    rects.forEach((b, i) => {
      const top = b.top - pr.top + p.scrollTop, edge = Math.min(b.left - pr.left, pr.right - b.right, top, p.scrollHeight - top - b.height);
      if (edge < 12) bad.push(name(els[i]) + ' à ' + Math.round(edge) + ' px du bord');
      for (let j = i + 1; j < rects.length; j++) {
        const o = rects[j], gap = Math.max(b.left - o.right, o.left - b.right, b.top - o.bottom, o.top - b.bottom);
        if (gap < 6) bad.push(name(els[i]) + ' / ' + name(els[j]) + ' : ' + Math.round(gap) + ' px');
      }
    });
    return { n: els.length, bad: bad.slice(0, 6) };
  };`;
  const t0 = Date.now();
  let fake = await fakeDiscord.start(run);
  const tokenUrl = fake.tokenUrl;
  const talk = setInterval(() => fake && fake.speak('200', true), 500);
  const js1 = `(async () => {
    const w = (ms) => new Promise((r) => setTimeout(r, ms)), q = (x) => document.querySelector(x), r = {}, K = AY._;
    const until = async (f, s = 8) => { for (let i = 0; i < s * 10 && !f(); i++) await w(100); return !!f(); };
    const type = (sel, v) => { const i = q(sel); i.value = v; i.dispatchEvent(new Event('input')); };
    const menu = () => AY.registry.get('discord').actions(q('.w-discord')).map((a) => a.label);
    ${DC_SPACING}
    let wins = []; window.ay.onWindows((l) => { wins = l; });
    K.closePanel(); await w(400);
    q('.w-discord').click(); await w(500);
    r.tileOpens = !!K.openPanel && K.openPanel.id === 'discord' && !!q('#panel .dc-setup');
    r.noPtb = !/PTB|Canary/i.test(q('#panel').innerText + menu().join());
    r.showBtn = q('[data-act=show]').title;
    r.menu0 = menu();
    r.opened = ${realDiscord} || await window.ay.discordOpen();
    r.setup = !!q('#panel .dc-setup');
    r.sp0 = spacing();
    q('[data-v=setup]').click(); await w(100);
    r.setupFocus = document.activeElement === q('.dc-id');
    const p0 = q('#panel').getBoundingClientRect(), b0 = q('[data-v=login]').getBoundingClientRect();
    r.setupFits = p0.top >= 0 && p0.bottom <= innerHeight && b0.bottom <= p0.bottom && b0.height > 20;
    r.sp1 = spacing();
    type('.dc-id', '${fake.CLIENT_ID}'); type('.dc-secret', '${fake.SECRET}');
    K.closePanel(); await w(400); q('.w-discord').click(); await w(500);
    r.draftKept = q('.dc-id').value === '${fake.CLIENT_ID}' && q('.dc-secret').value === '${fake.SECRET}';
    type('.dc-id', '42'); type('.dc-secret', 'x'); q('[data-v=login]').click(); await w(400);
    r.localError = q('.dc-err').textContent;
    type('.dc-id', '999999999999999999'); q('[data-v=login]').click();
    await until(() => q('.dc-msg.bad'));
    r.badId = q('.dc-msg.bad') ? q('.dc-msg.bad').textContent : '';
    r.sp2 = spacing();
    q('[data-v=logout]').click(); await w(300);
    r.askFirst = !!q('[data-v=logout-yes]') && !q('.dc-setup');
    r.sp3 = spacing();
    q('[data-v=logout-yes]').click(); await until(() => q('.dc-setup'));
    if (q('[data-v=setup]')) { q('[data-v=setup]').click(); await w(100); }
    type('.dc-id', '${fake.CLIENT_ID}'); type('.dc-secret', '${fake.SECRET}'); q('[data-v=login]').click();
    r.joined = await until(() => q('.dc-ch'));
    r.channel = q('.dc-chn b').textContent + ' / ' + q('.dc-chn span').textContent;
    r.names = [...document.querySelectorAll('.dc-m .dc-mn')].map((n) => n.textContent);
    r.tomMuted = !!q('.dc-m[data-uid="300"] .dc-mi svg');
    r.talk = await until(() => q('.dc-m[data-uid="200"].talk'));
    r.noShare = !/partag/i.test(q('#panel').innerText);
    // curseurs de volume (visibles au survol d'une ligne) affichés pour la mesure
    const force = document.head.appendChild(Object.assign(document.createElement('style'), { textContent: '.dc-mv { display: block !important; }' }));
    r.sp4 = spacing(); force.remove();
    const cr = q('.dc-ch').getBoundingClientRect(), br = [...document.querySelectorAll('.dc-ctl .dc-ib')].map((b) => b.getBoundingClientRect());
    r.ctlRow = br.length === 3 && br.every((b) => Math.abs(b.top - br[0].top) < 1 && b.right <= cr.right + 0.5 && b.width === 32);
    // le point vert arrive avec un petit rebond (échelle animée) : mesuré une fois posé
    await until(() => !q('.w-discord').getAnimations({ subtree: true }).some((a) => a.animationName === 'dcb-pop' && a.playState === 'running'));
    const tile = q('.w-discord'), dot = q('.w-discord .dcb-v');
    r.dotOn = !!dot && !dot.classList.contains('off');
    const good = dot && getComputedStyle(dot).backgroundColor;
    const tr = tile.getBoundingClientRect(), dr = dot.getBoundingClientRect();
    r.dotInTile = dr.width === 10 && dr.left >= tr.left - 2 && dr.bottom <= tr.bottom + 2;
    r.tip = tile.dataset.tip;
    r.icons = ['mute', 'deaf', 'leave'].map((v) => { const b = q('[data-v=' + v + ']'); return !b.textContent.trim() && !!b.querySelector('svg') && b.title === b.getAttribute('aria-label') ? b.title : ''; });
    // clic sur Micro : l'icône change dans la même tâche (Discord répond en 250 ms), puis ne revient jamais en arrière
    const mb = q('[data-v=mute]'), t1 = performance.now();
    mb.click();
    r.latency = mb.classList.contains('on') && q('[data-v=mute] svg') && mb.dataset.ic === 'micoff' ? Math.round((performance.now() - t1) * 10) / 10 : -1;
    let flicker = 0;
    for (let i = 0; i < 80; i++) { await w(10); if (!q('[data-v=mute]').classList.contains('on')) flicker++; }
    r.flicker = flicker;
    const green = (n) => !!n && getComputedStyle(n).backgroundColor === good && good !== 'rgb(242, 63, 67)';
    r.muted = green(q('.w-discord .dcb-v.off')) && !!q('.w-discord .dcb-v.off svg') && q('[data-v=mute]').title === 'Rétablir le micro' && !!q('.dc-m[data-uid="100"] .dc-mi svg');
    r.menu = menu().slice(0, 3);
    q('[data-v=deaf]').click();
    r.deafNow = q('[data-v=deaf]').classList.contains('on');
    await w(50);
    r.deafTile = green(q('.w-discord .dcb-v.off')) && !!q('.w-discord .dcb-v.off svg');
    await w(600);
    q('[data-v=mute]').click();
    r.micBack = !q('[data-v=mute]').classList.contains('on') && !q('[data-v=deaf]').classList.contains('on');
    await w(600);
    r.micBackKept = !q('[data-v=mute]').classList.contains('on') && !q('[data-v=deaf]').classList.contains('on');
    // arrivée puis départ (faux Discord) : les autres lignes et les boutons restent les mêmes éléments
    const row = q('.dc-m[data-uid="200"]'), btn = q('[data-v=mute]');
    console.warn('DV-JOIN {}');
    r.arrived = await until(() => q('.dc-m[data-uid="400"]'));
    r.gone = await until(() => !q('.dc-m[data-uid="400"]'));
    r.sameNodes = row === q('.dc-m[data-uid="200"]') && btn === q('[data-v=mute]');
    const range = q('.dc-m[data-uid="200"] .dc-mv');
    range.value = 150; range.dispatchEvent(new Event('input')); await w(300);
    r.selfNoVolume = !q('.dc-m[data-uid="100"] .dc-mv');
    const av = q('.dc-m .dc-av').getBoundingClientRect(), pr = q('#panel').getBoundingClientRect();
    r.layout = av.width === 24 && av.height === 24 && [...document.querySelectorAll('.dc-m')].every((m) => m.getBoundingClientRect().height === 36) && pr.width === 374;
    K.closePanel(); await w(300);
    console.warn('DV-1', JSON.stringify(r));
    return 1; })()`;
  const first = launch('discord-vocal.png', js1, tokenUrl);
  await result('DV-JOIN');
  fake.join('400', 'Sam');
  await sleep(1500);
  fake.part('400');
  await first;
  const r1 = await result('DV-1');
  const seen1 = fake.seen.slice();
  fake.close(); fake = null;
  const files = ['config.json', 'aybar.log'].map((f) => { try { return fs.readFileSync(path.join(dir, f), 'utf8'); } catch { return ''; } }).join('\n');
  const vbin = fs.existsSync(path.join(dir, 'discord-voice.bin')) ? fs.readFileSync(path.join(dir, 'discord-voice.bin')).toString('latin1') : '';
  // le secret collé n'est écrit nulle part en clair dans le dossier de données (stockage local du rendu compris)
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : e.isFile() ? [path.join(d, e.name)] : []));
  const leaks = walk(dir).filter((f) => { try { return fs.readFileSync(f).includes('secret-de-test'); } catch { return false; } }).map((f) => path.relative(dir, f));

  const js2 = `(async () => {
    const w = (ms) => new Promise((r) => setTimeout(r, ms)), q = (x) => document.querySelector(x), r = {};
    const until = async (f, s = 8) => { for (let i = 0; i < s * 10 && !f(); i++) await w(100); return !!f(); };
    ${DC_SPACING}
    r.closed = q('.dc-msg') ? q('.dc-msg').textContent : '';
    r.sp5 = spacing();
    r.noDot = !q('.w-discord .dcb-v');
    console.warn('DV-CLOSED {}');
    r.back = await until(() => q('.dc-ch'), 25);
    q('[data-v=leave]').click();
    r.leftNow = !q('.dc-ch');
    r.left = await until(() => !q('.dc-ch') && /aucun salon/.test((q('.dc-msg') || {}).textContent));
    r.leftMenu = AY.registry.get('discord').actions(q('.w-discord')).some((a) => /micro|salon/.test(a.label));
    r.sp6 = spacing();
    q('[data-v=logout]').click(); await w(200);
    q('[data-v=logout-yes]').click();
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
  // guide replié, déplié, erreur, confirmation, en salon ; Discord fermé ; hors salon
  const spaced = [r1.sp0, r1.sp1, r1.sp2, r1.sp3, r1.sp4, r2.sp5, r2.sp6].filter(Boolean);
  const checks = [
    ['clic sur la tuile = panneau', r1.tileOpens],
    ['PTB seule installée : jamais montrée, mais lancée', r1.noPtb && r1.showBtn === 'Afficher Discord' && r1.opened === true && (realDiscord || fs.existsSync(ptbMark))],
    ['clic droit : Afficher Discord, plus de « Son et liens »', r1.menu0 && r1.menu0.includes('Afficher Discord') && !r1.menu0.some((l) => /Son et liens/.test(l))],
    ['codes collés gardés après fermeture du panneau', r1.draftKept],
    ['guide replié puis déplié (champ prêt à taper, bouton visible), Client ID mal formé refusé', r1.setup && r1.setupFocus && r1.setupFits && /Client ID invalide/.test(r1.localError)],
    ['Client ID refusé par Discord (4000)', /Client ID invalide/.test(r1.badId)],
    ['déconnexion demandée : confirmation d\'abord', r1.askFirst],
    ['connexion : Autoriser puis échange du code', r1.joined && seen1.filter((c) => c === 'AUTHORIZE').length === 1 && seen1.includes('token authorization_code')],
    ['salon, serveur et 3 personnes', r1.channel === 'Général / Les copains' && JSON.stringify(r1.names) === JSON.stringify(['Ayman (toi)', 'Lina 🎮', 'tom'])],
    ['micro coupé de tom, anneau de parole de Lina', r1.tomMuted && r1.talk],
    ['pas de partage d\'écran (Discord l\'interdit) ; 3 boutons alignés à droite du salon', r1.noShare && r1.ctlRow],
    ['point vert sur la tuile, infobulle « En vocal »', r1.dotOn && r1.dotInTile && /En vocal : Général/.test(r1.tip)],
    ['boutons icônes avec infobulle (micro, casque, quitter le salon)', JSON.stringify(r1.icons) === JSON.stringify(['Couper le micro', 'Sourdine (couper le son et le micro)', 'Quitter le salon'])],
    [`micro coupé dès le clic (${r1.latency} ms ; Discord répond en 250 ms), sans retour en arrière`, r1.latency >= 0 && r1.latency < 50 && r1.flicker === 0],
    ['micro coupé : bouton, icône micro sur la pastille verte de la tuile, sa ligne', r1.muted && seen1.includes('SET_VOICE_SETTINGS')],
    ['casque coupé : icône casque sur la pastille verte de la tuile', r1.deafTile],
    ['sourdine puis micro : tout rétabli', r1.deafNow && r1.micBack && r1.micBackKept],
    ['clic droit : micro, sourdine, quitter le salon', JSON.stringify(r1.menu) === JSON.stringify(['Rétablir le micro', 'Sourdine', 'Quitter le salon'])],
    ['arrivée puis départ en direct, sans reconstruire la liste', r1.arrived && r1.gone && r1.sameNodes],
    ['volume par personne (pas pour soi)', seen1.includes('volume 200 150') && r1.selfNoVolume],
    ['mesures : avatars 24 px, lignes 36 px, boutons 32 px, panneau 340 px', r1.layout],
    [`espacement : boutons et icônes à 12 px des bords, 6 px entre eux (${spaced.map((x) => x.n).join(', ')} éléments) ${spaced.flatMap((x) => x.bad).join(' ; ')}`,
      spaced.length === 7 && spaced.every((x) => x.n >= 4 && !x.bad.length)],
    ['secret et jetons absents de config.json et du journal, fichier chiffré', !/secret-de-test|jeton-/.test(files) && vbin.length > 20 && !/secret-de-test|jeton-|clientSecret/.test(vbin)],
    ['secret en clair nulle part dans le dossier de données', !leaks.length],
    ['Discord fermé : message, pas de point', /Discord est fermé/.test(r2.closed) && r2.noDot],
    ['Discord ouvert : reconnexion seule, jeton renouvelé, sans Autoriser', r2.back && seen2.includes('token refresh_token') && !seen2.includes('AUTHORIZE')],
    ['Quitter le salon (immédiat)', r2.leftNow && r2.left && seen2.includes('SELECT_VOICE_CHANNEL') && r2.leftMenu === false],
    ['Déconnecter AyBar efface tout', r2.loggedOut && !fs.existsSync(path.join(dir, 'discord-voice.bin'))],
    ['journal sans erreur', !log().split('\n').some((l) => BAD.test(l))],
  ];
  const bad = checks.filter(([, ok]) => !ok);
  console.log(`${bad.length ? '✗' : '✓'} vocal Discord : clic = panneau, faux RPC, connexion, salon, micro (${r1.latency} ms), reconnexion, déconnexion${realDiscord ? ' (vrai Discord installé : lancement de la PTB non testé)' : ''} (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
  for (const [name] of bad) console.log('    échec : ' + name);
  if (bad.length) console.log('    ' + JSON.stringify({ r1, r2, leaks, seen1, seen2 }).slice(0, 2000));
  return bad.length ? 1 : 0;
}

// Agenda (hors Windows) : faux calendrier Google (iCal), faux iCloud CalDAV et CardDAV (scripts/fake-calendar.js), dossier à part.
// 1er lancement : lien vérifié (nom, nombre d'événements, erreurs claires), ajout par l'assistant, événements affichés, iCloud
// (mauvais puis bon mot de passe pour app, tous les calendriers cochés et lus, « Travail » décoché, événement créé dans iCloud),
// anniversaires des contacts (avec et sans année, lecture seule, sans doublon avec « Léa » créée dans AyBar), événements AyBar gardés.
// 2e lancement (redémarrage) : rappel manqué montré une fois (bulle + notification), dock principal seulement ; « Rappeler dans 1 h » ;
// cases gardées, calendrier apparu côté iCloud proposé non coché.
// 3e lancement : rien de rappelé deux fois, événements et abonnement toujours là ; anniversaires des contacts coupés.
// 4e lancement (autre dossier) : ancien choix d'un seul calendrier iCloud repris comme seul coché.
// Secret et noms des contacts jamais écrits sur le disque.
async function agendaTest() {
  const fakeCal = require('./fake-calendar');
  const dir = path.join(OUT, 'agenda');
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({ welcomed: true, widgets: ['start', 'apps', 'agenda', 'clock', 'settings'] }));
  const srv = await fakeCal.start();
  const log = () => { try { return fs.readFileSync(path.join(dir, 'aybar.log'), 'utf8'); } catch { return ''; } };
  const result = (tag) => { const m = new RegExp(tag + ' (\\{.*\\})').exec(log()); return m ? JSON.parse(m[1].replace(/ \S+:\d+$/, '')) : {}; };
  const launch = (png, env, data = dir) => new Promise((done) => {
    const p = require('child_process').spawn(electron, [...ARGS, '--user-data-dir=' + data], { cwd: ROOT, stdio: 'ignore',
      env: { ...process.env, AYBAR_FAKE: '1', AYBAR_CALDAV_URL: srv.caldavUrl, AYBAR_CARDDAV_URL: srv.carddavUrl, AYBAR_SNAPSHOT: path.join(OUT, png), AYBAR_SNAPSHOT_DELAY: '5000', ...env } });
    const t = setTimeout(() => p.kill('SIGKILL'), 120e3);
    p.on('exit', () => { clearTimeout(t); done(); });
  });
  const t0 = Date.now();
  const JS1 = `(async () => {
    const w = (ms) => new Promise((r) => setTimeout(r, ms)), q = (x) => document.querySelector('#panel ' + x), r = {};
    const until = async (f, s = 10) => { for (let i = 0; i < s * 10 && !f(); i++) await w(100); return !!f(); };
    const titles = () => AY.calendarItems().map((e) => e.title);
    const t0 = AyCal.key(new Date()), mine = () => AY.calendarItems(t0, AyCal.addDays(t0, 10)).filter((e) => e.ref && e.ref.contact);
    const ical = (name) => [...document.querySelectorAll('#panel [data-ical]')].find((x) => x.closest('label').textContent.includes(name));
    r.clockNext = typeof AY.agendaNext === 'function' && !!document.querySelector('.w-clock .ck-nx') && document.querySelector('.w-clock .ck-nx').hidden;
    r.missing = (await window.ay.calendarCheck('${srv.url}/absent.ics')).error;
    r.notCal = (await window.ay.calendarCheck('${srv.url}/page.html')).error;
    r.check = await window.ay.calendarCheck('${srv.icsUrl}');
    // assistant : Google, lien collé, vérification, Ajouter
    q('[data-mode="cals"]').click(); await w(300);
    q('[data-prov="google"]').click(); await w(200);
    r.steps = document.querySelectorAll('#panel .cals-steps li').length;
    const url = q('[name=url]'); url.value = '${srv.icsUrl}'; url.dispatchEvent(new Event('input'));
    await until(() => q('.cals-check.good'));
    r.checkLine = q('.cals-check').textContent.trim();
    r.nameGuess = q('[name=name]').value;
    q('[data-add]').click();
    r.shown = await until(() => titles().includes('Rendez-vous banque') && titles().includes('Club lecture'));
    r.cancelledHidden = !titles().includes('Annulé');
    r.status = (q('.cals-list .ag-sub') || {}).textContent;
    // les trois services présentés de la même façon (même taille, même structure)
    r.provs = [...document.querySelectorAll('#panel [data-prov]')].map((b) => b.textContent + ':' + Math.round(b.getBoundingClientRect().width));
    r.shapes = ['google', 'icloud', 'outlook'].map((k) => { q('[data-prov="' + k + '"]').click(); return [...document.querySelectorAll('#panel .cals-wiz > *')].map((n) => n.tagName).join(','); });
    // iCloud en lecture et écriture : mot de passe refusé, puis tous les calendriers d'événements cochés et lus
    const login = async (pass) => {
      const f = q('.cals-icloud'); f.user.value = '${srv.USER}'; f.pass.value = pass; f.requestSubmit();
      await until(() => !/Connexion/.test(q('.cals-msg').textContent));
      return q('.cals-msg').textContent;
    };
    q('[data-prov="icloud"]').click(); await w(100);
    r.badLogin = await login('faux-mot-de-passe');
    r.goodLogin = await login('${srv.PASS}');
    r.icloudCals = [...document.querySelectorAll('#panel [data-ical]')].map((x) => x.closest('label').querySelector('span').textContent.trim() + ':' + x.checked);
    r.icloudRead = await until(() => titles().includes('Dîner chez Paul') && titles().includes('Revue de projet'));
    // anniversaires des contacts (aucun nom dans ce résultat : il va dans le journal)
    r.contactsShown = await until(() => mine().length === 4);
    r.contactSubs = mine().map((e) => e.sub.replace(/[0-9]+ ans/, 'N ans')).sort();
    r.contactRem = mine().every((e) => e.ref.reminders.join('/') === '0/1440' && e.kind === 'birthday');
    r.contactLine = [...document.querySelectorAll('#panel .acc-row small')].map((n) => n.textContent).join(' | ');
    // nouveaux événements dans « Travail », puis « Travail » décoché : plus lu, les nouveaux vont dans « Maison »
    const sel = q('.acc [name=write]'); sel.value = sel.options[2].value; /* 0 : AyBar (ce PC), 1 : Maison, 2 : Travail */ sel.dispatchEvent(new Event('change'));
    for (let i = 0; i < 30 && !r.writeWork; i++) { await w(100); r.writeWork = (await window.ay.caldavState()).write.endsWith('/work/'); }
    ical('Travail').click();
    r.uncheckedGone = await until(() => !titles().includes('Revue de projet') && titles().includes('Dîner chez Paul'));
    r.writeHome = (await window.ay.caldavState()).write.endsWith('/home/');
    q('[data-mode="cals"]').click(); await w(300);
    // anniversaire d'un contact : lecture seule (pas d'éditeur)
    const row = [...document.querySelectorAll('#panel .ag-ev')].find((b) => /Contacts iCloud/.test(b.textContent));
    if (row) { row.click(); await w(400); r.contactView = !q('.ed [name=title]') && !q('[data-del]') && /Contacts iCloud/.test(q('.ed').textContent); q('[data-back]').click(); await w(200); }
    q('.ag-add [name=title]').value = 'Pot de départ'; q('.ag-add [data-more]').click(); await w(500);
    const f = q('.ed'); f.allday.checked = false; f.allday.dispatchEvent(new Event('change', { bubbles: true })); await w(100);
    q('.ed [name=date]').value = AY.fmt.dayKey(Date.now() + 86400e3); q('.ed [name=time]').value = '17:00'; q('.ed [name=dest]').value = 'icloud'; q('.ed [name=dest]').dispatchEvent(new Event('change', { bubbles: true })); await w(100);
    q('[data-save]').click();
    r.icloudWrite = await until(() => titles().includes('Pot de départ'));
    r.localAfterIcloud = AY.store.get('events', []).some((e) => e.title === 'Pot de départ');
    // le choix « iCloud » est gardé : l'ajout rapide y va aussi ; puis l'événement iCloud est modifié depuis AyBar
    r.destKept = await until(() => AY._.config.agendaDest === 'icloud');
    q('.ag-add [name=title]').value = 'Appel iCloud'; q('.ag-add [name=time]').value = '23:58'; q('.ag-add').requestSubmit();
    r.quickIcloud = await until(() => titles().includes('Appel iCloud')) && !AY.store.get('events', []).some((e) => e.title === 'Appel iCloud');
    await until(() => [...document.querySelectorAll('#panel .ag-ev')].some((b) => /Appel iCloud/.test(b.textContent)));
    [...document.querySelectorAll('#panel .ag-ev')].find((b) => /Appel iCloud/.test(b.textContent)).click();
    r.editForm = await until(() => q('.ed [name=title]') && q('.ed [name=title]').value === 'Appel iCloud');
    q('.ed [name=title]').value = 'Appel iCloud (décalé)'; q('.ed [name=time]').value = '23:57'; q('[data-save]').click();
    r.edited = await until(() => titles().includes('Appel iCloud (décalé)') && !titles().includes('Appel iCloud'))
      && AY.calendarItems().some((e) => e.title === 'Appel iCloud (décalé)' && new Date(e.start).getMinutes() === 57);
    // relectures sans changement : ni iCloud (ctag) ni le lien iCal (304) ne sont retéléchargés
    await window.ay.calendarEvents(true); await window.ay.calendarEvents(true);
    r.after304 = titles().includes('Rendez-vous banque');
    await window.ay.setConfig({ agendaDest: 'local' }); await until(() => AY._.config.agendaDest === 'local');
    // événement AyBar par le formulaire rapide, puis un anniversaire par l'éditeur
    // 23:59 : son rappel (10 min avant) ne doit pas tomber pendant le test, sinon il compte comme un 2e rappel manqué
    q('.ag-add [name=title]').value = 'Appel maman'; q('.ag-add [name=time]').value = '23:59'; q('.ag-add').requestSubmit(); await w(200);
    q('.ag-add [data-more]').click(); await w(500);
    q('[data-kind="birthday"]').click(); await w(100);
    r.quietBox = !!q('.ed [name=quiet]') && !q('.ed [name=quiet]').checked;
    q('.ed [name=title]').value = 'Léa'; q('.ed [name=year]').value = '2001'; q('[data-save]').click(); await w(300);
    const ev = AY.store.get('events', []);
    r.local = ev.map((e) => e.title + ':' + (e.kind || 'event') + ':' + (e.reminders || []).join('/'));
    r.birthdaysToday = AY.calendarItems(t0, t0).filter((e) => e.kind === 'birthday').map((e) => (e.ref.contact ? 'contact' : 'aybar'));
    { const cfg = AY._.config, was = cfg.widgets; cfg.widgets = was.filter((x) => x !== 'agenda'); AY.bus.emit('calendar'); await w(50);
      const nx = document.querySelector('.w-clock .ck-nx');
      r.clockShows = !!nx && !nx.hidden && !!nx.querySelector('.ck-nt').textContent.trim() && /aujourd'hui|demain|dans|en cours/.test(nx.querySelector('.ck-nw').textContent)
        && nx.getBoundingClientRect().right <= document.querySelector('.w-clock').getBoundingClientRect().right + 1;
      cfg.widgets = was; AY.bus.emit('calendar'); }
    // prochain événement : fenêtre réglable, « pas mis en avant » (événement, calendrier, contacts) jamais montré, une ligne après demain
    { const cfg = AY._.config, was = [cfg.widgets, cfg.nextEvent, cfg.quietCals], evs = AY.store.get('events', []);
      const nx = () => document.querySelector('.w-clock .ck-nx'), redraw = async () => { AY.bus.emit('calendar'); await w(50); };
      cfg.widgets = was[0].filter((x) => x !== 'agenda');
      cfg.quietCals = [...new Set(AY.calendarItems().map((e) => e.calUrl).filter(Boolean))];
      AY.store.set('events', [...evs.map((e) => ({ ...e, quiet: true })), { id: 'dent', title: 'Dentiste', date: AyCal.addDays(t0, 2), time: '10:00', kind: 'event', reminders: [] }]);
      cfg.nextEvent = 72; await redraw();
      r.farLine = !nx().hidden && nx().classList.contains('far') && nx().textContent.trim();
      r.contactsQuiet = cfg.quietCals.includes('icloud-contacts');
      cfg.nextEvent = 12; await redraw(); r.hidden12 = nx().hidden && AY.agendaNext() === null;
      cfg.nextEvent = 168; AY.store.set('events', evs.map((e) => ({ ...e, quiet: true }))); await redraw(); r.allQuiet = nx().hidden;
      cfg.nextEvent = 0; AY.store.set('events', evs); cfg.quietCals = []; await redraw(); r.off = nx().hidden && document.querySelector('.w-agenda').classList.contains('idle');
      [cfg.widgets, cfg.nextEvent, cfg.quietCals] = was; await redraw(); }
    // horloge : secondes en petit après les minutes (24 h et 12 h)
    { const cfg = AY._.config, t = () => document.querySelector('.w-clock .ck-time');
      cfg.clockSeconds = true; AY.bus.emit('config', cfg); await w(50);
      const s = t().querySelector('.ck-s');
      r.seconds = !!s && /^\\d\\d:\\d\\d<small class="ck-s">:\\d\\d<\\/small>$/.test(t().innerHTML) && parseFloat(getComputedStyle(s).fontSize) < parseFloat(getComputedStyle(t()).fontSize) * 0.8;
      cfg.clock12h = true; AY.bus.emit('config', cfg); await w(50);
      r.seconds12 = /^\\d{1,2}:\\d\\d<small class="ck-s">:\\d\\d<\\/small>\\s?[AP]M$/.test(t().innerHTML);
      cfg.clockSeconds = false; cfg.clock12h = false; AY.bus.emit('config', cfg); await w(50);
      r.noSeconds = !t().querySelector('.ck-s'); }
    // rappel manqué : 30 min plus tôt, AyBar « fermé » depuis 2 h ; vérifié au prochain lancement (loin d'un passage de minute)
    while (new Date().getSeconds() > 50) await w(500);
    const d = new Date(Date.now() - 30 * 60e3), pad = (n) => String(n).padStart(2, '0');
    AY.store.set('events', [...AY.store.get('events', []), { id: 'manque', title: 'Réunion manquée', date: AyCal.key(d), time: pad(d.getHours()) + ':' + pad(d.getMinutes()), kind: 'event', reminders: [0] }]);
    AY.store.set('agenda.checked', Date.now() - 2 * 36e5);
    console.warn('AGENDA-1', JSON.stringify(r));
  })()`;
  await launch('agenda-1.png', { AYBAR_SNAPSHOT_PANEL: 'agenda', AYBAR_SNAPSHOT_JS2: JS1 });
  const r1 = result('AGENDA-1');
  srv.addCalendar();
  const JS2 = (tag) => `(async () => {
    const w = (ms) => new Promise((r) => setTimeout(r, ms)), r = {};
    const t0 = AyCal.key(new Date()), mine = () => AY.calendarItems(t0, AyCal.addDays(t0, 10)).filter((e) => e.ref && e.ref.contact);
    r.icloudOn = (await window.ay.caldavState()).calendars.map((c) => c.name + ':' + c.on);
    r.workHidden = !AY.calendarItems().some((e) => e.title === 'Revue de projet' || e.title === 'Match de foot');
    r.contacts = mine().length;
    r.toasts = [...document.querySelectorAll('.ag-toast')].map((n) => n.querySelector('b').textContent + ' / ' + n.querySelector('.ag-body span').textContent);
    r.fired = AY.store.get('agenda.fired', []).filter((x) => x.startsWith('manque@'));
    r.events = AY.store.get('events', []).length;
    r.remote = AY.calendarItems().some((e) => e.title === 'Rendez-vous banque');
    const meet = () => [...document.querySelectorAll('.ag-toast')].filter((n) => /Réunion manquée/.test(n.textContent));
    const b = meet()[0] && [...meet()[0].querySelectorAll('button')].find((x) => x.textContent === 'Rappeler dans 1 h');
    if (b) { b.click(); await w(200); }
    r.snooze = AY.store.get('agenda.snooze', []).map((s) => Math.round((s.at - Date.now()) / 60e3));
    r.toastsAfter = meet().length;
    r.tile = (document.querySelector('.w-agenda') || {}).dataset;
    r.tile = r.tile && r.tile.tip;
    // Réglages → « Connecter Google, iCloud ou Outlook… » : ouvre l'assistant dans le panneau Agenda
    const st = document.querySelector('.w-settings'); AY.togglePanel('settings', st, true); await w(600);
    r.settingsRows = [...document.querySelectorAll('#panel [data-act=cals] small')].map((n) => n.textContent).slice(0, -1);
    r.nextSeg = [...document.querySelectorAll('#panel [data-k="nextEvent"]')].map((b) => b.textContent + (b.classList.contains('on') ? '*' : '')).join();
    const go = document.querySelector('#panel [data-act=cals]'); if (go) { go.click(); await w(600); }
    r.settingsWizard = !!go && !!document.querySelector('#panel .cals-prov');
    // calendrier « pas mis en avant » depuis la vue Calendriers, puis remis
    if ('${tag}' === 'AGENDA-2') {
      const qb = () => document.querySelector('#panel [data-quiet]'), url = qb().dataset.quiet;
      qb().click(); for (let i = 0; i < 30 && !(AY._.config.quietCals || []).includes(url); i++) await w(100);
      r.quietCal = (AY._.config.quietCals || []).includes(url) && qb().textContent === 'Pas mis en avant';
      qb().click(); for (let i = 0; i < 30 && (AY._.config.quietCals || []).length; i++) await w(100);
      r.quietCal = r.quietCal && !AY._.config.quietCals.length;
    }
    // interrupteur « Anniversaires des contacts » coupé : ils disparaissent
    if ('${tag}' === 'AGENDA-3') {
      document.querySelector('#panel [data-bdays]').click();
      for (let i = 0; i < 50 && mine().length; i++) await w(100);
      r.contactsOff = mine().length === 0 && !(await window.ay.caldavState()).birthdays;
    }
    console.warn('${tag}', JSON.stringify(r));
  })()`;
  const SEC = `(() => ({ secondary: true, toasts: document.querySelectorAll('.ag-toast').length }))()`;
  await launch('agenda-2.png', { AYBAR_SNAPSHOT_JS: JS2('AGENDA-2'), AYBAR_FAKE_SECONDARY: '1', AYBAR_SNAPSHOT_SEC_JS: SEC, AYBAR_SNAPSHOT_DELAY: '7000' });
  const r2 = result('AGENDA-2'), reminders2 = (log().match(/rappel affiché/g) || []).length;
  const sec = /snapshot écran \S+ (\{.*\})/.exec(log());
  await launch('agenda-3.png', { AYBAR_SNAPSHOT_JS: JS2('AGENDA-3'), AYBAR_SNAPSHOT_DELAY: '7000' });
  const r3 = result('AGENDA-3'), reminders3 = (log().match(/rappel affiché/g) || []).length;
  // ancien format : un seul calendrier choisi (« Travail »), écrit chiffré comme le faisait la version précédente
  const old = path.join(OUT, 'agenda-old');
  fs.rmSync(old, { recursive: true, force: true });
  fs.mkdirSync(old, { recursive: true });
  fs.writeFileSync(path.join(old, 'config.json'), JSON.stringify({ welcomed: true, widgets: ['start', 'apps', 'agenda', 'clock', 'settings'] }));
  const cal = (id, name, color) => ({ url: `${srv.url}/123/calendars/${id}/`, name, color });
  fs.writeFileSync(path.join(OUT, 'agenda-old.js'), `const { app, safeStorage } = require('electron');
    app.setPath('userData', process.env.OLD_DIR);
    app.whenReady().then(async () => { require('fs').writeFileSync(process.env.OLD_DIR + '/icloud-caldav.bin', await safeStorage.encryptStringAsync(process.env.OLD_CREDS)); app.quit(); });`);
  spawnSync(electron, [path.join(OUT, 'agenda-old.js'), ...ARGS.slice(1)], { timeout: 60e3, env: { ...process.env, OLD_DIR: old,
    OLD_CREDS: JSON.stringify({ user: srv.USER, pass: srv.PASS, home: `${srv.url}/123/calendars/`, cal: cal('work', 'Travail', '#1badf8'), calendars: [cal('home', 'Maison', '#ff2968'), cal('work', 'Travail', '#1badf8')] }) } });
  const JS4 = `(async () => {
    const w = (ms) => new Promise((r) => setTimeout(r, ms)), r = {}, titles = () => AY.calendarItems().map((e) => e.title);
    for (let i = 0; i < 50 && !titles().includes('Revue de projet'); i++) await w(100);
    const s = await window.ay.caldavState();
    r.on = s.calendars.map((c) => c.name + ':' + c.on);
    r.write = s.write.endsWith('/work/') && s.birthdays;
    r.read = titles().includes('Revue de projet') && !titles().includes('Dîner chez Paul');
    console.warn('AGENDA-4', JSON.stringify(r));
  })()`;
  await launch('agenda-4.png', { AYBAR_SNAPSHOT_JS: JS4, AYBAR_SNAPSHOT_DELAY: '6000' }, old);
  const r4 = (() => { try { const m = /AGENDA-4 (\{.*\})/.exec(fs.readFileSync(path.join(old, 'aybar.log'), 'utf8')); return m ? JSON.parse(m[1].replace(/ \S+:\d+$/, '')) : {}; } catch { return {}; } })();
  srv.close();
  const cfg = fs.readFileSync(path.join(dir, 'config.json'), 'utf8');
  const bin = path.join(dir, 'icloud-caldav.bin');
  const leaks = [], SECRETS = [srv.PASS, 'Marc Petit', 'Nina Roy', 'Paul Durand']; // mot de passe et noms de contacts (Léa est aussi dans AyBar)
  (function walk(d) { for (const f of fs.readdirSync(d)) { const p = path.join(d, f); const s = fs.lstatSync(p); if (s.isDirectory()) walk(p); else if (s.isFile()) { const b = fs.readFileSync(p); for (const x of SECRETS) if (b.includes(x)) leaks.push(path.relative(dir, p) + ' : ' + x.slice(0, 4)); } } })(dir);
  const checks = [
    ['horloge : pas de rappel en double quand la tuile Agenda est là', r1.clockNext],
    ['horloge sans tuile Agenda : rappel du prochain élément visible, dans la tuile', r1.clockShows],
    ['lien vérifié : nom X-WR-CALNAME, événements comptés', r1.check && r1.check.name === 'Perso (test)' && r1.check.count >= 3 && r1.check.upcoming >= 2],
    ['erreurs claires (lien introuvable, page web)', /introuvable/.test(r1.missing) && /ne donne pas un calendrier/.test(r1.notCal)],
    ['assistant : 3 ��tapes, vérification, nom deviné', r1.steps === 3 && /Perso \(test\).*trouvés/.test(r1.checkLine) && r1.nameGuess === 'Perso (test)'],
    ['abonnement ajouté : événements affichés (2e mardi compris), annulé masqué', r1.shown && r1.cancelledHidden && JSON.parse(cfg).calendars[0].name === 'Perso (test)'],
    ['assistant : Google, iCloud et Outlook de même taille et de même structure', r1.provs && r1.provs.map((x) => x.split(':')[0]).join() === 'Google,iCloud,Outlook'
      && new Set(r1.provs.map((x) => x.split(':')[1])).size === 1 && r1.shapes && r1.shapes.every((x) => x.startsWith('DIV,DIV,P,OL,BUTTON,'))],
    ['iCloud : mot de passe refusé expliqué, calendriers d\'événements seulement, tous cochés à la 1re connexion', /mot de passe pour app/.test(r1.badLogin) && JSON.stringify(r1.icloudCals) === '["Maison:true","Travail:true"]' && /2 calendriers iCloud trouvés/.test(r1.goodLogin)],
    ['iCloud : plusieurs calendriers cochés lus, décoché plus lu, écriture dans un coché (PUT .ics)', r1.icloudRead && r1.uncheckedGone && r1.writeWork && r1.writeHome && r1.icloudWrite && !r1.localAfterIcloud && srv.seen.some((s) => /^PUT \/123\/calendars\/home\/.+\.ics$/.test(s))],
    ['iCloud dans les deux sens : choix gardé, ajout rapide dans iCloud, événement iCloud modifié depuis AyBar (If-Match)', r1.destKept && r1.quickIcloud && r1.editForm && r1.edited
      && srv.seen.some((s) => /^GET \/123\/calendars\/home\/.+\.ics$/.test(s))],
    ['relecture légère : calendrier iCloud inchangé pas relu (ctag), lien iCal inchangé pas retéléchargé (304)', r1.after304 && srv.seen.includes('304 /basic.ics')
      && srv.seen.filter((s) => s === 'PROPFIND /123/calendars/home/').length > srv.seen.filter((s) => s === 'REPORT /123/calendars/home/').length],
    ['contacts iCloud : anniversaires avec et sans année, rappels veille et jour même, lecture seule', r1.contactsShown && JSON.stringify(r1.contactSubs) === JSON.stringify(['Anniversaire · Contacts iCloud', 'Anniversaire · Contacts iCloud', 'N ans · Contacts iCloud', 'N ans · Contacts iCloud'])
      && r1.contactRem && r1.contactView && /4 contacts avec une date de naissance/.test(r1.contactLine) && srv.seen.includes('multiget 5')],
    ['contacts : pas de doublon avec l\'anniversaire créé dans AyBar (même nom, même date)', JSON.stringify(r1.birthdaysToday) === '["aybar"]' && r2.contacts === 3],
    ['redémarrage : cases gardées, calendrier apparu côté iCloud proposé non coché', JSON.stringify(r2.icloudOn) === '["Maison:true","Travail:false","Sport:false"]' && r2.workHidden],
    ['Réglages : une liste unique, même forme pour tous les comptes', JSON.stringify(r2.settingsRows) === JSON.stringify(['iCloud · lecture et écriture · cochés : 1 sur 3', 'Lien iCal · lecture seule'])],
    ['interrupteur « Anniversaires des contacts » : coupé, plus aucun', r3.contactsOff],
    ['prochain événement : « sam. · Dentiste » sur une ligne au-delà de demain, rien hors de la fenêtre (12 h) ni de ce qui n\'est pas mis en avant, désactivable',
      /^[a-zé]+\. · Dentiste$/.test(r1.farLine || '') && r1.hidden12 && r1.allQuiet && r1.off && r1.contactsQuiet && r1.quietBox],
    ['Réglages : « Prochain événement » Non / 12 h / 3 jours / 7 jours (3 jours par défaut)', r2.nextSeg === 'Non,12 h,3 jours*,7 jours'],
    ['vue Calendriers : calendrier « pas mis en avant » puis remis', r2.quietCal],
    ['horloge : secondes plus petites, après les minutes (24 h et 12 h)', r1.seconds && r1.seconds12 && r1.noSeconds],
    ['migration : l\'ancien calendrier unique devient le seul coché', JSON.stringify(r4.on) === '["Maison:false","Travail:true","Sport:false"]' && r4.write && r4.read],
    ['événements AyBar : formulaire rapide et anniversaire (rappels 9 h et veille)', JSON.stringify(r1.local) === JSON.stringify(['Appel maman:event:10', 'Léa:birthday:0/1440'])],
    ['redémarrage : rappel manqué montré une fois (bulle + notification)', // selon l'heure, l'anniversaire du jour peut aussi être rappelé : on ne compte que la réunion
      r2.toasts && r2.toasts.filter((x) => /Réunion manquée/.test(x)).length === 1 && r2.toasts.some((x) => /Réunion manquée \/ Manqué : (aujourd'hui|hier) à \d\d:\d\d/.test(x)) && r2.fired.length === 1 && reminders2 === r2.toasts.length],
    ['rappel sur le dock principal seulement', !!sec && JSON.parse(sec[1]).toasts === 0],
    ['« Rappeler dans 1 h »', JSON.stringify(r2.snooze) === '[60]' && r2.toastsAfter === 0],
    ['3e lancement : rien de rappelé deux fois, données gardées', r3.toasts && r3.toasts.length === 0 && reminders3 === 0 && r3.events === 3 && r3.remote],
    ['Réglages : bouton qui ouvre l\'assistant de connexion', r3.settingsWizard],
    ['tuile : prochain élément', /Anniv\. de Léa|Rendez-vous banque|Appel maman|Appel iCloud|Pot de départ|Dîner/.test(r3.tile || '')],
    ['mot de passe iCloud chiffré, noms des contacts jamais écrits (config, journal, stockage)', fs.existsSync(bin) && !leaks.length && !cfg.includes('icloud.test')],
    ['journal sans erreur', !log().split('\n').some((l) => BAD.test(l))],
  ];
  const bad = checks.filter(([, ok]) => !ok);
  console.log(`${bad.length ? '✗' : '✓'} agenda : faux Google (iCal), iCloud (CalDAV) et contacts (CardDAV), rappel manqué après redémarrage, persistance (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
  for (const [name] of bad) console.log('    échec : ' + name);
  if (bad.length) console.log('    ' + JSON.stringify({ r1, r2, r3, r4, reminders2, reminders3, sec: sec && sec[1], leaks, seen: srv.seen.slice(-12) }).slice(0, 4000));
  return bad.length ? 1 : 0;
}

// Foot (hors Windows) : faux ESPN (scripts/fake-foot.js, AYBAR_FOOT_URL), dossier à part.
// 1er lancement : widget hors du dock par défaut ; recherche (équipes de foot seulement), « Suivre », tuile en direct,
// « But ! » et score final (bulles + notifications), tuile du prochain match, rappel 30 min avant, matchs dans l'agenda
// (couleur de l'équipe), deux équipes (onglets) puis une retirée.
// 2e lancement (faux ESPN arrêté) : dernier état gardé et « hors ligne » ; retrait de la dernière équipe : tuile vide,
// matchs sortis de l'agenda et du cache.
async function footTest() {
  const fakeFoot = require('./fake-foot');
  const dir = path.join(OUT, 'foot');
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  // ajouté depuis la galerie (pas dans le dock par défaut, ni ajouté aux configs existantes)
  const notDefault = ![{}, { widgets: ['start', 'apps', 'clock'] }].some((c) => require('../src/main/core/config').migrate(c).config.widgets.includes('foot'));
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({ welcomed: true, widgets: ['start', 'apps', 'foot', 'agenda', 'clock', 'settings'] }));
  const srv = await fakeFoot.start();
  const log = () => { try { return fs.readFileSync(path.join(dir, 'aybar.log'), 'utf8'); } catch { return ''; } };
  const result = (tag) => { const m = new RegExp(tag + ' (\\{.*\\})').exec(log()); return m ? JSON.parse(m[1].replace(/ \S+:\d+$/, '')) : {}; };
  const launch = (png, env) => new Promise((done) => {
    const p = require('child_process').spawn(electron, [...ARGS, '--user-data-dir=' + dir], { cwd: ROOT, stdio: 'ignore',
      env: { ...process.env, AYBAR_FAKE: '1', AYBAR_FOOT_URL: srv.url, AYBAR_SNAPSHOT: path.join(OUT, png), AYBAR_SNAPSHOT_PANEL: 'foot', AYBAR_SNAPSHOT_DELAY: '4000', ...env } });
    const t = setTimeout(() => p.kill('SIGKILL'), 150e3);
    p.on('exit', () => { clearTimeout(t); done(); });
  });
  const t0 = Date.now();
  const COMMON = `const w = (ms) => new Promise((r) => setTimeout(r, ms)), q = (x) => document.querySelector('#panel ' + x), r = {};
    const until = async (f, s = 10) => { for (let i = 0; i < s * 10 && !f(); i++) await w(100); return !!f(); };
    const tile = () => document.querySelector('.w-foot').innerText.replace(/\\s+/g, ' ').trim();
    const toasts = () => [...document.querySelectorAll('.ag-toast')].map((n) => n.querySelector('b').textContent + ' / ' + n.querySelector('.ag-body span').textContent);
    const games = () => AY.calendarItems().filter((e) => /Barcelona/.test(e.title));
    const search = async (text) => { const f = q('.ft-search'); f.q.value = text; f.requestSubmit(); await until(() => q('.ft-found') || q('.ft-results .ft-note')); return [...document.querySelectorAll('#panel .ft-found .ft-what > span')].map((n) => n.textContent); };
    const sw = async (opt, id) => { await until(() => q('[data-opt="' + opt + '"][data-team="' + id + '"]')); q('[data-opt="' + opt + '"][data-team="' + id + '"]').click(); await w(400); };`;
  const JS1 = `(async () => { ${COMMON} try {
    r.gallery = AY.registry.get('foot').category === 'Sport' && !AY.config.footTeams.length;
    r.emptyTile = tile();
    r.intro = !!q('.ft-intro');
    r.found = await search('barc');
    q('[data-add="83"]').click();
    r.live = await until(() => /^1–0 50' · vs Atlético/.test(tile()), 15);
    r.liveTile = tile();
    r.livePanel = await until(() => q('.ft-live-s') && /Barcelona 1–0 Atlético Madrid/.test(q('.ft-live-s').innerText.replace(/\\s+/g, ' ')));
    r.scorer = q('.ft-live-g') && q('.ft-live-g').textContent.trim();
    q('[data-view]').click(); await w(300);
    // liste « Rappels des matchs » lisible : liste ouverte au thème, pas de fond blanc sous un texte clair
    const sel = getComputedStyle(q('[data-min="83"]')), dark = document.body.dataset.scheme !== 'light';
    r.select = { scheme: sel.colorScheme, bg: sel.backgroundColor, fg: sel.color, dark };
    r.selectOk = sel.colorScheme === (dark ? 'dark' : 'light') && !(dark && sel.backgroundColor === 'rgb(255, 255, 255)');
    await sw('goals', '83'); await sw('final', '83'); await sw('agenda', '83');
    for (let i = 0; i < 6 && !toasts().some((t) => /Score final/.test(t)); i++) { await window.ay.footRefresh(); await w(300); }
    r.alerts = toasts();
    r.nextTile = await until(() => /^vs Real Madrid (auj\\.|demain) \\d\\d:\\d\\d/.test(tile()), 5) && tile();
    // rappel 30 min avant le match contre le Real (25 s après le démarrage du faux ESPN)
    const s = await window.ay.footState(), m = s.teams[0].fixtures.find((x) => x.id === '9002');
    await until(() => Date.now() > m.start - 30 * 60e3 + 500, 40);
    await window.ay.footRefresh();
    r.remind = await until(() => toasts().some((t) => /Barcelona – Real Madrid dans 30 min \\/ Liga · \\d\\d:\\d\\d · Spotify Camp Nou/.test(t)), 5);
    r.agenda = await until(() => games().some((e) => e.title === 'Barcelona – Real Madrid' && e.color === '#990000' && e.kind === 'ical' && /^Barcelona · Liga/.test(e.sub)), 10);
    r.agendaCount = games().length;
    r.copa = games().some((e) => / · Coupe du Roi/.test(e.sub));
    // deuxième équipe : onglets, puis retirée
    r.found2 = await search('Lens');
    q('[data-add="175"]').click();
    await until(() => document.querySelectorAll('#panel .ft-tabs button').length === 2, 10);
    r.tabs = [...document.querySelectorAll('#panel .ft-tabs button')].map((b) => b.textContent.trim());
    r.lensEmpty = await until(() => q('.ft-body') && /aucun match/.test(q('.ft-body').textContent), 10);
    q('[data-view]').click(); await w(300);
    q('[data-rm="175"]').click();
    r.afterRm = await until(() => AY.config.footTeams.map((t) => t.id).join() === '83', 5);
    q('[data-view]').click(); await w(300);
    const p = document.querySelector('#panel'), dock = document.querySelector('#dock').getBoundingClientRect(), wt = document.querySelector('.w-foot').getBoundingClientRect();
    r.fits = p.scrollWidth <= p.clientWidth + 1 && wt.right <= dock.right + 1 && q('.ft-body').scrollWidth <= q('.ft-body').clientWidth + 1;
  } catch (e) { r.error = e.stack.slice(0, 300); }
    console.warn('FOOT-1', JSON.stringify(r));
  })()`;
  await launch('foot-1.png', { AYBAR_SNAPSHOT_JS2: JS1 });
  const r1 = result('FOOT-1'), alerts1 = (log().match(/foot : alerte/g) || []).length;
  srv.close();
  const JS2 = `(async () => { ${COMMON} try {
    await window.ay.footRefresh();
    r.offline = await until(() => /hors ligne/.test(tile()) && q('.ft-problem') && /^Hors ligne · données de \\d\\d:\\d\\d/.test(q('.ft-problem').textContent), 10);
    r.kept = /Real Madrid/.test(tile()) && document.querySelectorAll('#panel .ft-row').length >= 5;
    r.agendaKept = games().length > 0;
    q('[data-view]').click(); await w(300);
    q('[data-rm="83"]').click();
    r.emptyAgain = await until(() => /Choisir une équipe/.test(tile()) && q('.ft-intro'), 5);
    r.agendaGone = await until(() => games().length === 0, 10);
  } catch (e) { r.error = e.stack.slice(0, 300); }
    console.warn('FOOT-2', JSON.stringify(r));
  })()`;
  await launch('foot-2.png', { AYBAR_SNAPSHOT_JS2: JS2 });
  const r2 = result('FOOT-2');
  // 3e lancement (autre dossier, faux ESPN neuf) : anti-spoil de l'équipe, alertes « But ! » et score final demandées
  const dir3 = path.join(OUT, 'foot-nospoil');
  fs.rmSync(dir3, { recursive: true, force: true });
  fs.mkdirSync(dir3, { recursive: true });
  fs.writeFileSync(path.join(dir3, 'config.json'), JSON.stringify({ welcomed: true, widgets: ['start', 'apps', 'foot', 'agenda', 'clock', 'settings'],
    footTeams: [{ id: '83', name: 'Barcelona', abbr: 'BAR', league: 'esp.1', comp: 'Liga', color: '990000', logo: '', remind: 0, agenda: true, goals: true, final: true, nospoil: true, fotmob: '' }] }));
  const srv3 = await fakeFoot.start();
  const JS3 = `(async () => { ${COMMON} try {
    const score = /\\d–\\d/, body = () => q('.ft-body').innerText;
    r.liveMasked = await until(() => /vs Atlético 50' · score masqué$/.test(tile()), 15) && !/\\d–\\d/.test(tile());
    r.tipMasked = !score.test(document.querySelector('.w-foot').dataset.tip);
    r.panelMasked = await until(() => q('.ft-live-s [data-see]'), 5) && !score.test(body()) && !/Lamine Yamal/.test(body()) && !q('.ft-table') && !!q('[data-see^="table:"]') && / · anti-spoil$/.test(q('.ft-name small').textContent);
    for (let i = 0; i < 8 && !(await window.ay.footState()).teams[0].results.some((m) => m.id === '9001'); i++) { await window.ay.footRefresh(); await w(300); }
    await until(() => q('[data-see="9001"]'), 5);
    r.ended = !score.test(body()) && document.querySelectorAll('#panel .ft-row [data-see]').length >= 4;
    r.agenda = await until(() => games().some((e) => e.title === 'Barcelona – Atlético Madrid'), 10) && !games().some((e) => score.test(e.title));
    q('[data-see="9001"]').click(); await w(300);
    r.revealed = /2–0/.test(q('[data-see="8001"]').closest('.ft-row').parentNode.innerText) && !!q('[data-see="8001"]') && !q('[data-see="9001"]');
    q('[data-see^="table:"]').click(); await w(300);
    r.table = !!q('.ft-table');
    r.toasts = toasts();
    q('[data-view]').click(); await w(300);
    r.cut = q('[data-opt="goals"]').disabled && q('[data-opt="final"]').disabled;
    q('[data-nospoil]').click();
    r.global = await until(() => q('[data-nospoil]') && q('[data-nospoil]').classList.contains('on') && !q('[data-opt="nospoil"]') && AY.config.footNoSpoil, 5);
  } catch (e) { r.error = e.stack.slice(0, 300); }
    console.warn('FOOT-3', JSON.stringify(r));
  })()`;
  await new Promise((done) => {
    const p = require('child_process').spawn(electron, [...ARGS, '--user-data-dir=' + dir3], { cwd: ROOT, stdio: 'ignore',
      env: { ...process.env, AYBAR_FAKE: '1', AYBAR_FOOT_URL: srv3.url, AYBAR_SNAPSHOT: path.join(OUT, 'foot-3.png'), AYBAR_SNAPSHOT_PANEL: 'foot', AYBAR_SNAPSHOT_DELAY: '4000', AYBAR_SNAPSHOT_JS2: JS3 } });
    const t = setTimeout(() => p.kill('SIGKILL'), 150e3);
    p.on('exit', () => { clearTimeout(t); done(); });
  });
  srv3.close();
  const log3 = (() => { try { return fs.readFileSync(path.join(dir3, 'aybar.log'), 'utf8'); } catch { return ''; } })();
  const r3 = (() => { const m = /FOOT-3 (\{.*\})/.exec(log3); return m ? JSON.parse(m[1].replace(/ \S+:\d+$/, '')) : {}; })();
  const cache = (() => { try { return JSON.parse(fs.readFileSync(path.join(dir, 'foot-cache.json'), 'utf8')); } catch { return null; } })();
  const checks = [
    ['widget pas dans le dock par défaut (galerie « Sport »), tuile et panneau vides qui disent quoi faire', notDefault && r1.gallery && r1.emptyTile === 'Foot Choisir une équipe' && r1.intro],
    ['recherche : équipes de foot seulement', JSON.stringify(r1.found) === '["Barcelona"]' && JSON.stringify(r1.found2) === '["RC Lens"]'],
    ['suivre : tuile en direct (score et minute) et panneau (score, buteur)', r1.live && r1.livePanel && /Lamine Yamal 12'/.test(r1.scorer || '')],
    ['« But ! » puis score final : bulles du dock + notifications', JSON.stringify((r1.alerts || []).slice(0, 2)) === JSON.stringify(["But ! Barcelona 2–0 Atlético Madrid / 52' · Robert Lewandowski", 'Score final : Barcelona 2–0 Atlético Madrid / Liga'])],
    ['tuile : prochain match après le direct', !!r1.nextTile],
    ['rappel 30 min avant le match', r1.remind && alerts1 === 3],
    ['agenda : matchs (Liga, Coupe du Roi) à la couleur de l\'équipe, en lecture seule', r1.agenda && r1.copa && r1.agendaCount >= 5],
    ['deux équipes : onglets ; retrait', JSON.stringify(r1.tabs) === '["Barcelona","RC Lens"]' && r1.lensEmpty && r1.afterRm],
    ['panneau et tuile sans débordement', r1.fits],
    ['« Rappels des matchs » : liste lisible au thème ' + JSON.stringify(r1.select || {}), r1.selectOk],
    ['hors ligne : dernier état gardé, « hors ligne » affiché', r2.offline && r2.kept && r2.agendaKept],
    ['retrait de la dernière équipe : tuile vide, matchs sortis de l\'agenda et du cache', r2.emptyAgain && r2.agendaGone && cache && !Object.keys(cache.teams).length],
    ['faux ESPN : calendrier, résultats, direct, classement, blason lus', ['/all/teams/83/schedule', '/esp.1/scoreboard', '/esp.1/standings', '/logo/83.svg'].every((x) => srv.seen.some((s) => s.endsWith(x)))],
    ['anti-spoil : direct sans score (tuile, infobulle, panneau), classement et buteurs masqués', r3.liveMasked && r3.tipMasked && r3.panelMasked],
    ['anti-spoil : ni « But ! » ni score final (bulles, notifications), agenda sans score', r3.ended && r3.agenda && r3.toasts && !r3.toasts.length && !/foot : alerte/.test(log3)],
    ['anti-spoil : « Voir le score » ne montre que ce match ; classement sur demande ; alertes coupées ; réglage pour toutes les équipes', r3.revealed && r3.table && r3.cut && r3.global],
    ['journal sans erreur', ![log(), log3].join('\n').split('\n').some((l) => BAD.test(l))],
  ];
  const bad = checks.filter(([, ok]) => !ok);
  console.log(`${bad.length ? '✗' : '✓'} foot : faux ESPN, recherche, direct, alertes, rappel, agenda, hors ligne, retrait (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
  for (const [name] of bad) console.log('    échec : ' + name);
  if (bad.length) console.log('    ' + JSON.stringify({ r1, r2, r3, alerts1, seen: srv.seen.slice(-12) }).slice(0, 4000));
  return bad.length ? 1 : 0;
}

// Réseau (hors Windows) : adresses masquées par défaut (« ••• Afficher » 10 s puis re-masquées), test de débit contre
// un faux serveur (scripts/fake-speedtest.js + AYBAR_SPEEDTEST_URL) : mesure, arrêt, arrêt au retour, historique des 5
// derniers, erreur « trop d'essais ». L'IP, la ville et le fournisseur envoyés par le serveur ne sont jamais affichés ni écrits.
async function speedtestTest() {
  const fakeSpeed = require('./fake-speedtest');
  const dir = path.join(OUT, 'reseau');
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({ welcomed: true, widgets: ['start', 'apps', 'network', 'status', 'clock', 'settings'] }));
  const srv = await fakeSpeed.start();
  const log = () => { try { return fs.readFileSync(path.join(dir, 'aybar.log'), 'utf8'); } catch { return ''; } };
  const result = (tag) => { const m = new RegExp(tag + ' (\\{.*\\})').exec(log()); return m ? JSON.parse(m[1].replace(/ \S+:\d+$/, '')) : {}; };
  const launch = (png, js2) => new Promise((done) => {
    const p = require('child_process').spawn(electron, [...ARGS, '--user-data-dir=' + dir], { cwd: ROOT, stdio: 'ignore',
      env: { ...process.env, AYBAR_FAKE: '1', AYBAR_SPEEDTEST_URL: srv.url, AYBAR_SNAPSHOT: path.join(OUT, png), AYBAR_SNAPSHOT_DELAY: '3000', AYBAR_SNAPSHOT_JS2: js2 } });
    const t = setTimeout(() => p.kill('SIGKILL'), 150e3);
    p.on('exit', () => { clearTimeout(t); done(); });
  });
  const IDS = ['192.168.1.42', '192.168.1.1', ...Object.values(srv.IDENTITY).filter((v) => /\d{3}|Mont/.test(v))];
  const COMMON = `const w = (ms) => new Promise((r) => setTimeout(r, ms)), q = (x) => document.querySelector('#panel ' + x), r = {};
    const until = async (f, s = 10) => { for (let i = 0; i < s * 10 && !f(); i++) await w(100); return !!f(); };
    const leak = () => ${JSON.stringify(IDS)}.filter((x) => document.documentElement.outerHTML.includes(x));
    const open = async () => { AY.togglePanel('network', document.querySelector('.w-network'), true); await until(() => q('.nt-sp')); q('.nt-sp').click(); await until(() => q('.sp-go')); };
    const running = () => !q('.sp-bar').hidden;`;
  const t0 = Date.now();
  const old = Array.from({ length: 5 }, (_, i) => ({ down: 50e6, up: 5e6, ping: 30, jitter: 2, at: Date.now() - (i + 1) * 86400e3 }));
  const JS1 = `(async () => { ${COMMON} try {
    AY.togglePanel('network', document.querySelector('.w-network'), true); await until(() => q('.nt-rows .nt-row'));
    r.masked = q('.nt-rows').textContent.includes('•••') && !leak().length && !/192\\.168/.test(document.querySelector('.w-status [data-tip]') ? document.querySelector('.w-status [data-tip]').dataset.tip : '');
    r.why = q('.nt-ip small').textContent;
    q('[data-reveal]').click(); await w(200);
    r.shown = q('.nt-rows').textContent.includes('192.168.1.42') && /^Masquer \\(10 s\\)$/.test(q('[data-reveal]').textContent);
    await w(10300);
    r.remasked = !leak().length && q('[data-reveal]').textContent === '••• Afficher';
    r.summary0 = q('.nt-sp small').textContent;
    q('.nt-sp').click(); await until(() => q('.sp-go'));
    r.empty = q('.sp-msg').textContent; r.go0 = q('.sp-go').textContent;
    AY.store.set('speedtests', ${JSON.stringify(old)});
    q('[data-back]').click(); await until(() => q('.nt-sp')); q('.nt-sp').click(); await until(() => q('.sp-go'));
    const t = Date.now();
    q('.sp-go').click(); await w(1500);
    r.during = running() && /^Mesure/.test(q('.sp-msg').textContent) && q('.sp-go').textContent === 'Arrêter le test' && !!q('.sp-c.on');
    await until(() => !running(), 30);
    r.secs = (Date.now() - t) / 1000;
    r.cells = [...document.querySelectorAll('#panel .sp-c b')].map((b) => b.textContent);
    r.fits = [...document.querySelectorAll('#panel .sp-c b, #panel .sp-hist td')].every((b) => b.scrollWidth <= b.clientWidth + 1)
      && document.querySelector('#panel').scrollWidth <= document.querySelector('#panel').clientWidth + 1;
    r.verdict = q('.sp-msg').textContent;
    const h = AY.store.get('speedtests', []);
    r.hist = [h.length, h[0].at > Date.now() - 60e3, h[4].at === ${old[3].at}, document.querySelectorAll('#panel .sp-hist tr').length - 1];
    // arrêt à la main : rien d'enregistré
    q('.sp-go').click(); await w(2000); q('.sp-go').click();
    r.stopped = await until(() => !running() && /Test arrêté/.test(q('.sp-msg').textContent), 5);
    r.histKept = AY.store.get('speedtests', [])[0].at === h[0].at;
    // retour pendant un test : il s'arrête (un nouveau test peut partir aussitôt)
    q('.sp-go').click(); await w(1200); q('[data-back]').click(); await w(600);
    r.summary1 = q('.nt-sp small').textContent;
    const again = window.ay.speedtest(); await w(300); window.ay.speedtestCancel();
    r.backStopped = (await again).cancelled === true;
    r.leak = leak();
  } catch (e) { r.error = e.stack.slice(0, 300); }
    console.warn('SPEED-1', JSON.stringify(r));
  })()`;
  await launch('reseau-1.png', JS1);
  const r1 = result('SPEED-1'), log1 = log();
  srv.fail = true;
  const JS2 = `(async () => { ${COMMON} try {
    await open(); q('.sp-go').click();
    await until(() => !running() && /essais/.test(q('.sp-msg').textContent), 15);
    r.error = q('.sp-msg').textContent; r.bad = q('.sp-msg').classList.contains('bad'); r.retry = q('.sp-go').textContent;
    r.histKept = AY.store.get('speedtests', []).length === 5 && document.querySelectorAll('#panel .sp-hist tr').length === 6;
  } catch (e) { r.crash = e.stack.slice(0, 300); }
    console.warn('SPEED-2', JSON.stringify(r));
  })()`;
  await launch('reseau-2.png', JS2);
  const r2 = result('SPEED-2');
  await srv.close();
  // tout le dossier de données (journal, config, stockage du rendu) : ni l'IP locale ni l'identité envoyée par le serveur
  const leaks = [];
  (function walk(d) {
    for (const f of fs.readdirSync(d)) {
      const p = path.join(d, f);
      const st = fs.lstatSync(p);
      if (st.isDirectory()) walk(p);
      else if (st.isFile()) { const t = fs.readFileSync(p).toString('latin1'); for (const x of IDS) if (t.includes(x)) leaks.push(`${path.relative(dir, p)} : ${x}`); }
    }
  })(dir);
  const checks = [
    ['adresses masquées par défaut (panneau, infobulle), avec la raison', r1.masked && /stream/.test(r1.why || '')],
    ['« ••• Afficher » : visibles 10 s, puis masquées de nouveau', r1.shown && r1.remasked],
    ['état vide : ce que fait le test, bouton « Lancer le test (15 s) »', /Aucun test/.test(r1.empty || '') && r1.go0 === 'Lancer le test (15 s)' && r1.summary0 === 'Débit et latence en 15 s'],
    ['pendant le test : étape en cours, barre, « Arrêter le test »', r1.during],
    [`test complet en 15 s environ (${r1.secs} s), 4 valeurs, verdict`, r1.secs > 11 && r1.secs < 20 && (r1.cells || []).every((c) => /\d/.test(c)) && /jouer/.test(r1.verdict || '') && /stream/.test(r1.verdict || '')],
    ['historique : 5 derniers, le plus récent en haut', JSON.stringify(r1.hist) === '[5,true,true,5]'],
    ['arrêt à la main : « Test arrêté », rien enregistré', r1.stopped && r1.histKept],
    ['retour pendant un test : test arrêté, résumé à jour sur la ligne', r1.backStopped && /[MG]b\/s/.test(r1.summary1 || '')],
    ['valeurs et historique sans débordement', r1.fits],
    ['serveur qui refuse (429) : message clair, « Relancer le test », historique gardé', /trop d'essais/.test(r2.error || '') && r2.bad && r2.retry === 'Relancer le test' && r2.histKept],
    ['faux serveur interrogé (descendant et montant)', srv.seen.down > 10 && srv.seen.up > 4],
    ['IP locale, IP publique, ville, fournisseur : ni dans la page ni dans le dossier de données', !(r1.leak || ['?']).length && !leaks.length],
    ['journal : chiffres du test, échec noté, sans erreur', /test de débit : [\d.]+ Mb\/s/.test(log1) && /test de débit : échec HTTP 429/.test(log())
      && ![log1, log()].some((t) => t.split('\n').some((l) => BAD.test(l)))],
  ];
  const bad = checks.filter(([, ok]) => !ok);
  console.log(`${bad.length ? '✗' : '✓'} réseau : IP masquées, test de débit (faux serveur), arrêt, historique, erreur (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
  for (const [name] of bad) console.log('    échec : ' + name);
  if (bad.length) console.log('    ' + JSON.stringify({ r1, r2, leaks, seen: srv.seen }).slice(0, 3000));
  return bad.length ? 1 : 0;
}

// Raccourcis (widget facultatif, mode simulé) : pas dans la barre par défaut ; modèle « Micro Discord » ; bouton vide refusé ;
// commande confirmée à la création puis réellement lancée (fichier écrit) ; multi-actions lien (faux xdg-open) + 400 ms +
// touches enregistrées au clavier + micro coupé (faux helper) ; glisser pour réordonner ; supprimer puis Annuler ;
// 2 boutons dans la barre ; touches envoyées depuis la barre ; erreur lisible ; puis relance : boutons gardés.
async function deckTest() {
  const dir = path.join(OUT, 'raccourcis'), bin = path.join(dir, 'bin'), opened = path.join(dir, 'ouvert.txt'), cmdOut = path.join(dir, 'commande.txt');
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(bin, { recursive: true });
  fs.writeFileSync(path.join(bin, 'xdg-open'), `#!/bin/sh\necho "$1" >> "${opened}"\n`, { mode: 0o755 });
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({ welcomed: true }));
  const log = () => (fs.existsSync(path.join(dir, 'aybar.log')) ? fs.readFileSync(path.join(dir, 'aybar.log'), 'utf8') : '');
  const launch = (png, env) => spawnSync(electron, [...ARGS, '--user-data-dir=' + dir], {
    cwd: ROOT, timeout: 90e3, windowsHide: true, encoding: 'utf8',
    env: { ...process.env, AYBAR_FAKE: '1', PATH: bin + path.delimiter + process.env.PATH, AYBAR_SNAPSHOT: path.join(OUT, png), AYBAR_SNAPSHOT_DELAY: '4000', ...env },
  });
  const result = (tag, text) => { try { return JSON.parse(new RegExp(tag + ' (\\{.*\\})').exec(text)[1].replace(/ \S+:\d+$/, '')); } catch { return {}; } };
  const t0 = Date.now();
  const JS1 = `(async () => {
      const w = (ms) => new Promise((r) => setTimeout(r, ms)), q = (s) => document.querySelector('#panel ' + s), r = {};
      try {
      const tile = () => document.querySelector('.w-deck');
      const open = async () => { if (!AY.openPanelOpen) { tile().click(); await w(400); } };
      // débordement : texte qui sort de sa boîte ou coupé sans « … », panneau hors de la fenêtre
      const fits = () => {
        const p = document.querySelector('#panel'), pr = p.getBoundingClientRect(), bad = [];
        if (pr.left < 0 || pr.top < 0 || pr.right > innerWidth || pr.bottom > innerHeight || p.scrollWidth > p.clientWidth + 1) bad.push('panneau');
        for (const n of p.querySelectorAll('*')) {
          const own = [...n.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim());
          if (own && n.clientWidth > 0 && n.scrollWidth > n.clientWidth + 2 && getComputedStyle(n).textOverflow !== 'ellipsis') bad.push(n.className + ' «' + n.textContent.trim().slice(0, 20) + '»');
        }
        return bad;
      };
      r.notDefault = !AY.config.widgets.includes('deck') && AY.registry.get('deck').category === 'Productivité';
      await window.ay.setConfig({ widgets: [...AY.config.widgets.slice(0, -1), 'deck', AY.config.widgets[AY.config.widgets.length - 1]] });
      await w(800);
      await open();
      r.emptyTip = tile().dataset.tip;
      r.fits = { empty: fits() };
      r.empty = !!q('.dk-intro') && document.querySelectorAll('#panel .dk-tpl').length >= 4;
      // 1. modèle « Micro Discord » : éditeur pré-rempli, conseil affiché, ajouté
      q('.dk-tpl[data-t="0"]').click(); await w(200);
      r.fits.editor = fits();
      r.tplEditor = q('.dk-rec').value === 'Ctrl+Maj+M' && /Discord/.test(q('.dk-hint').textContent);
      q('form.dk-ed').requestSubmit(); await w(300);
      r.added = (await window.ay.getConfig()).deckButtons.map((b) => b.label);
      // 2. bouton vide : commande (confirmation demandée), enregistreur de touches
      q('[data-mode]').click(); await w(150);
      q('[data-add]').click(); await w(150);
      q('[data-blank]').click(); await w(150);
      const f = q('form.dk-ed');
      f.requestSubmit(); await w(100);
      r.emptyRefused = !q('.dk-err').hidden && /Choisis une app/.test(q('.dk-err').textContent);
      f.label.value = 'Journal'; f.label.dispatchEvent(new Event('input'));
      const sel = q('[data-t]'); sel.value = 'cmd'; sel.dispatchEvent(new Event('change')); await w(100);
      const cv = q('.dk-step [data-v]'); cv.value = 'echo bouton-ok > "${cmdOut}"'; cv.dispatchEvent(new Event('input'));
      q('form.dk-ed').requestSubmit(); await w(150);
      r.confirm = !!q('.dk-confirm') && /echo bouton-ok/.test(q('.dk-confirm code').textContent);
      q('[data-ok]').click(); await w(300);
      // 3. multi-actions : lien, attente 400 ms, couper le micro (faux helper) ; touches enregistrées au clavier
      q('[data-add]').click(); await w(150);
      q('[data-blank]').click(); await w(150);
      q('form.dk-ed').label.value = 'Stream'; q('form.dk-ed').label.dispatchEvent(new Event('input'));
      let s = q('[data-t]'); s.value = 'url'; s.dispatchEvent(new Event('change')); await w(80);
      let v = q('.dk-step [data-v]'); v.value = 'https://twitch.tv/aybar'; v.dispatchEvent(new Event('input'));
      q('[data-more]').click(); await w(100);
      const rec = q('.dk-step[data-i="1"] .dk-rec');
      rec.focus(); rec.dispatchEvent(new KeyboardEvent('keydown', { key: 'F9', code: 'F9', ctrlKey: true, altKey: true, bubbles: true, cancelable: true }));
      r.recorded = rec.value;
      q('.dk-step[data-i="1"] [data-winkey]').click();
      r.withWin = q('.dk-step[data-i="1"] .dk-rec').value;
      q('.dk-step[data-i="1"] [data-winkey]').click();
      const ww = q('.dk-step[data-i="0"] [data-w]'); ww.value = '400'; ww.dispatchEvent(new Event('input'));
      q('[data-more]').click(); await w(100);
      s = q('.dk-step[data-i="2"] [data-t]'); s.value = 'aybar'; s.dispatchEvent(new Event('change')); await w(80);
      q('.dk-step[data-i="1"] [data-w]').value = '0'; q('.dk-step[data-i="1"] [data-w]').dispatchEvent(new Event('input'));
      q('form.dk-ed').requestSubmit(); await w(300);
      const cfg = await window.ay.getConfig();
      r.labels = cfg.deckButtons.map((b) => b.label);
      r.multi = JSON.stringify(cfg.deckButtons[2].steps);
      // 4. réordonner (glisser « Stream » avant « Micro Discord ») ; supprimer puis Annuler
      Element.prototype.setPointerCapture = () => {};
      const bs = () => [...document.querySelectorAll('#panel .dk-b[data-id]')];
      const from = bs()[2], to = bs()[0].getBoundingClientRect(), fr = from.getBoundingClientRect();
      from.dispatchEvent(new PointerEvent('pointerdown', { button: 0, clientX: fr.left + 10, clientY: fr.top + 10, pointerId: 1, bubbles: true }));
      from.dispatchEvent(new PointerEvent('pointermove', { clientX: to.left + 6, clientY: to.top + 20, pointerId: 1, bubbles: true }));
      from.dispatchEvent(new PointerEvent('pointerup', { clientX: to.left + 6, clientY: to.top + 20, pointerId: 1, bubbles: true }));
      await w(300);
      r.fits.grid = fits();
      r.reordered = (await window.ay.getConfig()).deckButtons.map((b) => b.label);
      bs()[1].querySelector('[data-x]').click(); await w(200);
      r.deleted = (await window.ay.getConfig()).deckButtons.length === 2 && !!q('.undo-bar');
      q('.undo-bar button').click(); await w(300);
      r.undone = (await window.ay.getConfig()).deckButtons.map((b) => b.label);
      // 5. deux boutons dans la barre
      q('[data-bar="2"]').click(); await w(300);
      q('[data-mode]').click(); await w(150);
      r.strip = [...tile().querySelectorAll('.dk-mini')].map((b) => b.dataset.tip);
      // 6. exécution : depuis la grille (commande, multi-actions), puis depuis la barre (touches, panneau fermé)
      const mic0 = (await window.ay.sysStatus()).audio.mic.mute;
      const btn = (label) => bs().find((b) => b.textContent.includes(label));
      btn('Journal').click(); await w(600);
      r.cmdMsg = q('.dk-msg').textContent;
      const t0 = performance.now(), sb = btn('Stream');
      sb.click();
      r.okBar = sb.classList.contains('dk-ok');
      r.panelClosedForKeys = !AY.openPanelOpen;
      while ((await window.ay.sysStatus()).audio.mic.mute === mic0 && performance.now() - t0 < 5000) await w(20);
      r.multiMs = Math.round(performance.now() - t0);
      r.mic = (await window.ay.sysStatus()).audio.mic.mute !== mic0;
      const mini = tile().querySelector('.dk-mini[data-tip="Micro Discord"]');
      mini.click(); r.miniOk = mini.classList.contains('dk-ok'); await w(800);
      // 7. erreur lisible : app introuvable
      const l = (await window.ay.getConfig()).deckButtons;
      await window.ay.setConfig({ deckButtons: [...l, { id: 'cass', label: 'Cassé', icon: '', color: '', steps: [{ type: 'app', value: '/nulle/part/jeu.exe', wait: 0 }] }] });
      AY.config.deckButtons = (await window.ay.getConfig()).deckButtons; AY.bus.emit('config', AY.config);
      await open();
      btn('Cassé').click(); await w(500);
      r.failMsg = q('.dk-msg').textContent;
      r.failBar = btn('Cassé').classList.contains('dk-ko');
      } catch (e) { r.error = e.stack.slice(0, 300); }
      console.warn('DECK-1 ' + JSON.stringify(r));
      return 1;
    })()`;
  launch('raccourcis.png', { AYBAR_SNAPSHOT_JS2: JS1 });
  const log1 = log(), r = result('DECK-1', log1);
  const ran = fs.existsSync(cmdOut) ? fs.readFileSync(cmdOut, 'utf8').trim() : '';
  const urls = fs.existsSync(opened) ? fs.readFileSync(opened, 'utf8').trim().split('\n') : [];
  // relance : la barre et la grille reviennent telles quelles
  const JS2 = `(async () => {
    const w = (ms) => new Promise((res) => setTimeout(res, ms)), r = {};
    const tile = document.querySelector('.w-deck');
    r.strip = tile ? [...tile.querySelectorAll('.dk-mini')].map((b) => b.dataset.tip) : null;
    tile.querySelector('.dk-open').click(); await w(500);
    r.grid = [...document.querySelectorAll('#panel .dk-b[data-id]')].map((b) => b.textContent.trim());
    r.colored = getComputedStyle(document.querySelector('#panel .dk-b[data-id]:nth-child(2)')).backgroundColor;
    console.warn('DECK-2 ' + JSON.stringify(r));
  })()`;
  launch('raccourcis-relance.png', { AYBAR_SNAPSHOT_JS2: JS2 });
  const log2 = log(), r2 = result('DECK-2', log2);
  const fit = r.fits && ['empty', 'editor', 'grid'].every((k) => Array.isArray(r.fits[k]) && !r.fits[k].length);
  const checks = [
    ['pas dans la barre par défaut (galerie « Productivité »), panneau vide qui propose des modèles', r.notDefault && r.empty && r.emptyTip === 'Raccourcis · aucun bouton'],
    ['modèle Micro Discord : Ctrl+Maj+M et conseil, ajouté', r.tplEditor && JSON.stringify(r.added) === '["Micro Discord"]'],
    ['bouton vide refusé avec la marche à suivre', r.emptyRefused],
    ['commande : confirmation à la création, puis lancée pour de vrai', r.confirm && ran === 'bouton-ok' && /Journal » lancé/.test(r.cmdMsg || '')],
    ['enregistreur : Ctrl+Alt+F9 au clavier, + Win', r.recorded === 'Ctrl+Alt+F9' && r.withWin === 'Ctrl+Alt+Win+F9'],
    ['multi-actions : lien ouvert, 400 ms, touches, micro coupé (faux helper), barre de l\'accent', r.okBar && r.mic && r.multiMs >= 400 && r.multiMs < 3000
      && JSON.stringify(urls) === '["https://twitch.tv/aybar"]' && /touches Ctrl\+Alt\+F9 0x11\+0x12\+0x78/.test(log1)],
    ['touches : le panneau se ferme pour rendre le focus ; bouton de la barre (Ctrl+Maj+M)', r.panelClosedForKeys && r.miniOk && /touches Ctrl\+Maj\+M 0x11\+0x10\+0x4d/.test(log1)],
    ['glisser pour réordonner ; supprimer puis Annuler', JSON.stringify(r.reordered) === '["Stream","Micro Discord","Journal"]' && r.deleted
      && JSON.stringify(r.undone) === '["Stream","Micro Discord","Journal"]'],
    ['2 boutons dans la barre + accès à la grille', JSON.stringify(r.strip) === '["Stream","Micro Discord","Tous les raccourcis"]'],
    ['app introuvable : message clair, barre rouge', /« Cassé » : introuvable \(\/nulle\/part\/jeu\.exe\)/.test(r.failMsg || '') && r.failBar],
    ['panneau vide, éditeur et grille sans débordement : ' + JSON.stringify(r.fits || {}).slice(0, 200), fit],
    ['relance : boutons, ordre, couleur et barre gardés', JSON.stringify(r2.strip) === '["Stream","Micro Discord","Tous les raccourcis"]'
      && JSON.stringify(r2.grid) === '["Stream","Micro Discord","Journal","Cassé"]' && r2.colored === 'rgb(88, 101, 242)'],
    ['journal sans erreur', ![log1, log2].some((t) => t.split('\n').some((l) => BAD.test(l)))],
  ];
  const bad = checks.filter(([, ok]) => !ok);
  console.log(`${bad.length ? '✗' : '✓'} raccourcis : modèles, commande confirmée, multi-actions, barre, réordonner, relance (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
  for (const [name] of bad) console.log('    échec : ' + name);
  if (bad.length) console.log('    ' + JSON.stringify({ r, r2, ran, urls }).slice(0, 3000));
  return bad.length ? 1 : 0;
}

// Dépannage (mode simulé) : la fenêtre du dock déplacée par quelqu'un d'autre (window.moveTo, comme Windows après un changement
// d'écran) revient collée au bas en moins de 3 s ; « Replacer la barre » ; infos copiées sans rien de personnel ; section
// Dépannage des Réglages ; « Redémarrer AyBar » relance vraiment AyBar (nouvelle instance, dock à sa place).
async function troubleshootTest() {
  const dir = path.join(OUT, 'depannage');
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({ welcomed: true, widgets: ['start', 'apps', 'clock', 'settings'] }));
  const JS = `(async () => {
    const w = (ms) => new Promise((r) => setTimeout(r, ms));
    const glued = () => screenY + outerHeight === screen.height;
    if (localStorage.getItem('ay.test.relance')) {
      localStorage.removeItem('ay.test.relance');
      console.warn('RELANCE-OK ' + JSON.stringify({ glued: glued() }));
      await w(500); window.ay.quit(); return;
    }
    const r = { glued0: glued() };
    window.moveTo(0, 150); await w(200);
    r.moved = screenY === 150;
    const t0 = Date.now(); while (!glued() && Date.now() - t0 < 5000) await w(100);
    r.back = glued(); r.backMs = Date.now() - t0;
    r.replace = await window.ay.replaceDock();
    r.diag = await window.ay.copyDiag();
    document.querySelector('.w-settings').click(); await w(800);
    const p = document.querySelector('#panel');
    r.section = [...p.querySelectorAll('.sec-h, h3, header')].some((n) => /Dépannage/.test(n.textContent)) || /Dépannage/.test(p.innerText);
    r.buttons = ['fix-place', 'fix-restart', 'fix-log', 'fix-diag'].map((a) => (p.querySelector('[data-act=' + a + ']') || {}).textContent);
    p.querySelector('[data-act=fix-diag]').click(); await w(300);
    r.status = p.querySelector('.fix-st').textContent;
    console.warn('DEPANNAGE ' + JSON.stringify(r));
    localStorage.setItem('ay.test.relance', '1');
    p.querySelector('[data-act=fix-restart]').click();
  })()`;
  const log = () => { try { return fs.readFileSync(path.join(dir, 'aybar.log'), 'utf8'); } catch { return ''; } };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const t = Date.now();
  let first = '';
  const p = require('child_process').spawn(electron, [...ARGS, '--user-data-dir=' + dir], { cwd: ROOT, stdio: 'ignore',
    env: { ...process.env, AYBAR_FAKE: '1', AYBAR_SNAPSHOT: path.join(OUT, 'depannage.png'), AYBAR_SNAPSHOT_QUIT: '0', AYBAR_SNAPSHOT_DELAY: '3000', AYBAR_SNAPSHOT_JS: JS } });
  const k = setTimeout(() => p.kill('SIGKILL'), 60e3);
  // le 1er journal est remis à zéro par l'instance relancée : gardé dès que les mesures y sont écrites
  for (let i = 0; i < 1200 && !/RELANCE-OK/.test(log()); i++) { const l = log(); if (/DEPANNAGE/.test(l)) first = l; await sleep(50); }
  clearTimeout(k);
  await sleep(2000);
  const L = log();
  const r = JSON.parse((/DEPANNAGE (\{.*\}) \S*:\d+$/m.exec(first) || [, '{}'])[1]);
  const again = JSON.parse((/RELANCE-OK (\{.*\}) \S*:\d+$/m.exec(L) || [, '{}'])[1]);
  const diag = r.diag || '';
  const checks = [
    ['dock collé au bas au lancement, puis déplacé par une autre fenêtre', r.glued0 && r.moved],
    [`revenu collé au bas en moins de 3 s (${r.backMs} ms), noté dans le journal`, r.back && r.backMs < 3000 && /dock pas à sa place \(fenêtre déplacée\)/.test(first) && /dock replacé/.test(first)],
    ['« Replacer la barre » : place juste', r.replace === true && /replacer la barre : demandé/.test(first)],
    ['infos : version, système, écrans, dock ; ni utilisateur, ni nom du PC, ni dossier personnel', /AyBar \d+\.\d+\.\d+/.test(diag) && /Écrans :\n {2}principal : \d+×\d+ à 100 %/.test(diag) && /Docks :\n {2}principal :/.test(diag)
      && ![os.userInfo().username, os.hostname(), os.homedir()].some((x) => x && x.length > 2 && diag.includes(x))],
    ['Réglages → Dépannage : 4 boutons, retour après la copie', r.section && JSON.stringify(r.buttons) === JSON.stringify(['Replacer la barre', 'Redémarrer AyBar', 'Ouvrir le journal', 'Copier les infos']) && /^Copié/.test(r.status || '')],
    ['« Redémarrer AyBar » : AyBar relancé (journal neuf), dock collé au bas', again.glued === true && !/DEPANNAGE/.test(L)],
    ['journaux sans erreur', ![first, L].some((x) => x.split('\n').some((l) => BAD.test(l)))],
  ];
  const bad = checks.filter(([, ok]) => !ok);
  console.log(`${bad.length ? '✗' : '✓'} dépannage : dock replacé seul, Replacer, infos, Redémarrer (${((Date.now() - t) / 1000).toFixed(1)} s)`);
  for (const [name] of bad) console.log('    échec : ' + name);
  if (bad.length) console.log('    ' + JSON.stringify({ r, again }).slice(0, 2000) + '\n    ' + (first || L).split('\n').slice(-12).join('\n    '));
  return bad.length ? 1 : 0;
}

// Menu du clic droit (hors Windows) : la fenêtre menu.html est pilotée par le protocole de débogage de Chromium
// (vraies touches et clics) ; le curseur est simulé (AYBAR_FAKE_CURSOR). Ouverture sur une app, contenu, clavier,
// sous-menu, action, Échap, clic à côté, couleurs du style Ay en clair et en sombre, menu gardé dans l'écran près des bords.
async function menusTest() {
  const dir = path.join(OUT, 'menus');
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({ welcomed: true, style: 'peche', mode: 'light', widgets: ['start', 'apps', 'clock', 'settings'] }));
  const CUR = path.join(dir, 'cursor.json'), PORT = 9300 + (process.pid % 500);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const log = () => { try { return fs.readFileSync(path.join(dir, 'aybar.log'), 'utf8'); } catch { return ''; } };
  const t = Date.now();
  const p = require('child_process').spawn(electron, [...ARGS, '--user-data-dir=' + dir, '--remote-debugging-port=' + PORT], { cwd: ROOT, stdio: 'ignore',
    env: { ...process.env, AYBAR_FAKE: '1', AYBAR_FAKE_CURSOR: CUR } });
  const kill = setTimeout(() => p.kill('SIGKILL'), 120e3);
  async function target(re) {
    for (let i = 0; i < 150; i++) {
      try { const t = (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()).find((x) => re.test(x.url)); if (t) return t; } catch {}
      await sleep(200);
    }
    throw new Error('page introuvable : ' + re);
  }
  async function connect(re) {
    const ws = new WebSocket((await target(re)).webSocketDebuggerUrl), wait = new Map();
    let n = 0;
    await new Promise((ok, ko) => { ws.onopen = ok; ws.onerror = ko; });
    ws.onmessage = (m) => { const d = JSON.parse(m.data); if (wait.has(d.id)) { wait.get(d.id)(d); wait.delete(d.id); } };
    const send = (method, params = {}) => new Promise((ok) => { const id = ++n; wait.set(id, ok); ws.send(JSON.stringify({ id, method, params })); });
    const ev = async (expression) => {
      const d = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (d.result.exceptionDetails) throw new Error(d.result.exceptionDetails.exception ? d.result.exceptionDetails.exception.description : 'erreur');
      return d.result.result.value;
    };
    const VK = { ArrowDown: 40, ArrowUp: 38, ArrowRight: 39, ArrowLeft: 37, Enter: 13, Escape: 27, Home: 36, End: 35 };
    const key = async (k) => { for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: k, code: k, windowsVirtualKeyCode: VK[k] || k.toUpperCase().charCodeAt(0), ...(type === 'keyDown' && k.length === 1 ? { text: k } : {}) }); await sleep(60); };
    const mouse = async (type, x, y) => send('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' ? 'none' : 'left', clickCount: 1 });
    return { send, ev, key, mouse, close: () => ws.close() };
  }
  const r = {};
  let dk = null, mn = null;
  try {
    dk = await connect(/index\.html/);
    for (let i = 0; i < 60 && !(await dk.ev(`!!document.querySelector('.w-apps .app.running:not(.folder)')`)); i++) await sleep(250);
    const scr = await dk.ev(`({ w: screen.width, h: screen.height })`);
    const at = await dk.ev(`(() => { const b = document.querySelector('.w-apps .app.running:not(.folder)').getBoundingClientRect(); return { x: Math.round(screenX + b.left + b.width / 2), y: Math.round(screenY + b.top + b.height / 2) }; })()`);
    const setCursor = (q) => fs.writeFileSync(CUR, JSON.stringify(q));
    const rightClick = () => dk.ev(`document.querySelector('.w-apps .app.running:not(.folder)').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }))`);
    const state = () => mn.ev(`(() => { const m = document.querySelector('.mn:not([data-of])'), s = document.querySelector('.mn[data-of]:not([hidden])'), on = (s && s.querySelector('.it.on')) || document.querySelector('.it.on');
      return { vis: document.visibilityState === 'visible' && !!m, on: on && on.textContent, sub: s ? [...s.querySelectorAll('.it')].map((n) => n.textContent) : null,
        box: m && [screenX + m.offsetLeft, screenY + m.offsetTop, m.offsetWidth, m.offsetHeight], win: [screenX, screenY, outerWidth, outerHeight] }; })()`);
    const until = async (f) => { for (let i = 0; i < 40; i++) { const s = await state(); if (f(s)) return s; await sleep(100); } return state(); };
    // ouvert : la place de la fenêtre arrive au rendu un peu après l'affichage
    const openMenu = async () => { await rightClick(); if (!mn) mn = await connect(/menu\.html/); await until((s) => s.vis); await sleep(400); return state(); };
    const colors = () => mn.ev(`(() => { const css = (n, k) => getComputedStyle(n)[k], m = document.querySelector('.mn');
      return { bg: css(m, 'backgroundImage').match(/rgba?[(][^)]*[)]/)[0], fg: css(m.querySelector('.it .lb'), 'color'), r: css(m, 'borderRadius'),
        hover: document.querySelector('.it.on') && css(document.querySelector('.it.on'), 'backgroundColor'),
        ring: document.querySelector('.it.on') && css(document.querySelector('.it.on'), 'boxShadow'), danger: css(m.querySelector('.it.dg'), 'color') }; })()`);
    const shot = async (name) => { const d = await mn.send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(OUT, name), Buffer.from(d.result.data, 'base64')); };

    setCursor(at);
    const s0 = await openMenu();
    r.open = s0.vis;
    r.labels = await mn.ev(`[...document.querySelectorAll('.mn:not([data-of]) > *')].map((n) => n.classList.contains('sep') ? '—' : n.textContent)`);
    r.danger = await mn.ev(`[...document.querySelectorAll('.mn:not([data-of]) .it.dg')].map((n) => n.textContent)`);
    r.nearCursor = s0.box && Math.abs(s0.box[1] + s0.box[3] - at.y) <= 1 && Math.abs(s0.box[0] - at.x) <= 1; // au-dessus du curseur (le dock est en bas)
    r.aboveBar = s0.box && s0.box[1] < at.y - 100;
    await mn.key('ArrowDown');
    r.light = await colors();
    await shot('menu-clair.png');
    r.k1 = (await state()).on;
    await mn.key('End'); r.kEnd = (await state()).on;
    await mn.key('Home'); r.kHome = (await state()).on;
    await mn.key('ArrowUp'); r.kUp = (await state()).on;
    await mn.key('a'); r.kLetter = (await state()).on;
    await mn.key('ArrowRight'); const sr = await state(); r.subOpen = sr.sub; r.subOn = sr.on;
    await mn.key('ArrowLeft'); const sl = await state(); r.subBack = !sl.sub && sl.on;
    await mn.key('Escape'); r.escClosed = !(await until((s) => !s.vis)).vis;
    // survol : le sous-menu s'ouvre seul
    await openMenu();
    const subAt = await mn.ev(`(() => { const n = [...document.querySelectorAll('.it')].find((x) => x.getAttribute('aria-haspopup')); const b = n.getBoundingClientRect(); return [b.left + 20, b.top + b.height / 2]; })()`);
    await mn.mouse('mouseMoved', subAt[0], subAt[1]);
    r.hoverSub = !!(await until((s) => s.sub)).sub;
    // clic dans la marge (à côté du menu) : fermé
    await mn.mouse('mousePressed', 2, 2); await mn.mouse('mouseReleased', 2, 2);
    r.clickAway = !(await until((s) => !s.vis)).vis;
    // action au clavier : « Désépingler » (lettre d), Entrée
    const before = JSON.stringify(await dk.ev(`window.ay.getConfig().then((c) => [c.pins, c.hiddenPins])`));
    await openMenu();
    await mn.key('d'); r.pick = (await state()).on;
    await mn.key('Enter');
    r.pickClosed = !(await until((s) => !s.vis)).vis;
    await sleep(500);
    r.pickDone = JSON.stringify(await dk.ev(`window.ay.getConfig().then((c) => [c.pins, c.hiddenPins])`)) !== before;
    // sombre
    await dk.ev(`window.ay.setConfig({ mode: 'dark' })`); await sleep(600);
    await openMenu(); await mn.key('ArrowDown');
    r.dark = await colors();
    await shot('menu-sombre.png');
    await mn.key('Escape'); await until((s) => !s.vis);
    // près des bords : coin bas droit, puis coin haut gauche
    for (const [k, q] of [['corner', { x: scr.w - 3, y: scr.h - 3 }], ['topLeft', { x: 2, y: 2 }]]) {
      setCursor(q);
      const s = await openMenu();
      r[k] = s.box && s.win && s.box[0] >= 0 && s.box[1] >= 0 && s.box[0] + s.box[2] <= scr.w && s.box[1] + s.box[3] <= scr.h
        && s.win[0] >= 0 && s.win[1] >= 0 && s.win[0] + s.win[2] <= scr.w && s.win[1] + s.win[3] <= scr.h
        && Math.abs((k === 'corner' ? s.box[0] + s.box[2] : s.box[0]) - q.x) <= 1;
      if (!r[k]) r[k + 'Box'] = s;
      await mn.key('Escape'); await until((x) => !x.vis);
    }
  } catch (e) { r.error = e.message; }
  if (dk) dk.close();
  if (mn) mn.close();
  clearTimeout(kill);
  p.kill();
  await sleep(500);
  const L = log();
  const rgb = (c) => (c || '').replace(/\s/g, '');
  const checks = [
    ['clic droit sur une app : menu ouvert, au-dessus du curseur et de la barre', r.open && r.nearCursor && r.aboveBar],
    ['contenu : actions de l\'app, sous-menu « Ajouter à un dossier », « Forcer l\'arrêt… » en couleur danger',
      Array.isArray(r.labels) && ['Nouvelle fenêtre', 'Désépingler', 'Ajouter à un dossier', 'Réduire', 'Fermer la fenêtre', 'Forcer l\'arrêt…'].every((l) => r.labels.includes(l)) && r.labels.includes('—')
      && JSON.stringify(r.danger) === '["Forcer l\'arrêt…"]'],
    ['clavier : flèches, Début, Fin, première lettre', r.k1 === r.labels[0] && r.kEnd === 'Forcer l\'arrêt…' && r.kHome === r.labels[0] && r.kUp === 'Forcer l\'arrêt…' && r.kLetter === 'Ajouter à un dossier'],
    ['sous-menu : flèche droite l\'ouvre (1re entrée active), flèche gauche revient', Array.isArray(r.subOpen) && r.subOpen.includes('Nouveau dossier') && r.subOn === r.subOpen[0] && r.subBack === 'Ajouter à un dossier'],
    ['sous-menu ouvert au survol', r.hoverSub],
    ['Échap ferme le menu', r.escClosed],
    ['clic à côté du menu : fermé', r.clickAway],
    ['Entrée sur « Désépingler » : menu fermé, app désépinglée', r.pick === 'Désépingler' && r.pickClosed && r.pickDone],
    ['style Ay clair : surface crème, survol corail doux, focus clavier corail, rayon 12, danger framboise', !!r.light && rgb(r.light.bg) === 'rgb(255,246,239)' && rgb(r.light.hover) === 'rgb(255,210,191)'
      && /rgb\(255,107,69\).*inset/.test(rgb(r.light.ring)) && r.light.r === '12px' && rgb(r.light.danger) === 'rgb(180,35,79)' && rgb(r.light.fg) === 'rgb(43,27,20)'],
    ['style Ay sombre : surface brune, survol corail sombre, texte crème', !!r.dark && rgb(r.dark.bg) === 'rgb(38,29,24)' && rgb(r.dark.hover) === 'rgb(74,37,25)' && rgb(r.dark.fg) === 'rgb(244,233,222)'],
    ['près du coin bas droit : menu et fenêtre dans l\'écran, ouverts vers la gauche', r.corner],
    ['près du coin haut gauche : menu et fenêtre dans l\'écran', r.topLeft],
    ['journal sans erreur', !r.error && !L.split('\n').some((l) => BAD.test(l))],
  ];
  const bad = checks.filter(([, ok]) => !ok);
  console.log(`${bad.length ? '✗' : '✓'} menus du clic droit : ouverture, clavier, action, fermeture, couleurs Ay, bords de l'écran (${((Date.now() - t) / 1000).toFixed(1)} s)`);
  for (const [name] of bad) console.log('    échec : ' + name);
  if (bad.length) console.log('    ' + JSON.stringify(r).slice(0, 2000));
  for (const l of L.split('\n').filter((x) => BAD.test(x)).slice(0, 8)) console.log('    ' + l.slice(0, 300));
  return bad.length ? 1 : 0;
}

(async () => {
  if (!WIN) failed += await menusTest();
  if (!WIN) failed += await deckTest();
  if (!WIN) failed += await troubleshootTest();
  if (!WIN) failed += await footTest();
  if (!WIN) failed += await speedtestTest();
  if (!WIN) failed += await agendaTest();
  if (!WIN) failed += await scaledScreensTest();
  if (!WIN) failed += await notesTest();
  if (!WIN) failed += await discordVoiceTest();
  console.log(failed ? `${failed} échec(s)` : `Tout est bon. Captures dans ${OUT}`);
  process.exit(failed ? 1 : 0);
})();
