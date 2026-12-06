"""Test d'interaction d'AyBar (npm run test:ui) : bouge la VRAIE souris, ne pas y toucher pendant ~1 min.

Après chaque manipulation (panneaux, menu, glisser une app, verrou, Maj+clic, Ctrl+clic), vérifie que :
  - les clics passent aux autres applications (la barre ne vole rien hors de ses zones) ;
  - la barre répond toujours au survol.
Prévu pour la barre en bas d'un écran principal 1920x1080 (positions des widgets par défaut).
La config est sauvegardée puis restaurée. Code de sortie 1 en cas d'échec.
"""
import ctypes, ctypes.wintypes as W, json, os, re, shutil, subprocess, sys, time

u, k = ctypes.windll.user32, ctypes.windll.kernel32
SW, SH = u.GetSystemMetrics(0), u.GetSystemMetrics(1)
CFG = os.path.expandvars(r'%APPDATA%\aybar\config.json')
LOG = os.path.expandvars(r'%APPDATA%\aybar\aybar.log')
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = [(960, 700), (200, 300), (1700, 850), (960, 990)]  # points hors de la barre
ESC = 0x1B
fails = []


def owner(x, y):
    h = u.WindowFromPoint(W.POINT(x, y))
    pid = W.DWORD(); u.GetWindowThreadProcessId(h, ctypes.byref(pid))
    hp = k.OpenProcess(0x1000, False, pid.value)
    buf = ctypes.create_unicode_buffer(260); n = W.DWORD(260)
    k.QueryFullProcessImageNameW(hp, 0, buf, ctypes.byref(n)); k.CloseHandle(hp)
    return os.path.basename(buf.value).lower()


def ours(x, y): return owner(x, y) in ('electron.exe', 'aybar.exe')
def mv(x, y): u.mouse_event(0x8001, int(x * 65535 / (SW - 1)), int(y * 65535 / (SH - 1)), 0, 0)
def press(d, up): u.mouse_event(d, 0, 0, 0, 0); time.sleep(0.05); u.mouse_event(up, 0, 0, 0, 0)
def click(x, y, right=False): mv(x, y); time.sleep(0.5); press(*((8, 16) if right else (2, 4)))
def key(vk): u.keybd_event(vk, 0, 0, 0); time.sleep(0.02); u.keybd_event(vk, 0, 2, 0); time.sleep(0.05)
def cfg(): return json.load(open(CFG, encoding='utf8'))


def drag(x0, y0, x1, y1, steps=20):
    mv(x0, y0); time.sleep(0.6); u.mouse_event(2, 0, 0, 0, 0); time.sleep(0.1)
    for i in range(1, steps + 1): mv(x0 + (x1 - x0) * i / steps, y0 + (y1 - y0) * i / steps); time.sleep(0.03)
    for j in range(3): mv(x1 + j % 2, y1); time.sleep(0.1)
    u.mouse_event(4, 0, 0, 0, 0)


def kill():
    subprocess.run('taskkill /f /im electron.exe', shell=True, capture_output=True)


def fail(name):
    fails.append(name); print('FAIL ' + name, flush=True)


def windows_of_ours(min_w=300):
    """Diagnostic : fenêtres d'AyBar (visible, rectangle, WS_EX_TRANSPARENT)."""
    found = []
    def cb(h, _):
        pid = W.DWORD(); u.GetWindowThreadProcessId(h, ctypes.byref(pid))
        hp = k.OpenProcess(0x1000, False, pid.value)
        buf = ctypes.create_unicode_buffer(260); n = W.DWORD(260)
        k.QueryFullProcessImageNameW(hp, 0, buf, ctypes.byref(n)); k.CloseHandle(hp)
        if os.path.basename(buf.value).lower() in ('electron.exe', 'aybar.exe'):
            r = W.RECT(); u.GetWindowRect(h, ctypes.byref(r))
            if r.right - r.left > min_w:
                ex = u.GetWindowLongW(h, -20)
                found.append(f'vis={bool(u.IsWindowVisible(h))} rect=({r.left},{r.top},{r.right},{r.bottom}) transparent={bool(ex & 0x20)}')
        return True
    u.EnumWindows(ctypes.WINFUNCTYPE(ctypes.c_bool, W.HWND, W.LPARAM)(cb), 0)
    return found or ['aucune fenêtre AyBar']


