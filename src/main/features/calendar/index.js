'use strict';
// Agenda : abonnements iCal (lecture seule), iCloud en lecture et écriture et anniversaires des contacts iCloud (module caldav),
// matchs des équipes suivies (features/foot, lecture seule),
// rappels Windows, export .ics des événements AyBar et import des anniversaires (.vcf).
const fs = require('fs');
const path = require('path');
const { app, ipcMain, net, dialog, Notification } = require('electron');
const { log } = require('../../core/log');
const cfg = require('../../core/config');
const { config } = cfg;
const paths = require('../../core/paths');
const dock = require('../../dock/windows');
const lueur = require('../lueur');
const ical = require('./ical');
const caldav = require('./caldav');
const foot = require('../foot');

const range = () => ({ from: new Date(Date.now() - 62 * 86400e3), to: new Date(Date.now() + 400 * 86400e3) });

// Message clair pour une erreur de téléchargement (l'utilisateur sait quoi faire)
function reason(e, status) {
  if (status === 401 || status === 403) return 'Accès refusé : le lien a été réinitialisé ou n\'est pas l\'adresse secrète. Recopie-le.';
  if (status === 404 || status === 410) return 'Lien introuvable : le calendrier a été supprimé ou son lien a changé. Recopie-le.';
  if (status) return `Le serveur du calendrier répond « erreur ${status} ». Réessaie plus tard.`;
  const m = String(e && e.message);
  if (/INTERNET_DISCONNECTED|NETWORK_CHANGED|ADDRESS_UNREACHABLE/.test(m)) return 'Pas de connexion à internet. AyBar réessaiera tout seul.';
  if (/NAME_NOT_RESOLVED|ENOTFOUND/.test(m)) return 'Serveur introuvable : vérifie le lien (ou ta connexion).';
  if (/TimeoutError|TIMED_OUT|aborted/i.test(m)) return 'Le serveur ne répond pas. AyBar réessaiera tout seul.';
  if (/CONNECTION_REFUSED|ECONNREFUSED/.test(m)) return 'Connexion refusée par le serveur du calendrier.';
  return 'Téléchargement impossible (' + m.slice(0, 80) + ').';
}

// Délai entre deux lectures des calendriers en ligne (Réglages → Actualiser les calendriers), un peu moins que
// l'intervalle du rendu pour qu'un tour ne tombe pas juste avant l'échéance
const ttl = () => Math.max(1, +config.calendarRefresh || 15) * 60e3 - 20e3;

// Télécharge un calendrier iCal : { text, tag } ou { error } ; { same: true } si le serveur dit qu'il n'a pas changé (304)
async function download(url, tag) {
  let res;
  const headers = { 'User-Agent': 'AyBar' };
  if (tag && tag.etag) headers['If-None-Match'] = tag.etag;
  if (tag && tag.modified) headers['If-Modified-Since'] = tag.modified;
  try { res = await net.fetch(url.replace(/^webcal:/i, 'https:'), { headers, signal: AbortSignal.timeout(20e3) }); }
  catch (e) { return { error: reason(e) }; }
  if (res.status === 304) return { same: true };
  if (!res.ok) return { error: reason(null, res.status) };
  const text = await res.text();
  if (!/BEGIN:VCALENDAR/.test(text)) return { error: 'Ce lien ne donne pas un calendrier. Colle l\'adresse au format iCal (elle finit souvent par .ics).' };
  return { text, tag: { etag: res.headers.get('etag') || '', modified: res.headers.get('last-modified') || '' } };
}

