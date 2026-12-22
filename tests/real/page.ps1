# Opens a setup file on a hidden desktop, reads its first page, sets the tick box and presses Install. Prints what it saw as JSON.
#   page.ps1 -Setup file.exe -Tick 0|1|keep [-Picture page.bmp] [-Cancel]
param([string]$Setup, [string]$Tick = 'keep', [string]$Picture = '', [switch]$Cancel)
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System; using System.IO; using System.Linq; using System.Text; using System.Threading; using System.Collections.Generic; using System.Runtime.InteropServices;
public class Seen { public bool page, ticked, ended; public int code; public string title, policy, error; public string[] labels, buttons; }
public static class Hidden {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct SI { public int cb; public string r, desktop, title; public int x, y, w, h, cx, cy, fill, flags; public short show, r2; public IntPtr r3, i, o, e; }
  [StructLayout(LayoutKind.Sequential)] struct PI { public IntPtr process, thread; public int pid, tid; }
  [StructLayout(LayoutKind.Sequential)] struct RECT { public int l, t, r, b; }
  [StructLayout(LayoutKind.Sequential)] struct BI { public int size, w, h; public short planes, bits; public int comp, img, xp, yp, used, imp, pad; }
  delegate bool Each(IntPtr w, IntPtr p);
  [DllImport("user32", CharSet = CharSet.Unicode, SetLastError = true)] static extern IntPtr CreateDesktop(string n, IntPtr a, IntPtr b, int f, uint access, IntPtr s);
  [DllImport("user32", SetLastError = true)] static extern bool SetThreadDesktop(IntPtr d);
  [DllImport("user32")] static extern bool EnumDesktopWindows(IntPtr d, Each f, IntPtr p);
  [DllImport("user32")] static extern bool EnumChildWindows(IntPtr w, Each f, IntPtr p);
  [DllImport("user32", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr w, StringBuilder s, int n);
  [DllImport("user32", CharSet = CharSet.Unicode)] static extern IntPtr SendMessage(IntPtr w, int m, IntPtr a, StringBuilder s);
  [DllImport("user32", CharSet = CharSet.Unicode)] static extern IntPtr SendMessage(IntPtr w, int m, IntPtr a, IntPtr b);
  [DllImport("user32", CharSet = CharSet.Unicode)] static extern bool PostMessage(IntPtr w, int m, IntPtr a, IntPtr b);
  [DllImport("user32")] static extern bool PrintWindow(IntPtr w, IntPtr dc, int f);
  [DllImport("user32")] static extern bool GetWindowRect(IntPtr w, out RECT r);
  [DllImport("user32")] static extern bool IsWindowVisible(IntPtr w);
  [DllImport("user32")] static extern IntPtr GetDC(IntPtr w);
  [DllImport("gdi32")] static extern IntPtr CreateCompatibleDC(IntPtr dc);
  [DllImport("gdi32")] static extern IntPtr CreateCompatibleBitmap(IntPtr dc, int w, int h);
  [DllImport("gdi32")] static extern IntPtr SelectObject(IntPtr dc, IntPtr o);
  [DllImport("gdi32")] static extern int GetDIBits(IntPtr dc, IntPtr b, int s, int n, byte[] d, ref BI i, int u);
  [DllImport("kernel32", CharSet = CharSet.Unicode, SetLastError = true)] static extern bool CreateProcess(string a, StringBuilder c, IntPtr p, IntPtr t, bool i, int f, IntPtr e, string d, ref SI s, out PI o);
  [DllImport("kernel32")] static extern int WaitForSingleObject(IntPtr h, int ms);
  [DllImport("kernel32")] static extern bool GetExitCodeProcess(IntPtr h, out int c);
  [DllImport("kernel32")] static extern bool TerminateProcess(IntPtr h, int c);
  static readonly IntPtr O = IntPtr.Zero;
  static string Text(IntPtr w) { int n = (int)SendMessage(w, 14, O, O); var s = new StringBuilder(n + 1); SendMessage(w, 13, (IntPtr)(n + 1), s); return s.ToString(); }
  static string Class(IntPtr w) { var s = new StringBuilder(99); GetClassName(w, s, 99); return s.ToString(); }
  static List<IntPtr> Kids(IntPtr t) { var l = new List<IntPtr>(); EnumChildWindows(t, (w, p) => { if (IsWindowVisible(w)) l.Add(w); return true; }, O); return l; }
  static void Save(IntPtr w, string file) {
    RECT r; GetWindowRect(w, out r); int x = r.r - r.l, y = r.b - r.t; IntPtr screen = GetDC(O), dc = CreateCompatibleDC(screen), bmp = CreateCompatibleBitmap(screen, x, y);
    SelectObject(dc, bmp); PrintWindow(w, dc, 2);
    var i = new BI { size = 40, w = x, h = y, planes = 1, bits = 32 }; var d = new byte[x * y * 4]; GetDIBits(dc, bmp, 0, y, d, ref i, 0);
    using (var f = new BinaryWriter(File.Create(file))) { f.Write((short)0x4D42); f.Write(54 + d.Length); f.Write(0); f.Write(54); f.Write(40); f.Write(x); f.Write(y); f.Write((short)1); f.Write((short)32); f.Write(0); f.Write(d.Length); f.Write(0L); f.Write(0L); f.Write(d); }
  }
  public static Seen Run(string exe, string tick, string picture, bool cancel) {   // only a thread that never had a window can move to another desktop
    var seen = new Seen(); var t = new Thread(() => { try { Go(seen, exe, tick, picture, cancel); } catch (Exception e) { seen.error = e.Message; } }); t.Start(); t.Join(); return seen;
  }
  static void Go(Seen seen, string exe, string tick, string picture, bool cancel) {
    string name = "lodestar-setup-test-" + Environment.ProcessId; IntPtr desk = CreateDesktop(name, O, O, 0, 0x10000000, O);
    if (desk == O || !SetThreadDesktop(desk)) throw new Exception("no hidden desktop: " + Marshal.GetLastWin32Error());
    var s = new SI { desktop = name }; s.cb = Marshal.SizeOf(typeof(SI)); PI p;
    if (!CreateProcess(exe, new StringBuilder("\"" + exe + "\""), O, O, false, 0, O, null, ref s, out p)) throw new Exception("did not start: " + Marshal.GetLastWin32Error());
    for (var end = DateTime.Now.AddSeconds(30); DateTime.Now < end && !seen.page && WaitForSingleObject(p.process, 100) != 0;) {
      var tops = new List<IntPtr>(); EnumDesktopWindows(desk, (w, x) => { if (Class(w) == "#32770" && IsWindowVisible(w)) tops.Add(w); return true; }, O);
      foreach (var top in tops) {
        Func<string, string, IntPtr> find = (c, has) => Kids(top).FirstOrDefault(w => Class(w) == c && Text(w).Replace("&", "").Contains(has));
        IntPtr box = find("Button", "Look things up"); if (box == O) continue;
        Thread.Sleep(400);
        var kids = Kids(top); IntPtr press = find("Button", cancel ? "Cancel" : "Install");
        seen.page = true; seen.title = Text(top); seen.policy = Text(find("Edit", "")); seen.ticked = (int)SendMessage(box, 0xF0, O, O) == 1;
        seen.labels = kids.Where(w => Class(w) == "Static").Select(Text).Where(x => x != "").ToArray(); seen.buttons = kids.Where(w => Class(w) == "Button").Select(Text).ToArray();
        if (picture != "") Save(top, picture);
        if (tick != "keep" && seen.ticked != (tick == "1")) SendMessage(box, 0xF5, O, O);
        if (press == O) throw new Exception("no button to press");
        PostMessage(press, 0xF5, O, O); break;
      }
    }
    seen.ended = WaitForSingleObject(p.process, seen.page ? 60000 : 0) == 0; if (!seen.ended) TerminateProcess(p.process, 9);
    WaitForSingleObject(p.process, 5000); GetExitCodeProcess(p.process, out seen.code);
  }
}
'@
$seen = [Hidden]::Run($Setup, $Tick, $Picture, [bool]$Cancel)
if ($seen.error) { throw $seen.error }
$seen | ConvertTo-Json -Compress
