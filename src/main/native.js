// Pont vers le helper PowerShell (appels Win32 sans module natif à compiler).
const { spawn } = require('child_process');
const path = require('path');
const readline = require('readline');

class Native {
  constructor() {
    this.proc = null;
    this.pending = new Map();
    this.nextId = 1;
    this.readyPromise = null;
  }

  start() {
    if (this.readyPromise) return this.readyPromise;
    const script = path.join(__dirname, 'helper.ps1').replace('app.asar', 'app.asar.unpacked');
    this.proc = spawn('powershell.exe', ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script], {
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    this.proc.stdin.setDefaultEncoding('utf8');
    const rl = readline.createInterface({ input: this.proc.stdout });

    this.readyPromise = new Promise((resolve) => {
      rl.on('line', (line) => {
        let msg;
        try { msg = JSON.parse(line); } catch { return; }
        if (msg.ready) return resolve();
        const p = this.pending.get(msg.id);
        if (!p) return;
        this.pending.delete(msg.id);
        msg.ok ? p.resolve(msg.result) : p.reject(new Error(msg.error));
      });
    });

    this.proc.stderr.on('data', (d) => console.error('[helper]', d.toString()));
    this.proc.on('exit', (code) => {
      console.error('[helper] exit', code);
      for (const p of this.pending.values()) p.reject(new Error('helper exited'));
      this.pending.clear();
      this.proc = null;
      this.readyPromise = null;
    });
    return this.readyPromise;
  }

  async call(cmd, args = {}, timeoutMs = 8000) {
    await this.start();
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
    if (this.proc) { try { this.proc.stdin.end(); this.proc.kill(); } catch {} }
  }
}

module.exports = new Native();
