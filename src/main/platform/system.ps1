# AyBar system helper : second processus PowerShell persistant, dédié au « coin système »
# (son + mélangeur, icônes de la zone de notification, langue du clavier, réseau, média en cours).
# Même protocole que helper.ps1 : une requête JSON par ligne, une réponse par ligne.
# Il peut aussi émettre des événements spontanés : {"event":"tray"}, {"event":"overlay", hwnd, path, png, desc}.

$ErrorActionPreference = 'Stop'
$utf8 = New-Object System.Text.UTF8Encoding $false
[Console]::OutputEncoding = $utf8
[Console]::InputEncoding = $utf8

$src = @"
using System;
using System.IO;
using System.Text;
using System.Threading;
using System.Diagnostics;
using System.Globalization;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Net.NetworkInformation;
using Microsoft.Win32;
using UIA = System.Windows.Automation;

// ================= Core Audio =================
[StructLayout(LayoutKind.Sequential)] public struct AyPKEY { public Guid fmtid; public int pid; }
[StructLayout(LayoutKind.Explicit, Size = 24)] public struct AyPV { [FieldOffset(0)] public ushort vt; [FieldOffset(8)] public IntPtr p; }

[ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDeviceEnumerator {
  [PreserveSig] int EnumAudioEndpoints(int flow, int mask, out IMMDeviceCollection c);
  [PreserveSig] int GetDefaultAudioEndpoint(int flow, int role, out IMMDevice d);
  [PreserveSig] int GetDevice([MarshalAs(UnmanagedType.LPWStr)] string id, out IMMDevice d);
}
[ComImport, Guid("0BD7A1BE-7A1A-44DB-8397-CC5392387B5E"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDeviceCollection { [PreserveSig] int GetCount(out int n); [PreserveSig] int Item(int i, out IMMDevice d); }
[ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDevice {
  [PreserveSig] int Activate(ref Guid iid, int ctx, IntPtr p, [MarshalAs(UnmanagedType.IUnknown)] out object o);
  [PreserveSig] int OpenPropertyStore(int access, out IAyPropStore ps);
  [PreserveSig] int GetId([MarshalAs(UnmanagedType.LPWStr)] out string id);
  [PreserveSig] int GetState(out int s);
}
[ComImport, Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAyPropStore {
  [PreserveSig] int GetCount(out int c); [PreserveSig] int GetAt(int i, out AyPKEY k);
  [PreserveSig] int GetValue(ref AyPKEY k, out AyPV v);
}
[ComImport, Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioEndpointVolume {
  [PreserveSig] int RegisterControlChangeNotify(IntPtr p); [PreserveSig] int UnregisterControlChangeNotify(IntPtr p);
  [PreserveSig] int GetChannelCount(out int c);
  [PreserveSig] int SetMasterVolumeLevel(float l, ref Guid g); [PreserveSig] int SetMasterVolumeLevelScalar(float l, ref Guid g);
  [PreserveSig] int GetMasterVolumeLevel(out float l); [PreserveSig] int GetMasterVolumeLevelScalar(out float l);
  [PreserveSig] int SetChannelVolumeLevel(int c, float l, ref Guid g); [PreserveSig] int SetChannelVolumeLevelScalar(int c, float l, ref Guid g);
  [PreserveSig] int GetChannelVolumeLevel(int c, out float l); [PreserveSig] int GetChannelVolumeLevelScalar(int c, out float l);
  [PreserveSig] int SetMute([MarshalAs(UnmanagedType.Bool)] bool m, ref Guid g); [PreserveSig] int GetMute([MarshalAs(UnmanagedType.Bool)] out bool m);
}
[ComImport, Guid("C02216F6-8C67-4B5B-9D00-D008E73E0064"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioMeterInformation { [PreserveSig] int GetPeakValue(out float p); }
[ComImport, Guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioSessionManager2 {
  [PreserveSig] int GetAudioSessionControl(IntPtr g, int f, out IntPtr c);
  [PreserveSig] int GetSimpleAudioVolume(IntPtr g, int f, out IntPtr v);
  [PreserveSig] int GetSessionEnumerator(out IAudioSessionEnumerator e);
}
[ComImport, Guid("E2F5BB11-0570-40CA-ACDD-3AA01277DEE8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioSessionEnumerator { [PreserveSig] int GetCount(out int n); [PreserveSig] int GetSession(int i, out IAudioSessionControl2 s); }
[ComImport, Guid("bfb7ff88-7239-4fc9-8fa2-07c950be9c6d"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioSessionControl2 {
  [PreserveSig] int GetState(out int s);
  [PreserveSig] int GetDisplayName([MarshalAs(UnmanagedType.LPWStr)] out string n);
  [PreserveSig] int SetDisplayName([MarshalAs(UnmanagedType.LPWStr)] string n, ref Guid g);
  [PreserveSig] int GetIconPath([MarshalAs(UnmanagedType.LPWStr)] out string p);
  [PreserveSig] int SetIconPath([MarshalAs(UnmanagedType.LPWStr)] string p, ref Guid g);
  [PreserveSig] int GetGroupingParam(out Guid g);
  [PreserveSig] int SetGroupingParam(ref Guid g, ref Guid c);
  [PreserveSig] int RegisterAudioSessionNotification(IntPtr n);
  [PreserveSig] int UnregisterAudioSessionNotification(IntPtr n);
  [PreserveSig] int GetSessionIdentifier([MarshalAs(UnmanagedType.LPWStr)] out string s);
  [PreserveSig] int GetSessionInstanceIdentifier([MarshalAs(UnmanagedType.LPWStr)] out string s);
  [PreserveSig] int GetProcessId(out uint pid);
  [PreserveSig] int IsSystemSoundsSession();
}
[ComImport, Guid("87CE5498-68D6-44E5-9215-6DA47EF883D8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface ISimpleAudioVolume {
  [PreserveSig] int SetMasterVolume(float l, ref Guid g); [PreserveSig] int GetMasterVolume(out float l);
  [PreserveSig] int SetMute([MarshalAs(UnmanagedType.Bool)] bool m, ref Guid g); [PreserveSig] int GetMute([MarshalAs(UnmanagedType.Bool)] out bool m);
}
[ComImport, Guid("F8679F50-850A-41CF-9C72-430F290290C8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IPolicyConfig {
  [PreserveSig] int GetMixFormat(IntPtr a, IntPtr b); [PreserveSig] int GetDeviceFormat(IntPtr a, int b, IntPtr c); [PreserveSig] int ResetDeviceFormat(IntPtr a);
  [PreserveSig] int SetDeviceFormat(IntPtr a, IntPtr b, IntPtr c); [PreserveSig] int GetProcessingPeriod(IntPtr a, int b, IntPtr c, IntPtr d);
  [PreserveSig] int SetProcessingPeriod(IntPtr a, IntPtr b); [PreserveSig] int GetShareMode(IntPtr a, IntPtr b); [PreserveSig] int SetShareMode(IntPtr a, IntPtr b);
  [PreserveSig] int GetPropertyValue(IntPtr a, IntPtr b, IntPtr c); [PreserveSig] int SetPropertyValue(IntPtr a, IntPtr b, IntPtr c);
  [PreserveSig] int SetDefaultEndpoint([MarshalAs(UnmanagedType.LPWStr)] string id, int role);
}
// Topologie audio : sortie -> filtre du pilote qui la porte ; IKsControl : propriétés KS de ce filtre
[ComImport, Guid("2A07407E-6497-4A18-9787-32F79BD0D98F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAyDeviceTopology { [PreserveSig] int GetConnectorCount(out int n); [PreserveSig] int GetConnector(int i, out IAyConnector c); }
[ComImport, Guid("9C2C4058-23F5-41DE-877A-DF3AF236A09E"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAyConnector {
  [PreserveSig] int GetConnectorType(out int t); [PreserveSig] int GetDataFlow(out int f);
  [PreserveSig] int ConnectTo(IntPtr c); [PreserveSig] int Disconnect(); [PreserveSig] int IsConnected(out int b);
  [PreserveSig] int GetConnectedTo(out IntPtr c);
  [PreserveSig] int GetConnectorIdConnectedTo([MarshalAs(UnmanagedType.LPWStr)] out string id);
  [PreserveSig] int GetDeviceIdConnectedTo([MarshalAs(UnmanagedType.LPWStr)] out string id);
}
[StructLayout(LayoutKind.Sequential)] public struct AyKsProperty { public Guid set; public int id, flags; }
[ComImport, Guid("28F54685-06FD-11D2-B27A-00A0C9223196"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAyKsControl { [PreserveSig] int KsProperty(ref AyKsProperty p, int len, IntPtr data, int dataLen, out int got); }
[ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class AyMMDeviceEnumerator { }
[ComImport, Guid("870AF99C-171D-4F9E-AF0D-E63DF40C2BC9")] class AyPolicyConfigClient { }

public static class AySys {
  // ---------- JSON ----------
  public static string J(string s) {
    if (s == null) return "\"\"";
    var sb = new StringBuilder("\"");
    foreach (char c in s) {
      if (c == '"') sb.Append("\\\"");
      else if (c == '\\') sb.Append("\\\\");
      else if (c < 0x20 || c > 0x7e) sb.AppendFormat("\\u{0:x4}", (int)c);
      else sb.Append(c);
    }
    return sb.Append('"').ToString();
  }
  static string F(double v) { return v.ToString("0.###", CultureInfo.InvariantCulture); }

  [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(uint a, bool i, uint pid);
  [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool QueryFullProcessImageName(IntPtr h, int f, StringBuilder s, ref int n);
  public static string ProcPath(uint pid) {
    IntPtr hp = OpenProcess(0x1000, false, pid);
    if (hp == IntPtr.Zero) return "";
    try { var sb = new StringBuilder(1024); int n = sb.Capacity; return QueryFullProcessImageName(hp, 0, sb, ref n) ? sb.ToString() : ""; }
    finally { CloseHandle(hp); }
  }
  static Dictionary<string, string> descCache = new Dictionary<string, string>();
  static string AppName(string path) {
    if (string.IsNullOrEmpty(path)) return "";
    string d;
    if (descCache.TryGetValue(path, out d)) return d;
    try { d = FileVersionInfo.GetVersionInfo(path).FileDescription; } catch { d = null; }
    if (string.IsNullOrWhiteSpace(d) || d.Length > 40) d = Path.GetFileNameWithoutExtension(path);
    descCache[path] = d.Trim();
    return descCache[path];
  }

  // ================= Son =================
  [ThreadStatic] static IMMDeviceEnumerator en; // un par fil : l'hôte natif lit le son et le Bluetooth dans deux fils
  static IMMDeviceEnumerator En() { if (en == null) en = (IMMDeviceEnumerator)new AyMMDeviceEnumerator(); return en; }
  static Guid IID_EPV = new Guid("5CDF2C82-841E-4546-9722-0CF74078229A");
  static Guid IID_METER = new Guid("C02216F6-8C67-4B5B-9D00-D008E73E0064");
  static Guid IID_ASM2 = new Guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F");
  static Guid NOCTX = Guid.Empty;

  static IMMDevice Default(int flow) { IMMDevice d; return En().GetDefaultAudioEndpoint(flow, 1, out d) == 0 ? d : null; }
  static string DevId(IMMDevice d) { string s; d.GetId(out s); return s; }
  static string DevName(IMMDevice d) {
    try {
      IAyPropStore ps; if (d.OpenPropertyStore(0, out ps) != 0) return "";
      var k = new AyPKEY(); k.fmtid = new Guid("a45c254e-df1c-4efd-8020-67d146a850e0"); k.pid = 14; // FriendlyName
      AyPV v; string s = "";
      if (ps.GetValue(ref k, out v) == 0 && v.vt == 31) s = Marshal.PtrToStringUni(v.p);
      Marshal.ReleaseComObject(ps);
      return s;
    } catch { return ""; }
  }
  // Type de sortie (casque, haut-parleurs, HDMI…) via le facteur de forme du point de terminaison
  static int DevForm(IMMDevice d) {
    try {
      IAyPropStore ps; if (d.OpenPropertyStore(0, out ps) != 0) return -1;
      var k = new AyPKEY(); k.fmtid = new Guid("1da5d803-d492-4edd-8c23-e0c0ffee7f0e"); k.pid = 0; // PKEY_AudioEndpoint_FormFactor
      AyPV v; int f = -1;
      if (ps.GetValue(ref k, out v) == 0 && v.vt == 19) f = (int)v.p.ToInt64();
      Marshal.ReleaseComObject(ps);
      return f;
    } catch { return -1; }
  }
  static T Act<T>(IMMDevice d, Guid iid) where T : class { object o; return d.Activate(ref iid, 23, IntPtr.Zero, out o) == 0 ? (T)o : null; }

  static string EndpointJson(IMMDevice d) {
    if (d == null) return "null";
    var v = Act<IAudioEndpointVolume>(d, IID_EPV);
    float lvl = 0; bool mute = false;
    if (v != null) { v.GetMasterVolumeLevelScalar(out lvl); v.GetMute(out mute); }
    return "{\"id\":" + J(DevId(d)) + ",\"name\":" + J(DevName(d)) + ",\"form\":" + DevForm(d) + ",\"vol\":" + F(lvl) + ",\"mute\":" + (mute ? "true" : "false") + "}";
  }

  // État léger (sondé chaque seconde) : sortie + micro par défaut
  public static string AudioBrief() {
    return "{\"out\":" + EndpointJson(Default(0)) + ",\"mic\":" + EndpointJson(Default(1)) + "}";
  }

  static List<string> Devices(int flow) {
    var l = new List<string>();
    IMMDeviceCollection c; if (En().EnumAudioEndpoints(flow, 1, out c) != 0) return l;
    int n; c.GetCount(out n);
    var def = Default(flow); string defId = def != null ? DevId(def) : "";
    for (int i = 0; i < n; i++) {
      IMMDevice d; if (c.Item(i, out d) != 0) continue;
      string id = DevId(d);
      l.Add("{\"id\":" + J(id) + ",\"name\":" + J(DevName(d)) + ",\"form\":" + DevForm(d) + ",\"def\":" + (id == defId ? "true" : "false") + "}");
    }
    return l;
  }

  class Sess { public IAudioSessionControl2 c; public string key, path, name; public uint pid; public int state; public bool sys; }
  static List<Sess> Sessions() {
    var l = new List<Sess>();
    var d = Default(0); if (d == null) return l;
    var m = Act<IAudioSessionManager2>(d, IID_ASM2); if (m == null) return l;
    IAudioSessionEnumerator e; if (m.GetSessionEnumerator(out e) != 0) return l;
    int n; e.GetCount(out n);
    for (int i = 0; i < n; i++) {
      IAudioSessionControl2 c; if (e.GetSession(i, out c) != 0 || c == null) continue;
      var s = new Sess(); s.c = c;
      c.GetState(out s.state);
      if (s.state == 2) continue; // expirée
      c.GetProcessId(out s.pid);
      s.sys = c.IsSystemSoundsSession() == 0;
      if (s.sys) { s.key = "sys"; s.name = "Sons syst\u00e8me"; s.path = ""; }
      else {
        s.path = ProcPath(s.pid);
        if (string.IsNullOrEmpty(s.path)) continue; // processus disparu
        s.key = s.path.ToLowerInvariant();
        string dn; c.GetDisplayName(out dn);
        s.name = (!string.IsNullOrEmpty(dn) && !dn.StartsWith("@")) ? dn : AppName(s.path);
      }
      l.Add(s);
    }
    return l;
  }
  static float Peak(object o) { var m = o as IAudioMeterInformation; float p = 0; if (m != null) m.GetPeakValue(out p); return p; }

  // État complet du mélangeur (panneau ouvert)
  public static string AudioFull() {
    var groups = new Dictionary<string, List<Sess>>(); var order = new List<string>();
    foreach (var s in Sessions()) { if (!groups.ContainsKey(s.key)) { groups[s.key] = new List<Sess>(); order.Add(s.key); } groups[s.key].Add(s); }
    var apps = new List<string>();
    foreach (var k in order) {
      var g = groups[k]; var f = g[0];
      float vol = 1; bool mute = true; bool active = false;
      var sv = f.c as ISimpleAudioVolume; if (sv != null) sv.GetMasterVolume(out vol);
      foreach (var s in g) { var v = s.c as ISimpleAudioVolume; bool mu = false; if (v != null) v.GetMute(out mu); if (!mu) mute = false; if (s.state == 1) active = true; }
      apps.Add("{\"key\":" + J(k) + ",\"name\":" + J(f.name) + ",\"path\":" + J(f.path) + ",\"sys\":" + (f.sys ? "true" : "false") + ",\"vol\":" + F(vol) + ",\"mute\":" + (mute ? "true" : "false") + ",\"active\":" + (active ? "true" : "false") + "}");
    }
    return "{\"out\":" + EndpointJson(Default(0)) + ",\"mic\":" + EndpointJson(Default(1)) +
      ",\"outs\":[" + string.Join(",", Devices(0)) + "],\"mics\":[" + string.Join(",", Devices(1)) + "],\"apps\":[" + string.Join(",", apps) + "]}";
  }

  // Niveaux en direct (vu-mètres) : sortie générale + chaque app
  public static string AudioPeaks() {
    var d = Default(0);
    float master = 0;
    if (d != null) { object o; Guid iid = IID_METER; if (d.Activate(ref iid, 23, IntPtr.Zero, out o) == 0) master = Peak(o); }
    var per = new Dictionary<string, float>();
    foreach (var s in Sessions()) { float p = Peak(s.c); float cur; if (!per.TryGetValue(s.key, out cur) || p > cur) per[s.key] = p; }
    var sb = new StringBuilder("{\"master\":" + F(master) + ",\"apps\":{");
    bool first = true;
    foreach (var kv in per) { if (!first) sb.Append(','); first = false; sb.Append(J(kv.Key)).Append(':').Append(F(kv.Value)); }
    return sb.Append("}}").ToString();
  }

  public static void SetEndpoint(int flow, double vol, int mute) {
    var d = Default(flow); if (d == null) return;
    var v = Act<IAudioEndpointVolume>(d, IID_EPV); if (v == null) return;
    if (vol >= 0) v.SetMasterVolumeLevelScalar((float)Math.Min(1, vol), ref NOCTX);
    if (mute >= 0) v.SetMute(mute == 1, ref NOCTX);
  }
  public static void SetApp(string key, double vol, int mute) {
    foreach (var s in Sessions()) {
      if (s.key != key) continue;
      var v = s.c as ISimpleAudioVolume; if (v == null) continue;
      if (vol >= 0) v.SetMasterVolume((float)Math.Min(1, vol), ref NOCTX);
      if (mute >= 0) v.SetMute(mute == 1, ref NOCTX);
    }
  }
  public static void SetDefaultDevice(string id) {
    var p = (IPolicyConfig)new AyPolicyConfigClient();
    try {
      // id périmé (casque Bluetooth déconnecté...) : erreur renvoyée, l'interface revient à l'état réel
      for (int r = 0; r < 3; r++) { int hr = p.SetDefaultEndpoint(id, r); if (hr < 0) Marshal.ThrowExceptionForHR(hr); }
    } finally { Marshal.ReleaseComObject(p); }
  }

  // ================= Bluetooth : casques et enceintes =================
  // Chaque sortie audio Bluetooth est portée par un filtre du pilote Bluetooth ({2}.\\?\bthenum#…, bthhfenum#…).
  // Connecter / Déconnecter comme les Paramètres son de Windows : propriété KS « BtAudio » de ces filtres
  // (ONESHOT_RECONNECT = 0, ONESHOT_DISCONNECT = 1). L'appareil est reconnu par son conteneur (ContainerId).
  static Guid IID_TOPO = new Guid("2A07407E-6497-4A18-9787-32F79BD0D98F");
  static Guid IID_KSCONTROL = new Guid("28F54685-06FD-11D2-B27A-00A0C9223196");
  static Guid KSPROPSETID_BTAUDIO = new Guid("7FA06C40-B8F6-4C7E-8556-E8C33A12E54D");
  static string DevContainer(IMMDevice d) {
    try {
      IAyPropStore ps; if (d.OpenPropertyStore(0, out ps) != 0) return "";
      var k = new AyPKEY(); k.fmtid = new Guid("8c7ed206-3f8a-4827-b3ab-ae9e1faefc6c"); k.pid = 2; // PKEY_Device_ContainerId
      AyPV v; string s = "";
      if (ps.GetValue(ref k, out v) == 0 && v.vt == 72 && v.p != IntPtr.Zero) s = ((Guid)Marshal.PtrToStructure(v.p, typeof(Guid))).ToString();
      Marshal.ReleaseComObject(ps);
      return s;
    } catch { return ""; }
  }
  // conteneur (en minuscules, sans accolades) -> filtres Bluetooth de ses sorties et entrées audio, branchées ou non
  static Dictionary<string, List<string>> BtAudioFilters() {
    var r = new Dictionary<string, List<string>>();
    IMMDeviceCollection c; if (En().EnumAudioEndpoints(2, 0xF, out c) != 0) return r;
    int n; c.GetCount(out n);
    for (int i = 0; i < n; i++) {
      IMMDevice d; if (c.Item(i, out d) != 0) continue;
      string cont = DevContainer(d);
      if (cont == "") continue;
      var t = Act<IAyDeviceTopology>(d, IID_TOPO);
      int nc; if (t == null || t.GetConnectorCount(out nc) != 0) continue;
      for (int j = 0; j < nc; j++) {
        IAyConnector con; string fid;
        if (t.GetConnector(j, out con) != 0 || con.GetDeviceIdConnectedTo(out fid) != 0 || fid == null) continue;
        if (!fid.StartsWith(@"{2}.\\?\bth", StringComparison.OrdinalIgnoreCase)) continue;
        List<string> l; if (!r.TryGetValue(cont, out l)) { l = new List<string>(); r[cont] = l; }
        if (!l.Contains(fid)) l.Add(fid);
      }
    }
    return r;
  }
  public static List<string> BtAudioContainers() { return new List<string>(BtAudioFilters().Keys); }
  public static void BtAudioConnect(string container, bool on) {
    List<string> l;
    if (string.IsNullOrEmpty(container) || !BtAudioFilters().TryGetValue(container, out l)) throw new Exception("Pas de sortie audio Bluetooth pour cet appareil");
    int ok = 0, hr = 0;
    foreach (var fid in l) {
      IMMDevice f; if (En().GetDevice(fid, out f) != 0) continue;
      var ks = Act<IAyKsControl>(f, IID_KSCONTROL); if (ks == null) continue;
      var p = new AyKsProperty(); p.set = KSPROPSETID_BTAUDIO; p.id = on ? 0 : 1; p.flags = 1; // KSPROPERTY_TYPE_GET
      int got; hr = ks.KsProperty(ref p, Marshal.SizeOf(typeof(AyKsProperty)), IntPtr.Zero, 0, out got);
      if (hr >= 0) ok++;
    }
    if (ok == 0) throw new Exception("Windows a refus\u00e9 la " + (on ? "connexion" : "d\u00e9connexion") + " (0x" + hr.ToString("x8") + ")");
  }

  // ================= Corbeille =================
  // SHQUERYRBINFO : aligné sur 8 octets en 64 bits, compacté en 32 bits (shellapi.h)
  [StructLayout(LayoutKind.Sequential)] struct RbInfo64 { public int cb; public long size, count; }
  [StructLayout(LayoutKind.Sequential, Pack = 1)] struct RbInfo32 { public int cb; public long size, count; }
  [DllImport("shell32.dll", CharSet = CharSet.Unicode, EntryPoint = "SHQueryRecycleBinW")] static extern int QueryRb64(string root, ref RbInfo64 i);
  [DllImport("shell32.dll", CharSet = CharSet.Unicode, EntryPoint = "SHQueryRecycleBinW")] static extern int QueryRb32(string root, ref RbInfo32 i);
  [DllImport("shell32.dll", CharSet = CharSet.Unicode, EntryPoint = "SHEmptyRecycleBinW")] static extern int EmptyRb(IntPtr h, string root, uint flags);
  static long[] RecycleInfo() {
    int hr; long size, count;
    if (IntPtr.Size == 8) { var i = new RbInfo64(); i.cb = Marshal.SizeOf(i); hr = QueryRb64(null, ref i); size = i.size; count = i.count; }
    else { var i = new RbInfo32(); i.cb = Marshal.SizeOf(i); hr = QueryRb32(null, ref i); size = i.size; count = i.count; }
    if (hr < 0) Marshal.ThrowExceptionForHR(hr);
    return new long[] { count, size };
  }
  public static string Recycle() { var r = RecycleInfo(); return "{\"count\":" + r[0] + ",\"size\":" + r[1] + "}"; }
  public static void RecycleEmpty() {
    int hr = EmptyRb(IntPtr.Zero, null, 7); // sans confirmation, sans barre de progression, sans son
    if (hr < 0 && RecycleInfo()[0] > 0) Marshal.ThrowExceptionForHR(hr); // corbeille déjà vide : Windows répond E_UNEXPECTED
  }

  // ================= Processus les plus gourmands =================
  // Relevé du temps processeur gardé entre deux appels : pas d'attente, sauf au tout premier appel
  [DllImport("kernel32.dll")] static extern bool GetProcessTimes(IntPtr h, out long c, out long e, out long k, out long u);
  class ProcGroup { public string name, path = "", title = ""; public double cpu, gpu; public long mem; public List<int> ids = new List<int>(); }
  static Dictionary<int, long> procPrev = new Dictionary<int, long>();
  static long procPrevAt;
  static Dictionary<string, string> procTitles = new Dictionary<string, string>();
  static long CpuTime(int pid) {
    IntPtr h = OpenProcess(0x1000, false, (uint)pid);
    if (h == IntPtr.Zero) return -1;
    try { long c, e, k, u; return GetProcessTimes(h, out c, out e, out k, out u) ? k + u : -1; } finally { CloseHandle(h); }
  }
  static Dictionary<int, long> ProcSample(Process[] ps) {
    var d = new Dictionary<int, long>();
    foreach (var p in ps) { if (p.Id <= 4) continue; long t = CpuTime(p.Id); if (t >= 0) d[p.Id] = t; }
    return d;
  }
  static string ProcTitle(string path) {
    if (path == "") return "";
    string t;
    if (procTitles.TryGetValue(path, out t)) return t;
    try { t = FileVersionInfo.GetVersionInfo(path).FileDescription ?? ""; } catch { t = ""; }
    procTitles[path] = t.Trim();
    return procTitles[path];
  }
  public static string TopProcs(string by) {
    bool byMem = by == "mem", byGpu = by == "gpu";
    var gpu = byGpu ? GpuByPid() : null;
    var ps = Process.GetProcesses();
    if (procPrevAt == 0) { procPrev = ProcSample(ps); procPrevAt = DateTime.UtcNow.Ticks; Thread.Sleep(700); ps = Process.GetProcesses(); }
    var now = ProcSample(ps); long at = DateTime.UtcNow.Ticks;
    double span = Math.Max(1, at - procPrevAt) * Environment.ProcessorCount;
    var groups = new Dictionary<string, ProcGroup>();
    foreach (var p in ps) {
      if (p.Id <= 4) continue;
      string n; long mem;
      try { n = p.ProcessName; mem = p.WorkingSet64; } catch { continue; }
      ProcGroup g;
      if (!groups.TryGetValue(n, out g)) { g = new ProcGroup(); g.name = n; groups[n] = g; }
      g.ids.Add(p.Id); g.mem += mem;
      long a, b;
      if (now.TryGetValue(p.Id, out a) && procPrev.TryGetValue(p.Id, out b) && a >= b) g.cpu += (a - b) * 100.0 / span;
      if (g.path == "") g.path = ProcPath((uint)p.Id);
      double gv; if (byGpu && gpu.TryGetValue(p.Id, out gv)) g.gpu = Math.Min(100, g.gpu + gv);
    }
    procPrev = now; procPrevAt = at;
    var l = new List<ProcGroup>(groups.Values);
    if (byGpu) l.Sort((x, y) => y.gpu != x.gpu ? y.gpu.CompareTo(x.gpu) : y.cpu.CompareTo(x.cpu));
    else l.Sort((x, y) => byMem ? (y.mem != x.mem ? y.mem.CompareTo(x.mem) : y.cpu.CompareTo(x.cpu)) : (y.cpu != x.cpu ? y.cpu.CompareTo(x.cpu) : y.mem.CompareTo(x.mem)));
    var sb = new StringBuilder("[");
    for (int i = 0; i < l.Count && i < 8; i++) {
      var g = l[i];
      if (i > 0) sb.Append(',');
      sb.Append("{\"name\":").Append(J(g.name)).Append(",\"title\":").Append(J(ProcTitle(g.path))).Append(",\"path\":").Append(J(g.path))
        .Append(",\"cpu\":").Append(Math.Round(g.cpu, 1).ToString(CultureInfo.InvariantCulture)).Append(",\"mem\":").Append(g.mem);
      if (byGpu) sb.Append(",\"gpu\":").Append(Math.Round(g.gpu, 1).ToString(CultureInfo.InvariantCulture));
      sb.Append(",\"ids\":[");
      for (int j = 0; j < g.ids.Count; j++) { if (j > 0) sb.Append(','); sb.Append(g.ids[j]); }
      sb.Append("]}");
    }
    return sb.Append(']').ToString();
  }

  // ================= Apps au démarrage =================
  // Tout ce qui se lance avec la session : clés Run (utilisateur, machine, machine 32 bits), dossiers Démarrage
  // (utilisateur, commun), tâches planifiées à l'ouverture de session ou au démarrage (hors dossier \Microsoft\),
  // services en démarrage automatique hors Windows (exe hors du dossier Windows) et hors pilotes. Le classement
  // (Windows, pilote, sécurité…) est fait par features/system/startup-rules.js.
  // Activer / désactiver comme le Gestionnaire des tâches : valeur StartupApproved (premier octet impair = désactivée).
  // Tâche : désactivée (pas supprimée). Service : Manuel, puis remis en Automatique (différé ou non).
  // Sans les droits (clé machine, service, tâche système) : la réponse {"admin":{exe,args}} donne la commande à relancer
  // en administrateur (fenêtre UAC ouverte par le processus principal, seulement pour ce changement).
  const string RunSub = @"Software\Microsoft\Windows\CurrentVersion\Run";
  const string ApprovedSub = @"Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\";
  static readonly string WinDir = Environment.GetFolderPath(Environment.SpecialFolder.Windows);
  static Dictionary<string, string[]> verInfo = new Dictionary<string, string[]>(StringComparer.OrdinalIgnoreCase);
  static object wsh;

  public static string Startup(string[] svcs) {
    var l = new List<string>();
    RunList(l, false, RegistryView.Registry64, "user", "Run");
    RunList(l, true, RegistryView.Registry64, "machine", "Run");
    if (Environment.Is64BitOperatingSystem) RunList(l, true, RegistryView.Registry32, "machine32", "Run32");
    StartFolder(l, false);
    StartFolder(l, true);
    StartTasks(l);
    var mine = new Dictionary<string, bool>(StringComparer.OrdinalIgnoreCase);
    if (svcs != null) foreach (string s in svcs) if (!string.IsNullOrEmpty(s)) mine[s] = true;
    StartServices(l, mine);
    return "{\"items\":[" + string.Join(",", l) + "],\"procs\":" + StartProcs() + "}";
  }

  static RegistryKey Hive(bool machine, RegistryView view) { return RegistryKey.OpenBaseKey(machine ? RegistryHive.LocalMachine : RegistryHive.CurrentUser, view); }
  static bool Approved(bool machine, string list, string name) {
    using (var h = Hive(machine, RegistryView.Registry64))
    using (var k = h.OpenSubKey(ApprovedSub + list)) {
      var b = k == null ? null : k.GetValue(name) as byte[];
      return b == null || b.Length == 0 || (b[0] & 1) == 0;
    }
  }
  static string[] VerInfo(string path) {
    string[] v;
    if (verInfo.TryGetValue(path, out v)) return v;
    v = new string[] { "", "" };
    try {
      if (path != "" && File.Exists(path)) { var f = FileVersionInfo.GetVersionInfo(path); v[0] = (f.CompanyName ?? "").Trim(); v[1] = (f.FileDescription ?? "").Trim(); }
    } catch { }
    verInfo[path] = v;
    return v;
  }
  static string StartRow(string id, string name, string cmd, string path, string source, string scope, bool on, string extra) {
    string[] v = VerInfo(path);
    return "{\"id\":" + J(id) + ",\"name\":" + J(name) + ",\"cmd\":" + J(cmd) + ",\"path\":" + J(path) + ",\"source\":" + J(source) + ",\"scope\":" + J(scope) +
      ",\"on\":" + (on ? "true" : "false") + ",\"company\":" + J(v[0]) + ",\"desc\":" + J(v[1]) + extra + "}";
  }

  // Exécutable d'une ligne de commande : guillemets, variables (%ProgramFiles%), chemin sans guillemets avec espaces,
  // nom seul (cherché dans System32 puis Windows) ; rundll32 : la DLL lancée, qui dit à qui appartient l'entrée
  static string ExeOf(string cmd) {
    try {
      string c = Environment.ExpandEnvironmentVariables(cmd ?? "").Trim();
      if (c.StartsWith(@"\??\")) c = c.Substring(4);
      string exe, rest;
      if (c.StartsWith("\"")) {
        int e = c.IndexOf('"', 1);
        exe = e > 0 ? c.Substring(1, e - 1) : c.Substring(1);
        rest = e > 0 ? c.Substring(e + 1) : "";
      } else {
        int i = c.IndexOf(".exe", StringComparison.OrdinalIgnoreCase);
        int cut = i > 0 ? i + 4 : c.IndexOf(' ');
        if (cut <= 0) cut = c.Length;
        exe = c.Substring(0, cut); rest = c.Substring(cut);
      }
      exe = exe.Trim();
      if (exe != "" && !Path.IsPathRooted(exe)) {
        foreach (string d in new[] { Path.Combine(WinDir, "System32"), WinDir }) {
          string p = Path.Combine(d, exe);
          if (File.Exists(p)) { exe = p; break; }
          if (File.Exists(p + ".exe")) { exe = p + ".exe"; break; }
        }
      }
      if (Path.GetFileName(exe).Equals("rundll32.exe", StringComparison.OrdinalIgnoreCase)) {
        string r = rest.Trim().Trim('"');
        int comma = r.IndexOf(',');
        if (comma > 0) r = r.Substring(0, comma).Trim().Trim('"');
        if (r != "" && Path.IsPathRooted(r)) exe = r;
      }
      return exe;
    } catch { return ""; }
  }

  static void RunList(List<string> l, bool machine, RegistryView view, string where, string list) {
    using (var h = Hive(machine, view))
    using (var k = h.OpenSubKey(RunSub)) {
      if (k == null) return;
      foreach (string n in k.GetValueNames()) {
        string cmd = Convert.ToString(k.GetValue(n, ""));
        if (n == "" || cmd == "") continue;
        l.Add(StartRow("run:" + where + ":" + n, n, cmd, ExeOf(cmd), "run", machine ? "machine" : "user", Approved(machine, list, n), ""));
      }
    }
  }

  static void StartFolder(List<string> l, bool machine) {
    string dir = Environment.GetFolderPath(machine ? Environment.SpecialFolder.CommonStartup : Environment.SpecialFolder.Startup);
    if (dir == "" || !Directory.Exists(dir)) return;
    foreach (string f in Directory.GetFiles(dir)) {
      string n = Path.GetFileName(f);
      if (n.Equals("desktop.ini", StringComparison.OrdinalIgnoreCase)) continue;
      string cmd = "\"" + f + "\"", target = f;
      if (n.EndsWith(".lnk", StringComparison.OrdinalIgnoreCase)) {
        string[] t = Shortcut(f);
        if (t[0] != "") { target = t[0]; cmd = "\"" + t[0] + "\"" + (t[1] != "" ? " " + t[1] : ""); }
      }
      l.Add(StartRow("folder:" + (machine ? "machine" : "user") + ":" + n, Path.GetFileNameWithoutExtension(n), cmd, ExeOf(cmd), "folder", machine ? "machine" : "user", Approved(machine, "StartupFolder", n), ""));
    }
  }
  static string[] Shortcut(string f) {
    try {
      if (wsh == null) wsh = Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell"));
      object s = ComCall(wsh, "CreateShortcut", f);
      return new[] { Convert.ToString(ComGet(s, "TargetPath")), Convert.ToString(ComGet(s, "Arguments")) };
    } catch { return new[] { "", "" }; }
  }
  // COM en liaison tardive (planificateur de tâches, raccourcis) : pas de référence à ajouter
  static object ComCall(object o, string m, params object[] a) { return o.GetType().InvokeMember(m, System.Reflection.BindingFlags.InvokeMethod, null, o, a); }
  static object ComGet(object o, string p, params object[] a) { return o.GetType().InvokeMember(p, System.Reflection.BindingFlags.GetProperty, null, o, a); }
  static object TaskService() { object s = Activator.CreateInstance(Type.GetTypeFromProgID("Schedule.Service")); ComCall(s, "Connect"); return s; }

  static void StartTasks(List<string> l) {
    object svc;
    try { svc = TaskService(); } catch { return; }
    var todo = new List<object>();
    todo.Add(ComCall(svc, "GetFolder", "\\"));
    while (todo.Count > 0) {
      object f = todo[todo.Count - 1];
      todo.RemoveAt(todo.Count - 1);
      string fp = Convert.ToString(ComGet(f, "Path"));
      if (fp.Equals("\\Microsoft", StringComparison.OrdinalIgnoreCase) || fp.StartsWith("\\Microsoft\\", StringComparison.OrdinalIgnoreCase)) continue;
      try {
        object sub = ComCall(f, "GetFolders", 0);
        int n = Convert.ToInt32(ComGet(sub, "Count"));
        for (int i = 1; i <= n; i++) todo.Add(ComGet(sub, "Item", i));
      } catch { }
      try {
        object ts = ComCall(f, "GetTasks", 1); // TASK_ENUM_HIDDEN : tâches masquées comprises
        int n = Convert.ToInt32(ComGet(ts, "Count"));
        for (int i = 1; i <= n; i++) { try { string s = TaskRow(ComGet(ts, "Item", i)); if (s != null) l.Add(s); } catch { } }
      } catch { }
    }
  }
  static string TaskRow(object t) {
    object def = ComGet(t, "Definition");
    object trs = ComGet(def, "Triggers");
    bool logon = false, boot = false;
    int n = Convert.ToInt32(ComGet(trs, "Count"));
    for (int i = 1; i <= n; i++) {
      int ty = Convert.ToInt32(ComGet(ComGet(trs, "Item", i), "Type"));
      if (ty == 9) logon = true; // TASK_TRIGGER_LOGON
      if (ty == 8) boot = true;  // TASK_TRIGGER_BOOT
    }
    if (!logon && !boot) return null;
    object acts = ComGet(def, "Actions");
    string exe = "", args = "";
    int na = Convert.ToInt32(ComGet(acts, "Count"));
    for (int i = 1; i <= na; i++) {
      object a = ComGet(acts, "Item", i);
      if (Convert.ToInt32(ComGet(a, "Type")) != 0) continue; // TASK_ACTION_EXEC
      exe = Convert.ToString(ComGet(a, "Path")).Trim(); args = Convert.ToString(ComGet(a, "Arguments"));
      break;
    }
    if (exe == "") return null;
    string cmd = (exe.StartsWith("\"") ? exe : "\"" + exe + "\"") + (string.IsNullOrEmpty(args) ? "" : " " + args);
    return StartRow("task:" + Convert.ToString(ComGet(t, "Path")), Convert.ToString(ComGet(t, "Name")), cmd, ExeOf(cmd), "task", "", Convert.ToBoolean(ComGet(t, "Enabled")),
      ",\"when\":" + J(boot ? "boot" : "logon"));
  }

  // mine : services passés en Manuel par AyBar (toujours listés, pour pouvoir les réactiver)
  static void StartServices(List<string> l, Dictionary<string, bool> mine) {
    using (var h = Hive(true, RegistryView.Registry64))
    using (var root = h.OpenSubKey(@"SYSTEM\CurrentControlSet\Services")) {
      if (root == null) return;
      foreach (string name in root.GetSubKeyNames()) {
        try {
          using (var k = root.OpenSubKey(name)) {
            if (k == null) continue;
            int type = Convert.ToInt32(k.GetValue("Type", 0)), start = Convert.ToInt32(k.GetValue("Start", 4));
            if ((type & 0x30) == 0) continue; // pilotes
            bool auto = start == 2;
            if (!auto && !(start == 3 && mine.ContainsKey(name))) continue;
            string img = Convert.ToString(k.GetValue("ImagePath", "")), exe = ExeOf(img);
            if (exe == "" || exe.StartsWith(WinDir + "\\", StringComparison.OrdinalIgnoreCase)) continue; // services de Windows
            bool delayed = Convert.ToInt32(k.GetValue("DelayedAutostart", 0)) == 1;
            l.Add(StartRow("svc:" + name, SvcName(name, Convert.ToString(k.GetValue("DisplayName", ""))), img, exe, "service", "machine", auto,
              ",\"start\":" + J(!auto ? "manual" : delayed ? "delayed" : "auto")));
          }
        } catch { }
      }
    }
  }
  [DllImport("shlwapi.dll", CharSet = CharSet.Unicode)] static extern int SHLoadIndirectString(string src, StringBuilder outp, int n, IntPtr r);
  static string SvcName(string name, string display) {
    if (!display.StartsWith("@")) return display != "" ? display : name;
    var sb = new StringBuilder(512);
    return SHLoadIndirectString(display, sb, sb.Capacity, IntPtr.Zero) == 0 && sb.Length > 0 ? sb.ToString() : name;
  }

  // Processus en cours (chemin, mémoire, secondes de processeur depuis leur lancement) : l'impact mesuré de chaque entrée
  static string StartProcs() {
    var sb = new StringBuilder("[");
    foreach (var p in Process.GetProcesses()) {
      try {
        if (p.Id <= 4) continue;
        string path = ProcPath((uint)p.Id);
        if (path == "") continue;
        long t = CpuTime(p.Id);
        if (sb.Length > 1) sb.Append(',');
        sb.Append("{\"path\":").Append(J(path)).Append(",\"mem\":").Append(p.WorkingSet64).Append(",\"cpu\":").Append(F(t > 0 ? t / 1e7 : 0)).Append('}');
      } catch { } finally { p.Dispose(); }
    }
    return sb.Append(']').ToString();
  }

  public static string StartupSet(string id, bool on, string mode) {
    int c = id.IndexOf(':');
    string kind = c > 0 ? id.Substring(0, c) : id, rest = c > 0 ? id.Substring(c + 1) : "";
    if (kind == "run" || kind == "folder") {
      int d = rest.IndexOf(':');
      if (d <= 0) throw new Exception("Entr\u00e9e inconnue : " + id);
      string where = rest.Substring(0, d), name = rest.Substring(d + 1);
      bool machine = where != "user";
      string list = kind == "folder" ? "StartupFolder" : where == "machine32" ? "Run32" : "Run";
      // comme le Gestionnaire des tâches : 02 = activée ; 03 + date de désactivation (FILETIME)
      var v = new byte[12];
      v[0] = (byte)(on ? 2 : 3);
      if (!on) Array.Copy(BitConverter.GetBytes(DateTime.UtcNow.ToFileTimeUtc()), 0, v, 4, 8);
      try {
        using (var h = Hive(machine, RegistryView.Registry64))
        using (var k = h.CreateSubKey(ApprovedSub + list)) k.SetValue(name, v, RegistryValueKind.Binary);
        return "null";
      } catch (Exception e) {
        if (!machine || !(e is UnauthorizedAccessException || e is System.Security.SecurityException)) throw;
        return Admin("reg.exe", "add " + Arg("HKLM\\" + ApprovedSub + list) + " /v " + Arg(name) + " /t REG_BINARY /d " + BitConverter.ToString(v).Replace("-", "") + " /f /reg:64");
      }
    }
    if (kind == "task") {
      try {
        object t = ComCall(ComCall(TaskService(), "GetFolder", "\\"), "GetTask", rest);
        t.GetType().InvokeMember("Enabled", System.Reflection.BindingFlags.SetProperty, null, t, new object[] { on });
        return "null";
      } catch (Exception e) {
        var ie = e is System.Reflection.TargetInvocationException && e.InnerException != null ? e.InnerException : e;
        if (!(ie is UnauthorizedAccessException)) throw ie;
        return Admin("schtasks.exe", "/Change /TN " + Arg(rest) + (on ? " /ENABLE" : " /DISABLE"));
      }
    }
    if (kind == "svc") {
      string args = "config " + Arg(rest) + " start= " + (!on ? "demand" : mode == "delayed" ? "delayed-auto" : "auto");
      int code = Tool("sc.exe", args);
      if (code == 0) return "null";
      if (code == 5) return Admin("sc.exe", args); // accès refusé
      throw new Exception("sc.exe a r\u00e9pondu " + code);
    }
    throw new Exception("Entr\u00e9e inconnue : " + id);
  }
  static string Arg(string s) { return "\"" + s.Replace("\"", "\\\"") + "\""; }
  static string Admin(string exe, string args) { return "{\"admin\":{\"exe\":" + J(exe) + ",\"args\":" + J(args) + "}}"; }
  static int Tool(string exe, string args) {
    var si = new ProcessStartInfo(Path.Combine(Path.Combine(WinDir, "System32"), exe), args);
    si.UseShellExecute = false; si.CreateNoWindow = true; si.RedirectStandardOutput = true;
    using (var p = Process.Start(si)) {
      p.StandardOutput.ReadToEnd();
      p.WaitForExit(15000);
      return p.ExitCode;
    }
  }

  // ================= Langue du clavier =================
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] static extern IntPtr GetKeyboardLayout(uint tid);
  [DllImport("user32.dll")] static extern int GetKeyboardLayoutList(int n, [Out] IntPtr[] l);
  [DllImport("user32.dll")] static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr h, uint f);
  static IntPtr lastFg = IntPtr.Zero;
  static IntPtr UserWindow(uint excludePid) {
    IntPtr fg = GetForegroundWindow();
    if (fg != IntPtr.Zero) { uint pid; GetWindowThreadProcessId(fg, out pid); if (pid != excludePid) lastFg = fg; }
    return lastFg != IntPtr.Zero ? lastFg : fg;
  }
  static string LayoutJson(IntPtr hkl, IntPtr cur) {
    int lang = (int)(hkl.ToInt64() & 0xffff);
    string code = "?", name = "";
    try { var ci = new CultureInfo(lang); code = ci.ThreeLetterWindowsLanguageName.ToUpperInvariant(); name = ci.NativeName; if (name.Length > 0) name = char.ToUpper(name[0]) + name.Substring(1); } catch { }
    return "{\"hkl\":" + J(hkl.ToInt64().ToString()) + ",\"code\":" + J(code) + ",\"name\":" + J(name) + ",\"cur\":" + (hkl == cur ? "true" : "false") + "}";
  }
  public static string Keyboard(uint excludePid) {
    IntPtr w = UserWindow(excludePid);
    uint pid; uint tid = GetWindowThreadProcessId(w, out pid);
    IntPtr cur = GetKeyboardLayout(tid);
    int n = GetKeyboardLayoutList(0, null); var arr = new IntPtr[Math.Max(n, 1)]; GetKeyboardLayoutList(n, arr);
    var l = new List<string>(); for (int i = 0; i < n; i++) l.Add(LayoutJson(arr[i], cur));
    return "{\"cur\":" + LayoutJson(cur, cur) + ",\"list\":[" + string.Join(",", l) + "]}";
  }
  public static void SetKeyboard(uint excludePid, long hkl) {
    IntPtr w = UserWindow(excludePid);
    IntPtr target = w;
    // WM_INPUTLANGCHANGEREQUEST à la fenêtre racine de l'app au premier plan
    IntPtr root = GetAncestor(w, 2); if (root != IntPtr.Zero) target = root;
    PostMessage(target, 0x0050, IntPtr.Zero, new IntPtr(hkl));
  }

  // ================= Réseau =================
  public static string Net() {
    var l = new List<string>();
    foreach (var ni in NetworkInterface.GetAllNetworkInterfaces()) {
      var t = ni.NetworkInterfaceType;
      if (t == NetworkInterfaceType.Loopback || t == NetworkInterfaceType.Tunnel) continue;
      string d = (ni.Description ?? "").ToLowerInvariant();
      if (d.Contains("virtual") || d.Contains("hyper-v") || d.Contains("vpn") || d.Contains("pseudo") || d.Contains("bluetooth") || d.Contains("wan miniport") || d.Contains("filter")) continue;
      bool up = ni.OperationalStatus == OperationalStatus.Up;
      long rx = 0, tx = 0;
      try { var st = ni.GetIPStatistics(); rx = st.BytesReceived; tx = st.BytesSent; } catch { }
      string ip = "", gw = "";
      try {
        var p = ni.GetIPProperties();
        foreach (var a in p.UnicastAddresses) if (a.Address.AddressFamily == System.Net.Sockets.AddressFamily.InterNetwork) { ip = a.Address.ToString(); break; }
        foreach (var g in p.GatewayAddresses) if (g.Address.AddressFamily == System.Net.Sockets.AddressFamily.InterNetwork) { gw = g.Address.ToString(); break; }
      } catch { }
      l.Add("{\"name\":" + J(ni.Name) + ",\"desc\":" + J(ni.Description) + ",\"wifi\":" + (t == NetworkInterfaceType.Wireless80211 ? "true" : "false") +
        ",\"up\":" + (up ? "true" : "false") + ",\"speed\":" + (up ? ni.Speed : 0) + ",\"rx\":" + rx + ",\"tx\":" + tx + ",\"ip\":" + J(ip) + ",\"gw\":" + J(gw) + "}");
    }
    return "[" + string.Join(",", l) + "]";
  }

  // ================= Zone de notification (icônes cachées) =================
  // Windows envoie chaque Shell_NotifyIcon à la fenêtre « Shell_TrayWnd » la plus haute.
  // On en crée une (invisible, au-dessus de celle d'Explorer) : on lit les icônes et on
  // retransmet tout à la vraie barre, qui reste donc parfaitement à jour.
  delegate IntPtr WndProcD(IntPtr h, uint m, IntPtr w, IntPtr l);
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct WNDCLASSEX {
    public uint cbSize; public uint style; public WndProcD proc; public int clsExtra, wndExtra;
    public IntPtr hInst, hIcon, hCursor, hbr; public string menu, cls; public IntPtr hIconSm;
  }
  [StructLayout(LayoutKind.Sequential)] struct MSG { public IntPtr h; public uint m; public IntPtr w, l; public uint t; public int x, y; }
  [StructLayout(LayoutKind.Sequential)] struct COPYDATA { public IntPtr dwData; public int cb; public IntPtr data; }
  [StructLayout(LayoutKind.Sequential)] struct RECT { public int L, T, R, B; }
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern ushort RegisterClassEx(ref WNDCLASSEX c);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr CreateWindowEx(uint ex, string cls, string name, uint style, int x, int y, int w, int h, IntPtr parent, IntPtr menu, IntPtr inst, IntPtr p);
  [DllImport("user32.dll")] static extern IntPtr DefWindowProc(IntPtr h, uint m, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] static extern int GetMessage(out MSG m, IntPtr h, uint a, uint b);
  [DllImport("user32.dll")] static extern bool TranslateMessage(ref MSG m);
  [DllImport("user32.dll")] static extern IntPtr DispatchMessage(ref MSG m);
  [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int cx, int cy, uint f);
  [DllImport("user32.dll")] static extern IntPtr SetTimer(IntPtr h, IntPtr id, uint ms, IntPtr fn);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr FindWindowEx(IntPtr p, IntPtr after, string c, string w);
  [DllImport("user32.dll")] static extern IntPtr SendMessageTimeout(IntPtr h, uint m, IntPtr w, IntPtr l, uint f, uint t, out IntPtr r);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern uint RegisterWindowMessage(string s);
  [DllImport("user32.dll")] static extern bool IsWindow(IntPtr h);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] static extern bool AllowSetForegroundWindow(uint pid);
  [DllImport("user32.dll")] static extern bool AttachThreadInput(uint a, uint b, bool attach);
  [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
  [DllImport("user32.dll")] static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);
  [DllImport("user32.dll")] static extern bool DestroyIcon(IntPtr h);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern IntPtr GetModuleHandle(string n);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr h, int i);
  [DllImport("kernel32.dll")] static extern uint GetCurrentProcessId();
  [DllImport("shlwapi.dll", EntryPoint = "#8")] static extern IntPtr SHLockShared(IntPtr h, uint pid);
  [DllImport("shlwapi.dll", EntryPoint = "#9")] static extern bool SHUnlockShared(IntPtr p);
  static IntPtr H32(uint v) { return new IntPtr((int)v); }

  public class TrayIcon { public string key; public uint hwnd, uid, cb, ver, pid; public Guid guid; public string tip = "", png = "", path = ""; public bool hidden; public long at; }
  static readonly object trayLock = new object();
  static Dictionary<string, TrayIcon> icons = new Dictionary<string, TrayIcon>();
  static List<string> iconOrder = new List<string>();
  static IntPtr myTray = IntPtr.Zero, realTray = IntPtr.Zero;
  static WndProcD procRef;
  static Thread trayThread;
  static long lastEmit = 0; static bool dirty = false;

  static IntPtr RealTray() {
    if (realTray != IntPtr.Zero && IsWindow(realTray)) return realTray;
    IntPtr h = IntPtr.Zero;
    while ((h = FindWindowEx(IntPtr.Zero, h, "Shell_TrayWnd", null)) != IntPtr.Zero) if (h != myTray) { realTray = h; return h; }
    return IntPtr.Zero;
  }
  static void Emit() { try { Console.Out.WriteLine("{\"event\":\"tray\"}"); Console.Out.Flush(); } catch { } }

  static string IconPng(IntPtr hIcon) {
    try {
      using (var ic = System.Drawing.Icon.FromHandle(hIcon))
      using (var bmp = ic.ToBitmap())
      using (var ms = new MemoryStream()) { bmp.Save(ms, System.Drawing.Imaging.ImageFormat.Png); return "data:image/png;base64," + Convert.ToBase64String(ms.ToArray()); }
    } catch { return ""; }
  }

  static void HandleNotify(IntPtr data, int cb) {
    if (cb < 8 + 24) return;
    uint sig = (uint)Marshal.ReadInt32(data, 0);
    if (sig != 0x34753423) return;
    int msg = Marshal.ReadInt32(data, 4);
    IntPtr nid = data + 8;
    uint hwnd = (uint)Marshal.ReadInt32(nid, 4), uid = (uint)Marshal.ReadInt32(nid, 8), flags = (uint)Marshal.ReadInt32(nid, 12);
    Guid guid = Guid.Empty;
    if ((flags & 0x20) != 0 && cb >= 8 + 952) { var gb = new byte[16]; Marshal.Copy(nid + 936, gb, 0, 16); guid = new Guid(gb); }
    string key = guid != Guid.Empty ? guid.ToString() : hwnd + ":" + uid;
    lock (trayLock) {
      TrayIcon t;
      icons.TryGetValue(key, out t);
      if (msg == 2) { // NIM_DELETE
        if (t != null) { icons.Remove(key); iconOrder.Remove(key); dirty = true; }
        return;
      }
      if (t == null) {
        if (msg != 0 && msg != 1) return;
        t = new TrayIcon(); t.key = key; t.hwnd = hwnd; t.uid = uid; t.guid = guid; t.at = DateTime.Now.Ticks;
        uint pid; GetWindowThreadProcessId(H32(hwnd), out pid); t.pid = pid; t.path = ProcPath(pid);
        icons[key] = t; iconOrder.Add(key);
      }
      t.hwnd = hwnd; t.uid = uid;
      if (msg == 4) { t.ver = (uint)Marshal.ReadInt32(nid, 800); dirty = true; return; } // NIM_SETVERSION
      if ((flags & 1) != 0) t.cb = (uint)Marshal.ReadInt32(nid, 16);
      if ((flags & 2) != 0) { uint hi = (uint)Marshal.ReadInt32(nid, 20); string p = hi != 0 ? IconPng(new IntPtr((int)hi)) : ""; if (p != "") t.png = p; }
      if ((flags & 4) != 0) { t.tip = Marshal.PtrToStringUni(nid + 24) ?? ""; int z = t.tip.IndexOf('\0'); if (z >= 0) t.tip = t.tip.Substring(0, z); }
      if ((flags & 8) != 0) { uint st = (uint)Marshal.ReadInt32(nid, 280), mask = (uint)Marshal.ReadInt32(nid, 284); if ((mask & 1) != 0) t.hidden = (st & 1) != 0; }
      if (msg == 0 && cb >= 8 + 804) { uint v = (uint)Marshal.ReadInt32(nid, 800); if (v >= 3 && v <= 4) t.ver = v; }
      dirty = true;
    }
  }

  static IntPtr TrayProc(IntPtr h, uint m, IntPtr w, IntPtr l) {
    if (m == 0x004A) { // WM_COPYDATA
      IntPtr res = new IntPtr(1);
      try {
        var cd = (COPYDATA)Marshal.PtrToStructure(l, typeof(COPYDATA));
        if (cd.dwData.ToInt64() == 1) HandleNotify(cd.data, cd.cb);
        IntPtr real = RealTray();
        if (real != IntPtr.Zero) {
          IntPtr r; SendMessageTimeout(real, m, w, l, 0x0002, 3000, out r);
          if (cd.dwData.ToInt64() != 1) res = r; // appbar, position d'icône… : la vraie réponse
        }
      } catch { }
      return res;
    }
    if (m == 0x0113) { // WM_TIMER : rester devant la barre d'Explorer, signaler les changements
      Reassert();
      Prune();
      if (dirty && DateTime.Now.Ticks - lastEmit > 1500000) { dirty = false; lastEmit = DateTime.Now.Ticks; Emit(); }
      return IntPtr.Zero;
    }
    if (m >= 0x0400 && m < 0xC000) { // messages privés d'Explorer : on les relaie
      IntPtr real = RealTray(); if (real != IntPtr.Zero) { IntPtr r; SendMessageTimeout(real, m, w, l, 0x0002, 1000, out r); return r; }
    }
    return DefWindowProc(h, m, w, l);
  }
  static int reassertTick = 0;
  static void Reassert() {
    if (++reassertTick % 8 != 0) return; // ~ toutes les 1,2 s
    IntPtr real = RealTray(); RECT r = new RECT();
    if (real != IntPtr.Zero) GetWindowRect(real, out r);
    SetWindowPos(myTray, new IntPtr(-1), r.L, r.T, r.R - r.L, r.B - r.T, 0x0010 | 0x0200); // TOPMOST, NOACTIVATE|NOOWNERZORDER
  }
  static void Prune() {
    if (reassertTick % 20 != 0) return;
    lock (trayLock) {
      foreach (var k in new List<string>(iconOrder)) if (!IsWindow(H32(icons[k].hwnd))) { icons.Remove(k); iconOrder.Remove(k); dirty = true; }
    }
    foreach (var h in new List<IntPtr>(overlays.Keys)) if (!IsWindow(h)) EmitOverlay(h, new Overlay { path = overlays[h].path }); // app fermée avec sa pastille
  }

  // ================= Pastilles des boutons de la barre (ITaskbarList3::SetOverlayIcon) =================
  // Les apps les envoient à la fenêtre nommée par la propriété « TaskbandHWND » de la « Shell_TrayWnd » la plus haute,
  // c'est-à-dire la nôtre : sans cette propriété, ITaskbarList échoue pour toutes les apps. Une seconde fenêtre reçoit
  // donc ces messages, note la pastille (WM_USER+79 : fenêtre, icône ; 0 = plus de pastille), puis sa description
  // (WM_USER+85, juste après : « 3 notifications », « Unread messages »…) et relaie tout à la vraie barre.
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern bool SetProp(IntPtr h, string s, IntPtr v);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr GetProp(IntPtr h, string s);
  static IntPtr myBand = IntPtr.Zero;
  static WndProcD bandRef;
  class Overlay { public string path = "", png = "", desc = ""; }
  static Dictionary<IntPtr, Overlay> overlays = new Dictionary<IntPtr, Overlay>(); // fenêtre à pastille -> app, image, description
  static void EmitOverlay(IntPtr hwnd, Overlay o) {
    if (o.png == "") overlays.Remove(hwnd); else overlays[hwnd] = o;
    try { Console.Out.WriteLine("{\"event\":\"overlay\",\"hwnd\":" + hwnd.ToInt64() + ",\"path\":" + J(o.path) + ",\"png\":" + J(o.png) + ",\"desc\":" + J(o.desc) + "}"); Console.Out.Flush(); } catch { }
  }
  // texte en mémoire partagée (SHAllocShared de l'app, pour notre processus), lisible seulement pendant le message ;
  // l'app le libère ensuite elle-même
  static string SharedText(IntPtr h) {
    IntPtr p = SHLockShared(h, GetCurrentProcessId());
    if (p == IntPtr.Zero) return "";
    var sb = new StringBuilder();
    try { for (int i = 0; i < 260; i++) { char c = (char)Marshal.ReadInt16(p, i * 2); if (c == '\0') break; sb.Append(c); } } finally { SHUnlockShared(p); }
    return sb.ToString();
  }
  static IntPtr BandProc(IntPtr h, uint m, IntPtr w, IntPtr l) {
    if (m < 0x0400) return DefWindowProc(h, m, w, l);
    Overlay o;
    if (m == 0x044F) {
      string png = l != IntPtr.Zero ? IconPng(l) : "";
      if (png != "" || overlays.ContainsKey(w)) { uint pid; GetWindowThreadProcessId(w, out pid); EmitOverlay(w, new Overlay { path = ProcPath(pid), png = png }); }
    } else if (m == 0x0455 && l != IntPtr.Zero && overlays.TryGetValue(w, out o)) {
      o.desc = SharedText(l);
      EmitOverlay(w, o);
    }
    IntPtr real = RealTray(), band = real != IntPtr.Zero ? GetProp(real, "TaskbandHWND") : IntPtr.Zero, r = IntPtr.Zero;
    if (band != IntPtr.Zero) SendMessageTimeout(band, m, w, l, 0x0002, 1000, out r);
    return r;
  }

  public static string TrayStart() {
    if (trayThread != null) return "true";
    var ready = new ManualResetEvent(false);
    trayThread = new Thread(() => {
      procRef = TrayProc;
      var wc = new WNDCLASSEX(); wc.cbSize = (uint)Marshal.SizeOf(typeof(WNDCLASSEX)); wc.proc = procRef; wc.cls = "Shell_TrayWnd"; wc.hInst = GetModuleHandle(null);
      RegisterClassEx(ref wc);
      RealTray();
      myTray = CreateWindowEx(0x00000088, "Shell_TrayWnd", "", 0x80000000, 0, 0, 0, 0, IntPtr.Zero, IntPtr.Zero, wc.hInst, IntPtr.Zero); // TOPMOST|TOOLWINDOW, POPUP
      SetWindowPos(myTray, new IntPtr(-1), 0, 0, 0, 0, 0x0010 | 0x0200 | 0x0001 | 0x0002);
      SetTimer(myTray, new IntPtr(1), 150, IntPtr.Zero);
      bandRef = BandProc;
      var bc = new WNDCLASSEX(); bc.cbSize = wc.cbSize; bc.proc = bandRef; bc.cls = "AyBarTaskband"; bc.hInst = wc.hInst;
      RegisterClassEx(ref bc);
      myBand = CreateWindowEx(0x00000080, "AyBarTaskband", "", 0x80000000, 0, 0, 0, 0, IntPtr.Zero, IntPtr.Zero, wc.hInst, IntPtr.Zero);
      SetProp(myTray, "TaskbandHWND", myBand);
      ready.Set();
      // Les apps redéclarent leurs icônes en recevant « TaskbarCreated »
      PostMessage(new IntPtr(0xffff), RegisterWindowMessage("TaskbarCreated"), IntPtr.Zero, IntPtr.Zero);
      MSG msg;
      while (GetMessage(out msg, IntPtr.Zero, 0, 0) > 0) { TranslateMessage(ref msg); DispatchMessage(ref msg); }
    });
    trayThread.IsBackground = true;
    trayThread.SetApartmentState(ApartmentState.STA);
    trayThread.Start();
    ready.WaitOne(3000);
    return myTray != IntPtr.Zero ? "true" : "false";
  }

  public static string TrayList() {
    var l = new List<string>();
    lock (trayLock) {
      foreach (var k in iconOrder) {
        var t = icons[k];
        if (t.hidden || t.png == "") continue;
        l.Add("{\"key\":" + J(t.key) + ",\"tip\":" + J(t.tip) + ",\"icon\":" + J(t.png) + ",\"path\":" + J(t.path) + ",\"pid\":" + t.pid + "}");
      }
    }
    return "[" + string.Join(",", l) + "]";
  }

  static IntPtr MakeL(int lo, int hi) { return new IntPtr((int)(((uint)hi << 16) | ((uint)lo & 0xffff))); }
  public static string TrayClick(string key, string button, int x, int y) {
    TrayIcon t; lock (trayLock) { if (!icons.TryGetValue(key, out t)) return "\"absent\""; }
    IntPtr hw = H32(t.hwnd);
    if (!IsWindow(hw)) return "\"nowindow\"";
    // l'app doit pouvoir passer au premier plan (sinon son menu ne se ferme plus)
    // Une frappe Alt synthétique lève le verrou de premier plan de Windows (astuce classique).
    keybd_event(0x12, 0, 0, UIntPtr.Zero); keybd_event(0x12, 0, 2, UIntPtr.Zero);
    AllowSetForegroundWindow(t.pid);
    SetForegroundWindow(hw);
    bool v4 = t.ver >= 4;
    Action<int> send = (int evt) => {
      if (v4) PostMessage(hw, t.cb, MakeL(x, y), MakeL(evt, (int)t.uid));
      else PostMessage(hw, t.cb, new IntPtr((int)t.uid), new IntPtr(evt));
    };
    if (button == "right") { send(0x0204); send(0x0205); if (v4) send(0x007B); }
    else if (button == "middle") { send(0x0207); send(0x0208); }
    else if (button == "double") { send(0x0201); send(0x0202); send(0x0203); send(0x0202); }
    else { send(0x0201); send(0x0202); if (v4) send(0x0400); }
    return "{\"ver\":" + t.ver + ",\"cb\":" + t.cb + ",\"hwnd\":" + t.hwnd + ",\"uid\":" + t.uid + "}";
  }

  // Suivi du menu ouvert par un clic droit relayé : "menu" (menu Windows « #32768 » affiché, ou menu maison de l'app :
  // WinForms, Qt, Steam… = fenêtre surgissante outil sans barre de titre), sinon selon le premier plan :
  // "self" (AyBar), "window" (une autre fenêtre, bureau compris), "none" (rien de visible : menu fermé par Échap)
  public static string TrayMenu(uint appPid, uint excludePid) {
    IntPtr m = IntPtr.Zero;
    while ((m = FindWindowEx(IntPtr.Zero, m, "#32768", null)) != IntPtr.Zero) if (IsWindowVisible(m)) return "\"menu\"";
    while ((m = FindWindowEx(IntPtr.Zero, m, null, null)) != IntPtr.Zero) {
      if (!IsWindowVisible(m)) continue;
      uint p; GetWindowThreadProcessId(m, out p);
      if (p != appPid) continue;
      int st = GetWindowLong(m, -16), ex = GetWindowLong(m, -20);
      if ((st & unchecked((int)0x80000000)) != 0 && (st & 0x00C00000) != 0x00C00000 && (ex & 0x80) != 0) return "\"menu\""; // WS_POPUP, WS_CAPTION, WS_EX_TOOLWINDOW
    }
    IntPtr f = GetForegroundWindow();
    if (f == IntPtr.Zero || !IsWindowVisible(f)) return "\"none\"";
    uint pid; GetWindowThreadProcessId(f, out pid);
    return pid == excludePid ? "\"self\"" : "\"window\"";
  }

  // ================= Luminosité =================
  // Écran intégré (portable) : WMI, comme le curseur de Windows. Écrans externes : DDC/CI (dxva2).
  // id : "wmi" ou "ddc:<écran Windows>#<n>" (\\.\DISPLAY2#0 : n = rang de l'écran physique sur cet écran Windows).
  // Stable quand on branche / débranche un autre écran ou qu'on sort de veille (un simple rang global changerait).
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  struct AyPhysMon { public IntPtr h; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string desc; }
  delegate bool AyMonProc(IntPtr mon, IntPtr hdc, IntPtr rect, IntPtr data);
  [DllImport("user32.dll")] static extern bool EnumDisplayMonitors(IntPtr hdc, IntPtr clip, AyMonProc cb, IntPtr data);
  [DllImport("dxva2.dll")] static extern bool GetNumberOfPhysicalMonitorsFromHMONITOR(IntPtr mon, out uint n);
  [DllImport("dxva2.dll")] static extern bool GetPhysicalMonitorsFromHMONITOR(IntPtr mon, uint n, [Out] AyPhysMon[] a);
  [DllImport("dxva2.dll")] static extern bool DestroyPhysicalMonitors(uint n, AyPhysMon[] a);
  [DllImport("dxva2.dll")] static extern bool GetMonitorBrightness(IntPtr h, out uint min, out uint cur, out uint max);
  [DllImport("dxva2.dll")] static extern bool SetMonitorBrightness(IntPtr h, uint v);
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  struct AyMonInfoEx { public int cb; public RECT rc, work; public uint flags; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string dev; }
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern bool GetMonitorInfo(IntPtr mon, ref AyMonInfoEx i);
  // plage min-max de chaque écran : lue une fois, pas à chaque mouvement du curseur (un aller-retour DDC de moins)
  static readonly Dictionary<string, uint[]> ddcRange = new Dictionary<string, uint[]>();

  // Parcourt les écrans physiques ; fn(id, écran) ; les poignées sont libérées après
  static void EachPhysical(Action<string, AyPhysMon> fn) {
    var mons = new List<IntPtr>();
    EnumDisplayMonitors(IntPtr.Zero, IntPtr.Zero, (m, d, r, p) => { mons.Add(m); return true; }, IntPtr.Zero);
    foreach (var m in mons) {
      var mi = new AyMonInfoEx(); mi.cb = Marshal.SizeOf(mi);
      string dev = GetMonitorInfo(m, ref mi) ? mi.dev : "?";
      uint n; if (!GetNumberOfPhysicalMonitorsFromHMONITOR(m, out n) || n == 0) continue;
      var a = new AyPhysMon[n];
      if (!GetPhysicalMonitorsFromHMONITOR(m, n, a)) continue;
      try { for (int k = 0; k < a.Length; k++) fn("ddc:" + dev + "#" + k, a[k]); } finally { DestroyPhysicalMonitors(n, a); }
    }
  }
  public static string Brightness() {
    var l = new List<string>();
    try {
      using (var s = new System.Management.ManagementObjectSearcher("root\\WMI", "SELECT CurrentBrightness FROM WmiMonitorBrightness WHERE Active=TRUE"))
        foreach (System.Management.ManagementObject o in s.Get()) { l.Add("{\"id\":\"wmi\",\"kind\":\"internal\",\"name\":\"\",\"value\":" + Convert.ToInt32(o["CurrentBrightness"]) + "}"); break; }
    } catch { }
    EachPhysical((id, pm) => {
      uint min, cur, max;
      if (!GetMonitorBrightness(pm.h, out min, out cur, out max) || max <= min) return;
      ddcRange[id] = new uint[] { min, max };
      int v = (int)Math.Round((cur - min) * 100.0 / (max - min));
      l.Add("{\"id\":" + J(id) + ",\"kind\":\"external\",\"name\":" + J(pm.desc) + ",\"value\":" + v + "}");
    });
    return "[" + string.Join(",", l) + "]";
  }
  public static void SetBrightness(string id, int value) {
    value = Math.Max(0, Math.Min(100, value));
    if (id == "wmi") {
      using (var s = new System.Management.ManagementObjectSearcher("root\\WMI", "SELECT * FROM WmiMonitorBrightnessMethods WHERE Active=TRUE"))
        foreach (System.Management.ManagementObject o in s.Get()) o.InvokeMethod("WmiSetBrightness", new object[] { (uint)1, (byte)value });
      return;
    }
    if (!id.StartsWith("ddc:")) return;
    EachPhysical((i, pm) => {
      if (i != id) return;
      uint[] r;
      if (!ddcRange.TryGetValue(id, out r)) {
        uint min, cur, max;
        if (!GetMonitorBrightness(pm.h, out min, out cur, out max) || max <= min) return;
        ddcRange[id] = r = new uint[] { min, max };
      }
      SetMonitorBrightness(pm.h, (uint)Math.Round(r[0] + (r[1] - r[0]) * value / 100.0));
    });
  }

  // ---------- Média : exe de l'app source (AUMID « Spotify.exe », « Chrome », « MSEdge »…), pour son icône ----------
  // AUMID d'app du Store (« …!App ») ou sans processus du même nom (Firefox : empreinte) : rien, l'icône vient d'ailleurs.
  static Dictionary<string, string> exeCache = new Dictionary<string, string>();
  public static string AppExe(string app) {
    if (string.IsNullOrEmpty(app) || app.IndexOf('!') >= 0) return "";
    string path;
    if (exeCache.TryGetValue(app, out path)) return path;
    string name = app.EndsWith(".exe", StringComparison.OrdinalIgnoreCase) ? app.Substring(0, app.Length - 4) : app;
    path = "";
    try { foreach (var p in Process.GetProcessesByName(name)) { if (path == "") path = ProcPath((uint)p.Id); p.Dispose(); } } catch { }
    exeCache[app] = path;
    return path;
  }

  // ---------- Spotify : bouton « Lire <nom> » de la page ouverte, trouvé et actionné par UI Automation ----------
  // Chromium (Spotify, Chrome) ne construit l'arbre de la page que pour un client UI Automation (MSAA seul ne le réveille
  // plus) : le premier appel ne voit que le cadre de la fenêtre, l'appelant réessaie.
  // verbe du bouton de lecture selon la langue de Spotify (« Lire Titres likés », « Play Liked Songs »…)
  static readonly string[] PlayVerbs = { "lire ", "lecture ", "play ", "reproducir ", "riproduci ", "reproduzir ", "tocar ", "abspielen ", "wiedergeben " };
  // Réponse : nom du bouton actionné, ou "" si la page ne le montre pas (encore).
  public static string SpotifyPlay(long hwnd, string[] names) {
    var cache = new UIA.CacheRequest();
    cache.Add(UIA.AutomationElement.NameProperty);
    UIA.AutomationElementCollection buttons;
    using (cache.Activate())
      buttons = UIA.AutomationElement.FromHandle(new IntPtr(hwnd)).FindAll(UIA.TreeScope.Descendants,
        new UIA.PropertyCondition(UIA.AutomationElement.ControlTypeProperty, UIA.ControlType.Button));
    foreach (UIA.AutomationElement b in buttons) {
      string n = b.Cached.Name ?? "";
      if (!IsPlayFor(n, names)) continue;
      ((UIA.InvokePattern)b.GetCurrentPattern(UIA.InvokePattern.Pattern)).Invoke();
      return J(n);
    }
    return J("");
  }
  static bool IsPlayFor(string label, string[] names) {
    string l = label.ToLowerInvariant();
    bool verb = false;
    foreach (string v in PlayVerbs) if (l.StartsWith(v)) { verb = true; break; }
    if (!verb) return false;
    foreach (string n in names) if (n.Length > 0 && l.Contains(n.ToLowerInvariant())) return true;
    return false;
  }

  // ---------- Média : aperçu en direct de la fenêtre qui joue (miniature DWM) ----------
  // DWM n'affiche une miniature que dans une fenêtre du processus qui l'enregistre : petite fenêtre à nous, posée
  // au-dessus de la zone vidéo du panneau du dock (coordonnées écran en pixels physiques). Son fil est « DPI par
  // écran » pour que Windows ne remette pas ces coordonnées à l'échelle. Clic dessus : événement, AyBar ouvre la source.
  [StructLayout(LayoutKind.Sequential)] struct ThumbProps { public uint flags; public RECT dest, src; public byte opacity; public int visible, clientOnly; }
  [StructLayout(LayoutKind.Sequential)] struct TSIZE { public int cx, cy; }
  [DllImport("dwmapi.dll")] static extern int DwmRegisterThumbnail(IntPtr dest, IntPtr src, out IntPtr thumb);
  [DllImport("dwmapi.dll")] static extern int DwmUnregisterThumbnail(IntPtr thumb);
  [DllImport("dwmapi.dll")] static extern int DwmUpdateThumbnailProperties(IntPtr thumb, ref ThumbProps p);
  [DllImport("dwmapi.dll")] static extern int DwmQueryThumbnailSourceSize(IntPtr thumb, out TSIZE s);
  [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h, int cmd);
  [DllImport("user32.dll")] static extern int SetWindowRgn(IntPtr h, IntPtr rgn, bool redraw);
  [DllImport("user32.dll")] static extern IntPtr LoadCursor(IntPtr inst, IntPtr id);
  [DllImport("user32.dll")] static extern IntPtr SetThreadDpiAwarenessContext(IntPtr ctx);
  [DllImport("gdi32.dll")] static extern IntPtr CreateRoundRectRgn(int l, int t, int r, int b, int w, int h);
  [DllImport("gdi32.dll")] static extern IntPtr GetStockObject(int i);
  static IntPtr pvWin = IntPtr.Zero, pvThumb = IntPtr.Zero, pvSrc = IntPtr.Zero, pvWant = IntPtr.Zero;
  static int pvX, pvY, pvW, pvH, pvR, pvShapeW, pvShapeH, pvShapeR;
  static WndProcD pvProc;
  static Thread pvThread;

  // hwnd = 0 : aperçu retiré. Réponse : {"ok":false} si la source est réduite, fermée ou refusée par DWM.
  public static string MediaPreview(long hwnd, int x, int y, int w, int h, int radius) {
    IntPtr res;
    if (hwnd == 0 || w <= 0 || h <= 0) {
      pvWant = IntPtr.Zero;
      if (pvWin != IntPtr.Zero) SendMessageTimeout(pvWin, 0x8001, IntPtr.Zero, IntPtr.Zero, 0x0002, 1500, out res);
      return "null";
    }
    if (pvThread == null) {
      var ready = new ManualResetEvent(false);
      pvThread = new Thread(() => {
        try { SetThreadDpiAwarenessContext(new IntPtr(-4)); } catch { } // avant Windows 10 1607 : coordonnées approchées
        pvProc = PreviewProc;
        var wc = new WNDCLASSEX(); wc.cbSize = (uint)Marshal.SizeOf(typeof(WNDCLASSEX)); wc.proc = pvProc; wc.cls = "AyMediaPreview"; wc.hInst = GetModuleHandle(null);
        wc.hCursor = LoadCursor(IntPtr.Zero, new IntPtr(32649)); wc.hbr = GetStockObject(4); // main, fond noir
        RegisterClassEx(ref wc);
        pvWin = CreateWindowEx(0x08000088, "AyMediaPreview", "", 0x80000000, 0, 0, 0, 0, IntPtr.Zero, IntPtr.Zero, wc.hInst, IntPtr.Zero); // NOACTIVATE|TOOLWINDOW|TOPMOST, POPUP
        SetTimer(pvWin, new IntPtr(1), 250, IntPtr.Zero);
        ready.Set();
        MSG msg;
        while (GetMessage(out msg, IntPtr.Zero, 0, 0) > 0) { TranslateMessage(ref msg); DispatchMessage(ref msg); }
      });
      pvThread.IsBackground = true;
      pvThread.SetApartmentState(ApartmentState.STA);
      pvThread.Start();
      ready.WaitOne(3000);
    }
    if (pvWin == IntPtr.Zero) return "{\"ok\":false}";
    pvX = x; pvY = y; pvW = w; pvH = h; pvR = radius; pvWant = new IntPtr(hwnd);
    res = IntPtr.Zero;
    SendMessageTimeout(pvWin, 0x8001, IntPtr.Zero, IntPtr.Zero, 0x0002, 1500, out res);
    return res.ToInt64() == 1 ? "{\"ok\":true}" : "{\"ok\":false}";
  }

  static IntPtr PreviewProc(IntPtr h, uint m, IntPtr w, IntPtr l) {
    if (m == 0x8001) return new IntPtr(PreviewApply() ? 1 : 0); // demande du fil principal
    if (m == 0x0113) { if (pvSrc != IntPtr.Zero && (!IsWindow(pvSrc) || IsIconic(pvSrc))) PreviewOff(); return IntPtr.Zero; } // source réduite ou fermée
    if (m == 0x0021) return new IntPtr(3); // WM_MOUSEACTIVATE : MA_NOACTIVATE
    if (m == 0x0202 && pvSrc != IntPtr.Zero) {
      try { Console.Out.WriteLine("{\"event\":\"media-preview\",\"hwnd\":" + pvSrc.ToInt64() + "}"); Console.Out.Flush(); } catch { }
      return IntPtr.Zero;
    }
    return DefWindowProc(h, m, w, l);
  }

  static void PreviewOff() {
    if (pvThumb != IntPtr.Zero) { DwmUnregisterThumbnail(pvThumb); pvThumb = IntPtr.Zero; }
    pvSrc = IntPtr.Zero;
    ShowWindow(pvWin, 0);
  }

  static bool PreviewApply() {
    IntPtr src = pvWant;
    if (src == IntPtr.Zero || !IsWindow(src) || IsIconic(src)) { PreviewOff(); return false; }
    if (src != pvSrc) {
      PreviewOff();
      if (DwmRegisterThumbnail(pvWin, src, out pvThumb) != 0) { pvThumb = IntPtr.Zero; return false; }
      pvSrc = src;
    }
    TSIZE s;
    if (DwmQueryThumbnailSourceSize(pvThumb, out s) != 0 || s.cx <= 0 || s.cy <= 0) { PreviewOff(); return false; }
    // fenêtre source entière, centrée sans déformation (bandes noires autour)
    double k = Math.Min((double)pvW / s.cx, (double)pvH / s.cy);
    int dw = (int)Math.Round(s.cx * k), dh = (int)Math.Round(s.cy * k);
    var p = new ThumbProps();
    p.flags = 0x1 | 0x4 | 0x8 | 0x10; // RECTDESTINATION | OPACITY | VISIBLE | SOURCECLIENTAREAONLY
    p.opacity = 255; p.visible = 1; p.clientOnly = 1;
    p.dest.L = (pvW - dw) / 2; p.dest.T = (pvH - dh) / 2; p.dest.R = p.dest.L + dw; p.dest.B = p.dest.T + dh;
    if (DwmUpdateThumbnailProperties(pvThumb, ref p) != 0) { PreviewOff(); return false; }
    if (pvW != pvShapeW || pvH != pvShapeH || pvR != pvShapeR) {
      pvShapeW = pvW; pvShapeH = pvH; pvShapeR = pvR;
      SetWindowRgn(pvWin, pvR > 0 ? CreateRoundRectRgn(0, 0, pvW + 1, pvH + 1, pvR * 2, pvR * 2) : IntPtr.Zero, true);
    }
    SetWindowPos(pvWin, new IntPtr(-1), pvX, pvY, pvW, pvH, 0x0010 | 0x0040); // TOPMOST, NOACTIVATE | SHOWWINDOW
    return true;
  }

  // ================= Carte graphique =================
  // Comme le Gestionnaire des tâches : compteurs « GPU Engine » (pour chaque moteur, somme des processus ; le moteur le
  // plus chargé donne l'utilisation) et « GPU Adapter Memory » (mémoire dédiée utilisée). Nom et mémoire totale : DXGI.
  // Requête PDH ouverte au premier appel (seulement si un widget GPU est dans le dock), relevé partagé pendant 0,5 s.
  [ComImport, Guid("770aae78-f26f-4dba-a829-253c83d1b387"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IDXGIFactory1 {
    void SetPrivateData(); void SetPrivateDataInterface(); void GetPrivateData(); void GetParent();
    void EnumAdapters(); void MakeWindowAssociation(); void GetWindowAssociation(); void CreateSwapChain(); void CreateSoftwareAdapter();
    [PreserveSig] int EnumAdapters1(uint i, out IDXGIAdapter1 a);
  }
  [ComImport, Guid("29038f61-3839-4626-91fd-086879011a05"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IDXGIAdapter1 {
    void SetPrivateData(); void SetPrivateDataInterface(); void GetPrivateData(); void GetParent();
    void EnumOutputs(); void GetDesc(); void CheckInterfaceSupport();
    [PreserveSig] int GetDesc1(out GpuDesc d);
  }
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct GpuDesc {
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string name;
    public uint vendor, device, subsys, rev; public UIntPtr vram, sysmem, shared; public uint luidLow; public int luidHigh; public uint flags;
  }
  [StructLayout(LayoutKind.Sequential)] struct PdhValue { public uint status; public double v; }
  [StructLayout(LayoutKind.Sequential)] struct PdhItem { public IntPtr name; public PdhValue val; }
  [DllImport("dxgi.dll")] static extern int CreateDXGIFactory1(ref Guid iid, [MarshalAs(UnmanagedType.IUnknown)] out object f);
  [DllImport("pdh.dll", CharSet = CharSet.Unicode)] static extern uint PdhOpenQuery(string src, IntPtr user, out IntPtr q);
  [DllImport("pdh.dll", CharSet = CharSet.Unicode)] static extern uint PdhAddEnglishCounter(IntPtr q, string path, IntPtr user, out IntPtr c);
  [DllImport("pdh.dll")] static extern uint PdhCollectQueryData(IntPtr q);
  [DllImport("pdh.dll", CharSet = CharSet.Unicode)] static extern uint PdhGetFormattedCounterArray(IntPtr c, uint fmt, ref uint size, out uint n, IntPtr buf);
  static IntPtr gpuQ, gpuEng, gpuMem;
  static bool gpuInit;
  static string gpuName, gpuLuid;
  static long gpuVram, gpuAt;
  static Dictionary<string, double> gpuEngVals, gpuMemVals;

  // carte réelle (sans le « Microsoft Basic Render Driver ») qui a le plus de mémoire dédiée
  static void GpuAdapter() {
    var iid = new Guid("770aae78-f26f-4dba-a829-253c83d1b387");
    object o;
    if (CreateDXGIFactory1(ref iid, out o) < 0) return;
    var f = (IDXGIFactory1)o;
    try {
      for (uint i = 0; ; i++) {
        IDXGIAdapter1 a;
        if (f.EnumAdapters1(i, out a) < 0) break;
        GpuDesc d; int hr = a.GetDesc1(out d); Marshal.ReleaseComObject(a);
        long vram = (long)d.vram.ToUInt64();
        if (hr < 0 || (d.flags & 2) != 0 || (gpuName != null && vram <= gpuVram)) continue; // 2 : carte logicielle
        gpuName = d.name.Trim(); gpuVram = vram;
        gpuLuid = "luid_0x" + d.luidHigh.ToString("X8") + "_0x" + d.luidLow.ToString("X8");
      }
    } finally { Marshal.ReleaseComObject(f); }
  }
  static Dictionary<string, double> PdhArray(IntPtr c) {
    var r = new Dictionary<string, double>(StringComparer.OrdinalIgnoreCase);
    uint size = 0, n;
    if (PdhGetFormattedCounterArray(c, 0x8200, ref size, out n, IntPtr.Zero) != 0x800007D2) return r; // DOUBLE | NOCAP100 ; PDH_MORE_DATA
    IntPtr buf = Marshal.AllocHGlobal((int)size);
    try {
      if (PdhGetFormattedCounterArray(c, 0x8200, ref size, out n, buf) != 0) return r;
      int sz = Marshal.SizeOf(typeof(PdhItem));
      for (int i = 0; i < n; i++) {
        var it = (PdhItem)Marshal.PtrToStructure(new IntPtr(buf.ToInt64() + (long)i * sz), typeof(PdhItem));
        if (it.val.status > 1) continue; // ni VALID_DATA ni NEW_DATA
        string k = Marshal.PtrToStringUni(it.name); double x;
        r.TryGetValue(k, out x); r[k] = x + it.val.v;
      }
    } finally { Marshal.FreeHGlobal(buf); }
    return r;
  }
  static bool GpuSample() {
    if (!gpuInit) {
      gpuInit = true;
      try { GpuAdapter(); } catch { }
      if (PdhOpenQuery(null, IntPtr.Zero, out gpuQ) != 0) { gpuQ = IntPtr.Zero; return false; }
      PdhAddEnglishCounter(gpuQ, @"\GPU Engine(*)\Utilization Percentage", IntPtr.Zero, out gpuEng);
      PdhAddEnglishCounter(gpuQ, @"\GPU Adapter Memory(*)\Dedicated Usage", IntPtr.Zero, out gpuMem);
      PdhCollectQueryData(gpuQ); Thread.Sleep(250); // un pourcentage se calcule entre deux relevés
    }
    if (gpuQ == IntPtr.Zero) return false;
    long now = Environment.TickCount;
    if (gpuEngVals == null || now - gpuAt > 500) {
      PdhCollectQueryData(gpuQ);
      gpuEngVals = PdhArray(gpuEng); gpuMemVals = PdhArray(gpuMem); gpuAt = now;
    }
    return true;
  }
  // {"name","util","vramUsed","vramTotal","engines":{"3D":…,"VideoDecode":…}} ; null sans carte graphique ou sans compteurs
  public static string Gpu() {
    if (!GpuSample() || gpuName == null) return "null";
    var eng = new Dictionary<string, double>(); // luid_…_eng_N_engtype_X -> somme des processus
    foreach (var kv in gpuEngVals) {
      int li = kv.Key.IndexOf(gpuLuid, StringComparison.OrdinalIgnoreCase);
      if (li < 0) continue;
      string k = kv.Key.Substring(li); double x;
      eng.TryGetValue(k, out x); eng[k] = x + kv.Value;
    }
    var types = new Dictionary<string, double>();
    double util = 0, used = 0;
    foreach (var kv in eng) {
      int ti = kv.Key.IndexOf("_engtype_", StringComparison.OrdinalIgnoreCase);
      string t = ti < 0 ? "" : kv.Key.Substring(ti + 9);
      double v = Math.Min(100, kv.Value), x;
      util = Math.Max(util, v);
      types.TryGetValue(t, out x); types[t] = Math.Max(x, v);
    }
    foreach (var kv in gpuMemVals) if (kv.Key.IndexOf(gpuLuid, StringComparison.OrdinalIgnoreCase) >= 0) used += kv.Value;
    var sb = new StringBuilder("{\"name\":").Append(J(gpuName)).Append(",\"util\":").Append(F(Math.Round(util, 1)))
      .Append(",\"vramUsed\":").Append((long)used).Append(",\"vramTotal\":").Append(gpuVram).Append(",\"engines\":{");
    bool first = true;
    foreach (var kv in types) { if (kv.Key == "") continue; if (!first) sb.Append(','); first = false; sb.Append(J(kv.Key)).Append(':').Append(F(Math.Round(kv.Value, 1))); }
    return sb.Append("}}").ToString();
  }
  // utilisation par processus, comme le Gestionnaire des tâches : le moteur qu'il charge le plus
  static Dictionary<int, double> GpuByPid() {
    var r = new Dictionary<int, double>();
    if (!GpuSample()) return r;
    var per = new Dictionary<string, double>(); // « pid_123_luid_…_eng_N_… » réduit au processus et au moteur
    foreach (var kv in gpuEngVals) {
      int li = kv.Key.IndexOf("_luid_", StringComparison.OrdinalIgnoreCase);
      if (!kv.Key.StartsWith("pid_", StringComparison.OrdinalIgnoreCase) || li < 0) continue;
      int pid; if (!int.TryParse(kv.Key.Substring(4, li - 4), out pid)) continue;
      double x; per.TryGetValue(kv.Key, out x); per[kv.Key] = x + kv.Value;
      r.TryGetValue(pid, out x); r[pid] = Math.Max(x, per[kv.Key]);
    }
    return r;
  }

  // ================= Everything (recherche de fichiers de voidtools) =================
  // Requête IPC v2 d'Everything 1.4 (WM_COPYDATA) ; la réponse arrive sur une fenêtre de messages créée dans son propre fil.
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr FindWindow(string cls, string name);
  static IntPtr evWin = IntPtr.Zero;
  static Thread evThread;
  static WndProcD evProc;
  static uint evId, evSeq;
  static byte[] evReply;
  static readonly AutoResetEvent evGot = new AutoResetEvent(false);
  static readonly Dictionary<uint, string> evExe = new Dictionary<uint, string>();

  static IntPtr EverythingProc(IntPtr h, uint m, IntPtr w, IntPtr l) {
    if (m == 0x004A) { // WM_COPYDATA : réponse d'Everything (une ancienne réponse arrivée trop tard est ignorée)
      var cd = (COPYDATA)Marshal.PtrToStructure(l, typeof(COPYDATA));
      if ((uint)cd.dwData.ToInt64() == evId && cd.cb > 0) { var b = new byte[cd.cb]; Marshal.Copy(cd.data, b, 0, cd.cb); evReply = b; evGot.Set(); }
      return new IntPtr(1);
    }
    return DefWindowProc(h, m, w, l);
  }
  static string EvStr(byte[] b, ref int p) {
    int n = BitConverter.ToInt32(b, p); p += 4;
    string s = Encoding.Unicode.GetString(b, p, n * 2); p += (n + 1) * 2;
    return s;
  }
  // null : Everything n'est pas lancé. Sinon {"exe","total","items":[{"name","path","folder","size","date"}]}
  // (date : millisecondes depuis 1970 ; size : -1 si inconnue). recent : plus récents d'abord, sinon par nom.
  public static string Everything(string q, bool recent, int max) {
    IntPtr ev = FindWindow("EVERYTHING_TASKBAR_NOTIFICATION", null);
    if (ev == IntPtr.Zero) ev = FindWindow("EVERYTHING_TASKBAR_NOTIFICATION_(1.5a)", null);
    if (ev == IntPtr.Zero) return "null";
    if (evThread == null) {
      var ready = new ManualResetEvent(false);
      evThread = new Thread(() => {
        evProc = EverythingProc;
        var wc = new WNDCLASSEX(); wc.cbSize = (uint)Marshal.SizeOf(typeof(WNDCLASSEX)); wc.proc = evProc; wc.cls = "AyEverythingReply"; wc.hInst = GetModuleHandle(null);
        RegisterClassEx(ref wc);
        evWin = CreateWindowEx(0, "AyEverythingReply", "", 0, 0, 0, 0, 0, new IntPtr(-3), IntPtr.Zero, wc.hInst, IntPtr.Zero); // HWND_MESSAGE
        ready.Set();
        MSG msg;
        while (GetMessage(out msg, IntPtr.Zero, 0, 0) > 0) DispatchMessage(ref msg);
      });
      evThread.IsBackground = true;
      evThread.Start();
      ready.WaitOne(3000);
    }
    if (evWin == IntPtr.Zero) throw new Exception("fenêtre de réponse impossible");
    uint pid; GetWindowThreadProcessId(ev, out pid);
    string exe;
    if (!evExe.TryGetValue(pid, out exe)) { exe = ProcPath(pid); evExe[pid] = exe; }
    evId = 0x41790000 | (++evSeq & 0xFFFF);
    var text = Encoding.Unicode.GetBytes((q ?? "") + "\0");
    // EVERYTHING_IPC_QUERY2 : fenêtre de réponse, identifiant, options, début, nombre, champs (nom, dossier, taille, date), tri
    var head = new uint[] { (uint)evWin.ToInt64(), evId, 0, 0, (uint)Math.Max(1, max), 0x1 | 0x2 | 0x10 | 0x40, recent ? 14u : 1u };
    var buf = new byte[28 + text.Length];
    Buffer.BlockCopy(head, 0, buf, 0, 28); Buffer.BlockCopy(text, 0, buf, 28, text.Length);
    var data = GCHandle.Alloc(buf, GCHandleType.Pinned);
    var cd = new COPYDATA(); cd.dwData = new IntPtr(18); cd.cb = buf.Length; cd.data = data.AddrOfPinnedObject(); // COPYDATA_QUERY2W
    IntPtr pcd = Marshal.AllocHGlobal(Marshal.SizeOf(typeof(COPYDATA)));
    evReply = null; evGot.Reset();
    try {
      Marshal.StructureToPtr(cd, pcd, false);
      IntPtr res;
      if (SendMessageTimeout(ev, 0x004A, evWin, pcd, 0x0002, 1500, out res) == IntPtr.Zero || res == IntPtr.Zero) throw new Exception("Everything ne répond pas");
    } finally { Marshal.FreeHGlobal(pcd); data.Free(); }
    if (!evGot.WaitOne(2000) || evReply == null) throw new Exception("Everything ne répond pas");
    var b = evReply;
    uint total = BitConverter.ToUInt32(b, 0), num = BitConverter.ToUInt32(b, 4), flags = BitConverter.ToUInt32(b, 12);
    var sb = new StringBuilder("{\"exe\":").Append(J(exe)).Append(",\"total\":").Append(total).Append(",\"items\":[");
    for (int i = 0; i < num; i++) {
      bool folder = (BitConverter.ToUInt32(b, 20 + i * 8) & 1) != 0;
      int p = (int)BitConverter.ToUInt32(b, 24 + i * 8);
      string name = "", dir = ""; long size = -1, date = 0;
      if ((flags & 0x1) != 0) name = EvStr(b, ref p);
      if ((flags & 0x2) != 0) dir = EvStr(b, ref p);
      if ((flags & 0x10) != 0) { size = BitConverter.ToInt64(b, p); p += 8; }
      if ((flags & 0x40) != 0) { long ft = BitConverter.ToInt64(b, p); p += 8; if (ft > 116444736000000000) date = (ft - 116444736000000000) / 10000; }
      if (i > 0) sb.Append(',');
      sb.Append("{\"name\":").Append(J(name)).Append(",\"path\":").Append(J(dir == "" ? name : dir.TrimEnd('\\') + "\\" + name))
        .Append(",\"folder\":").Append(folder ? "true" : "false").Append(",\"size\":").Append(folder ? -1 : size).Append(",\"date\":").Append(date).Append('}');
    }
    return sb.Append("]}").ToString();
  }
}
"@

Add-Type -TypeDefinition $src -Language CSharp -ReferencedAssemblies System.Drawing, System.Management, UIAutomationClient, UIAutomationTypes

# ================= Média en cours (WinRT, contrôles de lecture de Windows) =================
$script:mediaOk = $false
try {
  Add-Type -AssemblyName System.Runtime.WindowsRuntime
  $null = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType = WindowsRuntime]
  $null = [Windows.Storage.Streams.IRandomAccessStreamWithContentType, Windows.Storage.Streams, ContentType = WindowsRuntime]
  $script:asTaskGen = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' })[0]
  $script:mediaOk = $true
} catch { }
# répétition (MediaCmd 'repeat') : à part, pour ne jamais priver le reste du média
try { $null = [Windows.Media.MediaPlaybackAutoRepeatMode, Windows.Media, ContentType = WindowsRuntime] } catch { }
function Await($op, [Type]$t, [int]$ms = 2500) {
  $task = $script:asTaskGen.MakeGenericMethod($t).Invoke($null, @($op))
  if (-not $task.Wait($ms)) { throw 'timeout' }
  $task.Result
}
function AsTask($op, [Type]$t) { $script:asTaskGen.MakeGenericMethod($t).Invoke($null, @($op)) }
$script:mgr = $null
$script:arts = @{}
function MediaMgr {
  if (-not $script:mediaOk) { return $null }
  if ($null -eq $script:mgr) { $script:mgr = Await ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]) }
  return $script:mgr
}
# Sessions de lecture avec un identifiant stable : AUMID, suivi de « #2 », « #3 »… si l'app en a plusieurs (onglets)
function MediaSessions {
  $m = MediaMgr
  if ($null -eq $m) { return @() }
  $seen = @{}
  foreach ($s in $m.GetSessions()) {
    $app = [string]$s.SourceAppUserModelId
    $seen[$app] = 1 + [int]$seen[$app]
    [pscustomobject]@{ id = $(if ($seen[$app] -gt 1) { "$app#$($seen[$app])" } else { $app }); s = $s }
  }
}
function MediaArt($id, $key, $p) {
  $old = $script:arts[$id]
  if ($old -and $old[0] -eq $key) { return $old[1] }
  $art = ''
  if ($p.Thumbnail) {
    try {
      $st = Await ($p.Thumbnail.OpenReadAsync()) ([Windows.Storage.Streams.IRandomAccessStreamWithContentType])
      $net = [System.IO.WindowsRuntimeStreamExtensions]::AsStreamForRead($st)
      $ms = New-Object System.IO.MemoryStream; $net.CopyTo($ms)
      $mime = if ($st.ContentType) { $st.ContentType } else { 'image/png' }
      $art = "data:$mime;base64," + [Convert]::ToBase64String($ms.ToArray())
      $net.Dispose()
    } catch { }
  }
  $script:arts[$id] = @($key, $art)
  return $art
}
function MediaGet {
  $m = MediaMgr
  if ($null -eq $m) { return 'null' }
  $cur = $m.GetCurrentSession()
  $curId = ''
  $list = New-Object System.Collections.ArrayList
  foreach ($x in @(MediaSessions)) {
    try {
      $s = $x.s
      $p = Await ($s.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties])
      $info = $s.GetPlaybackInfo()
      $tl = $s.GetTimelineProperties()
      $app = [string]$s.SourceAppUserModelId
      if ($cur -and -not $curId -and $app -eq [string]$cur.SourceAppUserModelId -and [object]::ReferenceEquals($s, $cur)) { $curId = $x.id }
      $null = $list.Add([ordered]@{
        id = $x.id; app = $app; exe = [AySys]::AppExe($app); title = [string]$p.Title; artist = [string]$p.Artist; album = [string]$p.AlbumTitle
        playing = ([string]$info.PlaybackStatus -eq 'Playing'); canNext = [bool]$info.Controls.IsNextEnabled; canPrev = [bool]$info.Controls.IsPreviousEnabled; canSeek = [bool]$info.Controls.IsPlaybackPositionEnabled
        pos = [math]::Round($tl.Position.TotalSeconds, 1); dur = [math]::Round($tl.EndTime.TotalSeconds, 1); at = [math]::Round(($tl.LastUpdatedTime.ToUnixTimeMilliseconds()), 0)
        art = MediaArt $x.id "$($p.Title)|$($p.Artist)" $p
        canShuffle = [bool]$info.Controls.IsShuffleEnabled; shuffle = $info.IsShuffleActive
        canRepeat = [bool]$info.Controls.IsRepeatEnabled; repeat = $(if ($null -ne $info.AutoRepeatMode) { ([string]$info.AutoRepeatMode).ToLower() } else { '' })
      })
    } catch { }
  }
  # même session vue par deux objets différents : on retombe sur la première de la même app
  if ($cur -and -not $curId) { foreach ($o in $list) { if ($o.app -eq [string]$cur.SourceAppUserModelId) { $curId = $o.id; break } } }
  foreach ($k in @($script:arts.Keys)) { if (-not ($list | Where-Object { $_.id -eq $k })) { $script:arts.Remove($k) } }
  return (ConvertTo-Json -InputObject ([ordered]@{ current = $curId; sessions = @($list) }) -Compress -Depth 4)
}
# seek : position voulue en secondes (pas de 100 ns pour Windows) ; val : aléatoire ('1' / '0') ou répétition ('none', 'track', 'list')
function MediaCmd($c, $id, [double]$pos, [string]$val) {
  $s = $null
  if ($id) { foreach ($x in @(MediaSessions)) { if ($x.id -eq $id) { $s = $x.s; break } } }
  else { $m = MediaMgr; if ($m) { $s = $m.GetCurrentSession() } }
  if ($null -eq $s) { return }
  switch ($c) {
    'toggle' { $null = Await ($s.TryTogglePlayPauseAsync()) ([bool]) }
    'next'   { $null = Await ($s.TrySkipNextAsync()) ([bool]) }
    'prev'   { $null = Await ($s.TrySkipPreviousAsync()) ([bool]) }
    'seek'   { $null = Await ($s.TryChangePlaybackPositionAsync([long]([math]::Max(0, $pos) * 1e7))) ([bool]) }
    'shuffle' { $null = Await ($s.TryChangeShuffleActiveAsync($val -eq '1')) ([bool]) }
    'repeat'  {
      $mode = switch ($val) { 'track' { 'Track' } 'list' { 'List' } default { 'None' } }
      $null = Await ($s.TryChangeAutoRepeatModeAsync([Windows.Media.MediaPlaybackAutoRepeatMode]$mode)) ([bool])
    }
  }
}

# ================= Bluetooth (WinRT) : appareils appairés, recherche, appairage =================
# Même contrat que l'hôte natif (native/host.cs). Ici la recherche relance des FindAllAsync en arrière-plan
# (pas d'événements WinRT dans cette boucle) ; chaque appel renvoie ce qui a été trouvé jusque-là.
$script:btOk = $false
try {
  $null = [Windows.Devices.Enumeration.DeviceInformation, Windows.Devices.Enumeration, ContentType = WindowsRuntime]
  $null = [Windows.Devices.Enumeration.DeviceInformationCollection, Windows.Devices.Enumeration, ContentType = WindowsRuntime]
  $null = [Windows.Devices.Bluetooth.BluetoothDevice, Windows.Devices.Bluetooth, ContentType = WindowsRuntime]
  $null = [Windows.Devices.Bluetooth.BluetoothLEDevice, Windows.Devices.Bluetooth, ContentType = WindowsRuntime]
  $null = [Windows.Devices.Radios.Radio, Windows.System.Devices, ContentType = WindowsRuntime]
  $script:btOk = $null -ne $script:asTaskGen
} catch { }
$script:btProps = [string[]]@('System.Devices.Aep.IsConnected', 'System.Devices.Aep.ContainerId', 'System.Devices.Aep.Bluetooth.Cod.Major', 'System.Devices.Aep.Bluetooth.Cod.Minor',
  'System.Devices.Aep.Bluetooth.Le.Appearance.Category', 'System.Devices.Aep.Bluetooth.Le.Appearance.Subcategory', 'System.Devices.Aep.Bluetooth.Le.IsConnectable')
$script:btBattery = '{104EA319-6EE2-4701-BD47-8DDBF425BBE5} 2'
$script:scanTasks = $null
$script:scanFound = @{}
$script:pair = $null
function BtNum($d, $k) { $v = $d.Properties[$k]; if ($null -eq $v) { -1 } else { [int]$v } }
function BtDev($d) {
  [ordered]@{ id = $d.Id; name = $d.Name; le = $d.Id.StartsWith('BluetoothLE#'); major = BtNum $d 'System.Devices.Aep.Bluetooth.Cod.Major'; minor = BtNum $d 'System.Devices.Aep.Bluetooth.Cod.Minor'
    cat = BtNum $d 'System.Devices.Aep.Bluetooth.Le.Appearance.Category'; sub = BtNum $d 'System.Devices.Aep.Bluetooth.Le.Appearance.Subcategory'; connectable = BtNum $d 'System.Devices.Aep.Bluetooth.Le.IsConnectable' }
}
function BtFind($sel) { Await ([Windows.Devices.Enumeration.DeviceInformation]::FindAllAsync($sel, $script:btProps)) ([Windows.Devices.Enumeration.DeviceInformationCollection]) 5000 }
function BtById($id) {
  Await ([Windows.Devices.Enumeration.DeviceInformation]::CreateFromIdAsync($id, $script:btProps, [Windows.Devices.Enumeration.DeviceInformationKind]::AssociationEndpoint)) ([Windows.Devices.Enumeration.DeviceInformation])
}
function BtRadioObj {
  $rs = Await ([Windows.Devices.Radios.Radio]::GetRadiosAsync()) ([System.Collections.Generic.IReadOnlyList[Windows.Devices.Radios.Radio]])
  foreach ($r in $rs) { if ([string]$r.Kind -eq 'Bluetooth') { return $r } }
  return $null
}
# Batterie : propriété posée par Windows sur un des nœuds du conteneur (casques mains libres surtout)
function BtBattery($cont) {
  try {
    $l = Await ([Windows.Devices.Enumeration.DeviceInformation]::FindAllAsync("System.Devices.ContainerId:=`"{$cont}`"", [string[]]@($script:btBattery), [Windows.Devices.Enumeration.DeviceInformationKind]::Device)) ([Windows.Devices.Enumeration.DeviceInformationCollection])
    foreach ($d in $l) { $v = $d.Properties[$script:btBattery]; if ($null -ne $v) { return [int]$v } }
  } catch { }
  return -1
}
function BtGet {
  if (-not $script:btOk) { return 'null' }
  # sans service de gestion des radios (certaines éditions de Windows), le Bluetooth ne se pilote pas : « absent »
  $r = $null
  try { $r = BtRadioObj } catch { }
  $audio = [AySys]::BtAudioContainers()
  $byCont = @{}
  $list = New-Object System.Collections.ArrayList
  foreach ($sel in @([Windows.Devices.Bluetooth.BluetoothDevice]::GetDeviceSelectorFromPairingState($true), [Windows.Devices.Bluetooth.BluetoothLEDevice]::GetDeviceSelectorFromPairingState($true))) {
    foreach ($d in (BtFind $sel)) {
      $cont = [string]$d.Properties['System.Devices.Aep.ContainerId']
      $on = $true -eq $d.Properties['System.Devices.Aep.IsConnected']
      # appareil double (classique + LE) : une seule ligne, connectée si l'une l'est
      if ($cont -and $byCont.ContainsKey($cont)) { if ($on) { $byCont[$cont].connected = $true }; continue }
      $o = BtDev $d
      $o.connected = $on; $o.container = $cont; $o.canConnect = [bool]($cont -and $audio.Contains($cont)); $o.battery = -1
      if ($cont) { $byCont[$cont] = $o }
      $null = $list.Add($o)
    }
  }
  foreach ($o in $list) { if ($o.connected -and $o.container) { $o.battery = BtBattery $o.container } }
  return (ConvertTo-Json -InputObject ([ordered]@{ radio = $(if ($r) { [string]$r.State } else { 'absent' }); devices = @($list) }) -Compress -Depth 4)
}
function BtRadio([bool]$on) {
  $null = Await ([Windows.Devices.Radios.Radio]::RequestAccessAsync()) ([Windows.Devices.Radios.RadioAccessStatus])
  $r = BtRadioObj
  if ($null -eq $r) { throw 'Pas de Bluetooth sur ce PC' }
  $st = Await ($r.SetStateAsync($(if ($on) { 'On' } else { 'Off' }))) ([Windows.Devices.Radios.RadioAccessStatus]) 8000
  return '"' + [string]$st + '"'
}
function BtScan([bool]$on) {
  if (-not $on) { $script:scanTasks = $null; $script:scanFound = @{}; $script:pair = $null; return 'null' }
  if (-not $script:btOk) { throw 'Bluetooth indisponible' }
  if ($null -eq $script:scanTasks) { $script:scanTasks = @($null, $null) }
  $sels = @([Windows.Devices.Bluetooth.BluetoothDevice]::GetDeviceSelectorFromPairingState($false), [Windows.Devices.Bluetooth.BluetoothLEDevice]::GetDeviceSelectorFromPairingState($false))
  for ($i = 0; $i -lt 2; $i++) {
    $t = $script:scanTasks[$i]
    if ($t -and $t.IsCompleted) {
      if ([string]$t.Status -eq 'RanToCompletion') { foreach ($d in $t.Result) { $script:scanFound[$d.Id] = $d } }
      $t = $null
    }
    if ($null -eq $t) { $t = AsTask ([Windows.Devices.Enumeration.DeviceInformation]::FindAllAsync($sels[$i], $script:btProps)) ([Windows.Devices.Enumeration.DeviceInformationCollection]) }
    $script:scanTasks[$i] = $t
  }
  $pair = $null
  if ($script:pair) {
    $t = $script:pair.task
    $st = if (-not $t.IsCompleted) { 'pending' } elseif ([string]$t.Status -ne 'RanToCompletion') { 'Failed' } else { [string]$t.Result.Status }
    $pair = [ordered]@{ id = $script:pair.id; status = $st }
  }
  $devs = @($script:scanFound.Values | Where-Object { -not $_.Pairing.IsPaired } | ForEach-Object { BtDev $_ })
  return (ConvertTo-Json -InputObject ([ordered]@{ scanning = $true; devices = $devs; pair = $pair }) -Compress -Depth 4)
}
function BtPair($id) {
  if ($script:pair -and -not $script:pair.task.IsCompleted) { throw 'Un appairage est en cours' }
  $d = $script:scanFound[$id]
  if ($null -eq $d) { $d = BtById $id }
  $script:pair = @{ id = $id; task = (AsTask ($d.Pairing.PairAsync()) ([Windows.Devices.Enumeration.DevicePairingResult])) }
}
function BtForget($id) {
  $d = BtById $id
  $r = Await ($d.Pairing.UnpairAsync()) ([Windows.Devices.Enumeration.DeviceUnpairingResult]) 15000
  return '"' + [string]$r.Status + '"'
}
function BtConnect($id, [bool]$on) {
  $d = BtById $id
  [AySys]::BtAudioConnect([string]$d.Properties['System.Devices.Aep.ContainerId'], $on)
}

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
  if ($null -eq $line) { break }
  if ($line.Trim() -eq '') { continue }
  $req = $null
  try {
    $req = $line | ConvertFrom-Json
    $a = $req.args
    $res = 'null'
    switch ($req.cmd) {
      'audio'        { $res = [AySys]::AudioBrief() }
      'audio-full'   { $res = [AySys]::AudioFull() }
      'audio-peaks'  { $res = [AySys]::AudioPeaks() }
      'audio-out'    { [AySys]::SetEndpoint(0, [double]$a.vol, [int]$a.mute) }
      'audio-mic'    { [AySys]::SetEndpoint(1, [double]$a.vol, [int]$a.mute) }
      'audio-app'    { [AySys]::SetApp([string]$a.key, [double]$a.vol, [int]$a.mute) }
      'audio-device' { [AySys]::SetDefaultDevice([string]$a.id) }
      'kbd'          { $res = [AySys]::Keyboard([uint32]$a.excludePid) }
      'kbd-set'      { [AySys]::SetKeyboard([uint32]$a.excludePid, [long]$a.hkl) }
      'net'          { $res = [AySys]::Net() }
      'gpu'          { $res = [AySys]::Gpu() }
      'everything'   { $res = [AySys]::Everything([string]$a.q, [bool]$a.recent, [int]$a.max) }
      'brightness'   { $res = [AySys]::Brightness() }
      'recycle'      { $res = [AySys]::Recycle() }
      'top-procs'    { $res = [AySys]::TopProcs([string]$a.by) }
      'startup'      { $res = [AySys]::Startup([string[]]@($a.svcs)) }
      'startup-set'  { $res = [AySys]::StartupSet([string]$a.id, [bool]$a.on, [string]$a.mode) }
      'recycle-empty' { [AySys]::RecycleEmpty() }
      'brightness-set' { [AySys]::SetBrightness([string]$a.id, [int]$a.value) }
      'tray-start'   { $res = [AySys]::TrayStart() }
      'tray'         { $res = [AySys]::TrayList() }
      'tray-click'   { $res = [AySys]::TrayClick([string]$a.key, [string]$a.button, [int]$a.x, [int]$a.y) }
      'tray-menu'    { $res = [AySys]::TrayMenu([uint32]$a.pid, [uint32]$a.excludePid) }
      'media'        { $res = MediaGet }
      'media-cmd'    { MediaCmd ([string]$a.cmd) ([string]$a.id) ([double]$a.pos) ([string]$a.val) }
      'spotify-play' { $res = [AySys]::SpotifyPlay([long]$a.hwnd, [string[]]@($a.names)) }
      'media-preview' { $res = [AySys]::MediaPreview([long]$a.hwnd, [int]$a.x, [int]$a.y, [int]$a.w, [int]$a.h, [int]$a.r) }
      'bt'           { $res = BtGet }
      'bt-radio'     { $res = BtRadio ([bool]$a.on) }
      'bt-scan'      { $res = BtScan ([bool]$a.on) }
      'bt-pair'      { BtPair ([string]$a.id) }
      'bt-connect'   { BtConnect ([string]$a.id) ([bool]$a.on) }
      'bt-forget'    { $res = BtForget ([string]$a.id) }
      'gc'           { [GC]::Collect(); [GC]::WaitForPendingFinalizers() }
      'ping'         { $res = '"pong"' }
      default        { throw "Commande inconnue: $($req.cmd)" }
    }
    Reply $req.id $true $res
  } catch {
    if ($req) { Reply $req.id $false $_.Exception.Message }
  }
}
