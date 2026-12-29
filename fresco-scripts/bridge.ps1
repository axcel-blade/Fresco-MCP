<#
  Windows helper for Fresco-MCP. Fresco has no scripting API, so this process works its window through
  Windows UI Automation, and sends pen, mouse and keyboard input only while Fresco is in front.

  Protocol: one JSON request per line on stdin, one JSON reply per line on stdout.
    {"id":1,"op":"snapshot","args":{}}  ->  {"id":1,"ok":true,"data":{...}}
  The operations are the functions named Op-*. None of them runs code sent by the client.
#>
$ErrorActionPreference = 'Stop'
$utf8 = New-Object System.Text.UTF8Encoding($false)
$stdin = New-Object System.IO.StreamReader([Console]::OpenStandardInput(), $utf8)
$stdout = New-Object System.IO.StreamWriter([Console]::OpenStandardOutput(), $utf8)
$stdout.AutoFlush = $true

Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes, System.Drawing
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using System.Threading;

public static class FrescoNative {
  [StructLayout(LayoutKind.Sequential)] public struct POINT { public int X, Y; }
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
  [StructLayout(LayoutKind.Sequential)] struct MOUSEINPUT { public int dx, dy; public uint mouseData, dwFlags, time; public IntPtr dwExtraInfo; }
  [StructLayout(LayoutKind.Sequential)] struct KEYBDINPUT { public ushort wVk, wScan; public uint dwFlags, time; public IntPtr dwExtraInfo; }
  [StructLayout(LayoutKind.Explicit)] struct INPUTUNION { [FieldOffset(0)] public MOUSEINPUT mi; [FieldOffset(0)] public KEYBDINPUT ki; }
  [StructLayout(LayoutKind.Sequential)] struct INPUT { public uint type; public INPUTUNION u; }
  [StructLayout(LayoutKind.Sequential)] struct POINTER_INFO {
    public uint pointerType, pointerId, frameId, pointerFlags; public IntPtr sourceDevice, hwndTarget;
    public POINT ptPixelLocation, ptHimetricLocation, ptPixelLocationRaw, ptHimetricLocationRaw;
    public uint dwTime, historyCount; public int inputData; public uint dwKeyStates; public ulong PerformanceCount; public uint ButtonChangeType;
  }
  [StructLayout(LayoutKind.Sequential)] struct POINTER_PEN_INFO {
    public POINTER_INFO pointerInfo; public uint penFlags, penMask, pressure, rotation; public int tiltX, tiltY;
  }
  // The native union also holds POINTER_TOUCH_INFO, which is larger than the pen structure.
  [StructLayout(LayoutKind.Explicit, Size = 152)] struct POINTER_TYPE_INFO { [FieldOffset(0)] public uint type; [FieldOffset(8)] public POINTER_PEN_INFO pen; }

