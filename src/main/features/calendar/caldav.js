'use strict';
// iCloud en lecture et écriture (CalDAV) avec un mot de passe pour app (appleid.apple.com → Connexion et sécurité).
// Identifiant, mot de passe et calendrier choisi : chiffrés (safeStorage) dans <userData>/icloud-caldav.bin,
// jamais dans config.json, jamais exportés, jamais écrits dans le journal.
// Découverte : current-user-principal → calendar-home-set → calendriers qui acceptent des événements (VEVENT).
const fs = require('fs');
const path = require('path');
const { app, ipcMain, net, safeStorage } = require('electron');
const { log } = require('../../core/log');
const ical = require('./ical');

const BASE = process.env.AYBAR_CALDAV_URL || 'https://caldav.icloud.com/';
const COLOR = '#ff9f0a';
const file = () => path.join(app.getPath('userData'), 'icloud-caldav.bin');

let creds = null;   // { user, pass, home, cal: { url, name, color } }
let cache = null;   // { at, events, error }

async function save() { fs.writeFileSync(file(), await safeStorage.encryptStringAsync(JSON.stringify(creds)), { mode: 0o600 }); }
const loaded = (async () => {
  await app.whenReady();
  if (!fs.existsSync(file())) return;
  try { creds = JSON.parse((await safeStorage.decryptStringAsync(fs.readFileSync(file()))).result); }
  catch (e) { log('icloud : identifiants illisibles', e.message); }
})();

// Requête WebDAV authentifiée : { status, text } ; erreur réseau : exception
async function dav(method, url, { body, depth, type = 'application/xml; charset=utf-8', headers = {}, auth = creds } = {}) {
  const h = { Authorization: 'Basic ' + Buffer.from(`${auth.user}:${auth.pass}`).toString('base64'), 'User-Agent': 'AyBar', ...headers };
  if (body) h['Content-Type'] = type;
  if (depth != null) h.Depth = String(depth);
  const res = await net.fetch(url, { method, headers: h, body, signal: AbortSignal.timeout(20e3) });
  return { status: res.status, text: await res.text() };
}

