// AyBar : hôte natif compilé (remplace les boucles PowerShell de helper.ps1 et system.ps1).
// Le code Win32 reste celui des scripts (classes AyNative et AySys, extraites et compilées avec ce fichier) :
// seuls la boucle d'échange JSON et les commandes écrites en PowerShell sont ici.
// Même protocole : une requête JSON par ligne sur stdin, une réponse par ligne sur stdout, {"ready":true} au départ.
// Usage : aybar-native.exe helper | system
using System;
using System.IO;
using System.Text;
using System.Linq;
using System.Collections;
using System.Collections.Generic;
using System.Globalization;
using System.Web.Script.Serialization;
#if !NOMEDIA
using Windows.Media.Control;
using Windows.Storage.Streams;
#endif

public static class AyHost {
  static readonly CultureInfo Inv = CultureInfo.InvariantCulture;

  [STAThread]
  public static int Main(string[] argv) {
    string mode = argv.Length > 0 ? argv[0] : "helper";
    var utf8 = new UTF8Encoding(false);
    var stdout = new StreamWriter(Console.OpenStandardOutput(), utf8);
    stdout.AutoFlush = false;
    Console.SetOut(TextWriter.Synchronized(stdout)); // AySys.Emit écrit aussi depuis un autre thread
    var stdin = new StreamReader(Console.OpenStandardInput(), utf8);
    var json = new JavaScriptSerializer();
    json.MaxJsonLength = int.MaxValue;

    if (mode == "helper") AyNative.InitDpi();
    Write("{\"ready\":true}");

    string line;
    while ((line = stdin.ReadLine()) != null) {
      if (line.Trim().Length == 0) continue;
      object id = 0;
      try {
        var req = (Dictionary<string, object>)json.DeserializeObject(line);
        id = req.ContainsKey("id") ? req["id"] : 0;
        var a = req.ContainsKey("args") ? req["args"] as Dictionary<string, object> : null;
        string cmd = req.ContainsKey("cmd") ? Convert.ToString(req["cmd"]) : "";
        string res = mode == "system" ? Sys(cmd, a) : Helper(cmd, a);
        Write("{\"id\":" + Num(id) + ",\"ok\":true,\"result\":" + (res ?? "null") + "}");
      } catch (Exception e) {
        var ex = e is System.Reflection.TargetInvocationException && e.InnerException != null ? e.InnerException : e;
        Write("{\"id\":" + Num(id) + ",\"ok\":false,\"error\":" + J(ex.Message) + "}");
      }
    }
    if (mode == "helper") AyNative.HostEnd(); // AyBar tué ou planté : la barre Windows revient
    return 0;
  }

  static void Write(string s) { Console.Out.WriteLine(s); Console.Out.Flush(); }

