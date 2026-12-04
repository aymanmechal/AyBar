'use strict';
// Helper Linux réel : même protocole que fake-helper.js (une ligne JSON par requête / réponse sur stdin / stdout),
// mais avec les commandes du système quand elles sont installées (xprop, wmctrl, xdotool, xrandr, pactl, busctl,
// df, gio, setxkbmap). Commande absente ou en échec : valeur vide (liste vide, null), jamais de donnée inventée.
// Fenêtres : X11 (normes EWMH, _NET_CLIENT_LIST). Sous Wayland, seules les fenêtres XWayland sont visibles.
// Lancé par native.js avec le Node d'Electron (ELECTRON_RUN_AS_NODE=1) : `linux-helper.js helper|system`.
// Processus à part : attendre une commande ici ne bloque jamais l'interface.
const readline = require('readline');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');

const mode = process.argv[2] === 'system' ? 'system' : 'helper';
const out = (o) => process.stdout.write(JSON.stringify(o) + '\n');
// sorties en anglais (analysables) mais textes en UTF-8 (titres accentués)
const ENV = { ...process.env, LC_ALL: 'C.UTF-8' };

// Sortie texte de la commande, ou null (absente, en échec, trop lente)
const run = (file, args, timeout = 4000) => new Promise((resolve) => {
  execFile(file, args, { env: ENV, timeout, maxBuffer: 8 * 1024 * 1024, encoding: 'utf8' }, (err, stdout) => resolve(err ? null : stdout));
});
const hasCache = new Map();
const has = (cmd) => {
  if (!hasCache.has(cmd)) hasCache.set(cmd, (process.env.PATH || '').split(':').some((d) => { try { fs.accessSync(path.join(d, cmd), fs.constants.X_OK); return true; } catch { return false; } }));
  return hasCache.get(cmd);
};
const readText = (p) => { try { return fs.readFileSync(p, 'utf8').trim(); } catch { return ''; } };
const readDir = (p) => { try { return fs.readdirSync(p); } catch { return []; } };
const exeOf = (pid) => { try { return pid ? fs.readlinkSync(`/proc/${pid}/exe`) : ''; } catch { return ''; } };

