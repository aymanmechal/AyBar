'use strict';
// Client du RPC local de Discord : l'app Discord ouverte écoute sur un tube nommé (Windows) ou un socket Unix (Linux).
// Trame : op (int32 LE) + longueur (int32 LE) + JSON. Une connexion = un client_id (l'app Discord créée par l'utilisateur).
const net = require('net');
const path = require('path');
const { EventEmitter } = require('events');
const { randomUUID } = require('crypto');

const OP = { HANDSHAKE: 0, FRAME: 1, CLOSE: 2, PING: 3, PONG: 4 };

// Linux : dossier de session, aussi celui des paquets flatpak et snap de Discord
function pipePaths() {
  const out = [];
  for (let i = 0; i < 10; i++) {
    if (process.platform === 'win32') { out.push(`\\\\?\\pipe\\discord-ipc-${i}`); continue; }
    const base = process.env.XDG_RUNTIME_DIR || process.env.TMPDIR || '/tmp';
    for (const sub of ['', 'app/com.discordapp.Discord', 'snap.discord']) out.push(path.join(base, sub, `discord-ipc-${i}`));
  }
  return out;
}

const encode = (op, data) => {
  const body = Buffer.from(JSON.stringify(data));
  const head = Buffer.alloc(8);
  head.writeInt32LE(op, 0);
  head.writeInt32LE(body.length, 4);
  return Buffer.concat([head, body]);
};

class RpcError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

// Connexion ouverte et poignée de main faite (READY reçu). Événements : 'event' (evt, data), 'close' (code, message).
class Rpc extends EventEmitter {
  constructor(sock) {
    super();
    this.sock = sock;
    this.pending = new Map();
    this.closed = false;
    let buf = Buffer.alloc(0);
    sock.on('data', (d) => {
      buf = Buffer.concat([buf, d]);
      while (buf.length >= 8) {
        const len = buf.readInt32LE(4);
        if (buf.length < 8 + len) break;
        const op = buf.readInt32LE(0);
        let msg = null;
        try { msg = JSON.parse(buf.subarray(8, 8 + len).toString('utf8')); } catch {}
        buf = buf.subarray(8 + len);
        this.onFrame(op, msg || {});
      }
    });
    sock.on('error', () => {});
    sock.on('close', () => this.end(0, 'Discord fermé'));
  }

  onFrame(op, msg) {
    if (op === OP.PING) { this.sock.write(encode(OP.PONG, msg)); return; }
    if (op === OP.CLOSE) { this.end(msg.code, msg.message); return; }
    if (msg.nonce && this.pending.has(msg.nonce)) {
      const { ok, ko } = this.pending.get(msg.nonce);
      this.pending.delete(msg.nonce);
      if (msg.evt === 'ERROR') ko(new RpcError(msg.data && msg.data.code, (msg.data && msg.data.message) || 'Erreur Discord'));
      else ok(msg.data);
      return;
    }
    if (msg.cmd === 'DISPATCH') this.emit('event', msg.evt, msg.data || {});
  }

  request(cmd, args = {}, evt) {
    if (this.closed) return Promise.reject(new RpcError(0, 'Discord fermé'));
    const nonce = randomUUID();
    return new Promise((ok, ko) => {
      this.pending.set(nonce, { ok, ko });
      this.sock.write(encode(OP.FRAME, { cmd, args, evt, nonce }));
    });
  }

  end(code, message) {
    if (this.closed) return;
    this.closed = true;
    for (const { ko } of this.pending.values()) ko(new RpcError(code, message || 'Discord fermé'));
    this.pending.clear();
    this.sock.destroy();
    this.emit('close', code, message);
  }
}

// Premier tube qui répond (Discord, PTB et Canary ouverts en même temps prennent 0, 1, 2…).
// Rejette avec code 0 si aucun Discord n'écoute, sinon avec le code de fermeture de Discord (4000 : client_id invalide).
async function connect(clientId) {
  for (const p of pipePaths()) {
    const sock = await new Promise((ok) => {
      const s = net.connect(p);
      s.once('connect', () => ok(s));
      s.once('error', () => ok(null));
    });
    if (!sock) continue;
    const rpc = new Rpc(sock);
    return new Promise((ok, ko) => {
      const onClose = (code, message) => ko(new RpcError(code, message));
      rpc.once('close', onClose);
      rpc.once('event', (evt) => { rpc.off('close', onClose); if (evt === 'READY') ok(rpc); else { rpc.end(0); ko(new RpcError(0, 'Réponse inattendue de Discord')); } });
      sock.write(encode(OP.HANDSHAKE, { v: 1, client_id: clientId }));
    });
  }
  throw new RpcError(0, 'Discord fermé');
}

module.exports = { connect, RpcError };
