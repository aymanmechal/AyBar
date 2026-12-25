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
using System.Collections.Concurrent;
using System.Globalization;
using System.Threading;
using System.Web.Script.Serialization;
#if !NOMEDIA
using Windows.ApplicationModel.DataTransfer;
using Windows.Media.Control;
using Windows.Storage.Streams;
using Windows.Devices.Bluetooth;
using Windows.Devices.Bluetooth.Advertisement;
using Windows.Devices.Enumeration;
using Windows.Devices.Radios;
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
        string lane = mode == "system" ? Lane(cmd) : "";
        object rid = id;
        if (lane != "") OnLane(lane, () => Reply(rid, () => Sys(cmd, a)));
        else Reply(rid, () => mode == "system" ? Sys(cmd, a) : Helper(cmd, a));
      } catch (Exception e) { Fail(id, e); }
    }
    FinishLanes();
    if (mode == "helper") AyNative.HostEnd(); // AyBar tué ou planté : la barre Windows revient
    return 0;
  }

  static void Write(string s) { Console.Out.WriteLine(s); Console.Out.Flush(); }
  static void Reply(object id, Func<string> run) {
    try { Write("{\"id\":" + Num(id) + ",\"ok\":true,\"result\":" + (run() ?? "null") + "}"); } catch (Exception e) { Fail(id, e); }
  }
  static void Fail(object id, Exception e) {
    var ex = e is System.Reflection.TargetInvocationException && e.InnerException != null ? e.InnerException : e;
    Write("{\"id\":" + Num(id) + ",\"ok\":false,\"error\":" + J(ex.Message) + "}");
  }

  // Commandes qui peuvent attendre (une app de musique qui ne répond pas : 2,5 s par session) : chacune dans la file de son
  // domaine, avec son fil. Le son, le clavier, le réseau et les icônes cachées répondent toujours tout de suite. Dans une
  // file, l'ordre est gardé et l'état (mgr, gpuQ, scanW…) n'est touché que par son fil.
  static string Lane(string cmd) {
    if (cmd == "media" || cmd == "media-cmd") return "media";
    if (cmd == "bt" || cmd.StartsWith("bt-") || cmd == "airpods") return "bt";
    if (cmd == "gpu" || cmd == "top-procs") return "gpu";
    if (cmd.StartsWith("clip-")) return "clip";
    return cmd == "everything" ? cmd : "";
  }
  static readonly Dictionary<string, BlockingCollection<Action>> lanes = new Dictionary<string, BlockingCollection<Action>>();
  static readonly List<Thread> laneThreads = new List<Thread>();
  // entrée fermée : les demandes déjà reçues ont leur réponse (8 s au plus)
  static void FinishLanes() {
    foreach (var q in lanes.Values) q.CompleteAdding();
    var until = DateTime.UtcNow.AddSeconds(8);
    foreach (var t in laneThreads) { var ms = (int)(until - DateTime.UtcNow).TotalMilliseconds; if (ms > 0) t.Join(ms); }
  }
  static void OnLane(string name, Action job) {
    BlockingCollection<Action> q;
    if (!lanes.TryGetValue(name, out q)) {
      lanes[name] = q = new BlockingCollection<Action>();
      var mine = q;
      var t = new Thread(() => { foreach (var j in mine.GetConsumingEnumerable()) j(); });
      t.IsBackground = true;
      if (name == "clip") t.SetApartmentState(ApartmentState.STA); // exigé par le presse-papiers de Windows
      laneThreads.Add(t);
      t.Start();
    }
    q.Add(job);
  }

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
      case "zoomed": return AyNative.ZoomedMonitors(U(a, "excludePid"), Bo(a, "top"));
      case "assoc": return AyNative.Assoc(Arr(a, "exts").Select(x => Convert.ToString(x, Inv)).ToArray());
      case "peek": AyNative.Peek(L(a, "hwnd")); return null;
      case "shellhook": return AyNative.ShellHook(L(a, "hwnd"));
      case "focus": AyNative.Focus(L(a, "hwnd"), Bo(a, "toggle")); return null;
      case "minimize": AyNative.Minimize(L(a, "hwnd")); return null;
      case "toggle-group": return AyNative.ToggleGroup(Arr(a, "hwnds").Select(x => Convert.ToInt64(x, Inv)).ToArray());
      case "maximize": AyNative.MaximizeToggle(L(a, "hwnd")); return null;
      case "close": return AyNative.Close(L(a, "hwnd"));
      case "key": AyNative.Key((byte)I(a, "vk")); return null;
      case "combo": AyNative.Combo((byte)I(a, "a"), (byte)I(a, "b")); return null;
      case "keys": AyNative.KeyChord(Arr(a, "vks").Select(x => Convert.ToInt32(x, Inv)).ToArray()); return null;
      case "type-text": AyNative.TypeText(S(a, "text")); return null;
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
      case "gpu": return AySys.Gpu();
      case "everything": return AySys.Everything(S(a, "q"), Bo(a, "recent"), I(a, "max"));
      case "brightness": return AySys.Brightness();
      case "recycle": return AySys.Recycle();
      case "top-procs": return AySys.TopProcs(S(a, "by"));
      case "startup": return AySys.Startup(Strs(a, "svcs"));
      case "startup-set": return AySys.StartupSet(S(a, "id"), Bo(a, "on"), S(a, "mode"));
      case "recycle-empty": AySys.RecycleEmpty(); return null;
      case "brightness-set": AySys.SetBrightness(S(a, "id"), I(a, "value")); return null;
      case "tray-start": return AySys.TrayStart();
      case "tray": return AySys.TrayList();
      case "tray-click": return AySys.TrayClick(S(a, "key"), S(a, "button"), I(a, "x"), I(a, "y"));
      case "tray-menu": return AySys.TrayMenu(U(a, "pid"), U(a, "excludePid"));
      case "media": return MediaGet();
      case "media-cmd": MediaCmd(S(a, "cmd"), S(a, "id"), D(a, "pos"), S(a, "val")); return null;
      case "spotify-play": return AySys.SpotifyPlay(L(a, "hwnd"), Arr(a, "names").Select(x => Convert.ToString(x, Inv)).ToArray());
      case "media-preview": return AySys.MediaPreview(L(a, "hwnd"), I(a, "x"), I(a, "y"), I(a, "w"), I(a, "h"), I(a, "r"));
      case "bt": return Bt();
      case "bt-radio": return BtRadio(Bo(a, "on"));
      case "bt-scan": return BtScan(Bo(a, "on"));
      case "bt-pair": BtPair(S(a, "id")); return null;
      case "bt-connect": BtConnect(S(a, "id"), Bo(a, "on")); return null;
      case "bt-forget": return BtForget(S(a, "id"));
      case "airpods": return Airpods();
      case "clip-history": return ClipHistory();
      case "clip-use": return ClipUse(S(a, "id"));
      case "clip-del": return ClipDel(S(a, "id"));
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
  static void MediaCmd(string c, string id, double pos, string val) { }
  static string Bt() { return "null"; }
  static string BtRadio(bool on) { throw new Exception("Bluetooth indisponible"); }
  static string BtScan(bool on) { if (on) throw new Exception("Bluetooth indisponible"); return "null"; }
  static void BtPair(string id) { throw new Exception("Bluetooth indisponible"); }
  static void BtConnect(string id, bool on) { throw new Exception("Bluetooth indisponible"); }
  static string BtForget(string id) { throw new Exception("Bluetooth indisponible"); }
  static string Airpods() { return "[]"; }
  static string ClipHistory() { throw new Exception("Historique indisponible"); }
  static string ClipUse(string id) { return "false"; }
  static string ClipDel(string id) { return "false"; }
