const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
const {execFileSync} = require('node:child_process')
const dir = path.join(process.env.LOCALAPPDATA,'FolioTrace-Signing')
const file = path.join(dir,'release-ed25519.dpapi')
const config = path.join(__dirname,'../desktop/channel.json')

function protect(bytes,operation) {
  const program = [
    "$ErrorActionPreference='Stop'",
    "Add-Type -AssemblyName System.Security",
    "$data=[Convert]::FromBase64String([Console]::In.ReadToEnd())",
    "$out=[Security.Cryptography.ProtectedData]::"+operation+"($data,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser)",
    "[Console]::Write([Convert]::ToBase64String($out))"
  ].join(';')
  const result = execFileSync(path.join(process.env.SystemRoot,'System32/WindowsPowerShell/v1.0/powershell.exe'),
    ['-NoProfile','-NonInteractive','-Command',program],
    {input:bytes.toString('base64'),windowsHide:true,stdio:['pipe','pipe','inherit']})
  return Buffer.from(result.toString(),'base64')
}

function readKey() {
  return crypto.createPrivateKey({key:protect(fs.readFileSync(file),'Unprotect'),type:'pkcs8',format:'der'})
}

if (require.main===module) {
  if (fs.existsSync(config)) throw Error('签名公钥已配置。请保留现有密钥。')
  fs.mkdirSync(dir,{recursive:true})
  if (!fs.existsSync(file)) {
    const {privateKey}=crypto.generateKeyPairSync('ed25519')
    fs.writeFileSync(file,protect(privateKey.export({type:'pkcs8',format:'der'}),'Protect'),{flag:'wx'})
  }
  const publicKey=crypto.createPublicKey(readKey()).export({type:'spki',format:'pem'})
  fs.writeFileSync(config,JSON.stringify({repo:'gworldmamy-maker/FolioTrace',publicKey},null,2)+'\n',{flag:'wx'})
  console.log('已保存公钥。签名密钥由 Windows 当前用户保护。')
}
module.exports=readKey
