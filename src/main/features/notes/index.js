'use strict';
// Notes : copie de secours sur le disque, enregistrement (note .md, dessin .png) dans le dossier choisi et « Mettre au clair » par une IA installée sur ce PC.
// La note vit dans le stockage local du dock (clé ay.notes). Chaque modification est aussi écrite ici, dans
// <userData>/notes.md (écriture atomique : .tmp puis renommage) : relue au démarrage si le stockage local est vide,
// abîmé ou en retard (AyBar tué juste après la frappe : Chromium écrit son stockage sur le disque en différé).
const fs = require('fs');
const path = require('path');
const { app, ipcMain, dialog, shell, session } = require('electron');
const { log } = require('../../core/log');
const { config, update } = require('../../core/config');
const { renameRetry } = require('../../core/util');
const dock = require('../../dock/windows');
const accounts = require('../claude/accounts');
const chat = require('../claude/chat');
const gemini = require('./gemini');

const file = () => path.join(app.getPath('userData'), 'notes.md');

ipcMain.handle('notes:save', (_e, text) => {
  const f = file();
  try {
    fs.writeFileSync(f + '.tmp', String(text ?? ''), 'utf8');
    renameRetry(f + '.tmp', f);
  } catch (err) { log('notes : copie de secours impossible', err.message); return { error: err.code || err.message }; }
  // le stockage local aussi, tout de suite (sinon Chromium l'écrit plusieurs secondes plus tard)
  try { session.defaultSession.flushStorageData(); } catch (err) { console.error('flush', err); }
  return { ok: true };
});
ipcMain.handle('notes:load', () => {
  try { return { text: fs.readFileSync(file(), 'utf8'), at: fs.statSync(file()).mtimeMs }; } catch { return null; }
});

// ---------------- Fichiers : dossier des notes, titre court, dessins PNG ----------------
// Dossier choisi dans le panneau (config.notesDir), Documents par défaut. Le nom de fichier vient du titre, nettoyé
// pour Windows ; un nom déjà pris donne « Titre (2) », sauf le fichier que ce même panneau a écrit juste avant (replace).
// Dessins : leur propre dossier (config.drawDir), sinon celui des notes
const notesDir = () => config.notesDir || app.getPath('documents');
const dirOf = (kind) => (kind === 'png' && config.drawDir) || notesDir();
const dirInfo = (kind) => { const d = dirOf(kind); return { path: d, name: path.basename(d) || d, custom: kind === 'png' ? !!config.drawDir : !!config.notesDir }; };

