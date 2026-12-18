'use strict';
// Journal simple dans %APPDATA%/aybar/aybar.log
const fs = require('fs');
const path = require('path');
const { app } = require('electron');

let lines = 0;
const logFile = () => path.join(app.getPath('userData'), 'aybar.log');
function log(...a) {
  const line = `[${new Date().toISOString()}] ${a.map((x) => (x instanceof Error ? x.stack : typeof x === 'object' ? JSON.stringify(x) : x)).join(' ')}\n`;
  try {
    fs.appendFileSync(logFile(), line);
    if (++lines % 500 === 0 && fs.statSync(logFile()).size > 5e6) fs.renameSync(logFile(), logFile().replace(/\.log$/, '.old.log')); // PC allumé des semaines
  } catch {}
}
// Nouvelle séance : la précédente est gardée dans aybar.old.log (un souci vu avant un redémarrage reste lisible)
function resetLog() {
  try { fs.renameSync(logFile(), logFile().replace(/\.log$/, '.old.log')); } catch {}
  try { fs.writeFileSync(logFile(), ''); } catch {}
}
console.error = (...a) => log('ERR', ...a);

module.exports = { log, resetLog, logFile };
