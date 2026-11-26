'use strict';
// Lecture des raccourcis Windows (.lnk). shell.readShortcutLink est synchrone et peut prendre jusqu'à
// 100 ms : chaque raccourci n'est relu que s'il a changé (date de modification).
const fs = require('fs');
const { shell } = require('electron');

const cache = new Map();   // chemin -> { mt, link }
const MAX = 2000;

// -> { target, args, icon, ... } ou null
function readLink(p, mtime) {
  let mt = mtime;
  if (mt == null) { try { mt = fs.statSync(p).mtimeMs; } catch { return null; } }
  const c = cache.get(p);
  if (c && c.mt === mt) return c.link;
  let link = null;
  try { link = shell.readShortcutLink(p); } catch {}
  if (cache.size > MAX) cache.clear();
  cache.set(p, { mt, link });
  return link;
}

module.exports = { readLink };
