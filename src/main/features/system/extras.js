'use strict';
const { ipcMain } = require('electron');
const proc = require('../../core/proc');
const { psOut } = proc;
const native = require('../../platform/native');
const theme = require('../../dock/theme');

// Wi-Fi / Bluetooth (radios Windows, comme les réglages rapides)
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
  return psOut(`Set-ItemProperty '${THEME_KEY}' AppsUseLightTheme ${v}; Set-ItemProperty '${THEME_KEY}' SystemUsesLightTheme ${v}
Add-Type -Namespace W -Name U -MemberDefinition '[DllImport("user32.dll",CharSet=CharSet.Unicode)] public static extern System.IntPtr SendMessageTimeout(System.IntPtr h,uint m,System.UIntPtr w,string l,uint f,uint t,out System.UIntPtr r);'
$r=[UIntPtr]::Zero; [void][W.U]::SendMessageTimeout([IntPtr]0xffff,0x1A,[UIntPtr]::Zero,'ImmersiveColorSet',2,3000,[ref]$r)`, 15000);
  theme.readSysTheme(); // le dock en mode Auto suit tout de suite
});
ipcMain.handle('extra:top', async (_e, by) => {
  // deux relevés du temps CPU à 1 s d'intervalle, regroupés par application
  const s = await psOut(`$a=@{}; Get-Process | %{ $a[$_.Id]=$_.CPU }; Start-Sleep -Milliseconds 1000
$n=[Environment]::ProcessorCount; Get-Process | ?{ $_.Id -ne 0 -and $_.ProcessName -ne 'Idle' } | %{ $d=0; if($a.ContainsKey($_.Id) -and $_.CPU){ $d=($_.CPU-$a[$_.Id])/$n*100 }; [pscustomobject]@{n=$_.ProcessName;id=$_.Id;c=$d;m=$_.WorkingSet64;p=$_.Path;t=$_.Description} } | group n | %{ [pscustomobject]@{name=$_.Name;title=($_.Group|?{$_.t}|select -First 1).t;cpu=[math]::Round(($_.Group|measure c -Sum).Sum,1);mem=($_.Group|measure m -Sum).Sum;ids=@($_.Group.id);path=($_.Group|?{$_.p}|select -First 1).p} } | sort ${by === 'mem' ? 'mem,cpu' : 'cpu,mem'} -Descending | select -First 8 | ConvertTo-Json -Compress`, 15000);
  try { const j = JSON.parse(s.trim() || '[]'); return Array.isArray(j) ? j : [j]; } catch { return []; }
});
ipcMain.handle('extra:kill', (_e, ids) => {
  const list = (ids || []).map(Number).filter((n) => n > 4 && n !== process.pid);
  if (!list.length) return false;
  return proc.run('taskkill', ['/F', '/T', ...list.flatMap((i) => ['/PID', String(i)])]).then(() => true);
});
ipcMain.handle('extra:clipboard', () => native.call('combo', { a: 0x5b, b: 0x56 }));   // Win+V

const RADIO_PS = `Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null=[Windows.Devices.Radios.Radio,Windows.System.Devices,ContentType=WindowsRuntime]
$g=([System.WindowsRuntimeSystemExtensions].GetMethods()|?{$_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation\`1'})[0]
function A($o,$t){$k=$g.MakeGenericMethod($t).Invoke($null,@($o));$null=$k.Wait(5000);$k.Result}
$null=A ([Windows.Devices.Radios.Radio]::RequestAccessAsync()) ([Windows.Devices.Radios.RadioAccessStatus])
$rs=A ([Windows.Devices.Radios.Radio]::GetRadiosAsync()) ([System.Collections.Generic.IReadOnlyList[Windows.Devices.Radios.Radio]])`;
ipcMain.handle('radio:get', async () => {
  const s = await psOut(RADIO_PS + "\n$rs|%{ '{0}|{1}' -f $_.Kind,$_.State }", 12000);
  const out = {};
  // 'On' | 'Off' | 'Disabled' (interrupteur matériel, pilote)
  for (const l of s.split(/\r?\n/)) { const [k, st] = l.trim().split('|'); if (k && st) out[k.toLowerCase()] = st; }
  return out;
});
ipcMain.handle('radio:set', async (_e, { kind, on }) => {
  const k = kind === 'bluetooth' ? 'Bluetooth' : 'WiFi';
  // statut renvoyé par Windows : 'Allowed', ou la raison du refus (DeniedBySystem, DeniedByUser...)
  const s = await psOut(RADIO_PS + `\n$rs|?{$_.Kind -eq '${k}'}|%{ '{0}' -f (A ($_.SetStateAsync('${on ? 'On' : 'Off'}')) ([Windows.Devices.Radios.RadioAccessStatus])) }`, 12000);
  return s.trim().split(/\r?\n/)[0] || 'Unknown';
});
