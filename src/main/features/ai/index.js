'use strict';
const { ipcMain } = require('electron');
const codex = require('./codex');
const cursor = require('./cursor');
const gemini = require('./gemini');
require('./install');
const { log } = require('../../core/log');

// ---------------- Limites des autres IA : ChatGPT (Codex), Gemini, Cursor ----------------
// Codex est lu sur le disque à chaque fois ; Gemini et Cursor passent par le réseau : au plus une fois par 5 min.
const NET = { gemini, cursor };
const cache = {};
async function cached(id, force) {
  const c = cache[id];
  if (!force && c && Date.now() - c.t < 5 * 60e3) return c.p;
  const p = NET[id].limits().catch((e) => ({ id, limits: [], error: e.message }))
    .then((r) => { if (r.error && r.error !== (c && c.error)) log('ai', id, r.error); cache[id].error = r.error; return r; });
  cache[id] = { t: Date.now(), p };
  return p;
}

ipcMain.handle('ai:limits', async (_e, force) => Promise.all([codex.limits(), cached('gemini', force), cached('cursor', force)]));
