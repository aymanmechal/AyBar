'use strict';
// iCloud avec un mot de passe pour app (appleid.apple.com → Connexion et sécurité) : calendriers en lecture et écriture
// (CalDAV) et anniversaires des contacts en lecture seule (CardDAV).
// Identifiant, mot de passe et calendriers cochés : chiffrés (safeStorage) dans <userData>/icloud-caldav.bin,
// jamais dans config.json, jamais exportés, jamais écrits dans le journal. Les contacts restent en mémoire.
// Découverte : current-user-principal → calendar-home-set (addressbook-home-set) → calendriers (carnets d'adresses).
const fs = require('fs');
const path = require('path');
const { app, ipcMain, net, safeStorage } = require('electron');
const { log } = require('../../core/log');
const ical = require('./ical');

const BASE = process.env.AYBAR_CALDAV_URL || 'https://caldav.icloud.com/';
const CARD_BASE = process.env.AYBAR_CARDDAV_URL || 'https://contacts.icloud.com/';
const COLOR = '#ff9f0a';
const HOUR = 3600e3;
const file = () => path.join(app.getPath('userData'), 'icloud-caldav.bin');

// { user, pass, home, calendars: [{ url, name, color }], on: [url cochées], write: url, birthdays: bool }
let creds = null;
let cache = null;   // événements des calendriers cochés : { at, events, error, ok }
let found = 0;      // dernière relecture de la liste des calendriers
let cards = null;   // contacts : { at, byHref: Map(href → { etag, text }), error }

async function save() { fs.writeFileSync(file(), await safeStorage.encryptStringAsync(JSON.stringify(creds)), { mode: 0o600 }); }
const loaded = (async () => {
  await app.whenReady();
  if (!fs.existsSync(file())) return;
  try { creds = JSON.parse((await safeStorage.decryptStringAsync(fs.readFileSync(file()))).result); }
  catch (e) { log('icloud : identifiants illisibles', e.message); return; }
  // ancien format : un seul calendrier choisi (cal) → seul calendrier coché, et celui qui reçoit les nouveaux événements
  if (!creds.on) {
    creds.on = creds.cal ? [creds.cal.url] : [];
    creds.write = creds.on[0] || '';
    creds.birthdays = true;
    delete creds.cal;
    await save();
  }
})();

// Requête WebDAV authentifiée : { status, text } ; erreur réseau : exception
async function dav(method, url, { body, depth, type = 'application/xml; charset=utf-8', headers = {}, auth = creds } = {}) {
  const h = { Authorization: 'Basic ' + Buffer.from(`${auth.user}:${auth.pass}`).toString('base64'), 'User-Agent': 'AyBar', ...headers };
  if (body) h['Content-Type'] = type;
  if (depth != null) h.Depth = String(depth);
  const res = await net.fetch(url, { method, headers: h, body, signal: AbortSignal.timeout(20e3) });
  return { status: res.status, text: await res.text(), etag: res.headers.get('etag') || '' };
}

