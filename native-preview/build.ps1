param([string]$OutFile = (Join-Path $PSScriptRoot 'FolioPreview.exe'))
$ErrorActionPreference = 'Stop'
$csc = "$env:SystemRoot\Microsoft.NET\Framework\v4.0.30319\csc.exe"
if (!(Test-Path -LiteralPath $csc)) { throw 'Missing .NET Framework C# compiler' }
$dest = [IO.Path]::GetFullPath($OutFile)
[void][IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($dest))
& $csc /nologo /target:winexe /platform:x86 /optimize+ /codepage:65001 /r:System.Windows.Forms.dll /r:System.Drawing.dll /r:System.IO.Compression.dll "/win32icon:$PSScriptRoot\..\art\icon.ico" "/out:$dest" "$PSScriptRoot\FolioPreview.cs"
if ($LASTEXITCODE) { throw 'Office preview helper compilation failed' }
$updater = Join-Path (Split-Path $dest -Parent) 'FolioUpdate.exe'
& $csc /nologo /target:exe /platform:x64 /optimize+ /codepage:65001 /r:System.Windows.Forms.dll /r:System.IO.Compression.dll "/win32icon:$PSScriptRoot\..\art\icon.ico" "/out:$updater" "$PSScriptRoot\FolioUpdate.cs"
if ($LASTEXITCODE) { throw 'Update helper compilation failed' }
Write-Host "Built $dest and $updater"
