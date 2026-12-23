$ErrorActionPreference='Stop'
Set-Location $PSScriptRoot
if (!$env:CARGO_TARGET_DIR) { $env:CARGO_TARGET_DIR=Join-Path $PSScriptRoot 'src-tauri/target' }
$env:CARGO_TARGET_DIR=[IO.Path]::GetFullPath($env:CARGO_TARGET_DIR)

npm.cmd run build
if($LASTEXITCODE){throw 'Svelte build failed'}
Set-Location src-tauri
cargo build --release -j 6 --locked
if($LASTEXITCODE){throw 'Rust build failed'}
Set-Location ..
node pack.cjs
if($LASTEXITCODE){throw 'Packaging failed'}

