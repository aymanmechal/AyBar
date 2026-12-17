'use strict';
// Lueur (app de l'utilisateur qui pilote les LED RGB par OpenRGB) : état, mode, ambiance, couleur, luminosité, appareils
// et aperçu des LED par son API locale. Requêtes du processus principal seulement, vers 127.0.0.1:6743 seulement, avec
// des délais courts ; les commandes passent par une liste fermée avec des valeurs vérifiées. Sondage tant que le
// widget est dans une barre (plus rapide quand les LED sont allumées, pour la bande de la tuile), en pause pendant la
// veille du dock (power.idle).
const fs = require('fs');
const path = require('path');
const http = require('http');
const { spawn } = require('child_process');
const { ipcMain } = require('electron');
const { log } = require('../../core/log');
const { barsInUse } = require('../../core/config');
const timers = require('../../core/timers');
const { readLink } = require('../../platform/shortcut');
const dock = require('../../dock/windows');
const power = require('../../dock/power');

const APP = 'Lueur'; // nom de l'app, de son dossier d'installation, de son .exe et de son raccourci
const PORT = 6743;
const PROFILES = ['leger', 'equilibre', 'cine'];
const MODES = ['ambilight', 'static', 'off'];
const ROLES = ['sync', 'color', 'off'];
const SOURCES = ['pc', 'tiktok'];
const str = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');
const hex6 = (v) => (typeof v === 'string' && /^[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : '');
const hexes = (v) => (typeof v === 'string' && v.length <= 6 * 2000 && /^[0-9a-f]*$/i.test(v) ? v.slice(0, v.length - (v.length % 6)).toLowerCase() : '');
const pct = (v) => Math.max(0, Math.min(100, Math.round(Number(v)) || 0));

// Requête sur l'API locale -> JSON ; erreur avec le message de Lueur
function call(p, body) {
  return new Promise((resolve, reject) => {
    const data = body ? JSON.stringify(body) : '';
    const req = http.request({ host: '127.0.0.1', port: PORT, path: p, method: body ? 'POST' : 'GET', timeout: 1500, agent: false,
      headers: body ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) } : {} }, (res) => {
      let txt = '';
      res.setEncoding('utf8');
      res.on('data', (c) => { txt += c; if (txt.length > 256e3) req.destroy(new Error('réponse trop grosse')); });
      res.on('end', () => {
        let j = null;
        try { j = JSON.parse(txt || '{}'); } catch { return reject(new Error('réponse illisible')); }
        if (res.statusCode >= 400) reject(new Error(str(j && j.error, 200) || 'erreur ' + res.statusCode));
        else resolve(j);
      });
    });
    req.on('timeout', () => req.destroy(new Error('pas de réponse')));
    req.on('error', reject);
    req.end(data);
  });
}

// Lueur.exe installé (dans le profil, ou derrière le raccourci du menu Démarrer), sinon ''
function exe() {
  const local = path.join(process.env.LOCALAPPDATA || '', 'Programs', APP, APP + '.exe');
  if (fs.existsSync(local)) return local;
  const lnk = path.join(process.env.APPDATA || '', 'Microsoft', 'Windows', 'Start Menu', 'Programs', APP + '.lnk');
  const t = fs.existsSync(lnk) && readLink(lnk);
  return t && path.basename(t.target || '').toLowerCase() === APP.toLowerCase() + '.exe' && fs.existsSync(t.target) ? t.target : '';
}

const status = (s) => {
  const n = s.notifications || {}, u = s.update || {};
  return {
    version: str(s.version, 20),
    mode: str(s.mode, 20),
    profile: str(s.profile, 20),
    active: str(s.active_profile, 20),
    auto: !!s.auto_cine,
    video: !!s.video_fullscreen,
    source: str(s.source, 10),
    brightness: pct(s.brightness),
    color: hex6(s.static_color) || 'ffffff',
    openrgb: !!s.connected,
    devices: pct(s.devices), leds: Math.max(0, Math.round(Number(s.leds)) || 0),
    fps: Math.round(Number(s.fps) || 0), cpu: Math.round((Number(s.cpu) || 0) * 10) / 10,
    notif: !!n.enabled,
    notifApps: Object.values(n.apps && typeof n.apps === 'object' ? n.apps : {}).slice(0, 20).map((a) => ({ label: str(a && a.label, 40), color: hex6(a && a.color) })),
    update: u.status === 'available' ? str(u.latest, 20) : '',
  };
};
const devices = (r) => (Array.isArray(r && r.devices) ? r.devices : []).slice(0, 40).filter((d) => d && typeof d.key === 'string' && d.key.length <= 200)
  .map((d) => ({ key: d.key, name: str(d.alias, 40) || str(d.name, 60), type: str(d.type, 20), role: str(d.role, 10), n: Math.max(0, Math.round(Number(d.n)) || 0),
    // on : l'interrupteur de l'utilisateur ; dark : éteint en ce moment (interrupteur ou horaires) ; from : allumage
    on: d.on !== false, dark: !!d.dark_now, bright: Number.isFinite(Number(d.brightness)) ? pct(d.brightness) : 100, from: str(d.hours && d.hours.from, 5) }));
