"""Vraie mise à jour (CI Windows) : installe l'ancienne version publiée (AYBAR_FROM, ex. 1.0.4), la lance,
vérifie qu'elle trouve la dernière version des Releases, la télécharge, l'installe (comme « Mettre à jour » dans
Réglages), puis que la nouvelle version est installée et relancée. Rien à faire à la main."""
import json, os, subprocess, sys, time
sys.stdout.reconfigure(errors='replace')  # journal en UTF-8, console de la CI en cp1252

APPDATA = os.environ['APPDATA']
DATA = os.path.join(APPDATA, 'AyBar')
LOG = os.path.join(DATA, 'aybar.log')
CFG = os.path.join(DATA, 'config.json')
DIR = os.path.join(os.environ['LOCALAPPDATA'], 'Programs', 'AyBar')
EXE = os.path.join(DIR, 'AyBar.exe')
OLD, NEW = os.environ['AYBAR_FROM'], os.environ['AYBAR_TO']
fails = []


def expect(name, ok, detail=''):
    print(('OK   ' if ok else 'FAIL ') + name + (f'  ({detail})' if detail else ''), flush=True)
    if not ok: fails.append(name)


def log():
    try: return open(LOG, encoding='utf8', errors='replace').read()
    except OSError: return ''


def wait(cond, secs):
    for _ in range(int(secs)):
        if cond(): return True
        time.sleep(1)
    return cond()


def version():
    r = subprocess.run(['powershell', '-NoProfile', '-Command', f"(Get-Item '{EXE}').VersionInfo.ProductVersion"], capture_output=True, text=True)
    return r.stdout.strip()


# 1. Ancienne version installée
r = subprocess.run([f'AyBar-Setup-{OLD}.exe', '/S'], timeout=180)
expect(f'installation de {OLD}', r.returncode == 0 and os.path.exists(EXE), f'code {r.returncode}')
time.sleep(3)
subprocess.run('taskkill /f /im AyBar.exe', shell=True, capture_output=True)
time.sleep(2)
expect(f'version installée = {OLD}', version().startswith(OLD), version())
os.makedirs(DATA, exist_ok=True)
json.dump({'taskbarMode': 'hide', 'welcomed': True}, open(CFG, 'w', encoding='utf8'))

# 2. Lancement : vérifie, télécharge puis installe (comme le bouton « Mettre à jour »)
# une note écrite avant la mise à jour (stockage local de l'ancienne version) doit être là après
js = ("localStorage.setItem('ay.notes', JSON.stringify('Note avant MAJ')); window.ay.checkUpdate(); let n = 0; const t = setInterval(async () => { const s = await window.ay.getUpdate();"
      " if (s.status === 'ready' || s.status === 'error' || ++n > 240) { clearInterval(t); console.warn('MAJ', JSON.stringify(s));"
      " if (s.status === 'ready') setTimeout(() => window.ay.installUpdate(), 2000); } }, 1000); 0")
SHOT = os.path.join(os.environ.get('RUNNER_TEMP', os.environ['TEMP']), 'maj.png')   # AYBAR_SNAPSHOT : nécessaire pour lancer le JS de test
subprocess.Popen([EXE], env={**os.environ, 'AYBAR_SNAPSHOT': SHOT, 'AYBAR_SNAPSHOT_QUIT': '0', 'AYBAR_SNAPSHOT_JS': js}, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
expect('mise à jour trouvée et téléchargée', wait(lambda: f'mise à jour prête {NEW}' in log() and 'MAJ' in log(), 300), [l for l in log().splitlines() if 'MAJ' in l or 'mise à jour' in l][-3:])
info = next((l for l in log().splitlines() if 'MAJ' in l), '')
expect(f'version proposée = {NEW}', '"status":"ready"' in info and f'"version":"{NEW}"' in info, info[-300:])

# 3. Installation silencieuse puis AyBar relancé en nouvelle version
ok = wait(lambda: version().startswith(NEW), 180)
expect(f'version installée = {NEW}', ok, version())
relaunched = wait(lambda: 'aybar.exe' in subprocess.run('tasklist /fi "imagename eq AyBar.exe" /nh', shell=True, capture_output=True, text=True).stdout.lower(), 60)
expect('AyBar relancé après la mise à jour', relaunched)
time.sleep(10)
print(log()[-2500:])

# 4. La note d'avant la mise à jour est toujours là (nouvelle version relancée, stockage local relu)
subprocess.run([EXE, '--quit'], timeout=60, capture_output=True)
time.sleep(3)
subprocess.run('taskkill /f /im AyBar.exe', shell=True, capture_output=True)
subprocess.Popen([EXE], env={**os.environ, 'AYBAR_SNAPSHOT': SHOT, 'AYBAR_SNAPSHOT_QUIT': '0',
                             'AYBAR_SNAPSHOT_JS': "console.warn('NOTE-MAJ', localStorage.getItem('ay.notes')); 0"}, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
wait(lambda: 'NOTE-MAJ' in log(), 60)
line = next((l for l in log().splitlines() if 'NOTE-MAJ' in l), '')
expect('note écrite avant la mise à jour toujours là', 'Note avant MAJ' in line, line[-200:])
notes_md = os.path.join(DATA, 'notes.md')
print('RELEVE copie notes.md :', open(notes_md, encoding='utf8').read()[:80] if os.path.exists(notes_md) else 'absente (version sans copie sur le disque)', flush=True)

subprocess.run([EXE, '--quit'], timeout=60, capture_output=True)
time.sleep(3)
subprocess.run('taskkill /f /im AyBar.exe', shell=True, capture_output=True)
un = os.path.join(DIR, 'Uninstall AyBar.exe')
if os.path.exists(un): subprocess.run([un, '/S'], timeout=120)
print('\n' + ('Tout est bon.' if not fails else 'ÉCHECS : ' + ', '.join(fails)))
sys.exit(1 if fails else 0)
