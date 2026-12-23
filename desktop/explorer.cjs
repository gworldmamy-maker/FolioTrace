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
 if(typeof input!=='string'||!path.isAbsolute(input))throw Error('请选择项目内的完整路径')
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
async function subdirs(source){
 const dirs=['']
 for(const rel of dirs){
 const parent=path.join(source,rel)
 if(!(await safe(parent)).isDirectory())throw Error('子目录已变化')
 for await(const entry of await fs.promises.opendir(parent)){
 if(entry.isSymbolicLink()||part.test(entry.name))throw Error('包含链接或未完成的导入，不能操作')
 if(entry.isDirectory())dirs.push(path.join(rel,entry.name))
 }
 }
 return dirs
}
async function inspect(lib,pid,op,source,root,prefix,name){
 const st=await safe(source),folder=st.isDirectory()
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
 const selected=new Map()
 for(const raw of sources)try{
 const p=sourcePath(lib,pid,raw)
 selected.set(key(p),p)
 }catch(e){errors.push(e.message)}
 const items=[...selected.values()]
 let count=0
 for(const source of items){
 if(items.some(p=>under(source,p)))continue
 let logged=false
 try{
 const row=await inspect(lib,pid,op,source,root,prefix,name)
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
module.exports={operate,init}
