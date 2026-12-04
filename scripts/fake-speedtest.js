// Faux serveur de test de débit pour smoke.js : /__down?bytes=N (des zéros, envoyés par blocs de 64 Ko) et /__up
// (corps lu puis jeté), comme speed.cloudflare.com. Il ajoute les mêmes en-têtes d'identité que Cloudflare
// (IP publique, ville, fournisseur, avec des valeurs de documentation) pour vérifier qu'AyBar ne les montre nulle part.
// fail : réponse 429 (trop d'essais) à toutes les requêtes.
// Usage : node scripts/fake-speedtest.js   (ou require : start() dans smoke.js)
'use strict';
const http = require('http');

const IDENTITY = { 'cf-meta-ip': '203.0.113.77', 'cf-meta-city': 'Mont-de-Marsan', city: 'Mont-de-Marsan', 'cf-meta-asn': '64500', asn: '64500', 'cf-meta-country': 'FR' };
const BLOCK = Buffer.alloc(64 * 1024);

function start(port = 0) {
  const srv = { seen: { down: 0, up: 0 }, fail: false, IDENTITY };
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    if (srv.fail) { res.writeHead(429, IDENTITY); res.end(); return; }
    if (u.pathname === '/__down') {
      srv.seen.down++;
      let left = Math.max(0, Number(u.searchParams.get('bytes')) || 0);
      res.writeHead(200, { ...IDENTITY, 'Content-Type': 'application/octet-stream', 'Content-Length': left, 'Server-Timing': 'cfSpeedEdge;dur=1' });
      const pump = () => {
        while (left > 0) {
          const n = Math.min(left, BLOCK.length);
          left -= n;
          if (!res.write(n === BLOCK.length ? BLOCK : BLOCK.subarray(0, n))) { res.once('drain', pump); return; }
        }
        res.end();
      };
      res.on('close', () => { left = 0; });
      pump();
      return;
    }
    if (u.pathname === '/__up' && req.method === 'POST') {
      srv.seen.up++;
      req.on('data', () => {});
      req.on('end', () => { res.writeHead(200, IDENTITY); res.end(); });
      return;
    }
    res.writeHead(404); res.end();
  });
  return new Promise((resolve) => server.listen(port, '127.0.0.1', () => {
    srv.url = `http://127.0.0.1:${server.address().port}`;
    srv.close = () => new Promise((r) => { server.closeAllConnections(); server.close(r); });
    resolve(srv);
  }));
}

if (require.main === module) start(Number(process.argv[2]) || 8787).then((s) => console.log('faux test de débit sur ' + s.url));
module.exports = { start };
