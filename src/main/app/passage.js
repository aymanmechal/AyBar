'use strict';
// Passage à AyBar 2 (autre app, autre dépôt), Windows seulement. Rien ne part avant un clic sur « Passer à AyBar 2 » :
// téléchargement vérifié (empreinte donnée par GitHub), installation sans fenêtre (`--installer`), puis AyBar 1 rend la
// barre de Windows et se ferme ; AyBar 2 attend sa fin (`--apres`) et prend sa place. Tant que ce n'est pas installé, AyBar 1 reste.
const { app, ipcMain, net } = require('electron');
const { createHash } = require('crypto');
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const cfg = require('../core/config');
const { log } = require('../core/log');
const proc = require('../core/proc');
const dock = require('../dock/windows');

const TEST = !!process.env.AYBAR_TEST_V2; // tests : guide proposé, passage simulé (rien n'est téléchargé ni lancé)
const RELEASES = 'https://api.github.com/repos/aymanmechal/AyBar-2/releases?per_page=10';
const TOO_OLD = /^v2\.0\.0-alpha\.[1-6]$/; // versions sans --installer
const HOME = path.join(process.env.LOCALAPPDATA || '', 'Programs', 'AyBar 2', 'AyBar 2.exe');

let state = { on: TEST || (app.isPackaged && process.platform === 'win32'), step: '', error: '' };
const set = (patch) => { state = { ...state, ...patch }; dock.send('v2', state); };

async function download() {
  const get = async (url) => {
    let r;
    try { r = await net.fetch(url, { signal: AbortSignal.timeout(120e3) }); } catch { throw new Error('Pas de connexion à GitHub. Réessaie dans un instant.'); }
    if (!r.ok) throw new Error(`GitHub ne répond pas (${r.status}). Réessaie plus tard.`);
    return r;
  };
  const list = await (await get(RELEASES)).json();
  const file = list.filter((r) => !r.draft && !TOO_OLD.test(r.tag_name)).map((r) => r.assets.find((a) => a.name === 'AyBar-2.exe' && a.digest)).find(Boolean);
  if (!file) throw new Error('AyBar 2 n\'est pas encore prête. Réessaie plus tard.');
  const data = Buffer.from(await (await get(file.browser_download_url)).arrayBuffer());
  if ('sha256:' + createHash('sha256').update(data).digest('hex') !== file.digest) throw new Error('Fichier abîmé pendant le téléchargement. Réessaie.');
  const exe = path.join(app.getPath('temp'), 'AyBar-2.exe');
  await fs.promises.writeFile(exe, data);
  return exe;
}

async function go() {
  if (state.step) return;
  try {
    set({ step: 'download', error: '' });
    if (TEST) {
      for (const step of ['install', 'switch']) { await new Promise((r) => setTimeout(r, 400)); set({ step }); }
      return;
    }
    const exe = await download();
    set({ step: 'install' });
    const r = await proc.run(exe, ['--installer'], 60e3);
    fs.promises.unlink(exe).catch(() => {});
    if (!r.ok || !fs.existsSync(HOME)) throw new Error('AyBar 2 ne s\'est pas installée' + (r.err ? ` (${r.err.trim().slice(0, 120)})` : '') + '.');
    set({ step: 'switch' });
    const { launchAtLogin, taskbarMode } = cfg.config;
    const args = ['--apres', String(process.pid), '--passage', ...(taskbarMode !== 'off' ? ['--remplacer'] : []), ...(launchAtLogin ? ['--demarrage'] : [])];
    const child = spawn(HOME, args, { detached: true, stdio: 'ignore', windowsHide: true });
    await new Promise((ok, ko) => { child.once('spawn', ok); child.once('error', ko); });
    child.unref();
    cfg.update({ launchAtLogin: false, v2Later: -1 });
    log('passage à AyBar 2 : AyBar 1 se ferme');
    setTimeout(() => app.quit(), 900); // le temps de lire la dernière étape
  } catch (e) {
    log('passage à AyBar 2', e.message);
    set({ step: '', error: e.message });
  }
}

ipcMain.handle('v2:get', () => state);
ipcMain.handle('v2:go', () => { go(); });
