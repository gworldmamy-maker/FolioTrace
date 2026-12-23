param([int]$TimeoutSeconds=90)
$ErrorActionPreference='Stop'
$project=Split-Path -Parent $PSScriptRoot
$version=(Get-Content -LiteralPath (Join-Path $project 'package.json') -Raw -Encoding utf8 | ConvertFrom-Json).version
$source=(Resolve-Path -LiteralPath (Join-Path $project "release\FolioTrace-$version")).Path
$installer=(Resolve-Path -LiteralPath "$source-安装程序.exe").Path
$testRoot=Join-Path $PSScriptRoot ('install-location-'+[guid]::NewGuid().ToString('N'))
$initial=Join-Path $testRoot 'initial'
$target=Join-Path $testRoot '自选位置 中文测试\FolioTrace 应用'

# NSIS uses standard dialog controls. Never drive the active desktop or a window by title.
if(-not ('FolioTraceInstallDialog' -as [type])){
 Add-Type -TypeDefinition @'
using System;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;
public sealed class FolioTraceInstallDialog {
    delegate bool Enumerate(IntPtr hwnd, IntPtr data);
    [DllImport("user32.dll")] static extern bool EnumWindows(Enumerate cb, IntPtr data);
    [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr parent, Enumerate cb, IntPtr data);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint pid);
    [DllImport("user32.dll")] static extern int GetDlgCtrlID(IntPtr hwnd);
    [DllImport("user32.dll")] static extern IntPtr GetDlgItem(IntPtr parent,int id);
    [DllImport("user32.dll")] static extern bool IsWindowEnabled(IntPtr hwnd);
    [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern int GetClassName(IntPtr hwnd,StringBuilder text,int count);
    [DllImport("user32.dll",EntryPoint="SendMessageTimeoutW",CharSet=CharSet.Unicode)]
    static extern IntPtr Read(IntPtr hwnd,uint msg,UIntPtr length,[Out] StringBuilder value,uint flags,uint timeout,out UIntPtr result);
    [DllImport("user32.dll",EntryPoint="SendMessageTimeoutW",CharSet=CharSet.Unicode)]
    static extern IntPtr Write(IntPtr hwnd,uint msg,UIntPtr length,string value,uint flags,uint timeout,out UIntPtr result);
    [DllImport("user32.dll")] static extern bool PostMessage(IntPtr hwnd,uint msg,IntPtr wParam,IntPtr lParam);
    readonly Process owner;
    IntPtr root;
    public FolioTraceInstallDialog(Process process){owner=process;}
    bool Own(IntPtr h){
        uint id;
        return h!=IntPtr.Zero && !owner.HasExited && GetWindowThreadProcessId(h,out id)!=0 && id==(uint)owner.Id;
    }
    string Kind(IntPtr h){
        var name=new StringBuilder(80);
        GetClassName(h,name,name.Capacity);
        return name.ToString();
    }
    string Text(IntPtr h){
        if(!Own(h))return "";
        var buf=new StringBuilder(2048);
        UIntPtr result;
        if(Read(h,13,(UIntPtr)buf.Capacity,buf,2,1500,out result)==IntPtr.Zero)return "";
        return buf.ToString();
    }
    IntPtr Child(string cls,int id,string prefix){
        if(!Own(root))return IntPtr.Zero;
        IntPtr found=IntPtr.Zero;
        EnumChildWindows(root,delegate(IntPtr h,IntPtr unused){
            if(Own(h) && Kind(h)==cls && (id<0 || GetDlgCtrlID(h)==id) &&
               (prefix==null || Text(h).StartsWith(prefix,StringComparison.Ordinal))){
                found=h;return false;
            }
            return true;
        },IntPtr.Zero);
        return found;
    }
    bool Ready(string label){
        if(!Own(root))return false;
        IntPtr next=GetDlgItem(root,1);
        return Own(next) && IsWindowEnabled(next) && Text(next).StartsWith(label,StringComparison.Ordinal);
    }
    public bool Welcome(){
        if(!Own(root))EnumWindows(delegate(IntPtr h,IntPtr unused){
            if(Own(h) && Kind(h)=="#32770" && Text(h).Contains("FolioTrace") && Own(GetDlgItem(h,1))){
                root=h;return false;
            }
            return true;
        },IntPtr.Zero);
        return Ready("下一步") && Child("Static",-1,"安装FolioTrace")!=IntPtr.Zero;
    }
    public bool Directory(string expected){
        var edit=Child("Edit",1019,null);
        var browse=Child("Button",1001,"浏览");
        return Own(edit) && IsWindowEnabled(edit) && Text(edit)==expected &&
               Own(browse) && IsWindowEnabled(browse) && Ready("安装");
    }
    public void SetPath(string path){
        var edit=Child("Edit",1019,null);
        UIntPtr result;
        if(!Own(edit) || Write(edit,12,UIntPtr.Zero,path,2,3000,out result)==IntPtr.Zero || result==UIntPtr.Zero)
            throw new InvalidOperationException("Cannot edit installation directory");
    }
    public string Describe(){
        var b=new StringBuilder();
        EnumWindows(delegate(IntPtr h, IntPtr unused){
            if(Own(h)&&Kind(h)=="#32770"){
                b.Append(Text(h)+" | ");
                EnumChildWindows(h,delegate(IntPtr child,IntPtr param){
                    if(Own(child))b.Append(Kind(child)+"/"+GetDlgCtrlID(child)+" "+Text(child)+" | ");
                    return true;
                },IntPtr.Zero);
            }
            return true;
        },IntPtr.Zero);
        return b.ToString();
    }
    public void Next(string label){
        if(!Ready(label))throw new InvalidOperationException("Unexpected wizard page");
        var next=GetDlgItem(root,1);
        if(!Own(next) || !PostMessage(next,0xF5,IntPtr.Zero,IntPtr.Zero))
            throw new InvalidOperationException("Cannot click wizard button");
    }
}
'@
}

