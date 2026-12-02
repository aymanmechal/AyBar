// Compile l'hôte natif (aybar-native.exe) avec le compilateur C# fourni avec Windows (.NET Framework 4, présent
// sur tout Windows 10/11) : pas d'outil à installer, pas de module natif. Résultat mis en cache dans
// %APPDATA%\aybar\bin, recompilé seulement si le code change. En cas d'échec, AyBar reste sur PowerShell.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFile } = require('child_process');

const HERE = __dirname.replace('app.asar', 'app.asar.unpacked');
const read = (f) => { try { return fs.readFileSync(path.join(HERE, f), 'utf8'); } catch { return fs.readFileSync(path.join(__dirname, f), 'utf8'); } };
// code C# placé entre $src = @" et "@ dans les scripts PowerShell
const csOf = (ps1) => { const m = /\$src = @"\r?\n([\s\S]*?)\r?\n"@/.exec(read(ps1)); if (!m) throw new Error('C# introuvable dans ' + ps1); return m[1]; };

function compiler() {
  const win = process.env.WINDIR || 'C:\\Windows';
  for (const fw of ['Framework64', 'Framework']) {
    const dir = path.join(win, 'Microsoft.NET', fw, 'v4.0.30319');
    if (fs.existsSync(path.join(dir, 'csc.exe'))) return dir;
  }
  return null;
}

function run(exe, args, cwd) {
  return new Promise((resolve) => execFile(exe, args, { cwd, windowsHide: true, timeout: 60000 }, (err, out) => resolve({ ok: !err, out: String(out || '') })));
}

async function buildNative(outDir, log = () => {}) {
  try {
    const fw = compiler();
    if (!fw) { log('hôte natif : compilateur C# absent, PowerShell utilisé'); return null; }
    const files = { 'helper.cs': csOf('helper.ps1'), 'system.cs': csOf('system.ps1'), 'host.cs': read(path.join('native', 'host.cs')) };
    const hash = crypto.createHash('sha1').update(Object.values(files).join('\0')).digest('hex').slice(0, 10);
    const exe = path.join(outDir, `aybar-native-${hash}.exe`);
    if (fs.existsSync(exe)) return exe;

    fs.mkdirSync(outDir, { recursive: true });
    const src = path.join(outDir, 'src');
    fs.mkdirSync(src, { recursive: true });
    for (const [n, c] of Object.entries(files)) fs.writeFileSync(path.join(src, n), c);
    const tmp = exe + '.tmp';
    const base = ['/nologo', '/target:exe', '/optimize+', '/platform:anycpu', '/warn:0', `/out:${tmp}`,
      '/r:System.Drawing.dll', '/r:System.Web.Extensions.dll', '/r:System.Core.dll', '/r:System.Management.dll',
      // UI Automation (bouton de lecture de Spotify) : assemblys WPF du .NET Framework
      `/r:${path.join(fw, 'WPF', 'UIAutomationClient.dll')}`, `/r:${path.join(fw, 'WPF', 'UIAutomationTypes.dll')}`];
    // média en cours et Bluetooth (WinRT) : références Windows ; sans elles, version sans média ni Bluetooth
    const sys32 = path.join(process.env.WINDIR || 'C:\\Windows', 'System32', 'WinMetadata');
    const winrt = [path.join(fw, 'System.Runtime.dll'),
      path.join(sys32, 'Windows.Foundation.winmd'), path.join(sys32, 'Windows.Media.winmd'), path.join(sys32, 'Windows.Storage.winmd'), path.join(sys32, 'Windows.Devices.winmd')];
    // événements WinRT (DeviceWatcher de la recherche Bluetooth) : abonnement via WindowsRuntimeMarshal
    const marshal = path.join(fw, 'System.Runtime.InteropServices.WindowsRuntime.dll');
    if (fs.existsSync(marshal)) winrt.push(marshal);
    const csc = path.join(fw, 'csc.exe');
    const inputs = Object.keys(files).map((n) => path.join(src, n));
    let r = { ok: false, out: '' };
    if (winrt.every((f) => fs.existsSync(f))) r = await run(csc, [...base, ...winrt.map((f) => `/r:${f}`), ...inputs], src);
    if (!r.ok) {
      if (r.out) log('hôte natif : média indisponible', r.out.split('\n').filter((l) => /error/i.test(l)).slice(0, 3).join(' | '));
      r = await run(csc, [...base, '/define:NOMEDIA', ...inputs], src);
    }
    if (!r.ok) { log('hôte natif : compilation impossible', r.out.split('\n').filter((l) => /error/i.test(l)).slice(0, 5).join(' | ')); return null; }
    fs.renameSync(tmp, exe);
    // anciennes versions
    for (const f of fs.readdirSync(outDir)) if (/^aybar-native-.*\.exe$/.test(f) && path.join(outDir, f) !== exe) { try { fs.unlinkSync(path.join(outDir, f)); } catch {} }
    log('hôte natif compilé', path.basename(exe));
    return exe;
  } catch (e) { log('hôte natif', e.message); return null; }
}

module.exports = { buildNative };
