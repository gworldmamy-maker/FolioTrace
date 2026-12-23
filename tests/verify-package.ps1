$ErrorActionPreference='Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)
$version=(Get-Content package.json -Raw | ConvertFrom-Json).version
$pkg=(Resolve-Path "release\FolioTrace-$version-安装程序.exe").Path
$dir=Join-Path $PSScriptRoot ('extracted-'+[guid]::NewGuid().ToString('N'))
$process=Start-Process -FilePath $pkg -ArgumentList '/S','/EXTRACTONLY',"/D=$dir" -WindowStyle Hidden -PassThru -Wait
if($process.ExitCode -ne 0){throw 'Extraction failed'}
$source=(Resolve-Path "release\FolioTrace-$version").Path
foreach($file in Get-ChildItem -LiteralPath $source -File -Recurse){
 $relative=$file.FullName.Substring($source.Length+1)
 $copy=Join-Path $dir $relative
 if((Get-FileHash -LiteralPath $file.FullName).Hash -ne (Get-FileHash -LiteralPath $copy).Hash){throw "Mismatch $relative"}
 Write-Output "Verified $relative"
}
$env:FOLIOTRACE_UI_EXE=Join-Path $dir 'FolioTrace.exe'
node tests/ui.cjs native
if($LASTEXITCODE){throw 'Packaged app test failed'}

