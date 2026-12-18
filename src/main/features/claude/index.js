'use strict';
// Fonctionnalité Claude : limites d'utilisation (1 à N comptes), connexion, mini chat.
const fs = require('fs');
const path = require('path');
const { app, ipcMain } = require('electron');
const cfg = require('../../core/config');
const { config } = cfg;
const { norm } = require('../../core/util');
const dock = require('../../dock/windows');
const accounts = require('./accounts');
require('./chat');
require('./chain');

ipcMain.handle('claude:usage', (_e, force) => accounts.claudeUsage(!!force));
ipcMain.handle('claude:add', async () => {
  const base = path.join(app.getPath('userData'), 'claude');
  let n = 2; while (fs.existsSync(path.join(base, 'compte-' + n, '.credentials.json')) || (config.claudeDirs || []).some((d) => norm(d) === norm(path.join(base, 'compte-' + n)))) n++;
  const dir = path.join(base, 'compte-' + n);
  // le compte n'apparaît qu'une fois la connexion réussie dans le navigateur
  const ok = await accounts.openClaudeLogin(dir);
  if (ok && !(config.claudeDirs || []).some((d) => norm(d) === norm(dir))) { config.claudeDirs = [...(config.claudeDirs || []), dir]; cfg.save(); }
  return ok;
});
ipcMain.handle('claude:login', (_e, dir) => accounts.openClaudeLogin(dir));
ipcMain.handle('claude:remove', (_e, dir) => {
  const manual = (config.claudeDirs || []).filter((d) => norm(d) !== norm(dir));
  if (manual.length !== (config.claudeDirs || []).length) config.claudeDirs = manual;
  else config.claudeHidden = [...(config.claudeHidden || []), dir];
  cfg.save(); accounts.resetCache();
});
ipcMain.handle('claude:rename', (_e, dir, name) => {
  config.claudeNames = { ...(config.claudeNames || {}), [dir]: String(name || '').slice(0, 30) };
  if (!name) delete config.claudeNames[dir];
  cfg.save();
  const cache = accounts.getCache();
  if (cache) { for (const a of cache.accounts) if (a.dir === dir) a.name = name || ''; dock.send('claude', cache); }
});

module.exports = { loadCache: accounts.loadClaudeCache };
