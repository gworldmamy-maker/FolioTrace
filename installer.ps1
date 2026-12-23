$ErrorActionPreference='Stop'
Set-Location $PSScriptRoot
$nsis = if ($env:NSISDIR) { $env:NSISDIR } else { Join-Path $PSScriptRoot 'nsis' }
$compiler = @("$nsis\Bin\makensis.exe","$nsis\makensis.exe") | Where-Object {Test-Path -LiteralPath $_} | Select-Object -First 1
if ($compiler) { $env:NSISDIR=$nsis } else { $compiler=(Get-Command makensis.exe -ErrorAction Stop).Source }
$version=(Get-Content package.json -Raw | ConvertFrom-Json).version
$files=Get-Content desktop/update-files.json -Raw | ConvertFrom-Json
$files | Where-Object { $_.StartsWith('runtime/') } | ForEach-Object { 'File "release\FolioTrace-' + $version + '\' + $_.Replace('/','\') + '"' } | Set-Content release/runtime-files.nsh -Encoding utf8
& $compiler /INPUTCHARSET UTF8 /V2 "/DVERSION=$version" .\setup.nsi
if($LASTEXITCODE){throw 'NSIS failed'}
Get-ChildItem release