const preview = (r) => ({ all: hexes(r && r.colors), outer: hexes(r && r.outer), inner: hexes(r && r.inner) });

let st = { up: false, installed: null, status: null, devices: [], preview: null };
let sent = '', busy = null, downTicks = 0;
function push() {
  const j = JSON.stringify(st);
  if (j !== sent) { sent = j; dock.send('lueur', st); }
}

// full : avec la liste des appareils (panneau ouvert, ou Lueur qui revient)
function poll(full) {
  if (busy) return busy;
  busy = (async () => {
    try {
      const s = status(await call('/status'));
      const devs = full || !st.up ? devices(await call('/layout').catch(() => null)) : st.devices;
      const pv = s.mode !== 'off' ? preview(await call('/preview').catch(() => null)) : null;
      st = { up: true, installed: true, status: s, devices: devs, preview: pv };
      downTicks = 0;
    } catch {
      st = { up: false, installed: st.up || full || st.installed == null ? !!exe() : st.installed, status: null, devices: [], preview: null };
    }
    push();
    busy = null;
    return st;
  })();
  return busy;
}

const wanted = () => barsInUse().some((l) => l.includes('lueur'));
// LED allumées : toutes les 3 s (bande de couleurs de la tuile) ; éteintes : 6 s ; Lueur fermé : 30 s
let tick = 0;
timers.every(3000, () => {
  tick++;
  if (power.idle() || !wanted()) return;
  if (!st.up) { if (downTicks++ % 10) return; } else if (st.status.mode === 'off' && tick % 2) return;
  poll(false);
});

// Commandes : seulement celles-ci, avec des valeurs vérifiées (appareil : pris dans ce que Lueur a envoyé)
function route(cmd, v) {
  if (cmd === 'toggle') return ['/toggle'];
  if (cmd === 'mode' && MODES.includes(v)) return ['/mode?name=' + v];
  if (cmd === 'profile' && PROFILES.includes(v)) return ['/profile?name=' + v];
  if (cmd === 'auto' && typeof v === 'boolean') return ['/auto?on=' + (v ? 1 : 0)];
  if (cmd === 'source' && SOURCES.includes(v)) return ['/source?name=' + v];
  if (cmd === 'notif' && typeof v === 'boolean') return ['/notif/enable?on=' + (v ? 1 : 0)];
  if (cmd === 'color' && hex6(v)) return ['/color?hex=' + hex6(v)];
  if (cmd === 'brightness' && typeof v === 'number' && Number.isFinite(v)) return ['/brightness?v=' + pct(v)];
  if (cmd === 'device-on' && v && st.devices.some((d) => d.key === v.key) && typeof v.on === 'boolean') return ['/device/set', { key: v.key, on: v.on }];
  if (cmd === 'device-bright' && v && st.devices.some((d) => d.key === v.key) && Number.isFinite(v.v)) return ['/device/set', { key: v.key, brightness: pct(v.v) }];
  if (cmd === 'device' && v && st.devices.some((d) => d.key === v.key) && ROLES.includes(v.role)) return ['/device/set', { key: v.key, role: v.role }];
  return null;
}

ipcMain.handle('lueur:get', (_e, full) => poll(!!full));
// Aperçu en direct, panneau ouvert seulement
ipcMain.handle('lueur:preview', async () => {
  if (!st.up || !st.status || st.status.mode === 'off') return null;
  try { return preview(await call('/preview')); } catch { return null; }
});
// Luminosité et couleur : une requête à la fois, la dernière valeur demandée gagne (curseur et pipette en envoient
// des dizaines par seconde)
const latest = {}, sending = {};
ipcMain.handle('lueur:cmd', async (_e, o) => {
  const r = route(o && o.cmd, o && o.value);
  if (!r) return 'Commande refusée';
  const live = o.cmd === 'brightness' || o.cmd === 'color';
  let err = '';
  try {
    if (!live) await call(r[0], r[1]);
    else {
      latest[o.cmd] = r;
      if (sending[o.cmd]) return '';
      sending[o.cmd] = true;
      while (latest[o.cmd]) { const q = latest[o.cmd]; latest[o.cmd] = null; await call(q[0], q[1]); }
    }
  } catch (e) { err = e.message; } finally { if (live) { sending[o.cmd] = false; latest[o.cmd] = null; } }
  await poll(o.cmd === 'device' || o.cmd === 'device-on' || o.cmd === 'device-bright');
  return err;
});
// open : la fenêtre de Lueur (elle démarre aussi le moteur) ; start : le moteur seul, icône près de l'horloge
let launchedAt = 0;
ipcMain.handle('lueur:launch', (_e, open) => {
  const file = exe();
  if (!file) return false;
  // déjà lancé il y a moins de 15 s : il démarre encore, ne pas en ouvrir un autre
  if (Date.now() - launchedAt < 15000) return true;
  // moteur seul demandé alors qu'il tourne déjà : rien à faire (la fenêtre, elle, est ramenée par Lueur lui-même)
  if (!open && st.up) return true;
  launchedAt = Date.now();
  log('lueur : lancement', open ? 'fenêtre' : 'moteur');
  const p = spawn(file, open ? [] : ['--background'], { detached: true, stdio: 'ignore' });
  p.on('error', (e) => log('lueur', e.message));
  p.unref();
  for (const ms of [1500, 4000, 9000]) setTimeout(() => poll(true), ms);
  return true;
});

