'use strict';
// Apps au démarrage : classement des entrées lues par le helper (commande « startup ») et impact mesuré.
// Sans Electron : testé par scripts/smoke.js.
//  - protect : ce qu'AyBar ne propose pas de couper (hors mode expert) : AyBar, sécurité, anti-triche, Windows, pilotes,
//    briques de la session Linux ;
//  - impact : mémoire et temps processeur des processus de l'app en ce moment (niveau 0 = pas lancée).

const SECURITY = /defender|securityhealth|windows security|antimalware|avast|\bavg\b|avira|bitdefender|kaspersky|\beset\b|norton|gen digital|mcafee|malwarebytes|sophos|trend ?micro|f-secure|panda security|\bg data\b|webroot|comodo|emsisoft|zonealarm|crowdstrike|sentinel ?one/i;
const ANTICHEAT = /vanguard|easy ?anti ?cheat|battl?eye|faceit|anti-?cheat|\bvgc\b|\bvgtray\b/i;
const DRIVER = /realtek|nvidia|advanced micro devices|\bamd\b|\bintel\b|synaptics|\belan\b|elantech|\balps\b|conexant|dolby|\bdts\b|waves audio|maxxaudio|cirrus logic|broadcom|qualcomm|atheros|mediatek|creative tech|nahimic|a-volute|\bpilote\b|\bdriver\b|touchpad|bluetooth/i;
const SESSION = /gnome-keyring|polkit|at-spi|pipewire|pulseaudio|wireplumber|xdg-user-dirs|\bgsd-|settingsdaemon|\bibus\b|fcitx|im-launch|geoclue|spice-vdagent|snap-userd|xembed|gnome-shell|plasma|kwallet|xfce4-|xfsettingsd|lxqt-|lxpolkit|nm-applet|blueman|print-applet/i;

const LABEL = { aybar: 'AyBar', security: 'Sécurité', anticheat: 'Anti-triche', windows: 'Windows', driver: 'Pilote', session: 'Session' };
const WHY = {
  aybar: 'Se règle dans Réglages, Démarrer avec la session',
  security: 'Protège ton PC des virus',
  anticheat: 'Sans lui, tes jeux en ligne refusent de se lancer',
  windows: 'Fait partie de Windows',
  driver: 'Fait marcher ton matériel : son, écran, pavé tactile, Bluetooth',
  session: 'Fait marcher ta session : réseau, son, mots de passe',
};

const low = (s) => String(s || '').toLowerCase().replace(/\//g, '\\');
function protectOf(x, env) {
  const text = [x.id, x.name, x.company, x.desc, x.path, x.cmd].join(' ');
  if (/aybar/i.test(text) || (env.self && low(x.path) === low(env.self))) return 'aybar';
  if (SECURITY.test(text)) return 'security';
  if (ANTICHEAT.test(text)) return 'anticheat';
  if (DRIVER.test(text)) return 'driver';
  if (env.windir && low(x.path).startsWith(low(env.windir) + '\\')) return 'windows';
  if (x.source === 'service' && /microsoft/i.test(x.company)) return 'windows';
  if (x.source === 'xdg' && SESSION.test(text)) return 'session';
  return '';
}

// Dossier propre à l'app (C:\Program Files\Steam) : ses autres processus comptent aussi (steamwebhelper, Discord\app-1.0\Discord.exe
// lancé par Update.exe). Dossier partagé (Program Files, AppData, /usr/bin…) : seulement le même exécutable.
const SHARED = new Set(['program files', 'program files (x86)', 'common files', 'programdata', 'appdata', 'local', 'roaming', 'programs',
  'windows', 'system32', 'syswow64', 'users', 'home', 'usr', 'bin', 'sbin', 'lib', 'libexec', 'share', 'opt', 'temp', 'tmp']);
function ownDir(p, env) {
  const parts = low(p).split('\\').filter(Boolean);
  if (parts.length < 3) return '';
  const dir = low(p).slice(0, low(p).lastIndexOf('\\'));
  if (SHARED.has(parts[parts.length - 2]) || (env.windir && dir.startsWith(low(env.windir)))) return '';
  return dir + '\\';
}
function impactOf(x, procs, env) {
  const p = low(x.path), dir = p ? ownDir(x.path, env) : '';
  let mem = 0, cpu = 0, n = 0;
  if (p) for (const q of procs) {
    const qp = low(q.path);
    if (qp === p || (dir && qp.startsWith(dir))) { mem += q.mem || 0; cpu += q.cpu || 0; n++; }
  }
  const mb = mem / 1048576;
  const level = !n ? 0 : mb >= 150 || cpu >= 60 ? 3 : mb >= 40 || cpu >= 10 ? 2 : 1;
  return { level, mem, cpu: Math.round(cpu), n };
}

// r : réponse du helper { items, procs } ; env : { windir, self (exécutable d'AyBar) }
function build(r, env) {
  const procs = (r && r.procs) || [];
  const items = ((r && r.items) || []).map((x) => {
    const protect = protectOf(x, env);
    // identifiant technique (com.squirrel.Teams.Teams, GoogleUpdateTaskMachineUA{…}) : la description du fichier est plus parlante
    const title = /^[\w.{}-]+$/.test(x.name) && /[.{]/.test(x.name) && x.desc && !/^(update|setup)$/i.test(x.desc) ? x.desc : x.name;
    return { ...x, title, protect, label: LABEL[protect] || '', why: WHY[protect] || '', admin: x.scope === 'machine' && x.source !== 'xdg', impact: impactOf(x, procs, env) };
  });
  // les plus lourdes d'abord, puis par nom
  items.sort((a, b) => b.impact.level - a.impact.level || b.impact.mem - a.impact.mem || a.title.localeCompare(b.title, 'fr'));
  return { items, at: Date.now() };
}

module.exports = { build, protectOf, impactOf };
