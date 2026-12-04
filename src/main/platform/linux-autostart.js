'use strict';
// Démarrage sous Linux (helper système) : fichiers .desktop des dossiers autostart XDG (utilisateur et machine).
// Désactiver = copie utilisateur avec Hidden=true (réversible) ; processus lisibles pour l'impact mesuré.
const fs = require('fs');
const os = require('os');
const path = require('path');

const readDir = (p) => { try { return fs.readdirSync(p); } catch { return []; } };
const readText = (p) => { try { return fs.readFileSync(p, 'utf8').trim(); } catch { return ''; } };
const exeOf = (pid) => { try { return pid ? fs.readlinkSync(`/proc/${pid}/exe`) : ''; } catch { return ''; } };
const AUTO_USER = path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config'), 'autostart');
const autoDirs = () => (process.env.XDG_CONFIG_DIRS || '/etc/xdg').split(':').filter(Boolean).map((d) => path.join(d, 'autostart'));
function desktopKeys(t) {
  const o = {}; let main = false;
  for (const l of t.split('\n')) if (l.startsWith('[')) main = l.trim() === '[Desktop Entry]'; else if (main && /^[\w-]+\s*=/.test(l)) {
    const k = l.split('=')[0].trim();
    if (!(k in o)) o[k] = l.slice(l.indexOf('=') + 1).trim();
  }
  return o;
}
// exécutable lancé par Exec (« env VAR=x prog », nom cherché dans le PATH), chemin réel comme /proc/<pid>/exe
function execPath(exec) {
  const t = (exec.match(/"[^"]*"|\S+/g) || []).map((s) => s.replace(/^"|"$/g, ''));
  let i = t[0] === 'env' ? 1 : 0;
  while (i && t[i] && /^(-\S+|\w+=)/.test(t[i])) i++;
  const p = t[i] || '', full = !p || p.includes('/') ? p : (process.env.PATH || '').split(':').map((d) => path.join(d, p)).find((x) => { try { fs.accessSync(x, fs.constants.X_OK); return true; } catch { return false; } }) || p;
  try { return fs.realpathSync(full); } catch { return full; }
}
function autostart() {
  const files = new Map();
  for (const d of autoDirs().reverse()) for (const f of readDir(d)) if (f.endsWith('.desktop')) files.set(f, { sys: path.join(d, f) });
  for (const f of readDir(AUTO_USER)) if (f.endsWith('.desktop')) files.set(f, { ...files.get(f), user: path.join(AUTO_USER, f) });
  return [...files].map(([f, w]) => [f, w, desktopKeys(readText(w.user || w.sys))]).filter(([, , k]) => k.Exec).map(([f, w, k]) => ({
    id: 'xdg:' + f, name: k.Name || f.slice(0, -8), cmd: k.Exec, path: execPath(k.Exec), source: 'xdg', scope: w.sys ? 'machine' : 'user',
    on: k.Hidden !== 'true' && k['X-GNOME-Autostart-enabled'] !== 'false', company: '', desc: k.Comment || '' }));
}
function autostartSet(id, on) {
  const f = String(id).replace(/^xdg:/, ''), user = path.join(AUTO_USER, f);
  if (!/^[^/]+\.desktop$/.test(f)) throw new Error('Entrée inconnue : ' + id);
  let t = readText(user), extra = [];
  if (t && on && /^X-AyBar-Copy=true$/m.test(t)) return fs.rmSync(user, { force: true });
  if (!t) {
    const sys = autoDirs().map((d) => path.join(d, f)).find((p) => fs.existsSync(p));
    if (!sys) throw new Error('Entrée introuvable : ' + f);
    if (on) return;
    t = readText(sys); extra = ['X-AyBar-Copy=true'];
  }
  const lines = t.split('\n').filter((l) => !/^(Hidden|X-GNOME-Autostart-enabled)\s*=/.test(l));
  lines.splice(lines.findIndex((l) => l.trim() === '[Desktop Entry]') + 1, 0, ...(on ? [] : ['Hidden=true']), ...extra);
  fs.mkdirSync(AUTO_USER, { recursive: true });
  fs.writeFileSync(user, lines.join('\n') + '\n');
}
const procUsage = () => readDir('/proc').filter((p) => /^\d+$/.test(p)).map((p) => {
  const exe = exeOf(p), st = readText(`/proc/${p}/stat`), f = st.slice(st.lastIndexOf(')') + 2).split(' ');
  return exe && { path: exe, mem: (+f[21] || 0) * 4096, cpu: (+f[11] + +f[12]) / 100 }; // processus lisibles : ceux de l'utilisateur
}).filter(Boolean);

module.exports = { autostart, autostartSet, procUsage };
