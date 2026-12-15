'use strict';
// « Rien que Discord » (Ctrl+Alt+M) : coupe le son de toutes les apps sauf Discord, pour entendre la conversation
// par-dessus un jeu ; même raccourci pour tout remettre. Seules les apps coupées ici sont rallumées (une app déjà
// muette le reste). Windows garde la coupure d'une app d'une session à l'autre : la liste est notée dans la config
// et rallumée en quittant, ou au démarrage suivant si AyBar est tombé entre-temps.
const { app } = require('electron');
const native = require('../../platform/native');
const { config, update } = require('../../core/config');
const toasts = require('../../dock/toasts');
const { log } = require('../../core/log');

const isDiscord = (a) => /discord/i.test(`${a.name} ${a.path}`);
const set = (key, mute) => native.sys.call('audio-app', { key, vol: -1, mute: mute ? 1 : 0 }).catch(() => {});
const say = (title, body) => toasts.show({ title, body, color: '#5865f2', icon: 'headphones' }, 3500);

async function restore(quiet) {
  const keys = config.discordSolo || [];
  if (!keys.length) return;
  await Promise.all(keys.map((k) => set(k, false)));
  update({ discordSolo: [] });
  log('rien que Discord : son des apps remis', keys.length);
  if (!quiet) say('Son des apps remis', 'Toutes les apps s\'entendent de nouveau');
}

async function toggle() {
  if ((config.discordSolo || []).length) return restore();
  const full = await native.sys.call('audio-full').catch(() => null);
  const apps = (full && full.apps) || [];
  if (!apps.some(isDiscord)) { say('Discord ne fait pas de son', 'Ouvre Discord (ou rejoins un vocal), puis refais Ctrl+Alt+M'); return; }
  const keys = apps.filter((a) => !isDiscord(a) && !a.mute).map((a) => a.key);
  update({ discordSolo: keys });
  await Promise.all(keys.map((k) => set(k, true)));
  log('rien que Discord :', keys.length, 'app(s) coupée(s)');
  say('Rien que Discord', `${keys.length} app${keys.length > 1 ? 's' : ''} coupée${keys.length > 1 ? 's' : ''}. Ctrl+Alt+M pour tout remettre`);
}

app.whenReady().then(() => setTimeout(() => restore(true), 5000));
app.on('will-quit', () => { for (const k of config.discordSolo || []) set(k, false); });

module.exports = { toggle };
