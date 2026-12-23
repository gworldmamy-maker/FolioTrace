const fs=require('node:fs'),path=require('node:path')
const {safe,meta,inside,uid,clean}=require('./catalog.cjs')
const eq=(a,b)=>path.resolve(a).toLowerCase()===path.resolve(b).toLowerCase()
function init(lib){
 lib.db.exec('CREATE TABLE IF NOT EXISTS file_moves(id TEXT PRIMARY KEY, record TEXT)')
 // The drive may still be disconnected when the app starts.
 lib.retryMoves=()=>retry(lib)
 lib.retryMoves()
}
function retry(lib){
 const pending=[]
 for(const {record} of lib.db.prepare('SELECT record FROM file_moves').all()){
 const row=JSON.parse(record)
 try{
 const match=p=>fs.existsSync(p)&&meta(fs.lstatSync(p,{bigint:true})).fid===row.fid
 if(match(row.source))lib.db.prepare('DELETE FROM file_moves WHERE id=?').run(row.id)
 else if(match(row.target))finish(lib,row)
 else pending.push({...row,reason:'请检查磁盘连接和文件位置'})
 }catch(e){pending.push({...row,reason:e.message})}
 }
 lib.unresolvedMoves=pending.length
 return pending
}
function folders(lib){
 return Object.fromEntries(lib.db.prepare('SELECT root,items FROM directories').all().map(x=>[x.root,JSON.parse(x.items)]))
}
async function directory(lib,pid,root,prefix){
 const r=lib.project(pid).roots.find(x=>x.folder&&x.id===root)
 if(!r||typeof prefix!=='string'||prefix.split(/[\\/]/).some(x=>x&&(x==='..'||x==='.'||x!==clean(x))))throw Error('请选择项目的原始目录')
 const dest=path.resolve(r.p,prefix)
 if(!inside(dest,r.p)||inside(dest,lib.base)||!(await safe(dest)).isDirectory())throw Error('目标目录无法使用')
 return dest
}
async function createFolder(lib,pid,root,prefix,name){
 if(typeof name!=='string'||name!==clean(name)||!name.trim()||name.length>150)throw Error('文件夹名称无效')
 const dir=await directory(lib,pid,root,prefix),next=path.join(dir,name)
 if(inside(next,lib.base)||!inside(next,dir))throw Error('无法使用此位置')
 await fs.promises.mkdir(next)
 const items=folders(lib)[root]||[]
 const rel=path.join(prefix,name)
 if(!items.includes(rel))items.push(rel)
 lib.db.prepare('INSERT OR REPLACE INTO directories VALUES(?,?)').run(root,JSON.stringify(items))
 return rel
}
async function inspect(lib,pid,id,root,prefix,name){
 const project=lib.project(pid)
 const record=lib.db.prepare('SELECT * FROM links WHERE pid=? AND id=? AND hidden=0').get(pid,id)
 const src=project.roots.find(x=>x.id===record?.root)
 const file=lib.file(id),source=file.p
 if(!record||!src||JSON.parse(record.info).source||!(src.folder?inside(source,src.p):eq(source,src.p)))throw Error('请在原始资料所属项目移动，不能移动跨项目引用')
 if(inside(source,lib.base)||file.status)throw Error('请先核对资料位置和状态')
 const dir=await directory(lib,pid,root,prefix)
 if(name!==undefined){
 if(typeof name!=='string'||!name.trim()||name!==clean(name)||name.length>255||!eq(dir,path.dirname(source)))throw Error('文件名称或所在目录无效')
 if(path.extname(name).toLowerCase()!==path.extname(source).toLowerCase())throw Error('请保留原文件扩展名')
 }
 const target=path.join(dir,name??path.basename(source))
 if(eq(source,target))throw Error('文件已在目标目录')
 if(fs.existsSync(target)||lib.db.prepare('SELECT id FROM files WHERE p=?').get(target))throw Error('目标存在同名文件或索引，请换一个目录')
 const st=await safe(source)
 if(!st.isFile()||file.fid!==meta(st).fid)throw Error('文件身份已变化，请先重新核对')
 if(st.dev!==(await safe(dir)).dev)throw Error('仅支持同一磁盘卷内移动')
 const refs=lib.db.prepare('SELECT pid FROM links WHERE id=? AND hidden<2 ORDER BY pid').all(id).map(x=>x.pid)
 return {pid,id,root,prefix,name,source,target,fid:file.fid,modified:String(st.mtimeNs),refs}
}
async function prepare(lib,pid,ids,root,prefix,name){
 if(!Array.isArray(ids)||!ids.length||ids.length>500)throw Error('每次可移动 1 至 500 份文件')
 const entries=[],blocked=[],seen=new Set(),projects=new Set()
 for(const id of new Set(ids)){
 try{
 const a=await inspect(lib,pid,id,root,prefix,name)
 const key=a.target.toLowerCase()
 if(seen.has(key))throw Error('所选文件中存在同名项')
 seen.add(key);entries.push(a)
 for(const ref of a.refs)projects.add(ref)
 }catch(e){blocked.push(path.basename(lib.file(id).p)+' · '+e.message)}
 }
 const token=uid()
 lib.movePlan={token,entries,created:Date.now()}
 return {token,entries,blocked,projects:lib.data.projects.filter(x=>projects.has(x.id)).map(x=>x.name)}
}
function finish(lib,row){
 const {id,pid,source,target,root,fid}=row
 const next=structuredClone(lib.data)
 const stat=meta(fs.lstatSync(target,{bigint:true}))
 if(stat.fid!==fid)throw Error('目标文件身份已变化，已保留移动日志')
 lib.transaction(()=>{
 if(lib.db.prepare("UPDATE files SET p=?,mtime=?,size=?,status='' WHERE id=? AND fid=? AND p=?").run(target,stat.mtime,stat.size,id,fid,source).changes!==1)throw Error('文件索引已变化，已保留移动日志')
 const update=lib.db.prepare('UPDATE links SET root=?,rel=? WHERE pid=? AND id=?')
 for(const ref of lib.db.prepare('SELECT * FROM links WHERE id=?').all(id)){
 const p=next.projects.find(x=>x.id===ref.pid)
 if(!p||!ref.root)continue
 const old=p.roots.find(r=>r.id===ref.root)
 let dest=p.id===pid?p.roots.find(x=>x.id===root):p.roots.find(r=>r.folder&&inside(target,r.p))
 if(old&&!old.folder&&eq(old.p,source)){
 if(dest){
 p.roots=p.roots.filter(r=>r!==old)
 for(const b of [...p.boards,...(p.removedBoards||[])])for(const n of b.nodes)if(n.dir===old.id){delete n.dir;n.file=id;n.follow=true}
 }else{old.p=target;dest=old}
 }
 if(!dest){dest={id:uid(),p:target,folder:false};p.roots.push(dest)}
 update.run(dest.id,dest.folder?path.relative(dest.p,target):path.basename(target),p.id,id)
 }
 lib.db.prepare('UPDATE state SET data=? WHERE id=1').run(JSON.stringify(next))
 lib.db.prepare('DELETE FROM file_moves WHERE id=?').run(id)
 })
 lib.data=next
}
async function execute(lib,token,native,job,report){
 const plan=lib.movePlan
 if(!plan||!plan.entries.length||plan.token!==token||Date.now()-plan.created>300000)throw Error('请重新核对移动位置')
 lib.movePlan=null
 const moved=[],errors=[]
 for(const row of plan.entries){
 if(job.cancel){errors.push('已停止，未处理的文件保留在原位置');break}
 let changed=false
 try{
 const current=await inspect(lib,row.pid,row.id,row.root,row.prefix,row.name)
 if(JSON.stringify(row)!==JSON.stringify(current))throw Error('预览后资料已变化，请重新核对')
 lib.db.prepare('INSERT INTO file_moves VALUES(?,?)').run(row.id,JSON.stringify(row))
 const result=await native('moveLocal',{source:row.source,target:row.target})
 if(result!==true){
 lib.db.prepare('DELETE FROM file_moves WHERE id=?').run(row.id)
 throw Error(result?.error||'移动失败')
 }
 changed=true;finish(lib,row)
 moved.push(row.id);report({count:moved.length})
 }catch(e){
 errors.push(path.basename(row.source)+' · '+e.message+(changed?'。原件已到 '+row.target+'，重启后会尝试修复索引。':''))
 if(changed)break
 }
 }
 return {moved,errors}
}
module.exports={directory,init,folders,createFolder,prepare,execute}

