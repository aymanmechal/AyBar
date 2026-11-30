'use strict';
// Radios Wi-Fi et Bluetooth de Windows (comme les réglages rapides) : état et bascule, par PowerShell (WinRT).
const { ipcMain } = require('electron');
const { psOut } = require('../../core/proc');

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
