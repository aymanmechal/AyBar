// Gestion de la barre des tâches Windows : masquage au lancement, restauration à la fermeture.
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { app } = require('electron');
const native = require('./native');
const { PS_ENV } = require('../core/proc');

const ABS_AUTOHIDE = 1;

const stateFile = () => path.join(app.getPath('userData'), 'taskbar-original.json');
// État d'origine de la barre, gardé tant qu'AyBar la modifie (s'il existe au lancement, c'est qu'on a planté)
const savedOriginal = () => { try { return JSON.parse(fs.readFileSync(stateFile(), 'utf8')).state; } catch { return null; } };

let guardTimer = null;
// Les changements s'enchaînent un par un : deux réglages rapprochés ne lancent jamais deux gardiens
let chain = Promise.resolve();
const queue = (fn) => (chain = chain.then(fn, fn));

function apply(mode) { return queue(() => doApply(mode)); }
async function doApply(mode) {
  clearInterval(guardTimer); guardTimer = null;
  if (mode !== 'hide') await native.call('taskbar-guard', { on: false }).catch(() => {});
  if (mode === 'off') return doRestore();
  if (savedOriginal() == null) fs.writeFileSync(stateFile(), JSON.stringify({ state: Number(await native.call('taskbar-get')) }));
  await native.call('taskbar-set', { state: ABS_AUTOHIDE });
  if (mode === 'hide') {
    await native.call('taskbar-show', { show: false });
    // Le helper recache la barre dès qu'Explorer la réaffiche (hook d'événements).
    // Le gardien est réarmé seulement si le helper a redémarré (nouvelle génération) : un appel toutes les 3 s
    // reposait aussi le crochet clavier. Explorer relancé est suivi par le helper lui-même.
    // restore : état d'origine, que le helper remet lui-même si AyBar est tué ou plante (fin de son entrée)
    let armed = -1;
    const guard = async () => {
      if (armed === native.gen) return;
      const gen = native.gen;
      await native.call('taskbar-guard', { on: true, restore: savedOriginal() }).then(() => { if (gen === native.gen) armed = gen; }, () => {});
    };
    await guard();
    guardTimer = setInterval(guard, 3000);
  } else {
    await native.call('taskbar-show', { show: true });
  }
}

function restore() { return queue(doRestore); }
async function doRestore() {
  clearInterval(guardTimer); guardTimer = null;
  await native.call('taskbar-guard', { on: false }).catch(() => {});
  const original = savedOriginal();
  if (original == null) return; // AyBar n'a jamais touché la barre : le réglage de l'utilisateur reste tel quel
  try {
    const shown = await native.call('taskbar-restore', { state: original }, 5000);
    if (!shown) console.error('barre Windows rendue mais pas encore visible');
    fs.unlinkSync(stateFile());
  } catch (e) { console.error('restore taskbar', e); } // fichier gardé : réessayé au prochain lancement
}

// Arrêt ou déconnexion de Windows : rien d'asynchrone n'aboutit, la barre est rendue par un hôte lancé exprès
function restoreSync() {
  clearInterval(guardTimer);
  const original = savedOriginal();
  if (original == null || !native.Native.windows) return;
  // le helper en cours coupe son gardien et rend la barre en voyant son entrée fermée (sinon il recacherait la barre)
  try { if (native.proc) native.proc.stdin.end(); } catch {}
  const input = [{ id: 1, cmd: 'taskbar-guard', args: { on: false } }, { id: 2, cmd: 'taskbar-restore', args: { state: original } }].map((l) => JSON.stringify(l)).join('\n') + '\n';
  const script = path.join(__dirname, 'helper.ps1').replace('app.asar', 'app.asar.unpacked');
  const [exe, args] = native.Native.exe && !native.Native.noExe ? [native.Native.exe, ['helper']]
    : ['powershell.exe', ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script]];
  // PowerShell compile son C# au départ : plus lent que l'hôte natif
  const r = spawnSync(exe, args, { input, timeout: exe === 'powershell.exe' ? 9000 : 4000, windowsHide: true, env: PS_ENV, encoding: 'utf8' });
  if (/"id":2,"ok":true/.test(r.stdout || '')) { try { fs.unlinkSync(stateFile()); } catch {} }
}

const pending = () => savedOriginal() != null;

module.exports = { apply, restore, restoreSync, pending };
