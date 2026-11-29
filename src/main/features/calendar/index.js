'use strict';
const { ipcMain, net } = require('electron');
const { log } = require('../../core/log');
const cfg = require('../../core/config');
const { config } = cfg;
const ical = require('./ical');

// ---------------- Calendriers iCal ----------------
const icalCache = new Map(); // url -> { at, events }
async function calendarEvents(force = false) {
  const from = new Date(Date.now() - 62 * 86400e3), to = new Date(Date.now() + 400 * 86400e3);
  const out = [];
  const errors = [];
  await Promise.all((config.calendars || []).map(async (cal, i) => {
    if (!cal.url) return;
    const url = cal.url.replace(/^webcal:/i, 'https:');
    let entry = icalCache.get(url);
    if (force || !entry || Date.now() - entry.at > 15 * 60e3) {
      try {
        const res = await net.fetch(url, { headers: { 'User-Agent': 'AyBar' } });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        entry = { at: Date.now(), events: ical.parse(await res.text(), from, to) };
        icalCache.set(url, entry);
      } catch (e) {
        // échec gardé 15 min aussi : pas une ligne de journal par dock et par rafraîchissement
        if (!entry || !entry.error) log('ical', cal.name, e.message);
        entry = { at: Date.now(), events: entry ? entry.events : [], error: e.message };
        icalCache.set(url, entry);
      }
    }
    if (entry.error) errors.push({ name: cal.name || 'Calendrier ' + (i + 1), error: entry.error });
    for (const ev of entry.events) out.push({ ...ev, cal: cal.name || 'Calendrier', color: cal.color || '' });
  }));
  return { events: out, errors };
}
ipcMain.handle('calendar:events', (_e, force) => calendarEvents(!!force));

cfg.events.on('change', (p) => { if ('calendars' in p) icalCache.clear(); });

Object.assign(module.exports, { calendarEvents });
