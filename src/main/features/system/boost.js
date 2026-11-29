'use strict';
// Boost : plus de ressources pour les jeux et les apps lourdes, sans droits administrateur et toujours réversible.
//  - plan d'alimentation « Performances élevées » ;
//  - mode Jeu de Windows activé ;
//  - apps de fond choisies dans les Réglages (config.boostKill) fermées, relancées à l'arrêt du boost.
// Ce qui va être changé est noté dans boost-state.json (dossier de l'app) AVANT de le changer : après un plantage,
// le lancement suivant remet tout en place. Le mode Jeu (core/modes.js) active `config.boost`.
const fs = require('fs');
const path = require('path');
const { app, ipcMain } = require('electron');
const cfg = require('../../core/config');
const { config } = cfg;
const { log } = require('../../core/log');
const { run, psOut } = require('../../core/proc');
const native = require('../../platform/native');
const dock = require('../../dock/windows');

const HIGH = '8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c';   // plan « Performances élevées » de Windows
const ULTIMATE = 'e9a42b02-d5df-448d-aa00-03f14749eb61'; // « Performances optimales » : déjà au maximum, on n'y touche pas
const GAMEBAR = 'HKCU\\Software\\Microsoft\\GameBar';
const GUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
const stateFile = () => path.join(app.getPath('userData'), 'boost-state.json');
const psq = (s) => `'${String(s).replace(/'/g, "''")}'`;   // texte entre apostrophes pour PowerShell
const asList = (s) => { try { const j = JSON.parse(s.trim() || '[]'); return Array.isArray(j) ? j : [j]; } catch { return []; } };

let active = false;
let queue = Promise.resolve();   // activations et arrêts l'un après l'autre
const readState = () => { try { return JSON.parse(fs.readFileSync(stateFile(), 'utf8')); } catch { return null; } };
const writeState = (st) => { try { fs.writeFileSync(stateFile(), JSON.stringify(st)); } catch (e) { log('boost', e.message); } };
const setActive = (v) => { active = v; dock.send('boost', v); };

async function apply() {
  if (active) return;
  if (!native.Native.windows) { log('boost : activé (hors Windows, rien de changé)'); return setActive(true); }
  const st = {};
  writeState(st);
  // 1. Plan d'alimentation (masqué sur certains PC : on en crée une copie, supprimée à l'arrêt)
  const act = (await run('powercfg', ['/getactivescheme'])).out || '';
  const prev = (GUID.exec(act) || [])[0];
  // plan déjà orienté performances (Windows ou constructeur) : laissé tel quel
  const perfAlready = !prev || [HIGH, ULTIMATE].includes(prev.toLowerCase()) || /perf|élevées|optimal|ultimate|turbo|gaming|jeu/i.test(act.replace(GUID, ''));
  if (config.boostPower !== false && !perfAlready) {
    st.scheme = prev; writeState(st);
    if (!(await run('powercfg', ['/setactive', HIGH])).ok) {
      const dup = (GUID.exec((await run('powercfg', ['-duplicatescheme', HIGH])).out) || [])[0];
      if (dup) { st.created = dup; writeState(st); }
      if (!dup || !(await run('powercfg', ['/setactive', dup])).ok) log('boost : plan Performances élevées indisponible');
    }
  }
  // 2. Mode Jeu de Windows (valeur absente = activé)
  if (config.boostGameMode !== false && /0x0\b/.test((await run('reg', ['query', GAMEBAR, '/v', 'AutoGameModeEnabled'])).out)) {
    st.gameMode = 0; writeState(st);
    await run('reg', ['add', GAMEBAR, '/v', 'AutoGameModeEnabled', '/t', 'REG_DWORD', '/d', '1', '/f']);
  }
  // 3. Apps de fond : on retient chemin et arguments du processus de départ de chaque app, puis on les ferme
  const names = (config.boostApps === false ? [] : config.boostKill || []).filter((n) => /^[\w .()-]+\.exe$/i.test(n));
  if (names.length) {
    const j = asList(await psOut(`$n=@(${names.map(psq).join(',')})
$p=@(Get-CimInstance Win32_Process | ?{ $n -contains $_.Name })
$ids=@($p | %{ $_.ProcessId })
$apps=@($p | ?{ $ids -notcontains $_.ParentProcessId -and $_.ExecutablePath } | %{ [pscustomobject]@{ path=$_.ExecutablePath; args=([string]$_.CommandLine -replace '^\\s*("[^"]*"|\\S+)\\s*','') } })
[pscustomobject]@{ ids=$ids; apps=$apps } | ConvertTo-Json -Compress -Depth 3`, 20000))[0] || {};
    const ids = (j.ids || []).map(Number).filter((n) => n > 4 && n !== process.pid);
    if (ids.length) {
      st.apps = j.apps || []; writeState(st);
      await run('taskkill', ['/F', ...ids.flatMap((i) => ['/PID', String(i)])]);
    }
  }
  log('boost : activé', st);
  setActive(true);
}

