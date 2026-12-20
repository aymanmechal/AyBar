'use strict';
// Lancement de commandes ponctuelles (PowerShell, reg, netsh...) HORS du fil principal.
// Sous Windows, créer un processus (CreateProcess + antivirus) peut bloquer plusieurs secondes : fait dans
// le fil principal, ça figerait la barre (clics, survol, appels natifs). Un seul worker, créé à la demande,
// s'en charge ; il s'arrête tout seul après 30 s sans travail.
const { Worker } = require('worker_threads');

const WORKER = `
const { parentPort } = require('worker_threads');
const { execFile } = require('child_process');
parentPort.on('message', ({ id, file, args, timeout, env }) => {
  try {
    execFile(file, args, { windowsHide: true, timeout, env, maxBuffer: 32 * 1024 * 1024, encoding: 'utf8' },
      (err, out, errOut) => parentPort.postMessage({ id, ok: !err, out: String(out || ''), err: String(errOut || (err && err.message) || '') }));
  } catch (e) { parentPort.postMessage({ id, ok: false, out: '', err: e.message }); }
});`;

let worker = null, idle = null, nextId = 1;
const pending = new Map();

function getWorker() {
  clearTimeout(idle);
  if (worker) return worker;
  worker = new Worker(WORKER, { eval: true });
  worker.unref();
  worker.on('message', ({ id, ok, out, err }) => {
    const p = pending.get(id);
    if (!p) return;
    pending.delete(id);
    p({ ok, out, err });
    armIdle();
  });
  const dead = () => { worker = null; for (const p of pending.values()) p({ ok: false, out: '' }); pending.clear(); };
  worker.on('error', dead);
  worker.on('exit', dead);
  return worker;
}
function armIdle() {
  clearTimeout(idle);
  if (!pending.size) idle = setTimeout(() => { if (worker && !pending.size) worker.terminate(); }, 30e3);
}

// run('reg', ['query', ...]) -> { ok, out, err }   (env : environnement du processus, celui d'AyBar par défaut)
function run(file, args = [], timeout = 15000, env = undefined) {
  return new Promise((resolve) => {
    const id = nextId++;
    pending.set(id, resolve);
    try { getWorker().postMessage({ id, file, args, timeout, env }); } catch { pending.delete(id); resolve({ ok: false, out: '' }); }
  });
}

// Commande PowerShell ponctuelle, sortie texte (UTF-8). Sans le PSModulePath hérité : lancé depuis PowerShell 7 (pwsh),
// AyBar le transmettrait, et Windows PowerShell 5.1 chargerait les modules de pwsh (Get-AuthenticodeSignature absent).
const PS_ENV = Object.fromEntries(Object.entries(process.env).filter(([k]) => k.toLowerCase() !== 'psmodulepath'));
function psOut(script, timeout = 15000) {
  script = '[Console]::OutputEncoding=[Text.Encoding]::UTF8\n' + script;   // accents corrects
  const enc = Buffer.from(script, 'utf16le').toString('base64');
  return run('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', enc], timeout, PS_ENV).then((r) => r.out);
}

function stop() { if (worker) worker.terminate(); }

module.exports = { run, psOut, stop, PS_ENV };