#else
  static GlobalSystemMediaTransportControlsSessionManager mgr;
  static Dictionary<string, string[]> arts = new Dictionary<string, string[]>(); // session -> { titre|artiste, image }
  // Attente d'une opération Windows sans System.Runtime.WindowsRuntime (absent hors SDK) : simple sondage de l'état
  static void Wait(Windows.Foundation.IAsyncInfo op, int ms = 2500) {
    var until = DateTime.UtcNow.AddMilliseconds(ms);
    while (op.Status == Windows.Foundation.AsyncStatus.Started) {
      if (DateTime.UtcNow > until) { try { op.Cancel(); } catch { } throw new Exception("timeout"); }
      System.Threading.Thread.Sleep(4);
    }
    if (op.Status == Windows.Foundation.AsyncStatus.Error) throw new Exception(op.ErrorCode != null ? op.ErrorCode.Message : "erreur");
  }
  static T Await<T>(Windows.Foundation.IAsyncOperation<T> op, int ms = 2500) { Wait(op, ms); return op.GetResults(); }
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
          ",\"at\":" + tl.LastUpdatedTime.ToUnixTimeMilliseconds().ToString(Inv) + ",\"art\":" + J(art) +
          ",\"canShuffle\":" + (c != null && c.IsShuffleEnabled ? "true" : "false") + ",\"shuffle\":" + (info.IsShuffleActive.HasValue ? (info.IsShuffleActive.Value ? "true" : "false") : "null") +
          ",\"canRepeat\":" + (c != null && c.IsRepeatEnabled ? "true" : "false") + ",\"repeat\":" + J(info.AutoRepeatMode.HasValue ? info.AutoRepeatMode.Value.ToString().ToLowerInvariant() : "") + "}");
      } catch { }
    }
    arts = keep;
    // même session vue par deux objets différents : on retombe sur la première de la même app
    if (cur != null && curId == "") foreach (var e in all) if (e.Value.SourceAppUserModelId == cur.SourceAppUserModelId) { curId = e.Key; break; }
    return "{\"current\":" + J(curId) + ",\"sessions\":[" + string.Join(",", parts) + "]}";
  }
  // seek : position voulue en secondes (pas de 100 ns pour Windows) ; val : aléatoire ("1" / "0") ou répétition ("none", "track", "list")
  static void MediaCmd(string c, string id, double pos, string val) {
    GlobalSystemMediaTransportControlsSession s = null;
    if (id == "") { if (mgr == null) mgr = Await(GlobalSystemMediaTransportControlsSessionManager.RequestAsync()); s = mgr.GetCurrentSession(); }
    else foreach (var e in Sessions()) if (e.Key == id) { s = e.Value; break; }
    if (s == null) return;
    if (c == "toggle") Await(s.TryTogglePlayPauseAsync());
    else if (c == "next") Await(s.TrySkipNextAsync());
    else if (c == "prev") Await(s.TrySkipPreviousAsync());
    else if (c == "seek") Await(s.TryChangePlaybackPositionAsync((long)(Math.Max(0, pos) * 1e7)));
    else if (c == "shuffle") Await(s.TryChangeShuffleActiveAsync(val == "1"));
    else if (c == "repeat") Await(s.TryChangeAutoRepeatModeAsync(val == "track" ? Windows.Media.MediaPlaybackAutoRepeatMode.Track
      : val == "list" ? Windows.Media.MediaPlaybackAutoRepeatMode.List : Windows.Media.MediaPlaybackAutoRepeatMode.None));
  }

  // ---------- Bluetooth : appareils appairés, recherche d'appareils à proximité, appairage ----------
  // Même contrat que system.ps1 (BtGet, BtScan…). Les sorties audio (connexion des casques) sont dans AySys.
  static readonly string[] BtProps = { "System.Devices.Aep.IsConnected", "System.Devices.Aep.ContainerId", "System.Devices.Aep.Bluetooth.Cod.Major",
    "System.Devices.Aep.Bluetooth.Cod.Minor", "System.Devices.Aep.Bluetooth.Le.Appearance.Category", "System.Devices.Aep.Bluetooth.Le.Appearance.Subcategory",
    "System.Devices.Aep.Bluetooth.Le.IsConnectable" };
  const string BtBattery = "{104EA319-6EE2-4701-BD47-8DDBF425BBE5} 2";
  static object Prop(DeviceInformation d, string k) { object v; return d.Properties.TryGetValue(k, out v) ? v : null; }
  static int PNum(DeviceInformation d, string k) { var v = Prop(d, k); return v == null ? -1 : Convert.ToInt32(v, Inv); }
  static string Container(DeviceInformation d) { var v = Prop(d, "System.Devices.Aep.ContainerId"); return v is Guid ? ((Guid)v).ToString() : ""; }
  static string BtDev(DeviceInformation d, string extra) {
    return "{\"id\":" + J(d.Id) + ",\"name\":" + J(d.Name) + ",\"le\":" + (d.Id.StartsWith("BluetoothLE#") ? "true" : "false") +
      ",\"major\":" + PNum(d, "System.Devices.Aep.Bluetooth.Cod.Major") + ",\"minor\":" + PNum(d, "System.Devices.Aep.Bluetooth.Cod.Minor") +
      ",\"cat\":" + PNum(d, "System.Devices.Aep.Bluetooth.Le.Appearance.Category") + ",\"sub\":" + PNum(d, "System.Devices.Aep.Bluetooth.Le.Appearance.Subcategory") +
      ",\"connectable\":" + PNum(d, "System.Devices.Aep.Bluetooth.Le.IsConnectable") + extra + "}";
  }
  static DeviceInformation BtById(string id) {
    return Await(DeviceInformation.CreateFromIdAsync(id, BtProps, DeviceInformationKind.AssociationEndpoint));
  }
  static Radio BtRadioObj() {
    foreach (var r in Await(Radio.GetRadiosAsync())) if (r.Kind == RadioKind.Bluetooth) return r;
    return null;
  }
  // Batterie : propriété posée par Windows sur un des nœuds du conteneur (casques mains libres surtout)
  static int BtBatteryOf(string cont) {
    try {
      var l = Await(DeviceInformation.FindAllAsync("System.Devices.ContainerId:=\"{" + cont + "}\"", new[] { BtBattery }, DeviceInformationKind.Device));
      foreach (var d in l) { var v = Prop(d, BtBattery); if (v != null) return Convert.ToInt32(v, Inv); }
    } catch { }
    return -1;
  }
  // Marque et modèle (identifiants Bluetooth), lus par Windows à l'appairage : reconnaît les AirPods même renommés
  static string BtVidPid(string id) {
    int vid = -1, pid = -1;
    try {
      using (var k = Microsoft.Win32.Registry.LocalMachine.OpenSubKey(@"SYSTEM\CurrentControlSet\Services\BTHPORT\Parameters\Devices\" + id.Substring(id.LastIndexOf('-') + 1).Replace(":", "")))
        if (k != null) { vid = Convert.ToInt32(k.GetValue("VID", -1), Inv); pid = Convert.ToInt32(k.GetValue("PID", -1), Inv); }
    } catch { }
    return ",\"vid\":" + vid + ",\"pid\":" + pid;
  }
  class BtRow { public DeviceInformation d; public string cont; public bool on; }
  static string Bt() {
    // sans service de gestion des radios (certaines éditions de Windows), le Bluetooth ne se pilote pas : « absent »
    Radio radio = null;
    try { radio = BtRadioObj(); } catch { }
    var audio = AySys.BtAudioContainers();
    var rows = new List<BtRow>();
    var byCont = new Dictionary<string, BtRow>();
    foreach (var sel in new[] { BluetoothDevice.GetDeviceSelectorFromPairingState(true), BluetoothLEDevice.GetDeviceSelectorFromPairingState(true) }) {
      foreach (var d in Await(DeviceInformation.FindAllAsync(sel, BtProps), 5000)) {
        var r = new BtRow(); r.d = d; r.cont = Container(d); r.on = Prop(d, "System.Devices.Aep.IsConnected") as bool? == true;
        BtRow same;
        // appareil double (classique + LE) : une seule ligne, connectée si l'une l'est
        if (r.cont != "" && byCont.TryGetValue(r.cont, out same)) { same.on |= r.on; continue; }
        if (r.cont != "") byCont[r.cont] = r;
        rows.Add(r);
      }
    }
    var parts = new List<string>();
    foreach (var r in rows)
      parts.Add(BtDev(r.d, ",\"connected\":" + (r.on ? "true" : "false") + ",\"container\":" + J(r.cont) +
        ",\"canConnect\":" + (r.cont != "" && audio.Contains(r.cont) ? "true" : "false") + ",\"battery\":" + (r.on && r.cont != "" ? BtBatteryOf(r.cont) : -1) + BtVidPid(r.d.Id)));
    return "{\"radio\":" + J(radio != null ? radio.State.ToString() : "absent") + ",\"devices\":[" + string.Join(",", parts) + "]}";
  }
  static string BtRadio(bool on) {
    Await(Radio.RequestAccessAsync());
    var r = BtRadioObj();
    if (r == null) throw new Exception("Pas de Bluetooth sur ce PC");
    return J(Await(r.SetStateAsync(on ? RadioState.On : RadioState.Off), 8000).ToString());
  }
  // Recherche : deux observateurs (classique, LE) ; la recherche active de Windows dure tant qu'ils tournent
  static DeviceWatcher[] scanW;
  static readonly Dictionary<string, DeviceInformation> scanFound = new Dictionary<string, DeviceInformation>();
  static Windows.Foundation.IAsyncOperation<DevicePairingResult> pairOp;
  static string pairId = "";
  static DeviceWatcher Watch(string aqs) {
    var w = DeviceInformation.CreateWatcher(aqs, BtProps);
    w.Added += (s, d) => { lock (scanFound) scanFound[d.Id] = d; };
    w.Updated += (s, u) => { lock (scanFound) { DeviceInformation d; if (scanFound.TryGetValue(u.Id, out d)) d.Update(u); } };
    w.Removed += (s, u) => { lock (scanFound) scanFound.Remove(u.Id); };
    w.Start();
    return w;
  }
  static string BtScan(bool on) {
    if (!on) {
      var old = scanW; scanW = null;
      if (old != null) foreach (var w in old) { try { w.Stop(); } catch { } }
      pairOp = null; // un appairage en cours continue (confirmation de Windows), seul son suivi s'arrête
      lock (scanFound) scanFound.Clear();
      return "null";
    }
    if (scanW == null) scanW = new[] { Watch(BluetoothDevice.GetDeviceSelectorFromPairingState(false)), Watch(BluetoothLEDevice.GetDeviceSelectorFromPairingState(false)) };
    bool scanning = false;
    foreach (var w in scanW) if (w.Status == DeviceWatcherStatus.Started || w.Status == DeviceWatcherStatus.EnumerationCompleted) scanning = true;
    var parts = new List<string>();
    lock (scanFound) foreach (var d in scanFound.Values) if (!d.Pairing.IsPaired) parts.Add(BtDev(d, ""));
    string pair = "null";
    if (pairOp != null) {
      var st = pairOp.Status;
      string res = st == Windows.Foundation.AsyncStatus.Started ? "pending" : st == Windows.Foundation.AsyncStatus.Completed ? pairOp.GetResults().Status.ToString() : "Failed";
      pair = "{\"id\":" + J(pairId) + ",\"status\":" + J(res) + "}";
    }
    return "{\"scanning\":" + (scanning ? "true" : "false") + ",\"devices\":[" + string.Join(",", parts) + "],\"pair\":" + pair + "}";
  }
  // Appairage simple (Windows affiche lui-même une éventuelle confirmation) ; résultat lu par bt-scan
  static void BtPair(string id) {
    if (pairOp != null && pairOp.Status == Windows.Foundation.AsyncStatus.Started) throw new Exception("Un appairage est d\u00e9j\u00e0 en cours");
    DeviceInformation d;
    lock (scanFound) scanFound.TryGetValue(id, out d);
    if (d == null) d = BtById(id);
    pairId = id;
    pairOp = d.Pairing.PairAsync();
  }
  // AirPods : ils annoncent par radio (Bluetooth LE) la batterie de chaque écouteur et du boîtier, que Windows ne lit pas.
  // Annonces Apple « proximité » (société 0x4C, type 07, longueur 19) des 90 dernières secondes, brutes : décodées par
  // features/system/airpods.js. L'écoute s'arrête 6 s après le dernier appel.
  class PodAd { public string hex; public int rssi; public long at; }
  static BluetoothLEAdvertisementWatcher podW;
  static Timer podStop;
  static readonly Dictionary<ulong, PodAd> podAds = new Dictionary<ulong, PodAd>();
  static readonly object podLock = new object();
  static string Airpods() {
    lock (podLock) {
      if (podW == null) {
        var w = new DataWriter(); w.WriteBytes(new byte[] { 0x4C, 0x00, 0x07, 0x19 });
        podW = new BluetoothLEAdvertisementWatcher();
        podW.AdvertisementFilter.BytePatterns.Add(new BluetoothLEAdvertisementBytePattern(0xFF, 0, w.DetachBuffer()));
        podW.Received += (s, e) => {
          foreach (var m in e.Advertisement.ManufacturerData) {
            if (m.CompanyId != 0x4C || m.Data.Length < 9) continue;
            var b = new byte[m.Data.Length];
            DataReader.FromBuffer(m.Data).ReadBytes(b);
            var ad = new PodAd(); ad.hex = BitConverter.ToString(b).Replace("-", ""); ad.rssi = e.RawSignalStrengthInDBm; ad.at = DateTime.UtcNow.Ticks;
            lock (podAds) podAds[e.BluetoothAddress] = ad;
          }
        };
        podStop = new Timer(_ => { lock (podLock) { try { podW.Stop(); } catch { } } });
      }
      if (podW.Status != BluetoothLEAdvertisementWatcherStatus.Started) podW.Start();
      podStop.Change(6000, Timeout.Infinite);
    }
    long now = DateTime.UtcNow.Ticks;
    lock (podAds) {
      foreach (var k in podAds.Where(x => now - x.Value.at > 90 * TimeSpan.TicksPerSecond).Select(x => x.Key).ToList()) podAds.Remove(k);
      return "[" + string.Join(",", podAds.Values.Select(x => "{\"data\":" + J(x.hex) + ",\"rssi\":" + x.rssi + ",\"age\":" + (now - x.at) / TimeSpan.TicksPerMillisecond + "}")) + "]";
    }
  }
  static void BtConnect(string id, bool on) { AySys.BtAudioConnect(Container(BtById(id)), on); }
  static string BtForget(string id) { return J(Await(BtById(id).Pairing.UnpairAsync(), 15000).Status.ToString()); }

  // ---------- Historique du presse-papiers de Windows (Win+V) ----------
  // Lu à la demande : Windows le tient lui-même, et n'y met pas ce que les gestionnaires de mots de passe excluent.
  const int ClipMax = 20000; // au-delà, le texte affiché est coupé (« long ») ; la copie reste entière
  static Dictionary<string, string> clipImgs = new Dictionary<string, string>(); // id -> miniature JSON
  static IReadOnlyList<ClipboardHistoryItem> ClipItems() {
    var r = Await(Clipboard.GetHistoryItemsAsync());
    if (r.Status == ClipboardHistoryItemsResultStatus.AccessDenied) throw new Exception("Windows refuse la lecture de l'historique");
    return r.Items;
  }
  static string ClipHistory() {
    if (!Clipboard.IsHistoryEnabled()) return "{\"enabled\":false,\"items\":[]}";
    var parts = new List<string>();
    var keep = new Dictionary<string, string>();
    foreach (var it in ClipItems()) {
      try {
        string body;
        if (it.Content.Contains(StandardDataFormats.Text)) {
          string s = Await(it.Content.GetTextAsync());
          if (s.Trim().Length == 0) continue;
          body = ",\"text\":" + J(s.Length > ClipMax ? s.Substring(0, ClipMax) : s) + ",\"long\":" + (s.Length > ClipMax ? "true" : "false");
        } else if (it.Content.Contains(StandardDataFormats.Bitmap)) {
          if (!clipImgs.TryGetValue(it.Id, out body)) body = ClipThumb(it.Content);
          keep[it.Id] = body;
        } else continue;
        parts.Add("{\"id\":" + J(it.Id) + ",\"at\":" + it.Timestamp.ToUnixTimeMilliseconds().ToString(Inv) + body + "}");
      } catch { }
    }
    clipImgs = keep;
    return "{\"enabled\":true,\"items\":[" + string.Join(",", parts) + "]}";
  }
  // Miniature JPEG sur fond blanc (300 x 130 au plus)
  static string ClipThumb(DataPackageView c) {
    using (var st = Await(Await(c.GetBitmapAsync()).OpenReadAsync()))
    using (var rd = new DataReader(st)) {
      var buf = new byte[Await(rd.LoadAsync((uint)st.Size))];
      rd.ReadBytes(buf);
      using (var img = System.Drawing.Image.FromStream(new MemoryStream(buf))) {
        double k = Math.Min(1, Math.Min(300.0 / img.Width, 130.0 / img.Height));
        using (var bmp = new System.Drawing.Bitmap(Math.Max(1, (int)(img.Width * k)), Math.Max(1, (int)(img.Height * k))))
        using (var g = System.Drawing.Graphics.FromImage(bmp))
        using (var ms = new MemoryStream()) {
          g.Clear(System.Drawing.Color.White);
          g.InterpolationMode = System.Drawing.Drawing2D.InterpolationMode.HighQualityBicubic;
          g.DrawImage(img, 0, 0, bmp.Width, bmp.Height);
          bmp.Save(ms, System.Drawing.Imaging.ImageFormat.Jpeg);
          return ",\"img\":\"data:image/jpeg;base64," + Convert.ToBase64String(ms.ToArray()) + "\",\"w\":" + img.Width + ",\"h\":" + img.Height;
        }
      }
    }
  }
  static ClipboardHistoryItem ClipItem(string id) { return ClipItems().FirstOrDefault(x => x.Id == id); }
  static string ClipUse(string id) {
    var it = ClipItem(id);
    return it != null && Clipboard.SetHistoryItemAsContent(it) == SetHistoryItemAsContentStatus.Success ? "true" : "false";
  }
  static string ClipDel(string id) { var it = ClipItem(id); return it != null && Clipboard.DeleteItemFromHistory(it) ? "true" : "false"; }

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
  static string[] Strs(Dictionary<string, object> a, string k) {
    var l = new List<string>();
    foreach (object x in Arr(a, k)) l.Add(Convert.ToString(x, Inv));
    return l.ToArray();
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
