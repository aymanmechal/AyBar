// Faux serveurs de calendrier pour les tests (smoke.js) : un abonnement iCal comme celui de Google (/basic.ics, avec
// X-WR-CALNAME), un iCloud CalDAV (découverte principal → calendar-home-set → calendriers, REPORT, PUT, DELETE) et
// un « ctag » par calendrier et un etag par événement (GET, PUT avec If-Match), et
// ses contacts CardDAV sous /card/ (principal → addressbook-home-set → carnet, PROPFIND des fiches, addressbook-multiget),
// avec un identifiant et un mot de passe pour app vérifiés (Basic). addCalendar() : un calendrier apparaît côté iCloud.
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
const md = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return [d.getFullYear(), pad(d.getMonth() + 1), pad(d.getDate())]; };
const vcard = (lines) => ['BEGIN:VCARD', 'VERSION:3.0', ...lines, 'END:VCARD'].join('\r\n') + '\r\n';
// contacts : avec année (AAAA-MM-JJ, AAAAMMJJ), sans année (--MMJJ, X-APPLE-OMIT-YEAR), sans date, et « Léa » (aussi créée dans AyBar)
function contacts() {
  const [, m0, d0] = md(0), [, m2, d2] = md(2), [, m3, d3] = md(3), [, m5, d5] = md(5);
  return new Map([
    ['/123/carddav/card/lea.vcf', vcard(['FN:Léa', 'N:;Léa;;;', `BDAY:2001-${m0}-${d0}`])],
    ['/123/carddav/card/marc.vcf', vcard(['FN:Marc Petit', 'N:Petit;Marc;;;', `BDAY:--${m2}${d2}`, 'TEL;TYPE=CELL:0600000000'])],
    ['/123/carddav/card/nina.vcf', vcard(['FN:Nina Roy', 'N:Roy;Nina;;;', `BDAY:1990${m3}${d3}`])],
    ['/123/carddav/card/paul.vcf', vcard(['N:Durand;Paul;;;', 'FN:Paul Durand', `item1.BDAY;X-APPLE-OMIT-YEAR=1604:1604-${m5}-${d5}`, 'PHOTO;ENCODING=b;TYPE=JPEG:' + 'A'.repeat(300)])],
    ['/123/carddav/card/sans.vcf', vcard(['FN:Sans Date', 'N:Date;Sans;;;'])],
  ]);
}
const etag = (s) => { let h = 5381; for (const ch of s) h = (h * 33 + ch.charCodeAt(0)) >>> 0; return `"${h.toString(36)}"`; };
const ms = (rs) => `<?xml version="1.0" encoding="UTF-8"?>\n<multistatus xmlns="DAV:" xmlns:C="urn:ietf:params:xml:ns:caldav" xmlns:CR="urn:ietf:params:xml:ns:carddav">${rs.map(([href, props]) =>
  `<response><href>${href}</href><propstat><prop>${props}</prop><status>HTTP/1.1 200 OK</status></propstat></response>`).join('')}</multistatus>`;

