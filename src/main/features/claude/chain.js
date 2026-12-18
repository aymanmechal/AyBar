'use strict';
// Session de 5 h enchaînée (option claudeChain, désactivée par défaut). Une fenêtre de 5 h ne démarre qu'au premier
// message : quand celle d'un compte est finie (ou au retour du PC), un « ok » part avec Haiku par Claude Code, et la
// suivante démarre tout de suite. Pendant le travail, la remise à zéro arrive donc plus tôt. Le quota de la semaine,
// lui, ne change pas. Aucun appel réseau de plus tant qu'une fenêtre est en cours : on lit le cache des limites.
const path = require('path');
const { app } = require('electron');
const { log } = require('../../core/log');
const { config } = require('../../core/config');
const timers = require('../../core/timers');
const accounts = require('./accounts');
const chat = require('./chat');

const GAP = 20 * 60e3; // un essai par compte toutes les 20 min au plus (compte déconnecté, hors ligne…)
const tried = new Map(); // dossier du compte -> heure du dernier essai
let busy = false;

const ended = (a, now) => !!(a && a.session && !(a.session.resetsAt > now));

function ping(cli, dir) {
  return new Promise((resolve) => {
    const args = ['-p', '--output-format', 'stream-json', '--verbose', '--tools', '""', '--setting-sources', '""', '--strict-mcp-config',
      '--disable-slash-commands', '--model', 'haiku', '--system-prompt', '"Reponds juste ok."'];
    let p, buf = '';
    try { p = chat.spawnCli(cli, args, { cwd: path.join(app.getPath('userData'), 'claude-chat'), env: chat.claudeEnv(cli, dir) }); } catch { return resolve(false); }
    const stuck = setTimeout(() => chat.killTree(p), 120e3);
    p.stdout.setEncoding('utf8');
    p.stdout.on('data', (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i); buf = buf.slice(i + 1);
        let j; try { j = JSON.parse(line); } catch { continue; }
        if (j.type === 'rate_limit_event' && j.rate_limit_info) chat.chatLimits(dir, j.rate_limit_info); // nouvelle fin de session, sans appel de plus
      }
    });
    p.on('close', (code) => { clearTimeout(stuck); resolve(code === 0); });
    p.stdin.end('ok', 'utf8');
  });
}

async function tick() {
  if (!config.claudeChain || busy) return;
  const now = Date.now(), cache = accounts.getCache();
  if (cache && !cache.accounts.some((a) => ended(a, now))) return;
  busy = true;
  try {
    const due = (await accounts.claudeUsage()).accounts.filter((a) => !a.stale && ended(a, now) && !(now - (tried.get(a.dir) || 0) < GAP));
    if (!due.length) return;
    const cli = await chat.findCli('claude');
    if (!cli) return;
    for (const a of due) {
      tried.set(a.dir, Date.now());
      log('claude : session de 5 h relancée', a.email || a.dir, (await ping(cli, a.dir)) ? 'ok' : 'échec');
    }
  } finally { busy = false; }
}
timers.every(60e3, () => { tick().catch((e) => log('claude : relance', e.message)); });