def menu_rect():
    """Fenêtre du menu : visible, à nous, plus petite qu'un écran et au-dessus du bas de l'écran ; rectangle (g, h, d, b) ou None."""
    found = []
    def cb(h, _):
        pid = W.DWORD(); u.GetWindowThreadProcessId(h, ctypes.byref(pid))
        hp = k.OpenProcess(0x1000, False, pid.value)
        buf = ctypes.create_unicode_buffer(260); n = W.DWORD(260)
        k.QueryFullProcessImageNameW(hp, 0, buf, ctypes.byref(n)); k.CloseHandle(hp)
        r = W.RECT(); u.GetWindowRect(h, ctypes.byref(r))
        if os.path.basename(buf.value).lower() in ('electron.exe', 'aybar.exe') and u.IsWindowVisible(h) \
                and 40 < r.right - r.left < 1000 and 40 < r.bottom - r.top < 900 and r.top < SH - 80:
            found.append((r.left, r.top, r.right, r.bottom))
        return True
    u.EnumWindows(ctypes.WINFUNCTYPE(ctypes.c_bool, W.HWND, W.LPARAM)(cb), 0)
    return found[0] if found else None


def check(name):
    mv(960, 700); time.sleep(0.5)
    bad = [p for p in OUT if ours(*p)]
    mv(1450, 1058); time.sleep(0.5)
    back = ours(1450, 1058)
    if bad or not back:
        pt = W.POINT(); u.GetCursorPos(ctypes.byref(pt))
        fail(f'{name}  vole={bad} barre={back} (sous la souris : {owner(1450, 1058) or "?"}, curseur {pt.x},{pt.y})')
        if len(fails) == 1:
            for w in windows_of_ours(): print('     ' + w, flush=True)
    else: print('OK   ' + name, flush=True)