  [DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr value);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h, int cmd);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] static extern IntPtr WindowFromPoint(POINT p);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern uint GetDpiForWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr h, IntPtr dc, uint flags);
  [DllImport("user32.dll")] static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] static extern bool GetCursorPos(out POINT p);
  [DllImport("user32.dll", SetLastError = true)] static extern uint SendInput(uint n, INPUT[] inputs, int size);
  [DllImport("user32.dll", SetLastError = true)] static extern IntPtr CreateSyntheticPointerDevice(uint type, uint maxCount, uint mode);
  [DllImport("user32.dll", SetLastError = true)] static extern bool InjectSyntheticPointerInput(IntPtr device, [In] POINTER_TYPE_INFO[] info, uint count);
  [DllImport("user32.dll")] static extern void DestroySyntheticPointerDevice(IntPtr device);

  delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr parent, EnumProc proc, IntPtr l);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, System.Text.StringBuilder s, int max);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);

  /// Visible child windows of one class.
  public static IntPtr[] Children(IntPtr parent, string cls) {
    var found = new System.Collections.Generic.List<IntPtr>();
    EnumChildWindows(parent, (h, l) => {
      var s = new System.Text.StringBuilder(128); GetClassName(h, s, 128);
      if (s.ToString() == cls && IsWindowVisible(h)) found.Add(h);
      return true;
    }, IntPtr.Zero);
    return found.ToArray();
  }

  public static uint Pid(IntPtr h) { uint p; GetWindowThreadProcessId(h, out p); return p; }
  public static uint PidAt(int x, int y) { return Pid(WindowFromPoint(new POINT { X = x, Y = y })); }

  [DllImport("user32.dll")] static extern IntPtr GetLastActivePopup(IntPtr h);
  [DllImport("user32.dll")] static extern IntPtr GetParent(IntPtr h);
  [DllImport("user32.dll")] static extern int GetDlgCtrlID(IntPtr h);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr SendMessageTimeout(IntPtr h, uint msg, IntPtr w, string l, uint flags, uint ms, out IntPtr result);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr SendMessageTimeout(IntPtr h, uint msg, IntPtr w, System.Text.StringBuilder l, uint flags, uint ms, out IntPtr result);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr SendMessageTimeout(IntPtr h, uint msg, IntPtr w, IntPtr l, uint flags, uint ms, out IntPtr result);
  [DllImport("user32.dll")] static extern bool PostMessage(IntPtr h, uint msg, IntPtr w, IntPtr l);

  /// Brings Fresco to the front: its open dialog if it has one, because the main window is disabled then.
  public static bool Activate(IntPtr h, uint pid) {
    if (IsIconic(h)) ShowWindow(h, 9);
    IntPtr top = GetLastActivePopup(h);
    bool moved = false;
    for (int i = 0; i < 10 && Pid(GetForegroundWindow()) != pid; i++) { 
      // Windows may refuse a background process. Sharing the input queue of the window in front allows it.
      uint ignored, front = GetWindowThreadProcessId(GetForegroundWindow(), out ignored), me = GetCurrentThreadId();
      bool attached = i > 0 && front != 0 && front != me && AttachThreadInput(me, front, true);
      try { SetForegroundWindow(top); } finally { if (attached) AttachThreadInput(me, front, false); }
      moved = true; Thread.Sleep(60);
    }
    if (moved) Thread.Sleep(250); // the first input after a switch is ignored otherwise
    return Pid(GetForegroundWindow()) == pid;
  }

  [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
  [DllImport("user32.dll")] static extern bool AttachThreadInput(uint from, uint to, bool attach);
  [DllImport("user32.dll")] static extern bool IsZoomed(IntPtr h);
  /// Returns whether the window had to change.
  public static bool Maximize(IntPtr h) { if (IsZoomed(h)) return false; ShowWindow(h, 3); return true; }

  static string ClassOf(IntPtr h) { var s = new System.Text.StringBuilder(128); GetClassName(h, s, 128); return s.ToString(); }

  /// The open file dialog, or zero.
  public static IntPtr FileDialog(IntPtr main) {
    IntPtr d = GetLastActivePopup(main);
    return d != main && ClassOf(d) == "#32770" ? d : IntPtr.Zero;
  }
  /// Fills in the file name and presses the default button. Returns the name the dialog took.
  public static string AnswerFileDialog(IntPtr dialog, string path) {
    IntPtr edit = IntPtr.Zero, button = IntPtr.Zero, r;
    foreach (IntPtr h in Children(dialog, "Edit")) if (edit == IntPtr.Zero && ClassOf(GetParent(h)) == "ComboBox") edit = h;
    foreach (IntPtr h in Children(dialog, "Button")) if (GetDlgCtrlID(h) == 1) button = h;
    if (edit == IntPtr.Zero || button == IntPtr.Zero) throw new Exception("The file dialog has no file name field");
    ChooseType(dialog, System.IO.Path.GetExtension(path));
    // Replacing the selection tells the dialog about the change; WM_SETTEXT does not, and the old name is used.
    SendMessageTimeout(edit, 0x00B1, IntPtr.Zero, new IntPtr(-1), 2, 3000, out r);
    SendMessageTimeout(edit, 0x00C2, new IntPtr(1), path, 2, 3000, out r);
    var s = new System.Text.StringBuilder(1024);
    SendMessageTimeout(edit, 0x000D, new IntPtr(1024), s, 2, 3000, out r);
    if (s.ToString() == path) PostMessage(button, 0x00F5, IntPtr.Zero, IntPtr.Zero);
    return s.ToString();
  }
  /// The choices of the "Save as type" list.
  public static string[] Types(IntPtr dialog) {
    IntPtr r, list = TypeList(dialog); var found = new System.Collections.Generic.List<string>();
    if (list == IntPtr.Zero) return found.ToArray();
    SendMessageTimeout(list, 0x0146, IntPtr.Zero, IntPtr.Zero, 2, 3000, out r);
    for (int i = 0, n = (int)r; i < n; i++) {
      var s = new System.Text.StringBuilder(512); SendMessageTimeout(list, 0x0148, new IntPtr(i), s, 2, 3000, out r); found.Add(s.ToString());
    }
    return found.ToArray();
  }
  static IntPtr TypeList(IntPtr dialog) {
    foreach (IntPtr h in Children(dialog, "ComboBox")) if (Children(h, "Edit").Length == 0) return h;
    return IntPtr.Zero;
  }
  static void ChooseType(IntPtr dialog, string extension) {
    string[] types = Types(dialog); IntPtr r, list = TypeList(dialog);
    int i = Array.FindIndex(types, t => t.IndexOf(extension, StringComparison.OrdinalIgnoreCase) >= 0);
    if (i < 0) return;
    SendMessageTimeout(list, 0x014E, new IntPtr(i), IntPtr.Zero, 2, 3000, out r);
    SendMessageTimeout(GetParent(list), 0x0111, new IntPtr((1 << 16) | (GetDlgCtrlID(list) & 0xFFFF)), list, 2, 3000, out r);
    Thread.Sleep(200);
  }
  public static void CancelDialog(IntPtr dialog) {
    PostMessage(dialog, 0x0466, new IntPtr(7), IntPtr.Zero); // "No" in a "replace it?" question, which has no Cancel
    PostMessage(dialog, 0x0111, new IntPtr(2), IntPtr.Zero);
  }

  static void Send(params INPUT[] inputs) {
    if (SendInput((uint)inputs.Length, inputs, Marshal.SizeOf(typeof(INPUT))) != inputs.Length) throw new Exception("Windows blocked the input");
  }
  static INPUT Mouse(uint flags) { var i = new INPUT { type = 0 }; i.u.mi.dwFlags = flags; return i; }
  static INPUT Key(ushort vk, ushort scan, uint flags) { var i = new INPUT { type = 1 }; i.u.ki.wVk = vk; i.u.ki.wScan = scan; i.u.ki.dwFlags = flags; return i; }

  public static void Click(int x, int y, int count) {
    POINT old; GetCursorPos(out old);
    SetCursorPos(x, y); Thread.Sleep(40);
    for (int i = 0; i < count; i++) { Send(Mouse(2)); Thread.Sleep(25); Send(Mouse(4)); Thread.Sleep(40); }
    SetCursorPos(old.X, old.Y);
  }
  public static void Wheel(int x, int y, int notches) {
    POINT old; GetCursorPos(out old);
    SetCursorPos(x, y); Thread.Sleep(40);
    INPUT i = Mouse(0x0800); i.u.mi.mouseData = unchecked((uint)(notches * 120)); Send(i); Thread.Sleep(60);
    SetCursorPos(old.X, old.Y);
  }
  public static void Text(string s) { foreach (char c in s) { Send(Key(0, c, 4), Key(0, c, 6)); Thread.Sleep(4); } }
  public static void Chord(int[] keys) {
    foreach (int k in keys) Send(Key((ushort)k, 0, 0));
    Thread.Sleep(30);
    for (int i = keys.Length - 1; i >= 0; i--) Send(Key((ushort)keys[i], 0, 2));
  }

  static void Pen(IntPtr dev, int x, int y, uint pressure, uint flags) {
    var t = new POINTER_TYPE_INFO { type = 3 };
    t.pen.pointerInfo.pointerType = 3; t.pen.pointerInfo.pointerId = 1; t.pen.pointerInfo.pointerFlags = flags;
    t.pen.pointerInfo.ptPixelLocation = new POINT { X = x, Y = y };
    t.pen.penMask = 1; t.pen.pressure = pressure;
    if (!InjectSyntheticPointerInput(dev, new[] { t }, 1)) throw new Exception("Pen input failed (Windows error " + Marshal.GetLastWin32Error() + ")");
  }

  // Without a finer timer, every pause between pen positions takes 15 ms.
  [DllImport("winmm.dll")] static extern uint timeBeginPeriod(uint ms);
  [DllImport("winmm.dll")] static extern uint timeEndPeriod(uint ms);

  /// One pen stroke. pts holds x, y, pressure (0-1024) triples in screen pixels. Stops, pen lifted, when Fresco loses the foreground.
  public static bool Stroke(int[] pts, int stepMs, uint pid) {
    const uint INRANGE = 2, CONTACT = 4, FIRST = 0x10, PRIMARY = 0x2000, DOWN = 0x10000, UPDATE = 0x20000, UP = 0x40000;
    IntPtr dev = CreateSyntheticPointerDevice(3, 1, 1);
    if (dev == IntPtr.Zero) throw new Exception("This Windows version has no synthetic pen (1809 or newer is needed)");
    timeBeginPeriod(1);
    try {
      int n = pts.Length / 3, x = pts[0], y = pts[1];
      Pen(dev, x, y, 0, INRANGE | PRIMARY | UPDATE); Thread.Sleep(20);
      Pen(dev, x, y, (uint)pts[2], INRANGE | CONTACT | FIRST | PRIMARY | DOWN);
      bool complete = true;
      try {
        for (int i = 1; i < n; i++) {
          Thread.Sleep(stepMs);
          if (Pid(GetForegroundWindow()) != pid) { complete = false; break; }
          x = pts[i * 3]; y = pts[i * 3 + 1];
          Pen(dev, x, y, (uint)pts[i * 3 + 2], INRANGE | CONTACT | FIRST | PRIMARY | UPDATE);
        }
        Thread.Sleep(stepMs);
      } finally { Pen(dev, x, y, 0, INRANGE | PRIMARY | UP); }
      Thread.Sleep(20);
      Pen(dev, x, y, 0, PRIMARY | UPDATE);
      return complete;
    } finally { timeEndPeriod(1); DestroySyntheticPointerDevice(dev); }
  }
}
'@
[void][FrescoNative]::SetProcessDpiAwarenessContext([IntPtr](-4))