function start({ port = 0 } = {}) {
  const seen = [];
  const store = new Map([['/123/calendars/home/diner.ics', vcal('', [vevent('diner', 'Dîner chez Paul', inDays(2, 20))])],
    ['/123/calendars/work/revue.ics', vcal('', [vevent('revue', 'Revue de projet', inDays(3, 14))])]]);
  const cals = [['home', 'Maison', '#FF2968FF'], ['work', 'Travail', '#1BADF8FF']];
  const cards = contacts();
  const addCalendar = () => { cals.push(['sport', 'Sport', '#63DA38FF']); store.set('/123/calendars/sport/match.ics', vcal('', [vevent('match', 'Match de foot', inDays(4, 15))])); };
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      const p = decodeURIComponent(req.url.split('?')[0]);
      seen.push(`${req.method} ${p}`);
      const send = (code, text = '', type = 'application/xml; charset=utf-8') => { res.writeHead(code, { 'Content-Type': type }); res.end(text); };
      if (p === '/basic.ics' && req.headers['if-none-match'] === '"basic-1"') { seen.push('304 /basic.ics'); return send(304); }
      if (p === '/basic.ics') res.setHeader('ETag', '"basic-1"');
      if (p === '/basic.ics') return send(200, vcal('Perso (test)', [vevent('banque', 'Rendez-vous banque', inDays(1, 10)),
        vevent('club', 'Club lecture', inDays(-40, 18, 30), ['RRULE:FREQ=MONTHLY;BYDAY=2TU']), vevent('annule', 'Annulé', inDays(1, 11), ['STATUS:CANCELLED'])]), 'text/calendar');
      if (p === '/page.html') return send(200, '<html>Connexion</html>', 'text/html');
      if (!p.startsWith('/123') && p !== '/' && !p.startsWith('/card/')) return send(404, 'Not Found', 'text/plain');
      const auth = Buffer.from(String(req.headers.authorization || '').replace(/^Basic /, ''), 'base64').toString();
      if (auth !== `${USER}:${PASS}`) return send(401, 'Unauthorized', 'text/plain');
      const base = `http://127.0.0.1:${server.address().port}`;
      if (req.method === 'PROPFIND' && p === '/') return send(207, ms([['/', '<current-user-principal><href>/123/principal/</href></current-user-principal>']]));
      // comme iCloud : le dossier des calendriers est sur un autre hôte (adresse complète)
      if (req.method === 'PROPFIND' && p === '/123/principal/') return send(207, ms([[p, `<C:calendar-home-set><href>${base}/123/calendars/</href></C:calendar-home-set>`]]));
      if (req.method === 'PROPFIND' && p === '/123/calendars/') return send(207, ms([
        [p, '<resourcetype><collection/></resourcetype><displayname>Calendriers</displayname>'],
        ...cals.map(([id, name, color]) => [`/123/calendars/${id}/`, `<resourcetype><collection/><C:calendar/></resourcetype><displayname>${name}</displayname><calendar-color xmlns="http://apple.com/ns/ical/">${color}</calendar-color><C:supported-calendar-component-set><C:comp name="VEVENT"/></C:supported-calendar-component-set>`]),
        ['/123/calendars/tasks/', '<resourcetype><collection/><C:calendar/></resourcetype><displayname>Rappels</displayname><C:supported-calendar-component-set><C:comp name="VTODO"/></C:supported-calendar-component-set>'],
        ['/123/calendars/inbox/', '<resourcetype><collection/><C:schedule-inbox/></resourcetype>'],
      ]));
      const calOf = cals.find(([id]) => p === `/123/calendars/${id}/`);
      if (req.method === 'PROPFIND' && calOf && String(req.headers.depth) === '0' && /getctag/.test(body)) {
        return send(207, ms([[p, `<getctag xmlns="http://calendarserver.org/ns/">${etag([...store].filter(([h]) => h.startsWith(p)).flat().join())}</getctag>`]]));
      }
      if (req.method === 'GET' && store.has(p)) { res.setHeader('ETag', etag(store.get(p))); return send(200, store.get(p), 'text/calendar'); }
      if (req.method === 'REPORT' && calOf) {
        return send(207, ms([...store].filter(([href]) => href.startsWith(p)).map(([href, ics]) => [href, `<getetag>${etag(ics)}</getetag><C:calendar-data>${esc(ics)}</C:calendar-data>`])));
      }
      // contacts (CardDAV), comme contacts.icloud.com : dossier des carnets sur un autre hôte
      if (req.method === 'PROPFIND' && p === '/card/') return send(207, ms([[p, '<current-user-principal><href>/card/123/principal/</href></current-user-principal>']]));
      if (req.method === 'PROPFIND' && p === '/card/123/principal/') return send(207, ms([[p, `<CR:addressbook-home-set><href>${base}/123/carddav/</href></CR:addressbook-home-set>`]]));
      if (req.method === 'PROPFIND' && p === '/123/carddav/') return send(207, ms([[p, '<resourcetype><collection/></resourcetype>'], ['/123/carddav/card/', '<resourcetype><collection/><CR:addressbook/></resourcetype>']]));
      if (req.method === 'PROPFIND' && p === '/123/carddav/card/') {
        return send(207, ms([[p, '<resourcetype><collection/><CR:addressbook/></resourcetype>'], ...[...cards.keys()].map((href) => [href, '<getetag>"c1"</getetag><resourcetype/>'])]));
      }
      if (req.method === 'REPORT' && p === '/123/carddav/card/' && /addressbook-multiget/.test(body)) {
        const asked = [...body.matchAll(/<(?:\w+:)?href>([^<]+)</g)].map((m) => m[1]);
        seen.push('multiget ' + asked.length);
        return send(207, ms(asked.filter((h) => cards.has(h)).map((h) => [h, `<getetag>"c1"</getetag><CR:address-data>${esc(cards.get(h))}</CR:address-data>`])));
      }
      if (req.method === 'PUT' && p.startsWith('/123/calendars/')) {
        if (req.headers['if-none-match'] === '*' && store.has(p)) return send(412);
        if (req.headers['if-match'] && (!store.has(p) || req.headers['if-match'] !== etag(store.get(p)))) return send(412);
        store.set(p, body);
        return send(201);
      }
      if (req.method === 'DELETE' && store.has(p)) { store.delete(p); return send(204); }
      send(404, 'Not Found', 'text/plain');
    });
  });
  return new Promise((done) => server.listen(port, '127.0.0.1', () => {
    const url = `http://127.0.0.1:${server.address().port}`;
    done({ url, icsUrl: url + '/basic.ics', caldavUrl: url + '/', carddavUrl: url + '/card/', USER, PASS, seen, store, addCalendar, close: () => server.close() });
  }));
}

module.exports = { start };
if (require.main === module) start({ port: +process.argv[2] || 0 }).then((s) => console.log(`faux calendriers : ${s.icsUrl} · AYBAR_CALDAV_URL=${s.caldavUrl} AYBAR_CARDDAV_URL=${s.carddavUrl}`));
