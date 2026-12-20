'use strict';
// Everything (voidtools) : recherche instantanée dans tous les fichiers du PC, par l'Everything déjà lancé
// (requête IPC dans platform/system.ps1 : AySys.Everything). Rien n'est indexé par AyBar.
const { ipcMain, shell } = require('electron');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { log } = require('../../core/log');
const native = require('../../platform/native');

// Everything fermé : son programme aux emplacements d'installation habituels
const installed = () => [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Programs')]
  .filter(Boolean).map((d) => path.join(d, 'Everything', 'Everything.exe')).find((f) => fs.existsSync(f)) || '';
let exe = '';
const launch = (args) => {
  const file = exe || installed();
  if (!file) return false;
  const p = spawn(file, args, { detached: true, stdio: 'ignore' });
  p.on('error', (e) => log('everything', e.message));
  p.unref();
  return true;
};

// { total, items: [{ name, path, folder, size, date }] } ; { off, installed } si Everything n'est pas lancé
ipcMain.handle('everything:search', async (_e, q, recent) => {
  const r = await native.sys.call('everything', { q: String(q || ''), recent: !!recent, max: 30 }, 4000);
  if (!r) return { off: true, installed: !!installed() };
  if (r.exe) exe = r.exe;
  return { total: r.total, items: r.items };
});
// -startup : lancé en arrière-plan (icône près de l'horloge), sans ouvrir sa fenêtre
ipcMain.handle('everything:start', () => launch(['-startup']));
ipcMain.handle('everything:show', (_e, q) => launch(['-search', String(q || '')]));
ipcMain.handle('everything:reveal', (_e, p) => { if (p && fs.existsSync(p)) shell.showItemInFolder(p); });
