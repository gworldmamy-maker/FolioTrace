const fs=require('fs'),f=fs.promises,path=require('path')
const {Catalog,safe,inside,copy,uid,clean}=require('./catalog.cjs')
const imports=require('./imports.cjs')
const explorer=require('./explorer.cjs')
const moves=require('./moves.cjs')
const agent=require('./agent.cjs')
const {imageSize}=require('image-size')
const base=path.resolve(process.env.XUYE_TEST_DIR||path.join(process.env.LOCALAPPDATA,'Xuye'))
fs.mkdirSync(base,{recursive:true})

let next=0,callbacks=new Map()
function send(v){process.stdout.write(JSON.stringify(v)+'\n')}
function native(native,options={}){let nativeId=++next;return new Promise(resolve=>{callbacks.set(nativeId,resolve);send({native,nativeId,...options})})}
const shell={openPath:async path=>(await native('open',{path}))?'':'系统未能打开此文件，请检查文件关联。',showItemInFolder:p=>require('child_process').execFile(path.join(process.env.SystemRoot,'explorer.exe'),['/select,',p],{windowsHide:true},()=>{})}
let lib,job,selected=new Set(),initError
const pointer=path.join(base,'active.txt')
const libraryIndex=path.join(base,'libraries.json')
const libraries=new Set([base])
function available(target){
 return typeof target==='string' && (target===base || (path.dirname(target)===base && path.basename(target).startsWith('恢复-'))) &&
 fs.existsSync(path.join(target,'catalog.sqlite')) && !fs.lstatSync(target).isSymbolicLink()
}
function rememberLibrary(target){
 if(!available(target))throw Error('找不到已核验的资料库')
 libraries.add(target)
 fs.writeFileSync(libraryIndex+'.tmp',JSON.stringify([...libraries]))
 fs.renameSync(libraryIndex+'.tmp',libraryIndex)
}
try{
 let active=fs.existsSync(pointer)?fs.readFileSync(pointer,'utf8'):base
 if(!inside(active,base)||!fs.existsSync(active))throw Error('找不到指定的资料库')
 lib=new Catalog(active,base);moves.init(lib);explorer.init(lib)
 libraries.add(active)
 if(fs.existsSync(libraryIndex)){
   try{for(const target of JSON.parse(fs.readFileSync(libraryIndex,'utf8')))if(available(target))libraries.add(target)}catch{}
 }
}catch(e){initError=e.message}
let suppliedPaths
async function pick(folder,multi=false,title='选择资料'){if(suppliedPaths&&control.valid(suppliedPaths.token)){const {paths}=suppliedPaths;suppliedPaths=null;return multi?paths:paths.slice(0,1)}return native('dialog',{folder,multi,title})}
async function select(paths){
 let r=await lib.inspect(paths);r.forEach(a=>selected.add(a.p));return r
}
function authorized(roots){
 for(let r of roots)if(!selected.has(r.p)&&!lib.data.projects.some(p=>p.roots.some(a=>a.p===r.p)))throw Error('请重新选择目录')
}
let running=0;const queue=[]
async function picture(p,thumb){
 if(running>=3)await new Promise(done=>queue.push(done));running++
 try{return await readPicture(p,thumb)}finally{running--;queue.shift()?.()}
}
async function readPicture(p,thumb){
 let stat=await safe(p)
 if(stat.size>40000000n)throw Error('图片大于 40 MB，请使用系统查看器')
 let key=require('crypto').createHash('sha256').update([p,stat.size,stat.mtimeNs,thumb].join('|')).digest('hex')
 let dest=path.join(lib.temp,'thumb-'+key+'.png')
 if(thumb&&fs.existsSync(dest))return {url:'data:image/png;base64,'+(await f.readFile(dest)).toString('base64')}
 let bytes=await f.readFile(p),s=imageSize(bytes)
 if(!['png','jpg','webp'].includes(s.type)||s.width*s.height>32000000)throw Error('图片类型或尺寸超出预览限制')
 if(thumb){
 let tmp=path.join(lib.temp,uid()+'.part')
 if(!await native('thumbnail',{path:p,dest:tmp,width:thumb}))throw Error('无法生成缩略图')
 await f.rename(tmp,dest)
 return {url:'data:image/png;base64,'+(await f.readFile(dest)).toString('base64')}
 }
 let url='data:image/'+s.type+';base64,'+bytes.toString('base64')
 return {url,width:s.width,height:s.height}
}
const report=progress=>send({progress})
async function task(fn){
 if(job)throw Error('另一项任务正在运行')
 live.interrupt();job={cancel:false}
 try{return await fn(job)}finally{job=null}
}
const control=lib&&require('./control.cjs').host(lib,base,report,initError)
function testAgent(){
 return new Promise((resolve,reject)=>{
 const proc=require('node:child_process').spawn(process.execPath,[path.resolve(__dirname,'mcp.cjs')],{windowsHide:true,stdio:['pipe','pipe','ignore']})
 const lines=require('node:readline').createInterface({input:proc.stdout})
 const timer=setTimeout(()=>end('MCP 未在 10 秒内响应'),10000)
 let done=false
 function end(err,n){
 if(done)return
 done=true;clearTimeout(timer);proc.stdin.end();proc.kill()
 if(err)reject(Error(err));else resolve(n)
 }
 const request=(method,params,id)=>proc.stdin.write(JSON.stringify({jsonrpc:'2.0',id,method,params})+'\n')
 proc.on('error',()=>end('无法启动 MCP 服务'));proc.stdin.on('error',()=>end('MCP 通信失败'))
 proc.on('exit',()=>end('MCP 提前退出，请检查安装文件'))
 lines.on('line',s=>{
 try{
 const m=JSON.parse(s)
 if(m.error)return end('MCP 协议错误')
 if(m.id===1){
 request('notifications/initialized',{})
 request('tools/list',{},2)
 }else if(m.id===2){
 const n=m.result.tools.length
 if(!n)return end('未发现工具')
 end('',n)
 }
 }catch{end('MCP 响应无效')}
 })
 request('initialize',{protocolVersion:'2025-11-25',capabilities:{},clientInfo:{name:'xuye-test',version:'1.3.0'}},1)
 })
}
const live=require('./live.cjs').observe(lib,report,()=>!!job)
function inProject(pid,p){
 return !inside(p,lib.base)&&lib.project(pid).roots.some(r=>r.folder&&inside(p,r.p)&&path.relative(r.p,p)!=='')
}
const updates=require('./updates.cjs').updater(base,report,{isolated:!!process.env.XUYE_TEST_DIR})
let updating=false
const actions={
 updateStatus:updates.status,updateCheck:updates.check,updateAuto:updates.configure,
 updateInstall:async()=>{
   if(job||updating)throw Error('请等待当前任务结束')
   updating=true
   try{await updates.install(()=>!job);live.stop();native('exitForUpdate')}
   catch(e){updating=false;throw e}
 },
 operate:(pid,op,sources,root,prefix,name)=>task(()=>explorer.operate(lib,pid,op,sources,root,prefix,name,native)),
 clipWrite:async(pid,paths,cut)=>{
 if(!Array.isArray(paths)||!paths.length||paths.some(p=>!inProject(pid,p)))throw Error('请选择项目文件夹内的原件')
 for(const p of paths)await safe(p)
 const result=await native('clipboardWrite',{paths,cut})
 if(result!==true)throw Error(result?.error||'剪贴板暂不可用')
 },
 clipRead:async pid=>{
 const result=await native('clipboardRead')
 if(!result?.paths?.length)throw Error(result?.error||'请先复制文件或文件夹')
 const entries=await select(result.paths)
 return {entries,cut:result.cut,internal:entries.every(x=>inProject(pid,x.p))}
 },
 watch:pid=>live.start(pid),
 detach:(pid,id)=>task(()=>{
   const result=lib.detach(pid,id)
   live.stop()
   return result
 }),
 directories:()=>moves.folders(lib),
 planImport:(pid,root,prefix,sources)=>task(j=>imports.plan(lib,pid,root,prefix,sources,selected,j,report)),
 importFiles:token=>task(j=>imports.commit(lib,token,j,report,native)),
 makeFolder:(...args)=>task(()=>moves.createFolder(lib,...args)),
 planMove:(...args)=>task(()=>moves.prepare(lib,...args)),
 moveFiles:token=>task(j=>moves.execute(lib,token,native,j,report)),
 agentSettings:()=>control.settings(),agentTest:testAgent,
 agentConfigure:on=>control.set(on===true),
 agentFinish:(...args)=>control.finish(...args),
 agentCheck:token=>control.valid(token),
 agentPaths:(token,paths)=>{if(control.valid(token))suppliedPaths=paths.length?{token,paths}:null},
 agentRead:(pid,ids,offset,limit)=>agent.read(lib,pid,ids,offset??0,limit??12000),
 agentSelect:async(token,paths)=>{if(!control.valid(token))throw Error('控制已断开');return select(paths)},
 agentBackup:(token,dir,inc)=>{if(!control.valid(token))throw Error('控制已断开');return task(j=>lib.backup(dir,inc,j,report))},
 agentDelivery:(token,dir,...args)=>{if(!control.valid(token))throw Error('控制已断开');return task(j=>lib.deliver(dir,...args,j,report))},
 load:()=>({data:lib.data,unresolvedMoves:lib.unresolvedMoves,versions:lib.versions(),dir:lib.dir,base,libraries:[...libraries],free:fs.statfsSync(lib.dir).bavail*fs.statfsSync(lib.dir).bsize}),
 files:async(check=false)=>{if(check)await lib.checkRoots();return lib.list()},
 save:d=>{authorized(d.projects.flatMap(p=>p.roots));lib.save(d)},
 removeGroup:(pid,name)=>lib.renameGroup(pid,name,null),renameGroup:(...args)=>lib.renameGroup(...args),info:(...args)=>lib.info(...args),reference:(...args)=>lib.reference(...args),
 pick:async folder=>select(await pick(folder,true)),drop:select,
 cover:async()=>{let [p]=await pick(false,false,'本地封面',[{name:'图片',extensions:['jpg','jpeg','png','webp']}]);if(p)return (await picture(p,700)).url},
 scan:(pid,estimate,roots)=>{if(roots)authorized(roots);return task(j=>lib.scan(pid,j,report,estimate,roots))},
 cancel:()=>{if(job)job.cancel=true},
 map:async(pid,root,id)=>{let [p]=await pick(!id,false,'选择新的位置');if(p){await select([p]);return lib.map(pid,root,p,id)}},
 remap:(...args)=>lib.remap(...args),
 nativeOffice:async id=>{
 const file=lib.resolve(id),stat=await safe(file)
 if(!stat.isFile()||!/^\.(docx?|xlsx?|pptx?)$/i.test(path.extname(file)))throw Error('只支持本地 Office 文档原件')
 const exe=path.join(__dirname,'FolioPreview.exe')
 if(!fs.existsSync(exe))throw Error('系统预览组件未就绪，请使用内置预览')
 await new Promise((resolve,reject)=>{
 const child=require('node:child_process').spawn(exe,[file],{detached:true,stdio:'ignore',windowsHide:false})
 child.once('error',reject);child.once('spawn',()=>{child.unref();resolve()})
 })
 },
 preview:async(id,v,encoding,thumb)=>{
 let p=lib.resolve(id,v),s=await safe(p),ext=path.extname(v?lib.versions().find(x=>x.id===v).items.find(x=>x.id===id).name:p).toLowerCase()
 if(/^\.(png|jpg|jpeg|webp)$/.test(ext))return picture(p,thumb)
 if(ext==='.pdf'&&s.size<80000000n)return {pdf:(await f.readFile(p)).toString('base64')}
 if(/^\.(docx?|xlsx?|pptx?)$/.test(ext)){
 if(s.size>50331648n)throw Error('文件超过 48 MB，请使用原应用查看。')
 return require('./office-preview.cjs')(p,ext)
 }
 if(/^\.(m|py|txt|md|markdown|json|csv|tsv|js|ts|ps1|bat|c|cpp|h|css|html|xml|log|yaml|yml|ini|sh|sql)$/.test(ext)){
 let file=await f.open(p,'r')
 try{let b=Buffer.alloc(131072),{bytesRead}=await file.read(b)
 let lines=new TextDecoder(encoding||'utf-8').decode(b.subarray(0,bytesRead)).split('\n')
 return {text:lines.slice(0,400).join('\n'),partial:s.size>131072n||lines.length>400,canRecode:true,markdown:ext==='.md'||ext==='.markdown'}
 }finally{await file.close()}
 }
 return {other:true}
 },
 open:async(id,v,action)=>{
 let p=lib.resolve(id,v),name=v?lib.versions().find(x=>x.id===v).items.find(x=>x.id===id).name:path.basename(p)
 if(action==='path'&&!v){return {clipboard:p}}
 await safe(p)
 if(action==='show'&&!v){shell.showItemInFolder(p);return}
 if(!/\.(pdf|txt|png|jpe?g|webp|docx?|pptx?|xlsx?|csv|dwg|dxf|step|stp|sldprt|sldasm|slx|ame|mat)$/i.test(name)||name!==clean(name))throw Error('此类型仅允许预览或在文件夹中定位')
 if(v){let tmp=path.join(lib.temp,uid(),name);await copy(p,tmp,null,path.basename(p));p=tmp}
 let err=await shell.openPath(p);if(err)throw Error(err)
 },
 snapshot:(...a)=>task(j=>lib.snapshot(...a,j,report)),verify:id=>task(j=>lib.verify(id,j,report)),
 deliver:async(...a)=>{let [p]=await pick(true,false,'选择交付包输出目录');if(p)return task(j=>lib.deliver(p,...a,j,report))},
 backup:async inc=>{let [p]=await pick(true,false,'选择备份位置，建议使用另一磁盘');if(p)return task(j=>lib.backup(p,inc,j,report))},
 recover:async()=>{let [p]=await pick(true,false,'选择含 backup.json 的备份文件夹');if(p){let r=await task(j=>lib.recover(p,j,report));rememberLibrary(r.target);return {...r,libraries:[...libraries]}}},
 switch:target=>{if(job||!libraries.has(target)||!available(target))throw Error('无法切换资料库');rememberLibrary(lib.dir);fs.writeFileSync(pointer+'.tmp',target);fs.renameSync(pointer+'.tmp',pointer);native('restart')},
 folder:()=>shell.openPath(lib.dir),
 cleanCache:async()=>{let count=0;for(let d of await f.readdir(lib.temp,{withFileTypes:true})){
 if(d.isFile()&&/^thumb-[a-f0-9]{64}\.png$/.test(d.name)){await f.unlink(path.join(lib.temp,d.name));count++;continue}
 if(!d.isDirectory()||d.isSymbolicLink()||!/^[0-9a-f-]{36}$/.test(d.name))continue
 let dir=path.join(lib.temp,d.name)
 for(let file of await f.readdir(dir,{withFileTypes:true})){
 if(file.isFile()){await f.unlink(path.join(dir,file.name));count++}
 }
 await f.rmdir(dir)
 }return count}
}

require('readline').createInterface({input:process.stdin}).on('line',async line=>{
 let {nativeId,out,id,key,args,dropId}=JSON.parse(line)
 if(nativeId){callbacks.get(nativeId)?.(out);callbacks.delete(nativeId);return}
 try{
 if(initError)throw Error(initError)
 if(updating)throw Error('正在重启更新')
 if(!Object.hasOwn(actions,key))throw Error('无效请求')
 send({id,dropId,value:await actions[key](...args)})
 }catch(e){send({id,dropId,error:e.message})}
}).on('close',()=>{live.stop();lib?.close();process.exit(0)})