async function restore() {
  const st = readState();
  if (!st && !active) return;
  if (st && native.Native.windows) {
    if (st.scheme) await run('powercfg', ['/setactive', st.scheme]);
    if (st.created) await run('powercfg', ['/delete', st.created]);
    if (st.gameMode === 0) await run('reg', ['add', GAMEBAR, '/v', 'AutoGameModeEnabled', '/t', 'REG_DWORD', '/d', '0', '/f']);
    // relancées réduites, avec leurs arguments d'origine (ex. OneDrive /background)
    if (st.apps && st.apps.length) {
      await psOut(st.apps.map((a) => `Start-Process -FilePath ${psq(a.path)}${a.args ? ' -ArgumentList ' + psq(a.args) : ''} -WindowStyle Minimized -ErrorAction SilentlyContinue`).join('\n'), 20000);
    }
  }
  try { fs.unlinkSync(stateFile()); } catch {}
  log('boost : arrêté', st || '');
  setActive(false);
}

const chain = (fn) => (queue = queue.then(fn).catch((e) => log('boost', e)));
const on = () => chain(apply);
const off = () => chain(restore);
// Au lancement : état d'un boost interrompu (plantage, PC éteint) remis en place, puis boost si le réglage le demande
const init = () => chain(async () => { if (readState()) await restore(); if (config.boost) await apply(); });

// Apps de fond lourdes : sans fenêtre, hors Windows, services, antivirus et AyBar ; une app qui a une fenêtre n'y est pas
async function suggestions() {
  if (!native.Native.windows) return [];
  const self = path.dirname(process.execPath);
  return asList(await psOut(`$skip=@('MsMpEng','NisSrv','SecurityHealthService','SecurityHealthSystray','explorer','dwm','electron','AyBar','msedgewebview2','powershell','conhost')
$svc=@{}; Get-CimInstance Win32_Service -Filter "State='Running'" | %{ $svc[[int]$_.ProcessId]=1 }
$all=@(Get-Process); $win=@{}
$all | ?{ $_.MainWindowHandle -ne 0 } | %{ $win[$_.ProcessName]=1 }
$all | ?{ $_.MainWindowHandle -eq 0 -and $_.Path -and $_.SessionId -ne 0 -and -not $svc.ContainsKey($_.Id) -and -not $win.ContainsKey($_.ProcessName) -and $skip -notcontains $_.ProcessName -and $_.ProcessName -notlike 'aybar*' -and $_.Path -notlike "$env:windir\\*" -and $_.Path -notlike '*\\Windows Defender\\*' -and $_.Path -notlike ${psq(self + '\\*')} } |
  group ProcessName | %{ [pscustomobject]@{ name=$_.Name + '.exe'; path=$_.Group[0].Path; mem=[math]::Round(($_.Group | measure WorkingSet64 -Sum).Sum / 1MB) } } |
  sort mem -Descending | select -First 12 | ConvertTo-Json -Compress`, 20000));
}

ipcMain.handle('boost:state', () => active);
ipcMain.handle('boost:set', (_e, v) => { cfg.update({ boost: !!v }); return queue.then(() => active); });
ipcMain.handle('boost:suggest', () => suggestions());
cfg.events.on('change', (p, prev) => { if ('boost' in p && !!p.boost !== !!prev.boost) (p.boost ? on : off)(); });

Object.assign(module.exports, { on, off, init, suggestions });