function baseName(title, kind) {
  let n = String(title || '').replace(/[<>:"/\\|?*\x00-\x1f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80).replace(/[. ]+$/, '');
  if (/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(n)) n = '_' + n;
  return n || `${kind === 'png' ? 'Dessin' : 'Note'} du ${new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}`;
}
function freePath(dir, base, ext, replace) {
  let p = path.join(dir, base + ext);
  for (let i = 2; fs.existsSync(p) && p !== replace; i++) p = path.join(dir, `${base} (${i})${ext}`);
  return p;
}

// kind : 'md' (notes) ou 'png' (dessins)
ipcMain.handle('notes:dir', (_e, kind) => dirInfo(kind));
ipcMain.handle('notes:pickDir', async (e, kind) => {
  const png = kind === 'png';
  const { canceled, filePaths } = await dialog.showOpenDialog(dock.senderWin(e), {
    title: png ? 'Dossier des dessins' : 'Dossier des notes', defaultPath: dirOf(kind), properties: ['openDirectory', 'createDirectory'] });
  if (canceled || !filePaths || !filePaths[0]) return null;
  if (png) update({ drawDir: filePaths[0] === notesDir() ? '' : filePaths[0] });
  else update({ notesDir: filePaths[0] === app.getPath('documents') ? '' : filePaths[0] });
  log(png ? 'dessins : dossier' : 'notes : dossier', dirOf(kind));
  return dirInfo(kind);
});

// { kind: 'md' | 'png', title, text | png (data:image/png;base64,…), replace: chemin écrit la fois d'avant }
ipcMain.handle('notes:write', (_e, o) => {
  const kind = o && o.kind === 'png' ? 'png' : 'md';
  const dir = dirOf(kind);
  if (!fs.existsSync(dir)) return { error: `Dossier introuvable : ${dir}. Choisis un autre dossier en bas du panneau.` };
  const f = freePath(dir, baseName(o && o.title, kind), '.' + kind, o && o.replace);
  try {
    if (kind === 'png') {
      const m = /^data:image\/png;base64,(.+)$/.exec(String(o.png || ''));
      if (!m) return { error: 'Dessin illisible' };
      fs.writeFileSync(f, Buffer.from(m[1], 'base64'));
    } else fs.writeFileSync(f, String(o.text ?? ''), 'utf8');
  } catch (err) { log('notes : écriture', f, err.message); return { error: `Impossible d'écrire ${path.basename(f)} (${err.code || err.message})` }; }
  log('notes : enregistré', f);
  return { path: f, name: path.basename(f) };
});
// Dessins récents encore présents sur le disque
ipcMain.handle('notes:exists', (_e, list) => (Array.isArray(list) ? list.filter((p) => typeof p === 'string' && fs.existsSync(p)) : []));
ipcMain.handle('notes:readPng', (_e, p) => {
  if (typeof p !== 'string' || !/\.png$/i.test(p)) return null;
  try { return 'data:image/png;base64,' + fs.readFileSync(p).toString('base64'); } catch (err) { log('notes : lecture', p, err.message); return null; }
});
ipcMain.handle('notes:reveal', (_e, p) => { if (p && fs.existsSync(p)) shell.showItemInFolder(p); });

// ---------------- Mettre au clair ----------------
// Claude Code (`claude -p`, compte principal, Haiku : rapide et léger sur le quota) s'il est installé, sinon Codex CLI
// (`codex exec`), sinon Gemini gratuit avec la clé de l'utilisateur (notes/gemini.js). La note ne part
// que sur demande explicite (bouton), jamais en arrière-plan. Un seul travail à la fois, 2 min au plus.
const ASK = `Tu reçois une note personnelle écrite rapidement. Réécris-la au propre :
- corrige l'orthographe, la grammaire et la ponctuation ;
- rends les phrases plus claires, sans changer le sens ni la langue de la note ;
- petite mise en page Markdown : titres courts (##) seulement si la note a plusieurs parties, listes à puces pour les énumérations ;
- n'invente rien, n'enlève aucune information, ne réponds pas aux questions de la note.
Réponds UNIQUEMENT avec la note réécrite : pas de phrase d'introduction, pas de bloc de code.

<note>
`;
const SYS = 'Tu mets au propre des notes. Reponds uniquement avec la note reecrite.'; // passe par la ligne de commande : sans accent ni guillemet
const MAX_MS = 120e3;
let job = null; // travail en cours : { stop }

async function engine() {
  const claude = await chat.findCli('claude');
  if (claude) return { name: 'Claude', cli: claude };
  const codex = await chat.findCli('codex');
  if (codex) return { name: 'ChatGPT (Codex)', cli: codex };
  if (await gemini.has()) return { name: 'Gemini' };
  return null;
}
ipcMain.handle('notes:ai', async () => { const e = await engine(); return e && { name: e.name }; });

function runGemini(text) {
  const ac = new AbortController();
  let late = false;
  const t = setTimeout(() => { late = true; ac.abort(); }, MAX_MS);
  job = { stop: () => ac.abort() };
  return gemini.clarify(SYS, ASK + String(text) + '\n</note>\n', ac.signal)
    .then((r) => (r.text ? { text: clean(r.text) } : late ? { error: 'Gemini met trop de temps à répondre : réessaie dans un instant' } : r))
    .finally(() => { clearTimeout(t); job = null; });
}

// Réponse nettoyée : un modèle entoure parfois tout de ```markdown … ``` ou recopie les balises
const clean = (s) => String(s || '').trim().replace(/^```[\w-]*\n([\s\S]*?)\n```$/, '$1').replace(/^<note>\n?|\n?<\/note>$/g, '').trim();
function claudeError(s) {
  if (/log ?in|auth|401|api key|credential|not logged/i.test(s)) return 'Claude n\'est pas connecté : connecte ton compte dans le widget Claude';
  if (/limit|quota|usage|429|overloaded/i.test(s)) return 'Limite d\'utilisation de Claude atteinte : réessaie plus tard';
  return 'Claude n\'a pas pu répondre' + (s ? ` (${String(s).trim().slice(0, 120)})` : '');
}

function run(e, text) {
  const cwd = path.join(app.getPath('userData'), 'notes-ia');
  fs.mkdirSync(cwd, { recursive: true });
  const out = path.join(cwd, 'reponse.md');
  let args, env;
  if (e.name === 'Claude') {
    args = ['-p', '--output-format', 'json', '--tools', '""', '--setting-sources', '""', '--strict-mcp-config', '--disable-slash-commands',
      '--model', 'haiku', '--system-prompt', `"${SYS}"`];
    env = chat.claudeEnv(e.cli, config.claudeMain || accounts.claudeDirs()[0]);
  } else {
    try { fs.unlinkSync(out); } catch {}
    args = ['exec', '--skip-git-repo-check', '--sandbox', 'read-only', '--color', 'never', '--output-last-message', `"${out}"`, '-'];
    env = chat.cliEnv(e.cli);
  }
  return new Promise((resolve) => {
    let p;
    try { p = chat.spawnCli(e.cli, args, { cwd, env }); } catch (err) { resolve({ error: `${e.name} introuvable (${err.message})` }); return; }
    let so = '', se = '', done = false;
    const end = (r) => { if (done) return; done = true; clearTimeout(t); job = null; resolve(r); };
    const t = setTimeout(() => { chat.killTree(p); end({ error: `${e.name} met trop de temps à répondre : réessaie dans un instant` }); }, MAX_MS);
    job = { stop: () => { chat.killTree(p); end({ canceled: true }); } };
    p.stdout.setEncoding('utf8'); p.stderr.setEncoding('utf8');
    p.stdout.on('data', (d) => { so += d; });
    p.stderr.on('data', (d) => { se += d; });
    p.on('error', (err) => end({ error: `${e.name} n'a pas pu démarrer (${err.message})` }));
    p.on('close', (code) => {
      if (done) return;
      if (e.name === 'Claude') {
        let j = null;
        for (const l of so.trim().split('\n').reverse()) { try { j = JSON.parse(l); break; } catch {} }
        if (j && j.type === 'result' && !j.is_error && clean(j.result)) return end({ text: clean(j.result) });
        log('notes : Claude', code, (j && String(j.result || j.subtype)) || se.slice(0, 300));
        return end({ error: claudeError(j ? String(j.result || j.subtype || '') : se) });
      }
      let r = '';
      try { r = clean(fs.readFileSync(out, 'utf8')); } catch {}
      if (r) return end({ text: r });
      log('notes : Codex', code, se.slice(-300));
      end({ error: /log ?in|auth|401/i.test(se) ? 'Codex n\'est pas connecté : lance « codex » une fois pour te connecter' : 'Codex n\'a pas pu répondre' });
    });
    p.stdin.on('error', () => {});
    p.stdin.end(ASK + String(text) + '\n</note>\n', 'utf8');
  });
}

ipcMain.handle('notes:clarify', async (_e, text) => {
  if (!String(text || '').trim()) return { error: 'La note est vide' };
  if (job) job.stop();
  const e = await engine();
  if (!e) return { error: 'Aucune IA : installe Claude Code ou Codex, ou colle une clé Gemini gratuite', none: true };
  const t0 = Date.now();
  const r = e.name === 'Gemini' ? await runGemini(text) : await run(e, text);
  log('notes : mise au clair', e.name, r.text ? 'ok' : r.canceled ? 'annulée' : 'échec', `${Date.now() - t0} ms`);
  return { ...r, by: e.name };
});
ipcMain.handle('notes:clarifyStop', () => { if (job) job.stop(); });
