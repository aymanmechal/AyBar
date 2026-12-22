'use strict';
// AirPods : batterie de chaque écouteur et du boîtier, charge, écouteurs à l'oreille. Windows ne les donne pas : ils sont
// lus dans les annonces radio Bluetooth LE (« airpods » de l'hôte natif), partie non chiffrée du message Apple
// « proximité » (format décrit par les projets OpenPods et CAPod). Batterie par pas de 10 %.
// Réduction de bruit : elle demande un pilote Bluetooth, AyBar ne peut pas la changer.
const native = require('../../platform/native');
const timers = require('../../core/timers');
const { config } = require('../../core/config');
const { log } = require('../../core/log');

const APPLE = 0x4c;
// identifiant Bluetooth -> [nom, une seule batterie (casque)]
const MODELS = {
  0x2002: ['AirPods (1re génération)'], 0x200f: ['AirPods (2e génération)'], 0x2013: ['AirPods (3e génération)'], 0x2019: ['AirPods 4'], 0x201b: ['AirPods 4 (réduction de bruit)'],
  0x200e: ['AirPods Pro'], 0x2014: ['AirPods Pro 2'], 0x2024: ['AirPods Pro 2 (USB-C)'], 0x2027: ['AirPods Pro 3'],
  0x200a: ['AirPods Max', true], 0x201f: ['AirPods Max (USB-C)', true],
};

// message brut (hexadécimal, après l'identifiant de société) -> état, ou null si ce n'est pas une annonce d'AirPods
function decode(hex) {
  const b = Buffer.from(String(hex || ''), 'hex');
  if (b.length < 8 || b[0] !== 0x07 || b[1] !== 0x19) return null;
  const pid = b[3] | (b[4] << 8), m = MODELS[pid];
  if (!m) return null;
  const st = b[5], level = (n) => (n === 15 ? null : Math.min(n, 10) * 10);
  // les valeurs sont rangées « écouteur principal » puis « l'autre » : bit 5 = le gauche est le principal
  const swap = !(st & 0x20), lo = b[6] & 15, hi = b[6] >> 4, ch = b[7] >> 4;
  if (m[1]) return { pid, single: level(lo), charging: { single: !!(ch & 1) } };
  const caseLevel = level(b[7] & 15);
  const earSwap = swap !== !!(st & 0x40); // dans le boîtier, l'écouteur qui parle inverse encore les deux
  return {
    pid, left: level(swap ? hi : lo), right: level(swap ? lo : hi), case: caseLevel,
    charging: { left: !!(ch & (swap ? 2 : 1)), right: !!(ch & (swap ? 1 : 2)), case: caseLevel != null && !!(ch & 4) },
    ear: { left: !!(st & (earSwap ? 8 : 2)), right: !!(st & (earSwap ? 2 : 8)) },
  };
}

const isPods = (d) => d.vid === APPLE && !!MODELS[d.pid];
// L'adresse radio des annonces change tout le temps : on prend le même modèle, au signal le plus fort (le plus proche)
function pick(ads, pid) {
  const l = (ads || []).map((a) => ({ ...a, pods: decode(a.data) })).filter((a) => a.pods && a.pods.pid === pid);
  return l.sort((a, b) => b.rssi - a.rssi)[0] || null;
}
const cases = new Map(); // appareil -> dernier niveau du boîtier : il ne l'annonce qu'ouvert, avec un écouteur dedans
const readAds = () => native.sys.call('airpods', {}, 5000).catch(() => []);

// Ajoute `model` et `pods` aux AirPods de la liste Bluetooth
async function attach(devices) {
  const mine = devices.filter(isPods);
  if (!mine.length) return;
  const ads = await readAds();
  for (const d of mine) {
    d.model = MODELS[d.pid][0];
    const a = pick(ads, d.pid);
    if (!a) continue;
    if (a.pods.case != null) cases.set(d.id, { at: Date.now(), v: a.pods.case });
    const c = cases.get(d.id);
    d.pods = { ...a.pods, case: a.pods.case == null && c && Date.now() - c.at < 3600e3 ? c.v : a.pods.case };
  }
}

// Pause quand un écouteur quitte l'oreille, reprise quand il y revient (option, éteinte par défaut : elle écoute les
// annonces en continu tant que les AirPods sont connectés)
let podId = null, checkedAt = 0, worn = null, paused = null;
async function watchEars() {
  if (!config.airpodsPause) { podId = worn = paused = null; checkedAt = 0; return; }
  if (Date.now() - checkedAt > 15e3) {
    checkedAt = Date.now();
    const b = await native.sys.call('bt', {}, 15000).catch(() => null);
    const d = b && (b.devices || []).find((x) => x.connected && isPods(x) && !MODELS[x.pid][1]);
    podId = d ? d.pid : null;
  }
  if (!podId) { worn = null; return; }
  const a = pick(((await readAds()) || []).filter((x) => x.age < 6000), podId);
  if (!a) return;
  const n = a.pods.ear.left + a.pods.ear.right, before = worn;
  worn = n;
  if (before == null || n === before) return;
  const m = await native.sys.call('media', {}, 6000).catch(() => null);
  const sessions = (m && m.sessions) || [];
  const toggle = (id) => native.sys.call('media-cmd', { cmd: 'toggle', id, pos: 0, val: '' }, 6000).catch(() => {});
  if (n < before) {
    const s = sessions.find((x) => x.playing && x.id === m.current) || sessions.find((x) => x.playing);
    if (s) { paused = { id: s.id, worn: before }; log('airpods : écouteur retiré, pause'); await toggle(s.id); }
  } else if (paused && n >= paused.worn) {
    const s = sessions.find((x) => x.id === paused.id);
    paused = null;
    if (s && !s.playing) { log('airpods : écouteur remis, lecture'); await toggle(s.id); }
  }
}
let busy = false;
timers.every(2000, () => { if (busy) return; busy = true; watchEars().catch((e) => log('airpods', e.message)).finally(() => { busy = false; }); });

module.exports = { decode, attach };