  // ---------- helper.ps1 ----------
  static string Helper(string cmd, Dictionary<string, object> a) {
    switch (cmd) {
      case "taskbar-get": return AyNative.GetTaskbarState().ToString(Inv);
      case "taskbar-set": AyNative.SetTaskbarState(I(a, "state")); return null;
      case "taskbar-show": AyNative.ShowTaskbars(Bo(a, "show")); return null;
      case "taskbar-restore": return AyNative.RestoreTaskbar(I(a, "state")) ? "true" : "false";
      case "game-pause": AyNative.GamePause(Bo(a, "on")); return null;
      case "taskbar-guard": if (a != null && a.ContainsKey("restore")) AyNative.GuardRestoreTo(I(a, "restore")); AyNative.Guard(Bo(a, "on")); return null;
      case "windows": return AyNative.ListWindows(U(a, "excludePid"));
      case "foreground": return AyNative.Foreground(U(a, "excludePid"));
      case "fullscreen": return J(AyNative.ForegroundFullscreen(U(a, "excludePid")));
      case "fullscreen-mon": return J(AyNative.FullscreenMonitor(U(a, "excludePid")));
      case "covered-mons": return AyNative.CoveredMonitors(U(a, "excludePid"));
      case "zoomed": return AyNative.ZoomedMonitors(U(a, "excludePid"));
      case "assoc": return AyNative.Assoc(Arr(a, "exts").Select(x => Convert.ToString(x, Inv)).ToArray());
      case "peek": AyNative.Peek(L(a, "hwnd")); return null;
      case "shellhook": return AyNative.ShellHook(L(a, "hwnd"));
      case "focus": AyNative.Focus(L(a, "hwnd"), Bo(a, "toggle")); return null;
      case "minimize": AyNative.Minimize(L(a, "hwnd")); return null;
      case "toggle-group": return AyNative.ToggleGroup(Arr(a, "hwnds").Select(x => Convert.ToInt64(x, Inv)).ToArray());
      case "maximize": AyNative.MaximizeToggle(L(a, "hwnd")); return null;
      case "close": AyNative.Close(L(a, "hwnd")); return null;
      case "key": AyNative.Key((byte)I(a, "vk")); return null;
      case "combo": AyNative.Combo((byte)I(a, "a"), (byte)I(a, "b")); return null;
      case "appbar-new": return AyNative.AppBarNew(L(a, "hwnd"), U(a, "msg"));
      case "appbar-setpos": return AyNative.AppBarSetPos(L(a, "hwnd"), U(a, "edge"), I(a, "l"), I(a, "t"), I(a, "r"), I(a, "b"));
      case "appbar-remove": AyNative.AppBarRemove(L(a, "hwnd")); return null;
      case "workarea": return AyNative.WorkArea();
      case "notifstate": return AyNative.NotificationState().ToString(Inv);
      case "volumes": return Volumes();
      case "icon": return J(AyNative.Icon(S(a, "path"), I(a, "size")));
      case "trim": Collect(); AyNative.Trim(Arr(a, "pids").Select(x => Convert.ToInt32(x, Inv)).ToArray()); return null;
      case "ping": return "\"pong\"";
    }
    throw new Exception("Commande inconnue: " + cmd);
  }

  // ---------- system.ps1 ----------
  static string Sys(string cmd, Dictionary<string, object> a) {
    switch (cmd) {
      case "audio": return AySys.AudioBrief();
      case "audio-full": return AySys.AudioFull();
      case "audio-peaks": return AySys.AudioPeaks();
      case "audio-out": AySys.SetEndpoint(0, D(a, "vol"), I(a, "mute")); return null;
      case "audio-mic": AySys.SetEndpoint(1, D(a, "vol"), I(a, "mute")); return null;
      case "audio-app": AySys.SetApp(S(a, "key"), D(a, "vol"), I(a, "mute")); return null;
      case "audio-device": AySys.SetDefaultDevice(S(a, "id")); return null;
      case "kbd": return AySys.Keyboard(U(a, "excludePid"));
      case "kbd-set": AySys.SetKeyboard(U(a, "excludePid"), L(a, "hkl")); return null;
      case "net": return AySys.Net();
      case "brightness": return AySys.Brightness();
      case "recycle": return AySys.Recycle();
      case "top-procs": return AySys.TopProcs(S(a, "by") == "mem");
      case "recycle-empty": AySys.RecycleEmpty(); return null;
      case "brightness-set": AySys.SetBrightness(S(a, "id"), I(a, "value")); return null;
      case "tray-start": return AySys.TrayStart();
      case "tray": return AySys.TrayList();
      case "tray-click": return AySys.TrayClick(S(a, "key"), S(a, "button"), I(a, "x"), I(a, "y"));
      case "media": return MediaGet();
      case "media-cmd": MediaCmd(S(a, "cmd"), S(a, "id"), D(a, "pos")); return null;
      case "media-preview": return AySys.MediaPreview(L(a, "hwnd"), I(a, "x"), I(a, "y"), I(a, "w"), I(a, "h"), I(a, "r"));
      case "gc": Collect(); return null;
      case "ping": return "\"pong\"";
    }
    throw new Exception("Commande inconnue: " + cmd);
  }

  static void Collect() { GC.Collect(); GC.WaitForPendingFinalizers(); GC.Collect(); }

  static string Volumes() {
    var parts = new List<string>();
    foreach (var d in DriveInfo.GetDrives()) {
      try {
        if ((d.DriveType != DriveType.Fixed && d.DriveType != DriveType.Removable) || !d.IsReady) continue;
        parts.Add("{\"letter\":" + J(d.Name.Substring(0, 1)) + ",\"label\":" + J(d.VolumeLabel) + ",\"total\":" + d.TotalSize.ToString(Inv) +
          ",\"free\":" + d.AvailableFreeSpace.ToString(Inv) + ",\"type\":" + J(d.DriveType.ToString()) + "}");
      } catch { }
    }
    return "[" + string.Join(",", parts) + "]";
  }

