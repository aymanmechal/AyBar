'use strict';
// Lueur (app de l'utilisateur qui pilote les LED RGB par OpenRGB) : état, ambiance, luminosité et effets par son API
// locale. Requêtes du processus principal seulement, vers 127.0.0.1:6743 seulement, avec des délais courts.
// Sondage léger tant que le widget est dans une barre, en pause pendant la veille du dock (power.idle).
const fs = require('fs');
const path = require('path');
const http = require('http');
const { spawn } = require('child_process');
const { ipcMain } = require('electron');
const { log } = require('../../core/log');
const { config } = require('../../core/config');
const timers = require('../../core/timers');
const { readLink } = require('../../platform/shortcut');
const dock = require('../../dock/windows');
const power = require('../../dock/power');

const APP = 'Lueur'; // nom de l'app, de son dossier d'installation, de son .exe et de son raccourci
const PORT = 6743;
const PROFILES = ['leger', 'equilibre', 'cine'];
const str = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');

// GET sur l'API locale -> JSON ; erreur avec le message de Lueur (« un effet plus prioritaire joue déjà »…)
function get(p) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: PORT, path: p, timeout: 1500, agent: false }, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (c) => { body += c; if (body.length > 256e3) req.destroy(new Error('réponse trop grosse')); });
      res.on('end', () => {
        let j = null;
        try { j = JSON.parse(body || '{}'); } catch { return reject(new Error('réponse illisible')); }
        if (res.statusCode >= 400) reject(new Error(str(j && j.error, 200) || 'erreur ' + res.statusCode));
        else resolve(j);
      });
    });
    req.on('timeout', () => req.destroy(new Error('pas de réponse')));
    req.on('error', reject);
    req.end();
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

let st = { up: false, installed: null, status: null, effects: [] };
let sent = '', busy = null, downTicks = 0;

const status = (s) => ({
  version: str(s.version, 20),
  mode: str(s.mode, 20),
  profile: str(s.profile, 20),
  active: str(s.active_profile, 20),
  brightness: Math.max(0, Math.min(100, Math.round(Number(s.brightness)) || 0)),
  openrgb: !!s.connected,
  playing: (Array.isArray(s.playing) ? s.playing : []).slice(0, 20).map((x) => ({ channel: str(x && x.channel, 60), name: str(x && x.name, 60) })),
});
const effects = (r) => (Array.isArray(r && r.effects) ? r.effects : []).filter((e) => e && typeof e.name === 'string' && e.name.length <= 60)
  .slice(0, 100).map((e) => ({ name: e.name, label: str(e.label, 60) || e.name, description: str(e.description, 200) }));

function push() {
  const j = JSON.stringify(st);
  if (j !== sent) { sent = j; dock.send('lueur', st); }
}

function poll(withEffects) {
  if (busy) return busy;
  busy = (async () => {
    try {
      const s = status(await get('/status'));
      const fx = withEffects || !st.up ? effects(await get('/effects').catch(() => null)) : st.effects;
      st = { up: true, installed: true, status: s, effects: fx };
      downTicks = 0;
    } catch {
      st = { up: false, installed: st.up || withEffects || st.installed == null ? !!exe() : st.installed, status: null, effects: [] };
    }
    push();
    busy = null;
    return st;
  })();
  return busy;
}

const wanted = () => [config.widgets, config.widgetsSecondary, ...Object.values(config.widgetsScreens || {})].some((l) => Array.isArray(l) && l.includes('lueur'));
// toutes les 5 s quand Lueur répond, toutes les 30 s sinon
timers.every(5000, () => {
  if (power.idle() || !wanted()) return;
  if (!st.up && downTicks++ % 6) return;
  poll(false);
});

// Commandes : seulement celles-ci, avec des valeurs vérifiées (effet et canal : pris dans ce que Lueur a envoyé)
function route(cmd, value) {
  if (cmd === 'toggle') return '/toggle';
  if (cmd === 'profile' && PROFILES.includes(value)) return '/profile?name=' + value;
  if (cmd === 'brightness' && typeof value === 'number' && Number.isFinite(value)) return '/brightness?v=' + Math.max(0, Math.min(100, Math.round(value)));
  if (cmd === 'play' && typeof value === 'string' && st.effects.some((e) => e.name === value)) return '/play?name=' + encodeURIComponent(value);
  if (cmd === 'stop' && typeof value === 'string' && st.status && st.status.playing.some((p) => p.channel === value)) return '/stop?channel=' + encodeURIComponent(value);
  return null;
}

ipcMain.handle('lueur:get', (_e, withEffects) => poll(!!withEffects));
// Luminosité : une requête à la fois, la dernière valeur demandée gagne (le curseur en envoie ~25 par seconde)
let next = null, sending = false;
ipcMain.handle('lueur:cmd', async (_e, o) => {
  const p = route(o && o.cmd, o && o.value);
  if (!p) return 'Commande refusée';
  const bright = o.cmd === 'brightness';
  if (bright) {
    next = p;
    if (sending) return '';
    sending = true;
  }
  let err = '';
  try {
    if (!bright) await get(p);
    else while (next) { const q = next; next = null; await get(q); }
  } catch (e) { err = e.message; } finally { if (bright) { sending = false; next = null; } }
  await poll(false);
  return err;
});
// open : la fenêtre de Lueur (elle démarre aussi le moteur) ; start : le moteur seul, icône près de l'horloge
ipcMain.handle('lueur:launch', (_e, open) => {
  const file = exe();
  if (!file) return false;
  log('lueur : lancement', open ? 'fenêtre' : 'moteur');
  const p = spawn(file, open ? [] : ['--background'], { detached: true, stdio: 'ignore' });
  p.on('error', (e) => log('lueur', e.message));
  p.unref();
  for (const ms of [1500, 4000, 9000]) setTimeout(() => poll(true), ms);
  return true;
});
