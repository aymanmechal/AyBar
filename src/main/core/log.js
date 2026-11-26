'use strict';
// Journal simple dans %APPDATA%/aybar/aybar.log
const fs = require('fs');
const path = require('path');
const { app } = require('electron');

const logFile = () => path.join(app.getPath('userData'), 'aybar.log');
function log(...a) {
  const line = `[${new Date().toISOString()}] ${a.map((x) => (x instanceof Error ? x.stack : typeof x === 'object' ? JSON.stringify(x) : x)).join(' ')}\n`;
  try { fs.appendFileSync(logFile(), line); } catch {}
}
function resetLog() { try { fs.writeFileSync(logFile(), ''); } catch {} }
console.error = (...a) => log('ERR', ...a);

module.exports = { log, resetLog, logFile };