  // ---------- Média en cours (contrôles de lecture de Windows) ----------
#if NOMEDIA
  static string MediaGet() { return "null"; }
  static void MediaCmd(string c, string id, double pos) { }
#else
  static GlobalSystemMediaTransportControlsSessionManager mgr;
  static Dictionary<string, string[]> arts = new Dictionary<string, string[]>(); // session -> { titre|artiste, image }
  // Attente d'une opération Windows sans System.Runtime.WindowsRuntime (absent hors SDK) : simple sondage de l'état
  static void Wait(Windows.Foundation.IAsyncInfo op) {
    var until = DateTime.UtcNow.AddMilliseconds(2500);
    while (op.Status == Windows.Foundation.AsyncStatus.Started) {
      if (DateTime.UtcNow > until) { try { op.Cancel(); } catch { } throw new Exception("timeout"); }
      System.Threading.Thread.Sleep(4);
    }
    if (op.Status == Windows.Foundation.AsyncStatus.Error) throw new Exception(op.ErrorCode != null ? op.ErrorCode.Message : "erreur");
  }
  static T Await<T>(Windows.Foundation.IAsyncOperation<T> op) { Wait(op); return op.GetResults(); }
  // Sessions de lecture avec un identifiant stable : AUMID, suivi de « #2 », « #3 »… si l'app en a plusieurs (onglets)
  static List<KeyValuePair<string, GlobalSystemMediaTransportControlsSession>> Sessions() {
    if (mgr == null) mgr = Await(GlobalSystemMediaTransportControlsSessionManager.RequestAsync());
    var seen = new Dictionary<string, int>();
    var l = new List<KeyValuePair<string, GlobalSystemMediaTransportControlsSession>>();
    foreach (var s in mgr.GetSessions()) {
      string app = s.SourceAppUserModelId ?? "";
      int n; seen.TryGetValue(app, out n); seen[app] = ++n;
      l.Add(new KeyValuePair<string, GlobalSystemMediaTransportControlsSession>(n > 1 ? app + "#" + n : app, s));
    }
    return l;
  }
  static string Art(string id, string key, GlobalSystemMediaTransportControlsSessionMediaProperties p) {
    string[] old;
    if (arts.TryGetValue(id, out old) && old[0] == key) return old[1];
    string art = "";
    if (p.Thumbnail != null) {
      try {
        var st = Await(p.Thumbnail.OpenReadAsync());
        var rd = new DataReader(st);
        uint n = Await(rd.LoadAsync((uint)Math.Min(st.Size, 4u << 20)));
        var buf = new byte[n];
        rd.ReadBytes(buf);
        string mime = string.IsNullOrEmpty(st.ContentType) ? "image/png" : st.ContentType;
        art = "data:" + mime + ";base64," + Convert.ToBase64String(buf);
        rd.Dispose(); st.Dispose();
      } catch { }
    }
    arts[id] = new[] { key, art };
    return art;
  }
  static string MediaGet() {
    var all = Sessions();
    var cur = mgr.GetCurrentSession();
    string curId = "";
    var parts = new List<string>();
    var keep = new Dictionary<string, string[]>();
    foreach (var e in all) {
      try {
        var s = e.Value;
        var p = Await(s.TryGetMediaPropertiesAsync());
        var info = s.GetPlaybackInfo();
        var tl = s.GetTimelineProperties();
        string app = s.SourceAppUserModelId ?? "";
        string art = Art(e.Key, p.Title + "|" + p.Artist, p);
        keep[e.Key] = arts[e.Key];
        if (cur != null && curId == "" && ReferenceEquals(s, cur)) curId = e.Key;
        var c = info.Controls;
        parts.Add("{\"id\":" + J(e.Key) + ",\"app\":" + J(app) + ",\"exe\":" + J(AySys.AppExe(app)) + ",\"title\":" + J(p.Title) + ",\"artist\":" + J(p.Artist) + ",\"album\":" + J(p.AlbumTitle) +
          ",\"playing\":" + (info.PlaybackStatus == GlobalSystemMediaTransportControlsSessionPlaybackStatus.Playing ? "true" : "false") +
          ",\"canNext\":" + (c != null && c.IsNextEnabled ? "true" : "false") + ",\"canPrev\":" + (c != null && c.IsPreviousEnabled ? "true" : "false") + ",\"canSeek\":" + (c != null && c.IsPlaybackPositionEnabled ? "true" : "false") +
          ",\"pos\":" + Math.Round(tl.Position.TotalSeconds, 1).ToString(Inv) + ",\"dur\":" + Math.Round(tl.EndTime.TotalSeconds, 1).ToString(Inv) +
          ",\"at\":" + tl.LastUpdatedTime.ToUnixTimeMilliseconds().ToString(Inv) + ",\"art\":" + J(art) + "}");
      } catch { }
    }
    arts = keep;
    // même session vue par deux objets différents : on retombe sur la première de la même app
    if (cur != null && curId == "") foreach (var e in all) if (e.Value.SourceAppUserModelId == cur.SourceAppUserModelId) { curId = e.Key; break; }
    return "{\"current\":" + J(curId) + ",\"sessions\":[" + string.Join(",", parts) + "]}";
  }
  // seek : position voulue en secondes (pas de 100 ns pour Windows)
  static void MediaCmd(string c, string id, double pos) {
    GlobalSystemMediaTransportControlsSession s = null;
    if (id == "") { if (mgr == null) mgr = Await(GlobalSystemMediaTransportControlsSessionManager.RequestAsync()); s = mgr.GetCurrentSession(); }
    else foreach (var e in Sessions()) if (e.Key == id) { s = e.Value; break; }
    if (s == null) return;
    if (c == "toggle") Await(s.TryTogglePlayPauseAsync());
    else if (c == "next") Await(s.TrySkipNextAsync());
    else if (c == "prev") Await(s.TrySkipPreviousAsync());
    else if (c == "seek") Await(s.TryChangePlaybackPositionAsync((long)(Math.Max(0, pos) * 1e7)));
  }
#endif