$AE = [System.Windows.Automation.AutomationElement]
$Any = [System.Windows.Automation.Condition]::TrueCondition
$AppId = 'shell:AppsFolder\Adobe.Fresco_pc75e8sa7ep4e!App'

function Fail([string]$code, [string]$message) { $e = New-Object System.Exception($message); $e.Data['code'] = $code; throw $e }

function Get-Fresco { Get-Process -Name Fresco -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1 }
function Need-Fresco { $p = Get-Fresco; if (-not $p) { Fail 'APP_NOT_RUNNING' 'Fresco is not running. Call launch_fresco.' }; $p }

function Get-Windows($p) {
  $byPid = New-Object System.Windows.Automation.PropertyCondition($AE::ProcessIdProperty, $p.Id)
  $AE::RootElement.FindAll('Children', $byPid)
}
function Get-MainHandle($p) {
  foreach ($w in Get-Windows $p) { if ($w.Current.ClassName -eq 'WinUIDesktopWin32WindowClass') { return [IntPtr]$w.Current.NativeWindowHandle } }
  $p.MainWindowHandle
}
# The elements to search. While a tooltip or popup host is open, Fresco's main window hides the rest of its
# tree from UI Automation, so the window that holds the controls is asked directly.
function Get-Roots($p) {
  $main = Get-MainHandle $p
  foreach ($h in [FrescoNative]::Children($main, 'Microsoft.UI.Content.DesktopChildSiteBridge')) { $AE::FromHandle($h) }
  $raw = [System.Windows.Automation.TreeWalker]::RawViewWalker
  $child = $raw.GetFirstChild($AE::FromHandle($main))
  while ($child) {
    if ($child.Current.ClassName -ne 'Microsoft.UI.Content.DesktopChildSiteBridge') { $child }
    $child = $raw.GetNextSibling($child)
  }
  foreach ($w in Get-Windows $p) { if ($w.Current.NativeWindowHandle -ne [int]$main) { $w } }
}
function Use-Foreground($p) {
  if (-not [FrescoNative]::Activate((Get-MainHandle $p), $p.Id)) { Fail 'NOT_FOREGROUND' 'Fresco could not be brought to the front. Click its window once, then try again.' }
}
function Assert-Point($p, [int]$x, [int]$y) {
  if ([FrescoNative]::PidAt($x, $y) -ne $p.Id) { Fail 'NOT_FOREGROUND' "Another window covers Fresco at $x, $y, or the point is outside its window." }
}

