// Faux Discord pour les tests (Linux) : RPC local sur <dossier>/discord-ipc-0 (handshake, AUTHORIZE, salon de 3 personnes,
// parole, arrivées / départs, micro, sourdine, volume, quitter) et faux échange OAuth2 en HTTP (AYBAR_DISCORD_TOKEN_URL).
// Usage : node scripts/fake-discord.js <dossier>   (ou require : start(dossier) dans smoke.js)
'use strict';
const fs = require('fs');
const http = require('http');
const net = require('net');
const path = require('path');

const CLIENT_ID = '123456789012345678', SECRET = 'secret-de-test';
const user = (id, username, global_name) => ({ id, username, global_name, discriminator: '0', avatar: null });
const ME = user('100', 'ayman', 'Ayman');

function frame(op, data) {
  const body = Buffer.from(JSON.stringify(data)), head = Buffer.alloc(8);
  head.writeInt32LE(op, 0); head.writeInt32LE(body.length, 4);
  return Buffer.concat([head, body]);
}

// expired : le premier AUTHENTICATE est refusé (jeton expiré côté Discord), AyBar doit le renouveler
async function start(dir, { expired = false, port = 0 } = {}) {
  fs.mkdirSync(dir, { recursive: true });
  const sockPath = path.join(dir, 'discord-ipc-0');
  fs.rmSync(sockPath, { force: true });
  const seen = [];   // commandes reçues (le test vérifie AUTHORIZE, volumes…)
  const settings = { mute: false, deaf: false };
  const members = [
    { user: ME, nick: null, volume: 100, mute: false, voice_state: { mute: false, deaf: false, self_mute: false, self_deaf: false } },
    { user: user('200', 'lina', 'Lina'), nick: 'Lina 🎮', volume: 100, mute: false, voice_state: { mute: false, deaf: false, self_mute: false, self_deaf: false } },
    { user: user('300', 'tom', null), nick: null, volume: 100, mute: false, voice_state: { mute: false, deaf: false, self_mute: true, self_deaf: false } },
  ];
  let channel = { id: '900', name: 'Général', type: 2, guild_id: '42' };
  const clients = new Set();
  const subs = new Map(); // socket -> Set d'événements

  const dispatch = (evt, data) => { for (const s of clients) if (subs.get(s).has(evt)) s.write(frame(1, { cmd: 'DISPATCH', evt, data })); };
  const server = net.createServer((s) => {
    let buf = Buffer.alloc(0), ok = false;
    clients.add(s); subs.set(s, new Set());
    s.on('close', () => { clients.delete(s); subs.delete(s); });
    s.on('error', () => {});
    s.on('data', (d) => {
      buf = Buffer.concat([buf, d]);
      while (buf.length >= 8 && buf.length >= 8 + buf.readInt32LE(4)) {
        const op = buf.readInt32LE(0), len = buf.readInt32LE(4), msg = JSON.parse(buf.subarray(8, 8 + len).toString());
        buf = buf.subarray(8 + len);
        if (op === 0) {
          if (msg.client_id !== CLIENT_ID) { s.end(frame(2, { code: 4000, message: 'Invalid Client ID' })); return; }
          ok = true;
          s.write(frame(1, { cmd: 'DISPATCH', evt: 'READY', data: { v: 1, user: ME, config: {} } }));
          continue;
        }
        if (!ok || op !== 1) continue;
        seen.push(msg.cmd + (msg.evt ? ' ' + msg.evt : ''));
        const reply = (data) => s.write(frame(1, { cmd: msg.cmd, evt: msg.evt || null, nonce: msg.nonce, data }));
        const error = (code, message) => s.write(frame(1, { cmd: msg.cmd, evt: 'ERROR', nonce: msg.nonce, data: { code, message } }));
        const a = msg.args || {};
        switch (msg.cmd) {
          case 'AUTHORIZE': setTimeout(() => reply({ code: 'code-de-test' }), 300); break;
          case 'AUTHENTICATE': if (a.access_token === 'jeton-acces' && !expired) reply({ user: ME, scopes: ['rpc'], expires: new Date(Date.now() + 6e8).toISOString() }); else error(4009, 'Invalid access token'); break;
          case 'SUBSCRIBE': subs.get(s).add(msg.evt); reply({ evt: msg.evt }); break;
          case 'UNSUBSCRIBE': subs.get(s).delete(msg.evt); reply({ evt: msg.evt }); break;
          case 'GET_VOICE_SETTINGS': reply({ ...settings }); break;
          case 'GET_SELECTED_VOICE_CHANNEL': reply(channel && { ...channel, voice_states: members }); break;
          case 'GET_CHANNEL': reply({ ...channel, voice_states: members }); break;
          case 'GET_GUILD': reply({ id: a.guild_id, name: 'Les copains', icon_url: null }); break;
          case 'SET_VOICE_SETTINGS': // réponse après 250 ms, comme un vrai Discord chargé : le panneau ne doit pas l'attendre
            Object.assign(settings, 'mute' in a ? { mute: a.mute } : {}, 'deaf' in a ? { deaf: a.deaf } : {});
            setTimeout(() => { reply({ ...settings }); dispatch('VOICE_SETTINGS_UPDATE', { ...settings }); }, 250);
            break;
          case 'SET_USER_VOICE_SETTINGS': {
            const m = members.find((x) => x.user.id === a.user_id);
            if (m && a.volume != null) m.volume = a.volume;
            seen.push(`volume ${a.user_id} ${a.volume}`);
            reply({ user_id: a.user_id, volume: a.volume });
            break;
          }
          case 'SELECT_VOICE_CHANNEL':
            channel = a.channel_id ? channel : null;
            reply(channel); dispatch('VOICE_CHANNEL_SELECT', { channel_id: channel && channel.id, guild_id: channel && channel.guild_id });
            break;
          default: error(4002, 'Invalid command ' + msg.cmd);
        }
      }
    });
  });
  await new Promise((r) => server.listen(sockPath, r));

  // faux échange OAuth2 (code d'autorisation, renouvellement)
  const tokens = http.createServer((req, res) => {
    let body = '';
    req.on('data', (d) => { body += d; });
    req.on('end', () => {
      const f = Object.fromEntries(new URLSearchParams(body));
      seen.push('token ' + f.grant_type);
      expired = false;
      const good = f.client_id === CLIENT_ID && f.client_secret === SECRET && (f.grant_type === 'authorization_code' ? f.code === 'code-de-test' : f.refresh_token === 'jeton-renouv');
      res.writeHead(good ? 200 : 401, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(good ? { access_token: 'jeton-acces', refresh_token: 'jeton-renouv', expires_in: 604800, token_type: 'Bearer', scope: 'rpc identify' } : { error: 'invalid_client' }));
    });
  });
  await new Promise((r) => tokens.listen(port, '127.0.0.1', r));

  return {
    CLIENT_ID, SECRET, seen,
    tokenUrl: `http://127.0.0.1:${tokens.address().port}/api/oauth2/token`,
    join: (id, name) => {
      const m = { user: user(id, name.toLowerCase(), name), nick: null, volume: 100, mute: false, voice_state: { mute: false, deaf: false, self_mute: false, self_deaf: false } };
      members.push(m); dispatch('VOICE_STATE_CREATE', m);
    },
    part: (id) => {
      const i = members.findIndex((m) => m.user.id === id);
      if (i >= 0) dispatch('VOICE_STATE_DELETE', members.splice(i, 1)[0]);
    },
    speak: (id, on) => dispatch(on ? 'SPEAKING_START' : 'SPEAKING_STOP', { user_id: id, channel_id: channel && channel.id }),
    close: () => { for (const s of clients) s.destroy(); server.close(); tokens.close(); fs.rmSync(sockPath, { force: true }); },
  };
}

module.exports = { start };

if (require.main === module) {
  start(process.argv[2] || '/tmp/fake-discord').then((f) => {
    console.log(`faux Discord : ${process.argv[2] || '/tmp/fake-discord'}/discord-ipc-0, AYBAR_DISCORD_TOKEN_URL=${f.tokenUrl}`);
    setInterval(() => { f.speak('200', true); setTimeout(() => f.speak('200', false), 1500); }, 3000);
  });
}
