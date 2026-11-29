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
  : ['', 'agenda', 'claude', 'status', 'settings', 'timer', 'todos', 'brightness', 'screentime', 'chatgpt', 'gemini', 'cursor', 'timeline', 'recycle', 'awake', 'snippets', 'calc'];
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
console.log(failed ? `${failed} échec(s)` : `Tout est bon. Captures dans ${OUT}`);
process.exit(failed ? 1 : 0);