function Op-status {
  $pkg = Get-AppxPackage -Name Adobe.Fresco
  $p = Get-Fresco
  $r = @{ installed = [bool]$pkg; version = if ($pkg) { [string]$pkg.Version } else { $null }; running = [bool]$p }
  if ($p) {
    $h = Get-MainHandle $p; $b = New-Object FrescoNative+RECT; [void][FrescoNative]::GetWindowRect($h, [ref]$b)
    $r.minimized = [FrescoNative]::IsIconic($h)
    $r.foreground = [FrescoNative]::Pid([FrescoNative]::GetForegroundWindow()) -eq $p.Id
    $r.window = @{ x = $b.Left; y = $b.Top; width = $b.Right - $b.Left; height = $b.Bottom - $b.Top }
    $c = [FrescoNative]::Children($h, 'Microsoft.UI.Content.DesktopChildSiteBridge') | Select-Object -First 1
    if ($c) {
      [void][FrescoNative]::GetWindowRect($c, [ref]$b); 
      # Fresco lays out its content below its title bar, which is 28 units high.
      $top = $b.Top + [int](28 * [FrescoNative]::GetDpiForWindow($h) / 96)
      $r.view = @{ x = $b.Left; y = $top; width = $b.Right - $b.Left; height = $b.Bottom - $top }
    }
    $r.scale = [FrescoNative]::GetDpiForWindow($h) / 96
  }
  $r
}

