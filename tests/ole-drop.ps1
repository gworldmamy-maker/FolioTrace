param(
 [Parameter(Mandatory)][ValidateRange(1,2147483647)][int]$ProcessId,
 [Parameter(Mandatory)][ValidateRange(0,2147483647)][int]$X,
 [Parameter(Mandatory)][ValidateRange(0,2147483647)][int]$Y,
 [Parameter(Mandatory)][string]$PathsJson
)
$ErrorActionPreference='Stop'
if([Threading.Thread]::CurrentThread.GetApartmentState() -ne 'STA'){
 throw 'Run this test helper with -STA.'
}
$raw=Get-Content -LiteralPath $PathsJson -Raw -Encoding UTF8
if(!$raw -or !$raw.TrimStart().StartsWith('[')){throw 'Expected a JSON array of file or folder paths.'}
$paths=ConvertFrom-Json -InputObject $raw
if(!$paths.Count){throw 'Empty drop payload.'}
$list=[Collections.Specialized.StringCollection]::new()
foreach($path in $paths){
 if($path -isnot [string] -or [string]::IsNullOrWhiteSpace($path)){throw 'Invalid drop item.'}
 $item=Get-Item -LiteralPath $path -Force
 if($item.PSProvider.Name -ne 'FileSystem'){throw 'Use file system paths only.'}
 $null=$list.Add($item.FullName)
}

