"""Version installée (CI Windows) : installe AyBar-Setup en silence, lance l'app installée,
vérifie qu'elle tourne vraiment (hôte natif compilé depuis app.asar.unpacked, dock rendu, barre Windows cachée),
la ferme comme le fait l'installeur (« AyBar.exe --quit »), puis désinstalle.
Lancé après « electron-builder --win nsis ». Rien à faire à la main."""
import ctypes, glob, json, os, subprocess, sys, time, winreg

sys.stdout.reconfigure(encoding='utf-8')  # le journal contient des symboles (⚠) que cp1252 ne sait pas écrire
u = ctypes.windll.user32
APPDATA = os.environ['APPDATA']
DATA = os.path.join(APPDATA, 'AyBar')
LOG = os.path.join(DATA, 'aybar.log')
CFG = os.path.join(DATA, 'config.json')
DIR = os.path.join(os.environ['LOCALAPPDATA'], 'Programs', 'AyBar')
EXE = os.path.join(DIR, 'AyBar.exe')
SHOT = os.path.join(os.environ.get('RUNNER_TEMP', os.environ['TEMP']), 'aybar-smoke', 'installee.png')
RUN = r'Software\Microsoft\Windows\CurrentVersion\Run'
fails = []


def expect(name, ok, detail=''):
    print(('OK   ' if ok else 'FAIL ') + name + (f'  ({detail})' if detail else ''), flush=True)
    if not ok: fails.append(name)


def running(image):
    return image.lower() in subprocess.run(f'tasklist /fi "imagename eq {image}" /nh', shell=True, capture_output=True, text=True).stdout.lower()


def real_tray():
    h = 0
    while True:
        h = u.FindWindowExW(0, h, 'Shell_TrayWnd', None)
        if not h: return 0
        pid = ctypes.c_ulong(); u.GetWindowThreadProcessId(h, ctypes.byref(pid))
        if 'explorer.exe' in subprocess.run(f'tasklist /fi "pid eq {pid.value}" /nh', shell=True, capture_output=True, text=True).stdout.lower(): return h


def log_new(start):   # AyBar vide son journal au démarrage : start=0 après un lancement
    try: return open(LOG, encoding='utf8', errors='replace').read()[start:]
    except OSError: return ''


def wait(cond, secs):
    for _ in range(int(secs * 2)):
        if cond(): return True
        time.sleep(0.5)
    return cond()


subprocess.run('taskkill /f /im electron.exe', shell=True, capture_output=True)
if not real_tray():   # Explorer a pu mourir pendant robust-test (scénario 2)
    subprocess.Popen('explorer.exe'); wait(real_tray, 15)

# 1. Installation silencieuse
setup = sorted(glob.glob(os.path.join('dist', 'AyBar-Setup-*.exe')))[-1]
r = subprocess.run([setup, '/S'], timeout=180)
expect('installation silencieuse', r.returncode == 0 and os.path.exists(EXE), f'code {r.returncode}, {EXE} {os.path.exists(EXE)}')
links = [p for p in (os.path.join(os.environ['USERPROFILE'], 'Desktop', 'AyBar.lnk'),
                     os.path.join(APPDATA, r'Microsoft\Windows\Start Menu\Programs\AyBar.lnk')) if os.path.exists(p)]
expect('raccourcis Bureau et menu Démarrer', len(links) == 2, str(links))
time.sleep(3)
subprocess.run('taskkill /f /im AyBar.exe', shell=True, capture_output=True)   # « lancer après l'installation » éventuel
time.sleep(2)