function Op-launch {
  if (-not (Get-AppxPackage -Name Adobe.Fresco)) { Fail 'APP_NOT_INSTALLED' 'Adobe Fresco is not installed.' }
  if (-not (Get-Fresco)) { Start-Process $AppId }
  for ($i = 0; $i -lt 200 -and -not (Get-Fresco); $i++) { Start-Sleep -Milliseconds 200 }
  Op-status
}

# Popups can close while their elements are being read, so a failed read is repeated.
function Op-snapshot {
  for ($try = 1; ; $try++) {
    try { return Read-Elements (Need-Fresco) }
    catch {
      if ($try -ge 4 -or $_.Exception.Data['code']) { throw }
      Start-Sleep -Milliseconds 120
    }
  }
}

# Only values are read, never live references: holding on to controls that Fresco has already destroyed crashed it.
function Read-Elements($p) {
  $toggle = [System.Windows.Automation.TogglePattern]::ToggleStateProperty
  $selected = [System.Windows.Automation.SelectionItemPattern]::IsSelectedProperty
  $value = [System.Windows.Automation.ValuePattern]::ValueProperty
  $range = [System.Windows.Automation.RangeValuePattern]::ValueProperty
  $none = $AE::NotSupported  # compared by reference: $true -ne $none would be false
  $cr = New-Object System.Windows.Automation.CacheRequest
  $cr.AutomationElementMode = 'None'
  foreach ($n in 'Name', 'AutomationId', 'ClassName', 'ControlType', 'BoundingRectangle', 'IsEnabled', 'IsOffscreen') { $cr.Add($AE::"${n}Property") }
  foreach ($q in $toggle, $selected, $value, $range) { $cr.Add($q) }
  $list = New-Object System.Collections.ArrayList
  $roots = @(Get-Roots $p)
  $use = $cr.Activate()
  try {
    foreach ($w in $roots) {
      foreach ($e in $w.FindAll('Subtree', $Any)) {
        $c = $e.Cached; $b = $c.BoundingRectangle
        if ($b.IsEmpty -or $c.IsOffscreen) { continue }
        $item = @{ type = $c.ControlType.ProgrammaticName.Substring(12); name = $c.Name; id = $c.AutomationId; cls = $c.ClassName
          enabled = $c.IsEnabled; x = [int]$b.X; y = [int]$b.Y; width = [int]$b.Width; height = [int]$b.Height }
        $v = $e.GetCachedPropertyValue($toggle, $true); if (-not [object]::ReferenceEquals($v, $none)) { $item.on = [string]$v -eq 'On' }
        $v = $e.GetCachedPropertyValue($selected, $true); if (-not [object]::ReferenceEquals($v, $none)) { $item.selected = [bool]$v }
        $v = $e.GetCachedPropertyValue($value, $true); if (-not [object]::ReferenceEquals($v, $none)) { $item.value = [string]$v }
        else { $v = $e.GetCachedPropertyValue($range, $true); if (-not [object]::ReferenceEquals($v, $none)) { $item.value = [string]$v } }
        [void]$list.Add($item)
      }
    }
  } finally { $use.Dispose() }
  @{ elements = $list }
}

