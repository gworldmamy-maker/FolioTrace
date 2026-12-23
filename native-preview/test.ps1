$ErrorActionPreference='Stop'
$root = Join-Path $env:TEMP ('FolioTrace-native-' + [guid]::NewGuid().ToString('N'))
[void][IO.Directory]::CreateDirectory($root)
$exe = Join-Path $root 'FolioPreview.exe'
& "$PSScriptRoot\build.ps1" -OutFile $exe
python "$PSScriptRoot\fixtures.py" $root
if($LASTEXITCODE){throw 'Fixture generation failed'}
$templates = Join-Path ${env:ProgramFiles(x86)} 'Microsoft Office\root\Office16\2052'
foreach($ext in 'DOC','PPT','XLS'){
    $sample=Join-Path $templates "PROTTPLN.$ext"
    if(Test-Path -LiteralPath $sample){Copy-Item -LiteralPath $sample -Destination (Join-Path $root "旧版 测试.$ext")}
}
$errorsFound=0
foreach ($file in Get-ChildItem -LiteralPath $root -File | Where-Object {$_.Extension -ne '.exe'}) {
    $before=(Get-FileHash -LiteralPath $file.FullName).Hash
    $process=Start-Process -FilePath $exe -WindowStyle Hidden -ArgumentList @('"' + $file.FullName + '" --smoke-test') -PassThru
    if (!$process.WaitForExit(18000)) { $process.Kill(); Write-Host "TIMEOUT $file"; $errorsFound++; continue }
    if ((Get-FileHash -LiteralPath $file.FullName).Hash -ne $before) {throw 'Source changed'}
    Write-Host ("{0} result 0x{1:X8}" -f $file.Name,$process.ExitCode)
    if ($process.ExitCode -ne 0) { $errorsFound++ }
}
if($errorsFound){throw "$errorsFound Office preview checks failed"}
