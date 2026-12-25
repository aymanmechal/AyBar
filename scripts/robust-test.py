"""Tests de robustesse d'AyBar sur un vrai Windows (CI) : barre Windows, Explorer, rendu, fin de session, démarrage.

Chaque scénario lance AyBar, provoque un incident réel et vérifie l'état de Windows :
  1. « Barre Windows : visible » ne touche pas au masquage automatique choisi dans Windows ;
  2. dock principal collé au bas de l'écran avec sa bande réservée (la CI n'a qu'un écran) ; Explorer redémarré :
     l'espace réservé et la barre cachée reviennent ;
  3. processus de rendu tué : le dock se recharge ;
  4. fin de session Windows (WM_ENDSESSION) : la barre Windows est rendue tout de suite ;
  5. « Lancer avec Windows » en version de dev : l'entrée Run lance bien AyBar (dossier de l'app en argument) ;
  6. bascule de thème : le registre de Windows change, la tuile et le dock (mode Auto) suivent ;
  9. exécuter une app en administrateur ;
  8. export puis import des données par les vraies boîtes de dialogue ;
  7. vidéo plein écran dans un navigateur (requestFullscreen, comme YouTube) : le dock se range puis revient ;
 11. chat rapide Claude : Claude Code trouvé hors du PATH ;
 12. Boost : plan Performances élevées, app de fond fermée puis relancée, plan d'avant rendu ;
 20. Garder éveillé : demande « écran allumé » vue par powercfg, retirée à l'arrêt ;
 21. Presse-papiers : texte lu puis écrit ; historique de Windows activé, lu, un élément recopié, un autre effacé.
 22. Processus actifs : programme gourmand en tête, puis arrêté par « Fin de tâche ».
 23. Média : aperçu en direct d'une fenêtre (miniature DWM) dans une zone de l'écran, retiré si la source est réduite ;
     image fixe, puis dernière image connue une fois la fenêtre réduite ;
 24. Notes : note gardée après AyBar tué (taskkill /F) 1 s après la frappe, copie notes.md, Enregistrer sous.
 25. Bluetooth : forme des réponses des commandes bt* (hôte natif et PowerShell), sans blocage ; la CI n'a pas
     d'adaptateur : « absent » attendu, et une erreur claire pour connecter / oublier un appareil inconnu.
 26. IA : installation réelle de Gemini CLI par le bouton (npm, Node portable si besoin), version lue, durée relevée.
 27. Icônes cachées : vraie icône (NotifyIcon .NET), clic droit relayé : menu ouvert, panneau gardé ouvert, Échap.
 28. Agenda : rappel manqué pendant qu'AyBar était fermé, vraie notification Windows au démarrage, une seule fois.
 29. Spotify : bouton « Lire <playlist> » d'une page Chromium trouvé et actionné par UI Automation (hôte natif et PowerShell).
 30. Apps au démarrage : Run utilisateur et machine, tâche à l'ouverture de session, service tiers : vus, désactivés, réactivés, nettoyés.
 31. démarrage de Windows : écran 1024x768 puis rendu, Explorer redémarré, fenêtre du dock déplacée => dock recollé au bas ;
     « Redémarrer AyBar » : nouvelle instance, barre Windows recachée.
 13. coût de la barre Windows cachée : processeur d'Explorer et d'AyBar sur 30 s, barre affichée (relevé, jamais en échec).
 14. Everything installé en un clic (installeur signé de voidtools, avec son service), puis un fichier trouvé.
La config est sauvegardée puis restaurée. Code de sortie 1 en cas d'échec.
"""
import ctypes, ctypes.wintypes, glob, json, os, re, shutil, subprocess, sys, time, winreg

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


def screenshot(name):
    """Capture d'écran (artefact de la CI) pour comprendre un échec."""
    out = os.path.join(os.environ.get('RUNNER_TEMP', os.environ['TEMP']), 'aybar-smoke', name)
    os.makedirs(os.path.dirname(out), exist_ok=True)
    ps = ("Add-Type -AssemblyName System.Windows.Forms,System.Drawing; $b=[Windows.Forms.Screen]::PrimaryScreen.Bounds;"
          "$i=New-Object Drawing.Bitmap $b.Width,$b.Height; $g=[Drawing.Graphics]::FromImage($i); $g.CopyFromScreen($b.Location,[Drawing.Point]::Empty,$b.Size);"
          f"$i.Save('{out}')")
    subprocess.run(['powershell', '-NoProfile', '-Command', ps], capture_output=True, timeout=30)
    print('     capture : ' + out, flush=True)


def fg_info():
    """Ce que Windows dit de la fenêtre au premier plan (diagnostic du plein écran)."""
    h = u.GetForegroundWindow()
    r = ctypes.wintypes.RECT(); u.GetWindowRect(h, ctypes.byref(r))
    c = ctypes.create_unicode_buffer(256); u.GetClassNameW(h, c, 256)
    t = ctypes.create_unicode_buffer(256); u.GetWindowTextW(h, t, 256)
    return (f'classe={c.value} titre={t.value[:40]!r} rect=({r.left},{r.top},{r.right},{r.bottom}) zoom={u.IsZoomed(h)} '
            f'exstyle={u.GetWindowLongW(h, -20):#x} propriétaire={u.GetWindow(h, 4)}')


def fill_dialog(title, file):
    """Boîte « Enregistrer / Ouvrir » de Windows : tape le chemin au clavier dans le champ Nom du fichier, puis Entrée."""
    for _ in range(40):
        h = u.FindWindowW('#32770', title)
        if h: break
        time.sleep(0.5)
    else: return False
    u.SetForegroundWindow(h); time.sleep(0.8)
    def press(vk, up=False): u.keybd_event(vk, 0, 2 if up else 0, 0); time.sleep(0.02)
    press(0x12); press(0x4E); press(0x4E, True); press(0x12, True); time.sleep(0.3)   # Alt+N : champ Nom du fichier
    press(0x11); press(0x41); press(0x41, True); press(0x11, True)                     # Ctrl+A
    class KI(ctypes.Structure): _fields_ = [('vk', ctypes.c_ushort), ('scan', ctypes.c_ushort), ('flags', ctypes.c_ulong), ('time', ctypes.c_ulong), ('extra', ctypes.c_size_t)]
    class INP(ctypes.Structure): _fields_ = [('type', ctypes.c_ulong), ('ki', KI), ('pad', ctypes.c_ubyte * 8)]
    for ch in file:
        for fl in (4, 6):  # KEYEVENTF_UNICODE, puis relâché
            i = INP(1, KI(0, ord(ch), fl, 0, 0)); u.SendInput(1, ctypes.byref(i), ctypes.sizeof(INP))
        time.sleep(0.01)
    time.sleep(0.3); press(0x0D); press(0x0D, True); time.sleep(1)
    if u.FindWindowW('#32770', title):  # « remplacer le fichier ? » ou boîte encore ouverte
        press(0x0D); press(0x0D, True); time.sleep(1)
    if not u.FindWindowW('#32770', title): return True
    # repli sans clavier (focus volé) : texte posé dans le champ « Nom du fichier » puis IDOK (insensible au focus)
    w = ctypes.WinDLL('user32')
    w.FindWindowExW.restype = ctypes.c_void_p
    w.FindWindowExW.argtypes = [ctypes.c_void_p, ctypes.c_void_p, ctypes.c_wchar_p, ctypes.c_wchar_p]
    w.SendMessageW.argtypes = [ctypes.c_void_p, ctypes.c_uint, ctypes.c_size_t, ctypes.c_void_p]
    for _ in range(4):
        ed = w.FindWindowExW(h, 0, 'DUIViewWndClassName', None)
        ed = w.FindWindowExW(ed, 0, 'DirectUIHWND', None) if ed else 0
        ed = w.FindWindowExW(ed, 0, 'FloatNotifySink', None) if ed else 0
        ed = w.FindWindowExW(ed, 0, 'ComboBox', None) if ed else 0
        ed = w.FindWindowExW(ed, 0, 'Edit', None) if ed else 0
        if ed: break
        time.sleep(0.25)
    if ed:
        w.SendMessageW(ed, 0x000C, 0, ctypes.cast(ctypes.c_wchar_p(file), ctypes.c_void_p))   # WM_SETTEXT
        w.SendMessageW(h, 0x0111, 1, None); time.sleep(1.5)          # WM_COMMAND IDOK
        if not u.FindWindowW('#32770', title): return True
    return not u.FindWindowW('#32770', title)


def taskbar_state(): return int(native(('taskbar-get', {}))[0])
def workarea_bottom(): return native(('workarea', {}))[0][3]
def real_tray():
    # la barre d'Explorer, pas la fenêtre invisible du même nom créée par system.ps1 (icônes cachées)
    h = 0
    while True:
        h = u.FindWindowExW(0, h, 'Shell_TrayWnd', None)
        if not h: return 0
        pid = ctypes.c_ulong(); u.GetWindowThreadProcessId(h, ctypes.byref(pid))
        if 'explorer.exe' in subprocess.run(f'tasklist /fi "pid eq {pid.value}" /nh', shell=True, capture_output=True, text=True).stdout.lower(): return h
def tray_visible(): return bool(u.IsWindowVisible(real_tray()))
def ensure_explorer():
    # Explorer relancé par le test peut s'éteindre tout seul sur la CI : sans lui, ni barre ni boîtes Ouvrir/Enregistrer
    for _ in range(3):
        if real_tray(): return True
        subprocess.run('taskkill /f /im explorer.exe', shell=True, capture_output=True); time.sleep(2)
        subprocess.Popen('explorer.exe')
        for _ in range(24):
            if real_tray(): break
            time.sleep(0.5)
    print(f'     explorer : barre {real_tray()}', flush=True)
    return bool(real_tray())
def screen_h(): return u.GetSystemMetrics(1)
def click(x, y):
    u.SetCursorPos(x, y); time.sleep(0.3); u.mouse_event(2, 0, 0, 0, 0); time.sleep(0.05); u.mouse_event(4, 0, 0, 0, 0)