Add-Type -AssemblyName System.Windows.Forms
if(-not ('FolioTraceOleDrop' -as [type])){
 Add-Type -TypeDefinition @'
using System;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Runtime.InteropServices.ComTypes;
using System.Text;
using System.Threading;

[ComVisible(true), Guid("00000121-0000-0000-C000-000000000046"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface IDropSource {
    [PreserveSig] int QueryContinueDrag([MarshalAs(UnmanagedType.Bool)] bool escape, uint keys);
    [PreserveSig] int GiveFeedback(uint effect);
}

[ComVisible(true), ClassInterface(ClassInterfaceType.None)]
public sealed class FolioTraceOleDrop : IDropSource {
    const int Drop=0x40100, Cancel=0x40101, DefaultCursor=0x40102;
    const uint Copy=1;
    const string AppName="FolioTrace";
    [StructLayout(LayoutKind.Sequential)] struct Point {
        public int X,Y;
        public bool Same(Point p){return p.X==X && p.Y==Y;}
    }
    [StructLayout(LayoutKind.Sequential)] struct Rect {public int Left,Top,Right,Bottom;}
    [DllImport("ole32.dll")] static extern int OleInitialize(IntPtr reserved);
    [DllImport("ole32.dll")] static extern void OleUninitialize();
    [DllImport("ole32.dll")] static extern int DoDragDrop(
        [MarshalAs(UnmanagedType.Interface)] IDataObject data,
        [MarshalAs(UnmanagedType.Interface)] IDropSource source, uint allowed, out uint effect);
    [DllImport("user32.dll")] static extern IntPtr SetThreadDpiAwarenessContext(IntPtr context);
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hwnd,out uint pid);
    [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern int GetClassName(IntPtr hwnd,StringBuilder text,int length);
    [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern int GetWindowText(IntPtr hwnd,StringBuilder text,int length);
    [DllImport("user32.dll")] static extern bool GetClientRect(IntPtr hwnd,out Rect rect);
    [DllImport("user32.dll")] static extern bool ClientToScreen(IntPtr hwnd,ref Point p);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr hwnd);
    [DllImport("user32.dll")] static extern bool IsWindowEnabled(IntPtr hwnd);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr hwnd);
    [DllImport("user32.dll")] static extern IntPtr WindowFromPoint(Point p);
    [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr hwnd,uint mode);
    [DllImport("user32.dll")] static extern bool GetCursorPos(out Point p);
    [DllImport("user32.dll")] static extern bool SetCursorPos(int x,int y);
    [DllImport("user32.dll")] static extern short GetAsyncKeyState(int code);
    [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
    [DllImport("user32.dll")] static extern bool PostThreadMessage(uint thread,uint msg,UIntPtr wp,IntPtr lp);

    readonly Process owner;
    readonly IntPtr root,hit;
    readonly Point client,screen;
    readonly Stopwatch clock=new Stopwatch();
    long readySince=-1;
    string reason;
    bool moved;

    FolioTraceOleDrop(Process process,int x,int y){
        owner=process;
        root=GetForegroundWindow();
        var cls=new StringBuilder(160);
        var title=new StringBuilder(300);
        GetClassName(root,cls,cls.Capacity);
        GetWindowText(root,title,title.Capacity);
        if(!IsOwner() || cls.ToString()!="Tauri Window" || !title.ToString().StartsWith(AppName,StringComparison.Ordinal))
            throw new InvalidOperationException("The supplied FolioTrace test window is not in front.");
        client=new Point{X=x,Y=y};
        screen=ScreenPoint();
        hit=WindowFromPoint(screen);
        if(hit==IntPtr.Zero || GetAncestor(hit,2)!=root)
            throw new InvalidOperationException("Another window covers the requested point.");
    }

    bool IsOwner(){
        uint id;
        return root!=IntPtr.Zero && root==GetForegroundWindow() && !owner.HasExited
            && GetWindowThreadProcessId(root,out id)!=0 && id==(uint)owner.Id
            && IsWindowVisible(root) && IsWindowEnabled(root) && !IsIconic(root);
    }
    Point ScreenPoint(){
        Rect rect;
        Point point=client;
        if(!GetClientRect(root,out rect) || point.X<0 || point.Y<0 || point.X>=rect.Right
           || point.Y>=rect.Bottom || !ClientToScreen(root,ref point))
            throw new InvalidOperationException("Drop point is outside the physical client area.");
        return point;
    }
    bool SameTarget(){
        return IsOwner() && ScreenPoint().Same(screen) && WindowFromPoint(screen)==hit && GetAncestor(hit,2)==root;
    }
    static bool Interrupted(){
        // Mouse buttons, Escape and modifiers. Never synthesize a button press.
        return GetAsyncKeyState(1)<0 || GetAsyncKeyState(2)<0 || GetAsyncKeyState(4)<0
            || GetAsyncKeyState(5)<0 || GetAsyncKeyState(6)<0 || GetAsyncKeyState(27)<0
            || GetAsyncKeyState(16)<0 || GetAsyncKeyState(17)<0 || GetAsyncKeyState(18)<0;
    }
    public int QueryContinueDrag(bool escape,uint keys){
        try {
            Point now;
            if(!GetCursorPos(out now) || !now.Same(screen)){moved=true;reason="Pointer moved";}
            else if(escape || keys!=0 || Interrupted())reason="User input";
            else if(!SameTarget())reason="Window or target changed";
            else if(clock.ElapsedMilliseconds>4500)reason="Timed out waiting for a copy target";
            if(reason!=null)return Cancel;
            return readySince>=0 && clock.ElapsedMilliseconds-readySince>=780 ? Drop : 0;
        }catch(Exception ex){reason=ex.Message;return Cancel;}
    }
    public int GiveFeedback(uint effect){
        if((effect & Copy)==0)readySince=-1;
        else if(readySince<0)readySince=clock.ElapsedMilliseconds;
        return DefaultCursor;
    }

    string Perform(IDataObject data){
        Point original,now;
        if(!GetCursorPos(out original) || Interrupted() || !SameTarget() ||
           !GetCursorPos(out now) || !original.Same(now))
            throw new InvalidOperationException("Input or target changed before start.");
        if(!SetCursorPos(screen.X,screen.Y))throw new InvalidOperationException("Cannot reach client point.");
        try {
            clock.Start();
            if(QueryContinueDrag(false,0)!=0)throw new InvalidOperationException(reason);
            uint thread=GetCurrentThreadId(),effect;
            IntPtr point=new IntPtr((screen.X & 0xffff) | ((screen.Y & 0xffff) << 16));
            int hr;
            // Wake only our own STA's OLE loop when the pointer is stationary.
            // No mouse buttons, system input injection or messages to the target window.
            using(var pulse=new Timer(delegate(object state){
                PostThreadMessage(thread,0x0200,UIntPtr.Zero,point);
            },null,30,30)){
                hr=DoDragDrop(data,this,Copy,out effect);
            }
            if(hr<0)Marshal.ThrowExceptionForHR(hr);
            if(hr!=Drop || (effect & Copy)==0)
                throw new InvalidOperationException(reason ?? "OLE drop was not accepted by FolioTrace.");
            return String.Format("OLE copy accepted by FolioTrace PID {0} at client ({1},{2}), {3} ms",
                owner.Id,client.X,client.Y,clock.ElapsedMilliseconds);
        }finally{
            if(!moved && GetCursorPos(out now) && now.Same(screen))SetCursorPos(original.X,original.Y);
        }
    }

    public static string Run(Process process,int x,int y,IDataObject data){
        string name=process.ProcessName;
        if(name!=AppName && !String.Equals(name,"foliotrace",StringComparison.OrdinalIgnoreCase))
            throw new InvalidOperationException("Not an FolioTrace test executable.");
        IntPtr old=SetThreadDpiAwarenessContext(new IntPtr(-4));
        if(old==IntPtr.Zero)old=SetThreadDpiAwarenessContext(new IntPtr(-3));
        if(old==IntPtr.Zero)throw new InvalidOperationException("Physical pixel mode unavailable.");
        try {
            int hr=OleInitialize(IntPtr.Zero);
            if(hr<0)Marshal.ThrowExceptionForHR(hr);
            try {return new FolioTraceOleDrop(process,x,y).Perform(data);}
            finally {OleUninitialize();}
        }finally{SetThreadDpiAwarenessContext(old);}
    }
}
'@
}

$data=[Windows.Forms.DataObject]::new()
$data.SetFileDropList($list)
$owner=[Diagnostics.Process]::GetProcessById($ProcessId)
try {
 # Accept the local test build or the executable explicitly selected by the UI test harness.
 $workspace=[IO.Path]::GetFullPath((Split-Path -Parent $PSScriptRoot))+'\'
 $exe=$owner.MainModule.FileName
 if(!$exe.StartsWith($workspace,[StringComparison]::OrdinalIgnoreCase) -and
    (!$env:FOLIOTRACE_UI_EXE -or $exe -ne [IO.Path]::GetFullPath($env:FOLIOTRACE_UI_EXE))){
  throw 'Expected the workspace build or the exact FOLIOTRACE_UI_EXE test executable.'
 }
 # WebView's bringToFront only selects the tab. Activate the verified test host too.
 $shell=New-Object -ComObject WScript.Shell
 try { $null=$shell.AppActivate($owner.Id) } finally { $null=[Runtime.InteropServices.Marshal]::ReleaseComObject($shell) }
 Start-Sleep -Milliseconds 180
 [FolioTraceOleDrop]::Run($owner,$X,$Y,$data)
}finally{
 $owner.Dispose()
}
