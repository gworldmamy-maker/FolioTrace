const fs=require('node:fs'),f=fs.promises,path=require('node:path')
const {DatabaseSync,backup}=require('node:sqlite')
const {Catalog,inside,copy,meta,safe,uid}=require('./catalog.cjs')
const legacyDirectory='Xuye'
const catalog=p=>path.join(p,'catalog.sqlite')
const same=(a,b)=>path.relative(a,b)===''
const config=home=>path.join(home,'location.json')
function write(file,value){
 const tmp=file+'.'+uid()+'.tmp'
 fs.writeFileSync(tmp,JSON.stringify(value),{flag:'wx',flush:true})
 fs.renameSync(tmp,file)
}
const entry=p=>fs.lstatSync(p,{throwIfNoEntry:false})
function locate(home){
 if(!entry(config(home)))return home
 const {directory}=JSON.parse(fs.readFileSync(config(home),'utf8'))
 const unavailable=()=>Error('找不到 FolioTrace 资料库，请连接原磁盘后重试。')
 if(typeof directory!=='string'||!path.isAbsolute(directory)||path.resolve(directory)!==directory)throw unavailable()
 // Check each ancestor before descending. A replaced Library junction must
 // not redirect an existing installation to a different user's catalogue.
 const root=path.parse(directory).root
 let current=root
 for(const part of directory.slice(root.length).split(path.sep)){
  current=path.join(current,part)
  if(!entry(current)?.isDirectory())throw unavailable()
 }
 if(!entry(catalog(directory))?.isFile())throw unavailable()
 return directory
}
async function copyFiles(src,dst,job,report){
 if(!fs.existsSync(src))return
 if(!(await safe(src)).isDirectory())throw Error('资料库目录无效')
 await f.mkdir(dst,{recursive:true})
 for(const e of await f.readdir(src,{withFileTypes:true})){
  if(job.cancel)throw Error('任务已取消')
  const a=path.join(src,e.name),b=path.join(dst,e.name)
  if(e.isDirectory())await copyFiles(a,b,job,report)
  else if(e.isFile()){
   await copy(a,b,job,/^[a-f0-9]{64}$/.test(e.name)?e.name:undefined)
   report({count:++job.count})
  }else throw Error('资料库包含链接，请检查目录')
 }
}
async function clone(source,dest,final,job,report,live){
 await safe(catalog(source))
 const db=live||new DatabaseSync(catalog(source),{readOnly:true})
 try{await backup(db,catalog(dest))}finally{if(!live)db.close()}
 for(const folder of ['vault','originals','recovery'])await copyFiles(path.join(source,folder),path.join(dest,folder),job,report)
 const control=path.join(source,'live-control.json')
 if(fs.existsSync(control))await copy(control,path.join(dest,'live-control.json'),job)
 const out=new DatabaseSync(catalog(dest))
 try{
  if(out.prepare('PRAGMA integrity_check').get().integrity_check!=='ok')throw Error('资料库校验失败')
  const data=JSON.parse(out.prepare('SELECT data FROM state WHERE id=1').get().data)
  for(const v of out.prepare('SELECT data FROM versions').all())for(const item of JSON.parse(v.data).items){
   if(!/^[a-f0-9]{64}$/.test(item.hash)||!fs.existsSync(path.join(dest,'vault',item.hash)))throw Error('缺少版本快照，已保留当前库')
  }
  // Recovered originals are library-owned. External project paths must stay intact.
  const remap=p=>path.join(final,path.relative(source,p))
  const owned=p=>inside(p,path.join(source,'originals'))
  for(const pr of data.projects)for(const r of pr.roots){
   if(owned(r.p))r.p=remap(r.p)
   else if(inside(final,r.p)||inside(r.p,final))throw Error('请选择项目目录之外的位置')
  }
  for(const {p,id} of out.prepare('SELECT p,id FROM files').all())if(owned(p)){
   const m=meta(await f.stat(path.join(dest,path.relative(source,p)),{bigint:true}))
   out.prepare('UPDATE files SET p=?,fid=?,size=?,mtime=? WHERE id=?').run(remap(p),m.fid,m.size,m.mtime,id)
  }
  out.prepare('UPDATE state SET data=? WHERE id=1').run(JSON.stringify(data))
 }finally{out.close()}
}
async function migrate(home,source,target,job={},report=()=>{},lib,upgrade=false){
 if(!path.isAbsolute(target))throw Error('请选择本地文件夹')
 target=path.resolve(target)
 if(!upgrade&&[source,home,path.dirname(process.execPath)].some(p=>inside(target,p)||inside(p,target)))throw Error('请选择当前资料库和程序目录之外的位置')
 if(!(await safe(path.dirname(target))).isDirectory())throw Error('找不到目标位置')
 if(fs.existsSync(target))throw Error('目标位置已存在，请另选文件夹')
 const work=path.join(path.dirname(target),'.FolioTrace-'+uid()+'.part')
 const dirs=['',...fs.readdirSync(source,{withFileTypes:true}).filter(e=>e.isDirectory()&&e.name.startsWith('恢复-')&&fs.existsSync(catalog(path.join(source,e.name)))).map(e=>e.name)]
 const active=fs.existsSync(path.join(source,'active.txt'))?fs.readFileSync(path.join(source,'active.txt'),'utf8'):source
 if(!dirs.some(d=>same(path.join(source,d),active)))throw Error('当前资料库不可用')
 job.count=0
 await f.mkdir(work)
 try{
  for(const name of dirs){
   const src=path.join(source,name),dst=path.join(work,name)
   if(name)await f.mkdir(dst)
   await clone(src,dst,path.join(target,name),job,report,lib&&same(lib.dir,src)?lib.db:null)
  }
  write(path.join(work,'libraries.json'),dirs.map(d=>path.join(target,d)))
  if(!same(source,active))fs.writeFileSync(path.join(work,'active.txt'),path.join(target,path.relative(source,active)))
  if(job.cancel)throw Error('任务已取消')
  if(fs.existsSync(target))throw Error('目标位置已存在')
  await f.rename(work,target)
  try{write(config(home),{directory:target})}
  catch(err){await f.rename(target,work).catch(()=>{});throw err}
  return {directory:target,restarting:true}
 }catch(e){
  await f.rm(work,{recursive:true,force:true}).catch(()=>{})
  throw e
 }
}
async function freshLibrary(home,runtime){
 const app=path.dirname(runtime)
 if(path.basename(runtime).toLowerCase()!=='runtime'||!fs.existsSync(path.join(app,'FolioTrace.exe')))return home
 const parent=path.join(app,'Library'),target=path.join(parent,'FolioTrace')
 // Never adopt an unknown library (for example, another Windows user's copy).
 // Only the per-user location pointer authorizes opening a non-default catalogue.
 try{
  await safe(app)
  if(!entry(parent))fs.mkdirSync(parent)
  if(!entry(parent)?.isDirectory()||entry(target))return home
  fs.mkdirSync(target)
  new Catalog(target).close()
 }catch{return home}
 // Commit the location only after SQLite has successfully created the catalogue.
 // Keep a failed write visible instead of silently switching an existing user.
 write(config(home),{directory:target})
 return target
}
async function initialize(home,isolated,runtime=__dirname){
 if(entry(config(home)))return locate(home)
 if(isolated||entry(catalog(home)))return home
 // Only used to discover a pre-1.7 installation once.
 const prior=path.join(path.dirname(home),legacyDirectory)
 const target=path.join(home,'Library')
 if(entry(catalog(prior))){
  try{
   const pref='updates/preferences.json'
   if(fs.existsSync(path.join(prior,pref))&&!fs.existsSync(path.join(home,pref)))await copy(path.join(prior,pref),path.join(home,pref))
   await migrate(home,prior,target,{},()=>{},null,true)
  }catch(e){throw Error('升级资料库失败，原库已保留。'+(e.code||e.message.replaceAll(prior,'原资料库')))}
  return target
 }
 return freshLibrary(home,runtime)
}
module.exports={initialize,migrate,locate,legacyDirectory}
