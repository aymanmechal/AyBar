// Pont vers le helper PowerShell (appels Win32 sans module natif à compiler).
const { spawn } = require('child_process');
const path = require('path');
const readline = require('readline');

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
    this.proc = exe
      ? spawn(exe, [mode], { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] })
      : spawn('powershell.exe', ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script], {
        windowsHide: true,
        stdio: ['pipe', 'pipe', 'pipe'],
      });
    this.proc.stdin.setDefaultEncoding('utf8');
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
      console.error('[helper] exit', why);
      // l'hôte natif n'a pas démarré (antivirus, fichier bloqué...) : retour définitif à PowerShell
      if (this.native && !ready) Native.noExe = true;
      for (const p of this.pending.values()) p.reject(new Error('helper exited'));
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
    if (this.stopped) throw new Error('helper arrêté');
    await this.start();
    if (!this.proc || this.proc.stdin.writableEnded) throw new Error('helper arrêté');
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => { this.pending.delete(id); reject(new Error('timeout ' + cmd)); }, timeoutMs);
      this.pending.set(id, {
        resolve: (v) => { clearTimeout(t); resolve(v); },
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
Native.exe = null;    // chemin de aybar-native.exe (fixé par main.js)
Native.gate = null;   // promesse : hôte natif prêt (ou abandonné)
Native.noExe = false; // repli PowerShell