# Finds a control from a snapshot again: same id and type, at the same place. The name counts only for controls
# without an id, because a slider's name holds its value.
function Get-Element($a) {
  $p = Need-Fresco
  $type = [System.Windows.Automation.ControlType]::($a.type)
  $key = if ($a.id) { New-Object System.Windows.Automation.PropertyCondition($AE::AutomationIdProperty, [string]$a.id) }
  else { New-Object System.Windows.Automation.PropertyCondition($AE::NameProperty, [string]$a.name) }
  $match = New-Object System.Windows.Automation.AndCondition(@($key,
    (New-Object System.Windows.Automation.PropertyCondition($AE::ControlTypeProperty, $type))))
  foreach ($w in @(Get-Roots $p)) {
    foreach ($e in $w.FindAll('Subtree', $match)) {
      $b = $e.Current.BoundingRectangle
      if (-not $b.IsEmpty -and [Math]::Abs($b.X - $a.x) -le 3 -and [Math]::Abs($b.Y - $a.y) -le 3) { return $e }
    }
  }
  Fail 'NOT_FOUND' "That control is no longer there: $($a.name) $($a.id)"
}

function Op-invoke($a) {
  $e = Get-Element $a; $o = $null
  try {
    if ($e.TryGetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern, [ref]$o)) { $o.Invoke(); return @{ how = 'invoke' } }
    if ($e.TryGetCurrentPattern([System.Windows.Automation.TogglePattern]::Pattern, [ref]$o)) { $o.Toggle(); return @{ how = 'toggle' } }
    if ($e.TryGetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern, [ref]$o)) { $o.Select(); return @{ how = 'select' } }
  } catch [System.Windows.Automation.ElementNotEnabledException] { Fail 'NOT_AVAILABLE' 'Fresco has that control disabled right now.' }
  $b = $e.Current.BoundingRectangle
  Op-click @{ x = $b.X + $b.Width / 2; y = $b.Y + $b.Height / 2 }
}

function Op-setrange($a) {
  $e = Get-Element $a; $o = $null
  if (-not $e.TryGetCurrentPattern([System.Windows.Automation.RangeValuePattern]::Pattern, [ref]$o)) { Fail 'NOT_AVAILABLE' 'That control is not a slider.' }
  if ($null -ne $a.to) { $o.SetValue([Math]::Max($o.Current.Minimum, [Math]::Min($o.Current.Maximum, [double]$a.to))) }
  @{ value = $o.Current.Value; min = $o.Current.Minimum; max = $o.Current.Maximum }
}