# 2. Lancement de la version installée, barre Windows cachée
os.makedirs(DATA, exist_ok=True)
try: cfg = json.load(open(CFG, encoding='utf8'))
except (OSError, ValueError): cfg = {}
cfg.update(taskbarMode='hide', welcomed=True)
json.dump(cfg, open(CFG, 'w', encoding='utf8'), indent=2, ensure_ascii=False)
if os.path.exists(SHOT): os.remove(SHOT)
os.makedirs(os.path.dirname(SHOT), exist_ok=True)
mark = 0   # le journal repart de zéro au lancement
# Mises à jour : la version installée interroge les Releases GitHub (même version publiée → « À jour »)
js_maj = ("window.ay.checkUpdate(); let n = 0; const t = setInterval(async () => { const s = await window.ay.getUpdate();"
          " if (['latest', 'downloading', 'ready', 'error'].includes(s.status) || ++n > 40) { clearInterval(t); console.warn('MAJ', JSON.stringify(s)); } }, 1000); 0")
env = {**os.environ, 'AYBAR_SNAPSHOT': SHOT, 'AYBAR_SNAPSHOT_QUIT': '0',
       'AYBAR_SNAPSHOT_JS': "window.ay.getUpdate().then((s) => console.warn('INSTALLEE', JSON.stringify({ packaged: s.packaged, version: s.current, status: s.status, items: document.querySelectorAll('#dock > *').length }))); " + js_maj}
subprocess.Popen([EXE], env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
ok = wait(lambda: os.path.exists(SHOT) and 'INSTALLEE' in log_new(mark), 60)
text = log_new(mark)
info = next((l for l in text.splitlines() if 'INSTALLEE' in l), '')
items = int((info.split('"items":')[1:] or ['0'])[0].split('}')[0] or 0)
expect('version installée : démarre et affiche le dock', ok and '"packaged":true' in info and items > 3, info[-200:] or text[-600:])
native_up = wait(lambda: 'aybar-native' in subprocess.run('tasklist /nh', shell=True, capture_output=True, text=True).stdout.lower(), 30)
expect('version installée : hôte natif compilé (pas le repli PowerShell)', native_up, [l for l in log_new(mark).splitlines() if 'hôte natif' in l][-2:])
expect('version installée : barre Windows cachée', wait(lambda: not u.IsWindowVisible(real_tray()), 15), f'barre {real_tray()}')
wait(lambda: 'MAJ' in log_new(mark), 60)
maj = next((l for l in log_new(mark).splitlines() if 'MAJ' in l), '')
expect('mises à jour : la version publiée est trouvée sur GitHub', '"status":"latest"' in maj or '"status":"downloading"' in maj or '"status":"ready"' in maj, maj[-300:])
errs = [l for l in log_new(mark).splitlines() if ' ERR ' in l or 'erreur' in l.lower()]
expect('version installée : pas d\'erreur dans le journal', not errs, str(errs[:4]))

# 3. Fermeture comme l'installeur ou le désinstalleur (« --quit ») : la barre revient
subprocess.run([EXE, '--quit'], timeout=30)
expect('--quit : AyBar fermé', wait(lambda: not running('AyBar.exe'), 20))
expect('--quit : barre Windows rendue', wait(lambda: u.IsWindowVisible(real_tray()), 10), f'barre {real_tray()} ; journal : {log_new(mark).splitlines()[-12:]}')

# 4. Désinstallation silencieuse : l'app part, les données restent, plus de démarrage avec Windows
unins = os.path.join(DIR, 'Uninstall AyBar.exe')
r = subprocess.run([unins, '/S'], timeout=120)
gone = wait(lambda: not os.path.exists(EXE), 30)
try:
    with winreg.OpenKey(winreg.HKEY_CURRENT_USER, RUN) as k: run_val = winreg.QueryValueEx(k, 'AyBar')[0]
except OSError: run_val = ''
expect('désinstallation silencieuse', r.returncode == 0 and gone and not run_val, f'code {r.returncode}, exe parti {gone}, Run {run_val!r}')
expect('désinstallation : réglages et données gardés', os.path.exists(CFG))
expect('désinstallation : barre Windows visible', u.IsWindowVisible(real_tray()))

print(f'{len(fails)} echec(s) : {fails}' if fails else 'Tout est bon.')
sys.exit(1 if fails else 0)
