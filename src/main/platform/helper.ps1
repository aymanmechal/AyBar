# AyBar native helper : processus PowerShell persistant qui expose quelques
# appels Win32 (barre des tâches, fenêtres ouvertes, touches système).
# Protocole : une requête JSON par ligne sur stdin, une réponse JSON par ligne sur stdout.

$ErrorActionPreference = 'Stop'
$utf8 = New-Object System.Text.UTF8Encoding $false
[Console]::OutputEncoding = $utf8
[Console]::InputEncoding = $utf8

$src = @"
using System;
using System.Text;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Threading;

public static class AyNative {
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L, T, R, B; }
  [StructLayout(LayoutKind.Sequential)] public struct APPBARDATA {
    public int cbSize; public IntPtr hWnd; public uint uCallbackMessage; public uint uEdge; public RECT rc; public IntPtr lParam;
  }
  delegate bool EnumProc(IntPtr h, IntPtr l);

  [DllImport("shell32.dll")] static extern UIntPtr SHAppBarMessage(uint msg, ref APPBARDATA d);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr FindWindow(string c, string w);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr FindWindowEx(IntPtr p, IntPtr after, string c, string w);
  [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h, int cmd);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr h, uint cmd);
  [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr h, int idx);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc cb, IntPtr l);
  [DllImport("user32.dll")] static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);
  [DllImport("user32.dll")] static extern bool PostMessage(IntPtr h, uint msg, IntPtr w, IntPtr l);
  [StructLayout(LayoutKind.Sequential)] public struct MONITORINFO { public int cbSize; public RECT rcMonitor; public RECT rcWork; public uint dwFlags; }
  [DllImport("user32.dll")] static extern bool IsZoomed(IntPtr h);
  [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr h, uint flags);
  [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr ctx);
  // Coordonnées physiques sur tous les écrans (même à 125 / 150 %), comme Electron
  public static void InitDpi() { try { SetProcessDpiAwarenessContext((IntPtr)(-4)); } catch {} }
  // App par défaut de chaque extension (".txt" -> chemin de l'exe) : sert aux fichiers récents par app
  [DllImport("shlwapi.dll", CharSet = CharSet.Unicode)] static extern int AssocQueryString(uint flags, int str, string assoc, string extra, StringBuilder outp, ref uint len);
  public static string Assoc(string[] exts) {
    var parts = new List<string>();
    foreach (string e in exts) {
      var sb = new StringBuilder(1024); uint n = 1024;
      string exe = AssocQueryString(0x40, 2, e, null, sb, ref n) == 0 ? sb.ToString() : ""; // ASSOCF_NOTRUNCATE, ASSOCSTR_EXECUTABLE
      parts.Add("\"" + Esc(e) + "\":\"" + Esc(exe) + "\"");
    }
    return "{" + string.Join(",", parts) + "}";
  }
  // Abonne la fenêtre du dock aux messages du shell (app qui clignote, fenêtre créée / détruite)
  [DllImport("user32.dll")] static extern bool RegisterShellHookWindow(IntPtr h);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern uint RegisterWindowMessage(string s);
  public static string ShellHook(long hwnd) {
    bool ok = RegisterShellHookWindow((IntPtr)hwnd);
    return "{\"ok\":" + (ok ? "true" : "false") + ",\"msg\":" + RegisterWindowMessage("SHELLHOOK") + ",\"taskbarCreated\":" + RegisterWindowMessage("TaskbarCreated") + ",\"err\":" + Marshal.GetLastWin32Error() + "}";
  }
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] static extern IntPtr MonitorFromWindow(IntPtr h, uint flags);
  [DllImport("user32.dll")] static extern bool GetMonitorInfo(IntPtr m, ref MONITORINFO mi);
  [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr h, int attr, out int val, int size);
  [DllImport("dwmapi.dll", EntryPoint = "DwmGetWindowAttribute")] static extern int DwmGetWindowRect(IntPtr h, int attr, out RECT val, int size);
  [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(uint access, bool inherit, uint pid);
  [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool QueryFullProcessImageName(IntPtr h, int flags, StringBuilder s, ref int size);

  // ---------- Barre des tâches ----------
  // La vraie barre (Explorer) : system.ps1 crée aussi une fenêtre « Shell_TrayWnd » pour lire les icônes cachées.
  static IntPtr RealTray() {
    IntPtr h = IntPtr.Zero, first = IntPtr.Zero;
    while ((h = FindWindowEx(IntPtr.Zero, h, "Shell_TrayWnd", null)) != IntPtr.Zero) {
      if (first == IntPtr.Zero) first = h;
      uint pid; GetWindowThreadProcessId(h, out pid);
      if (ProcPath(pid).ToLower().EndsWith("explorer.exe")) return h;
    }
    return first;
  }
  public static int GetTaskbarState() {
    var d = new APPBARDATA(); d.cbSize = Marshal.SizeOf(d);
    return (int)SHAppBarMessage(4, ref d).ToUInt32(); // ABM_GETSTATE
  }
  public static void SetTaskbarState(int state) {
    var d = new APPBARDATA(); d.cbSize = Marshal.SizeOf(d);
    d.hWnd = RealTray();
    d.lParam = (IntPtr)state;
    SHAppBarMessage(10, ref d); // ABM_SETSTATE
  }
  public static void ShowTaskbars(bool show) {
    int cmd = show ? 5 : 0;
    IntPtr main = RealTray();
    if (main != IntPtr.Zero) ShowWindow(main, cmd);
    IntPtr h = IntPtr.Zero;
    while ((h = FindWindowEx(IntPtr.Zero, h, "Shell_SecondaryTrayWnd", null)) != IntPtr.Zero) ShowWindow(h, cmd);
  }

  // ---------- Gardien : la barre Windows reste cachée ----------
  // Explorer la réaffiche (touche Windows, redémarrage d'explorer, veille, écran branché...).
  // Un hook d'événements la recache à l'instant où elle apparaît, + contrôle chaque seconde.
  delegate void WinEventProc(IntPtr hook, uint ev, IntPtr h, int idObj, int idChild, uint thread, uint time);
  [StructLayout(LayoutKind.Sequential)] struct MSG { public IntPtr h; public uint m; public IntPtr w, l; public uint t; public int x, y; }
  [DllImport("user32.dll")] static extern IntPtr SetWinEventHook(uint a, uint b, IntPtr mod, WinEventProc cb, uint pid, uint tid, uint flags);
  [DllImport("user32.dll")] static extern int GetMessage(out MSG m, IntPtr h, uint a, uint b);
  [DllImport("user32.dll")] static extern IntPtr DispatchMessage(ref MSG m);
  [DllImport("user32.dll")] static extern IntPtr SetTimer(IntPtr h, IntPtr id, uint ms, IntPtr fn);
  [DllImport("user32.dll")] static extern bool ShowWindowAsync(IntPtr h, int cmd);
  [DllImport("user32.dll")] static extern bool IsWindow(IntPtr h);
  static volatile bool guardOn = false;
  static Thread guardThread;
  static WinEventProc guardProc;
  static uint explorerPid = 0;
  static bool IsExplorerBar(IntPtr h) {
    var sb = new StringBuilder(64); GetClassName(h, sb, 64); string c = sb.ToString();
    if (c != "Shell_TrayWnd" && c != "Shell_SecondaryTrayWnd") return false;
    uint pid; GetWindowThreadProcessId(h, out pid);
    if (pid == explorerPid && pid != 0) return true;
    if (ProcPath(pid).ToLower().EndsWith("explorer.exe")) { explorerPid = pid; return true; }
    return false;
  }
  // Contrôle de chaque seconde sans réveiller Explorer : la barre trouvée est gardée tant qu'elle existe, et l'état
  // « masquage automatique » (un message envoyé à Explorer) n'est relu qu'à un changement de barre ou toutes les 10 s
  static IntPtr guardTray = IntPtr.Zero;
  static int guardTick = 0;
  // gardien coupé (guardOn = false sous ce verrou) : plus aucun contrôle en cours ne peut recacher la barre ou remettre le masquage auto
  static readonly object guardLock = new object();
  static void GuardCheck() { lock (guardLock) GuardCheckLocked(); }
  static void GuardCheckLocked() {
    if (!guardOn) return;
    bool fresh = guardTray == IntPtr.Zero || !IsWindow(guardTray) || !IsExplorerBar(guardTray);
    if (fresh) { guardTray = RealTray(); if (guardTray != IntPtr.Zero && !IsExplorerBar(guardTray)) guardTray = IntPtr.Zero; }
    IntPtr main = guardTray;
    if (main != IntPtr.Zero && IsWindowVisible(main)) ShowWindowAsync(main, 0);
    IntPtr h = IntPtr.Zero;
    while ((h = FindWindowEx(IntPtr.Zero, h, "Shell_SecondaryTrayWnd", null)) != IntPtr.Zero) if (IsWindowVisible(h)) ShowWindowAsync(h, 0);
    // explorer redémarré : il oublie le masquage automatique
    if (main != IntPtr.Zero && (fresh || ++guardTick % 10 == 0) && (GetTaskbarState() & 1) == 0) SetTaskbarState(1);
  }

  // ---------- Raccourcis de la barre Windows (Win+T, Win+B, Win+Alt+D) ----------
  // La barre Windows est cachée : Windows lui donnerait le clavier sans rien montrer. Un crochet clavier bas niveau
  // les garde pour AyBar (événement « winkey ») tant que la barre est cachée.
  delegate IntPtr LLKeyProc(int code, IntPtr w, IntPtr l);
  [StructLayout(LayoutKind.Sequential)] struct KBDLL { public uint vk, scan, flags, time; public IntPtr extra; }
  [DllImport("user32.dll", SetLastError = true)] static extern IntPtr SetWindowsHookEx(int id, LLKeyProc fn, IntPtr mod, uint tid);
  [DllImport("user32.dll")] static extern IntPtr CallNextHookEx(IntPtr h, int code, IntPtr w, IntPtr l);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern IntPtr GetModuleHandle(string n);
  [DllImport("user32.dll")] static extern bool UnhookWindowsHookEx(IntPtr h);
  [DllImport("user32.dll")] static extern bool PostThreadMessage(uint tid, uint msg, IntPtr w, IntPtr l);
  [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
  [DllImport("user32.dll")] static extern short GetAsyncKeyState(int vk);
  static readonly IntPtr KEY_MARK = (IntPtr)0xA7BA;
  static volatile bool winKeysOn = false;
  static uint swallowed = 0;
  static LLKeyProc keyProc;
  static Thread keyThread;
  static IntPtr keyHook = IntPtr.Zero;
  static void EmitAsync(string json) {
    ThreadPool.QueueUserWorkItem(_ => { try { Console.Out.WriteLine(json); Console.Out.Flush(); } catch { } });
  }
  static IntPtr KeyHook(int code, IntPtr w, IntPtr l) {
    if (code >= 0) {
      var k = (KBDLL)Marshal.PtrToStructure(l, typeof(KBDLL));
      int msg = (int)w; bool down = msg == 0x100 || msg == 0x104, up = msg == 0x101 || msg == 0x105;
      if (k.extra != KEY_MARK) { // pas la touche que l'on injecte soi-même
        if (k.vk == swallowed && up) { swallowed = 0; return (IntPtr)1; }
        if (down && k.vk == swallowed) return (IntPtr)1; // répétition automatique de la touche gardée
        if (down) swallowed = 0;
        // état réel de Win (et pas suivi à la main : après Win+L, le relâchement se fait sur l'écran verrouillé, invisible ici)
        bool win = (GetAsyncKeyState(0x5B) & 0x8000) != 0 || (GetAsyncKeyState(0x5C) & 0x8000) != 0;
        if (winKeysOn && win && down) {
          bool alt = (k.flags & 0x20) != 0;
          string target = k.vk == 0x54 && !alt ? "apps" : k.vk == 0x42 && !alt ? "tray" : k.vk == 0x44 && alt ? "clock" : null;
          if (target != null) {
            swallowed = k.vk;
            keybd_event(0xE8, 0, 0, (UIntPtr)0xA7BA); keybd_event(0xE8, 0, 2, (UIntPtr)0xA7BA); // touche non attribuée : sinon Démarrer s'ouvre au relâchement de Win
            EmitAsync("{\"event\":\"winkey\",\"key\":\"" + target + "\"}");
            return (IntPtr)1;
          }
        }
      }
    }
    return CallNextHookEx(IntPtr.Zero, code, w, l);
  }
  // Jeu plein écran : le crochet est retiré (aucune frappe du jeu ne passe par AyBar), reposé à la sortie du jeu
  static volatile bool gamePause = false;
  static uint keyThreadId = 0;
  static void InstallKeyHook() {
    if (keyHook != IntPtr.Zero) UnhookWindowsHookEx(keyHook);
    keyHook = IntPtr.Zero;
    if (winKeysOn && !gamePause) keyHook = SetWindowsHookEx(13, keyProc, GetModuleHandle(null), 0); // WH_KEYBOARD_LL
  }
  public static void GamePause(bool on) {
    gamePause = on;
    if (keyThreadId != 0) PostThreadMessage(keyThreadId, 0x0401, IntPtr.Zero, IntPtr.Zero);
  }
  static void WinKeys(bool on) {
    if (on == winKeysOn && keyThread != null) return; // déjà dans cet état : le crochet en place n'est pas reposé
    winKeysOn = on;
    if (keyThreadId != 0) { PostThreadMessage(keyThreadId, 0x0401, IntPtr.Zero, IntPtr.Zero); return; }
    if (!on || keyThread != null) return;
    keyProc = KeyHook;
    keyThread = new Thread(() => {
      keyThreadId = GetCurrentThreadId();
      InstallKeyHook();
      EmitAsync("{\"event\":\"winkeys\",\"ok\":" + (keyHook != IntPtr.Zero ? "true" : "false") + "}");
      // Windows retire sans prévenir un crochet trop lent (PC très chargé) : on le repose toutes les 10 min
      SetTimer(IntPtr.Zero, IntPtr.Zero, 600000, IntPtr.Zero);
      MSG m;
      while (GetMessage(out m, IntPtr.Zero, 0, 0) > 0) {
        if (m.m == 0x0113 || m.m == 0x0401) InstallKeyHook(); // reposé toutes les 10 min, ou jeu / gardien changé
        else DispatchMessage(ref m);
      }
    });
    keyThread.IsBackground = true;
    keyThread.Priority = ThreadPriority.Highest; // toutes les frappes passent par ici : jamais en retard, même si le helper est en priorité basse
    keyThread.Start();
  }
  // État d'origine de la barre Windows (donné par AyBar avec le gardien) : rendu par HostEnd si AyBar disparaît
  static int guardRestore = -1;
  public static void GuardRestoreTo(int state) { guardRestore = state; }
  // Fin de l'entrée standard : AyBar fermé. Gardien encore actif = AyBar tué ou planté (une fermeture normale le coupe avant)
  // Rend la barre Windows (état d'origine si state >= 0, puis affichée). Explorer applique les changements de façon
  // asynchrone et peut recacher la barre juste après : on insiste 1,5 s. Renvoie si la barre est visible à la fin.
  public static bool RestoreTaskbar(int state) {
    for (int i = 0; i < 6; i++) {
      if (state >= 0 && GetTaskbarState() != state) SetTaskbarState(state);
      ShowTaskbars(true);
      Thread.Sleep(250);
    }
    return IsWindowVisible(RealTray());
  }
  public static void HostEnd() {
    if (!guardOn) return;
    guardOn = false;
    int before = GetTaskbarState();
    RestoreTaskbar(guardRestore);
    // AyBar n'est plus là pour l'écrire : le helper note lui-même dans aybar.log ce qu'il a rendu
    string logf = Environment.GetEnvironmentVariable("AYBAR_LOG");
    if (!string.IsNullOrEmpty(logf)) {
      try {
        System.IO.File.AppendAllText(logf, "[" + DateTime.UtcNow.ToString("yyyy-MM-ddTHH:mm:ss.fffZ") + "] helper : AyBar fermé sans prévenir, barre Windows rendue (état " +
          before + " -> " + GetTaskbarState() + ", attendu " + guardRestore + ", visible " + IsWindowVisible(RealTray()) + ")\r\n");
      } catch { }
    }
  }
  public static void Guard(bool on) {
    lock (guardLock) guardOn = on;
    WinKeys(on);
    if (!on) return;
    if (guardThread == null) {
      guardProc = (hook, ev, h, idObj, idChild, thread, time) => {
        lock (guardLock) if (guardOn && idObj == 0 && h != IntPtr.Zero && IsExplorerBar(h)) ShowWindowAsync(h, 0);
      };
      guardThread = new Thread(() => {
        SetWinEventHook(0x8002, 0x8002, IntPtr.Zero, guardProc, 0, 0, 0); // EVENT_OBJECT_SHOW, hors contexte
        SetTimer(IntPtr.Zero, IntPtr.Zero, 1000, IntPtr.Zero);
        MSG m;
        while (GetMessage(out m, IntPtr.Zero, 0, 0) > 0) {
          if (m.m == 0x0113) { try { GuardCheck(); } catch { } }
          else DispatchMessage(ref m);
        }
      });
      guardThread.IsBackground = true;
      guardThread.Start();
    }
    GuardCheck();
  }

  // ---------- Fenêtres ----------
  static string Esc(string s) {
    if (s == null) return "";
    var sb = new StringBuilder();
    foreach (char c in s) {
      if (c == '"') sb.Append("\\\"");
      else if (c == '\\') sb.Append("\\\\");
      else if (c < 0x20) sb.AppendFormat("\\u{0:x4}", (int)c);
      else sb.Append(c);
    }
    return sb.ToString();
  }
  static string ProcPath(uint pid) {
    IntPtr hp = OpenProcess(0x1000, false, pid);
    if (hp == IntPtr.Zero) return "";
    try {
      var sb = new StringBuilder(1024); int size = sb.Capacity;
      return QueryFullProcessImageName(hp, 0, sb, ref size) ? sb.ToString() : "";
    } finally { CloseHandle(hp); }
  }
  // Écran d'une fenêtre (coin haut-gauche de l'écran, en pixels physiques) ; fonctionne aussi pour une fenêtre réduite
  static string MonKey(IntPtr h) {
    var mi = new MONITORINFO(); mi.cbSize = Marshal.SizeOf(mi);
    if (!GetMonitorInfo(MonitorFromWindow(h, 2), ref mi)) return "";
    return mi.rcMonitor.L + "," + mi.rcMonitor.T;
  }
  // Chemin de l'exe par processus, gardé d'un appel à l'autre (ListWindows tourne chaque seconde) ;
  // un processus sans fenêtre au tour suivant est oublié (un PID réutilisé repart de zéro)
  static Dictionary<uint, string> pathCache = new Dictionary<uint, string>();
  static string CachedPath(uint pid, HashSet<uint> seen) {
    seen.Add(pid);
    string p;
    lock (pathCache) { if (pathCache.TryGetValue(pid, out p) && p != "") return p; }
    p = ProcPath(pid);
    lock (pathCache) pathCache[pid] = p;
    return p;
  }
  // AppUserModelID par fenêtre (et processus : une app UWP change de CoreWindow), seulement une fois trouvé :
  // une app qui le pose après sa création (Chrome) est relue au tour suivant
  static Dictionary<string, string> aumidCache = new Dictionary<string, string>();
  static string CachedAumid(IntPtr h, uint pid, HashSet<string> seen) {
    string key = h.ToInt64() + ":" + pid, a;
    seen.Add(key);
    if (aumidCache.TryGetValue(key, out a)) return a;
    a = WindowAumid(h, pid);
    if (a != "") aumidCache[key] = a;
    return a;
  }
  public static string ListWindows(uint excludePid) {
    var items = new List<string>();
    var seen = new HashSet<uint>();
    var seenW = new HashSet<string>();
    IntPtr fg = GetForegroundWindow();
    EnumWindows((h, l) => {
      if (!IsWindowVisible(h)) return true;
      if (GetWindow(h, 4) != IntPtr.Zero) return true;               // fenêtre possédée
      int ex = GetWindowLong(h, -20);
      if ((ex & 0x80) != 0) return true;                              // WS_EX_TOOLWINDOW
      if ((ex & 0x08000000) != 0 && (ex & 0x40000) == 0) return true; // WS_EX_NOACTIVATE sans APPWINDOW (overlays)
      int cloaked; DwmGetWindowAttribute(h, 14, out cloaked, 4);
      if (cloaked != 0) return true;                                  // fenêtres UWP cachées
      var t = new StringBuilder(512); GetWindowText(h, t, 512);
      if (t.Length == 0) return true;
      var c = new StringBuilder(256); GetClassName(h, c, 256);
      string cls = c.ToString();
      if (cls == "Progman" || cls == "Shell_TrayWnd" || cls == "WorkerW") return true;
      uint pid; GetWindowThreadProcessId(h, out pid);
      if (pid == excludePid) return true;
      string pp = CachedPath(pid, seen);
      if (cls == "ApplicationFrameWindow") { uint cp = CoreWindowPid(h, pid); if (cp != 0) { pid = cp; pp = CachedPath(cp, seen); } }
      items.Add("{\"hwnd\":" + h.ToInt64() + ",\"pid\":" + pid + ",\"mon\":\"" + MonKey(h) + "\",\"title\":\"" + Esc(t.ToString()) +
                "\",\"cls\":\"" + Esc(cls) + "\",\"path\":\"" + Esc(pp) + "\",\"aumid\":\"" + Esc(CachedAumid(h, pid, seenW)) +
                "\",\"active\":" + (h == fg ? "true" : "false") + ",\"minimized\":" + (IsIconic(h) ? "true" : "false") + "}");
      return true;
    }, IntPtr.Zero);
    lock (pathCache) {
      var gone = new List<uint>();
      foreach (var x in pathCache.Keys) if (!seen.Contains(x)) gone.Add(x);
      foreach (var x in gone) pathCache.Remove(x);
    }
    var goneW = new List<string>();
    foreach (var x in aumidCache.Keys) if (!seenW.Contains(x)) goneW.Add(x);
    foreach (var x in goneW) aumidCache.Remove(x);
    return "[" + string.Join(",", items) + "]";
  }
  // Fenêtre au premier plan (temps d'écran) : app réelle (UWP : processus de la CoreWindow), null pour le bureau et la barre
  public static string Foreground(uint excludePid) {
    IntPtr h = GetForegroundWindow();
    if (h == IntPtr.Zero) return "null";
    var c = new StringBuilder(256); GetClassName(h, c, 256);
    string cls = c.ToString();
    if (cls == "Progman" || cls == "WorkerW" || cls == "Shell_TrayWnd" || cls == "Shell_SecondaryTrayWnd") return "null";
    uint pid; GetWindowThreadProcessId(h, out pid);
    if (pid == excludePid) return "null";
    if (cls == "ApplicationFrameWindow") { uint cp = CoreWindowPid(h, pid); if (cp != 0) pid = cp; }
    var t = new StringBuilder(512); GetWindowText(h, t, 512);
    return "{\"path\":\"" + Esc(ProcPath(pid)) + "\",\"aumid\":\"" + Esc(WindowAumid(h, pid)) + "\",\"title\":\"" + Esc(t.ToString()) + "\"}";
  }
  // Écrans ("L,T") remplis par des fenêtres (ni réduites, ni sur un autre bureau virtuel) : une fenêtre maximisée,
  // ou des fenêtres ancrées (moitiés, quarts, colonnes de Windows) qui touchent le bord du dock sur toute sa largeur.
  // top : dock en haut de l'écran (bord du haut de la zone de travail au lieu du bas).
  public static string ZoomedMonitors(uint excludePid, bool top) {
    var mons = new List<string>();
    var spans = new Dictionary<string, List<int[]>>(); // écran -> [gauche, droite] des fenêtres au bord du dock
    var works = new Dictionary<string, RECT>();
    const int tol = 8; // px physiques : arrondis des échelles, bords des fenêtres ancrées
    EnumWindows((h, l) => {
      if (!IsWindowVisible(h) || IsIconic(h)) return true;
      if (GetWindow(h, 4) != IntPtr.Zero) return true;
      int ex = GetWindowLong(h, -20);
      if ((ex & 0x80) != 0 || (ex & 0x20) != 0) return true; // WS_EX_TOOLWINDOW / WS_EX_TRANSPARENT
      int cloaked; DwmGetWindowAttribute(h, 14, out cloaked, 4);
      if (cloaked != 0) return true;
      uint pid; GetWindowThreadProcessId(h, out pid);
      if (pid == excludePid) return true;
      var c = new StringBuilder(256); GetClassName(h, c, 256);
      string cls = c.ToString();
      if (cls == "Progman" || cls == "WorkerW" || cls == "Shell_TrayWnd" || cls == "Shell_SecondaryTrayWnd" || cls == "Windows.UI.Core.CoreWindow"
          || cls == "XamlWindow" || cls == "ForegroundStaging" || cls == "MultitaskingViewFrame" || cls == "XamlExplorerHostIslandWindow") return true;
      var mi = new MONITORINFO(); mi.cbSize = Marshal.SizeOf(mi);
      if (!GetMonitorInfo(MonitorFromWindow(h, 2), ref mi)) return true;
      string k = mi.rcMonitor.L + "," + mi.rcMonitor.T;
      if (mons.Contains(k)) return true;
      if (IsZoomed(h)) { mons.Add(k); return true; }
      // fenêtre ancrée : redimensionnable (WS_THICKFRAME) et avec un titre (pas une superposition)
      if ((GetWindowLong(h, -16) & 0x00040000) == 0) return true;
      var t = new StringBuilder(8); if (GetWindowText(h, t, 8) == 0) return true;
      RECT r; // bords visibles (sans la marge invisible de redimensionnement de Windows 10/11)
      if (DwmGetWindowRect(h, 9, out r, Marshal.SizeOf(typeof(RECT))) != 0 && !GetWindowRect(h, out r)) return true;
      RECT w = mi.rcWork;
      bool atEdge = top ? Math.Abs(r.T - w.T) <= tol : Math.Abs(r.B - w.B) <= tol;
      int a = Math.Max(r.L, w.L), b = Math.Min(r.R, w.R);
      if (!atEdge || b - a < 100) return true;
      if (!spans.ContainsKey(k)) { spans[k] = new List<int[]>(); works[k] = w; }
      spans[k].Add(new[] { a, b });
      return true;
    }, IntPtr.Zero);
    foreach (var kv in spans) {
      if (mons.Contains(kv.Key)) continue;
      var list = kv.Value; list.Sort((x, y) => x[0].CompareTo(y[0]));
      RECT w = works[kv.Key]; int reach = w.L;
      foreach (var s in list) { if (s[0] > reach + tol) break; reach = Math.Max(reach, s[1]); }
      if (reach >= w.R - tol) mons.Add(kv.Key);
    }
    return "[" + string.Join(",", mons.ConvertAll(m => "\"" + m + "\"")) + "]";
  }
  [StructLayout(LayoutKind.Sequential)] struct WINDOWPLACEMENT { public int length, flags, showCmd; public int minX, minY, maxX, maxY; public RECT normal; }
  [DllImport("user32.dll")] static extern bool GetWindowPlacement(IntPtr h, ref WINDOWPLACEMENT wp);
  [DllImport("user32.dll")] static extern IntPtr SendMessageTimeout(IntPtr h, uint msg, IntPtr w, IntPtr l, uint flags, uint ms, out IntPtr res);
  // Fenêtre réduite ramenée comme le fait la barre Windows : l'app reçoit « Restaurer » (WM_SYSCOMMAND) et revient
  // d'elle-même à sa taille d'avant, agrandie comprise. ShowWindow seul ramenait certaines apps (sans cadre, Electron…)
  // en petit. App qui ne répond pas ou qui ignore la demande : ShowWindow, agrandie si elle l'était avant d'être réduite.
  static void Restore(IntPtr h) {
    IntPtr res;
    SendMessageTimeout(h, 0x0112, (IntPtr)0xF120, IntPtr.Zero, 0x0002, 500, out res); // SC_RESTORE, SMTO_ABORTIFHUNG
    if (!IsIconic(h)) return;
    var wp = new WINDOWPLACEMENT(); wp.length = Marshal.SizeOf(typeof(WINDOWPLACEMENT));
    bool max = GetWindowPlacement(h, ref wp) && (wp.flags & 2) != 0; // WPF_RESTORETOMAXIMIZED
    ShowWindow(h, max ? 3 : 9); // SW_SHOWMAXIMIZED : SW_RESTORE
  }
  public static void Focus(long hwnd, bool toggle) {
    IntPtr h = (IntPtr)hwnd;
    if (toggle && GetForegroundWindow() == h && !IsIconic(h)) { ShowWindow(h, 6); return; } // SW_MINIMIZE
    if (IsIconic(h)) Restore(h);
    keybd_event(0x12, 0, 0, UIntPtr.Zero); keybd_event(0x12, 0, 2, UIntPtr.Zero); // astuce ALT pour SetForegroundWindow
    SetForegroundWindow(h);
  }
  // Fenêtre sans cadre au premier rang de chaque écran qu'elle couvre entièrement (jeu ou vidéo plein écran),
  // même sans le focus : clic sur Discord sur l'autre écran, plein écran sur un écran sur le côté…
  // Clé "L,T" de l'écran -> fenêtre. Les petites fenêtres « toujours au-dessus » (lecteur flottant) sont ignorées.
  static Dictionary<string, IntPtr> CoveredWindows(uint excludePid) {
    var seen = new HashSet<string>();
    var res = new Dictionary<string, IntPtr>();
    EnumWindows((h, l) => {
      if (!IsWindowVisible(h) || IsIconic(h) || GetWindow(h, 4) != IntPtr.Zero) return true;
      int ex = GetWindowLong(h, -20);
      if ((ex & 0x80) != 0 || (ex & 0x20) != 0) return true;
      int cloaked; DwmGetWindowAttribute(h, 14, out cloaked, 4);
      if (cloaked != 0) return true;
      uint pid; GetWindowThreadProcessId(h, out pid);
      if (pid == excludePid) return true;
      var c = new StringBuilder(256); GetClassName(h, c, 256);
      string cls = c.ToString();
      if (cls == "Progman" || cls == "WorkerW" || cls == "Shell_TrayWnd" || cls == "Shell_SecondaryTrayWnd" || cls == "Windows.UI.Core.CoreWindow"
          || cls == "XamlWindow" || cls == "ForegroundStaging" || cls == "MultitaskingViewFrame" || cls == "XamlExplorerHostIslandWindow") return true;
      RECT r; var mi = new MONITORINFO(); mi.cbSize = Marshal.SizeOf(mi);
      if (!GetWindowRect(h, out r) || !GetMonitorInfo(MonitorFromWindow(h, 2), ref mi)) return true;
      string k = mi.rcMonitor.L + "," + mi.rcMonitor.T;
      if (seen.Contains(k)) return true;
      bool full = r.L <= mi.rcMonitor.L && r.T <= mi.rcMonitor.T && r.R >= mi.rcMonitor.R && r.B >= mi.rcMonitor.B;
      if (!full && (ex & 0x8) != 0) return true; // WS_EX_TOPMOST : petite fenêtre au-dessus, on regarde derrière
      seen.Add(k);
      bool frameless = (GetWindowLong(h, -16) & 0x00C40000) == 0;
      var t = new StringBuilder(8); GetWindowText(h, t, 8);
      if (full && frameless && t.Length > 0) res[k] = h;
      return true;
    }, IntPtr.Zero);
    return res;
  }
  public static string CoveredMonitors(uint excludePid) {
    var l = new List<string>();
    foreach (var k in CoveredWindows(excludePid).Keys) l.Add("\"" + k + "\"");
    return "[" + string.Join(",", l.ToArray()) + "]";
  }
  // Vrai si la fenêtre au premier plan couvre l'écran principal (vidéo, jeu...) ; sinon, une fenêtre sans cadre
  // qui le couvre encore alors que le focus est ailleurs (jeu sans bordure + Discord sur l'autre écran)
  public static string ForegroundFullscreen(uint excludePid) {
    string s = FullscreenCheck(excludePid, true);
    if (s != "") return s;
    var mi = new MONITORINFO(); mi.cbSize = Marshal.SizeOf(mi);
    if (!GetMonitorInfo(MonitorFromWindow(IntPtr.Zero, 1), ref mi)) return ""; // MONITOR_DEFAULTTOPRIMARY
    IntPtr g;
    if (!CoveredWindows(excludePid).TryGetValue(mi.rcMonitor.L + "," + mi.rcMonitor.T, out g)) return "";
    var t = new StringBuilder(256); GetWindowText(g, t, 256);
    return "* (sans le focus) " + t.ToString();
  }
  // Comme ci-dessus, mais sur n'importe quel écran : renvoie "L,T" de l'écran concerné (docks secondaires)
  public static string FullscreenMonitor(uint excludePid) {
    string s = FullscreenCheck(excludePid, false);
    return s == "" ? "" : (s.StartsWith("* ") ? "* " : "") + MonKey(GetForegroundWindow());
  }
  static string FullscreenCheck(uint excludePid, bool primaryOnly) {
    IntPtr h = GetForegroundWindow();
    if (h == IntPtr.Zero) return "";
    uint pid; GetWindowThreadProcessId(h, out pid);
    if (pid == excludePid) return "";
    // Sans barre de titre ni bord (WS_CAPTION / WS_THICKFRAME) : vrai plein écran, même si Windows la dit encore
    // « maximisée » (Chrome et Edge gardent ce drapeau pendant une vidéo YouTube en plein écran).
    bool frameless = (GetWindowLong(h, -16) & 0x00C40000) == 0;
    if (IsZoomed(h) && !frameless) return ""; // fenêtre maximisée ≠ plein écran
    int ex = GetWindowLong(h, -20);
    if ((ex & 0x80) != 0 || (ex & 0x20) != 0) return "";            // WS_EX_TOOLWINDOW / WS_EX_TRANSPARENT : superpositions
    if (GetWindow(h, 4) != IntPtr.Zero) return "";                  // fenêtre possédée (popups, overlays)
    int cloaked; DwmGetWindowAttribute(h, 14, out cloaked, 4);
    if (cloaked != 0) return "";
    var c = new StringBuilder(256); GetClassName(h, c, 256);
    string cls = c.ToString();
    if (cls == "Progman" || cls == "WorkerW" || cls == "Shell_TrayWnd" || cls == "Windows.UI.Core.CoreWindow" || cls == "XamlWindow"
        || cls == "ForegroundStaging" || cls == "MultitaskingViewFrame" || cls == "XamlExplorerHostIslandWindow") return "";
    RECT r; if (!GetWindowRect(h, out r)) return "";
    var mi = new MONITORINFO(); mi.cbSize = Marshal.SizeOf(mi);
    if (!GetMonitorInfo(MonitorFromWindow(h, 2), ref mi)) return "";
    if (primaryOnly && (mi.dwFlags & 1) == 0) return ""; // seulement l'écran principal (celui du dock)
    bool full = r.L <= mi.rcMonitor.L && r.T <= mi.rcMonitor.T && r.R >= mi.rcMonitor.R && r.B >= mi.rcMonitor.B;
    if (!full) return "";
    var t = new StringBuilder(256); GetWindowText(h, t, 256);
    if (t.Length == 0) return "";
    return (frameless ? "* " : "") + cls + " | " + t.ToString(); // « * » : sans cadre, plein écran sûr
  }
  // Pendant un glisser de fichier : met la fenêtre au premier plan visuel sans l'activer (Windows refuse
  // d'activer une autre fenêtre pendant un glisser), pour qu'on puisse y déposer le fichier.
  [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int cx, int cy, uint flags);
  public static void Peek(long hwnd) {
    IntPtr h = (IntPtr)hwnd;
    if (IsIconic(h)) ShowWindow(h, 4); // SW_SHOWNOACTIVATE
    SetWindowPos(h, (IntPtr)(-1), 0, 0, 0, 0, 0x0013); // HWND_TOPMOST | NOMOVE | NOSIZE | NOACTIVATE
    SetWindowPos(h, (IntPtr)(-2), 0, 0, 0, 0, 0x0013); // puis NOTOPMOST : reste devant sans être épinglée
  }
  public static void Minimize(long hwnd) { ShowWindow((IntPtr)hwnd, 6); }
  // Clic sur l'icône d'une app (comme la barre Windows / le Dock) :
  // l'app est au premier plan -> on réduit toutes ses fenêtres ; sinon -> on ramène la plus récente.
  // hwnds arrive trié par ordre Z (la plus récente d'abord).
  public static string ToggleGroup(long[] hwnds) {
    if (hwnds == null || hwnds.Length == 0) return "\"none\"";
    IntPtr fg = GetForegroundWindow(), fgRoot = GetAncestor(fg, 3);
    bool active = false;
    foreach (long l in hwnds) { IntPtr h = (IntPtr)l; if ((h == fg || h == fgRoot) && !IsIconic(h)) active = true; }
    if (active) {
      foreach (long l in hwnds) { IntPtr h = (IntPtr)l; if (!IsIconic(h)) ShowWindow(h, 6); }
      return "\"min\"";
    }
    Focus(hwnds[0], false);
    return "\"show\"";
  }
  // Bouton agrandir de l'aperçu : agrandit, ou restaure si déjà agrandie
  public static void MaximizeToggle(long hwnd) {
    IntPtr h = (IntPtr)hwnd;
    ShowWindow(h, IsZoomed(h) ? 9 : 3);
    keybd_event(0x12, 0, 0, UIntPtr.Zero); keybd_event(0x12, 0, 2, UIntPtr.Zero);
    SetForegroundWindow(h);
  }
  [DllImport("user32.dll")] static extern bool IsWindowEnabled(IntPtr h);
  [DllImport("user32.dll")] static extern IntPtr GetLastActivePopup(IntPtr h);
  [DllImport("user32.dll")] static extern bool EndTask(IntPtr h, bool shutDown, bool force);
  // Fermer comme la croix de la fenêtre (menu système, même réduite) : certaines apps ignorent un WM_CLOSE seul.
  // Boîte de dialogue ouverte (document non enregistré…) : elle est montrée. Message refusé (app lancée en
  // administrateur) : la demande passe par le système (EndTask sans forcer, jamais d'arrêt du processus).
  public static string Close(long hwnd) {
    IntPtr h = (IntPtr)hwnd;
    if (!IsWindow(h)) return "\"gone\"";
    IntPtr pop = GetLastActivePopup(h);
    if (!IsWindowEnabled(h) && pop != IntPtr.Zero && pop != h) { Focus(hwnd, false); SetForegroundWindow(pop); return "\"dialog\""; }
    if (PostMessage(h, 0x0112, (IntPtr)0xF060, IntPtr.Zero)) return "\"ok\"";
    ThreadPool.QueueUserWorkItem(delegate { EndTask(h, false, false); });
    return "\"system\"";
  }

  // ---------- AppBar : réserve une bande d'écran (les fenêtres maximisées s'arrêtent au-dessus du dock) ----------
  [DllImport("user32.dll")] static extern bool SystemParametersInfo(uint a, uint b, ref RECT r, uint f);
  [DllImport("shell32.dll")] static extern int SHQueryUserNotificationState(out int state);
  public static string AppBarNew(long hwnd, uint msg) {
    var d = new APPBARDATA(); d.cbSize = Marshal.SizeOf(d); d.hWnd = (IntPtr)hwnd; d.uCallbackMessage = msg;
    if (SHAppBarMessage(0, ref d).ToUInt32() != 0) return "true"; // ABM_NEW
    SHAppBarMessage(1, ref d); // déjà connue d'Explorer (enregistrement perdu de vue) : on repart de zéro
    return SHAppBarMessage(0, ref d).ToUInt32() != 0 ? "true" : "false";
  }
  public static string AppBarSetPos(long hwnd, uint edge, int l, int t, int r, int b) {
    var d = new APPBARDATA(); d.cbSize = Marshal.SizeOf(d); d.hWnd = (IntPtr)hwnd; d.uEdge = edge;
    d.rc.L = l; d.rc.T = t; d.rc.R = r; d.rc.B = b;
    int h = b - t;
    SHAppBarMessage(2, ref d); // ABM_QUERYPOS : le shell ajuste le rectangle
    if (edge == 3) d.rc.T = d.rc.B - h; else d.rc.B = d.rc.T + h;
    SHAppBarMessage(3, ref d); // ABM_SETPOS
    return "[" + d.rc.L + "," + d.rc.T + "," + d.rc.R + "," + d.rc.B + "]";
  }
  public static void AppBarRemove(long hwnd) {
    var d = new APPBARDATA(); d.cbSize = Marshal.SizeOf(d); d.hWnd = (IntPtr)hwnd;
    SHAppBarMessage(1, ref d); // ABM_REMOVE
  }
  public static string WorkArea() {
    var r = new RECT(); SystemParametersInfo(0x30, 0, ref r, 0);
    return "[" + r.L + "," + r.T + "," + r.R + "," + r.B + "]";
  }
  // État de notification Windows : 2 = app plein écran, 3 = jeu D3D plein écran, 4 = présentation
  public static int NotificationState() { int s; return SHQueryUserNotificationState(out s) == 0 ? s : 0; }

  // ---------- Icônes haute définition (IShellItemImageFactory : alpha propre, sans flèche de raccourci) ----------
  [StructLayout(LayoutKind.Sequential)] public struct SIZE { public int cx, cy; }
  [ComImport, Guid("bcc18b79-ba16-442f-80c4-8a59c30c463b"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IShellItemImageFactory { [PreserveSig] int GetImage(SIZE size, int flags, out IntPtr phbm); }
  [DllImport("shell32.dll", CharSet = CharSet.Unicode)]
  static extern int SHCreateItemFromParsingName(string path, IntPtr pbc, ref Guid riid, [MarshalAs(UnmanagedType.Interface)] out IShellItemImageFactory ppv);
  [DllImport("gdi32.dll")] static extern bool DeleteObject(IntPtr h);
  public static string Icon(string target, int size) {
    Guid iid = new Guid("bcc18b79-ba16-442f-80c4-8a59c30c463b");
    IShellItemImageFactory f;
    if (SHCreateItemFromParsingName(target, IntPtr.Zero, ref iid, out f) != 0 || f == null) return "";
    var sz = new SIZE(); sz.cx = size; sz.cy = size;
    IntPtr hbm;
    if (f.GetImage(sz, 0x4 | 0x1, out hbm) != 0 || hbm == IntPtr.Zero) { Marshal.ReleaseComObject(f); return ""; } // ICONONLY | BIGGERSIZEOK
    try {
      using (var src = System.Drawing.Image.FromHbitmap(hbm)) {
        var rect = new System.Drawing.Rectangle(0, 0, src.Width, src.Height);
        var bd = src.LockBits(rect, System.Drawing.Imaging.ImageLockMode.ReadOnly, src.PixelFormat);
        System.Drawing.Bitmap outBmp;
        try {
          using (var tmp = new System.Drawing.Bitmap(bd.Width, bd.Height, bd.Stride, System.Drawing.Imaging.PixelFormat.Format32bppArgb, bd.Scan0))
            outBmp = new System.Drawing.Bitmap(tmp);
        } finally { src.UnlockBits(bd); }
        // icône sans canal alpha (anciens .ico) : on rend le fond opaque
        bool anyAlpha = false;
        for (int y = 0; y < outBmp.Height && !anyAlpha; y += 2) for (int x = 0; x < outBmp.Width; x += 2) { if (outBmp.GetPixel(x, y).A != 0) { anyAlpha = true; break; } }
        if (!anyAlpha) { outBmp.Dispose(); var o = System.Drawing.Image.FromHbitmap(hbm); outBmp = new System.Drawing.Bitmap(o); o.Dispose(); }
        using (outBmp) using (var ms = new System.IO.MemoryStream()) {
          outBmp.Save(ms, System.Drawing.Imaging.ImageFormat.Png);
          return "data:image/png;base64," + Convert.ToBase64String(ms.ToArray());
        }
      }
    } finally { DeleteObject(hbm); Marshal.ReleaseComObject(f); }
  }

  // AppUserModelID d'une fenêtre (apps UWP / Store, Chrome par profil…) pour retrouver la vraie icône
  [StructLayout(LayoutKind.Sequential)] public struct PROPERTYKEY { public Guid fmtid; public uint pid; }
  [StructLayout(LayoutKind.Explicit)] public struct PROPVARIANT { [FieldOffset(0)] public ushort vt; [FieldOffset(8)] public IntPtr p; [FieldOffset(16)] public IntPtr p2; }
  [ComImport, Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IPropertyStore {
    [PreserveSig] int GetCount(out uint c); [PreserveSig] int GetAt(uint i, out PROPERTYKEY k);
    [PreserveSig] int GetValue(ref PROPERTYKEY k, out PROPVARIANT v);
    [PreserveSig] int SetValue(ref PROPERTYKEY k, ref PROPVARIANT v); [PreserveSig] int Commit();
  }
  [DllImport("shell32.dll")] static extern int SHGetPropertyStoreForWindow(IntPtr h, ref Guid riid, [MarshalAs(UnmanagedType.Interface)] out IPropertyStore ps);
  [DllImport("ole32.dll")] static extern int PropVariantClear(ref PROPVARIANT v);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern int GetApplicationUserModelId(IntPtr hp, ref uint len, StringBuilder sb);
  static string WindowAumid(IntPtr h, uint pid) {
    try {
      Guid iid = new Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99");
      IPropertyStore ps;
      if (SHGetPropertyStoreForWindow(h, ref iid, out ps) == 0 && ps != null) {
        try {
          var k = new PROPERTYKEY(); k.fmtid = new Guid("9F4C2855-9F79-4B39-A8D0-E1D42DE1D5F3"); k.pid = 5;
          PROPVARIANT v;
          if (ps.GetValue(ref k, out v) == 0) {
            string s = v.vt == 31 ? Marshal.PtrToStringUni(v.p) : null;
            PropVariantClear(ref v);
            if (!string.IsNullOrEmpty(s)) return s;
          }
        } finally { Marshal.ReleaseComObject(ps); }
      }
    } catch { }
    IntPtr hp = OpenProcess(0x1000, false, pid);
    if (hp == IntPtr.Zero) return "";
    try { var sb = new StringBuilder(256); uint len = 256; return GetApplicationUserModelId(hp, ref len, sb) == 0 ? sb.ToString() : ""; }
    finally { CloseHandle(hp); }
  }
  // Fenêtre réelle d'une app UWP hébergée par ApplicationFrameHost
  delegate bool EnumChildProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr p, EnumChildProc cb, IntPtr l);
  static uint CoreWindowPid(IntPtr frame, uint framePid) {
    uint found = 0;
    EnumChildWindows(frame, (c, l) => { uint p; GetWindowThreadProcessId(c, out p); if (p != framePid) { found = p; return false; } return true; }, IntPtr.Zero);
    return found;
  }

  // ---------- Clavier ----------
  public static void Key(byte vk) { keybd_event(vk, 0, 0, UIntPtr.Zero); keybd_event(vk, 0, 2, UIntPtr.Zero); }
  public static void Combo(byte a, byte b) {
    keybd_event(a, 0, 0, UIntPtr.Zero); keybd_event(b, 0, 0, UIntPtr.Zero);
    keybd_event(b, 0, 2, UIntPtr.Zero); keybd_event(a, 0, 2, UIntPtr.Zero);
  }
  // Raccourci complet (widget Raccourcis) : touches appuyées dans l'ordre, relâchées dans l'ordre inverse.
  // Flèches, touches de navigation, Win et multimédia sont des touches « étendues » (sinon : pavé numérique).
  static bool Extended(int vk) { return (vk >= 0x21 && vk <= 0x2E) || vk == 0x5B || vk == 0x5C || vk == 0xA5 || (vk >= 0xA6 && vk <= 0xB7); }
  public static void KeyChord(int[] vks) {
    for (int i = 0; i < vks.Length; i++) keybd_event((byte)vks[i], 0, Extended(vks[i]) ? 1u : 0u, UIntPtr.Zero);
    for (int i = vks.Length - 1; i >= 0; i--) keybd_event((byte)vks[i], 0, Extended(vks[i]) ? 3u : 2u, UIntPtr.Zero);
  }
  // Texte tapé caractère par caractère (KEYEVENTF_UNICODE : indépendant de la disposition du clavier) ;
  // retour à la ligne = Entrée, tabulation = Tab
  [StructLayout(LayoutKind.Sequential)] public struct KEYBDINPUT { public ushort wVk; public ushort wScan; public uint dwFlags; public uint time; public IntPtr dwExtraInfo; }
  [StructLayout(LayoutKind.Sequential)] public struct MOUSEINPUT { public int dx; public int dy; public uint mouseData; public uint dwFlags; public uint time; public IntPtr dwExtraInfo; }
  [StructLayout(LayoutKind.Explicit)] public struct INPUTUNION { [FieldOffset(0)] public MOUSEINPUT mi; [FieldOffset(0)] public KEYBDINPUT ki; }
  [StructLayout(LayoutKind.Sequential)] public struct INPUT { public uint type; public INPUTUNION u; }
  [DllImport("user32.dll")] static extern uint SendInput(uint n, INPUT[] inputs, int size);
  public static void TypeText(string text) {
    var l = new List<INPUT>();
    foreach (char ch in text) {
      if (ch == '\r') continue;
      ushort vk = ch == '\n' ? (ushort)0x0D : ch == '\t' ? (ushort)0x09 : (ushort)0;
      for (int up = 0; up < 2; up++) {
        var i = new INPUT(); i.type = 1;
        if (vk != 0) { i.u.ki.wVk = vk; i.u.ki.dwFlags = up == 1 ? 2u : 0u; }
        else { i.u.ki.wScan = ch; i.u.ki.dwFlags = 4u | (up == 1 ? 2u : 0u); }
        l.Add(i);
      }
    }
    if (l.Count > 0) SendInput((uint)l.Count, l.ToArray(), Marshal.SizeOf(typeof(INPUT)));
  }

  // ---------- Mémoire : rend au système la RAM inutilisée (soi-même + processus AyBar donnés) ----------
  [DllImport("psapi.dll")] static extern bool EmptyWorkingSet(IntPtr h);
  [DllImport("kernel32.dll")] static extern IntPtr GetCurrentProcess();
  public static void Trim(int[] pids) {
    EmptyWorkingSet(GetCurrentProcess());
    if (pids == null) return;
    foreach (int p in pids) {
      IntPtr h = OpenProcess(0x0500, false, (uint)p); // QUERY_INFORMATION | SET_QUOTA
      if (h == IntPtr.Zero) continue;
      EmptyWorkingSet(h); CloseHandle(h);
    }
  }
}
"@

Add-Type -TypeDefinition $src -Language CSharp -ReferencedAssemblies System.Drawing
[AyNative]::InitDpi()

function Reply($id, $ok, $payload) {
  if ($ok) { $line = '{"id":' + $id + ',"ok":true,"result":' + $payload + '}' }
  else { $msg = ($payload -replace '\\', '\\' -replace '"', '\"' -replace "[\r\n]+", ' '); $line = '{"id":' + $id + ',"ok":false,"error":"' + $msg + '"}' }
  [Console]::Out.WriteLine($line)
  [Console]::Out.Flush()
}

[Console]::Out.WriteLine('{"ready":true}')
[Console]::Out.Flush()

while ($true) {
  $line = [Console]::In.ReadLine()
  if ($null -eq $line) { [AyNative]::HostEnd(); break }
  if ($line.Trim() -eq '') { continue }
  $req = $null
  try {
    $req = $line | ConvertFrom-Json
    $a = $req.args
    $res = 'null'
    switch ($req.cmd) {
      'taskbar-get'  { $res = [string][AyNative]::GetTaskbarState() }
      'taskbar-set'  { [AyNative]::SetTaskbarState([int]$a.state) }
      'taskbar-show' { [AyNative]::ShowTaskbars([bool]$a.show) }
      'taskbar-restore' { $res = if ([AyNative]::RestoreTaskbar([int]$a.state)) { 'true' } else { 'false' } }
      'game-pause'    { [AyNative]::GamePause([bool]$a.on) }
      'taskbar-guard' { if ($null -ne $a.restore) { [AyNative]::GuardRestoreTo([int]$a.restore) }; [AyNative]::Guard([bool]$a.on) }
      'windows'      { $res = [AyNative]::ListWindows([uint32]$a.excludePid) }
      'foreground'   { $res = [AyNative]::Foreground([uint32]$a.excludePid) }
      'fullscreen'   { $res = '"' + ([AyNative]::ForegroundFullscreen([uint32]$a.excludePid) -replace '\\', '\\' -replace '"', '\"') + '"' }
      'covered-mons' { $res = [AyNative]::CoveredMonitors([uint32]$a.excludePid) }
      'fullscreen-mon' { $res = '"' + [AyNative]::FullscreenMonitor([uint32]$a.excludePid) + '"' }
      'zoomed'       { $res = [AyNative]::ZoomedMonitors([uint32]$a.excludePid, [bool]$a.top) }
      'assoc'        { $res = [AyNative]::Assoc([string[]]@($a.exts)) }
      'peek'         { [AyNative]::Peek([long]$a.hwnd) }
      'shellhook'    { $res = [AyNative]::ShellHook([long]$a.hwnd) }
      'focus'        { [AyNative]::Focus([long]$a.hwnd, [bool]$a.toggle) }
      'minimize'     { [AyNative]::Minimize([long]$a.hwnd) }
      'toggle-group' { $res = [AyNative]::ToggleGroup([long[]]@($a.hwnds)) }
      'maximize'     { [AyNative]::MaximizeToggle([long]$a.hwnd) }
      'close'        { $res = [AyNative]::Close([long]$a.hwnd) }
      'key'          { [AyNative]::Key([byte]$a.vk) }
      'combo'        { [AyNative]::Combo([byte]$a.a, [byte]$a.b) }
      'keys'         { [AyNative]::KeyChord([int[]]@($a.vks)) }
      'type-text'    { [AyNative]::TypeText([string]$a.text) }
      'appbar-new'    { $res = [AyNative]::AppBarNew([long]$a.hwnd, [uint32]$a.msg) }
      'appbar-setpos' { $res = [AyNative]::AppBarSetPos([long]$a.hwnd, [uint32]$a.edge, [int]$a.l, [int]$a.t, [int]$a.r, [int]$a.b) }
      'appbar-remove' { [AyNative]::AppBarRemove([long]$a.hwnd) }
      'workarea'      { $res = [AyNative]::WorkArea() }
      'notifstate'    { $res = [string][AyNative]::NotificationState() }
      'volumes'       {
        $v = @([System.IO.DriveInfo]::GetDrives() | Where-Object { ($_.DriveType -eq 'Fixed' -or $_.DriveType -eq 'Removable') -and $_.IsReady } | ForEach-Object {
          [pscustomobject]@{ letter = $_.Name.Substring(0, 1); label = $_.VolumeLabel; total = $_.TotalSize; free = $_.AvailableFreeSpace; type = [string]$_.DriveType }
        })
        $res = if ($v.Count) { ConvertTo-Json -InputObject $v -Compress } else { '[]' }
      }
      'icon'          { $res = '"' + [AyNative]::Icon([string]$a.path, [int]$a.size) + '"' }
      'trim'         { [GC]::Collect(); [GC]::WaitForPendingFinalizers(); [AyNative]::Trim([int[]]@($a.pids)) }
      'ping'         { $res = '"pong"' }
      default        { throw "Commande inconnue: $($req.cmd)" }
    }
    Reply $req.id $true $res
  } catch {
    $id = if ($req -and $req.id) { $req.id } else { 0 }
    Reply $id $false "$_"
  }
}
