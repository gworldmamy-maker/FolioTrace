const fs=require('node:fs'),path=require('node:path'),net=require('node:net'),{randomUUID}=require('node:crypto')
const ops=require('./operations.cjs')
const address=base=>path.join(base,'foliotrace-session.json')
function connection(node=process.execPath,server=path.resolve(__dirname,'mcp.cjs')){
 const quote=s=>"'"+s.replaceAll("'","''")+"'"
 const installCommand='& '+quote(node)+' '+quote(server)+' --install-codex-plugin'
 const prompt=[
  '请为当前 Windows 用户安装或更新随 FolioTrace 提供的 Codex 插件。请在本机 PowerShell 执行以下一行命令，使用软件自带的运行环境和插件包。',
  installCommand,
  '请检查返回的插件 ID foliotrace@foliotrace-local、版本、启用状态和 MCP 路径匹配结果。保留已有 MCP 配置和审批规则，不要重复注册或自动放宽权限。',
  '如果已加载工具，请只调用 foliotrace_status 确认连接。否则请说明如何在新会话输入 @FolioTrace 并验证连接。请勿自行退出 Codex 或操作我的资料。'
 ].join('\n')
 return {node,server,installCommand,prompt}
}
function request(base,key,input){
 return new Promise((resolve,reject)=>{
  let session
  try{session=JSON.parse(fs.readFileSync(address(base),'utf8'))}catch{return reject(Error('请打开 FolioTrace，在设置 → AI 与 MCP 中开启直接控制'))}
  if(!/^FolioTrace-[a-f0-9-]{36}$/.test(session.pipe))return reject(Error('无效连接，请重新开启直接控制'))
  const socket=net.createConnection('\\\\.\\pipe\\'+session.pipe)
  let buf=''
  socket.setEncoding('utf8')
  socket.setTimeout(125000,()=>socket.destroy(Error('操作超时，请先检查软件状态')))
  socket.on('connect',()=>socket.write(JSON.stringify({key,input})+'\n'))
  socket.on('error',()=>reject(Error('FolioTrace 未连接或操作中断，请检查窗口及操作记录')))
  socket.on('close',()=>reject(Error('连接已关闭，请先核对操作结果')))
  socket.on('data',chunk=>{
   buf+=chunk
   if(buf.includes('\n')){
    try{const r=JSON.parse(buf);if(r.error)reject(Error(r.error));else resolve(r.value)}
    catch{reject(Error('运行中的应用返回了无效结果'))}
    socket.destroy()
   }
  })
 })
}
function host(lib,base,report,failed){
 const file=path.join(lib.dir,'live-control.json')
 const pipe='FolioTrace-'+randomUUID()
 let enabled=false,server,epoch=0,waiting=null,chain=Promise.resolve(),startup=''
 function stop(){
  epoch++;enabled=false
  server?.close();server=null
  try{if(JSON.parse(fs.readFileSync(address(base),'utf8')).pipe===pipe)fs.unlinkSync(address(base))}catch{}
 }
 function dispatch(key,input,scope,socket){
  if(scope!==epoch||!enabled||socket.destroyed)throw Error('连接已断开')
  if(!Object.hasOwn(ops,key))throw Error('未知操作')
  const result=ops[key].schema.safeParse(input)
  if(!result.success)throw Error('参数不符合工具定义 '+result.error.issues[0]?.path.join('.'))
  if(key==='status')return {connected:true,version:require('../package.json').version,mode:'direct',tools:Object.keys(ops).length}
  return new Promise((resolve,reject)=>{
   const token=randomUUID()
   const timer=setTimeout(()=>{waiting=null;reject(Error('操作超时，请先核对窗口和执行记录'))},120000)
   waiting={token,scope,finish:(value,error)=>{clearTimeout(timer);waiting=null;error?reject(Error(error)):resolve(value)}}
   report({control:{token,key,input:result.data,label:ops[key].label.split('。')[0]}})
  })
 }
 function receive(socket){
  let line='',sent=false
  const scope=epoch
  socket.on('error',()=>{});socket.setEncoding('utf8')
  socket.setTimeout(130000,()=>socket.destroy())
  socket.on('data',chunk=>{
   if(sent)return
   line+=chunk
   if(line.length>1024*1024)return socket.destroy()
   if(!line.includes('\n'))return
   sent=true
   let req
   try{req=JSON.parse(line)}catch{return socket.destroy()}
   const respond=msg=>{if(!socket.destroyed)socket.end(JSON.stringify(msg)+'\n')}
   chain=chain.then(()=>dispatch(req.key,req.input,scope,socket)).then(value=>respond({value}),e=>respond({error:e.message}))
  })
 }
 async function set(on){
  stop();startup=''
  if(on){
   const current=epoch
   server=net.createServer(receive)
   try{
    await new Promise((ok,no)=>{server.once('error',no);server.listen('\\\\.\\pipe\\'+pipe,ok)})
    if(epoch!==current)return false
    fs.writeFileSync(address(base),JSON.stringify({pipe}))
    enabled=true
   }catch(e){stop();throw e}
  }
  try{fs.writeFileSync(file,JSON.stringify({enabled}))}catch(e){stop();throw e}
  return enabled
 }
 if(!failed&&fs.existsSync(file)){
  try{if(JSON.parse(fs.readFileSync(file,'utf8')).enabled===true)set(true).catch(e=>startup=e.message)}catch{}
 }
 process.on('exit',stop)
 return {set,settings:()=>({enabled,error:startup,...connection()}),
  valid:token=>enabled&&waiting?.token===token&&waiting.scope===epoch,
  finish:(token,value,error)=>{if(waiting?.token===token)waiting.finish(value,error)}}
}
module.exports={request,host,connection}