// ---------------- Abonnements iCal ----------------
const icalCache = new Map(); // url -> { at, events, error }
async function calendarEvents(force = false) {
  const { from, to } = range(), fromDay = from.toDateString(); // fenêtre décalée chaque jour : relecture complète
  const out = [], errors = [], status = [];
  await Promise.all((config.calendars || []).map(async (cal, i) => {
    if (!cal.url || cal.off) return;
    let entry = icalCache.get(cal.url);
    if (force || !entry || Date.now() - entry.at > ttl()) {
      const r = await download(cal.url, entry && !entry.error && entry.day === fromDay ? entry.tag : null);
      // erreur écrite une fois quand elle apparaît ou change : pas une ligne par dock et par rafraîchissement
      if (r.error && (!entry || entry.error !== r.error)) log('ical', cal.name || 'calendrier ' + (i + 1), r.error);
      if (r.same) entry = { ...entry, at: Date.now(), ok: Date.now() }; // pas changé : rien à relire
      else entry = r.error ? { at: Date.now(), events: entry ? entry.events : [], error: r.error, ok: entry && entry.ok }
        : { at: Date.now(), events: ical.parse(r.text, from, to), ok: Date.now(), tag: r.tag, day: fromDay };
      icalCache.set(cal.url, entry);
    }
    const name = cal.name || 'Calendrier ' + (i + 1);
    if (entry.error) errors.push({ name, error: entry.error });
    status.push({ url: cal.url, ok: entry.ok || 0, count: entry.events.length, error: entry.error || '' });
    for (const ev of entry.events) out.push({ ...ev, cal: name, calUrl: cal.url, color: cal.color || '' });
  }));
  const ic = await caldav.events(force, from, to, ttl());
  out.push(...ic.events, ...foot.agendaEvents());
  if (ic.error) errors.push({ name: 'iCloud', error: ic.error });
  if (ic.contactsError) errors.push({ name: 'Contacts iCloud', error: ic.contactsError });
  // vcf : fiches des contacts iCloud qui ont une date de naissance (anniversaires lus par le rendu, jamais enregistrés)
  return { events: out, errors, status, vcf: ic.vcf || '', icloud: caldav.pub() };
}
ipcMain.handle('calendar:events', (_e, force) => calendarEvents(!!force));

// Vérifie un lien avant de l'ajouter : nom du calendrier et nombre d'événements à venir
ipcMain.handle('calendar:check', async (_e, url) => {
  const r = await download(String(url || '').trim());
  if (r.error) return { error: r.error };
  const { from, to } = range();
  const events = ical.parse(r.text, from, to);
  return { name: ical.calName(r.text), count: events.length, upcoming: events.filter((e) => e.end >= Date.now()).length };
});

cfg.events.on('change', (p) => { if ('calendars' in p) icalCache.clear(); });

// ---------------- Rappels ----------------
// Notification Windows ; un clic ouvre l'agenda du dock principal
ipcMain.handle('calendar:remind', (_e, { title, body }) => {
  log('rappel affiché', Notification.isSupported() ? '(notification Windows)' : '(bulle AyBar seulement)');
  if (!Notification.isSupported()) return;
  const n = new Notification({ title, body, icon: paths.TRAY_ICON });
  n.on('click', () => dock.sendPrimary('calendar:show'));
  lueur.notifFrom('aybar:agenda', 'AyBar · Agenda', '0a84ff');
  n.on('show', () => log('rappel : notification Windows affichée'));
  n.on('failed', (_e, err) => log('rappel : notification refusée par Windows', err));
  n.show();
});

// ---------------- Export .ics / import .vcf ----------------
ipcMain.handle('calendar:export', async (e, text) => {
  const { canceled, filePath } = await dialog.showSaveDialog(dock.senderWin(e), {
    title: 'Exporter l\'agenda AyBar', defaultPath: path.join(app.getPath('documents'), 'Agenda AyBar.ics'),
    filters: [{ name: 'Calendrier iCal', extensions: ['ics'] }] });
  if (canceled || !filePath) return null;
  try { fs.writeFileSync(filePath, String(text), 'utf8'); }
  catch (err) { log('agenda : export', err.message); return { error: `Impossible d'écrire le fichier (${err.code || err.message})` }; }
  log('agenda exporté', filePath);
  return { path: filePath };
});
ipcMain.handle('calendar:importVcf', async (e) => {
  const { canceled, filePaths } = await dialog.showOpenDialog(dock.senderWin(e), {
    title: 'Importer des anniversaires (contacts .vcf)', properties: ['openFile'], filters: [{ name: 'Contacts', extensions: ['vcf'] }] });
  if (canceled || !filePaths[0]) return null;
  try { return { text: fs.readFileSync(filePaths[0], 'utf8') }; }
  catch (err) { return { error: `Impossible de lire le fichier (${err.code || err.message})` }; }
});

Object.assign(module.exports, { calendarEvents });
