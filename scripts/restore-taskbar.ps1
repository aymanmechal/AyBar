# Restaure la barre des tâches Windows si AyBar a été tué brutalement.
$src = @"
using System; using System.Runtime.InteropServices;
public static class TB {
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L, T, R, B; }
  [StructLayout(LayoutKind.Sequential)] public struct APPBARDATA { public int cbSize; public IntPtr hWnd; public uint m; public uint e; public RECT rc; public IntPtr lParam; }
  [DllImport("shell32.dll")] static extern UIntPtr SHAppBarMessage(uint msg, ref APPBARDATA d);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr FindWindow(string c, string w);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr FindWindowEx(IntPtr p, IntPtr a, string c, string w);
  [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h, int cmd);
  public static void Restore(int state) {
    var d = new APPBARDATA(); d.cbSize = Marshal.SizeOf(d); d.hWnd = FindWindow("Shell_TrayWnd", null); d.lParam = (IntPtr)state;
    if (state >= 0) SHAppBarMessage(10, ref d); // état inconnu : le réglage « masquer automatiquement » de l'utilisateur reste tel quel
    ShowWindow(d.hWnd, 5);
    IntPtr h = IntPtr.Zero;
    while ((h = FindWindowEx(IntPtr.Zero, h, "Shell_SecondaryTrayWnd", null)) != IntPtr.Zero) ShowWindow(h, 5);
  }
}
"@
Add-Type -TypeDefinition $src
$state = -1   # pas de fichier : AyBar n'a pas touché au réglage (ou l'a déjà rendu)
$file = Join-Path $env:APPDATA 'aybar\taskbar-original.json'
if (Test-Path $file) { $state = (Get-Content $file | ConvertFrom-Json).state; Remove-Item $file }
[TB]::Restore([int]$state)
Write-Host "Barre des tâches restaurée$(if ($state -ge 0) { " (état $state)" })."
