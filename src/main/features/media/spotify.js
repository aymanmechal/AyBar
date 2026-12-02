'use strict';
// Spotify sans compte développeur : liens spotify: ouverts dans l'app (lecture directe quand le système le permet),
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

// Ouvre une adresse spotify: dans l'app (la lance si besoin). Linux : OpenUri du lecteur MPRIS, qui lance aussi la lecture.
// Windows n'offre rien d'équivalent sans l'API web : l'app s'ouvre sur la page, la lecture reste à lancer.
ipcMain.handle('spotify:open', async (_e, uri) => {
  if (!/^spotify:[a-z]+:\S+$/.test(String(uri))) return { ok: false };
  if (!installed()) return { ok: false, absent: true };
  if (native.Native.linux && running() && !uri.startsWith('spotify:search:')) {
    const played = await native.sys.call('media-cmd', { cmd: 'open', id: 'org.mpris.MediaPlayer2.spotify', val: uri }, 4000).catch(() => false);
    if (played) return { ok: true, played: true };
  }
  try { await shell.openExternal(uri); } catch (e) { log('spotify', e.message); return { ok: false }; }
  return { ok: true, played: false };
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