function Op-click($a) {
  $p = Need-Fresco; Use-Foreground $p; Assert-Point $p $a.x $a.y
  [FrescoNative]::Click([int]$a.x, [int]$a.y, $(if ($a.count) { [int]$a.count } else { 1 }))
  @{ how = 'click' }
}
function Op-wheel($a) {
  $p = Need-Fresco; Use-Foreground $p; Assert-Point $p $a.x $a.y
  [FrescoNative]::Wheel([int]$a.x, [int]$a.y, [int]$a.notches); @{}
}
function Op-text($a) { $p = Need-Fresco; Use-Foreground $p; [FrescoNative]::Text([string]$a.text); @{} }
function Op-keys($a) { $p = Need-Fresco; Use-Foreground $p; [FrescoNative]::Chord([int[]]$a.keys); @{} }

function Op-stroke($a) {
  $p = Need-Fresco; Use-Foreground $p
  $pts = [int[]]$a.points
  for ($i = 0; $i -lt $pts.Length; $i += 3) { Assert-Point $p $pts[$i] $pts[$i + 1] }
  if (-not [FrescoNative]::Stroke($pts, [int]$a.stepMs, $p.Id)) { Fail 'NOT_FOREGROUND' 'Another window came to the front, so the stroke was cut short. Use undo, then try again.' }
  @{}
}

# The Fresco window as a picture, also while other windows cover it.
function Get-WindowPicture([IntPtr]$h) {
  $r = New-Object FrescoNative+RECT; [void][FrescoNative]::GetWindowRect($h, [ref]$r)
  $full = New-Object System.Drawing.Bitmap(($r.Right - $r.Left), ($r.Bottom - $r.Top))
  $g = [System.Drawing.Graphics]::FromImage($full); $dc = $g.GetHdc()
  try { $ok = [FrescoNative]::PrintWindow($h, $dc, 2) } finally { $g.ReleaseHdc($dc); $g.Dispose() }
  if (-not $ok) { Fail 'APP_ERROR' 'Windows could not capture the Fresco window.' }
  @{ bitmap = $full; x = $r.Left; y = $r.Top }
}

function Op-capture($a) {
  $p = Need-Fresco; $h = Get-MainHandle $p
  if ([FrescoNative]::IsIconic($h)) { Use-Foreground $p; Start-Sleep -Milliseconds 400 }
  $shot = Get-WindowPicture $h; $full = $shot.bitmap
  $area = New-Object System.Drawing.Rectangle(0, 0, $full.Width, $full.Height)
  if ($a.region) { $area.Intersect((New-Object System.Drawing.Rectangle(([int]$a.region.x - $shot.x), ([int]$a.region.y - $shot.y), [int]$a.region.width, [int]$a.region.height))) }
  if ($area.Width -lt 1 -or $area.Height -lt 1) { Fail 'APP_ERROR' 'That area is outside the Fresco window.' }
  $f = [Math]::Min(1.0, [double]$a.maxSize / [Math]::Max($area.Width, $area.Height))
  $out = New-Object System.Drawing.Bitmap([Math]::Max(1, [int]($area.Width * $f)), [Math]::Max(1, [int]($area.Height * $f)))
  $g = [System.Drawing.Graphics]::FromImage($out); $g.InterpolationMode = 'HighQualityBicubic'
  $g.DrawImage($full, (New-Object System.Drawing.Rectangle(0, 0, $out.Width, $out.Height)), $area, 'Pixel'); $g.Dispose()
  $ms = New-Object System.IO.MemoryStream; $out.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)
  $result = @{ png = [Convert]::ToBase64String($ms.ToArray()); width = $out.Width; height = $out.Height }
  $full.Dispose(); $out.Dispose(); $ms.Dispose()
  $result
}

# Answers Fresco's open or save dialog. Without a path the dialog is cancelled.
# Brings Fresco up. While it is minimized, its controls have no usable position.
function Op-show {
  $p = Need-Fresco; $was = [FrescoNative]::IsIconic((Get-MainHandle $p))
  Use-Foreground $p
  if ($was) { Start-Sleep -Milliseconds 700 }
  @{ changed = $was }
}
function Op-maximize { @{ changed = [FrescoNative]::Maximize((Get-MainHandle (Need-Fresco))) } }

