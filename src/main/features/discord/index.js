'use strict';
// Discord : savoir s'il est installé et le lancer. La pastille et le son viennent de la fenêtre et du mélangeur
// (widgets/discord.js) ; le vocal, de la connexion officielle choisie par l'utilisateur (voice.js).
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { ipcMain } = require('electron');
const { log } = require('../../core/log');
require('./voice');

const VARIANTS = [['stable', 'Discord', 'Discord'], ['ptb', 'Discord PTB', 'DiscordPTB'], ['canary', 'Discord Canary', 'DiscordCanary']];

// Windows : chaque version a son Update.exe dans %LOCALAPPDATA% (il lance la dernière app-x.y.z installée)
// Linux : commande dans le PATH (paquet, snap) ou flatpak
function installed() {
  const out = [];
  for (const [id, name, dir] of VARIANTS) {
    if (process.platform === 'win32') {
      const up = path.join(process.env.LOCALAPPDATA || '', dir, 'Update.exe');
      if (fs.existsSync(up)) out.push({ id, name, file: up, args: ['--processStart', dir + '.exe'] });
      continue;
    }
    const bin = id === 'stable' ? 'discord' : 'discord-' + id;
    const inPath = (process.env.PATH || '').split(':').find((d) => { try { fs.accessSync(path.join(d, bin), fs.constants.X_OK); return true; } catch { return false; } });
    if (inPath) { out.push({ id, name, file: path.join(inPath, bin), args: [] }); continue; }
    const fp = 'com.discordapp.' + dir;
    if ([path.join(os.homedir(), '.local/share/flatpak/app', fp), path.join('/var/lib/flatpak/app', fp)].some((p) => fs.existsSync(p))) out.push({ id, name, file: 'flatpak', args: ['run', fp] });
  }
  return out;
}

ipcMain.handle('discord:info', () => installed().map(({ id, name }) => ({ id, name })));
// Discord n'a qu'une instance : s'il tourne déjà (réduit dans la zone de notification), il revient au premier plan
ipcMain.handle('discord:open', (_e, id) => {
  const v = installed().find((x) => x.id === id) || installed()[0];
  if (!v) return false;
  log('discord', v.file, v.args.join(' '));
  const p = spawn(v.file, v.args, { detached: true, stdio: 'ignore' });
  p.on('error', (e) => log('discord', e.message));
  p.unref();
  return true;
});