def scenarios():
    check('demarrage')
    mv(960, 1058); time.sleep(0.5); check('survol puis sortie')
    click(1795, 1058); time.sleep(1.2); key(ESC); time.sleep(0.6); check('agenda + Echap')
    click(1795, 1058); time.sleep(1.2); click(1450, 1058); time.sleep(0.8); check('agenda + clic barre vide')
    click(650, 1050); time.sleep(1.2); key(ESC); time.sleep(0.6); check('claude + Echap')
    click(1884, 1050); time.sleep(1.5); key(ESC); time.sleep(0.6); check('reglages + Echap')
    click(1593, 1052); time.sleep(1.2); key(ESC); time.sleep(0.6); check('icones cachees + Echap')
    keyboard_scenario()
    win_keys_scenario()
    # menu du clic droit sur le fond de la barre (fenêtre d'AyBar au-dessus de la barre ; 600 px de large avec l'ombre et la place du sous-menu) : fermé par Échap, puis par un clic ailleurs
    click(1450, 1058, right=True)
    t0 = time.time(); menu = None
    while time.time() - t0 < 6 and not menu: time.sleep(0.2); menu = menu_rect()
    print(f'     menu vu apres {time.time() - t0:.1f} s', flush=True)
    if not menu or not ours((menu[0] + menu[2]) // 2, (menu[1] + menu[3]) // 2):
        fail(f'menu clic droit : pas affiche au-dessus de la barre (fenetre {menu})')
        for w in windows_of_ours(0): print('     ' + w, flush=True)
        for l in open(LOG, encoding='utf8', errors='replace').read().splitlines()[-12:]: print('     journal : ' + l[:200], flush=True)
        for l in [l for l in open(LOG, encoding='utf8', errors='replace').read().splitlines() if 'UITEST_CLIC' in l or 'menu' in l][-10:]: print('     journal : ' + l[:200], flush=True)
    key(ESC); time.sleep(0.6); check('menu clic droit + Echap')
    click(1450, 1058, right=True)
    t0 = time.time()
    while time.time() - t0 < 6 and not menu_rect(): time.sleep(0.2)
    click(960, 700); time.sleep(0.6)
    if menu_rect(): fail(f'menu clic droit : encore ouvert apres un clic ailleurs ({menu_rect()})')
    check('menu clic droit + clic ailleurs')
    drag(110, 1050, 150, 1050); time.sleep(0.6); drag(150, 1050, 110, 1050); time.sleep(0.8); check('glisser app aller-retour')
    drag(110, 1050, 110, 900); time.sleep(1.0); check('glisser app hors barre')
    # Verrou du coin droit : double clic = retour à l'état de départ
    click(1915, 1078); time.sleep(1.5); click(1915, 1078); time.sleep(1.5)
    if cfg().get('autoHide'): fail('verrou double clic (reste deverrouille)')
    check('verrou coin x2')
    # Déverrouillé -> la souris part (dock rangé) -> bord touché (révélé) -> clic sur le verrou
    click(1915, 1078); time.sleep(1.0); mv(960, 600); time.sleep(1.5)
    if ours(1450, 1058): fail('dock pas range apres sortie de la souris')
    mv(1700, SH - 1); time.sleep(1.0); click(1915, 1060); time.sleep(1.5)
    if cfg().get('autoHide'): fail('reverrouillage apres revelation')
    check('deverrouille, range, revele, reverrouille')


def screenshot(name):
    """Capture d'écran (artefact de la CI) pour comprendre un échec."""
    out = os.path.join(os.environ.get('RUNNER_TEMP', os.environ['TEMP']), 'aybar-smoke', name)
    os.makedirs(os.path.dirname(out), exist_ok=True)
    ps = ("Add-Type -AssemblyName System.Windows.Forms,System.Drawing; $b=[Windows.Forms.Screen]::PrimaryScreen.Bounds;"
          "$i=New-Object Drawing.Bitmap $b.Width,$b.Height; $g=[Drawing.Graphics]::FromImage($i); $g.CopyFromScreen($b.Location,[Drawing.Point]::Empty,$b.Size);"
          f"$i.Save('{out}')")
    subprocess.run(['powershell', '-NoProfile', '-Command', ps], capture_output=True, timeout=30)
    print('     capture : ' + out, flush=True)


def exe_of(h):
    pid = W.DWORD(); u.GetWindowThreadProcessId(h, ctypes.byref(pid))
    hp = k.OpenProcess(0x1000, False, pid.value)
    buf = ctypes.create_unicode_buffer(260); n = W.DWORD(260)
    k.QueryFullProcessImageNameW(hp, 0, buf, ctypes.byref(n)); k.CloseHandle(hp)
    return os.path.basename(buf.value).lower()


def notepads():
    """Fenêtres du Bloc-notes (classique ou version du Store : même nom d'exécutable)."""
    found = []
    def cb(h, _):
        if u.IsWindowVisible(h) and u.GetWindow(h, 4) == 0 and u.GetWindowTextLengthW(h) and exe_of(h) == 'notepad.exe': found.append(h)
        return True
    u.EnumWindows(ctypes.WINFUNCTYPE(ctypes.c_bool, W.HWND, W.LPARAM)(cb), 0)
    return found


def with_key(vk, fn):
    u.keybd_event(vk, 0, 0, 0); time.sleep(0.05)
    try: fn()
    finally: u.keybd_event(vk, 0, 2, 0); time.sleep(0.05)


def keyboard_scenario():
    """Ctrl+Alt+Espace : le dock prend le clavier ; Maj+Tab (Réglages) + Entrée ouvre le panneau ; Échap ×2 ressort."""
    mv(960, 500); time.sleep(0.4)
    with_key(0x11, lambda: with_key(0x12, lambda: key(0x20))); time.sleep(1.0)
    fg = exe_of(u.GetForegroundWindow())
    with_key(0x10, lambda: key(0x09)); time.sleep(0.3); key(0x0D); time.sleep(1.5)   # Maj+Tab : du bouton Démarrer au dernier widget (Réglages)
    mv(1700, 600); time.sleep(0.6)   # la fenêtre du dock ne prend la souris que sous le curseur : on regarde à cet endroit
    opened = ours(1700, 600)
    key(ESC); time.sleep(0.6)
    closed = not ours(1700, 600)
    mv(960, 500); time.sleep(0.3)
    key(ESC); time.sleep(0.6)
    if fg not in ('electron.exe', 'aybar.exe') or not opened or not closed:
        screenshot('clavier.png')
        t = [l for l in open(LOG, encoding='utf8', errors='replace').read().splitlines() if 'clavier' in l][-3:]
        fail(f'clavier Ctrl+Alt+Espace  premier plan={fg} panneau ouvert={opened} refermé={closed} journal={t}')
    else: print('OK   clavier : Ctrl+Alt+Espace, Maj+Tab, Entree, Echap', flush=True)
    check('apres le clavier')


def win_keys_scenario():
    """Win+T : si Windows laisse le raccourci à AyBar, le dock prend le clavier sur la première app (sinon : signalé)."""
    log = lambda: open(LOG, encoding='utf8', errors='replace').read().splitlines()
    reg = [l for l in log() if 'raccourci Super+T' in l or 'crochet clavier' in l]
    if not any('pris' in l or 'actif' in l for l in reg):
        fail(f'Win+T : ni raccourci ni crochet clavier ({reg})'); return
    n0 = len(log())
    u.keybd_event(0x5B, 0, 1, 0); time.sleep(0.05); key(0x54); time.sleep(0.4); key(0x54); u.keybd_event(0x5B, 0, 3, 0); time.sleep(1.2)   # Win (touche étendue) + T, T
    got = [l for l in log()[n0:] if 'dock au clavier' in l]
    fg = exe_of(u.GetForegroundWindow())
    key(ESC); time.sleep(0.6)
    if not any('apps' in l for l in got) or fg not in ('electron.exe', 'aybar.exe'): fail(f'Win+T  journal={got} premier plan={fg} raccourcis={reg}')
    else: print(f'OK   Win+T : le dock prend le clavier sur les apps, sans ouvrir Demarrer ({len(got)} appuis)', flush=True)
    key(ESC); time.sleep(0.4)
    n1 = len(log())
    key(0x54); time.sleep(0.8)   # T seul (sans Win) : ne doit jamais etre pris
    if any('dock au clavier' in l for l in log()[n1:]): fail('T seul pris par le crochet clavier')
    else: print('OK   T seul : laisse a l app', flush=True)
    check('apres Win+T')


def apps_scenarios(x, y):
    """Bloc-notes épinglé, icône en (x, y) : clic, Maj+clic (nouvelle fenêtre), Ctrl+clic (passe par les 3 fenêtres)."""
    mv(x, y)  # le dock ne capte la souris que lorsqu'elle est au-dessus de lui
    for _ in range(30):
        if ours(x, y): break
        time.sleep(1)
    else:
        fail(f'dock absent sous ({x}, {y}) apres relance : {owner(x, y)}')
        screenshot('uitest-dock-absent.png')
        print('     fenetres AyBar : ' + str(windows_of_ours()), flush=True)
        log = open(os.path.expandvars(r'%APPDATA%\aybar\aybar.log'), encoding='utf8', errors='replace').read().splitlines()
        for l in log[-15:]: print('     journal : ' + l[:200], flush=True)
        return
    click(x, y); time.sleep(3)
    n = len(notepads())
    if n != 1:
        fail(f'clic sur une app fermee : {n} fenetre(s) Bloc-notes au lieu de 1')
        log = open(os.path.expandvars(r'%APPDATA%\aybar\aybar.log'), encoding='utf8', errors='replace').read().splitlines()
        for l in [l for l in log if 'lancer' in l or 'épingl' in l][-5:]: print('     journal : ' + l, flush=True)
        print('     processus : ' + subprocess.run('tasklist /fi "imagename eq notepad.exe" /nh', shell=True, capture_output=True, text=True).stdout.strip(), flush=True)
        print('     sous la souris : ' + owner(x, y), flush=True)
    for _ in range(2): with_key(0x10, lambda: click(x, y)); time.sleep(3)
    n = len(notepads())
    if n != 3: fail(f'Maj+clic : {n} fenetre(s) Bloc-notes au lieu de 3')
    else: print('OK   Maj+clic ouvre une nouvelle fenetre', flush=True)
    seen = set()
    for _ in range(3):
        with_key(0x11, lambda: click(x, y)); time.sleep(1.5)
        seen.add(u.GetForegroundWindow())
    if n >= 3 and len(seen & set(notepads())) < 3: fail(f'Ctrl+clic : {len(seen & set(notepads()))} fenetre(s) differente(s) sur 3')
    elif n >= 3: print('OK   Ctrl+clic passe par les 3 fenetres', flush=True)
    check('apres Maj+clic et Ctrl+clic')
    # menu du clic droit d'une app (Fermer la fenêtre, Épingler…)
    click(x, y, right=True)
    t0 = time.time(); menu = None
    while time.time() - t0 < 6 and not menu: time.sleep(0.2); menu = menu_rect()
    if not menu: fail('menu clic droit d\'une app : pas affiche')
    else: print(f'OK   menu clic droit d\'une app ({time.time() - t0:.1f} s)', flush=True)
    key(ESC); time.sleep(0.6); check('menu d\'app + Echap')


def main():
    if (SW, SH) != (1920, 1080): print(f'Attention : prevu pour 1920x1080 (ecran {SW}x{SH})', flush=True)
    shutil.copy(CFG, CFG + '.uitest')
    try:
        c = cfg(); c['autoHide'] = False
        # CI (GitHub Actions, Windows Server) : Windows remonte le dock au-dessus de sa bande réservée, les positions
        # du test ne tombent plus dessus. Sans espace réservé, le dock reste collé au bord comme sur un vrai PC.
        if os.environ.get('CI'): c['reserveSpace'] = False
        json.dump(c, open(CFG, 'w', encoding='utf8'), indent=2, ensure_ascii=False)
        kill(); time.sleep(1)
        # trace des clics droits dans le journal (diagnostic du menu du clic droit)
        spy = ("for (const t of ['pointerdown', 'mousedown', 'contextmenu']) document.addEventListener(t, (e) => { if (e.button === 2) {"
               " const n = e.target; console.warn('UITEST_CLIC', t, e.screenX, e.screenY, n.tagName + '.' + String(n.className).slice(0, 30), e.defaultPrevented); } }, true);")
        env = {**os.environ, 'AYBAR_SNAPSHOT': os.path.join(os.environ['TEMP'], 'uitest0.png'), 'AYBAR_SNAPSHOT_JS': spy, 'AYBAR_SNAPSHOT_QUIT': '0'}
        subprocess.Popen('npm start', shell=True, cwd=ROOT, env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        mv(960, 300); time.sleep(13)
        scenarios()
        # Bloc-notes épinglé en premier (les autres épingles passent derrière)
        kill(); time.sleep(2)
        c = cfg(); np = os.path.expandvars(r'%WINDIR%\System32\notepad.exe')
        c['pins'] = [p for p in c.get('pins', []) if p.get('type') != 'app'] + [{'id': 'uitest', 'type': 'app', 'path': np, 'name': 'Bloc-notes'}]
        c['pinOrder'] = [np.lower()]
        json.dump(c, open(CFG, 'w', encoding='utf8'), indent=2, ensure_ascii=False)
        # le dock donne lui-même la position de l'icône (sa largeur dépend des apps épinglées dans Windows)
        js = ("(async () => { for (let i = 0; i < 40; i++) { const b = [...document.querySelectorAll('button.app')].find((n) => /notepad\\.exe/i.test(n.dataset.key || ''));"
              " if (b) { const r = b.getBoundingClientRect(); console.warn('UITEST_POS', Math.round(window.screenX + r.x + r.width / 2), Math.round(window.screenY + r.y + r.height / 2)); return; }"
              " await new Promise((r) => setTimeout(r, 250)); } console.warn('UITEST_POS absent'); })()")
        env = {**os.environ, 'AYBAR_SNAPSHOT': os.path.join(os.environ['TEMP'], 'uitest.png'), 'AYBAR_SNAPSHOT_JS': js, 'AYBAR_SNAPSHOT_QUIT': '0'}
        subprocess.Popen('npm start', shell=True, cwd=ROOT, env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        mv(960, 300); time.sleep(16)
        pos = [l for l in open(LOG, encoding='utf8', errors='replace').read().splitlines() if 'UITEST_POS' in l]
        m = re.search(r'UITEST_POS (\d+) (\d+)', pos[-1] if pos else '')
        if m: apps_scenarios(int(m.group(1)), int(m.group(2)))
        else: fail('icone du Bloc-notes introuvable dans le dock : ' + (pos[-1] if pos else 'pas de position dans le journal'))
    finally:
        kill(); subprocess.run('taskkill /f /im notepad.exe', shell=True, capture_output=True); time.sleep(2)
        shutil.copy(CFG + '.uitest', CFG); os.remove(CFG + '.uitest')
    print('Tout est bon.' if not fails else f'{len(fails)} echec(s) : {fails}', flush=True)
    sys.exit(1 if fails else 0)


if __name__ == '__main__':
    main()
