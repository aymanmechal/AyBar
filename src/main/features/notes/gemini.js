'use strict';
// « Mettre au clair » sans abonnement : Gemini (offre gratuite de Google AI Studio) avec la clé de l'utilisateur.
// Utilisé seulement si ni Claude Code ni Codex ne sont installés (features/notes). Clé chiffrée (safeStorage) dans
// <userData>/gemini-key.bin, jamais dans config.json ni dans le journal. La note part chez Google seulement au clic.
const fs = require('fs');
const path = require('path');
const { app, ipcMain, net, safeStorage } = require('electron');
const { log } = require('../../core/log');

const API = process.env.AYBAR_GEMINI_URL || 'https://generativelanguage.googleapis.com/v1beta/';
const MODEL = 'gemini-flash-lite-latest'; // le plus léger : largement assez pour corriger une note, gros quota gratuit
const file = () => path.join(app.getPath('userData'), 'gemini-key.bin');
let key = null;

const loaded = (async () => {
  await app.whenReady();
  if (!fs.existsSync(file())) return;
  try { key = (await safeStorage.decryptStringAsync(fs.readFileSync(file()))).result; } catch (e) { log('gemini : clé illisible', e.message); }
})();
async function has() { await loaded; return !!key; }
function forget() { key = null; try { fs.unlinkSync(file()); } catch {} }

const call = (route, k, body, signal) => net.fetch(API + route, {
  method: body ? 'POST' : 'GET', signal, headers: { 'x-goog-api-key': k, 'content-type': 'application/json' }, body: body && JSON.stringify(body) });

// { text } | { error } | { canceled }
async function clarify(sys, prompt, signal) {
  await loaded;
  if (!key) return { error: 'Aucune clé Gemini' };
  let r;
  try {
    r = await call(`models/${MODEL}:generateContent`, key, { systemInstruction: { parts: [{ text: sys }] }, contents: [{ role: 'user', parts: [{ text: prompt }] }] }, signal);
  } catch (e) {
    if (signal.aborted) return { canceled: true };
    return { error: 'Gemini injoignable : vérifie ta connexion' };
  }
  const j = await r.json().catch(() => ({}));
  if (r.ok) {
    const text = ((((j.candidates || [])[0] || {}).content || {}).parts || []).map((x) => x.text || '').join('');
    return text.trim() ? { text } : { error: 'Gemini n\'a rien répondu' };
  }
  log('notes : Gemini', r.status, ((j.error || {}).status || ''));
  if (r.status === 400 || r.status === 401 || r.status === 403) { forget(); return { error: 'Clé Gemini refusée : colle une nouvelle clé', forgot: true }; }
  if (r.status === 429) return { error: 'Quota gratuit de Gemini atteint : réessaie dans une minute (ou demain)' };
  return { error: `Gemini n'a pas pu répondre (${r.status})` };
}

// Clé collée dans le panneau des notes : essayée avant d'être gardée
ipcMain.handle('notes:geminiKey', async (_e, k) => {
  k = String(k || '').trim();
  if (!/^[\w-]{20,}$/.test(k)) return { error: 'Ce n\'est pas une clé Gemini (elle commence en général par AIza)' };
  if (!(await safeStorage.isAsyncEncryptionAvailable())) return { error: 'Chiffrement indisponible : AyBar ne peut pas garder la clé en sécurité' };
  let r;
  try { r = await call('models?pageSize=1', k); } catch { return { error: 'Google injoignable : vérifie ta connexion' }; }
  if (!r.ok) return { error: 'Clé refusée par Google : vérifie que tu l\'as copiée en entier' };
  key = k;
  fs.writeFileSync(file(), await safeStorage.encryptStringAsync(k), { mode: 0o600 });
  log('notes : clé Gemini enregistrée');
  return { ok: true };
});

module.exports = { has, clarify };
