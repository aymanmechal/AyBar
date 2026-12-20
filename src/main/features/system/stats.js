'use strict';
const { ipcMain } = require('electron');
const fs = require('fs');
const os = require('os');
const native = require('../../platform/native');

// ---------------- Statistiques système ----------------
let lastCpu = os.cpus();
function cpuUsage() {
  const now = os.cpus();
  let idl = 0, total = 0;
  now.forEach((c, i) => {
    const p = lastCpu[i] || c;
    const t = (k) => c.times[k] - p.times[k];
    const tot = t('user') + t('nice') + t('sys') + t('idle') + t('irq');
    idl += t('idle'); total += tot;
  });
  lastCpu = now;
  return total > 0 ? Math.round((1 - idl / total) * 100) : 0;
}

let diskCache = { at: 0, list: [] };
async function diskInfo() {
  if (Date.now() - diskCache.at < 15e3) return diskCache.list;
  let list = [];
  try {
    list = (await native.call('volumes', {}, 6000)).map((d) => ({ letter: d.letter, label: d.label || '', total: d.total, free: d.free, removable: d.type === 'Removable' }));
  } catch {
    for (const letter of 'CDEFGH') {
      try {
        const s = await fs.promises.statfs(`${letter}:\\`);
        if (s.blocks > 0) list.push({ letter, label: '', total: s.blocks * s.bsize, free: s.bavail * s.bsize });
      } catch {}
    }
  }
  list.sort((a, b) => a.letter.localeCompare(b.letter));
  diskCache = { at: Date.now(), list };
  return list;
}
// carte graphique : mesurée seulement si un widget GPU est dans le dock (o.gpu) ; null si introuvable, undefined si non demandée
const gpuInfo = () => native.sys.call('gpu', {}, 3000).catch(() => null);
ipcMain.handle('stats', async (_e, o) => {
  const [disks, gpu] = await Promise.all([diskInfo(), o && o.gpu ? gpuInfo() : undefined]);
  return {
    cpu: cpuUsage(),
    cpuModel: os.cpus()[0]?.model || '',
    cores: os.cpus().length,
    memTotal: os.totalmem(),
    memFree: os.freemem(),
    uptime: os.uptime(),
    disks,
    gpu,
  };
});
