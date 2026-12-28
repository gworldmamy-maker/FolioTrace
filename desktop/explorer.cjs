const fs=require('node:fs'),path=require('node:path')
const {safe,meta,inside,clean,uid}=require('./catalog.cjs')
const {directory}=require('./moves.cjs')
const key=p=>path.resolve(p).toLowerCase()
const eq=(a,b)=>key(a)===key(b)
const part=/^\.foliotrace-[\da-f-]{36}\.part$/i
const conflict='已有同名文件、文件夹或索引'
const under=(p,parent)=>inside(p,parent)&&!eq(p,parent)
function checkName(name){
 if(typeof name!=='string'||!name.trim()||name.length>255||name!==clean(name)||part.test(name))throw Error('名称无效')
}
function sourcePath(lib,pid,input){
 if(typeof input!=='string'||!path.isAbsolute(input)||path.resolve(input)!==input)throw Error('请选择项目内的完整路径')
 const source=path.resolve(input)
 const pr=lib.project(pid)
 if(pr.removed||!pr.roots.some(r=>r.folder&&under(source,r.p)))throw Error('只能操作项目目录中的内容')
 if([lib.base,lib.dir].some(p=>inside(source,p)||inside(p,source)))throw Error('不能操作应用数据')
 if(lib.data.projects.some(p=>p.roots.some(r=>inside(r.p,source))))throw Error('不能操作项目根或包含项目根的目录')
 for(const part of source.slice(path.parse(source).root.length).split(path.sep))checkName(part)
 return source
}
function entries(db,p,folder){
 if(!folder)return db.prepare('SELECT id,p,fid FROM files WHERE p=?').all(p)
 const prefix=(p+path.sep).replace(/[!_%]/g,s=>'!'+s)+'%'
 return db.prepare("SELECT id,p,fid FROM files WHERE p=? OR p LIKE ? ESCAPE '!'").all(p,prefix)
}
async function subdirs(source,job){
 const dirs=['']
 for(const rel of dirs){
 if(job?.cancel)throw Error('已取消操作')
 const parent=path.join(source,rel)
 if(!(await safe(parent)).isDirectory())throw Error('子目录已变化')
 for await(const entry of await fs.promises.opendir(parent)){
 if(job?.cancel)throw Error('已取消操作')
 if(entry.isSymbolicLink()||part.test(entry.name)||!entry.isFile()&&!entry.isDirectory())throw Error('包含链接或未完成的导入，不能操作')
 if(entry.isDirectory())dirs.push(path.join(rel,entry.name))
 }
 }
 return dirs
}
function scannedFolder(lib){
 const folders=lib.db.prepare('SELECT items FROM directories WHERE root=?')
 const known=new Map()
 return (r,p)=>{
  if(!r.folder||!under(p,r.p)||lib.unavailable.has(r.id))return false
  if(!known.has(r.id)){
   const names=JSON.parse(folders.get(r.id)?.items||'[]')
   known.set(r.id,new Set(names.map(name=>key(path.join(r.p,name)))))
  }
  return known.get(r.id).has(key(p))
 }
}
// A renderer path is not proof of project ownership. Look up the current
// catalogue links before giving Windows a file list or authorizing a copy.
async function transferSources(lib,pid,paths,{cut=false,job}={}){
 const pr=lib.project(pid)
 if(pr.removed||!Array.isArray(paths)||!paths.length||paths.length>500)throw Error('请选择 1 至 500 项原件')
 const files=lib.db.prepare('SELECT f.fid,f.status,l.root,l.info FROM files f JOIN links l ON f.id=l.id WHERE f.p=? AND l.pid=? AND l.hidden=0')
 const scanned=scannedFolder(lib),unique=new Map()
 // Reserve each slot in selection order before any asynchronous checks finish.
 for(const p of paths){
  if(job?.cancel)throw Error('已取消操作')
  if(typeof p!=='string'||!path.isAbsolute(p)||path.resolve(p)!==p||
     [lib.base,lib.dir].some(d=>inside(p,d)||inside(d,p))||
     !pr.roots.some(r=>r.folder?under(p,r.p):!cut&&eq(r.p,p)))throw Error('请选择当前项目的原件或子文件夹')
  if(cut)sourcePath(lib,pid,p)
  const k=key(p)
  if(!unique.has(k))unique.set(k,{p})
 }
 // Bound filesystem pressure. Drain in-flight checks before releasing the job,
 // even if another worker finds a stale file or a link first.
 async function verify(items,check){
  let next=0,failure
  const stop={get cancel(){return !!failure||!!job?.cancel}}
  async function worker(){
   while(next<items.length&&!stop.cancel){
    const item=items[next++]
    try{await check(item,stop)}catch(e){failure??=e}
   }
  }
  await Promise.all(Array.from({length:Math.min(8,items.length)},worker))
  if(failure)throw failure
  if(job?.cancel)throw Error('已取消操作')
 }
 const items=[...unique.values()]
 await verify(items,async(item,stop)=>{
  const p=item.p,st=await safe(p),fid=meta(st).fid
  if(stop.cancel)return
  if(st.isDirectory()){
   if(!pr.roots.some(r=>scanned(r,p)))throw Error('子文件夹未索引，请先刷新资料：'+p)
  }else{
   const row=files.get(p,pid),r=pr.roots.find(x=>x.id===row?.root)
   const info=row&&JSON.parse(row.info)
   if(!st.isFile()||!r||lib.unavailable.has(r.id)||info.source||info.ver||row.status||row.fid!==fid||
     !(r.folder?under(p,r.p):!cut&&eq(r.p,p)))throw Error('请先核对项目原件并刷新资料：'+p)
  }
  item.folder=st.isDirectory();item.fid=fid
 })
 // A chosen directory already includes all its descendants, regardless of order.
 const roots=items.filter(({p})=>{
  for(let parent=path.dirname(p);parent!==path.dirname(parent);parent=path.dirname(parent)){
   if(unique.get(key(parent))?.folder)return false
  }
  return true
 })
 await verify(roots.filter(source=>source.folder),async(source,stop)=>{
  await subdirs(source.p,stop)
  if(stop.cancel)return
  if(meta(await safe(source.p)).fid!==source.fid)throw Error('文件夹已变化，请刷新后重试')
 })
 return roots
}
async function inspect(lib,pid,op,source,root,prefix,name,scanned){
 const st=await safe(source),folder=st.isDirectory()
 if(folder&&!lib.project(pid).roots.some(r=>scanned(r,source)))throw Error('子文件夹未索引，请先刷新资料')
 if(!folder&&!st.isFile())throw Error('不支持此项目')
 const parent=path.dirname(source),dest=op==='move'?await directory(lib,pid,root,prefix):parent
 if(op==='rename')checkName(name)
 const target=op==='trash'?null:path.join(dest,op==='rename'?name:path.basename(source))
 if(target){
 if(inside(target,source)||inside(source,target))throw Error('不能放回原位置或移入自身及子目录')
 if([lib.base,lib.dir].some(p=>inside(target,p)||inside(p,target)))throw Error('不能操作应用数据')
 if(lib.data.projects.some(p=>p.roots.some(r=>inside(r.p,target))))throw Error('目标与已有项目根冲突')
 if(entries(lib.db,target,true).length)throw Error(conflict)
 try{await fs.promises.lstat(target);throw Error(conflict)}catch(e){if(e.code!=='ENOENT')throw e}
 }
 const destStat=await safe(dest)
 if(!destStat.isDirectory()||st.dev!==destStat.dev)throw Error('仅支持同一磁盘卷内的目录')
 const dirs=folder?await subdirs(source):[]
 const files=[]
 for(const row of entries(lib.db,source,folder)){
 let item
 try{item=await safe(row.p)}catch(e){if(e.code==='ENOENT'&&folder)continue;throw e}
 if(!item.isFile()||meta(item).fid!==row.fid)throw Error('文件身份变化，请先核对 '+row.p)
 files.push(row)
 }
 if(!folder){
 const link=files.length&&lib.db.prepare('SELECT root,info FROM links WHERE pid=? AND id=? AND hidden=0').get(pid,files[0].id)
 if(!link||!link.root||JSON.parse(link.info).source)throw Error('请先扫描原始资料，不可操作跨项目引用')
 }
 const fid=meta(st).fid
 if(meta(await safe(source)).fid!==fid||meta(await safe(dest)).fid!==meta(destStat).fid)throw Error('文件或目标目录已变化')
 return {id:uid(),pid,op,source,target,root:op==='move'?root:null,fid,dirs,files}
}
function nextPath(row,p){
 return row.target?path.join(row.target,path.relative(row.source,p)):p
}
function updateDirectories(lib,row){
 if(!row.dirs.length)return
 const get=lib.db.prepare('SELECT items FROM directories WHERE root=?')
 const put=lib.db.prepare('INSERT OR REPLACE INTO directories VALUES(?,?)')
 for(const pr of lib.data.projects)for(const r of pr.roots){
 if(!r.folder)continue
 const from=inside(row.source,r.p),to=row.target&&inside(row.target,r.p)
 if(!from&&!to)continue
 const names=JSON.parse(get.get(r.id)?.items||'[]')
 const keep=names.filter(rel=>!inside(path.join(r.p,rel),row.source))
 if(to)for(const rel of row.dirs)keep.push(path.relative(r.p,path.join(row.target,rel)))
 put.run(r.id,JSON.stringify([...new Set(keep)]))
 }
}
// Track only directory links that actually moved, including their descendants.
function remapBoardFolders(data,row){
 if(!row.target||!row.dirs.length)return
 const next=structuredClone(data)
 let changed=false
 for(const project of next.projects){
  const roots=project.roots.filter(r=>r.folder)
  for(const board of [...(project.boards||[]),...(project.removedBoards||[])])for(const n of board.nodes){
   if(!n.dir||!n.prefix)continue
   const from=roots.find(r=>r.id===n.dir)
   if(!from)continue
   const old=path.join(from.p,n.prefix)
   if(!inside(old,row.source))continue
   const dest=nextPath(row,old)
   const to=roots.find(r=>r.id===(row.pid===project.id&&row.root||from.id)&&inside(dest,r.p))||roots.find(r=>inside(dest,r.p))
   if(!to)continue
   n.dir=to.id
   n.prefix=path.relative(to.p,dest)+path.sep
   if(n.follow||n.follow==null&&n.label===path.basename(old))n.label=path.basename(dest)
   changed=true
  }
 }
 return changed?next:null
}
function finish(lib,row){
 const next=remapBoardFolders(lib.data,row)
 const {db}=lib
 const update=db.prepare('UPDATE files SET p=?,status=? WHERE id=? AND fid=? AND p=?')
 const refs=db.prepare('SELECT pid,root,info FROM links WHERE id=? AND hidden<2')
 const set=db.prepare('UPDATE links SET root=?,rel=?,info=? WHERE pid=? AND id=?')
 const projects=new Map(lib.data.projects.map(p=>[p.id,p]))
 lib.transaction(()=>{
 for(const file of row.files){
 const dest=nextPath(row,file.p)
 if(update.run(dest,row.target?'':'失联',file.id,file.fid,file.p).changes!==1)throw Error('文件索引已变化')
 if(!row.target)continue
 for(const ref of refs.all(file.id)){
 const pr=projects.get(ref.pid)
 if(!pr)continue
 const info=JSON.parse(ref.info)
 const preferred=row.pid===ref.pid&&row.root||ref.root
 const roots=pr.roots.filter(r=>r.folder&&inside(dest,r.p))
 const r=ref.root&&!info.source&&(roots.find(x=>x.id===preferred)||roots[0])
 // A shared file may leave the other project's directory tree. Keep its logical reference.
 if(!r&&!info.source&&ref.pid!==row.pid)info.source=row.pid
 set.run(r?.id||'',r?path.relative(r.p,dest):path.basename(dest),JSON.stringify(info),ref.pid,file.id)
 }
 }
 updateDirectories(lib,row)
 if(next)db.prepare('UPDATE state SET data=? WHERE id=1').run(JSON.stringify(next))
 db.prepare('DELETE FROM explorer_ops WHERE id=?').run(row.id)
 })
 if(next)lib.data=next
}
// Resolve interrupted disk/index commits without replaying any native operation.
function existing(p){
 const base=path.parse(p).root
 let cur=base,st
 for(const part of p.slice(base.length).split(path.sep).filter(Boolean)){
 cur=path.join(cur,part)
 try{st=fs.lstatSync(cur,{bigint:true})}catch(e){if(e.code==='ENOENT'&&cur===p)return null;throw e}
 if(st.isSymbolicLink())throw Error('不能操作链接')
 }
 return st||fs.lstatSync(base,{bigint:true})
}
function recover(lib){
 const pending=[]
 for(const {record} of lib.db.prepare('SELECT record FROM explorer_ops').all()){
 const row=JSON.parse(record)
 try{
 const source=existing(row.source)
 if(source&&meta(source).fid===row.fid){
 lib.db.prepare('DELETE FROM explorer_ops WHERE id=?').run(row.id)
 }else{
 if(row.target){
 const dest=existing(row.target)
 if(!dest||meta(dest).fid!==row.fid)throw Error('目标身份待核对')
 }else if(source)throw Error('原路径已被重新使用')
 finish(lib,row)
 }
 }catch(e){
 for(const file of row.files.length?row.files:[{p:row.source}])pending.push({source:file.p,target:nextPath(row,file.p),refs:[row.pid],reason:e.message})
 }
 }
 return pending
}
function init(lib){
 if(lib.explorerReady)return
 lib.db.exec('CREATE TABLE IF NOT EXISTS explorer_ops(id TEXT PRIMARY KEY,record TEXT NOT NULL)')
 const prior=lib.retryMoves
 lib.retryMoves=()=>{
 const pending=[...(prior?.()||[]),...recover(lib)]
 lib.unresolvedMoves=pending.length
 return pending
 }
 lib.explorerReady=true
 lib.retryMoves()
}
async function operate(lib,pid,op,sources,root,prefix,name,native){
 const errors=[]
 if(!['move','rename','trash'].includes(op)||!Array.isArray(sources)||!sources.length||sources.length>500||op==='rename'&&sources.length!==1)return {count:0,errors:['无效的操作或选择数量']}
 init(lib)
 const pending=lib.retryMoves()
 const selected=new Map(),scanned=scannedFolder(lib)
 for(const raw of sources)try{
 const p=sourcePath(lib,pid,raw)
 selected.set(key(p),p)
 }catch(e){errors.push(e.message)}
 const items=[...selected.values()]
 if(op==='move'&&items.length){
  // Do not move the rest of a mixed selection inside a folder it contains.
  try{
   const dest=await directory(lib,pid,root,prefix)
   const target=lib.project(pid).roots.find(r=>r.id===root)
   if(!eq(target.p,dest)&&!scanned(target,dest))throw Error('目标文件夹未索引，请先刷新资料')
   if(items.some(source=>inside(dest,source)))throw Error('不能移动到所选文件夹或其子目录')
  }catch(e){return {count:0,errors:[...errors,e.message]}}
 }
 let count=0
 for(const source of items){
 if(items.some(p=>under(source,p)))continue
 let logged=false
 try{
 const row=await inspect(lib,pid,op,source,root,prefix,name,scanned)
 if(pending.some(a=>[a.source,a.target].some(p=>inside(p,source)||row.target&&inside(p,row.target))))throw Error('有尚未完成的移动，请先核对')
 lib.db.prepare('INSERT INTO explorer_ops VALUES(?,?)').run(row.id,JSON.stringify(row))
 logged=true
 const result=row.target?await native('moveLocal',{source,target:row.target}):await native('recycle',{path:source})
 if(result!==true){
 lib.db.prepare('DELETE FROM explorer_ops WHERE id=?').run(row.id)
 logged=false
 throw Error(result?.error||'系统未完成操作')
 }
 const dest=row.target&&existing(row.target)
 if(row.target?(!dest||meta(dest).fid!==row.fid):existing(source))throw Error('操作结果待核对')
 finish(lib,row)
 count++
 }catch(e){
 errors.push(path.basename(source)+' · '+e.message+(logged?'。已保留日志，请重新扫描核对。':''))
 if(logged)break
 }
 }
 return {count,errors}
}
module.exports={operate,init,transferSources}
