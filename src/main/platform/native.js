// Pont vers le helper PowerShell (appels Win32 sans module natif à compiler).
const { spawn } = require('child_process');
const path = require('path');
const readline = require('readline');
const { PS_ENV } = require('../core/proc');

class Native {
  constructor(file = 'helper.ps1') {
    this.file = file;
    this.onEvent = null;   // événements spontanés du helper ({ event: ... })
    this.proc = null;
    this.pending = new Map();
    this.nextId = 1;
    this.readyPromise = null;
  }

  start() {
    if (this.readyPromise) return this.readyPromise;
    if (this.failed >= 5 && Date.now() - (this.lastTry || 0) < 60e3) return Promise.resolve(); // nouvel essai dans 1 min
    this.lastTry = Date.now();
    // attend que l'hôte natif soit prêt (compilation ou cache), pour ne pas démarrer PowerShell pour rien
    const p = Promise.resolve(Native.gate).catch(() => {}).then(() => (this.readyPromise === p ? this.spawnNow() : this.readyPromise));
    this.readyPromise = p;
    return p;
  }

  spawnNow() {
    this.gen = (this.gen || 0) + 1;
    const script = path.join(__dirname, this.file).replace('app.asar', 'app.asar.unpacked');
    // Hôte natif compilé (léger) si disponible, sinon le script PowerShell d'origine
    const exe = !Native.noExe && Native.exe;
    const mode = this.file === 'system.ps1' ? 'system' : 'helper';
    this.native = !!exe;
    const nodeHelper = Native.fake ? 'fake-helper.js' : Native.linux ? 'linux-helper.js' : null;
    this.proc = nodeHelper
      // hors Windows : helper en Node (simulé : données inventées ; Linux : commandes du système)
      ? spawn(process.execPath, [path.join(__dirname, nodeHelper).replace('app.asar', 'app.asar.unpacked'), mode], {
        stdio: ['pipe', 'pipe', 'pipe'], env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
      })
      : exe
      // detached : hors du « job » de Node, qui tue les enfants avec AyBar. Le helper survit à un AyBar tué,
      // voit la fin de stdin et rend la barre Windows (HostEnd) avant de quitter.
      ? spawn(exe, [mode], { windowsHide: true, detached: mode === 'helper', stdio: ['pipe', 'pipe', 'pipe'] })
      : spawn('powershell.exe', ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script], {
        windowsHide: true,
        env: PS_ENV,
        stdio: ['pipe', 'pipe', 'pipe'],
      });
    this.proc.stdin.setDefaultEncoding('utf8');
    // helper parti pendant une écriture (EPIPE) : la sortie du processus s'occupe du relancement
    this.proc.stdin.on('error', (e) => { if (!this.stopped) console.error('[helper] écriture impossible', this.file, e.code || e.message); }); // fermeture : normal
    const rl = readline.createInterface({ input: this.proc.stdout });
    let ready = false, done;

    this.readyPromise = new Promise((resolve) => {
      done = resolve;
      rl.on('line', (line) => {
        let msg;
        try { msg = JSON.parse(line); } catch { return; }
        if (msg.ready) { ready = true; return resolve(); }
        if (msg.event) { try { this.onEvent && this.onEvent(msg); } catch {} return; }
        const p = this.pending.get(msg.id);
        if (!p) return;
        this.pending.delete(msg.id);
        msg.ok ? p.resolve(msg.result) : p.reject(new Error(msg.error));
      });
    });

    this.proc.stderr.on('data', (d) => console.error('[helper]', d.toString()));
    const proc = this.proc;
    const gone = (why) => {
      if (this.proc !== proc) return;
      if (!this.stopped) console.error('[helper] exit', this.file, why); // arrêt volontaire (fermeture) : rien à signaler
      // l'hôte natif n'a pas démarré (antivirus, fichier bloqué...) : retour définitif à PowerShell
      if (this.native && !ready) Native.noExe = true;
      // démarrages ratés à la suite (PowerShell bloqué par l'entreprise, antivirus) : on espace les essais
      this.failed = ready ? 0 : (this.failed || 0) + 1;
      if (this.failed === 5 && Native.onBlocked) Native.onBlocked(this.file, why);
      for (const p of this.pending.values()) { if (this.stopped) p.resolve(null); else p.reject(new Error('helper exited')); }
      this.pending.clear();
      this.proc = null;
      this.readyPromise = null;
      done();
    };
    this.proc.on('exit', gone);
    this.proc.on('error', (e) => gone(e.message));
    return this.readyPromise;
  }

  async call(cmd, args = {}, timeoutMs = 8000) {
    if (this.stopped) return null; // AyBar se ferme : plus aucun appel n'aboutit, sans erreur
    const t0 = Date.now();
    await this.start();
    // parti avant d'être prêt (hôte natif refusé → PowerShell) : un second départ
    if (!this.proc && !this.stopped) await this.start();
    if (this.stopped) return null; // AyBar s'est fermé pendant l'attente du démarrage
    if (!this.proc || this.proc.stdin.writableEnded) throw new Error('helper arrêté');
    const id = this.nextId++;
    const sent = Date.now();
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => { this.pending.delete(id); reject(new Error('timeout ' + cmd)); }, timeoutMs);
      // diagnostic : un appel lent est noté dans le journal (attente de démarrage / traitement)
      const slow = () => { const ms = Date.now() - t0; if (ms > 1500 && Native.onSlow) Native.onSlow(this.file, cmd, sent - t0, Date.now() - sent); };
      this.pending.set(id, {
        resolve: (v) => { clearTimeout(t); slow(); resolve(v); },
        reject: (e) => { clearTimeout(t); reject(e); },
      });
      this.proc.stdin.write(JSON.stringify({ id, cmd, args }) + '\n');
    });
  }

  stop() {
    this.stopped = true;
    if (this.proc) { try { this.proc.stdin.end(); this.proc.kill(); } catch {} }
  }
}

module.exports = new Native();
module.exports.Native = Native;
// Second helper dédié au coin système (son, icônes cachées, réseau, média) : les appels lents ne retardent
// jamais la liste des fenêtres.
module.exports.sys = new Native('system.ps1');
Native.exe = null;    // chemin de aybar-native.exe (fixé par main.js)
Native.gate = null;   // promesse : hôte natif prêt (ou abandonné)
Native.noExe = false; // repli PowerShell
// AYBAR_FAKE=1 force le mode simulé partout (tests, CI) ; sinon Linux a son vrai helper, macOS reste simulé
Native.linux = process.platform === 'linux' && !process.env.AYBAR_FAKE; // voir linux-helper.js
Native.fake = !Native.linux && (process.platform !== 'win32' || !!process.env.AYBAR_FAKE); // voir fake-helper.js
Native.windows = !Native.fake && !Native.linux; // vrai Windows : PowerShell, registre, barre des tâches
Native.onSlow = null;  // (fichier, commande, attente ms, traitement ms) : fixé par main.js
