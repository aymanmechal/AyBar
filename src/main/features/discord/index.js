'use strict';
// Discord : savoir s'il est installé et le lancer. La pastille vient de son bouton de la barre Windows (badge.js), le son du
// mélangeur (widgets/discord.js) ; le vocal, de la connexion officielle choisie par l'utilisateur (voice.js).
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { ipcMain } = require('electron');
const { log } = require('../../core/log');
require('./voice');
require('./solo');

const VARIANTS = [['stable', 'Discord'], ['ptb', 'DiscordPTB'], ['canary', 'DiscordCanary']];

// Versions installées, dans l'ordre où on les lance. Windows : Discord Phoenix d'abord (l'app native de Discord, installée
// exprès), par Sunbird s'il est là (son lanceur, celui du démarrage de Windows) ; puis la stable, PTB et Canary ne servant
// que si elles sont seules (jamais montrées à l'utilisateur). Chaque version classique a son Update.exe dans
// %LOCALAPPDATA% (il lance la dernière app-x.y.z installée). Linux : commande dans le PATH (paquet, snap) ou flatpak.
function installed() {
  const out = [];
  if (process.platform === 'win32') {
    const local = process.env.LOCALAPPDATA || '';
    const phoenix = [path.join(local, 'Sunbird', 'sunbird.exe'), path.join(local, 'DiscordPhoenix', 'app', 'Discord.exe')].find((f) => fs.existsSync(f));
    if (phoenix) out.push({ file: phoenix, args: [] });
  }
  for (const [id, dir] of VARIANTS) {
    if (process.platform === 'win32') {
      const up = path.join(process.env.LOCALAPPDATA || '', dir, 'Update.exe');
      if (fs.existsSync(up)) out.push({ file: up, args: ['--processStart', dir + '.exe'] });
      continue;
    }
    const bin = id === 'stable' ? 'discord' : 'discord-' + id;
    const inPath = (process.env.PATH || '').split(':').find((d) => { try { fs.accessSync(path.join(d, bin), fs.constants.X_OK); return true; } catch { return false; } });
    if (inPath) { out.push({ file: path.join(inPath, bin), args: [] }); continue; }
    const fp = 'com.discordapp.' + dir;
    if ([path.join(os.homedir(), '.local/share/flatpak/app', fp), path.join('/var/lib/flatpak/app', fp)].some((p) => fs.existsSync(p))) out.push({ file: 'flatpak', args: ['run', fp] });
  }
  return out;
}

ipcMain.handle('discord:info', () => installed().length > 0);
// Lancé seulement si Discord ne tourne pas : réduit dans la zone de notification, le widget clique sur son icône
ipcMain.handle('discord:open', () => {
  const v = installed()[0];
  if (!v) return false;
  log('discord', v.file, v.args.join(' '));
  const p = spawn(v.file, v.args, { detached: true, stdio: 'ignore' });
  p.on('error', (e) => log('discord', e.message));
  p.unref();
  return true;
});
