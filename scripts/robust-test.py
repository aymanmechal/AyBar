"""Tests de robustesse d'AyBar sur un vrai Windows (CI) : barre Windows, Explorer, rendu, fin de session, démarrage.

Chaque scénario lance AyBar, provoque un incident réel et vérifie l'état de Windows :
  1. « Barre Windows : visible » ne touche pas au masquage automatique choisi dans Windows ;
  2. Explorer redémarré : l'espace réservé et la barre cachée reviennent ;
  3. processus de rendu tué : le dock se recharge ;
  4. fin de session Windows (WM_ENDSESSION) : la barre Windows est rendue tout de suite ;
  5. « Lancer avec Windows » en version de dev : l'entrée Run lance bien AyBar (dossier de l'app en argument) ;
  6. bascule de thème : le registre de Windows change, la tuile et le dock (mode Auto) suivent.
La config est sauvegardée puis restaurée. Code de sortie 1 en cas d'échec.
"""
import ctypes, glob, json, os, shutil, subprocess, sys, time, winreg

u = ctypes.windll.user32
APPDATA = os.environ['APPDATA']
CFG = os.path.join(APPDATA, 'aybar', 'config.json')
LOG = os.path.join(APPDATA, 'aybar', 'aybar.log')
ORIG = os.path.join(APPDATA, 'aybar', 'taskbar-original.json')
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ELECTRON = os.path.join(ROOT, 'node_modules', 'electron', 'dist', 'electron.exe')
EXE = (glob.glob(os.path.join(APPDATA, 'aybar', 'bin', 'aybar-native-*.exe')) or [None])[0]
fails = []


def native(*reqs):
    """Commandes envoyées à un hôte natif lancé exprès ; renvoie les résultats dans l'ordre."""
    lines = '\n'.join(json.dumps({'id': i + 1, 'cmd': c, 'args': a}) for i, (c, a) in enumerate(reqs)) + '\n'
    out = subprocess.run([EXE, 'helper'], input=lines, capture_output=True, text=True, timeout=20).stdout
    res = {}
    for l in out.splitlines():
        try: j = json.loads(l)
        except ValueError: continue
        if 'id' in j: res[j['id']] = j.get('result')
    return [res.get(i + 1) for i in range(len(reqs))]


def taskbar_state(): return int(native(('taskbar-get', {}))[0])
def workarea_bottom(): return native(('workarea', {}))[0][3]
def tray_visible(): return bool(u.IsWindowVisible(u.FindWindowW('Shell_TrayWnd', None)))
def screen_h(): return u.GetSystemMetrics(1)
def log_text():
    try: return open(LOG, encoding='utf8', errors='replace').read()
    except OSError: return ''


def set_cfg(**kw):
    c = json.load(open(CFG, encoding='utf8')); c.update(kw)
    json.dump(c, open(CFG, 'w', encoding='utf8'), indent=2, ensure_ascii=False)


