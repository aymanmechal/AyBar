'use strict';
// Vocal Discord par la connexion officielle : le RPC local de l'app Discord (voir rpc.js), avec l'app Discord que
// l'utilisateur a créée lui-même (Client ID + Client Secret collés dans le panneau). Discord demande « Autoriser »
// une fois, puis AyBar garde les jetons. Jetons et secret : chiffrés (safeStorage) dans <userData>/discord-voice.bin,
// jamais dans config.json, jamais exportés, jamais écrits dans le journal.
const fs = require('fs');
const path = require('path');
const { app, ipcMain, net, safeStorage } = require('electron');
const { log } = require('../../core/log');
const { config } = require('../../core/config');
const timers = require('../../core/timers');
const dock = require('../../dock/windows');
const rpcClient = require('./rpc');

const SCOPES = ['rpc', 'rpc.voice.read', 'rpc.voice.write', 'identify'];
const TOKEN_URL = process.env.AYBAR_DISCORD_TOKEN_URL || 'https://discord.com/api/oauth2/token';
const REDIRECT = 'http://localhost';
const CHANNEL_EVENTS = ['VOICE_STATE_CREATE', 'VOICE_STATE_UPDATE', 'VOICE_STATE_DELETE', 'SPEAKING_START', 'SPEAKING_STOP'];
const BAD_ID = 'Client ID invalide : recopie l\'« Application ID » de ton app Discord.';
const BAD_SECRET = 'Client Secret invalide : recopie-le (OAuth2 → Reset Secret).';
const NO_RPC = 'Ton app Discord n\'a pas accès au RPC : Discord doit être connecté avec le compte qui a créé l\'app (ou un compte ajouté dans App Testers).';
const file = () => path.join(app.getPath('userData'), 'discord-voice.bin');

let creds = null;      // { clientId, clientSecret, access, refresh, expires }
let rpc = null;        // connexion ouverte
let running = null;    // connexion en cours (promesse)
let gen = 0;           // salon affiché : seule la dernière demande compte
const avatars = new Map();
// status : off (pas configuré), closed (Discord fermé : nouvel essai toutes les 10 s), connecting, authorizing
// (« Autoriser » affiché dans Discord), ready, error (il faut une action : Réessayer ou corriger les identifiants)
const blank = (status, error = '') => ({ status: status || (creds ? 'closed' : 'off'), error, user: '', channel: null, members: [], mute: false, deaf: false });
let state = blank();

const pub = () => ({ ...state, configured: !!creds });
const push = () => dock.send('discord:voice', pub());
const set = (o) => { Object.assign(state, o); push(); };
const fail = (error, status = 'error') => Object.assign(new Error(error), { ui: { status, error } });
const inDock = () => [config.widgets, config.widgetsSecondary, ...Object.values(config.widgetsScreens || {})]
  .some((l) => Array.isArray(l) && l.some((id) => String(id).split('@')[0] === 'discord'));

async function save() { fs.writeFileSync(file(), await safeStorage.encryptStringAsync(JSON.stringify(creds)), { mode: 0o600 }); }
async function load() {
  if (!fs.existsSync(file())) return;
  try { creds = JSON.parse((await safeStorage.decryptStringAsync(fs.readFileSync(file()))).result); }
  catch (e) { log('discord vocal : identifiants illisibles', e.message); creds = null; }
}

// Échange OAuth2 (code d'autorisation ou jeton de renouvellement) ; met creds à jour et l'enregistre
async function token(params) {
  let res, j = {};
  try {
    res = await net.fetch(TOKEN_URL, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'AyBar' },
      body: new URLSearchParams({ client_id: creds.clientId, client_secret: creds.clientSecret, ...params }).toString() });
    j = await res.json().catch(() => ({}));
  } catch { throw fail('Pas de connexion à discord.com : nouvel essai dans un instant.', 'closed'); }
  if (!res.ok || !j.access_token) {
    const why = String(j.error_description || j.error || 'HTTP ' + res.status);
    throw Object.assign(fail(j.error === 'invalid_client' || res.status === 401 ? BAD_SECRET : `Discord refuse la connexion (${why}).`), { why });
  }
  creds = { ...creds, access: j.access_token, refresh: j.refresh_token || creds.refresh, expires: Date.now() + (Number(j.expires_in) || 3600) * 1000 };
  await save();
}

// AUTHORIZE n'utilise pas d'adresse de retour ; si Discord en exige une pour l'échange, c'est celle du guide
async function exchange(code) {
  try { await token({ grant_type: 'authorization_code', code }); }
  catch (e) {
    if (!/redirect/i.test(e.why || '')) throw e;
    await token({ grant_type: 'authorization_code', code, redirect_uri: REDIRECT });
  }
}