  // ---------- Arguments (mêmes conversions que PowerShell : absent = 0 / "" / false) ----------
  static object A(Dictionary<string, object> a, string k) { object v; return a != null && a.TryGetValue(k, out v) ? v : null; }
  static int I(Dictionary<string, object> a, string k) { var v = A(a, k); return v == null ? 0 : Convert.ToInt32(v, Inv); }
  static uint U(Dictionary<string, object> a, string k) { var v = A(a, k); return v == null ? 0 : Convert.ToUInt32(v, Inv); }
  static long L(Dictionary<string, object> a, string k) { var v = A(a, k); return v == null ? 0 : Convert.ToInt64(v, Inv); }
  static double D(Dictionary<string, object> a, string k) { var v = A(a, k); return v == null ? 0 : Convert.ToDouble(v, Inv); }
  static string S(Dictionary<string, object> a, string k) { var v = A(a, k); return v == null ? "" : Convert.ToString(v, Inv); }
  static bool Bo(Dictionary<string, object> a, string k) {
    var v = A(a, k);
    if (v == null) return false;
    if (v is bool) return (bool)v;
    if (v is string) return ((string)v).Length > 0;
    return Convert.ToDouble(v, Inv) != 0;
  }
  static IEnumerable<object> Arr(Dictionary<string, object> a, string k) {
    var v = A(a, k);
    if (v == null) return new object[0];
    if (v is string) return new[] { v };
    var e = v as IEnumerable;
    return e != null ? e.Cast<object>() : new[] { v };
  }
  static string Num(object id) { try { return Convert.ToInt64(id, Inv).ToString(Inv); } catch { return "0"; } }

  public static string J(string s) {
    if (s == null) return "\"\"";
    var b = new StringBuilder(s.Length + 2);
    b.Append('"');
    foreach (char c in s) {
      switch (c) {
        case '"': b.Append("\\\""); break;
        case '\\': b.Append("\\\\"); break;
        case '\n': b.Append("\\n"); break;
        case '\r': b.Append("\\r"); break;
        case '\t': b.Append("\\t"); break;
        default: if (c < 0x20) b.Append("\\u").Append(((int)c).ToString("x4")); else b.Append(c); break;
      }
    }
    return b.Append('"').ToString();
  }
}
