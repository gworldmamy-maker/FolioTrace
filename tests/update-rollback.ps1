$ErrorActionPreference='Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)
$version=(Get-Content package.json -Raw | ConvertFrom-Json).version
$root=Join-Path $PSScriptRoot ('rollback-'+[guid]::NewGuid().ToString('N'))
$stage=Join-Path $root 'app'
$runtime=Join-Path $stage 'runtime'
$null=New-Item -ItemType Directory -Path $runtime
$runner=Join-Path $root 'FolioUpdate.exe'
Copy-Item -LiteralPath "release/FolioTrace-$version/runtime/FolioUpdate.exe" -Destination $runner
$zip=(Resolve-Path "release/v$version/FolioTrace-$version-windows-x64.zip").Path
$files=Get-Content desktop/update-files.json -Raw | ConvertFrom-Json
$hash=(Get-FileHash -LiteralPath $zip).Hash.ToLowerInvariant()
foreach($f in $files){Set-Content -LiteralPath (Join-Path $stage $f) -Value "old $f" -NoNewline}
# Restart after rollback targets a deliberately invalid placeholder executable.
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public class UpdateTestDialog {
 [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr handle, uint msg, IntPtr wParam, IntPtr lParam);
}
'@
$locked=[IO.File]::Open((Join-Path $runtime 'service.cjs'),'Open','Read','Read')
$children=@()
try{
 foreach($i in 1..2){
   $children+=Start-Process -FilePath "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe" -ArgumentList '-NoProfile -Command "Start-Sleep 60"' -PassThru -WindowStyle Hidden
 }
 $psi=[Diagnostics.ProcessStartInfo]::new($runner)
 $psi.RedirectStandardOutput=$true
 $psi.UseShellExecute=$false
 $psi.CreateNoWindow=$true
 foreach($v in (@($children[0].Id,$children[1].Id,$stage,$zip,$hash,$version)+$files)){$psi.ArgumentList.Add([string]$v)}
 $proc=[Diagnostics.Process]::Start($psi)
 if($proc.StandardOutput.ReadLine() -ne 'READY'){throw 'Staging failed'}
 foreach($p in $children){$p.Kill()}
 for($i=0;$i -lt 150 -and !$proc.HasExited;$i++){
   $proc.Refresh()
   if($proc.MainWindowHandle -ne [IntPtr]::Zero -and $proc.MainWindowTitle -eq 'FolioTrace'){
     $null=[UpdateTestDialog]::PostMessage($proc.MainWindowHandle,0x10,[IntPtr]::Zero,[IntPtr]::Zero)
   }
   Start-Sleep -Milliseconds 100
 }
 if(!$proc.HasExited -or $proc.ExitCode -ne 2){throw 'Expected locked file rollback'}
 foreach($f in $files){
  if([IO.File]::ReadAllText((Join-Path $stage $f)) -ne "old $f"){throw "Rollback mismatch $f"}
 }
 Write-Output "PASS lock on final file restored all $($files.Count) original files"
}finally{
 $locked.Dispose()
 foreach($p in $children){if(!$p.HasExited){$p.Kill()}}
 if($proc -and !$proc.HasExited){$proc.Kill()}
}