const authorizeError = (e) => {
  const m = String(e.message || '');
  if (/denied|cancel|reject|refus/i.test(m)) return 'Autorisation refusée dans Discord. Clique sur Réessayer puis « Autoriser ».';
  if (/redirect/i.test(m)) return `Ajoute ${REDIRECT} dans OAuth2 → Redirects de ton app Discord, puis Réessayer.`;
  if (e.code === 4000 || e.code === 4006 || e.code === 4008 || /scope|whitelist|approv|not allowed/i.test(m)) return NO_RPC;
  return 'Discord : ' + m;
};

async function connectOnce(interactive) {
  const mine = creds;
  set({ status: 'connecting', error: '' });
  let c;
  try { c = await rpcClient.connect(mine.clientId); }
  catch (e) { throw e.code === 4000 ? fail(BAD_ID) : e.code ? fail(`Discord refuse la connexion (${e.message}).`) : fail('', 'closed'); }
  if (creds !== mine) { c.end(0); return; } // déconnecté ou autres identifiants entre-temps
  rpc = c;
  c.on('close', () => {
    if (rpc !== c) return;
    rpc = null; gen++;
    state = blank();
    push();
    log('discord vocal : Discord fermé');
  });
  c.on('event', (evt, data) => onEvent(c, evt, data));

  const authenticate = () => c.request('AUTHENTICATE', { access_token: creds.access });
  let auth = null;
  if (creds.access && creds.expires > Date.now() + 60e3) auth = await authenticate().catch(() => null);
  if (!auth && creds.refresh) {
    try { await token({ grant_type: 'refresh_token', refresh_token: creds.refresh }); auth = await authenticate().catch(() => null); }
    catch (e) { if (!e.ui || e.ui.status === 'closed') throw e; creds = { ...creds, access: null, refresh: null }; await save(); }
  }
  if (!auth) {
    if (!interactive) throw fail('La connexion à Discord a expiré : clique sur Reconnecter.');
    set({ status: 'authorizing' });
    const { code } = await c.request('AUTHORIZE', { client_id: creds.clientId, scopes: SCOPES }).catch((e) => { throw c.closed ? e : fail(authorizeError(e)); });
    await exchange(code);
    auth = await authenticate().catch((e) => { throw c.closed ? e : fail(authorizeError(e)); });
  }
  state.user = (auth.user && (auth.user.global_name || auth.user.username)) || '';
  state.userId = auth.user && auth.user.id;
  await c.request('SUBSCRIBE', {}, 'VOICE_CHANNEL_SELECT');
  await c.request('SUBSCRIBE', {}, 'VOICE_SETTINGS_UPDATE');
  const vs = await c.request('GET_VOICE_SETTINGS');
  set({ status: 'ready', mute: !!vs.mute, deaf: !!vs.deaf });
  await setChannel(c, await c.request('GET_SELECTED_VOICE_CHANNEL'));
  log('discord vocal : connecté', state.channel ? '(en vocal)' : '(pas en vocal)');
}

function start(interactive) {
  if (!creds || running || (rpc && !rpc.closed)) return running;
  running = connectOnce(interactive).catch((e) => {
    if (!creds) return;
    const c = rpc;
    const ui = e.ui || (c && !c.closed ? { status: 'error', error: e.code === 4006 || e.code === 4008 ? NO_RPC : 'Discord : ' + e.message } : { status: 'closed', error: '' });
    rpc = null; gen++;
    if (c) c.end(0);
    state = { ...blank(), ...ui };
    if (ui.error) log('discord vocal :', ui.error);
  }).finally(() => { running = null; push(); });
  return running;
}
function stop() { const c = rpc; rpc = null; gen++; if (c) c.end(0); }

function avatarOf(u) {
  if (!u.avatar) return null;
  const key = u.id + '/' + u.avatar;
  if (avatars.has(key)) return avatars.get(key);
  avatars.set(key, null);
  net.fetch(`https://cdn.discordapp.com/avatars/${u.id}/${u.avatar}.png?size=64`)
    .then((r) => (r.ok ? r.arrayBuffer() : null))
    .then((b) => {
      if (!b) return;
      avatars.set(key, 'data:image/png;base64,' + Buffer.from(b).toString('base64'));
      const m = state.members.find((x) => x.id === u.id);
      if (m) { m.avatar = avatars.get(key); push(); }
    }).catch(() => {});
  return null;
}

// Personne du salon (objet voice_state du RPC) ; volume 0-200 (100 = normal) réglé pour soi seulement
function upsert(v) {
  const u = v.user || {}, s = v.voice_state || {};
  if (!u.id) return;
  const i = state.members.findIndex((x) => x.id === u.id);
  const m = { id: u.id, name: v.nick || u.global_name || u.username || '?', avatar: avatarOf(u), mute: !!(s.mute || s.self_mute), deaf: !!(s.deaf || s.self_deaf),
    volume: v.volume == null ? 100 : Math.round(v.volume), me: u.id === state.userId, speaking: i >= 0 && state.members[i].speaking };
  if (i < 0) state.members.push(m); else state.members[i] = m;
}