// ---------- X11 ----------
const X = !!process.env.DISPLAY && has('xprop');
const hex = (id) => '0x' + Number(id).toString(16);
// Propriétés d'une fenêtre (ou de la racine) : { NOM: valeur brute }
async function props(id, names) {
  const s = await run('xprop', [...(id === 'root' ? ['-root'] : ['-id', hex(id)]), ...names], 2000);
  const p = {};
  for (const l of (s || '').split('\n')) { const m = /^(\w+)\([^)]*\)\s*[=:]\s*(.*)$/.exec(l); if (m) p[m[1]] = m[2]; }
  return p;
}
// « window id # 0x1e00003, 0x2200003 » (type WINDOW) ou « 31457283, … » (CARDINAL)
const ids = (v) => (String(v || '').split('#').pop().match(/0x[0-9a-f]+|\d+/gi) || []).map(Number);
const strs = (v) => [...String(v || '').matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((m) => m[1].replace(/\\(["\\])/g, '$1'));
const nums = (v) => String(v || '').split(',').map((x) => Number(x.trim())).filter((n) => Number.isFinite(n));

// Écrans (pixels X) ; relus toutes les 5 s. « * » dans `xrandr --listmonitors` : écran principal (sinon le premier)
let monCache = { at: 0, list: [] };
async function monitors() {
  if (Date.now() - monCache.at < 5000) return monCache.list;
  const s = await run('xrandr', ['--listmonitors'], 2000);
  const list = [...(s || '').matchAll(/\+(\*?)\S+ (\d+)\/\d+x(\d+)\/\d+\+(-?\d+)\+(-?\d+)/g)].map((m) => ({ primary: !!m[1], w: +m[2], h: +m[3], x: +m[4], y: +m[5] }));
  monCache = { at: Date.now(), list };
  return list;
}
const monKey = (m) => (m ? m.x + ',' + m.y : '0,0');
const primaryKey = async () => { const l = await monitors(); return monKey(l.find((m) => m.primary) || l[0]); };
async function monOf(id, mons) {
  if (mons.length <= 1) return monKey(mons[0]);
  const s = (await run('xwininfo', ['-id', hex(id)], 2000)) || '';
  const g = (k) => Number((new RegExp(k + ':\\s*(-?\\d+)').exec(s) || [])[1]) || 0;
  const cx = g('Absolute upper-left X') + g('Width') / 2, cy = g('Absolute upper-left Y') + g('Height') / 2;
  return monKey(mons.find((m) => cx >= m.x && cx < m.x + m.w && cy >= m.y && cy < m.y + m.h) || mons[0]);
}

// Fenêtres de la barre : relevé partagé par les commandes appelées en rafale (fenêtres, maximisées, plein écran)
let snap = null;
function clients() {
  if (snap && Date.now() - snap.at < 300) return snap.job;
  const job = (async () => {
    if (!X) return [];
    const root = await props('root', ['_NET_CLIENT_LIST', '_NET_ACTIVE_WINDOW']);
    const active = ids(root._NET_ACTIVE_WINDOW)[0] || 0;
    const mons = await monitors();
    const all = await Promise.all(ids(root._NET_CLIENT_LIST).map(async (id) => {
      const p = await props(id, ['_NET_WM_NAME', 'WM_NAME', 'WM_CLASS', '_NET_WM_PID', '_NET_WM_STATE', '_NET_WM_WINDOW_TYPE']);
      const state = p._NET_WM_STATE || '', type = p._NET_WM_WINDOW_TYPE || '';
      if (/SKIP_TASKBAR/.test(state) || (type && !/_NORMAL\b/.test(type))) return null;
      const pid = Number(p._NET_WM_PID) || 0;
      return {
        hwnd: id, pid, mon: await monOf(id, mons), title: strs(p._NET_WM_NAME)[0] ?? strs(p.WM_NAME)[0] ?? '',
        cls: strs(p.WM_CLASS).pop() || '', path: exeOf(pid), aumid: '',
        minimized: /_HIDDEN\b/.test(state), maximized: /MAXIMIZED_VERT/.test(state) && /MAXIMIZED_HORZ/.test(state),
        full: /_FULLSCREEN\b/.test(state), isActive: id === active,
      };
    }));
    return all.filter(Boolean);
  })();
  snap = { at: Date.now(), job };
  return job;
}
const visible = async (a) => (await clients()).filter((w) => w.pid !== Number(a.excludePid || 0) && !w.minimized);
const find = async (h) => (await clients()).find((w) => w.hwnd === Number(h));
const changed = () => { snap = null; };

async function activate(id) {
  if (has('wmctrl')) await run('wmctrl', ['-i', '-a', hex(id)]);
  else if (has('xdotool')) await run('xdotool', ['windowactivate', String(id)]);
  changed();
}
async function minimize(id) {
  if (has('xdotool')) await run('xdotool', ['windowminimize', String(id)]);
  changed();
}
// Codes de touches Windows (VK) envoyés par le dock -> noms xdotool
const KEYS = {
  0x5b: 'super', 0x09: 'Tab', 0x11: 'ctrl', 0x10: 'shift', 0x12: 'alt', 0xa5: 'ISO_Level3_Shift', 0x20: 'space', 0x0d: 'Return', 0x1b: 'Escape',
  0x08: 'BackSpace', 0x2e: 'Delete', 0x2d: 'Insert', 0x24: 'Home', 0x23: 'End', 0x21: 'Prior', 0x22: 'Next', 0x25: 'Left', 0x26: 'Up',
  0x27: 'Right', 0x28: 'Down', 0x2c: 'Print', 0x13: 'Pause', 0xb3: 'XF86AudioPlay', 0xb0: 'XF86AudioNext', 0xb1: 'XF86AudioPrev',
  0xaf: 'XF86AudioRaiseVolume', 0xae: 'XF86AudioLowerVolume', 0xad: 'XF86AudioMute',
};
const keyName = (vk) => KEYS[vk] || (vk >= 0x41 && vk <= 0x5a ? String.fromCharCode(vk).toLowerCase()
  : vk >= 0x30 && vk <= 0x39 ? String.fromCharCode(vk) : vk >= 0x70 && vk <= 0x87 ? 'F' + (vk - 0x6f) : vk >= 0x60 && vk <= 0x69 ? 'KP_' + (vk - 0x60) : null);
async function press(...vks) {
  const k = vks.map(keyName);
  if (!has('xdotool') || k.some((x) => !x)) return null;
  await run('xdotool', ['key', k.join('+')]);
  return null;
}

// Espace réservé du dock : _NET_WM_STRUT_PARTIAL (bord haut ou bas), en pixels de l'écran X
async function rootSize() {
  const s = (await run('xwininfo', ['-root'], 2000)) || '';
  return { w: Number((/Width:\s*(\d+)/.exec(s) || [])[1]) || 0, h: Number((/Height:\s*(\d+)/.exec(s) || [])[1]) || 0 };
}
async function strut(a) {
  const { h } = await rootSize();
  if (!h) return null;
  const top = Number(a.edge) === 1;
  const s = [0, 0, top ? a.b : 0, top ? 0 : h - a.t, 0, 0, 0, 0, top ? a.l : 0, top ? a.r - 1 : 0, top ? 0 : a.l, top ? 0 : a.r - 1];
  const set = (name, v) => run('xprop', ['-id', hex(a.hwnd), '-f', name, '32c', '-set', name, v.join(',')]);
  if ((await set('_NET_WM_STRUT_PARTIAL', s)) == null) return null;
  await set('_NET_WM_STRUT', s.slice(0, 4));
  return [a.l, a.t, a.r, a.b];
}

// ---------- Icônes des apps : fichier .desktop dont la commande ou le nom correspond, puis thème hicolor ----------
let desktopIdx = null;
function desktopIndex() {
  if (desktopIdx) return desktopIdx;
  desktopIdx = new Map();
  const data = process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share');
  const dirs = [data, ...(process.env.XDG_DATA_DIRS || '/usr/local/share:/usr/share').split(':'), '/var/lib/flatpak/exports/share', '/var/lib/snapd/desktop']
    .map((d) => path.join(d, 'applications'));
  for (const d of dirs) {
    for (const f of readDir(d).filter((x) => x.endsWith('.desktop'))) {
      const t = readText(path.join(d, f));
      const g = (k) => ((new RegExp('^' + k + '=(.*)$', 'm').exec(t) || [])[1] || '').trim();
      const icon = g('Icon');
      if (!icon) continue;
      const exec = g('Exec').replace(/^env\s+(\S+=\S*\s+)*/, '').split(/\s+/)[0].replace(/"/g, '');
      for (const k of [path.basename(exec), g('StartupWMClass'), f.replace(/\.desktop$/, '')]) {
        if (k && !desktopIdx.has(k.toLowerCase())) desktopIdx.set(k.toLowerCase(), icon);
      }
    }
  }
  return desktopIdx;
}
function iconFile(name) {
  if (path.isAbsolute(name)) return fs.existsSync(name) ? name : null;
  const data = process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share');
  for (const b of [path.join(data, 'icons'), '/usr/share/icons', '/var/lib/flatpak/exports/share/icons']) {
    for (const s of ['64x64', '128x128', '96x96', '256x256', '48x48', 'scalable']) {
      for (const ext of ['png', 'svg']) { const p = path.join(b, 'hicolor', s, 'apps', name + '.' + ext); if (fs.existsSync(p)) return p; }
    }
  }
  for (const ext of ['png', 'svg']) { const p = `/usr/share/pixmaps/${name}.${ext}`; if (fs.existsSync(p)) return p; }
  return null;
}
const iconCache = new Map();
function icon(a) {
  const p = String(a.path || '');
  if (!iconCache.has(p)) {
    const name = desktopIndex().get(path.basename(p).toLowerCase());
    const f = name && iconFile(name);
    let url = '';
    if (f) { try { url = `data:image/${f.endsWith('.svg') ? 'svg+xml' : 'png'};base64,` + fs.readFileSync(f).toString('base64'); } catch {} }
    iconCache.set(p, url);
  }
  return iconCache.get(p);
}

// ---------- Disques ----------
async function volumes() {
  const s = await run('df', ['-B1', '--output=source,target,size,avail', '-x', 'tmpfs', '-x', 'devtmpfs', '-x', 'squashfs', '-x', 'overlay', '-x', 'efivarfs']);
  const seen = new Set();
  return (s || '').split('\n').slice(1).map((l) => l.trim().split(/\s+/)).filter((c) => c.length >= 4 && c[0].startsWith('/dev/'))
    .map(([src, target, size, avail]) => ({ src, target, size: Number(size), avail: Number(avail) }))
    .filter((d) => !/^\/(boot|snap)(\/|$)/.test(d.target) && !seen.has(d.src) && seen.add(d.src))
    .map((d) => ({ letter: d.target, label: d.target === '/' ? 'Système' : path.basename(d.target), total: d.size, free: d.avail, type: /^\/(media|run\/media|mnt)\//.test(d.target) ? 'Removable' : 'Fixed' }));
}

let topPrev = null; // dernier relevé de top-procs
const helper = {
  // pas de barre des tâches Windows : rien à cacher ni à rendre
  'taskbar-get': () => '0',
  'taskbar-set': () => null,
  'taskbar-show': () => null,
  'taskbar-restore': () => true,
  'taskbar-guard': () => null,
  windows: async (a) => (await clients()).filter((w) => w.pid !== Number(a.excludePid || 0)).map((w) => ({
    hwnd: w.hwnd, pid: w.pid, mon: w.mon, title: w.title, cls: w.cls, path: w.path, aumid: '', active: w.isActive && !w.minimized, minimized: w.minimized,
  })),
  foreground: async (a) => { const w = (await visible(a)).find((x) => x.isActive); return w ? { path: w.path, aumid: '', title: w.title } : null; },
  // « * » : plein écran signalé par la fenêtre elle-même (_NET_WM_STATE_FULLSCREEN), sûr. Comme sous Windows :
  // écran principal seulement (celui du dock), et une fenêtre plein écran sans le focus le couvre encore
  fullscreen: async (a) => {
    const prim = await primaryKey(), list = (await visible(a)).filter((x) => x.full && x.mon === prim);
    const w = list.find((x) => x.isActive);
    return w ? '* ' + w.title : list.length ? '* (sans le focus) ' + list[0].title : '';
  },
  'fullscreen-mon': async (a) => { const w = (await visible(a)).find((x) => x.isActive && x.full); return w ? '* ' + w.mon : ''; },
  'covered-mons': async (a) => [...new Set((await visible(a)).filter((w) => w.full).map((w) => w.mon))],
  zoomed: async (a) => [...new Set((await visible(a)).filter((w) => w.maximized).map((w) => w.mon))],
  assoc: () => ({}),
  peek: () => null,
  shellhook: () => ({ ok: false, why: 'pas de messages du shell sous Linux : liste des fenêtres sondée' }),
  focus: async (a) => {
    const w = await find(a.hwnd);
    if (a.toggle && w && w.isActive && !w.minimized) await minimize(w.hwnd); else await activate(a.hwnd);
    return null;
  },
  minimize: async (a) => { await minimize(a.hwnd); return null; },
  'toggle-group': async (a) => {
    const g = (await Promise.all((a.hwnds || []).map(find))).filter(Boolean);
    if (!g.length) return false;
    if (g.some((w) => w.isActive && !w.minimized)) { for (const w of g) await minimize(w.hwnd); return false; }
    for (const w of g.slice().reverse()) await activate(w.hwnd);
    return true;
  },
  maximize: async (a) => {
    if (has('wmctrl')) await run('wmctrl', ['-i', '-r', hex(a.hwnd), '-b', 'toggle,maximized_vert,maximized_horz']);
    await activate(a.hwnd);
    return null;
  },
  // fermeture polie (WM_DELETE_WINDOW), l'app peut demander d'enregistrer
  close: async (a) => { if (has('wmctrl')) await run('wmctrl', ['-i', '-c', hex(a.hwnd)]); changed(); return null; },
  key: (a) => press(a.vk),
  combo: (a) => press(a.a, a.b),
  keys: (a) => press(...(a.vks || [])),
  'type-text': async (a) => { if (has('xdotool')) await run('xdotool', ['type', '--delay', '8', '--', String(a.text || '')], 30000); return null; },
  'appbar-new': () => X,
  'appbar-setpos': (a) => (X ? strut(a) : null),
  'appbar-remove': async (a) => {
    if (X) for (const p of ['_NET_WM_STRUT_PARTIAL', '_NET_WM_STRUT']) await run('xprop', ['-id', hex(a.hwnd), '-remove', p]);
    return null;
  },
  workarea: async () => { const [x, y, w, h] = nums((await props('root', ['_NET_WORKAREA']))._NET_WORKAREA); return w ? [x, y, x + w, y + h] : null; },
  notifstate: () => '0',
  volumes,
  icon,
  trim: () => null,
  ping: () => 'pong',
};

// ---------- Son (PulseAudio ou PipeWire par pactl) ----------
// Blocs de `pactl list sinks|sources|sink-inputs` : { index, Name, Description, Mute, Volume, props: {...} }
async function pa(kind) {
  const s = await run('pactl', ['list', kind]);
  if (s == null) return null;
  return s.split(/\n(?=\S)/).filter((b) => /#\d+/.test(b.split('\n')[0])).map((b) => {
    const o = { index: Number(/#(\d+)/.exec(b)[1]), props: {} };
    for (const l of b.split('\n').slice(1)) {
      const m = /^\t(\w[\w ]*):\s?(.*)$/.exec(l);
      if (m) o[m[1]] = m[2].trim();
      const q = /^\t\t([\w.]+) = "(.*)"$/.exec(l);
      if (q) o.props[q[1]] = q[2];
    }
    o.vol = (Number((/(\d+)%/.exec(o.Volume || '') || [])[1]) || 0) / 100;
    o.mute = o.Mute === 'yes';
    return o;
  });
}
async function defaults() {
  const s = (await run('pactl', ['info'])) || '';
  return { sink: ((/^Default Sink: (.*)$/m.exec(s) || [])[1] || '').trim(), source: ((/^Default Source: (.*)$/m.exec(s) || [])[1] || '').trim() };
}
// Forme de l'appareil comme sous Windows : 1 haut-parleurs, 3 casque, 4 micro, 5 casque-micro, 9 HDMI
function form(d, mic) {
  const f = d.props['device.form_factor'] || '';
  if (f === 'headset') return 5;
  if (f === 'headphone' || /headphone/i.test(d['Active Port'] || '')) return 3;
  if (mic) return 4;
  return /hdmi|displayport/i.test(d.Name + ' ' + (d['Active Port'] || '')) ? 9 : 1;
}
const dev = (d, mic) => ({ id: d.Name, name: d.Description || d.Name, form: form(d, mic), vol: Math.min(1, d.vol), mute: d.mute });
async function audioState() {
  const [sinks, sources, def] = await Promise.all([pa('sinks'), pa('sources'), defaults()]);
  if (!sinks) return null;
  const mics = (sources || []).filter((d) => d.props['device.class'] !== 'monitor' && !/\.monitor$/.test(d.Name));
  const o = sinks.find((d) => d.Name === def.sink) || sinks[0];
  const m = mics.find((d) => d.Name === def.source) || mics[0];
  return { sinks, mics, o, m, out: o ? dev(o, false) : null, mic: m ? dev(m, true) : null };
}
const pct = (v) => Math.round(Math.max(0, Math.min(1, v)) * 100) + '%';
async function setDev(kind, target, a) {
  if (a.vol >= 0) await run('pactl', [`set-${kind}-volume`, target, pct(a.vol)]);
  if (a.mute >= 0) await run('pactl', [`set-${kind}-mute`, target, a.mute === 1 ? '1' : '0']);
  return null;
}

// ---------- Clavier (dispositions X11) ----------
async function layouts() {
  const s = (await run('setxkbmap', ['-query'])) || '';
  const g = (k) => ((new RegExp('^' + k + ':\\s*(.*)$', 'm').exec(s) || [])[1] || '').split(',');
  const vars = g('variant');
  return g('layout').filter(Boolean).map((l, i) => ({ layout: l, variant: vars[i] || '' }));
}

// ---------- Réseau (cartes physiques, /sys/class/net) ----------
async function net() {
  const [addrs, routes] = await Promise.all([run('ip', ['-j', '-4', 'addr']), run('ip', ['-j', 'route'])]);
  const parse = (s) => { try { return JSON.parse(s || '[]'); } catch { return []; } };
  const ips = parse(addrs), gws = parse(routes).filter((r) => r.dst === 'default');
  return readDir('/sys/class/net').filter((n) => fs.existsSync(`/sys/class/net/${n}/device`)).map((n) => {
    const d = `/sys/class/net/${n}`;
    const ip = ((ips.find((x) => x.ifname === n) || {}).addr_info || [])[0];
    return {
      name: n, desc: path.basename(safeReal(`${d}/device/driver`)), wifi: fs.existsSync(`${d}/wireless`) || fs.existsSync(`${d}/phy80211`),
      up: readText(`${d}/operstate`) === 'up', speed: Math.max(0, Number(readText(`${d}/speed`)) || 0) * 1e6,
      rx: Number(readText(`${d}/statistics/rx_bytes`)) || 0, tx: Number(readText(`${d}/statistics/tx_bytes`)) || 0,
      ip: ip ? ip.local : '', gw: (gws.find((r) => r.dev === n) || {}).gateway || '',
    };
  });
}
function safeReal(p) { try { return fs.realpathSync(p); } catch { return ''; } }

// ---------- Musique (lecteurs MPRIS sur le bus de session, par busctl) ----------
const MPRIS = ['/org/mpris/MediaPlayer2', 'org.mpris.MediaPlayer2.Player'];
async function players() {
  const s = await run('busctl', ['--user', 'list', '--no-legend', '--no-pager'], 2000);
  return (s || '').split('\n').map((l) => l.split(/\s+/)[0]).filter((n) => n.startsWith('org.mpris.MediaPlayer2.'));
}
// Shuffle et LoopStatus sont facultatifs dans MPRIS : un lecteur qui ne les a pas est relu sans eux
const PROPS = ['PlaybackStatus', 'Metadata', 'Position', 'CanGoNext', 'CanGoPrevious', 'CanSeek'];
async function playerProps(name) {
  const s = await run('busctl', ['--user', '--json=short', 'get-property', name, ...MPRIS, ...PROPS, 'Shuffle', 'LoopStatus'], 2000)
    || await run('busctl', ['--user', '--json=short', 'get-property', name, ...MPRIS, ...PROPS], 2000);
  if (!s) return null;
  try {
    const [st, meta, pos, next, prev, seek, shuffle, loop] = s.trim().split('\n').map((l) => JSON.parse(l).data);
    return { name, st, meta: meta || {}, pos, next, prev, seek, shuffle, loop };
  } catch { return null; }
}
const LOOPS = { None: 'none', Track: 'track', Playlist: 'list' };
async function allPlayers() {
  return (await Promise.all((await players()).map(playerProps))).filter(Boolean);
}
function artOf(url) {
  if (/^https?:/.test(url)) return url;
  if (!url.startsWith('file://')) return '';
  try { return 'data:image/jpeg;base64,' + fs.readFileSync(decodeURIComponent(new URL(url).pathname)).toString('base64'); } catch { return ''; }
}

// ---------- Bluetooth (BlueZ, par bluetoothctl) ----------
// Appareils connus de BlueZ (appairés ou vus pendant une recherche), lus un par un avec « info »
const btctl = (args, t = 4000) => run('bluetoothctl', args, t);
async function btKnown() {
  const macs = [...((await btctl(['devices'])) || '').matchAll(/^Device ([0-9A-F:]{17}) /gim)].map((m) => m[1]);
  return Promise.all(macs.map(async (mac) => {
    const s = (await btctl(['info', mac])) || '';
    const g = (k) => { const m = new RegExp(`^\\s*${k}: (.+)$`, 'm').exec(s); return m ? m[1].trim() : ''; };
    const bat = /Battery Percentage: 0x[0-9a-f]+ \((\d+)\)/i.exec(s);
    const paired = g('Paired') === 'yes';
    return { id: mac, name: g('Name') || (paired ? g('Alias') : ''), icon: g('Icon'), paired, connected: g('Connected') === 'yes', battery: bat ? Number(bat[1]) : -1 };
  }));
}
// Recherche : un bluetoothctl « scan on » tourne en fond (BlueZ arrête la recherche quand il se termine)
let btScanProc = null, btPair = null;
const btOk = (out, re) => { if (out == null || !re.test(out)) throw new Error('refusé par BlueZ'); };

// ---------- Apps au démarrage (autostart XDG) ----------
// ~/.config/autostart et /etc/xdg/autostart (un fichier utilisateur remplace celui du système de même nom). Couper : Hidden=true,
// comme les réglages de GNOME et KDE ; entrée système : copie utilisateur marquée X-AyBar-Copy, retirée à la réactivation.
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

const system = {
  audio: async () => { const s = await audioState(); return s && { out: s.out, mic: s.mic }; },
  'audio-full': async () => {
    const s = await audioState();
    if (!s) return null;
    const inputs = (await pa('sink-inputs')) || [];
    return {
      out: s.out, mic: s.mic,
      outs: s.sinks.map((d) => ({ id: d.Name, name: d.Description || d.Name, form: form(d, false), def: d === s.o })),
      mics: s.mics.map((d) => ({ id: d.Name, name: d.Description || d.Name, form: form(d, true), def: d === s.m })),
      apps: inputs.map((x) => ({
        key: String(x.index), name: x.props['application.name'] || x.props['application.process.binary'] || '', path: exeOf(Number(x.props['application.process.id'])),
        sys: false, vol: Math.min(1, x.vol), mute: x.mute, active: x.Corked !== 'yes',
      })),
    };
  },
  'audio-peaks': () => null,
  'audio-out': (a) => setDev('sink', '@DEFAULT_SINK@', a),
  'audio-mic': (a) => setDev('source', '@DEFAULT_SOURCE@', a),
  'audio-app': (a) => setDev('sink-input', String(a.key), a),
  'audio-device': async (a) => {
    const s = await audioState();
    const kind = s && (s.sinks.some((d) => d.Name === a.id) ? 'sink' : s.mics.some((d) => d.Name === a.id) ? 'source' : '');
    if (!kind) throw new Error('appareil inconnu : ' + a.id);
    await run('pactl', [`set-default-${kind}`, a.id]);
    return null;
  },
  kbd: async () => {
    const l = await layouts();
    if (!l.length) return null;
    const list = l.map((x, i) => ({ hkl: String(i), code: x.layout.toUpperCase().slice(0, 3), name: x.layout + (x.variant ? ` (${x.variant})` : ''), cur: i === 0 }));
    return { cur: list[0], list };
  },
  // disposition choisie mise en premier (celle qu'X11 utilise)
  'kbd-set': async (a) => {
    const l = await layouts();
    const i = Number(a.hkl);
    if (!l[i]) return null;
    const order = [l[i], ...l.filter((_x, j) => j !== i)];
    await run('setxkbmap', ['-layout', order.map((x) => x.layout).join(','), '-variant', order.map((x) => x.variant).join(',')]);
    return null;
  },
  net,
  // écran du portable : /sys/class/backlight, réglé par logind (sans droits root)
  brightness: () => readDir('/sys/class/backlight').map((n) => {
    const max = Number(readText(`/sys/class/backlight/${n}/max_brightness`)) || 0;
    return max ? { id: 'bl:' + n, kind: 'internal', name: '', value: Math.round((Number(readText(`/sys/class/backlight/${n}/brightness`)) || 0) / max * 100) } : null;
  }).filter(Boolean),
  'brightness-set': async (a) => {
    const n = String(a.id || '').replace(/^bl:/, '');
    if (!String(a.id).startsWith('bl:') || !readDir('/sys/class/backlight').includes(n)) return null;
    const max = Number(readText(`/sys/class/backlight/${n}/max_brightness`)) || 0;
    const raw = String(Math.round(Math.max(1, Math.min(100, Number(a.value) || 0)) / 100 * max));
    const r = await run('busctl', ['call', 'org.freedesktop.login1', '/org/freedesktop/login1/session/auto', 'org.freedesktop.login1.Session', 'SetBrightness', 'ssu', 'backlight', n, raw]);
    if (r == null) throw new Error('luminosité refusée par logind');
    return null;
  },
  // processus les plus gourmands : temps processeur lu dans /proc, comparé à l'appel précédent
  startup: () => ({ items: autostart(), procs: procUsage() }),
  'startup-set': (a) => { autostartSet(a.id, !!a.on); return null; },
  'top-procs': async (a) => {
    const tick = 100, page = 4096; // USER_HZ et taille de page usuels
    const sample = () => {
      const m = new Map();
      for (const p of readDir('/proc')) {
        if (!/^\d+$/.test(p)) continue;
        const st = readText(`/proc/${p}/stat`);
        const i = st.lastIndexOf(')');
        if (i < 0) continue;
        const f = st.slice(i + 2).split(' ');
        m.set(+p, { name: st.slice(st.indexOf('(') + 1, i), t: (+f[11] + +f[12]) / tick, mem: (+f[21] || 0) * page });
      }
      return m;
    };
    if (!topPrev) { topPrev = { m: sample(), at: Date.now() }; await new Promise((r) => setTimeout(r, 700)); }
    const now = sample(), at = Date.now(), span = Math.max(1, at - topPrev.at) / 1000 * os.cpus().length;
    const groups = new Map();
    for (const [pid, x] of now) {
      if (!x.mem) continue; // threads du noyau
      const g = groups.get(x.name) || { name: x.name, title: '', path: '', cpu: 0, mem: 0, ids: [] };
      groups.set(x.name, g);
      g.ids.push(pid); g.mem += x.mem;
      const b = topPrev.m.get(pid);
      if (b && x.t >= b.t) g.cpu += (x.t - b.t) / span * 100;
      if (!g.path) { try { g.path = fs.readlinkSync(`/proc/${pid}/exe`); } catch {} }
    }
    topPrev = { m: now, at };
    const by = a && a.by === 'mem' ? (x, y) => y.mem - x.mem || y.cpu - x.cpu : (x, y) => y.cpu - x.cpu || y.mem - x.mem;
    return [...groups.values()].sort(by).slice(0, 8).map((g) => ({ ...g, cpu: Math.round(g.cpu * 10) / 10 }));
  },
  // corbeille XDG (~/.local/share/Trash)
  recycle: async () => {
    const dir = path.join(process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share'), 'Trash', 'files');
    const count = readDir(dir).length;
    const s = count ? await run('du', ['-sb', dir], 8000) : '0';
    return { count, size: Number(String(s || '0').split(/\s/)[0]) || 0 };
  },
  'recycle-empty': async () => {
    if ((await run('gio', ['trash', '--empty'], 120000)) == null) throw new Error('corbeille non vidée (gio absent ou en échec)');
    return null;
  },
  // zone de notification (StatusNotifierItem) : pas encore prise en charge
  'tray-start': () => false,
  tray: () => [],
  'tray-click': () => 'absent',
  'tray-menu': () => 'none',
  media: async () => {
    const all = await allPlayers();
    const sessions = all.map((p) => {
      const m = (k) => (p.meta[k] || {}).data;
      const artist = m('xesam:artist');
      return {
        id: p.name, app: p.name.replace('org.mpris.MediaPlayer2.', '').split('.')[0], exe: '', title: m('xesam:title') || '', artist: Array.isArray(artist) ? artist.join(', ') : artist || '',
        album: m('xesam:album') || '', playing: p.st === 'Playing', canNext: !!p.next, canPrev: !!p.prev, canSeek: !!p.seek && !!m('mpris:trackid'),
        pos: (Number(p.pos) || 0) / 1e6, dur: (Number(m('mpris:length')) || 0) / 1e6, at: Date.now(), art: artOf(m('mpris:artUrl') || ''),
        canShuffle: typeof p.shuffle === 'boolean', shuffle: typeof p.shuffle === 'boolean' ? p.shuffle : null, canRepeat: !!LOOPS[p.loop], repeat: LOOPS[p.loop] || '',
      };
    });
    const cur = sessions.find((s) => s.playing) || sessions[0];
    return { current: cur ? cur.id : '', sessions };
  },
  'media-cmd': async (a) => {
    // open : adresse spotify: passée au lecteur (OpenUri lance aussi la lecture) ; vrai si le lecteur l'a prise
    if (a.cmd === 'open') return (await run('busctl', ['--user', 'call', a.id, ...MPRIS, 'OpenUri', 's', String(a.val)], 3000)) != null;
    if (a.cmd === 'shuffle' || a.cmd === 'repeat') {
      const v = a.cmd === 'shuffle' ? ['Shuffle', 'b', a.val === '1' ? 'true' : 'false'] : ['LoopStatus', 's', Object.keys(LOOPS).find((k) => LOOPS[k] === a.val) || 'None'];
      await run('busctl', ['--user', 'set-property', a.id, ...MPRIS, ...v], 3000);
      return null;
    }
    const method = { toggle: 'PlayPause', next: 'Next', prev: 'Previous', seek: 'SetPosition' }[a.cmd];
    if (!method) return null;
    const all = await allPlayers();
    const p = all.find((x) => x.name === a.id) || all.find((x) => x.st === 'Playing') || all[0];
    if (!p) return null;
    // SetPosition : piste visée (mpris:trackid) et position en microsecondes
    const track = (p.meta['mpris:trackid'] || {}).data;
    if (a.cmd === 'seek') { if (track) await run('busctl', ['--user', 'call', p.name, ...MPRIS, method, 'ox', track, String(Math.round(Math.max(0, Number(a.pos) || 0) * 1e6))], 3000); }
    else await run('busctl', ['--user', 'call', p.name, ...MPRIS, method], 3000);
    return null;
  },
  'media-preview': () => null,
  bt: async () => {
    if (!has('bluetoothctl')) return null;
    const show = await btctl(['show']);
    if (!/^Controller /m.test(show || '')) return { radio: 'absent', devices: [] }; // pas d'adaptateur (ou service bluetooth arrêté)
    const devices = (await btKnown()).filter((d) => d.paired).map(({ paired, ...d }) => ({ ...d, canConnect: true }));
    return { radio: /Powered: yes/.test(show) ? 'On' : 'Off', devices };
  },
  'bt-radio': async (a) => { btOk(await btctl(['power', a.on ? 'on' : 'off'], 8000), /succeeded/); return 'Allowed'; },
  'bt-scan': async (a) => {
    if (!a.on) { if (btScanProc) btScanProc.kill(); btScanProc = null; btPair = null; return null; }
    if (!btScanProc) {
      btScanProc = execFile('bluetoothctl', ['--timeout', '120', 'scan', 'on'], { env: ENV }, () => { btScanProc = null; });
    }
    const devices = (await btKnown()).filter((d) => !d.paired && d.name);
    return { scanning: true, devices, pair: btPair && { id: btPair.id, status: btPair.status } };
  },
  'bt-pair': (a) => {
    const p = btPair = { id: a.id, status: 'pending' };
    btctl(['pair', a.id], 60000).then((s) => { p.status = /Pairing successful/.test(s || '') ? 'Paired' : 'Failed'; });
    return null;
  },
  'bt-connect': async (a) => { btOk(await btctl([a.on ? 'connect' : 'disconnect', a.id], 20000), a.on ? /Connection successful/ : /Successful disconnected/); return null; },
  'bt-forget': async (a) => { btOk(await btctl(['remove', a.id], 8000), /removed/); return 'Unpaired'; },
  'game-pause': () => null,
  gc: () => null,
  ping: () => 'pong',
};

const table = mode === 'system' ? system : helper;
// fin de l'entrée : on quitte une fois les réponses en cours envoyées
let busy = 0, closed = false;
const done = () => { if (closed && !busy) process.exit(0); };
readline.createInterface({ input: process.stdin }).on('line', async (line) => {
  let req;
  try { req = JSON.parse(line); } catch { return; }
  const fn = table[req.cmd];
  if (!fn) return out({ id: req.id, ok: false, error: 'commande inconnue (Linux) : ' + req.cmd });
  busy++;
  try {
    const r = await fn(req.args || {});
    out({ id: req.id, ok: true, result: r === undefined ? null : r });
  } catch (e) { out({ id: req.id, ok: false, error: e.message }); }
  busy--; done();
}).on('close', () => { closed = true; done(); });
out({ ready: true });
