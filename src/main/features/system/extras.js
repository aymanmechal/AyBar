'use strict';
const { ipcMain } = require('electron');
const proc = require('../../core/proc');
const native = require('../../platform/native');
const theme = require('../../dock/theme');

// ---------- Petits widgets : corbeille, thème, processus ----------
// Corbeille : appel direct au shell (SHQueryRecycleBin), sans PowerShell. Une erreur remonte au rendu (pas de « Vide » trompeur).
ipcMain.handle('extra:recycle', () => native.sys.call('recycle', {}, 8000));
ipcMain.handle('extra:recycleEmpty', () => native.sys.call('recycle-empty', {}, 120000));
const THEME_KEY = 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize';
// Même valeur que le mode Auto du dock (SystemUsesLightTheme) : tuile, barre et dock sont toujours d'accord
ipcMain.handle('extra:theme', async () => {
  const { out } = await proc.run('reg', ['query', THEME_KEY.replace('HKCU:', 'HKCU'), '/v', 'SystemUsesLightTheme'], 8000);
  return { light: /0x1\b/.test(out || '') };
});
ipcMain.handle('extra:setTheme', async (_e, light) => {
  const v = light ? 1 : 0;
  // Explorer ne relit le thème qu'après WM_SETTINGCHANGE « ImmersiveColorSet »
  await proc.psOut(`Set-ItemProperty '${THEME_KEY}' AppsUseLightTheme ${v}; Set-ItemProperty '${THEME_KEY}' SystemUsesLightTheme ${v}
Add-Type -Namespace W -Name U -MemberDefinition '[DllImport("user32.dll",CharSet=CharSet.Unicode)] public static extern System.IntPtr SendMessageTimeout(System.IntPtr h,uint m,System.UIntPtr w,string l,uint f,uint t,out System.UIntPtr r);'
$r=[UIntPtr]::Zero; [void][W.U]::SendMessageTimeout([IntPtr]0xffff,0x1A,[UIntPtr]::Zero,'ImmersiveColorSet',2,3000,[ref]$r)`, 15000);
  theme.readSysTheme(); // le dock en mode Auto suit tout de suite
});
// Relevé fait par l'hôte système (temps processeur depuis l'appel précédent, regroupé par application)
ipcMain.handle('extra:top', (_e, by) => native.sys.call('top-procs', { by: ['mem', 'gpu'].includes(by) ? by : 'cpu' }, 10000));
ipcMain.handle('extra:kill', (_e, ids) => {
  const list = (ids || []).map(Number).filter((n) => n > 4 && n !== process.pid);
  if (!list.length) return false;
  if (process.platform !== 'win32') { for (const i of list) { try { process.kill(i, 'SIGKILL'); } catch {} } return true; }
  return proc.run('taskkill', ['/F', '/T', ...list.flatMap((i) => ['/PID', String(i)])]).then(() => true);
});
ipcMain.handle('extra:clipboard', () => native.call('combo', { a: 0x5b, b: 0x56 }));   // Win+V