// Petit lecteur de « multistatus » : préfixes d'espace de noms quelconques (d:, D:, cal:…)
const tag = (name) => new RegExp(`<(?:[\\w-]+:)?${name}\\b[^>]*?(?:/>|>([\\s\\S]*?)</(?:[\\w-]+:)?${name}>)`, 'i');
const inner = (xml, name) => { const m = tag(name).exec(xml); return m ? (m[1] || '').trim() : null; };
const xmlText = (s) => String(s || '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#13;/g, '\r').replace(/&amp;/g, '&');
const xmlEsc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const responses = (xml) => xml.split(/<(?:[\w-]+:)?response\b[^>]*>/i).slice(1).map((r) => ({ href: xmlText(inner(r, 'href')), xml: r }));
const hrefIn = (xml, name, base) => { const p = inner(xml, name); const h = p && inner(p, 'href'); return h ? new URL(xmlText(h), base).href : null; };
const isA = (x, type) => new RegExp(`<(?:[\\w-]+:)?${type}\\b`, 'i').test(inner(x.xml, 'resourcetype') || '');

const NS = 'xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav" xmlns:card="urn:ietf:params:xml:ns:carddav" xmlns:a="http://apple.com/ns/ical/" xmlns:cs="http://calendarserver.org/ns/"';
// PROPFIND attendu en 207 ; sinon exception portant le code HTTP
async function propfind(url, depth, props, auth = creds) {
  const r = await dav('PROPFIND', url, { auth, depth, body: `<?xml version="1.0" encoding="utf-8"?><d:propfind ${NS}><d:prop>${props}</d:prop></d:propfind>` });
  if (r.status !== 207) throw Object.assign(new Error('HTTP ' + r.status), { status: r.status });
  return r.text;
}
// Dossier d'un service (calendar-home-set ou addressbook-home-set) à partir de l'adresse de base
async function homeOf(base, prop, auth = creds) {
  const principal = hrefIn(await propfind(base, 0, '<d:current-user-principal/>', auth), 'current-user-principal', base);
  return principal && hrefIn(await propfind(principal, 0, `<${prop}/>`, auth), prop.split(':')[1], principal);
}

function why(status, e) {
  if (status === 401 || status === 403) return 'Identifiant Apple ou mot de passe pour app refusé. Utilise un mot de passe pour app (appleid.apple.com), pas ton mot de passe Apple.';
  if (status) return `iCloud répond « erreur ${status} ». Réessaie plus tard.`;
  return /TimeoutError|aborted/i.test(String(e && e.name) + String(e && e.message)) ? 'iCloud ne répond pas. Réessaie plus tard.' : 'Pas de connexion à iCloud (vérifie internet).';
}

// Calendriers d'événements d'un compte : { home, calendars: [{ url, name, color }] } ou { error }
async function discover(auth) {
  try {
    const home = await homeOf(BASE, 'c:calendar-home-set', auth);
    if (!home) return { error: 'Calendriers iCloud introuvables sur ce serveur.' };
    const xml = await propfind(home, 1, '<d:displayname/><d:resourcetype/><a:calendar-color/><c:supported-calendar-component-set/>', auth);
    const calendars = responses(xml).filter((x) => isA(x, 'calendar') && (!inner(x.xml, 'supported-calendar-component-set') || /VEVENT/i.test(x.xml)))
      .map((x) => ({ url: new URL(x.href, home).href, name: xmlText(inner(x.xml, 'displayname')) || 'Calendrier', color: (xmlText(inner(x.xml, 'calendar-color')) || '').slice(0, 7) || COLOR }));
    return calendars.length ? { home, calendars } : { error: 'Aucun calendrier iCloud ne peut recevoir d\'événements.' };
  } catch (e) { return { error: why(e.status, e) }; }
}

// Liste relue au plus une fois par heure : un calendrier apparu côté iCloud est proposé non coché, un disparu est retiré
async function refreshList() {
  found = Date.now();
  const d = await discover(creds);
  if (d.error) return;
  const before = JSON.stringify(creds);
  const urls = new Set(d.calendars.map((c) => c.url));
  creds.calendars = d.calendars;
  creds.on = creds.on.filter((u) => urls.has(u));
  if (!creds.on.includes(creds.write)) creds.write = creds.on[0] || '';
  if (JSON.stringify(creds) !== before) { await save(); cache = null; }
}

const ymd = (d) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
// Événements des calendriers cochés (même forme que les abonnements iCal), gardés `ttl` ms ; un calendrier n'est relu
// en entier que si son « ctag » a changé (une petite requête sinon), et un calendrier illisible garde ses événements
const ctags = new Map(); // url du calendrier → { tag, day, events }
async function calendarEvents(force, from, to, ttl) {
  if (!force && cache && Date.now() - cache.at < ttl) return cache;
  const day = from.toDateString();
  const body = `<?xml version="1.0" encoding="utf-8"?><c:calendar-query ${NS}><d:prop><d:getetag/><c:calendar-data/></d:prop>
    <c:filter><c:comp-filter name="VCALENDAR"><c:comp-filter name="VEVENT"><c:time-range start="${ymd(from)}" end="${ymd(to)}"/></c:comp-filter></c:comp-filter></c:filter></c:calendar-query>`;
  const read = await Promise.all(creds.calendars.filter((c) => creds.on.includes(c.url)).map(async (cal) => {
    try {
      const was = ctags.get(cal.url);
      let tag = '';
      try { tag = xmlText(inner(await propfind(cal.url, 0, '<cs:getctag/>'), 'getctag')) || ''; } catch { /* pas de ctag : lecture complète */ }
      if (tag && was && was.tag === tag && was.day === day) return { cal, events: was.events };
      const r = await dav('REPORT', cal.url, { depth: 1, body });
      if (r.status !== 207) return { cal, error: why(r.status) };
      const events = [];
      for (const x of responses(r.text)) {
        const data = xmlText(inner(x.xml, 'calendar-data'));
        if (!data) continue;
        const href = new URL(x.href, cal.url).href;
        for (const ev of ical.parse(data, from, to)) events.push({ ...ev, cal: cal.name, calUrl: cal.url, color: cal.color, href });
      }
      if (tag) ctags.set(cal.url, { tag, day, events });
      return { cal, events };
    } catch (e) { return { cal, error: why(0, e) }; }
  }));
  const error = (read.find((x) => x.error) || {}).error || '';
  if (error && (!cache || cache.error !== error)) log('icloud', error); // une ligne quand l'erreur apparaît ou change
  const events = read.flatMap((x) => x.events || (cache ? cache.events.filter((e) => e.href.startsWith(x.cal.url)) : []));
  cache = { at: Date.now(), events, error, ok: error ? (cache && cache.ok) || 0 : Date.now() };
  return cache;
}

// Une fiche réduite à son nom et sa date de naissance (format .vcf, lu par le rendu) ; vide sans date de naissance
function keep(vcard) {
  const lines = vcard.replace(/\r\n/g, '\n').replace(/\n[ \t]/g, '').split('\n').filter((l) => /^(BEGIN|END|(item\d+\.)?(FN|N|BDAY))[;:]/i.test(l));
  return lines.some((l) => /^(item\d+\.)?BDAY/i.test(l)) ? lines.join('\r\n') : '';
}
// Anniversaires des contacts : relus au plus une fois par heure (15 min après une erreur) ; seules les fiches
// nouvelles ou modifiées (etag) sont téléchargées
async function contacts() {
  if (cards && Date.now() - cards.at < (cards.error ? 15 * 60e3 : HOUR)) return cards;
  const prev = cards ? cards.byHref : new Map(), byHref = new Map();
  let error = '';
  try {
    const home = await homeOf(CARD_BASE, 'card:addressbook-home-set');
    if (!home) throw new Error('Contacts iCloud introuvables sur ce serveur.');
    const books = responses(await propfind(home, 1, '<d:resourcetype/>')).filter((x) => isA(x, 'addressbook')).map((x) => new URL(x.href, home).href);
    for (const book of books) {
      const need = [];
      for (const x of responses(await propfind(book, 1, '<d:getetag/><d:resourcetype/>'))) {
        if (isA(x, 'collection')) continue;
        const href = new URL(x.href, book).href, etag = xmlText(inner(x.xml, 'getetag')), old = prev.get(href);
        if (old && etag && old.etag === etag) byHref.set(href, old); else need.push(x.href);
      }
      for (let i = 0; i < need.length; i += 200) {
        const hrefs = need.slice(i, i + 200).map((h) => `<d:href>${xmlEsc(h)}</d:href>`).join('');
        const r = await dav('REPORT', book, { depth: 1, body: `<?xml version="1.0" encoding="utf-8"?><card:addressbook-multiget ${NS}><d:prop><d:getetag/><card:address-data/></d:prop>${hrefs}</card:addressbook-multiget>` });
        if (r.status !== 207) throw Object.assign(new Error('HTTP ' + r.status), { status: r.status });
        for (const x of responses(r.text)) {
          const data = xmlText(inner(x.xml, 'address-data'));
          if (data) byHref.set(new URL(x.href, book).href, { etag: xmlText(inner(x.xml, 'getetag')), text: keep(data) });
        }
      }
    }
  } catch (e) { error = e.status || !/introuvables/.test(e.message) ? why(e.status, e) : e.message; }
  if (error && (!cards || cards.error !== error)) log('icloud contacts', error); // jamais de nom de contact
  cards = { at: Date.now(), byHref: error ? prev : byHref, error };
  return cards;
}

// Pour l'agenda : événements des calendriers cochés, fiches .vcf des contacts qui ont une date de naissance
async function events(force, from, to, ttl) {
  await loaded;
  if (!creds) return { events: [], vcf: '' };
  if (force || Date.now() - found > HOUR) await refreshList();
  const [ev, ct] = await Promise.all([calendarEvents(force, from, to, ttl), creds.birthdays ? contacts() : null]);
  return { events: ev.events, error: ev.error, vcf: ct ? [...ct.byHref.values()].map((c) => c.text).filter(Boolean).join('\r\n') : '', contactsError: ct ? ct.error : '' };
}

// État montré au rendu (sans le mot de passe)
function pub() {
  if (!creds) return { configured: false };
  const st = cache && { ok: cache.ok, count: cache.events.length, error: cache.error };
  const ct = creds.birthdays && cards && { count: [...cards.byHref.values()].filter((c) => c.text).length, error: cards.error, at: cards.at };
  return { configured: true, user: creds.user, calendars: creds.calendars.map((c) => ({ ...c, on: creds.on.includes(c.url) })), write: creds.write, birthdays: creds.birthdays, status: st || null, contacts: ct || null };
}
ipcMain.handle('caldav:state', async () => { await loaded; return pub(); });
ipcMain.handle('caldav:connect', async (_e, { user, pass }) => {
  user = String(user || '').trim(); pass = String(pass || '').replace(/\s+/g, '');
  if (!user || !pass) return { error: 'Entre ton identifiant Apple et un mot de passe pour app.' };
  const d = await discover({ user, pass });
  if (d.error) return d;
  // première connexion : tous les calendriers d'événements cochés
  creds = { user, pass, home: d.home, calendars: d.calendars, on: d.calendars.map((c) => c.url), write: d.calendars[0].url, birthdays: true };
  await save(); cache = null; cards = null; found = Date.now();
  log('icloud connecté', d.calendars.length + ' calendrier(s)');
  return pub();
});
// Cases cochées, calendrier des nouveaux événements, anniversaires des contacts
ipcMain.handle('caldav:set', async (_e, p) => {
  await loaded;
  if (!creds) return pub();
  if (Array.isArray(p.on)) { creds.on = creds.calendars.map((c) => c.url).filter((u) => p.on.includes(u)); cache = null; }
  if (p.write && creds.on.includes(p.write)) creds.write = p.write;
  if (!creds.on.includes(creds.write)) creds.write = creds.on[0] || '';
  if (typeof p.birthdays === 'boolean' && p.birthdays !== creds.birthdays) { creds.birthdays = p.birthdays; cards = null; }
  await save();
  return pub();
});
ipcMain.handle('caldav:logout', () => { creds = null; cache = null; cards = null; fs.rmSync(file(), { force: true }); return pub(); });
// Écriture : un événement = un fichier .ics nommé d'après son UID, dans le calendrier choisi ; suppression par son adresse (href)
ipcMain.handle('caldav:put', async (_e, { uid, ics }) => {
  await loaded;
  if (!creds) return { error: 'iCloud n\'est pas connecté.' };
  if (!creds.write) return { error: 'Coche au moins un calendrier iCloud (Calendriers).' };
  try {
    const r = await dav('PUT', new URL(encodeURIComponent(uid) + '.ics', creds.write).href, { body: ics, type: 'text/calendar; charset=utf-8', headers: { 'If-None-Match': '*' } });
    if (r.status >= 300) return { error: why(r.status) };
  } catch (e) { return { error: why(0, e) }; }
  cache = null;
  return { ok: true };
});
// Modification d'un événement simple (titre, jour, heure) : le fichier est relu puis renvoyé avec If-Match, pour ne pas
// écraser un changement fait entre-temps sur l'iPhone
ipcMain.handle('caldav:update', async (_e, { href, title, date, time }) => {
  await loaded;
  if (!creds || !creds.calendars.some((c) => String(href).startsWith(c.url))) return { error: 'Événement iCloud inconnu.' };
  if (!String(title || '').trim() || !/^\d{4}-\d{2}-\d{2}$/.test(date) || (time && !/^\d{2}:\d{2}$/.test(time))) return { error: 'Titre, jour ou heure invalide.' };
  try {
    const g = await dav('GET', href);
    if (g.status === 404) return { error: 'Cet événement n\'existe plus dans iCloud. Actualise l\'agenda.' };
    if (g.status >= 300) return { error: why(g.status) };
    const ics = ical.edit(g.text, { title: String(title).trim(), date, time: time || '' });
    if (!ics) return { error: 'Cet événement se répète : modifie-le dans Calendrier sur ton iPhone, ton Mac ou icloud.com.' };
    const r = await dav('PUT', href, { body: ics, type: 'text/calendar; charset=utf-8', headers: g.etag ? { 'If-Match': g.etag } : {} });
    if (r.status === 412) return { error: 'Il vient d\'être modifié ailleurs. Actualise l\'agenda puis réessaie.' };
    if (r.status >= 300) return { error: why(r.status) };
  } catch (e) { return { error: why(0, e) }; }
  cache = null;
  log('icloud : événement modifié');
  return { ok: true };
});
ipcMain.handle('caldav:delete', async (_e, href) => {
  await loaded;
  if (!creds || !creds.calendars.some((c) => String(href).startsWith(c.url))) return { error: 'Événement iCloud inconnu.' };
  try {
    const r = await dav('DELETE', href);
    if (r.status >= 300 && r.status !== 404) return { error: why(r.status) };
  } catch (e) { return { error: why(0, e) }; }
  cache = null;
  return { ok: true };
});

Object.assign(module.exports, { events, pub });
