// Faux serveurs de calendrier pour les tests (smoke.js) : un abonnement iCal comme celui de Google (/basic.ics, avec
// X-WR-CALNAME) et un iCloud CalDAV : découverte (principal → calendar-home-set → calendriers), REPORT, PUT, DELETE,
// avec un identifiant et un mot de passe pour app vérifiés (Basic).
// Usage : node scripts/fake-calendar.js   (ou require : start() dans smoke.js)
'use strict';
const http = require('http');

const USER = 'lea@icloud.test', PASS = 'abcd-efgh-ijkl-mnop';
const pad = (n) => String(n).padStart(2, '0');
const stamp = (d) => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(d.getHours())}${pad(d.getMinutes())}00`;
const inDays = (n, h, m = 0) => { const d = new Date(); d.setDate(d.getDate() + n); d.setHours(h, m, 0, 0); return d; };
const vevent = (uid, title, start, extra = []) => ['BEGIN:VEVENT', 'UID:' + uid, 'SUMMARY:' + title, 'DTSTART:' + stamp(start), 'DTEND:' + stamp(new Date(start.getTime() + 36e5)), ...extra, 'END:VEVENT'];
const vcal = (name, evs) => ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Google Inc//Google Calendar 70.9054//EN', ...(name ? ['X-WR-CALNAME:' + name] : []), ...evs.flat(), 'END:VCALENDAR'].join('\r\n') + '\r\n';
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const ms = (rs) => `<?xml version="1.0" encoding="UTF-8"?>\n<multistatus xmlns="DAV:" xmlns:C="urn:ietf:params:xml:ns:caldav">${rs.map(([href, props]) =>
  `<response><href>${href}</href><propstat><prop>${props}</prop><status>HTTP/1.1 200 OK</status></propstat></response>`).join('')}</multistatus>`;

function start({ port = 0 } = {}) {
  const seen = [];
  const store = new Map([['/123/calendars/home/diner.ics', vcal('', [vevent('diner', 'Dîner chez Paul', inDays(2, 20))])]]);
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      const p = decodeURIComponent(req.url.split('?')[0]);
      seen.push(`${req.method} ${p}`);
      const send = (code, text = '', type = 'application/xml; charset=utf-8') => { res.writeHead(code, { 'Content-Type': type }); res.end(text); };
      if (p === '/basic.ics') return send(200, vcal('Perso (test)', [vevent('banque', 'Rendez-vous banque', inDays(1, 10)),
        vevent('club', 'Club lecture', inDays(-40, 18, 30), ['RRULE:FREQ=MONTHLY;BYDAY=2TU']), vevent('annule', 'Annulé', inDays(1, 11), ['STATUS:CANCELLED'])]), 'text/calendar');
      if (p === '/page.html') return send(200, '<html>Connexion</html>', 'text/html');
      if (!p.startsWith('/123') && p !== '/') return send(404, 'Not Found', 'text/plain');
      const auth = Buffer.from(String(req.headers.authorization || '').replace(/^Basic /, ''), 'base64').toString();
      if (auth !== `${USER}:${PASS}`) return send(401, 'Unauthorized', 'text/plain');
      const base = `http://127.0.0.1:${server.address().port}`;
      if (req.method === 'PROPFIND' && p === '/') return send(207, ms([['/', '<current-user-principal><href>/123/principal/</href></current-user-principal>']]));
      // comme iCloud : le dossier des calendriers est sur un autre hôte (adresse complète)
      if (req.method === 'PROPFIND' && p === '/123/principal/') return send(207, ms([[p, `<C:calendar-home-set><href>${base}/123/calendars/</href></C:calendar-home-set>`]]));
      if (req.method === 'PROPFIND' && p === '/123/calendars/') return send(207, ms([
        [p, '<resourcetype><collection/></resourcetype><displayname>Calendriers</displayname>'],
        ['/123/calendars/home/', '<resourcetype><collection/><C:calendar/></resourcetype><displayname>Maison</displayname><calendar-color xmlns="http://apple.com/ns/ical/">#FF2968FF</calendar-color><C:supported-calendar-component-set><C:comp name="VEVENT"/></C:supported-calendar-component-set>'],
        ['/123/calendars/tasks/', '<resourcetype><collection/><C:calendar/></resourcetype><displayname>Rappels</displayname><C:supported-calendar-component-set><C:comp name="VTODO"/></C:supported-calendar-component-set>'],
        ['/123/calendars/inbox/', '<resourcetype><collection/><C:schedule-inbox/></resourcetype>'],
      ]));
      if (req.method === 'REPORT' && p === '/123/calendars/home/') {
        return send(207, ms([...store].map(([href, ics]) => [href, `<getetag>"1"</getetag><C:calendar-data>${esc(ics)}</C:calendar-data>`])));
      }
      if (req.method === 'PUT' && p.startsWith('/123/calendars/home/')) {
        if (req.headers['if-none-match'] === '*' && store.has(p)) return send(412);
        store.set(p, body);
        return send(201);
      }
      if (req.method === 'DELETE' && store.has(p)) { store.delete(p); return send(204); }
      send(404, 'Not Found', 'text/plain');
    });
  });
  return new Promise((done) => server.listen(port, '127.0.0.1', () => {
    const url = `http://127.0.0.1:${server.address().port}`;
    done({ url, icsUrl: url + '/basic.ics', caldavUrl: url + '/', USER, PASS, seen, store, close: () => server.close() });
  }));
}

module.exports = { start };
if (require.main === module) start({ port: +process.argv[2] || 0 }).then((s) => console.log(`faux calendriers : ${s.icsUrl} · AYBAR_CALDAV_URL=${s.caldavUrl}`));