async function setChannel(c, ch) {
  const my = ++gen;
  if (state.channel) for (const evt of CHANNEL_EVENTS) c.request('UNSUBSCRIBE', { channel_id: state.channel.id }, evt).catch(() => {});
  state.channel = null; state.members = [];
  if (ch && ch.id) {
    const guild = ch.guild_id ? await c.request('GET_GUILD', { guild_id: ch.guild_id }).then((g) => g.name).catch(() => '') : '';
    for (const evt of CHANNEL_EVENTS) await c.request('SUBSCRIBE', { channel_id: ch.id }, evt);
    if (my !== gen) return;
    state.channel = { id: ch.id, name: ch.name || 'Appel privé', guild };
    (ch.voice_states || []).forEach(upsert);
  }
  push();
}

function onEvent(c, evt, d) {
  if (c !== rpc) return;
  if (evt === 'VOICE_SETTINGS_UPDATE') { state.mute = !!d.mute; state.deaf = !!d.deaf; }
  else if (evt === 'VOICE_CHANNEL_SELECT') {
    if (state.channel && d.channel_id === state.channel.id) return;
    (d.channel_id ? c.request('GET_CHANNEL', { channel_id: d.channel_id }) : Promise.resolve(null))
      .then((ch) => setChannel(c, ch)).catch((e) => log('discord vocal : salon', e.message));
    return;
  } else if (!state.channel) return;
  else if (evt === 'VOICE_STATE_CREATE' || evt === 'VOICE_STATE_UPDATE') upsert(d);
  else if (evt === 'VOICE_STATE_DELETE') state.members = state.members.filter((m) => m.id !== (d.user && d.user.id));
  else if (evt === 'SPEAKING_START' || evt === 'SPEAKING_STOP') {
    const m = state.members.find((x) => x.id === d.user_id);
    if (!m || m.speaking === (evt === 'SPEAKING_START')) return;
    m.speaking = evt === 'SPEAKING_START';
  }
  push();
}

ipcMain.handle('discord:voice', () => pub());
// Identifiants collés dans le panneau : vérifiés, chiffrés, puis Discord demande « Autoriser ». Renvoie un message d'erreur ou ''.
ipcMain.handle('discord:voiceLogin', async (_e, o) => {
  const clientId = String((o && o.clientId) || '').trim(), clientSecret = String((o && o.clientSecret) || '').trim();
  if (!/^\d{15,22}$/.test(clientId)) return BAD_ID;
  if (!clientSecret) return 'Colle aussi le Client Secret.';
  if (!(await safeStorage.isAsyncEncryptionAvailable())) return 'Chiffrement indisponible sur ce système : AyBar ne peut pas garder le secret en sécurité.';
  stop(); await running; stop();
  creds = { clientId, clientSecret };
  await save();
  log('discord vocal : identifiants enregistrés');
  state = blank('connecting');
  start(true);
  return '';
});
ipcMain.handle('discord:voiceConnect', () => { if (state.status !== 'ready') { stop(); start(true); } });
ipcMain.handle('discord:voiceLogout', async () => {
  creds = null;
  stop(); await running;
  fs.rmSync(file(), { force: true });
  avatars.clear();
  state = blank();
  push();
  log('discord vocal : déconnecté, identifiants effacés');
});
ipcMain.handle('discord:voiceCmd', async (_e, o) => {
  const c = rpc;
  if (!c || state.status !== 'ready' || !o) return false;
  try {
    if (o.cmd === 'settings') {
      // valeurs voulues (pas une bascule) : deux clics rapides donnent bien l'état du dernier clic
      const s = o.set || {}, args = {};
      for (const k of ['mute', 'deaf']) if (typeof s[k] === 'boolean') args[k] = s[k];
      const vs = await c.request('SET_VOICE_SETTINGS', args);
      set({ mute: !!vs.mute, deaf: !!vs.deaf });
    } else if (o.cmd === 'leave') {
      await c.request('SELECT_VOICE_CHANNEL', { channel_id: null });
      await setChannel(c, null);
    } else if (o.cmd === 'volume') {
      const volume = Math.max(0, Math.min(200, Math.round(Number(o.volume) || 0)));
      await c.request('SET_USER_VOICE_SETTINGS', { user_id: String(o.id), volume });
      const m = state.members.find((x) => x.id === o.id);
      if (m) set({ members: state.members.map((x) => (x === m ? { ...m, volume } : x)) });
    }
    return true;
  } catch (e) { log('discord vocal :', o.cmd, e.message); return false; }
});

app.whenReady().then(async () => {
  await load();
  state = blank();
  push();
  const tick = () => { if (creds && state.status === 'closed' && !running && inDock()) start(false); };
  timers.every(10e3, tick);
  setTimeout(tick, 2000);
});