def start(env=None, wait=14):
    subprocess.Popen([ELECTRON, '.'], cwd=ROOT, env={**os.environ, **(env or {})}, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    time.sleep(wait)


def quit_app():
    subprocess.run([ELECTRON, '.', '--quit'], cwd=ROOT, capture_output=True, timeout=30)
    for _ in range(20):
        if subprocess.run('tasklist /fi "imagename eq electron.exe" /nh', shell=True, capture_output=True, text=True).stdout.count('electron.exe') == 0: break
        time.sleep(0.5)
    subprocess.run('taskkill /f /im electron.exe', shell=True, capture_output=True)
    time.sleep(1)


def expect(name, ok, detail=''):
    print(('OK   ' if ok else 'FAIL ') + name + (f'  ({detail})' if detail else ''), flush=True)
    if not ok: fails.append(name)


def dock_hwnds():
    pids = {int(l.split(',')[1].strip('"')) for l in subprocess.run('tasklist /fi "imagename eq electron.exe" /fo csv /nh', shell=True, capture_output=True, text=True).stdout.splitlines() if l.strip().startswith('"electron')}
    found = []
    def cb(h, _):
        pid = ctypes.c_ulong(); u.GetWindowThreadProcessId(h, ctypes.byref(pid))
        cls = ctypes.create_unicode_buffer(64); u.GetClassNameW(h, cls, 64)
        if pid.value in pids and cls.value.startswith('Chrome_WidgetWin') and u.IsWindowVisible(h): found.append(h)
        return True
    u.EnumWindows(ctypes.WINFUNCTYPE(ctypes.c_bool, ctypes.c_void_p, ctypes.c_void_p)(cb), 0)
    return found


def renderer_pids():
    out = subprocess.run(['powershell', '-NoProfile', '-Command',
        "Get-CimInstance Win32_Process -Filter \"Name='electron.exe'\" | ? CommandLine -match '--type=renderer' | % ProcessId"], capture_output=True, text=True).stdout
    return [int(x) for x in out.split() if x.isdigit()]


def scenarios():
    # 1. Mode « visible » : le réglage Windows (masquage automatique) reste tel quel
    # (un fichier d'origine laissé par un test précédent tué de force serait « réparé » au lancement : on part propre)
    if os.path.exists(ORIG): os.remove(ORIG)
    native(('taskbar-set', {'state': 1}))
    st0 = taskbar_state()
    set_cfg(taskbarMode='off')
    start(); quit_app()
    st = taskbar_state()
    expect('mode visible : masquage auto de Windows gardé', st0 & 1 and st & 1, f'état avant {st0}, après {st}')
    native(('taskbar-set', {'state': 0}), ('taskbar-show', {'show': True}))

    # 2. Explorer redémarré : espace réservé et barre cachée redéclarés
    set_cfg(taskbarMode='hide', reserveSpace=True)
    start()
    before = workarea_bottom()
    subprocess.run('taskkill /f /im explorer.exe', shell=True, capture_output=True)
    time.sleep(3)
    if not u.FindWindowW('Shell_TrayWnd', None): subprocess.Popen('explorer.exe')
    time.sleep(15)
    after = workarea_bottom()
    expect('Explorer redémarré : espace réservé', after < screen_h() and after == before, f'bas de la zone de travail {before} -> {after}, écran {screen_h()}')
    expect('Explorer redémarré : barre Windows recachée', not tray_visible())
    expect('Explorer redémarré : signalé dans le journal', 'Explorer redémarré' in log_text())

    # 3. Rendu tué : le dock se recharge
    pids = renderer_pids()
    for p in pids: subprocess.run(f'taskkill /f /pid {p}', shell=True, capture_output=True)
    time.sleep(8)
    t = log_text()
    expect('rendu tué : détecté', 'render-process-gone' in t, f'{len(pids)} rendu(s) tué(s)')
    expect('rendu tué : dock rechargé', len(renderer_pids()) >= 1 and t.count('render-process-gone') >= 1)

    # 4. Fin de session : la barre Windows revient sans attendre la fermeture
    for h in dock_hwnds(): u.SendMessageTimeoutW(h, 0x0011, 0, 0x80000000, 2, 3000, None); u.SendMessageTimeoutW(h, 0x0016, 1, 0x80000000, 2, 3000, None)
    time.sleep(6)
    st = taskbar_state()
    # Windows 7+ ne renvoie plus ABS_ALWAYSONTOP : barre normale = masquage automatique (1) absent
    expect('fin de session : barre Windows rendue', not st & 1 and not os.path.exists(ORIG), f'état {st}, fichier d\'origine {"présent" if os.path.exists(ORIG) else "supprimé"}')
    expect('fin de session : signalée dans le journal', 'fin de session Windows' in log_text())
    quit_app()

    # 5. « Lancer avec Windows » (version de dev)
    set_cfg(taskbarMode='off')
    start({'AYBAR_SNAPSHOT': os.path.join(os.environ.get('RUNNER_TEMP', os.environ['TEMP']), 'robust.png'),
           'AYBAR_SNAPSHOT_JS': 'window.ay.setConfig({ launchAtLogin: true })', 'AYBAR_SNAPSHOT_QUIT': '0'}, wait=12)
    try:
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, r'Software\Microsoft\Windows\CurrentVersion\Run') as k:
            val = winreg.QueryValueEx(k, 'AyBar')[0]
    except OSError: val = ''
    expect('lancer avec Windows : entrée Run avec le dossier de l\'app', 'electron.exe' in val.lower() and ROOT.lower() in val.lower(), val)
    quit_app()
    try:
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, r'Software\Microsoft\Windows\CurrentVersion\Run', 0, winreg.KEY_SET_VALUE) as k: winreg.DeleteValue(k, 'AyBar')
    except OSError: pass

    # 6. Bascule de thème (tuile « Thème ») : Windows passe en clair/sombre, et le dock en mode Auto suit
    PERS = r'Software\Microsoft\Windows\CurrentVersion\Themes\Personalize'
    def theme_vals():
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, PERS) as k:
            return tuple(winreg.QueryValueEx(k, n)[0] for n in ('AppsUseLightTheme', 'SystemUsesLightTheme'))
    try: before = theme_vals()
    except OSError: before = (0, 0)
    want = 0 if before[1] else 1
    set_cfg(taskbarMode='off', mode='auto')
    js = ("(async () => { await window.ay.setTheme(%s); await new Promise((r) => setTimeout(r, 2500));"
          " console.warn('THEME', JSON.stringify({ tile: (await window.ay.theme()).light, dock: document.body.dataset.scheme })); })()") % ('true' if want else 'false')
    start({'AYBAR_SNAPSHOT': os.path.join(os.environ.get('RUNNER_TEMP', os.environ['TEMP']), 'robust.png'),
           'AYBAR_SNAPSHOT_JS': js, 'AYBAR_SNAPSHOT_QUIT': '0'}, wait=16)
    after = theme_vals()
    line = ([l for l in log_text().splitlines() if 'THEME' in l] or [''])[-1]
    expect('thème : Windows basculé (apps et barre)', after == (want, want), f'avant {before}, après {after}')
    expect('thème : tuile et dock suivent', f'"tile":{"true" if want else "false"}' in line and f'"dock":"{"light" if want else "dark"}"' in line, line[-120:])
    quit_app()
    with winreg.OpenKey(winreg.HKEY_CURRENT_USER, PERS, 0, winreg.KEY_SET_VALUE) as k:
        winreg.SetValueEx(k, 'AppsUseLightTheme', 0, winreg.REG_DWORD, before[0]); winreg.SetValueEx(k, 'SystemUsesLightTheme', 0, winreg.REG_DWORD, before[1])


def main():
    if not EXE: print('hôte natif absent : lancer npm run check avant', flush=True); sys.exit(1)
    shutil.copy(CFG, CFG + '.robust')
    try: scenarios()
    finally:
        quit_app()
        shutil.copy(CFG + '.robust', CFG); os.remove(CFG + '.robust')
        native(('taskbar-set', {'state': 0}), ('taskbar-show', {'show': True}))
    print('Tout est bon.' if not fails else f'{len(fails)} echec(s) : {fails}', flush=True)
    sys.exit(1 if fails else 0)


if __name__ == '__main__':
    main()