// Petit lecteur de « multistatus » : préfixes d'espace de noms quelconques (d:, D:, cal:…)
const tag = (name) => new RegExp(`<(?:[\\w-]+:)?${name}\\b[^>]*?(?:/>|>([\\s\\S]*?)</(?:[\\w-]+:)?${name}>)`, 'i');
const inner = (xml, name) => { const m = tag(name).exec(xml); return m ? (m[1] || '').trim() : null; };
const xmlText = (s) => String(s || '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#13;/g, '\r').replace(/&amp;/g, '&');
const responses = (xml) => xml.split(/<(?:[\w-]+:)?response\b[^>]*>/i).slice(1).map((r) => ({ href: xmlText(inner(r, 'href')), xml: r }));
const hrefIn = (xml, name, base) => { const p = inner(xml, name); const h = p && inner(p, 'href'); return h ? new URL(xmlText(h), base).href : null; };

const PROPFIND = (props) => `<?xml version="1.0" encoding="utf-8"?><d:propfind xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav" xmlns:a="http://apple.com/ns/ical/"><d:prop>${props}</d:prop></d:propfind>`;

function why(status, e) {
  if (status === 401 || status === 403) return 'Identifiant Apple ou mot de passe pour app refusé. Utilise un mot de passe pour app (appleid.apple.com), pas ton mot de passe Apple.';
  if (status) return `iCloud répond « erreur ${status} ». Réessaie plus tard.`;
  return /TimeoutError|aborted/i.test(String(e && e.name) + String(e && e.message)) ? 'iCloud ne répond pas. Réessaie plus tard.' : 'Pas de connexion à iCloud (vérifie internet).';
}

// Découverte des calendriers d'un compte : { home, calendars: [{ url, name, color }] } ou { error }
async function discover(auth) {
  try {
    let r = await dav('PROPFIND', BASE, { auth, depth: 0, body: PROPFIND('<d:current-user-principal/>') });
    if (r.status !== 207) return { error: why(r.status) };
    const principal = hrefIn(r.text, 'current-user-principal', BASE);
    if (!principal) return { error: 'Compte iCloud introuvable sur ce serveur.' };
    r = await dav('PROPFIND', principal, { auth, depth: 0, body: PROPFIND('<c:calendar-home-set/>') });
    if (r.status !== 207) return { error: why(r.status) };
    const home = hrefIn(r.text, 'calendar-home-set', principal);
    if (!home) return { error: 'Calendriers iCloud introuvables.' };
    r = await dav('PROPFIND', home, { auth, depth: 1, body: PROPFIND('<d:displayname/><d:resourcetype/><a:calendar-color/><c:supported-calendar-component-set/>') });
    if (r.status !== 207) return { error: why(r.status) };
    const calendars = responses(r.text).filter((x) => /<(?:[\w-]+:)?calendar\b/i.test(inner(x.xml, 'resourcetype') || '')
      && (!inner(x.xml, 'supported-calendar-component-set') || /VEVENT/i.test(x.xml)))
      .map((x) => ({ url: new URL(x.href, home).href, name: xmlText(inner(x.xml, 'displayname')) || 'Calendrier', color: (xmlText(inner(x.xml, 'calendar-color')) || '').slice(0, 7) || COLOR }));
    return calendars.length ? { home, calendars } : { error: 'Aucun calendrier iCloud ne peut recevoir d\'événements.' };
  } catch (e) { return { error: why(0, e) }; }
}

const ymd = (d) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
// Événements du calendrier choisi (même forme que les abonnements iCal), gardés 15 min
async function events(force, from, to) {
  await loaded;
  if (!creds) return { events: [] };
  if (!force && cache && Date.now() - cache.at < 15 * 60e3) return cache;
  const body = `<?xml version="1.0" encoding="utf-8"?><c:calendar-query xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav"><d:prop><d:getetag/><c:calendar-data/></d:prop>
    <c:filter><c:comp-filter name="VCALENDAR"><c:comp-filter name="VEVENT"><c:time-range start="${ymd(from)}" end="${ymd(to)}"/></c:comp-filter></c:comp-filter></c:filter></c:calendar-query>`;
  let error = '', out = [];
  try {
    const r = await dav('REPORT', creds.cal.url, { depth: 1, body });
    if (r.status !== 207) error = why(r.status);
    else for (const x of responses(r.text)) {
      const data = xmlText(inner(x.xml, 'calendar-data'));
      if (!data) continue;
      const href = new URL(x.href, creds.cal.url).href;
      for (const ev of ical.parse(data, from, to)) out.push({ ...ev, cal: 'iCloud · ' + creds.cal.name, color: creds.cal.color, href });
    }
  } catch (e) { error = why(0, e); }
  if (error && (!cache || cache.error !== error)) log('icloud', error); // une ligne quand l'erreur apparaît ou change
  cache = { at: Date.now(), events: error && cache ? cache.events : out, error };
  return cache;
}

const pub = () => (creds ? { configured: true, user: creds.user, cal: creds.cal, calendars: creds.calendars || [] } : { configured: false });
ipcMain.handle('caldav:state', async () => { await loaded; return pub(); });
ipcMain.handle('caldav:connect', async (_e, { user, pass }) => {
  user = String(user || '').trim(); pass = String(pass || '').replace(/\s+/g, '');
  if (!user || !pass) return { error: 'Entre ton identifiant Apple et un mot de passe pour app.' };
  const d = await discover({ user, pass });
  if (d.error) return d;
  creds = { user, pass, home: d.home, cal: d.calendars[0], calendars: d.calendars };
  await save(); cache = null;
  log('icloud connecté', d.calendars.length + ' calendrier(s)');
  return pub();
});
ipcMain.handle('caldav:pick', async (_e, url) => {
  const cal = creds && (creds.calendars || []).find((c) => c.url === url);
  if (!cal) return pub();
  creds.cal = cal; await save(); cache = null;
  return pub();
});
ipcMain.handle('caldav:logout', () => { creds = null; cache = null; fs.rmSync(file(), { force: true }); return pub(); });
// Écriture : un événement = un fichier .ics nommé d'après son UID ; suppression par son adresse (href)
ipcMain.handle('caldav:put', async (_e, { uid, ics }) => {
  await loaded;
  if (!creds) return { error: 'iCloud n\'est pas connecté.' };
  try {
    const r = await dav('PUT', new URL(encodeURIComponent(uid) + '.ics', creds.cal.url).href, { body: ics, type: 'text/calendar; charset=utf-8', headers: { 'If-None-Match': '*' } });
    if (r.status >= 300) return { error: why(r.status) };
  } catch (e) { return { error: why(0, e) }; }
  cache = null;
  return { ok: true };
});
ipcMain.handle('caldav:delete', async (_e, href) => {
  await loaded;
  if (!creds || !String(href).startsWith(new URL('/', creds.cal.url).href)) return { error: 'Événement iCloud inconnu.' };
  try {
    const r = await dav('DELETE', href);
    if (r.status >= 300 && r.status !== 404) return { error: why(r.status) };
  } catch (e) { return { error: why(0, e) }; }
  cache = null;
  return { ok: true };
});

module.exports = { events };
