'use strict';
// Test de débit du panneau Réseau : latence, gigue, débit descendant puis montant, en 15 s environ, lancé à la main.
// Serveur : speed.cloudflare.com (/__down?bytes=N, /__up), sans clé ; AYBAR_SPEEDTEST_URL le remplace (faux serveur du smoke).
// Cloudflare joint à chaque réponse l'IP publique, la ville et le fournisseur (en-têtes cf-meta-*, city, asn…) :
// ces en-têtes ne sont jamais lus, et le journal ne reçoit que les chiffres mesurés.
const { ipcMain, net } = require('electron');
const { log } = require('../../core/log');

const BASE = (process.env.AYBAR_SPEEDTEST_URL || 'https://speed.cloudflare.com').replace(/\/$/, '');
const PINGS = 10;        // mesures de latence gardées (la première, qui ouvre la connexion, est jetée)
const SPAN = 6000;       // durée de chaque mesure de débit (ms) : 4 s donnait 5 à 20 % de moins qu'Ookla sur la fibre
const RAMP = 1000;       // début de la mesure ignoré (montée en régime de TCP)
const STREAMS = 6;       // connexions en parallèle, comme les tests du commerce
const DOWN_CHUNK = 25e6; // octets demandés par requête descendante (lue au fil de l'eau)

let running = null; // AbortController du test en cours

const get = (u, signal, init = {}) => net.fetch(u, { cache: 'no-store', signal, ...init }).then((res) => {
  if (!res.ok) throw Object.assign(new Error('HTTP ' + res.status), { status: res.status });
  return res;
});

// Latence : temps d'aller-retour d'une requête vide, moins les temps de traitement que le serveur annonce (Server-Timing) ;
// un peu au-dessus d'un ping ICMP (quelques ms de HTTP), mais c'est ce que ressent une application
async function ping(signal, say) {
  const l = [];
  const median = () => { const s = [...l].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };
  for (let i = 0; i <= PINGS; i++) {
    const t = performance.now();
    const res = await get(`${BASE}/__down?bytes=0`, signal);
    const ms = performance.now() - t;
    await res.arrayBuffer();
    const srv = [...(res.headers.get('server-timing') || '').matchAll(/dur=([\d.]+)/g)].reduce((a, m) => a + Number(m[1]), 0);
    if (i) { l.push(Math.max(0.1, ms - srv)); say('ping', median(), i / PINGS); }
  }
  const jitter = l.slice(1).reduce((a, v, i) => a + Math.abs(v - l[i]), 0) / (l.length - 1);
  return { ping: median(), jitter };
}

// Débit : STREAMS boucles pendant SPAN ms ; octets comptés après la montée en régime. Renvoie des bits par seconde.
async function measure(kind, signal, say) {
  const stop = new AbortController();
  const sig = AbortSignal.any([signal, stop.signal]);
  const t0 = performance.now();
  let bytes = 0, base = null, lastAt = t0;
  const rate = () => (base && lastAt > base.t ? ((bytes - base.b) * 8 * 1000) / (lastAt - base.t) : 0);
  const mark = (n) => {
    bytes += n; lastAt = performance.now();
    if (!base && lastAt - t0 >= RAMP) base = { b: bytes, t: lastAt };
  };
  const down = async () => {
    while (!sig.aborted) {
      const res = await get(`${BASE}/__down?bytes=${DOWN_CHUNK}`, sig);
      const r = res.body.getReader();
      for (;;) { const { done, value } = await r.read(); if (done) break; mark(value.length); }
    }
  };
  // montant : la taille d'un envoi double tant qu'il part en moins d'une demi-seconde (connexions lentes comme rapides)
  const up = async () => {
    let size = 256e3;
    while (!sig.aborted) {
      const t = performance.now();
      await get(`${BASE}/__up`, sig, { method: 'POST', body: Buffer.alloc(size), headers: { 'Content-Type': 'application/octet-stream' } }).then((res) => res.arrayBuffer());
      mark(size);
      if (performance.now() - t < 500 && size < 16e6) size *= 2;
    }
  };
  const tick = setInterval(() => say(kind, rate(), Math.min(1, (performance.now() - t0) / SPAN)), 250);
  const end = setTimeout(() => stop.abort(), SPAN);
  try {
    await Promise.all(Array.from({ length: STREAMS }, () => (kind === 'down' ? down : up)().catch((e) => { if (!stop.signal.aborted) throw e; })));
  } finally { clearInterval(tick); clearTimeout(end); stop.abort(); }
  return rate();
}

function reason(e) {
  if (e.status === 429) return 'Le serveur de test refuse pour l\'instant (trop d\'essais). Réessaie dans une minute.';
  if (e.status) return `Le serveur de test répond « erreur ${e.status} ». Réessaie plus tard.`;
  if (/INTERNET_DISCONNECTED|NAME_NOT_RESOLVED|ADDRESS_UNREACHABLE|CONNECTION_(REFUSED|RESET|CLOSED|FAILED)|TIMED_OUT|NETWORK_CHANGED|ECONNREFUSED|ENOTFOUND/i.test(String(e.message))) {
    return 'Pas de réponse du serveur de test : vérifie que tu es connecté à Internet.';
  }
  return 'Le test s\'est arrêté sur une erreur. Réessaie.';
}

// { down, up, ping, jitter, at } (bits/s, ms) ; { cancelled } ; { error }. Progression : 'speedtest:progress'.
ipcMain.handle('speedtest:run', async (e) => {
  if (running) return { error: 'Un test est déjà en cours.' };
  const ctl = running = new AbortController();
  const say = (phase, value, part) => { if (!e.sender.isDestroyed()) e.sender.send('speedtest:progress', { phase, value, part }); };
  try {
    const p = await ping(ctl.signal, say);
    const down = await measure('down', ctl.signal, say);
    const up = await measure('up', ctl.signal, say);
    const out = { down, up, ping: p.ping, jitter: p.jitter, at: Date.now() };
    log('test de débit :', `${(down / 1e6).toFixed(1)} Mb/s descendant, ${(up / 1e6).toFixed(1)} Mb/s montant, ${p.ping.toFixed(0)} ms, gigue ${p.jitter.toFixed(1)} ms`);
    return out;
  } catch (err) {
    if (ctl.signal.aborted) return { cancelled: true };
    log('test de débit : échec', err.status ? 'HTTP ' + err.status : String(err.message).slice(0, 80));
    return { error: reason(err) };
  } finally { running = null; }
});
ipcMain.handle('speedtest:cancel', () => { if (running) running.abort(); });
