'use strict';
// Spotify sans compte développeur : liens spotify: ouverts dans l'app puis lecture lancée (voir playPage),
// nom et pochette d'une playlist épinglée lus par l'oEmbed public d'open.spotify.com (aucune connexion).
const fs = require('fs');
const os = require('os');
const path = require('path');
const { app, ipcMain, shell, net, nativeImage } = require('electron');
const { log } = require('../../core/log');
const S = require('../../core/state');
const native = require('../../platform/native');

const TYPES = 'playlist|album|artist|track|show|episode';
// lien collé (open.spotify.com, éventuellement /intl-fr/, ou spotify:type:id, ou l'ancien spotify:user:x:playlist:id)
function parseLink(text) {
  const s = String(text || '').trim();
  const m = new RegExp(`open\\.spotify\\.com/(?:intl-[\\w-]+/)?(?:user/[^/]+/)?(${TYPES})/([A-Za-z0-9]{10,40})`).exec(s)
    || new RegExp(`^spotify:(?:user:[^:]+:)?(${TYPES}):([A-Za-z0-9]{10,40})$`).exec(s);
  return m ? { type: m[1], id: m[2], uri: `spotify:${m[1]}:${m[2]}` } : null;
}

// Spotify installé : version classique (%APPDATA%\Spotify), Microsoft Store, ou Linux (paquet, snap, flatpak)
function installed() {
  if (native.Native.fake) return !process.env.AYBAR_FAKE_NOSPOTIFY;
  const home = os.homedir();
  const l = process.platform === 'win32'
    ? [path.join(process.env.APPDATA || '', 'Spotify', 'Spotify.exe'), path.join(process.env.LOCALAPPDATA || '', 'Microsoft', 'WindowsApps', 'Spotify.exe')]
    : ['/usr/bin/spotify', '/usr/local/bin/spotify', '/snap/bin/spotify', '/var/lib/flatpak/app/com.spotify.Client', path.join(home, '.local/share/flatpak/app/com.spotify.Client')];
  // l'alias du Microsoft Store (WindowsApps) est un point d'analyse : existsSync le voit absent, lstat non
  const here = (p) => { try { fs.lstatSync(p); return true; } catch { return false; } };
  // Store, installation dans un autre dossier… : le lien spotify: est déclaré au système dès que l'app est installée
  let proto = '';
  try { proto = app.getApplicationNameForProtocol('spotify://'); } catch { /* système sans association */ }
  return l.some(here) || !!proto || running();
}
const running = () => S.windows.some((w) => /(^|[\\/])spotify(\.exe)?$/i.test(w.path || ''));

ipcMain.handle('spotify:info', () => ({ installed: installed(), running: running() }));

// Windows : rien ne lance une playlist sans l'API web (« :play » ne marche que pour un titre ou un album, et la touche
// Lecture relance l'ancienne file). AyBar ouvre la page, puis actionne son bouton « Lire <nom> » par l'accessibilité
// de Spotify (sans le passer au premier plan), et attend que sa session média joue un autre titre.
// Chromium construit l'arbre d'accessibilité de la page environ 1 s après la première demande, puis la page se charge
const STEP = 400, WAIT = 8000, WAIT_COLD = 12000; // Spotify fermé : démarrage de l'app en plus
const ALIASES = { 'spotify:collection:tracks': ['Liked Songs'] }; // Spotify en anglais
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const spotSession = async () => {
  const r = await native.sys.call('media', {}, 6000).catch(() => null);
  return (r && r.sessions || []).find((s) => /spotify/i.test(s.app)) || null;
};
async function playPage(uri, name, cold) {
  const t0 = Date.now(), ms = () => Date.now() - t0;
  const before = await spotSession();
  await shell.openExternal(uri);
  const names = [name, ...(ALIASES[uri] || [])].filter(Boolean);
  let button = '';
  while (ms() < (cold ? WAIT_COLD : WAIT)) {
    await sleep(STEP);
    if (!button) {
      const w = S.windows.find((x) => /(^|[\\/])spotify(\.exe)?$/i.test(x.path || ''));
      if (w) button = await native.sys.call('spotify-play', { hwnd: w.hwnd, names }, 5000).catch(() => '') || '';
      if (button) log('spotify', `bouton « ${button} » actionné à ${ms()} ms`);
      continue;
    }
    const s = await spotSession();
    if (s && s.playing && (!before || !before.playing || s.title !== before.title)) { log('spotify', `lecture confirmée à ${ms()} ms`); return true; }
  }
  log('spotify', button ? `lecture non confirmée après ${ms()} ms` : `aucun bouton de lecture trouvé en ${ms()} ms`);
  return false;
}

// Ouvre une adresse spotify: dans l'app (la lance si besoin) et lance la lecture (sauf une recherche).
// Linux : OpenUri du lecteur MPRIS, qui lance aussi la lecture.
ipcMain.handle('spotify:open', async (_e, uri, name) => {
  if (!/^spotify:[a-z]+:\S+$/.test(String(uri))) return { ok: false };
  if (!installed()) return { ok: false, absent: true };
  const search = uri.startsWith('spotify:search:');
  if (native.Native.linux && running() && !search) {
    const played = await native.sys.call('media-cmd', { cmd: 'open', id: 'org.mpris.MediaPlayer2.spotify', val: uri }, 4000).catch(() => false);
    if (played) return { ok: true, played: true };
  }
  try {
    if (native.Native.linux || search) { await shell.openExternal(uri); return { ok: true, played: false }; }
    return { ok: true, played: await playPage(uri, String(name || ''), !running()) };
  } catch (e) { log('spotify', e.message); return { ok: false }; }
});

// Mode simulé : réponse locale (aucun réseau), pochette dessinée
const fakeEmbed = (l) => ({
  title: `Playlist simulée ${l.id.slice(0, 4)}`,
  art: 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="#c8b400"/><rect y="40" width="64" height="24" fill="#1a1a1a"/></svg>`),
});
// Nom et pochette (petite, en JPEG dans la config) d'un lien collé
ipcMain.handle('spotify:pin', async (_e, text) => {
  const l = parseLink(text);
  if (!l) return { error: 'link' };
  if (native.Native.fake) return { uri: l.uri, type: l.type, name: fakeEmbed(l).title, art: fakeEmbed(l).art };
  try {
    const res = await net.fetch(`https://open.spotify.com/oembed?url=${encodeURIComponent(`https://open.spotify.com/${l.type}/${l.id}`)}`, { headers: { 'User-Agent': 'AyBar' } });
    if (res.status === 404 || res.status === 400) return { error: 'missing' };
    if (!res.ok) throw new Error('oEmbed ' + res.status);
    const o = await res.json();
    let art = '';
    if (o.thumbnail_url) {
      const img = await net.fetch(o.thumbnail_url);
      if (img.ok) art = 'data:image/jpeg;base64,' + nativeImage.createFromBuffer(Buffer.from(await img.arrayBuffer())).resize({ width: 160, quality: 'best' }).toJPEG(84).toString('base64');
    }
    return { uri: l.uri, type: l.type, name: String(o.title || '').slice(0, 120), art };
  } catch (e) {
    log('spotify', e.message);
    return { error: 'net' };
  }
});