// Sonnerie d'AyBar (minuteur, réveil) : les LED respirent doucement en corail jusqu'à « Arrêter ». Canal à part :
// l'ambiance de Lueur reprend d'elle-même après le fondu de sortie.
const ALARM = { name: 'aybar-alarme', label: 'Alarme AyBar', base: 'dim', priority: 5, fade_in: 800, fade_out: 1200,
  steps: [{ ms: 0, type: 'pulse', color: 'ff6b45', period: 2400, min: 0.15 }] };
let glowing = false;
function alarmGlow(on) {
  if (on === glowing) return;
  glowing = on;
  call(on ? '/play?channel=aybar-alarme&force=1' : '/stop?channel=aybar-alarme', on ? { effect: ALARM } : undefined)
    .catch((e) => log('lueur : alarme', e.message));
}

// Origine d'une notification Windows montrée par AyBar (WhatsApp Web, Foot, agenda…) : Lueur la fait respirer dans la
// couleur de l'appli d'origine au lieu de celle d'AyBar (Lueur 1.3.2 ; avant, la requête échoue sans rien changer).
// Toutes les notifications d'AyBar ont le même identifiant Windows : sans cette annonce, Lueur ne peut pas les distinguer.
function notifFrom(app, label, color = '') {
  call(`/notif/from?app=${encodeURIComponent(app)}&label=${encodeURIComponent(label)}${color ? '&color=' + color : ''}`).catch(() => {});
}

// Réveil lumineux (aube) : un effet fixe rejoué quand la couleur ou le niveau change (au plus toutes les 5 s).
// progress 0..1 : départ de l'aube -> heure du réveil ; dawn(null) éteint avec un fondu.
const DAWN_CURVE = { soft: (u) => u * u * (3 - 2 * u), linear: (u) => u, fast: (u) => 1 - (1 - u) * (1 - u) };
const hex = (c) => String(c || '').replace('#', '').toLowerCase();
const mix = (a, b, u) => [0, 2, 4].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - u) + parseInt(b.slice(i, i + 2), 16) * u)
  .toString(16).padStart(2, '0')).join('');
let dawnSent = '', dawnAt = 0;
function dawn(w, progress = 1) {
  if (!w) {
    if (!dawnSent) return;
    dawnSent = '';
    call('/stop?channel=aybar-aube').catch((e) => log('lueur : aube', e.message));
    return;
  }
  const u = (DAWN_CURVE[w.curve] || DAWN_CURVE.soft)(Math.max(0, Math.min(1, progress)));
  const from = /^[0-9a-f]{6}$/.test(hex(w.from)) ? hex(w.from) : 'ff4500', to = /^[0-9a-f]{6}$/.test(hex(w.to)) ? hex(w.to) : 'fff4dd';
  const low = Math.max(0, Math.min(100, +w.low || 0)), high = Math.max(low, Math.min(100, +w.high || 100));
  const color = mix(from, to, u), level = Math.round(low + (high - low) * u) / 100;
  const pulse = w.effect === 'pulse';
  const key = `${color}|${level}|${pulse}|${w.period}`;
  if (key === dawnSent || (dawnSent && Date.now() - dawnAt < 5000 && progress < 1)) return;
  dawnSent = key; dawnAt = Date.now();
  const layer = pulse ? { type: 'pulse', color, period: Math.max(2, +w.period || 6) * 1000, min: 0.55, opacity: level } : { type: 'solid', color, opacity: level };
  const effect = { name: 'aybar-aube', label: 'Réveil AyBar', base: 'black', priority: 4, fade_in: 0, fade_out: 3000, steps: [{ ms: 0, ...layer }] };
  call('/play?channel=aybar-aube&force=1', { effect }).catch((e) => log('lueur : aube', e.message));
}

Object.assign(module.exports, { alarmGlow, notifFrom, dawn });