function Get-FolioTraceRegistration {
 $key='HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\FolioTrace'
 $state=[ordered]@{}
 if(Test-Path -LiteralPath $key){
  $item=Get-Item -LiteralPath $key
  foreach($name in ($item.GetValueNames() | Sort-Object)){$state["Reg/$name"]=$item.GetValue($name)}
 }
 foreach($folder in 'DesktopDirectory','Programs'){
  $shortcut=Join-Path ([Environment]::GetFolderPath($folder)) 'FolioTrace.lnk'
  if(Test-Path -LiteralPath $shortcut){$state[$folder]=(Get-FileHash -LiteralPath $shortcut).Hash}
 }
 return ($state | ConvertTo-Json -Compress)
}
function Wait-FolioTracePage([string]$page,[scriptblock]$check){
 $clock=[Diagnostics.Stopwatch]::StartNew()
 while($clock.Elapsed.TotalSeconds -lt $TimeoutSeconds){
  if($process.HasExited){throw "Installer exited early at $page ($($process.ExitCode))"}
  if(& $check){return}
  Start-Sleep -Milliseconds 100
 }
 throw "Timed out waiting for $page"
}

$before=Get-FolioTraceRegistration
if(Test-Path -LiteralPath $testRoot){throw 'Test location must be unused'}
$null=New-Item -ItemType Directory -Path $testRoot
# /D must be the last NSIS argument, without quotes even for paths containing spaces.
$process=Start-Process -FilePath $installer -ArgumentList "/EXTRACTONLY /D=$initial" -WindowStyle Hidden -PassThru
try {
 $dialog=[FolioTraceInstallDialog]::new($process)
 Wait-FolioTracePage '欢迎页' {$dialog.Welcome()}
 $dialog.Next('下一步')
 Wait-FolioTracePage '安装位置与浏览按钮' {$dialog.Directory($initial)}
 $dialog.SetPath($target)
 Wait-FolioTracePage '中文路径' {$dialog.Directory($target)}
 if(Test-Path -LiteralPath $target){throw 'Unexpected existing destination'}
 $dialog.Next('安装')
 if(!$process.WaitForExit($TimeoutSeconds*1000)){throw ('Extraction did not close automatically '+$dialog.Describe())}
 if($process.ExitCode -ne 0){throw "Extraction failed ($($process.ExitCode))"}
 if((Test-Path -LiteralPath $initial) -or (Test-Path -LiteralPath (Join-Path $target 'Uninstall.exe'))){throw 'Unexpected installation output'}
 $files=@(Get-ChildItem -LiteralPath $source -File -Recurse)
 if(!$files.Count){throw 'Empty release directory'}
 foreach($item in $files){
  $relative=$item.FullName.Substring($source.Length+1)
  $actual=Join-Path $target $relative
  if((Get-FileHash -LiteralPath $item.FullName).Hash -ne (Get-FileHash -LiteralPath $actual).Hash){throw "Mismatch $relative"}
 }
 if((Get-FolioTraceRegistration) -ne $before){throw 'Unexpected changes to the registration or shortcuts'}
 Write-Output "Verified FolioTrace $version welcome, editable directory, browse button and $($files.Count) files at $target"
}finally{
 if(!$process.HasExited){$process.Kill();$null=$process.WaitForExit(5000)}
 $process.Dispose()
}