# The colors Fresco shows at screen points, given as x, y pairs. Nothing is saved.
function Op-pixels($a) {
  $h = Get-MainHandle (Need-Fresco); $pts = [int[]]$a.points
  $shot = Get-WindowPicture $h
  try {
    $colors = for ($i = 0; $i -lt $pts.Length; $i += 2) {
      $x = $pts[$i] - $shot.x; $y = $pts[$i + 1] - $shot.y
      if ($x -lt 0 -or $y -lt 0 -or $x -ge $shot.bitmap.Width -or $y -ge $shot.bitmap.Height) { -1 } else { $shot.bitmap.GetPixel($x, $y).ToArgb() -band 0xFFFFFF }
    }
  } finally { $shot.bitmap.Dispose() }
  @{ colors = @($colors) }
}

function Op-filedialog($a) {
  $h = Get-MainHandle (Need-Fresco); $d = [IntPtr]::Zero
  for ($i = 0; $i -lt 40 -and $d -eq [IntPtr]::Zero; $i++) {
    $d = [FrescoNative]::FileDialog($h)
    if ($d -eq [IntPtr]::Zero) { if (-not $a.path) { return @{ open = $false } }; Start-Sleep -Milliseconds 150 }
  }
  if ($d -eq [IntPtr]::Zero) { Fail 'APP_ERROR' 'Fresco did not open its file dialog.' }
  Start-Sleep -Milliseconds 400
  $types = [FrescoNative]::Types($d)
  if ($a.path) {
    if ([FrescoNative]::AnswerFileDialog($d, [string]$a.path) -ne [string]$a.path) { [FrescoNative]::CancelDialog($d); Fail 'APP_ERROR' 'The file dialog did not accept the path.' }
  } else { [FrescoNative]::CancelDialog($d) }
  for ($i = 0; $i -lt 60 -and [FrescoNative]::FileDialog($h) -eq $d; $i++) { Start-Sleep -Milliseconds 100 }
  $next = [FrescoNative]::FileDialog($h)
  if ($next -ne [IntPtr]::Zero) {
    # A message from the dialog itself, such as a missing folder. Report it, then close both.
    $texts = @($AE::FromHandle($next).FindAll('Descendants', $Any) | ForEach-Object { $_.Current.Name } | Where-Object { $_ } | Select-Object -Unique -First 6)
    [FrescoNative]::CancelDialog($next)
    for ($i = 0; $i -lt 20 -and [FrescoNative]::FileDialog($h) -eq $next; $i++) { Start-Sleep -Milliseconds 100 }
    $rest = [FrescoNative]::FileDialog($h); if ($rest -ne [IntPtr]::Zero) { [FrescoNative]::CancelDialog($rest) }
    Fail 'APP_ERROR' "The file dialog answered: $($texts -join ' | ')"
  }
  @{ open = $true; types = $types }
}

while ($null -ne ($line = $stdin.ReadLine())) {
  if (-not $line.Trim()) { continue }
  $id = $null
  try {
    $req = $line | ConvertFrom-Json; $id = $req.id
    $data = switch ($req.op) {
      'status' { Op-status } 'launch' { Op-launch } 'snapshot' { Op-snapshot } 'invoke' { Op-invoke $req.args }
      'click' { Op-click $req.args } 'wheel' { Op-wheel $req.args } 'text' { Op-text $req.args } 'keys' { Op-keys $req.args }
      'stroke' { Op-stroke $req.args } 'capture' { Op-capture $req.args } 'show' { Op-show } 'maximize' { Op-maximize } 'pixels' { Op-pixels $req.args } 'setrange' { Op-setrange $req.args } 'filedialog' { Op-filedialog $req.args }
      default { Fail 'VALIDATION_ERROR' "Unknown operation: $($req.op)" }
    }
    $reply = @{ id = $id; ok = $true; data = $data }
  } catch {
    $code = $_.Exception.Data['code']; if (-not $code) { $code = 'APP_ERROR' }
    $reply = @{ id = $id; ok = $false; error = @{ code = $code; message = $_.Exception.Message } }
  }
  $stdout.WriteLine((ConvertTo-Json $reply -Depth 6 -Compress))
}
