'use strict';
// Images fixes du panneau Média : dernière image des fenêtres qui jouent, aperçu officiel d'un live Twitch.
// Capture vide ou noire : ignorée (le panneau garde l'image d'avant, sinon le logo de l'app).
const { ipcMain, desktopCapturer, net } = require('electron');
const { log } = require('../../core/log');
const S = require('../../core/state');

// Dernière image connue des fenêtres qui jouent (hwnd -> JPEG) : Windows ne dessine plus une fenêtre réduite,
// le panneau montre alors cette image. media:get n'est appelé que si le widget Média est dans le dock :
// une capture au plus toutes les 15 s, seulement pendant une lecture dont la fenêtre est visible.
const frames = new Map();
let framesAt = 0, slowLogged = false;
// capture presque toute noire (vidéo protégée comme Netflix, fenêtre pas encore dessinée) : inutilisable
function blank(img) {
  const b = img.resize({ width: 32 }).toBitmap();
  let dark = 0;
  for (let i = 0; i < b.length; i += 4) if (Math.max(b[i], b[i + 1], b[i + 2]) < 20) dark++;
  return dark / (b.length / 4) > 0.85;
}
async function capture(hwnds, width) {
  const t = Date.now();
  try {
    const l = await desktopCapturer.getSources({ types: ['window'], thumbnailSize: { width, height: Math.round(width * 9 / 16) }, fetchWindowIcons: false });
    for (const s of l) {
      const h = Number(s.id.split(':')[1]);
      if (hwnds.includes(h) && !s.thumbnail.isEmpty() && !blank(s.thumbnail)) frames.set(h, 'data:image/jpeg;base64,' + s.thumbnail.toJPEG(82).toString('base64'));
    }
    // capture lente : signalée une fois (elle revient toutes les 15 s pendant une lecture)
    if (Date.now() - t > 300 && !slowLogged) { slowLogged = true; log('media-shot', `${l.length} fenêtres en ${Date.now() - t} ms`); }
  } catch (e) { log('media-shot', e.message); }
}
function keepFrames(sessions) {
  for (const h of frames.keys()) if (!sessions.some((s) => s.hwnd === h)) frames.delete(h);
  // musique avec pochette (Spotify…) : le panneau montre la pochette, pas besoin d'image de la fenêtre
  const want = sessions.filter((s) => s.playing && s.hwnd && !s.minimized && (s.browser || !s.art)).map((s) => s.hwnd);
  if (!want.length || Date.now() - framesAt < 15e3) return;
  framesAt = Date.now();
  capture(want, 480);
}
// Image fixe de la fenêtre qui joue (panneau ouvert) : capture d'Electron en JPEG ; fenêtre réduite : la dernière connue
ipcMain.handle('media:shot', async (_e, { hwnd, w }) => {
  const win = S.windows.find((x) => x.hwnd === hwnd);
  if (!hwnd) return null;
  if (!win || !win.minimized) await capture([hwnd], Math.max(160, Math.min(960, Math.round(w) || 480)));
  return frames.get(hwnd) || null;
});
// Aperçu officiel d'un live Twitch (640x360, renouvelé par Twitch) : chaîne hors ligne = image « 404 », ignorée
const twitch = new Map(); // login -> { at, url }
ipcMain.handle('media:twitch', async (_e, login) => {
  if (!/^[a-z0-9_]{3,25}$/.test(String(login))) return null;
  const c = twitch.get(login);
  if (c && Date.now() - c.at < 60e3) return c.url;
  let url = null;
  try {
    const res = await net.fetch(`https://static-cdn.jtvnw.net/previews-ttv/live_user_${login}-640x360.jpg?t=${Math.floor(Date.now() / 60e3)}`);
    if (res.ok && !/404_preview/.test(res.url)) url = 'data:image/jpeg;base64,' + Buffer.from(await res.arrayBuffer()).toString('base64');
  } catch (e) { log('media-twitch', e.message); }
  twitch.set(login, { at: Date.now(), url });
  return url;
});

Object.assign(module.exports, { keepFrames });
