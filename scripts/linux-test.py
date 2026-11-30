"""Test du vrai helper Linux sous X11 (Xvfb, sans gestionnaire de fenêtres) : une fenêtre xmessage doit apparaître
dans le dock, puis le dock doit se ranger quand elle passe en plein écran (_NET_WM_STATE_FULLSCREEN) et revenir après.
Sans gestionnaire de fenêtres, personne ne tient _NET_CLIENT_LIST ni _NET_ACTIVE_WINDOW : le test les pose lui-même.
Usage : python3 scripts/linux-test.py [commande d'AyBar...]   (par défaut : dist/linux-unpacked/aybar --no-sandbox)
À lancer dans un écran X dédié (xvfb-run) : le test modifie les propriétés de la fenêtre racine."""
import os
import re
import signal
import subprocess
import sys
import tempfile
import time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
APP = sys.argv[1:] or [os.path.join(ROOT, 'dist', 'linux-unpacked', 'aybar'), '--no-sandbox']
TITLE = 'AyBar test'
CFG = tempfile.mkdtemp(prefix='aybar-lx-')
LOG = os.path.join(CFG, 'AyBar', 'aybar.log')
BAD = re.compile(r'Cannot find module|uncaught|TypeError|ReferenceError|is not a function|is not defined', re.I)


def x(*args):
    return subprocess.run(args, capture_output=True, text=True, check=True).stdout


def log():
    try:
        with open(LOG, encoding='utf-8') as f:
            return f.read()
    except FileNotFoundError:
        return ''


def wait_log(pattern, timeout, since=0):
    end = time.time() + timeout
    while time.time() < end:
        if re.search(pattern, log()[since:]):
            return True
        time.sleep(0.3)
    return False


def main():
    msg = subprocess.Popen(['xmessage', '-title', TITLE, 'plein écran simulé'])
    wid = None
    for _ in range(50):
        m = re.search(r'(0x[0-9a-f]+) "' + TITLE + '"', x('xwininfo', '-root', '-tree'))
        if m:
            wid = m.group(1)
            break
        time.sleep(0.1)
    if not wid:
        sys.exit('fenêtre xmessage introuvable')
    x('xprop', '-root', '-f', '_NET_CLIENT_LIST', '32x', '-set', '_NET_CLIENT_LIST', wid)
    x('xprop', '-root', '-f', '_NET_ACTIVE_WINDOW', '32x', '-set', '_NET_ACTIVE_WINDOW', wid)

    # infobulles et libellés du dock écrites dans le journal (console.warn du rendu) une fois la capture faite
    dump = "console.warn('DOCK', [...document.querySelectorAll('[data-tip], [aria-label]')].map((n) => n.dataset.tip || n.getAttribute('aria-label')).join(' | '))"
    env = {**os.environ, 'XDG_CONFIG_HOME': CFG, 'AYBAR_SNAPSHOT': os.path.join(CFG, 'lx-test.png'), 'AYBAR_SNAPSHOT_QUIT': '0',
           'AYBAR_SNAPSHOT_DELAY': '4000', 'AYBAR_SNAPSHOT_JS2': dump}
    env.pop('AYBAR_FAKE', None)
    app = subprocess.Popen(APP, env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)
    fails = []
    try:
        if not wait_log(r'snapshot ', 40):
            fails.append('pas de capture du dock')
        if 'helper du système' not in log():
            fails.append('le vrai helper Linux n\'a pas été choisi')
        if not re.search(r'DOCK .*' + TITLE, log()):
            fails.append(f'« {TITLE} » absent du dock')
        n = len(log())
        x('xprop', '-id', wid, '-f', '_NET_WM_STATE', '32a', '-set', '_NET_WM_STATE', '_NET_WM_STATE_FULLSCREEN')
        if not wait_log(r'plein écran : dock masqué', 10, n):
            fails.append('dock non rangé devant le plein écran')
        n = len(log())
        x('xprop', '-id', wid, '-remove', '_NET_WM_STATE')
        if not wait_log(r'dock affiché', 10, n):
            fails.append('dock non revenu après le plein écran')
    finally:
        # tout le groupe : avec « npx electron . », le signal au seul npx ne ferme pas Electron
        os.killpg(app.pid, signal.SIGTERM)
        try:
            app.wait(20)
        except subprocess.TimeoutExpired:
            os.killpg(app.pid, signal.SIGKILL)
        msg.kill()
    print(log())
    fails += ['erreur au journal : ' + line for line in log().splitlines() if BAD.search(line)]
    for f in fails:
        print('ÉCHEC :', f)
    print('Tout est bon' if not fails else f'{len(fails)} échec(s)')
    sys.exit(1 if fails else 0)


main()
