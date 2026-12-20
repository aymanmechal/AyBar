'use strict';
// Idées et bugs (Réglages → Idées et bugs) : prépare un ticket GitHub pré-rempli et l'ouvre dans le navigateur.
// AyBar n'envoie rien lui-même : la personne relit le ticket sur GitHub et l'envoie, avec son compte.
const fs = require('fs');
const os = require('os');
const { app, ipcMain, shell } = require('electron');
const { log, logFile } = require('../core/log');
const paths = require('../core/paths');
const { diagnostics } = require('./troubleshoot');

const PKG = (() => { try { return require(paths.PKG); } catch { return {}; } })();
const MAX_URL = 7000; // GitHub refuse les adresses trop longues (vers 8 000 caractères)
const KINDS = { idea: 'Idée', bug: 'Bug' };

// Ni dossier personnel, ni nom d'utilisateur, ni nom du PC, ni adresse e-mail
function mask(s) {
  const out = s.split(os.homedir()).join('~').replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '<e-mail>');
  const user = os.userInfo().username, host = os.hostname();
  const word = (w) => new RegExp('\\b' + w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b', 'gi');
  return [[user, '<utilisateur>'], [host, '<PC>']].reduce((t, [w, r]) => (w.length > 2 ? t.replace(word(w), r) : t), out);
}

// Erreurs et lenteurs du journal, une ligne par message (les répétitions comptées), les plus récentes en dernier
async function journalErrors() {
  let text = '';
  try { text = await fs.promises.readFile(logFile(), 'utf8'); } catch { return []; }
  const seen = new Map();
  for (const l of text.split('\n')) {
    const m = /^\[\d{4}-\d\d-\d\dT(\d\d:\d\d)[^\]]*\] (.*)/.exec(l);
    if (!m || !/^ERR |erreur|échec|timeout|appel lent|refus/i.test(m[2])) continue;
    const msg = m[2].slice(0, 160), key = msg.replace(/\d+/g, '#');
    const e = seen.get(key) || { n: 0 };
    seen.delete(key); // réinséré en dernier : l'ordre suit la dernière apparition
    seen.set(key, { n: e.n + 1, at: m[1], msg });
  }
  return [...seen.values()].map((e) => `${e.at} UTC ${e.n > 1 ? `(×${e.n}) ` : ''}${mask(e.msg)}`);
}

async function build({ kind, text, tech }) {
  const label = KINDS[kind] || KINDS.idea;
  const said = String(text || '').trim();
  const first = said.split('\n')[0].trim();
  const title = `${label} : ${first.length > 70 ? first.slice(0, 69) + '…' : first}`;
  const foot = `_Envoyé depuis AyBar ${app.getVersion()} · ${os.version()}_`;
  const fence = (t) => '```\n' + t + '\n```';
  let errors = tech && kind === 'bug' ? await journalErrors() : [];
  const make = () => {
    const parts = [said];
    if (tech && kind === 'bug') {
      parts.push('<details><summary>Infos techniques</summary>\n\n' + fence(mask(diagnostics())) +
        (errors.length ? '\n\nDernières erreurs du journal :\n\n' + fence(errors.join('\n')) : '') + '\n\n</details>');
    }
    parts.push(foot);
    const body = parts.join('\n\n');
    return { title, body, url: `${PKG.homepage}/issues/new?title=${encodeURIComponent(title)}&body=${encodeURIComponent(body)}` };
  };
  let r = make();
  while (r.url.length > MAX_URL && errors.length) { errors = errors.slice(Math.ceil(errors.length / 4)); r = make(); } // les plus anciennes partent d'abord
  return { ...r, cut: r.url.length > MAX_URL };
}

ipcMain.handle('feedback:preview', (_e, o = {}) => build(o));
ipcMain.handle('feedback:send', async (_e, o = {}) => {
  const r = await build(o);
  if (r.cut) return { error: 'Texte trop long pour GitHub : raccourcis-le un peu.' };
  await shell.openExternal(r.url);
  log('ticket GitHub ouvert :', KINDS[o.kind] || KINDS.idea);
  return { ok: true };
});
