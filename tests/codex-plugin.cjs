// Run after npm run pack, with a local Codex CLI. All installs use a new CODEX_HOME.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const {execFileSync}=require('node:child_process')
const {connection}=require('../desktop/control.cjs')
const {version}=require('../package.json')
const rt=path.resolve('release/FolioTrace-'+version,'runtime')
const base=fs.mkdtempSync(path.resolve('tests/plugin-'))
const home=path.join(base,'Codex 用户')
fs.mkdirSync(home)
const env={...process.env,CODEX_HOME:home}
const run=(cmd,args)=>execFileSync(cmd,args,{env,encoding:'utf8',windowsHide:true,timeout:90000})
const cli=(...args)=>JSON.parse(run('codex.exe',[...args,'--json']))
function install(dir){
 const node=path.join(dir,'node.exe'),server=path.join(dir,'mcp.cjs')
 const {prompt,installCommand}=connection(node,server)
 assert.ok(prompt.includes(installCommand))
 const result=JSON.parse(run('pwsh',['-NoProfile','-NonInteractive','-Command',installCommand]))
 assert.equal(result.pluginId,'foliotrace@foliotrace-local')
 assert.equal(result.version,version)
 assert.ok(result.enabled&&result.mcpEnabled)
 const root=result.installedPath
 assert.ok(path.relative(home,root).startsWith('plugins'+path.sep))
 for(const name of ['assets/icon.svg','skills/foliotrace/SKILL.md','skills/foliotrace/agents/openai.yaml','.codex-plugin/plugin.json'])assert.ok(fs.statSync(path.join(root,name)).size)
 const mcp=JSON.parse(fs.readFileSync(path.join(root,'.mcp.json'),'utf8')).mcpServers.foliotrace
 assert.deepEqual(mcp,{command:node,args:[server]})
 return result
}
assert.ok(install(rt).runtimeMatches)
assert.ok(install(rt).runtimeMatches)
const moved=path.join(base,"演示目录 O'Brien & Co")
fs.mkdirSync(moved)
for(const f of ['mcp.cjs','node.exe'])fs.copyFileSync(path.join(rt,f),path.join(moved,f))
assert.ok(install(moved).runtimeMatches)
assert.equal(cli('mcp','get','foliotrace').transport.command,path.join(moved,'node.exe'))
const config=path.join(home,'config.toml')
const manual='\n[mcp_servers.foliotrace]\ncommand = "previous.exe"\nargs = ["old.cjs"]\n'
fs.appendFileSync(config,manual)
assert.equal(install(rt).runtimeMatches,false)
assert.ok(fs.readFileSync(config,'utf8').replaceAll('\r','').includes(manual.trim()))
assert.equal(cli('plugin','list','--marketplace','foliotrace-local').installed.length,1)
console.log('PASS Codex plugin from release, reinstall, relocated paths, manual MCP precedence')
