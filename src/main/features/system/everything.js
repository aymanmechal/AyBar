'use strict';
// Everything (voidtools) : recherche instantanée dans tous les fichiers du PC, par l'Everything déjà lancé
// (requête IPC dans platform/system.ps1 : AySys.Everything). Rien n'est indexé par AyBar.
// Sert au widget Everything et au widget Recherche (qui y ajoute les apps du menu Démarrer).
const { ipcMain, shell, net } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');
const proc = require('../../core/proc');
const { startApps } = require('../apps/startapps');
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
// { busy } : Everything lancé mais occupé (il construit sa liste de fichiers juste après l'installation ou au démarrage)
ipcMain.handle('everything:search', async (_e, q, recent) => {
  let r;
  try { r = await native.sys.call('everything', { q: String(q || ''), recent: !!recent, max: 30 }, 4000); } catch { return { busy: true }; }
  if (!r) return { off: true, installed: !!installed() };
  if (r.exe) exe = r.exe;
  return { total: r.total, items: r.items };
});
// -startup : lancé en arrière-plan (icône près de l'horloge), sans ouvrir sa fenêtre
ipcMain.handle('everything:start', () => launch(['-startup']));
ipcMain.handle('everything:show', (_e, q) => launch(['-search', String(q || '')]));
// Recherche : Everything installé ou lancé (sinon le widget garde la recherche de Windows)
ipcMain.handle('everything:ready', async () => !!(exe || installed()) || !!(await native.sys.call('everything', { q: '', recent: false, max: 1 }, 1500).catch(() => true)));
ipcMain.handle('search:apps', () => startApps());

// Installer en un clic : installeur officiel (dernière 1.4 x64 de la page des téléchargements), signature voidtools
// vérifiée, puis installé en silencieux avec son service (une seule demande d'autorisation de Windows) et lancé.
// Le service lui évite de redemander l'autorisation à chaque démarrage.
const SITE = 'https://www.voidtools.com/';
let installing = null;
async function install() {
  const get = async (u) => { const r = await net.fetch(u); if (!r.ok) throw new Error('voidtools.com : erreur ' + r.status); return r; };
  let file;
  try { file = (/href="\/(Everything-[\d.]+\.x64-Setup\.exe)"/.exec(await (await get(SITE + 'downloads/')).text()) || [])[1]; } catch (e) { log('everything', e.message); return 'réseau'; }
  if (!file) return 'introuvable';
  const dest = path.join(os.tmpdir(), file);
  try { await fs.promises.writeFile(dest, Buffer.from(await (await get(SITE + file)).arrayBuffer())); } catch (e) { log('everything', e.message); return 'réseau'; }
  const q = (s) => s.replace(/'/g, "''");
  const target = path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Everything', 'Everything.exe');
  const admin = `Start-Process -FilePath '${q(dest)}' -ArgumentList '/S' -Wait; Start-Process -FilePath '${q(target)}' -ArgumentList '-install-service' -Wait`;
  const out = await proc.psOut(`$s = Get-AuthenticodeSignature -LiteralPath '${q(dest)}'
if ($s.Status -ne 'Valid' -or $s.SignerCertificate.Subject -notmatch '^CN=voidtools PTY LTD,') { "$($s.Status) : $($s.StatusMessage) ; $($s.SignerCertificate.Subject)"; 'signature'; exit }
try { Start-Process powershell -Verb RunAs -WindowStyle Hidden -Wait -ArgumentList '-NoProfile','-WindowStyle','Hidden','-EncodedCommand','${Buffer.from(admin, 'utf16le').toString('base64')}' } catch { 'refus'; exit }
'fin'`, 5 * 60e3);
  fs.promises.rm(dest, { force: true }).catch(() => {});
  const r = out.trim().split(/\s+/).pop();
  if (r === 'signature' || r === 'refus') { log('everything', 'installation :', r, file, out.trim().split(/\r?\n/)[0].slice(0, 300)); return r; }
  if (!fs.existsSync(target)) return 'échec';
  exe = target;
  launch(['-startup']);
  log('everything', 'installé par AyBar :', file);
  return 'ok';
}
// 'ok', 'refus' (autorisation de Windows refusée), 'signature', 'réseau', 'introuvable' ou 'échec'
ipcMain.handle('everything:install', () => (installing ||= install().finally(() => { installing = null; })));
ipcMain.handle('everything:reveal', (_e, p) => { if (p && fs.existsSync(p)) shell.showItemInFolder(p); });
