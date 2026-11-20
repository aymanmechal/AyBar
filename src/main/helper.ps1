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
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] static extern IntPtr MonitorFromWindow(IntPtr h, uint flags);
  [DllImport("user32.dll")] static extern bool GetMonitorInfo(IntPtr m, ref MONITORINFO mi);
  [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr h, int attr, out int val, int size);
  [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(uint access, bool inherit, uint pid);
  [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool QueryFullProcessImageName(IntPtr h, int flags, StringBuilder s, ref int size);

  // ---------- Barre des tâches ----------
  public static int GetTaskbarState() {
    var d = new APPBARDATA(); d.cbSize = Marshal.SizeOf(d);
    return (int)SHAppBarMessage(4, ref d).ToUInt32(); // ABM_GETSTATE
  }
  public static void SetTaskbarState(int state) {
    var d = new APPBARDATA(); d.cbSize = Marshal.SizeOf(d);
    d.hWnd = FindWindow("Shell_TrayWnd", null);
    d.lParam = (IntPtr)state;
    SHAppBarMessage(10, ref d); // ABM_SETSTATE
  }
  public static void ShowTaskbars(bool show) {
    int cmd = show ? 5 : 0;
    IntPtr main = FindWindow("Shell_TrayWnd", null);
    if (main != IntPtr.Zero) ShowWindow(main, cmd);
    IntPtr h = IntPtr.Zero;
    while ((h = FindWindowEx(IntPtr.Zero, h, "Shell_SecondaryTrayWnd", null)) != IntPtr.Zero) ShowWindow(h, cmd);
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
  public static string ListWindows(uint excludePid) {
    var items = new List<string>();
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
      items.Add("{\"hwnd\":" + h.ToInt64() + ",\"pid\":" + pid + ",\"title\":\"" + Esc(t.ToString()) +
                "\",\"cls\":\"" + Esc(cls) + "\",\"path\":\"" + Esc(ProcPath(pid)) +
                "\",\"active\":" + (h == fg ? "true" : "false") + ",\"minimized\":" + (IsIconic(h) ? "true" : "false") + "}");
      return true;
    }, IntPtr.Zero);
    return "[" + string.Join(",", items) + "]";
  }
  public static void Focus(long hwnd, bool toggle) {
    IntPtr h = (IntPtr)hwnd;
    if (toggle && GetForegroundWindow() == h && !IsIconic(h)) { ShowWindow(h, 6); return; } // SW_MINIMIZE
    if (IsIconic(h)) ShowWindow(h, 9); // SW_RESTORE
    keybd_event(0x12, 0, 0, UIntPtr.Zero); keybd_event(0x12, 0, 2, UIntPtr.Zero); // astuce ALT pour SetForegroundWindow
    SetForegroundWindow(h);
  }
  // Vrai si la fenêtre au premier plan couvre tout son écran (vidéo, jeu...)
  public static string ForegroundFullscreen(uint excludePid) {
    IntPtr h = GetForegroundWindow();
    if (h == IntPtr.Zero) return "";
    uint pid; GetWindowThreadProcessId(h, out pid);
    if (pid == excludePid) return "";
    if (IsZoomed(h)) return ""; // fenêtre maximisée ≠ plein écran
    var c = new StringBuilder(256); GetClassName(h, c, 256);
    string cls = c.ToString();
    if (cls == "Progman" || cls == "WorkerW" || cls == "Shell_TrayWnd" || cls == "Windows.UI.Core.CoreWindow") return "";
    RECT r; if (!GetWindowRect(h, out r)) return "";
    var mi = new MONITORINFO(); mi.cbSize = Marshal.SizeOf(mi);
    if (!GetMonitorInfo(MonitorFromWindow(h, 2), ref mi)) return "";
    if ((mi.dwFlags & 1) == 0) return ""; // seulement l'écran principal (celui du dock)
    bool full = r.L <= mi.rcMonitor.L && r.T <= mi.rcMonitor.T && r.R >= mi.rcMonitor.R && r.B >= mi.rcMonitor.B;
    if (!full) return "";
    var t = new StringBuilder(256); GetWindowText(h, t, 256);
    return cls + " | " + t.ToString();
  }
  public static void Minimize(long hwnd) { ShowWindow((IntPtr)hwnd, 6); }
  public static void Close(long hwnd) { PostMessage((IntPtr)hwnd, 0x0010, IntPtr.Zero, IntPtr.Zero); }

  // ---------- Clavier ----------
  public static void Key(byte vk) { keybd_event(vk, 0, 0, UIntPtr.Zero); keybd_event(vk, 0, 2, UIntPtr.Zero); }
  public static void Combo(byte a, byte b) {
    keybd_event(a, 0, 0, UIntPtr.Zero); keybd_event(b, 0, 0, UIntPtr.Zero);
    keybd_event(b, 0, 2, UIntPtr.Zero); keybd_event(a, 0, 2, UIntPtr.Zero);
  }
}
"@

Add-Type -TypeDefinition $src -Language CSharp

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
      'taskbar-get'  { $res = [string][AyNative]::GetTaskbarState() }
      'taskbar-set'  { [AyNative]::SetTaskbarState([int]$a.state) }
      'taskbar-show' { [AyNative]::ShowTaskbars([bool]$a.show) }
      'windows'      { $res = [AyNative]::ListWindows([uint32]$a.excludePid) }
      'fullscreen'   { $res = '"' + ([AyNative]::ForegroundFullscreen([uint32]$a.excludePid) -replace '\\', '\\' -replace '"', '\"') + '"' }
      'focus'        { [AyNative]::Focus([long]$a.hwnd, [bool]$a.toggle) }
      'minimize'     { [AyNative]::Minimize([long]$a.hwnd) }
      'close'        { [AyNative]::Close([long]$a.hwnd) }
      'key'          { [AyNative]::Key([byte]$a.vk) }
      'combo'        { [AyNative]::Combo([byte]$a.a, [byte]$a.b) }
      'ping'         { $res = '"pong"' }
      default        { throw "Commande inconnue: $($req.cmd)" }
    }
    Reply $req.id $true $res
  } catch {
    $id = if ($req -and $req.id) { $req.id } else { 0 }
    Reply $id $false "$_"
  }
}