def key(vk): u.keybd_event(vk, 0, 0, 0); time.sleep(0.05); u.keybd_event(vk, 0, 2, 0)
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
    start({'AYBAR_PROFILE': '1'})   # diagnostic : boucle bloquée et appels lents dans le journal (scénario 3 instable)
    before = workarea_bottom()
    # Écran principal (la CI n'a qu'un écran ; écrans à échelles différentes : smoke.js, en simulé) : fenêtre du dock
    # collée au bas de l'écran, 680 px logiques, placée sans refus ; bande réservée = hauteur du dock + marges, à l'échelle
    m = re.findall(r'dock placé principal (\{.*?\}) écran (\{.*?\}) ×([\d.]+)(.*)', log_text())
    if m:
        got, disp, s = json.loads(m[-1][0]), json.loads(m[-1][1]), float(m[-1][2])
        band = round(({'small': 40, 'medium': 46, 'large': 54}.get(json.load(open(CFG, encoding='utf8')).get('size'), 46) + 12) * s)
    expect('écran principal : dock collé au bas, 680 px, bande réservée du dock', bool(m) and got['y'] + got['height'] == disp['y'] + disp['height']
           and got['height'] == 680 and '⚠' not in m[-1][3] and before == round((disp['y'] + disp['height']) * s) - band,
           f'{m[-1] if m else "aucun placement dans le journal"}, bas de la zone de travail {before}')
    subprocess.run('taskkill /f /im explorer.exe', shell=True, capture_output=True)
    time.sleep(3)
    if not u.FindWindowW('Shell_TrayWnd', None): subprocess.Popen('explorer.exe')
    time.sleep(15)
    after = workarea_bottom()
    expect('Explorer redémarré : espace réservé', after < screen_h() and after == before, f'bas de la zone de travail {before} -> {after}, écran {screen_h()}')
    expect('Explorer redémarré : barre Windows recachée', not tray_visible())
    expect('Explorer redémarré : signalé dans le journal', 'Explorer redémarré' in log_text())
    time.sleep(5); ensure_explorer()

    # 3. Rendu tué : le dock se recharge
    pids = renderer_pids()
    for p in pids: subprocess.run(f'taskkill /f /pid {p}', shell=True, capture_output=True)
    t0 = time.time()
    while time.time() - t0 < 25 and not ('render-process-gone' in log_text() and renderer_pids()): time.sleep(1)
    t = log_text()
    print(f'     rendu relancé après {time.time() - t0:.0f} s', flush=True)
    expect('rendu tué : détecté', 'render-process-gone' in t, f'{len(pids)} rendu(s) tué(s) ; restants {renderer_pids()} ; fin du journal : {t.splitlines()[-4:]}')
    expect('rendu tué : dock rechargé', len(renderer_pids()) >= 1 and t.count('render-process-gone') >= 1)
    if 'render-process-gone' not in t:   # diagnostic : en retard (processus principal occupé) ou jamais ?
        time.sleep(30); t2 = log_text().splitlines()
        procs = subprocess.run(['powershell', '-NoProfile', '-Command', "Get-CimInstance Win32_Process -Filter \"Name='electron.exe'\" | % { $_.ProcessId.ToString() + ' ' + ($_.CommandLine -replace '.*--type=(\\S+).*', '$1') }"], capture_output=True, text=True).stdout.split()
        print(f'     30 s plus tard : rendus {renderer_pids()} ; electron {procs} ; journal : {t2[len(t.splitlines()):][-8:]} ; PROFILE {[l for l in t2 if "PROFILE" in l][-6:]}', flush=True)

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
    # « Désactivé » dans le Gestionnaire des tâches → Démarrage : Réglages doit le savoir
    APPROVED = r'Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run'
    with winreg.CreateKey(winreg.HKEY_CURRENT_USER, APPROVED) as k: winreg.SetValueEx(k, 'AyBar', 0, winreg.REG_BINARY, bytes([3] + [0] * 11))
    start({'AYBAR_SNAPSHOT': os.path.join(os.environ['TEMP'], 'aybar-login.png'), 'AYBAR_SNAPSHOT_QUIT': '0',
           'AYBAR_SNAPSHOT_JS': "window.ay.loginState().then((s) => console.warn('LOGIN', JSON.stringify(s))); 0"}, wait=10)
    got = [l for l in log_text().splitlines() if 'LOGIN' in l]
    expect('lancer avec Windows : « désactivé » par Windows vu dans Réglages', any('"blocked":true' in l for l in got), str(got[-1:]))
    quit_app()
    try:
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, APPROVED, 0, winreg.KEY_SET_VALUE) as k: winreg.DeleteValue(k, 'AyBar')
    except OSError: pass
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


    # 8. Exporter puis importer les données (vraies boîtes de dialogue Windows, remplies comme un utilisateur)
    bk = os.path.join(os.environ['TEMP'], 'aybar-sauvegarde.json')
    if os.path.exists(bk): os.remove(bk)
    ensure_explorer()
    set_cfg(city='Lyon', taskbarMode='off')
    shot = os.path.join(os.environ['TEMP'], 'aybar-bk.png')
    js = ("localStorage.setItem('ay.todos', JSON.stringify([{id:'x',text:'Sauvegarde'}]));"
          "window.ay.exportData({'ay.todos': localStorage.getItem('ay.todos')}).then((ok) => console.warn('EXPORT', ok)); 0")
    start({'AYBAR_SNAPSHOT': shot, 'AYBAR_SNAPSHOT_JS': js, 'AYBAR_SNAPSHOT_QUIT': '0'}, wait=3)
    filled = fill_dialog('Exporter mon compte AyBar', bk); time.sleep(2)
    saved = open(bk, encoding='utf8').read() if os.path.exists(bk) else ''
    expect('export : fichier écrit avec réglages et tâches', filled and '"Lyon"' in saved and 'Sauvegarde' in saved, f'dialogue rempli={filled}, {len(saved)} octets')
    quit_app()
    set_cfg(city='Paris')
    start({'AYBAR_SNAPSHOT': shot, 'AYBAR_SNAPSHOT_JS': "window.ay.importData().then((r) => console.warn('IMPORT', JSON.stringify(r))); 0", 'AYBAR_SNAPSHOT_QUIT': '0'}, wait=3)
    filled = fill_dialog('Importer un compte AyBar', bk); time.sleep(1.5)
    for _ in range(20):   # « Remplacer tes réglages… ? » : Entrée = Remplacer
        hq = u.FindWindowW('#32770', 'AyBar · Importer')
        if hq: break
        time.sleep(0.5)
    confirmed = bool(hq)
    if hq: u.SetForegroundWindow(hq); time.sleep(0.6); key(0x0D); time.sleep(2)
    t = log_text()
    expect('import : réglages et tâches relus', filled and confirmed and json.load(open(CFG, encoding='utf8')).get('city') == 'Lyon' and 'Sauvegarde' in t,
           f'dialogue rempli={filled}, confirmation vue={confirmed}, ville={json.load(open(CFG, encoding="utf8")).get("city")}, journal={[l for l in t.splitlines() if "IMPORT" in l or "importées" in l][-2:]}')
    quit_app()

    # 8 bis. Barre enregistrée : exportée en .aybar puis relue (vraies boîtes de dialogue Windows)
    bf = os.path.join(os.environ['TEMP'], 'aybar-barre-jeu.aybar')
    if os.path.exists(bf): os.remove(bf)
    js = ("window.ay.exportBar('Jeu', AY._.barFile({ title: 'Jeu', created: Date.now(), widgets: ['start', 'apps', 'cpu', 'settings'], iconWidgets: ['cpu'], deckBar: 1 }))"
          ".then((r) => console.warn('BAR-EXPORT', JSON.stringify(r))); 0")
    start({'AYBAR_SNAPSHOT': shot, 'AYBAR_SNAPSHOT_JS': js, 'AYBAR_SNAPSHOT_QUIT': '0'}, wait=3)
    filled = fill_dialog('Exporter une barre AyBar', bf); time.sleep(2)
    # la boîte peut garder son dossier (Documents) : chemin réellement écrit, lu dans le journal
    got = [x.split('barre exportée', 1)[1].strip() for x in log_text().splitlines() if 'barre exportée' in x]
    if got: bf = got[-1]
    saved = open(bf, encoding='utf8').read() if os.path.exists(bf) else ''
    expect('barre : fichier .aybar écrit', filled and '"aybar": "barre"' in saved and '"Jeu"' in saved, f'dialogue rempli={filled}, {len(saved)} octets ; {bf} ; journal={[l for l in log_text().splitlines() if "barre" in l.lower()][-3:]}')
    quit_app()
    js = ("window.ay.importBar().then((r) => console.warn('BAR-IMPORT', JSON.stringify(r && (r.error || AY._.parseBarFile(r.text).bar)))); 0")
    start({'AYBAR_SNAPSHOT': shot, 'AYBAR_SNAPSHOT_JS': js, 'AYBAR_SNAPSHOT_QUIT': '0'}, wait=3)
    filled = fill_dialog('Importer une barre AyBar', bf); time.sleep(2)
    got = [l for l in log_text().splitlines() if 'BAR-IMPORT' in l]
    expect('barre : fichier .aybar relu', filled and any('"title":"Jeu"' in l and '"deckBar":1' in l for l in got), f'dialogue rempli={filled}, {got[-1:]}')
    quit_app()


    # 9. Exécuter en tant qu'administrateur (Ctrl+Maj+clic) : l'app part bien par Start-Process -Verb RunAs
    # (la CI tourne déjà en administrateur sans UAC : l'élévation est affichée, pas prouvée)
    subprocess.run('taskkill /f /im notepad.exe', shell=True, capture_output=True)
    np_ = r'C:\Windows\System32\notepad.exe'
    start({'AYBAR_SNAPSHOT': os.path.join(os.environ['TEMP'], 'aybar-adm.png'), 'AYBAR_SNAPSHOT_QUIT': '0',
           'AYBAR_SNAPSHOT_JS': f"window.ay.launch({json.dumps(np_)}, true); 0"}, wait=10)
    pids = [int(l.split(',')[1].strip('"')) for l in subprocess.run('tasklist /fi "imagename eq notepad.exe" /fo csv /nh', shell=True, capture_output=True, text=True).stdout.splitlines() if 'notepad' in l.lower()]
    def elevated(pid):
        k32, adv = ctypes.windll.kernel32, ctypes.windll.advapi32
        h = k32.OpenProcess(0x1000, False, pid); tok = ctypes.wintypes.HANDLE(); v = ctypes.c_ulong(0); n = ctypes.c_ulong(0)
        ok = h and adv.OpenProcessToken(h, 0x0008, ctypes.byref(tok)) and adv.GetTokenInformation(tok, 20, ctypes.byref(v), 4, ctypes.byref(n))
        return bool(ok and v.value)
    el = [elevated(p) for p in pids]
    expect('administrateur : app lancée', pids and all(el) and any('lancer en administrateur' in l for l in log_text().splitlines()), f'notepad {pids} élevé={el} ; journal={[l for l in log_text().splitlines() if "administrateur" in l][-2:]}')
    subprocess.run('taskkill /f /im notepad.exe', shell=True, capture_output=True)
    quit_app()
    # app du Store (Terminal), si la machine l'a : même demande, par shell:AppsFolder
    term = 'Microsoft.WindowsTerminal_8wekyb3d8bbwe'
    has = subprocess.run(['powershell', '-NoProfile', '-Command', f"(Get-AppxPackage Microsoft.WindowsTerminal).PackageFamilyName"], capture_output=True, text=True).stdout.strip()
    if has == term:
        # l'agent de la CI tourne lui-même dans un Terminal : seule la fenêtre ouverte ici est fermée, jamais le processus
        def terminals():
            found, buf = [], ctypes.create_unicode_buffer(64)
            cb = ctypes.WINFUNCTYPE(ctypes.c_bool, ctypes.wintypes.HWND, ctypes.wintypes.LPARAM)
            def one(h, _):
                if u.IsWindowVisible(h) and u.GetClassNameW(h, buf, 64) and buf.value == 'CASCADIA_HOSTING_WINDOW_CLASS': found.append(h)
                return True
            u.EnumWindows(cb(one), 0)
            return set(found)
        before = terminals()
        start({'AYBAR_SNAPSHOT': os.path.join(os.environ['TEMP'], 'aybar-adm.png'), 'AYBAR_SNAPSHOT_QUIT': '0',
               'AYBAR_SNAPSHOT_JS': f"window.ay.launch({json.dumps('shell:AppsFolder' + chr(92) + term + '!App')}, true); 0"}, wait=14)
        new = terminals() - before
        pids = []
        for h in new:
            pid = ctypes.c_ulong(0); u.GetWindowThreadProcessId(h, ctypes.byref(pid)); pids.append(pid.value)
        expect('administrateur : app du Store lancée', pids and all(elevated(p) for p in pids) and any('lancer en administrateur shell:' in l for l in log_text().splitlines()), f'Terminal {pids} ; journal={[l for l in log_text().splitlines() if "lancer" in l][-2:]}')
        for h in new: u.PostMessageW(h, 0x0010, 0, 0)   # WM_CLOSE
        quit_app()
    else: print('     Terminal absent de cette machine : app du Store en administrateur non testée', flush=True)

    # 9 bis. Mode cinéma : « Assombri » assombrit vraiment l'écran (luminosité mesurée sur des pixels), « Noir » l'éteint
    def light():
        g, u32 = ctypes.windll.gdi32, ctypes.windll.user32
        g.GetPixel.restype = ctypes.c_uint32
        dc = u32.GetDC(0)
        px = [g.GetPixel(dc, x, y) for x in range(100, 1000, 90) for y in range(100, 600, 70)]
        u32.ReleaseDC(0, dc)
        return sum((p & 255) + (p >> 8 & 255) + (p >> 16 & 255) for p in px) / len(px) / 3
    # une page claire en fond : un bureau noir ne permettrait pas de voir la différence
    white = subprocess.Popen([sys.executable, '-c', "import tkinter as t; r=t.Tk(); r.configure(bg='white'); r.geometry('1100x700+0+0'); r.overrideredirect(1); r.mainloop()"])
    js = ("(async () => { const w = (ms) => new Promise((r) => setTimeout(r, ms)); const s = (await window.ay.cinema()).screens[0];"
          " await window.ay.cinemaDim(s.id, 50); console.warn('CN-on'); await w(5000); await window.ay.cinemaScreen(s.id, 'dim'); await w(1500); console.warn('CN-dim'); await w(5000);"
          " await window.ay.cinemaScreen(s.id, 'black'); await w(1500); console.warn('CN-black'); await w(5000); await window.ay.cinemaScreen(s.id, 'on'); await w(1000); console.warn('CN-fin'); })(); 0")
    start({'AYBAR_SNAPSHOT': os.path.join(os.environ['TEMP'], 'aybar-cinema.png'), 'AYBAR_SNAPSHOT_QUIT': '0', 'AYBAR_SNAPSHOT_JS': js}, wait=2)
    lum = {}
    for step in ('CN-on', 'CN-dim', 'CN-black', 'CN-fin'):
        t0 = time.time()
        while time.time() - t0 < 40 and step not in log_text(): time.sleep(0.2)
        time.sleep(1); lum[step] = round(light())
    white.kill()
    expect('mode cinéma : assombri à moitié, noir, puis rallumé (pixels)', lum['CN-on'] > 200 and 0.35 < lum['CN-dim'] / lum['CN-on'] < 0.65 and lum['CN-black'] < 12 and lum['CN-fin'] > 200, f'luminosité {lum}')
    quit_app()


    # 10. AyBar tué de force (Gestionnaire des tâches) ou planté : le helper voit son entrée fermée et rend la barre Windows
    if os.path.exists(ORIG): os.remove(ORIG)
    native(('taskbar-set', {'state': 0}), ('taskbar-show', {'show': True}))
    ensure_explorer()
    set_cfg(taskbarMode='hide')
    start()
    hidden = not tray_visible() and taskbar_state() & 1
    subprocess.run('taskkill /f /im electron.exe', shell=True, capture_output=True)   # comme « Fin de tâche » : aucun code d'AyBar ne tourne
    seen = []
    for _ in range(20):
        seen.append((tray_visible(), taskbar_state()))
        if tray_visible() and not taskbar_state() & 1: break
        time.sleep(0.5)
    natives = [l.split()[0] + ' ' + l.split()[1] for l in subprocess.run('tasklist /nh', shell=True, capture_output=True, text=True).stdout.splitlines() if 'aybar-native' in l.lower()]
    expect('AyBar tué : barre Windows rendue par le helper', hidden and tray_visible() and not taskbar_state() & 1,
           f'cachée avant={bool(hidden)}, visible après={tray_visible()}, état={taskbar_state()}, suivi={sorted(set(seen))}, hôtes restants={natives}, journal={[l for l in log_text().splitlines() if "helper :" in l][-2:]}')
    subprocess.run('taskkill /f /im aybar-native-*', shell=True, capture_output=True)
    if os.path.exists(ORIG): os.remove(ORIG)
    # 7. Vidéo plein écran dans un navigateur (comme YouTube) : le dock se range, puis revient après Échap
    browser = next((b for b in (r'C:\Program Files\Google\Chrome\Application\chrome.exe', r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe') if os.path.exists(b)), None)
    if not browser: expect('plein écran navigateur : navigateur trouvé', False); return
    page = os.path.join(os.environ['TEMP'], 'aybar-fs.html')
    open(page, 'w', encoding='utf8').write('<body style="margin:0;background:#123"><button style="width:100vw;height:100vh;font-size:40px" '
        'onclick="document.documentElement.requestFullscreen()">plein écran</button></body>')
    set_cfg(taskbarMode='hide', autoHide=False, hideOnFullscreen=True)
    # veille du rendu journalisée (ASLEEP true/false) : un dock affiché ne doit jamais dormir
    sleep_js = "console.warn('ASLEEP ' + AY.asleep); AY.bus.on('asleep', (v) => console.warn('ASLEEP ' + v)); 1"
    start({'AYBAR_SNAPSHOT': os.path.join(os.environ['TEMP'], 'aybar-fs.png'), 'AYBAR_SNAPSHOT_QUIT': '0', 'AYBAR_SNAPSHOT_DELAY': '2000', 'AYBAR_SNAPSHOT_JS': sleep_js})
    def asleep():
        l = [x for x in log_text().splitlines() if 'ASLEEP ' in x]
        return l[-1].split('ASLEEP ', 1)[1].split()[0] if l else '?'
    prof = os.path.join(os.environ['TEMP'], 'aybar-fs-prof')
    br = subprocess.Popen([browser, '--no-first-run', '--no-default-browser-check', '--disable-features=Translate', f'--user-data-dir={prof}', '--start-maximized', '--new-window', page])
    def dock_y():
        ys = []
        for h in dock_hwnds():
            r = ctypes.wintypes.RECT(); u.GetWindowRect(h, ctypes.byref(r)); ys.append(r.top)
        return ys
    def browser_win():   # même classe de fenêtre que le dock (Electron) : on cherche par le titre
        found = []
        def cb(h, _):
            t = ctypes.create_unicode_buffer(200); u.GetWindowTextW(h, t, 200)
            if 'aybar-fs' in t.value and u.IsWindowVisible(h): found.append(h)
            return True
        u.EnumWindows(ctypes.WINFUNCTYPE(ctypes.c_bool, ctypes.wintypes.HWND, ctypes.wintypes.LPARAM)(cb), 0)
        return found[0] if found else 0
    for _ in range(30):
        bw = browser_win()
        if bw: break
        time.sleep(1)
    # Windows refuse parfois le premier plan à une fenêtre lancée en arrière-plan : Alt appuyé débloque SetForegroundWindow
    u.keybd_event(0x12, 0, 0, 0); u.SetForegroundWindow(bw); u.keybd_event(0x12, 0, 2, 0); time.sleep(3)
    ys = dock_y()
    front = u.GetForegroundWindow() == bw
    expect('navigateur maximisé (pas plein écran) : dock gardé', front and ys and not any(y < -1000 for y in ys), f'navigateur devant={front} y={ys} ; premier plan : {fg_info()}')
    expect('navigateur maximisé : dock affiché pas en veille', asleep() == 'false', f'ASLEEP {asleep()}')
    sw, sh = u.GetSystemMetrics(0), screen_h()
    click(sw // 2, sh // 3); time.sleep(5)
    lines = [l for l in log_text().splitlines() if 'écran couvert' in l or 'plein écran' in l]
    ys = dock_y()
    print('  premier plan :', fg_info()); print('  hôte natif :', native(('fullscreen', {'excludePid': 0}), ('notifstate', {})))
    screenshot('plein-ecran-navigateur.png')
    expect('plein écran navigateur : dock rangé', any(y < -1000 for y in ys) and any('dock masqué' in l for l in lines), f'fenêtres du dock y={ys} ; journal : {lines[-3:]}')
    expect('plein écran navigateur : dock rangé en veille', asleep() == 'true', f'ASLEEP {asleep()}')
    key(0x1B); time.sleep(4)
    ys = dock_y()
    expect('plein écran navigateur : dock revenu après Échap', ys and not any(y < -1000 for y in ys), f'y={ys}')
    expect('plein écran navigateur : dock revenu réveillé', asleep() == 'false', f'ASLEEP {asleep()}')
    br.kill(); subprocess.run(f'taskkill /f /im {os.path.basename(browser)}', shell=True, capture_output=True)
    quit_app()

    # 11. Chat rapide Claude : Claude Code trouvé hors du PATH d'AyBar (~\.local\bin, installeur officiel), sinon « pas installé »
    fake_dir = os.path.join(os.path.expanduser('~'), '.local', 'bin')
    fake = os.path.join(fake_dir, 'claude.cmd')
    real = shutil.which('claude')
    os.makedirs(fake_dir, exist_ok=True)
    if not os.path.exists(os.path.join(fake_dir, 'claude.exe')) and not os.path.exists(fake):
        with open(fake, 'w') as f:
            f.write('@echo off\r\necho {"type":"stream_event","event":{"type":"content_block_delta","delta":{"type":"text_delta","text":"pong"}}}\r\n'
                    'echo {"type":"result","is_error":false,"session_id":"x"}\r\n')
        chat_js = ("window.ay.onClaudeChat((e) => console.warn('CHAT', JSON.stringify(e))); "
                   "window.ay.claudeChat('t1', { text: 'ping' }); 0")
        env = dict(os.environ); env['PATH'] = ';'.join(p for p in env['PATH'].split(';') if '.local' not in p.lower())
        start({'AYBAR_SNAPSHOT': os.path.join(os.environ['TEMP'], 'aybar-chat.png'), 'AYBAR_SNAPSHOT_QUIT': '0', 'AYBAR_SNAPSHOT_JS': chat_js, 'PATH': env['PATH']}, wait=14)
        got = [l for l in log_text().splitlines() if 'CHAT' in l or 'claude chat' in l]
        expect('chat Claude : Claude Code trouvé hors du PATH', any('"text":"pong"' in l for l in got), str(got[-4:]))
        quit_app()
        os.remove(fake)
        if not real:
            start({'AYBAR_SNAPSHOT': os.path.join(os.environ['TEMP'], 'aybar-chat2.png'), 'AYBAR_SNAPSHOT_QUIT': '0', 'AYBAR_SNAPSHOT_JS': chat_js.replace('t1', 't2')}, wait=12)
            got = [l for l in log_text().splitlines() if 'CHAT' in l]
            expect('chat Claude : absent, bouton « Installer »', any('"missing":true' in l for l in got), str(got[-3:]))
            quit_app()

    # 12. Boost : plan Performances élevées, app de fond fermée puis relancée ; tout revient en l'arrêtant
    HIGH, BALANCED = '8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c', '381b4222-f694-41f0-9685-ff5bb260df2e'
    def scheme(): return subprocess.run('powercfg /getactivescheme', shell=True, capture_output=True, text=True, errors='replace').stdout.strip()
    def bg_pids(): return [l.split()[1] for l in subprocess.run('tasklist /fi "imagename eq bgdummy.exe" /nh', shell=True, capture_output=True, text=True).stdout.splitlines() if 'bgdummy' in l.lower()]
    def wait_log(text, secs):
        for _ in range(secs):
            if text in log_text(): return True
            time.sleep(1)
        return False
    if HIGH in scheme().lower(): subprocess.run(f'powercfg /setactive {BALANCED}', shell=True, capture_output=True)   # sinon rien à vérifier
    bg_dir = os.path.join(os.environ['TEMP'], 'aybar-bg'); os.makedirs(bg_dir, exist_ok=True)
    dummy = os.path.join(bg_dir, 'bgdummy.exe')
    shutil.copy(os.path.join(os.environ['WINDIR'], 'System32', 'timeout.exe'), dummy)
    subprocess.run(['powershell', '-NoProfile', '-Command', f"Start-Process -FilePath '{dummy}' -ArgumentList '/t 600 /nobreak' -WindowStyle Hidden"], capture_output=True, timeout=30)
    time.sleep(2)
    before, pids0 = scheme(), bg_pids()
    set_cfg(boost=False, boostKill=['bgdummy.exe'], taskbarMode='off')
    start({'AYBAR_SNAPSHOT': os.path.join(os.environ['TEMP'], 'aybar-boost.png'), 'AYBAR_SNAPSHOT_QUIT': '0',
           'AYBAR_SNAPSHOT_JS': "window.ay.setConfig({ boost: true }); setTimeout(() => window.ay.setConfig({ boost: false }), 30000); 0"}, wait=5)
    wait_log('boost : activé', 40)
    on = scheme()
    expect('boost : plan Performances élevées', HIGH in on.lower() or 'élevées' in on or 'high performance' in on.lower(), f'avant : {before} ; boost : {on}')
    expect('boost : app de fond fermée', pids0 and not bg_pids(), f'avant {pids0}, pendant {bg_pids()} ; journal : {[l for l in log_text().splitlines() if "boost" in l][-2:]}')
    wait_log('boost : arrêté', 50); time.sleep(4)
    after = scheme()
    expect('boost arrêté : plan d\'avant revenu', before and after == before, f'avant : {before} ; après : {after}')
    expect('boost arrêté : app de fond relancée', bool(bg_pids()), f'journal : {[l for l in log_text().splitlines() if "boost" in l][-2:]}')
    quit_app()
    subprocess.run('taskkill /f /im bgdummy.exe', shell=True, capture_output=True)
    set_cfg(boost=False, boostKill=[])

    # 20. Garder éveillé : Windows voit la demande « écran allumé » d'AyBar (powercfg /requests), puis plus rien à l'arrêt
    def display_requests():
        out = subprocess.run('powercfg /requests', shell=True, capture_output=True, text=True, errors='replace').stdout
        sec = out.split('DISPLAY:')[1].split('SYSTEM:')[0] if 'DISPLAY:' in out else ''
        return sec.strip()
    set_cfg(taskbarMode='off')
    start({'AYBAR_SNAPSHOT': os.path.join(os.environ['TEMP'], 'aybar-awake.png'), 'AYBAR_SNAPSHOT_QUIT': '0',
           'AYBAR_SNAPSHOT_JS': "window.ay.setAwake(60); setTimeout(() => window.ay.setAwake(0), 15000); 0"}, wait=12)
    on = display_requests()
    expect('garder éveillé : demande « écran allumé » visible par Windows', 'electron' in on.lower(), f'powercfg DISPLAY : {on[:300]!r}')
    time.sleep(10)
    off = display_requests()
    expect('garder éveillé arrêté : demande retirée', 'electron' not in off.lower(), f'powercfg DISPLAY : {off[:300]!r} ; journal : {[l for l in log_text().splitlines() if "éveil" in l][-2:]}')
    quit_app()

    # 21. Le presse-papiers de Windows est lu puis écrit par AyBar (texte accentué)
    subprocess.run(['powershell', '-NoProfile', '-Command', "Set-Clipboard -Value 'Clé épinglée 42'"], capture_output=True, timeout=30)
    clip_js = ("window.ay.clipRead().then((t) => { console.warn('CLIP', JSON.stringify(t)); return window.ay.clipWrite('Écrit par AyBar'); }); 0")
    start({'AYBAR_SNAPSHOT': os.path.join(os.environ['TEMP'], 'aybar-clip.png'), 'AYBAR_SNAPSHOT_QUIT': '0', 'AYBAR_SNAPSHOT_JS': clip_js}, wait=12)
    got = [l for l in log_text().splitlines() if 'CLIP' in l]
    expect('extraits : presse-papiers lu', any('Clé épinglée 42' in l for l in got), str(got[-2:]))
    back = subprocess.run(['powershell', '-NoProfile', '-Command', '[Console]::OutputEncoding=[Text.Encoding]::UTF8; Get-Clipboard'], capture_output=True, text=True, encoding='utf8', timeout=30).stdout.strip()
    expect('extraits : presse-papiers écrit', back == 'Écrit par AyBar', repr(back))
    quit_app()
    #     historique de Windows (Win+V) : activé par AyBar, deux textes copiés, le premier recopié, le second effacé
    hist_js = ("(async () => { const w = (ms) => new Promise((r) => setTimeout(r, ms)), r = {}; try {"
               " r.enable = await window.ay.clipEnable(); await w(2000);"
               " await window.ay.clipWrite('Premier texte é'); await w(1500); await window.ay.clipWrite('Second texte'); await w(1500);"
               " const h = await window.ay.clipHistory(); r.enabled = h.enabled; r.list = h.items.map((x) => x.text).slice(0, 2);"
               " if (h.enabled) {"
               " r.use = await window.ay.clipUse(h.items[1].id); await w(500); r.back = await window.ay.clipRead();"
               " r.del = await window.ay.clipDel(h.items[0].id); await w(500); r.left = (await window.ay.clipHistory()).items.map((x) => x.text); }"
               " } catch (e) { r.err = e.message; } console.warn('HISTO ' + JSON.stringify(r)); })(); 0")
    start({'AYBAR_SNAPSHOT': os.path.join(os.environ['TEMP'], 'aybar-histo.png'), 'AYBAR_SNAPSHOT_QUIT': '0', 'AYBAR_SNAPSHOT_JS': hist_js}, wait=20)
    m = re.search(r'HISTO (\{.*\})', log_text())
    r = json.loads(m.group(1)) if m else {}
    expect('historique du presse-papiers : réglage écrit, réponse de Windows sans erreur', r.get('enable') is True and 'enabled' in r and 'err' not in r, str(r))
    # Windows Server 2025 (machine de CI) garde l'historique désactivé, même avec le réglage, la stratégie et le service relancé
    if r.get('enabled'):
        expect('historique du presse-papiers : le plus récent en premier', r.get('list') == ['Second texte', 'Premier texte é'], str(r))
        expect('historique du presse-papiers : ancien texte recopié', r.get('use') is True and r.get('back') == 'Premier texte é', str(r))
        expect('historique du presse-papiers : élément effacé', r.get('del') is True and 'Second texte' not in r.get('left', ['Second texte']), str(r))
    else: print('RELEVE historique du presse-papiers : indisponible sur ce Windows, recopie et effacement non testés', flush=True)
    quit_app()
    # 22. Processus actifs : un programme qui occupe le processeur sort en tête, avec son chemin, puis « Fin de tâche » l'arrête
    busy = os.path.join(os.environ['TEMP'], 'aybusy.exe')
    shutil.copy(sys.executable, busy)
    bp = subprocess.Popen([busy, '-c', 'import time\nt = time.time()\nwhile time.time() - t < 90: pass'])
    top_js = ("(async () => { await window.ay.topProcs(); await new Promise((r) => setTimeout(r, 2000)); const l = await window.ay.topProcs();"
              " console.warn('TOP', JSON.stringify(l.map((x) => [x.name, x.cpu, x.mem, x.ids, x.path, x.title])));"
              " const b = l.find((x) => x.name.toLowerCase() === 'aybusy'); if (b) await window.ay.killProcs(b.ids); })(); 0")
    start({'AYBAR_SNAPSHOT': os.path.join(os.environ['TEMP'], 'aybar-top.png'), 'AYBAR_SNAPSHOT_QUIT': '0', 'AYBAR_SNAPSHOT_JS': top_js}, wait=14)
    tops = [l for l in log_text().splitlines() if 'TOP' in l]
    row = None
    try: row = next((x for x in json.loads(tops[-1].split('TOP', 1)[1].rsplit(':', 1)[0].strip()) if x[0].lower() == 'aybusy'), None)
    except Exception: pass
    expect('processus actifs : liste lue (hote natif)', bool(tops) and '[[' in tops[-1], str(tops[-1:])[:400] + ' ; ' + str([l for l in log_text().splitlines() if 'procs' in l or 'top-procs' in l][-3:]))
    expect('processus actifs : programme gourmand en tete, avec son chemin', bool(row) and row[1] >= 5 and 'aybusy' in (row[4] or '').lower(), str(row) + ' ; ' + str(tops[-1:])[:400])
    time.sleep(2)
    expect('processus actifs : fin de tache', bp.poll() is not None, 'aybusy tourne encore')
    if bp.poll() is None: bp.kill()
    quit_app()
    # 27. Icônes cachées : une vraie icône de la zone de notification (NotifyIcon .NET avec un menu) ; clic droit depuis le panneau :
    #     le menu de l'app s'ouvre, le panneau reste ouvert ; Échap ferme le menu sans rien ouvrir : le panneau est toujours là
    ps = ("Add-Type -AssemblyName System.Windows.Forms, System.Drawing; $n = New-Object System.Windows.Forms.NotifyIcon; "
          "$n.Icon = [System.Drawing.SystemIcons]::Information; $n.Text = 'Icone de test CI'; $m = New-Object System.Windows.Forms.ContextMenuStrip; "
          "[void]$m.Items.Add('Entree de test'); $n.ContextMenuStrip = $m; $n.Visible = $true; [System.Windows.Forms.Application]::Run()")
    ni = subprocess.Popen(['powershell', '-NoProfile', '-STA', '-Command', ps])
    time.sleep(4)
    tray_js = ("(async () => { const w = (ms) => new Promise((r) => setTimeout(r, ms)); let t = null;"
               " for (let i = 0; i < 20 && !t; i++) { t = (await window.ay.trayList()).find((x) => x.tip === 'Icone de test CI'); if (!t) await w(500); }"
               " const a = document.querySelector('.w-tray') || document.querySelector('#dock [data-seg=tray]'); AY.togglePanel('tray', a, true); await w(1000);"
               " const b = [...document.querySelectorAll('#panel .tr-ic')].find((x) => x.title === 'Icone de test CI');"
               " console.warn('TRAYTEST found ' + !!t + ' ' + !!b); if (!b) { console.warn('TRAYTEST list ' + JSON.stringify((await window.ay.trayList()).map((x) => x.tip))); return; }"
               " b.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })); await w(2500);"
               " console.warn('TRAYTEST menu ' + AY.openPanelOpen); await w(5000); console.warn('TRAYTEST after ' + AY.openPanelOpen); })(); 0")
    start({'AYBAR_SNAPSHOT': os.path.join(os.environ['TEMP'], 'aybar-tray.png'), 'AYBAR_SNAPSHOT_QUIT': '0', 'AYBAR_SNAPSHOT_JS': tray_js}, wait=5)
    for _ in range(80):
        if re.search(r'TRAYTEST (menu|found \w+ false)', log_text()): break
        time.sleep(0.5)
    menus = []
    def ni_win(h, _):
        pid = ctypes.c_ulong(); u.GetWindowThreadProcessId(h, ctypes.byref(pid))
        if pid.value == ni.pid and u.IsWindowVisible(h): menus.append(h)
        return True
    u.EnumWindows(ctypes.WINFUNCTYPE(ctypes.c_bool, ctypes.c_void_p, ctypes.c_void_p)(ni_win), 0)
    key(0x1B)
    for _ in range(20):
        if 'TRAYTEST after' in log_text(): break
        time.sleep(0.5)
    lg = log_text()
    expect('icônes cachées : vraie icône listée et affichée', 'TRAYTEST found true true' in lg, str([l for l in lg.splitlines() if 'TRAYTEST' in l or 'tray' in l][-6:]))
    expect('icônes cachées : clic droit, menu de l\'app ouvert', bool(menus), str([l for l in lg.splitlines() if 'tray-click' in l][-3:]))
    expect('icônes cachées : panneau ouvert pendant le menu', 'TRAYTEST menu true' in lg)
    expect('icônes cachées : Échap, menu fermé sans fenêtre, panneau encore ouvert', 'TRAYTEST after true' in lg and 'tray-click menu none' in lg,
           str([l for l in lg.splitlines() if 'TRAYTEST' in l or 'tray-click' in l][-4:]))
    ni.kill()
    quit_app()
    # 29. Spotify « installé » vu sans fichier connu (Microsoft Store, autre dossier) : le lien spotify: déclaré au système suffit
    SPK = r'Software\Classes\spotify'
    sp_js = "window.ay.spotifyInfo().then((i) => console.warn('SPOTIFY', JSON.stringify(i))); 0"
    def spotify_seen(tag):
        start({'AYBAR_SNAPSHOT': os.path.join(os.environ['TEMP'], f'aybar-sp{tag}.png'), 'AYBAR_SNAPSHOT_QUIT': '0', 'AYBAR_SNAPSHOT_JS': sp_js}, wait=10)
        got = [l for l in log_text().splitlines() if 'SPOTIFY' in l]
        quit_app()
        return got[-1] if got else ''
    had = os.path.exists(os.path.join(os.environ.get('APPDATA', ''), 'Spotify', 'Spotify.exe'))
    with winreg.CreateKey(winreg.HKEY_CURRENT_USER, SPK) as k:
        winreg.SetValueEx(k, '', 0, winreg.REG_SZ, 'URL:spotify'); winreg.SetValueEx(k, 'URL Protocol', 0, winreg.REG_SZ, '')
    with winreg.CreateKey(winreg.HKEY_CURRENT_USER, SPK + r'\shell\open\command') as k:
        winreg.SetValueEx(k, '', 0, winreg.REG_SZ, r'"C:\Windows\System32\notepad.exe" "%1"')
    line = spotify_seen('1')
    expect('Spotify : installé détecté par le lien spotify: (Store)', '"installed":true' in line, line[-160:])
    for sub in (r'\shell\open\command', r'\shell\open', r'\shell', ''):
        try: winreg.DeleteKey(winreg.HKEY_CURRENT_USER, SPK + sub)
        except OSError: pass
    if not had:
        line = spotify_seen('2')
        expect('Spotify : absent sans lien ni fichier', '"installed":false' in line, line[-160:])
    # 23. Média : aperçu en direct (miniature DWM) d'une fenêtre de couleur unie, posé sur une zone de l'écran,
    #     retiré quand la source est réduite ; mêmes commandes avec l'hôte natif et avec system.ps1 (PowerShell)
    tk = subprocess.Popen([sys.executable, '-c', "import tkinter as t; w = t.Tk(); w.title('AyBar media test'); w.geometry('480x270+900+300'); "
                           "w.configure(bg='#00c853'); w.attributes('-topmost', 0); w.mainloop()"])
    src = 0
    for _ in range(40):
        src = u.FindWindowW(None, 'AyBar media test')
        if src: break
        time.sleep(0.25)
    time.sleep(1)
    try: ctypes.windll.user32.SetProcessDpiAwarenessContext(ctypes.c_void_p(-4))
    except Exception: pass
    sdc = u.GetDC(0)
    def px(x, y):
        c = ctypes.windll.gdi32.GetPixel(sdc, x, y)
        return (c & 0xff, (c >> 8) & 0xff, (c >> 16) & 0xff)
    green = lambda c: c[1] > 150 and c[0] < 90 and c[2] < 140
    zone = (120, 140, 320, 180)
    mid = (zone[0] + zone[2] // 2, zone[1] + zone[3] // 2)
    for label, cmd in (('hote natif', [EXE, 'system']),
                       ('PowerShell', ['powershell', '-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', os.path.join(ROOT, 'src', 'main', 'platform', 'system.ps1')])):
        if not src: expect('media : fenetre de test creee', False); break
        u.ShowWindow(src, 9); time.sleep(0.5)
        hp = subprocess.Popen(cmd, stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True, encoding='utf8')
        n = [0]
        def call(c, a):
            n[0] += 1
            hp.stdin.write(json.dumps({'id': n[0], 'cmd': c, 'args': a}) + '\n'); hp.stdin.flush()
            while True:
                line = hp.stdout.readline()
                if not line: return 'fin'
                try: j = json.loads(line)
                except ValueError: continue
                if j.get('id') == n[0]: return j.get('result') if j.get('ok') else 'erreur : ' + str(j.get('error'))
        try:
            before = px(*mid)
            media = call('media', {})
            expect(f'media ({label}) : liste des sessions', media is None or (isinstance(media, dict) and isinstance(media.get('sessions'), list)), str(media)[:200])
            sk = call('media-cmd', {'cmd': 'seek', 'id': 'source-inconnue', 'pos': 5})
            expect(f'media ({label}) : deplacement dans une source inconnue sans erreur', sk is None, str(sk)[:200])
            r = call('media-preview', {'hwnd': src, 'x': zone[0], 'y': zone[1], 'w': zone[2], 'h': zone[3], 'r': 12})
            time.sleep(0.8)
            after = px(*mid)
            expect(f'media ({label}) : apercu en direct affiche dans la zone', isinstance(r, dict) and r.get('ok') and green(after) and not green(before), f'reponse {r}, pixel avant {before} apres {after}')
            if not (isinstance(r, dict) and r.get('ok') and green(after)): screenshot(f'media-apercu-{label[:6]}.png')
            u.ShowWindow(src, 6); time.sleep(1)
            gone = px(*mid)
            r2 = call('media-preview', {'hwnd': src, 'x': zone[0], 'y': zone[1], 'w': zone[2], 'h': zone[3], 'r': 12})
            expect(f'media ({label}) : apercu retire quand la source est reduite', not green(gone) and isinstance(r2, dict) and not r2.get('ok'), f'pixel {gone}, reponse {r2}')
            u.ShowWindow(src, 9); time.sleep(0.5)
            call('media-preview', {'hwnd': src, 'x': zone[0], 'y': zone[1], 'w': zone[2], 'h': zone[3], 'r': 12}); time.sleep(0.5)
            call('media-preview', {'hwnd': 0}); time.sleep(0.6)
            expect(f'media ({label}) : apercu retire a la fermeture du panneau', not green(px(*mid)), str(px(*mid)))
            # piste seulement (jamais en echec) : une fenetre deplacee hors ecran, et non reduite, reste-t-elle dessinee ?
            u.SetWindowPos(src, 0, -6000, 300, 0, 0, 0x0001 | 0x0004 | 0x0010); time.sleep(0.6)
            r3 = call('media-preview', {'hwnd': src, 'x': zone[0], 'y': zone[1], 'w': zone[2], 'h': zone[3], 'r': 12}); time.sleep(0.8)
            print(f'RELEVE media ({label}) : apercu d\'une fenetre hors ecran (non reduite) : reponse {r3}, pixel {px(*mid)}, vert = {green(px(*mid))}', flush=True)
            call('media-preview', {'hwnd': 0}); time.sleep(0.3)
            u.SetWindowPos(src, 0, 900, 300, 0, 0, 0x0001 | 0x0004 | 0x0010); time.sleep(0.3)
        finally:
            try: hp.stdin.close(); hp.wait(10)
            except Exception: hp.kill()
    if src:
        # image fixe de la fenêtre (mode Image sans pochette) : capture Electron, couleur lue au centre de l'image
        u.ShowWindow(src, 9); time.sleep(0.5)
        # puis fenêtre réduite : la dernière image connue (Windows ne la dessine plus) ; durée de la capture relevée
        shot_js = ("(async () => { const px = async (d) => { if (!d) return null; const i = new Image(); i.src = d; await i.decode();"
                   " const k = document.createElement('canvas'); k.width = i.width; k.height = i.height;"
                   " const g = k.getContext('2d'); g.drawImage(i, 0, 0); return [...g.getImageData(i.width >> 1, i.height >> 1, 1, 1).data].slice(0, 3); };"
                   " let t = Date.now(); const d = await window.ay.mediaShot(%d, 480); console.warn('SHOTMS', Date.now() - t); console.warn('SHOT', JSON.stringify(await px(d)));"
                   " await window.ay.minimizeWindow(%d); await new Promise((r) => setTimeout(r, 2000));"
                   " console.warn('SHOTMIN', JSON.stringify(await px(await window.ay.mediaShot(%d, 480)))); })(); 0") % (src, src, src)
        start({'AYBAR_SNAPSHOT': os.path.join(os.environ['TEMP'], 'aybar-shot.png'), 'AYBAR_SNAPSHOT_QUIT': '0', 'AYBAR_SNAPSHOT_JS': shot_js}, wait=15)
        def logged(tag):
            l = [x for x in log_text().splitlines() if tag + ' ' in x]
            try: return json.loads(l[-1].split(tag + ' ', 1)[1].rsplit(':', 1)[0].strip()), l[-1]
            except Exception: return None, str(l[-1:])
        c, line = logged('SHOT')
        expect('media : image fixe de la fenetre (mode Image)', bool(c) and green(tuple(c)), line[:300])
        c, line = logged('SHOTMIN')
        expect('media : derniere image connue quand la fenetre est reduite', bool(c) and green(tuple(c)), line[:300])
        print('RELEVE media : capture des fenetres (desktopCapturer) en ms :', logged('SHOTMS')[0], flush=True)
        quit_app()
    u.ReleaseDC(0, sdc)
    tk.kill()
    # 24. Notes : note tapée dans le panneau, AyBar tué (taskkill /F) 1 s après, relancé : la note est là, et sa copie
    #     notes.md existe ; puis « Enregistrer sous » par la vraie boîte de dialogue
    NOTES = os.path.join(APPDATA, 'aybar', 'notes.md')
    if os.path.exists(NOTES): os.remove(NOTES)
    set_cfg(taskbarMode='off')
    text = 'Note robuste %d' % int(time.time())
    def wait_log(tag, secs):
        for _ in range(secs * 2):
            l = [x for x in log_text().splitlines() if tag in x]
            if l: return l[-1]
            time.sleep(0.5)
        return ''
    type_js = ("(() => { const ta = document.querySelector('.nt textarea'); ta.value = %s; ta.dispatchEvent(new Event('input'));"
               " console.warn('NOTE-TYPED'); return 1; })()") % json.dumps(text)
    start({'AYBAR_SNAPSHOT': os.path.join(os.environ['TEMP'], 'aybar-notes.png'), 'AYBAR_SNAPSHOT_QUIT': '0', 'AYBAR_SNAPSHOT_PANEL': 'notes',
           'AYBAR_SNAPSHOT_DELAY': '3000', 'AYBAR_SNAPSHOT_JS2': type_js}, wait=0)
    typed = wait_log('NOTE-TYPED', 40)
    time.sleep(1)
    subprocess.run('taskkill /f /im electron.exe', shell=True, capture_output=True)
    time.sleep(2)
    subprocess.run('taskkill /f /im aybar-native-*', shell=True, capture_output=True)
    saved = open(NOTES, encoding='utf8').read() if os.path.exists(NOTES) else None
    expect('notes : copie notes.md écrite avant AyBar tué', typed and saved == text, f'tapée={bool(typed)}, fichier={saved!r}')
    ensure_explorer()
    read_js = ("(async () => { console.warn('NOTE-AFTER', JSON.stringify(document.querySelector('.nt textarea').value));"
               " AY.store.set('notesTitle', 'Test robuste : note/1'); document.querySelector('[data-save]').click(); return 1; })()")
    start({'AYBAR_SNAPSHOT': os.path.join(os.environ['TEMP'], 'aybar-notes2.png'), 'AYBAR_SNAPSHOT_QUIT': '0', 'AYBAR_SNAPSHOT_PANEL': 'notes',
           'AYBAR_SNAPSHOT_DELAY': '3000', 'AYBAR_SNAPSHOT_JS2': read_js}, wait=0)
    after = wait_log('NOTE-AFTER', 40)
    expect('notes : note retrouvée après AyBar tué', json.dumps(text, ensure_ascii=False) in after, after[-200:])
    # enregistrement direct dans le dossier des notes (Documents par défaut), sous le titre court rendu valide pour Windows
    line = wait_log('notes : enregistré', 15)
    path_ = line.split('notes : enregistré', 1)[1].strip() if line else ''
    out = open(path_, encoding='utf8').read() if path_ and os.path.exists(path_) else ''
    expect('notes : Enregistrer dans Documents sous le titre', out == text and os.path.basename(path_).startswith('Test robuste')
           and os.path.dirname(path_).lower().endswith('documents') and not any(c in os.path.basename(path_) for c in ':/'),
           f'fichier={path_!r}, contenu={out!r} ; journal={[l for l in log_text().splitlines() if "note" in l.lower()][-3:]}')
    if path_ and os.path.exists(path_): os.remove(path_)
    quit_app()

    # 25. Bluetooth : mêmes commandes avec l'hôte natif et avec system.ps1 ; chaque réponse arrive vite et a la bonne forme
    BOGUS = 'Bluetooth#Bluetooth00:00:00:00:00:00-00:11:22:33:44:55'
    for label, cmd in (('hote natif', [EXE, 'system']),
                       ('PowerShell', ['powershell', '-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', os.path.join(ROOT, 'src', 'main', 'platform', 'system.ps1')])):
        hp = subprocess.Popen(cmd, stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True, encoding='utf8')
        n = [0]
        def call(c, a):
            n[0] += 1
            t = time.time()
            hp.stdin.write(json.dumps({'id': n[0], 'cmd': c, 'args': a}) + '\n'); hp.stdin.flush()
            while True:
                line = hp.stdout.readline()
                if not line: return 'fin', time.time() - t
                try: j = json.loads(line)
                except ValueError: continue
                if j.get('id') == n[0]: return (j.get('result') if j.get('ok') else 'erreur : ' + str(j.get('error'))), time.time() - t
        try:
            call('ping', {})   # démarrage (compilation de system.ps1) hors des mesures
            r, dt = call('bt', {})
            print(f'RELEVE bluetooth ({label}) : bt -> {str(r)[:300]} en {dt:.1f} s', flush=True)
            expect(f'bluetooth ({label}) : etat lu (radio et liste des appareils)', isinstance(r, dict) and r.get('radio') in ('absent', 'On', 'Off', 'Disabled', 'Unknown')
                   and isinstance(r.get('devices'), list) and dt < 10, f'{str(r)[:200]} en {dt:.1f} s')
            expect(f'bluetooth ({label}) : pas d\'adaptateur sur la CI, donc absent', isinstance(r, dict) and r.get('radio') == 'absent', str(r)[:200])
            r, dt = call('bt-scan', {'on': True})
            expect(f'bluetooth ({label}) : recherche lancee (liste des appareils a proximite)', isinstance(r, dict) and isinstance(r.get('devices'), list) and 'pair' in r and dt < 10, f'{str(r)[:200]} en {dt:.1f} s')
            time.sleep(2)
            r, dt = call('bt-scan', {'on': True})
            expect(f'bluetooth ({label}) : recherche suivie', isinstance(r, dict) and isinstance(r.get('devices'), list) and dt < 10, f'{str(r)[:200]} en {dt:.1f} s')
            r, dt = call('bt-scan', {'on': False})
            expect(f'bluetooth ({label}) : recherche arretee', r is None and dt < 10, f'{r} en {dt:.1f} s')
            for c, a in (('bt-connect', {'id': BOGUS, 'on': True}), ('bt-forget', {'id': BOGUS}), ('bt-radio', {'on': True})):
                r, dt = call(c, a)
                expect(f'bluetooth ({label}) : {c} sans appareil, erreur claire et rapide', isinstance(r, str) and r.startswith('erreur') and dt < 20, f'{str(r)[:200]} en {dt:.1f} s')
            if label == 'hote natif':
                r, dt = call('airpods', {})
                expect('AirPods : ecoute demandee sans adaptateur, reponse rapide', (isinstance(r, list) or str(r).startswith('erreur')) and dt < 5, f'{str(r)[:200]} en {dt:.1f} s')
            r, dt = call('audio', {})
            expect(f'bluetooth ({label}) : helper toujours disponible ensuite', isinstance(r, dict) or r is None, f'{str(r)[:120]} en {dt:.1f} s')
        finally:
            try: hp.stdin.close(); hp.wait(10)
            except Exception: hp.kill()
    # 29. Spotify : bouton « Lire <playlist> » trouvé et actionné par UI Automation, comme dans l'app
    #     Spotify (Chromium aussi) ; page de test dans un vrai navigateur, hôte natif et PowerShell. La vraie lecture
    #     Spotify n'est pas testable ici (pas de compte sur la CI).
    browser = next((b for b in (r'C:\Program Files\Google\Chrome\Application\chrome.exe', r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe') if os.path.exists(b)), None)
    page = os.path.join(os.environ['TEMP'], 'aybar-spot.html')
    open(page, 'w', encoding='utf8').write('<title>aybar-spot attente</title><body><script>let n = 0</script>'
        '<button aria-label="Plus d&#39;options pour Ma playlist robuste">...</button><button aria-label="Lecture">&gt;</button>'
        '<button aria-label="Lire Autre playlist">&gt;</button>'
        '<button aria-label="Lire Ma playlist robuste" onclick="document.title = &#39;aybar-spot joue &#39; + (++n)">&gt;</button></body>')
    br = subprocess.Popen([browser, '--no-first-run', '--no-default-browser-check', f'--user-data-dir={os.path.join(os.environ["TEMP"], "aybar-spot-prof")}', '--new-window', page]) if browser else None
    def spot_win():
        found = []
        def cb(h, _):
            t = ctypes.create_unicode_buffer(200); u.GetWindowTextW(h, t, 200)
            if t.value.startswith('aybar-spot') and u.IsWindowVisible(h): found.append(h)
            return True
        u.EnumWindows(ctypes.WINFUNCTYPE(ctypes.c_bool, ctypes.wintypes.HWND, ctypes.wintypes.LPARAM)(cb), 0)
        return found[0] if found else 0
    sw = 0
    for _ in range(30 if br else 0):
        sw = spot_win()
        if sw: break
        time.sleep(1)
    expect('spotify : page de test ouverte dans un navigateur', bool(sw), f'navigateur={browser}')
    for k, (label, cmd) in enumerate((('hote natif', [EXE, 'system']),
                       ('PowerShell', ['powershell', '-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', os.path.join(ROOT, 'src', 'main', 'platform', 'system.ps1')]))):
        if not sw: break
        hp = subprocess.Popen(cmd, stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True, encoding='utf8')
        n = [0]
        def call(c, a):
            n[0] += 1
            hp.stdin.write(json.dumps({'id': n[0], 'cmd': c, 'args': a}) + '\n'); hp.stdin.flush()
            while True:
                line = hp.stdout.readline()
                if not line: return 'fin'
                try: j = json.loads(line)
                except ValueError: continue
                if j.get('id') == n[0]: return j.get('result') if j.get('ok') else 'erreur : ' + str(j.get('error'))
        try:
            call('ping', {})
            # comme AyBar : nouvel essai toutes les 400 ms pendant 8 s (le 1er appel réveille l'accessibilité de Chromium)
            t0, got, tries = time.time(), '', 0
            while not got and time.time() - t0 < 8:
                got = call('spotify-play', {'hwnd': sw, 'names': ['ma playlist robuste']}); tries += 1
                if not got: time.sleep(0.4)
            dt = time.time() - t0
            time.sleep(0.5)
            t = ctypes.create_unicode_buffer(200); u.GetWindowTextW(sw, t, 200)
            print(f'RELEVE spotify ({label}) : {got!r} en {dt:.1f} s, {tries} essai(s), titre {t.value!r}', flush=True)
            expect(f'spotify ({label}) : bouton « Lire Ma playlist robuste » actionné (pas « Plus d\'options », pas « Lecture » seul)',
                   got == 'Lire Ma playlist robuste' and t.value.startswith(f'aybar-spot joue {k + 1}'), f'{got!r} en {dt:.1f} s, titre {t.value!r}')
            got = call('spotify-play', {'hwnd': sw, 'names': ['Playlist absente']})
            expect(f'spotify ({label}) : rien d\'actionné pour une autre playlist', got == '', repr(got))
        finally:
            try: hp.stdin.close(); hp.wait(10)
            except Exception: hp.kill()
    if br: br.kill()
    # 26. Installation en un clic de Gemini CLI (bouton « Installer » du panneau Gemini, par IPC) : npm avec le Node
    #     de la machine s'il est assez récent, sinon Node portable téléchargé ; l'outil trouvé par findCli donne sa version
    tools = os.path.join(APPDATA, 'aybar', 'outils')
    shutil.rmtree(tools, ignore_errors=True)
    inst_js = ("window.ay.onAiInstall((e) => console.warn('AIINST', JSON.stringify(e))); "
               "window.ay.aiInstall('gemini').then((r) => console.warn('AIRES', JSON.stringify(r))); 0")
    skip = len(log_text())
    t0 = time.time()
    start({'AYBAR_SNAPSHOT': os.path.join(os.environ['TEMP'], 'aybar-ai.png'), 'AYBAR_SNAPSHOT_QUIT': '0', 'AYBAR_SNAPSHOT_JS': inst_js}, wait=5)
    res = None
    while time.time() - t0 < 600 and res is None:
        m = [l for l in log_text()[skip:].splitlines() if 'AIRES' in l]
        if m: res = json.loads(m[-1].split('AIRES', 1)[1].strip().rsplit(' :', 1)[0])
        else: time.sleep(2)
    steps = [l.split('AIINST', 1)[1][:160] for l in log_text()[skip:].splitlines() if 'AIINST' in l and '%' not in l]
    print(f'RELEVE installation Gemini CLI : {time.time() - t0:.0f} s ; Node portable : {any("Node.js" in s and "charg" in s for s in steps)} ; etapes {steps}', flush=True)
    expect('IA : Gemini CLI installe en un clic, version lue', bool(res and res.get('ok') and res.get('version') and str(res.get('file', '')).lower().startswith(tools.lower())),
           f'{res} ; journal={[l for l in log_text()[skip:].splitlines() if "ai install" in l][-3:]}')
    quit_app()
    shutil.rmtree(tools, ignore_errors=True)

    # 28. Agenda : rappel manqué pendant qu'AyBar était fermé => vraie notification Windows au démarrage, une seule fois
    set_cfg(taskbarMode='off')
    seed_js = ("(() => { const d = new Date(Date.now() - 20 * 60e3), p = (n) => String(n).padStart(2, '0');"
               " AY.store.set('events', [...AY.store.get('events', []).filter((e) => e.id !== 'robuste'),"
               " { id: 'robuste', title: 'Rappel robuste', date: AyCal.key(d), time: p(d.getHours()) + ':' + p(d.getMinutes()), kind: 'event', reminders: [0] }]);"
               " AY.store.set('agenda.fired', AY.store.get('agenda.fired', []).filter((x) => !x.startsWith('robuste@')));"
               " AY.store.set('agenda.checked', Date.now() - 36e5); setTimeout(() => location.reload(), 300); return 1; })()")
    start({'AYBAR_SNAPSHOT': os.path.join(os.environ['TEMP'], 'aybar-agenda.png'), 'AYBAR_SNAPSHOT_QUIT': '0', 'AYBAR_SNAPSHOT_JS': seed_js}, wait=0)
    shown = wait_log('rappel : notification Windows affichée', 40)
    expect('agenda : rappel manqué, notification Windows affichée', bool(shown), str([l for l in log_text().splitlines() if 'rappel' in l][-3:]))
    quit_app()
    clean_js = "AY.store.set('events', AY.store.get('events', []).filter((e) => e.id !== 'robuste')); 1"
    start({'AYBAR_SNAPSHOT': os.path.join(os.environ['TEMP'], 'aybar-agenda2.png'), 'AYBAR_SNAPSHOT_QUIT': '0', 'AYBAR_SNAPSHOT_JS': clean_js}, wait=12)
    expect('agenda : pas de 2e rappel après redémarrage', 'rappel affiché' not in log_text(), str([l for l in log_text().splitlines() if 'rappel' in l][-3:]))
    quit_app()

    # 30. Apps au démarrage : entrées de test (Run utilisateur et machine, tâche à l'ouverture de session, service tiers
    #     en automatique différé) vues par la commande « startup » de l'hôte natif et de system.ps1, désactivées puis
    #     réactivées (état relu dans Windows lui-même), puis nettoyées. La CI tourne en administrateur : la voie UAC
    #     (réponse {"admin": …} relancée par le processus principal) n'y est pas parcourue.
    NAME, NOTEPAD = 'ZzTestDemarrage', r'C:\Windows\System32\notepad.exe'
    RUN = r'Software\Microsoft\Windows\CurrentVersion\Run'
    APPROVED = r'Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run'
    HIVES = {'user': winreg.HKEY_CURRENT_USER, 'machine': winreg.HKEY_LOCAL_MACHINE}
    def approved(hive):
        try:
            with winreg.OpenKey(hive, APPROVED, 0, winreg.KEY_READ | winreg.KEY_WOW64_64KEY) as k: return winreg.QueryValueEx(k, NAME)[0][0]
        except OSError: return None
    def task_state():
        return subprocess.run(['powershell', '-NoProfile', '-Command', f"(Get-ScheduledTask -TaskName '{NAME}').State"], capture_output=True, text=True).stdout.strip()
    def svc_start():
        try:
            with winreg.OpenKey(winreg.HKEY_LOCAL_MACHINE, rf'SYSTEM\CurrentControlSet\Services\{NAME}') as k:
                return winreg.QueryValueEx(k, 'Start')[0], winreg.QueryValueEx(k, 'DelayedAutostart')[0]
        except OSError: return None
    def startup_clean():
        for h in HIVES.values():
            for sub in (RUN, APPROVED):
                try:
                    with winreg.OpenKey(h, sub, 0, winreg.KEY_SET_VALUE | winreg.KEY_WOW64_64KEY) as k: winreg.DeleteValue(k, NAME)
                except OSError: pass
        subprocess.run(['schtasks', '/Delete', '/F', '/TN', NAME], capture_output=True)
        subprocess.run(['sc.exe', 'delete', NAME], capture_output=True)
    startup_clean()
    for h in HIVES.values():
        with winreg.CreateKeyEx(h, RUN, 0, winreg.KEY_SET_VALUE | winreg.KEY_WOW64_64KEY) as k: winreg.SetValueEx(k, NAME, 0, winreg.REG_SZ, f'"{NOTEPAD}" /robuste')
    made = subprocess.run(['schtasks', '/Create', '/F', '/TN', NAME, '/SC', 'ONLOGON', '/TR', f'"{NOTEPAD}" /robuste'], capture_output=True, text=True)
    made_svc = subprocess.run(['sc.exe', 'create', NAME, 'binPath=', f'"{ELECTRON}" --robuste', 'start=', 'delayed-auto'], capture_output=True, text=True)
    expect('démarrage : tâche et service de test créés', made.returncode == 0 and made_svc.returncode == 0, (made.stdout + made.stderr + made_svc.stdout)[-300:])
    ids = {'run:user:' + NAME: NOTEPAD, 'run:machine:' + NAME: NOTEPAD, 'task:\\' + NAME: NOTEPAD, 'svc:' + NAME: ELECTRON}
    try:
        for label, cmd in (('hote natif', [EXE, 'system']),
                           ('PowerShell', ['powershell', '-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', os.path.join(ROOT, 'src', 'main', 'platform', 'system.ps1')])):
            hp = subprocess.Popen(cmd, stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True, encoding='utf8')
            n = [0]
            def scall(c, a):
                n[0] += 1
                t = time.time()
                hp.stdin.write(json.dumps({'id': n[0], 'cmd': c, 'args': a}) + '\n'); hp.stdin.flush()
                while True:
                    line = hp.stdout.readline()
                    if not line: return 'fin', time.time() - t
                    try: j = json.loads(line)
                    except ValueError: continue
                    if j.get('id') == n[0]: return (j.get('result') if j.get('ok') else 'erreur : ' + str(j.get('error'))), time.time() - t
            def items():
                r, dt = scall('startup', {'svcs': [NAME]})
                return ({x['id']: x for x in r['items']} if isinstance(r, dict) else {}), r, dt
            try:
                scall('ping', {})
                got, r, dt = items()
                print(f'RELEVE démarrage ({label}) : {len(got)} entrées, {len(r.get("procs", [])) if isinstance(r, dict) else 0} processus, en {dt:.1f} s', flush=True)
                expect(f'démarrage ({label}) : les 4 entrées de test vues, actives, avec leur exécutable',
                       all(i in got and got[i]['on'] and got[i]['path'].lower() == p.lower() for i, p in ids.items()) and dt < 15,
                       f'{[(i, got.get(i, {}).get("on"), got.get(i, {}).get("path")) for i in ids]} en {dt:.1f} s ; {str(r)[:200]}')
                expect(f'démarrage ({label}) : service tiers en automatique différé, éditeur lu', got.get('svc:' + NAME, {}).get('start') == 'delayed' and 'Electron' in got.get('svc:' + NAME, {}).get('company', '') + got.get('svc:' + NAME, {}).get('desc', ''),
                       str(got.get('svc:' + NAME))[:300])
                res = [scall('startup-set', {'id': i, 'on': False})[0] for i in ids]
                got, _, _ = items()
                expect(f'démarrage ({label}) : désactivées (StartupApproved 03, tâche Disabled, service Manuel)',
                       res == [None] * 4 and approved(HIVES['user']) == 3 and approved(HIVES['machine']) == 3 and task_state() == 'Disabled'
                       and (svc_start() or [0])[0] == 3 and all(i in got and not got[i]['on'] for i in ids),
                       f'réponses={res}, user={approved(HIVES["user"])}, machine={approved(HIVES["machine"])}, tâche={task_state()}, service={svc_start()}, relu={[got.get(i, {}).get("on") for i in ids]}')
                res = [scall('startup-set', {'id': i, 'on': True, 'mode': 'delayed'})[0] for i in ids]
                got, _, _ = items()
                expect(f'démarrage ({label}) : réactivées (02, tâche Ready, service automatique différé)',
                       res == [None] * 4 and approved(HIVES['user']) == 2 and approved(HIVES['machine']) == 2 and task_state() == 'Ready'
                       and svc_start() == (2, 1) and all(got.get(i, {}).get('on') for i in ids),
                       f'réponses={res}, user={approved(HIVES["user"])}, machine={approved(HIVES["machine"])}, tâche={task_state()}, service={svc_start()}')
                r, dt = scall('startup-set', {'id': 'inconnu:' + NAME, 'on': False})
                expect(f'démarrage ({label}) : entrée inconnue, erreur claire, helper toujours là', isinstance(r, str) and r.startswith('erreur') and scall('ping', {})[0] == 'pong', f'{r}')
            finally:
                try: hp.stdin.close(); hp.wait(10)
                except Exception: hp.kill()
    finally:
        startup_clean()
    expect('démarrage : entrées de test nettoyées', approved(HIVES['user']) is None and svc_start() is None and task_state() == '', f'{approved(HIVES["user"])}, {svc_start()}, {task_state()!r}')
    # 31. Démarrage de Windows : l'écran change encore après le lancement d'AyBar (définition provisoire en 1024x768, comme
    # la machine GitHub et certains PC au démarrage), Explorer redémarre, la fenêtre du dock est déplacée par un autre programme :
    # le dock revient seul collé au bas de l'écran en quelques secondes. Puis « Redémarrer AyBar » : nouvelle instance,
    # barre Windows recachée, dock à sa place.
    class DEVMODE(ctypes.Structure):
        _fields_ = [('name', ctypes.c_wchar * 32), ('spec', ctypes.c_ushort), ('drv', ctypes.c_ushort), ('size', ctypes.c_ushort), ('extra', ctypes.c_ushort),
                    ('fields', ctypes.c_ulong), ('posx', ctypes.c_long), ('posy', ctypes.c_long), ('orient', ctypes.c_ulong), ('fixed', ctypes.c_ulong),
                    ('color', ctypes.c_short), ('duplex', ctypes.c_short), ('yres', ctypes.c_short), ('tt', ctypes.c_short), ('collate', ctypes.c_short),
                    ('form', ctypes.c_wchar * 32), ('logpix', ctypes.c_ushort), ('bpp', ctypes.c_ulong), ('w', ctypes.c_ulong), ('h', ctypes.c_ulong),
                    ('flags', ctypes.c_ulong), ('freq', ctypes.c_ulong), ('rest', ctypes.c_ulong * 8)]
    def set_res(w, h):
        dm = DEVMODE(); dm.size = ctypes.sizeof(DEVMODE)
        u.EnumDisplaySettingsW(None, -1, ctypes.byref(dm))
        dm.w, dm.h, dm.fields = w, h, 0x80000 | 0x100000
        return u.ChangeDisplaySettingsW(ctypes.byref(dm), 0)   # 0 : changement fait
    def dock_rect():
        """Fenêtre du dock principal (toute la largeur de l'écran) en pixels physiques, d'après Windows."""
        for h in dock_hwnds():
            r = ctypes.wintypes.RECT(); u.GetWindowRect(h, ctypes.byref(r))
            if r.left == 0 and r.right == u.GetSystemMetrics(0) and r.bottom > 0: return h, (r.left, r.top, r.right, r.bottom)
        return 0, None
    def glued_within(sec):
        t0 = time.time()
        while time.time() - t0 < sec:
            h, r = dock_rect()
            if r and r[3] == screen_h(): return round(time.time() - t0, 1), r
            time.sleep(0.25)
        return None, dock_rect()[1]
    w0, h0 = u.GetSystemMetrics(0), screen_h()
    set_cfg(taskbarMode='hide', reserveSpace=True)
    start(wait=1.5)
    code = set_res(1024, 768); time.sleep(4)
    back = set_res(w0, h0)
    took, r = glued_within(12)
    expect('démarrage : écran passé en 1024x768 puis rendu, dock collé au bas', code == 0 and back == 0 and took is not None and r[2] == w0,
           f'changements {code}/{back}, écran {u.GetSystemMetrics(0)}x{screen_h()}, dock {r}, après {took} s ; {[l for l in log_text().splitlines() if "dock placé principal" in l or "pas à sa place" in l][-4:]}')
    time.sleep(3)
    wa = workarea_bottom()
    expect('démarrage : espace réservé au bas de l\'écran rendu', wa < screen_h() and wa >= screen_h() - 120, f'bas de la zone de travail {wa}, écran {screen_h()}')
    # fenêtre du dock déplacée par un autre programme (Windows qui remet les fenêtres à leur ancienne place)
    h, r = dock_rect()
    if h: u.SetWindowPos(h, 0, 0, r[1] - 300, 0, 0, 0x0001 | 0x0004 | 0x0010)   # SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE
    time.sleep(0.3); moved = dock_rect()[1]
    took, r = glued_within(5)
    expect('dock déplacé à la main : revenu collé au bas en moins de 5 s', bool(h) and moved and moved[3] < screen_h() and took is not None,
           f'déplacé {moved}, puis {r} après {took} s ; {[l for l in log_text().splitlines() if "pas à sa place" in l or "replacé" in l][-2:]}')
    quit_app()
    # Explorer redémarré pendant le démarrage d'AyBar
    start(wait=1.5)
    subprocess.run('taskkill /f /im explorer.exe', shell=True, capture_output=True); time.sleep(2)
    subprocess.Popen('explorer.exe')
    time.sleep(14)
    took, r = glued_within(5)
    wa = workarea_bottom()
    expect('Explorer redémarré au démarrage : dock collé au bas, espace réservé, barre Windows cachée', took is not None and screen_h() - 120 <= wa < screen_h() and not tray_visible(),
           f'dock {r}, bas de la zone de travail {wa}, barre visible {tray_visible()} ; {[l for l in log_text().splitlines() if "espace réservé" in l or "Explorer" in l or "pas à sa place" in l or "appbar" in l.lower()][-6:]}')
    time.sleep(3); ensure_explorer()
    quit_app()
    # « Redémarrer AyBar » (bouton des Réglages) : AyBar se ferme proprement et revient
    def main_pids():
        out = subprocess.run(['powershell', '-NoProfile', '-Command',
            "Get-CimInstance Win32_Process -Filter \"Name='electron.exe'\" | ? { $_.CommandLine -notmatch '--type=' } | % ProcessId"], capture_output=True, text=True).stdout
        return {int(x) for x in out.split() if x.isdigit()}
    js = ("(async () => { const w = (ms) => new Promise((r) => setTimeout(r, ms));"
          " if (localStorage.getItem('ay.test.relance')) { localStorage.removeItem('ay.test.relance'); console.warn('RELANCE-OK'); return; }"
          " localStorage.setItem('ay.test.relance', '1'); document.querySelector('.w-settings').click(); await w(800);"
          " document.querySelector('[data-act=fix-restart]').click(); })()")
    start({'AYBAR_SNAPSHOT': os.path.join(os.environ['TEMP'], 'aybar-relance.png'), 'AYBAR_SNAPSHOT_QUIT': '0', 'AYBAR_SNAPSHOT_DELAY': '4000', 'AYBAR_SNAPSHOT_JS': js}, wait=3)
    before = main_pids()
    seen_bar, t0 = False, time.time()
    while time.time() - t0 < 40 and 'RELANCE-OK' not in log_text():
        seen_bar = seen_bar or tray_visible(); time.sleep(0.3)
    print(f'     relance vue après {time.time() - t0:.0f} s', flush=True)
    time.sleep(4)
    after = main_pids()
    took, r = glued_within(5)
    expect('Redémarrer AyBar : nouvelle instance, barre Windows rendue puis recachée, dock collé au bas',
           'RELANCE-OK' in log_text() and after and not (after & before) and seen_bar and not tray_visible() and took is not None,
           f'processus {before} -> {after}, barre vue pendant le redémarrage {seen_bar}, visible maintenant {tray_visible()}, dock {r} ; journal {log_text().splitlines()[-12:]}')
    quit_app()
    set_cfg(taskbarMode='off')

    # 13. Barre Windows cachée, AyBar affiché, sans rien toucher : processeur consommé sur 30 s (relevé seulement)
    def cpu_s(names):
        ps = f"Get-Process {','.join(names)} -ErrorAction SilentlyContinue | Group-Object Name | % {{ $_.Name + '=' + ($_.Group | Measure-Object -Sum CPU).Sum }}"
        out = subprocess.run(['powershell', '-NoProfile', '-Command', ps], capture_output=True, text=True).stdout
        return {k: float(v.replace(',', '.') or 0) for k, v in (l.strip().split('=', 1) for l in out.splitlines() if '=' in l)}
    set_cfg(taskbarMode='hide', reserveSpace=True)
    start(wait=20)
    names = ['explorer', 'electron', os.path.splitext(os.path.basename(EXE))[0]]
    c0, t0, shown = cpu_s(names), time.time(), 0
    while time.time() - t0 < 30:
        shown += tray_visible(); time.sleep(1)
    c1, dt = cpu_s(names), time.time() - t0
    pct = {k: round((c1.get(k, 0) - c0.get(k, 0)) / dt * 100 / os.cpu_count(), 2) for k in c1}
    print(f'     PERF barre Windows cachée, 30 s : processeur % (de toute la machine, {os.cpu_count()} cœurs) {pct} ; barre Windows vue {shown} fois', flush=True)
    quit_app()
    set_cfg(taskbarMode='off')

    # 14. Everything installé en un clic (installeur signé de voidtools, service compris), puis un fichier trouvé.
    # En dernier : son indexation des disques ne doit pas gêner les relevés plus haut.
    name = f'aybar-robust-{int(time.time())}.txt'
    open(os.path.join(os.environ['TEMP'], name), 'w').close()
    js = ("(async () => { const w = (ms) => new Promise((r) => setTimeout(r, ms));"
          " console.warn('EV-INSTALL ' + await window.ay.everythingInstall());"
          f" for (const t = Date.now(); Date.now() - t < 170e3;) {{ const r = await window.ay.everythingSearch('{name}', false).catch((e) => console.warn('EV-ERR ' + e.message));"
          "   if (r && r.items && r.items.length) { console.warn('EV-FOUND ' + r.items[0].path); break; } await w(1500); }"
          " console.warn('EV-READY ' + await window.ay.everythingReady()); })(); 0")
    start({'AYBAR_SNAPSHOT': shot, 'AYBAR_SNAPSHOT_JS': js, 'AYBAR_SNAPSHOT_QUIT': '0'}, wait=3)
    t0 = time.time()
    while time.time() - t0 < 180 and 'EV-READY' not in log_text(): time.sleep(1)
    got = [l for l in log_text().splitlines() if 'EV-' in l or 'everything' in l.lower()]
    svc = subprocess.run('sc query Everything', shell=True, capture_output=True, text=True).stdout
    expect('Everything : installé par AyBar (signature voidtools), service lancé, fichier trouvé',
           any('EV-INSTALL ok' in l for l in got) and 'RUNNING' in svc and any('EV-FOUND' in l and name in l for l in got) and any('EV-READY true' in l for l in got),
           f'{time.time() - t0:.0f} s ; journal {got[-6:]} ; service {svc.strip()[-120:]}')
    quit_app()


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
