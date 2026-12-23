const fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const {spawnSync}=require('node:child_process')
const {version}=require('../package.json')
const market='foliotrace-local',id='foliotrace@'+market
const source='plugins/foliotrace/',catalog='.agents/plugins/marketplace.json'
const json=value=>JSON.stringify(value,null,2)+'\n'

// The desktop updater has a fixed file allowlist. Embed the source in mcp.cjs.
function templates(){
 const files={}
 for(const name of [catalog,source+'.codex-plugin/plugin.json',source+'skills/foliotrace/SKILL.md',source+'skills/foliotrace/agents/openai.yaml']){
  files[name]=fs.readFileSync(path.join(__dirname,'../codex-plugin',name),'utf8')
 }
 files[source+'assets/icon.svg']=fs.readFileSync(path.join(__dirname,'../art/icon.svg'),'utf8')
 return files
}

function findCodex(){
 // Resolve the native CLI directly. Do not run a shell or search the working folder.
 const local=process.env.LOCALAPPDATA
 const bin=local&&path.join(local,'OpenAI','Codex','bin')
 const dirs=(process.env.PATH||'').split(path.delimiter).map(d=>d.replace(/^"|"$/g,'')).filter(d=>path.isAbsolute(d))
 if(bin&&fs.existsSync(bin)){
  const builds=fs.readdirSync(bin,{withFileTypes:true}).filter(d=>d.isDirectory()).map(d=>path.join(bin,d.name))
  dirs.push(bin,...builds.sort((a,b)=>fs.statSync(b).mtimeMs-fs.statSync(a).mtimeMs))
 }
 for(const dir of dirs){
  const exe=path.join(dir,process.platform==='win32'?'codex.exe':'codex')
  if(fs.statSync(exe,{throwIfNoEntry:false})?.isFile())return exe
 }
 throw Error('未找到 Codex CLI。请安装或更新 Windows 版 Codex，确认 codex.exe 可用后重试。')
}

function install(command=process.execPath,server=path.resolve(__dirname,'mcp.cjs')){
 for(const file of [command,server]){
  if(!path.isAbsolute(file)||!fs.statSync(file,{throwIfNoEntry:false})?.isFile())throw Error('找不到 FolioTrace 运行文件 '+file)
 }
 const home=path.resolve(process.env.CODEX_HOME||path.join(os.homedir(),'.codex'))
 const root=path.join(home,'foliotrace-marketplace')
 const exe=findCodex()
 const run=(...args)=>{
  const r=spawnSync(exe,[...args,'--json'],{cwd:os.homedir(),encoding:'utf8',windowsHide:true,timeout:45000,maxBuffer:4*1024*1024,env:{...process.env,CODEX_HOME:home}})
  if(r.error||r.status!==0)throw Error('Codex 命令失败，请检查插件支持和目录权限。'+(r.error?.message||r.stderr||r.stdout).trim().slice(-700))
  try{return JSON.parse(r.stdout)}catch{throw Error('无法读取 Codex CLI 的 JSON 结果，请更新 Codex 后重试。')}
 }
 const same=(a,b)=>typeof a==='string'&&path.relative(a,b)===''
 const current=run('plugin','marketplace','list').marketplaces.find(m=>m.name===market)
 if(current&&!same(current.root,root))throw Error('同名插件市场已指向其他位置，已停止安装。')
 const files=typeof FOLIOTRACE_PLUGIN_FILES==='undefined'?templates():FOLIOTRACE_PLUGIN_FILES
 const manifest=source+'.codex-plugin/plugin.json'
 files[manifest]=json({...JSON.parse(files[manifest]),version})
 files[source+'.mcp.json']=json({mcpServers:{foliotrace:{command,args:[server]}}})
 const marker=path.join(root,'.foliotrace-source')
 if(fs.existsSync(root)){
  if(fs.lstatSync(root).isSymbolicLink()||!fs.existsSync(marker)||fs.readFileSync(marker,'utf8')!==id)throw Error('插件源目录已被占用，未覆盖 '+root)
 }else{
  fs.mkdirSync(root,{recursive:true})
  fs.writeFileSync(marker,id,{flag:'wx'})
 }
 for(const [name,content] of Object.entries(files)){
  const file=path.join(root,name)
  for(let p=file;p!==root;p=path.dirname(p)){
   if(fs.lstatSync(p,{throwIfNoEntry:false})?.isSymbolicLink())throw Error('插件源包含链接，已停止安装。')
  }
  fs.mkdirSync(path.dirname(file),{recursive:true})
  fs.writeFileSync(file,content)
 }
 if(!current)run('plugin','marketplace','add',root)
 const result=run('plugin','add',id)
 const plugin=run('plugin','list','--marketplace',market).installed.find(p=>p.pluginId===id)
 if(!plugin?.enabled||plugin.version!==version)throw Error('插件尚未启用或版本不匹配，请检查 Codex 插件设置。')
 const effective=run('mcp','get','foliotrace')
 const matches=same(effective.transport?.command,command)&&same(effective.transport?.args?.[0],server)
 return {pluginId:id,version,enabled:true,installedPath:result.installedPath,mcpEnabled:effective.enabled,runtimeMatches:matches,
  message:!effective.enabled?'插件已安装，现有 MCP 已停用。请检查 Codex 的 MCP 设置。':
   !matches?'插件已安装。现有同名 MCP 路径优先，已保留原配置。请核对路径并在新会话检查 foliotrace_status。':
   '已安装并启用。请在 Codex 新会话输入 @FolioTrace，若未出现请重启 Codex。'}
}
module.exports={install,templates}
