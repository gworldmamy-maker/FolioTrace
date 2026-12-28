const fs=require('node:fs'), f=fs.promises, path=require('node:path')
const {safe,meta,inside,uid,clean,space,digest}=require('./catalog.cjs')
const {directory,folders}=require('./moves.cjs')
const {transferSources}=require('./explorer.cjs')

function check(job){if(job.cancel)throw Error('已取消导入')}
function validName(name){
 if(!name||name!==clean(name)||/^\.foliotrace-[\da-f-]{36}\.part$/i.test(name))throw Error('不支持的名称 '+name)
}
function key(p){return path.resolve(p).toLowerCase()}
async function existing(p){
 try{return await safe(p)}catch(e){if(e.code==='ENOENT')return null;throw e}
}
function identity(s){return [s.dev,s.ino,s.size,s.mtimeNs].join(':')}
function localFileCheck(lib,pid){
 const owned=lib.db.prepare("SELECT l.info FROM files f JOIN links l ON f.id=l.id WHERE f.p=? AND f.fid=? AND f.status='' AND l.pid=? AND l.hidden=0 AND l.root!=''")
 return (src,stat)=>{
  const record=owned.get(src,meta(stat).fid,pid)
  const info=record&&JSON.parse(record.info)
  if(!info||info.source||info.ver)throw Error('原件未索引、已隐藏或已变化，请先刷新资料')
 }
}
function folderId(s){
 if(!s.isDirectory()||s.isSymbolicLink())throw Error('目录不可用或已变成链接')
 return [s.dev,s.ino,s.birthtimeNs].join(':')
}
function chain(origin,dest){
 if(!inside(dest,origin))throw Error('目录超出范围')
 const paths=[origin]
 for(const part of path.relative(origin,dest).split(path.sep).filter(Boolean))paths.push(path.join(paths.at(-1),part))
 return paths
}
async function validate(origin,dest,trusted){
 for(const p of chain(origin,dest)){
 const expected=trusted.get(key(p))
 if(!expected)throw Error('上级目录未通过核对')
 const stat=p===origin?await safe(p):await f.lstat(p,{bigint:true})
 if(folderId(stat)!==expected)throw Error('目标目录已变化，请重新拖入')
 }
}
async function planCopy(lib,pid,root,prefix,paths,job,report){
 lib.importPlan=null
 const local=await transferSources(lib,pid,paths,{job})
 const sources=local.map(item=>item.p)
 // Local copies must never add entries to the external picker allow-list.
 return plan(lib,pid,root,prefix,sources,new Set(sources),job,report,local)
}
async function plan(lib,pid,root,prefix,sources,selected,job,report,local=null){
 if(!Array.isArray(sources)||!sources.length||sources.some(p=>!selected.has(p)))throw Error('请从资源管理器拖入或重新选择文件')
 lib.importPlan=null
 const dir=await directory(lib,pid,root,prefix)
 // External and mixed clipboard selections can also contain the destination
 // or its ancestors. No sibling in the batch may write inside those sources.
 const selfCopy=sources.some(p=>inside(dir,p))
 if(local&&selfCopy)throw Error('不能复制文件夹到自身或其子目录')
 const sourcePaths=new Set(),protectedNames=new Set()
 for(const p of sources){
  sourcePaths.add(key(p))
  if(inside(p,dir))protectedNames.add(path.relative(dir,p).split(path.sep)[0].toLowerCase())
 }
 const origin=lib.project(pid).roots.find(x=>x.id===root).p
 const dirs=new Map(),files=[],blocked=[],seen=new Set(),merged=new Set(),trusted=new Map()
 for(const p of chain(origin,dir))trusted.set(key(p),folderId(await safe(p)))
 const registered=lib.db.prepare('SELECT 1 FROM files WHERE p=?')
 const checkSource=local&&localFileCheck(lib,pid)
 const ignore=lib.data.settings.ignore||''
 const banned=ignore.split(/[,，\n]/).filter(x=>x.trim()).map(x=>new RegExp('^'+x.trim().split('*').map(v=>v.replace(/[.*+?^$(){}|[\]\\]/g,'\\$&')).join('.*')+'$','i'))
 if(path.relative(origin,dir).split(path.sep).some(name=>name&&banned.some(re=>re.test(name))))throw Error('目标文件夹已被扫描忽略规则排除')
 let size=0
 async function addFolder(dest){
 const k=key(dest)
 validName(path.basename(dest))
 if(dirs.has(k)){merged.add(k);return}
 if(!inside(dest,dir)||inside(dest,lib.base))throw Error('目录超出范围')
 const parent=key(path.dirname(dest))
 if(parent!==key(dir)&&!dirs.has(parent))throw Error('上级目录不可用')
 if(seen.has(k)||registered.get(dest))throw Error('同名文件或索引冲突')
 const st=await existing(dest)
 if(st&&!st.isDirectory())throw Error('已有同名文件')
 if(st)merged.add(k)
 dirs.set(k,{dest,expected:st?folderId(st):null})
 }
 async function addFile(src,stat,dest){
 check(job)
 try{
 validName(path.basename(dest))
 if(!stat.isFile()||!inside(dest,dir)||inside(dest,lib.base))throw Error('不支持此文件')
 if(checkSource)checkSource(src,stat)
 const parent=key(path.dirname(dest))
 if(parent!==key(dir)&&!dirs.has(parent))throw Error('上级目录不可用')
 if(dirs.has(key(dest))||seen.has(key(dest))||registered.get(dest)||await existing(dest))throw Error('目标有同名文件或已有索引')
 seen.add(key(dest));size+=Number(stat.size)
 files.push({src,dest,identity:identity(stat)})
 if(files.length%50===0)report({count:files.length})
 }catch(e){blocked.push(src+' · '+e.message)}
 }
 for(const src of new Set(sources)){
 check(job)
 if(selfCopy){blocked.push(src+' · 目标位于所选目录内，不能复制');continue}
 try{
 const st=await safe(src),name=path.basename(src)
 let dest=path.join(dir,name)
 // Never merge into another selected source or silently combine two selections
 // with the same basename. Reserve a distinct sibling for each local copy.
 if(sourcePaths.has(key(dest))||local&&(seen.has(key(dest))||dirs.has(key(dest)))){
 const ext=st.isDirectory()?'':path.extname(name),stem=name.slice(0,name.length-ext.length)
 for(let i=1;i<=10000;i++){
 check(job)
 dest=path.join(dir,stem+' - 副本'+(i===1?'':' ('+i+')')+ext)
 if(!seen.has(key(dest))&&!dirs.has(key(dest))&&!registered.get(dest)&&!await existing(dest))break
 if(i===10000)throw Error('无法生成可用副本名称')
 }
 }
 validName(name)
 if(protectedNames.has(path.basename(dest).toLowerCase()))throw Error('不能将副本合并到所选原件的上级目录')
 if(inside(src,lib.base)||inside(dest,lib.base))throw Error('不能导入应用资料库')
 if(banned.some(re=>re.test(name)))throw Error('已被扫描忽略规则排除')
 if(!st.isDirectory()){await addFile(src,st,dest);continue}
 if(inside(dir,src)||key(src)===key(dest))throw Error('不能复制文件夹到自身或其子目录')
 await addFolder(dest)
 const relative=p=>path.join(dest,path.relative(src,p))
 const children=[],pending=[]
 const errors=await lib.walk({p:src,folder:true},ignore,job,(p,s)=>pending.push([p,s]),rel=>children.push(rel))
 blocked.push(...errors)
 for(const rel of children){
 check(job)
 try{await addFolder(path.join(dest,rel))}catch(e){blocked.push(rel+' · '+e.message)}
 }
 for(const [p,s] of pending)await addFile(p,s,relative(p))
 }catch(e){check(job);blocked.push(src+' · '+e.message)}
 }
 check(job)
 const token=uid(),tree=[...dirs.values()]
 lib.importPlan={pid,root,prefix,origin,dir,trusted,files,tree,size,token,local,created:Date.now()}
 return {token,dir,size,count:files.length,create:tree.filter(x=>!x.expected).length,merged:merged.size,blocked:blocked.slice(0,150),skipped:blocked.length,sample:files.slice(0,30).map(x=>path.relative(dir,x.dest))}
}
async function commit(lib,token,job,report,native){
 const plan=lib.importPlan
 if(!plan||token!==plan.token||Date.now()-plan.created>600000)throw Error('导入预览已失效，请重新拖入')
 lib.importPlan=null
 const {pid,root,prefix,origin,dir,trusted,files,tree,size}=plan
 if(dir!==await directory(lib,pid,root,prefix)||lib.project(pid).roots.find(x=>x.id===root)?.p!==origin)throw Error('目标目录已变化，请重新拖入')
 if(plan.local){
  const current=await transferSources(lib,pid,plan.local.map(item=>item.p),{job})
  if(current.some((item,i)=>item.fid!==plan.local[i].fid||item.folder!==plan.local[i].folder))throw Error('原件已变化，请重新复制')
 }
 await validate(origin,dir,trusted)
 space(dir,size)
 const errors=[],added=[],made=[],indexed=lib.db.prepare('SELECT 1 FROM files WHERE p=?')
 const checkSource=plan.local&&localFileCheck(lib,pid)
 const insert=lib.db.prepare("INSERT INTO files(id,p,size,mtime,fid,status) VALUES(?,?,?,?,?,'')")
 const link=lib.db.prepare("INSERT INTO links(pid,id,root,rel,info,hidden) VALUES(?,?,?,?,'{}',0)")
 // Only register parents that still match the preview or that we created exclusively.
 // A failed mkdir leaves the whole branch untrusted, including an unexpected EEXIST.
 for(const {dest,expected} of tree){
 if(job.cancel)break
 try{
 await validate(origin,path.dirname(dest),trusted)
 if(!expected)await f.mkdir(dest)
 const actual=folderId(await safe(dest))
 if(expected&&actual!==expected)throw Error('合并目录已变化，请重新拖入')
 trusted.set(key(dest),actual)
 if(!expected)made.push(path.relative(origin,dest))
 }catch(e){errors.push(dest+' · '+e.message)}
 }
 if(made.length){
 const names=new Set([...(folders(lib)[root]||[]),...made])
 lib.db.prepare('INSERT OR REPLACE INTO directories VALUES(?,?)').run(root,JSON.stringify([...names]))
 }
 for(const row of files){
 if(job.cancel)break
 const {src,dest}=row
 const parent=path.dirname(dest),tmp=path.join(parent,'.foliotrace-'+uid()+'.part')
 let copied=false,owned=''
 try{
 const source=await safe(src)
 if(!source.isFile()||identity(source)!==row.identity)throw Error('源文件已变化')
 if(checkSource)checkSource(src,source)
 await validate(origin,parent,trusted)
 if(indexed.get(dest)||await existing(dest))throw Error('同名文件已跳过')
 if(job.cancel)break
 // An interruption leaves only an ignored .part. Never expose incomplete data at dest.
 await f.copyFile(src,tmp,fs.constants.COPYFILE_EXCL)
 const stage=await safe(tmp)
 if(!stage.isFile()||stage.nlink!==1n)throw Error('临时文件异常')
 owned=meta(stage).fid
 check(job)
 if(stage.size!==source.size||identity(await safe(src))!==row.identity||
    await digest(tmp,job)!==await digest(src,job)||identity(await safe(src))!==row.identity)throw Error('源文件已变化或复制校验失败')
 await validate(origin,parent,trusted)
 if(indexed.get(dest)||await existing(dest))throw Error('同名文件已跳过')
 const verified=await safe(tmp)
 if(identity(verified)!==identity(stage)||verified.nlink!==1n)throw Error('临时文件已变化')
 check(job)
 const result=await native('moveLocal',{source:tmp,target:dest})
 if(result!==true)throw Error(result?.error||'无法保存副本')
 copied=true
 await validate(origin,parent,trusted)
 const final=await safe(dest)
 if(identity(final)!==identity(stage))throw Error('目标文件已变化')
 const stat=meta(final),id=uid()
 lib.transaction(()=>{
 insert.run(id,dest,stat.size,stat.mtime,stat.fid)
 link.run(pid,id,root,path.relative(origin,dest))
 })
 added.push(id)
 if(added.length===1||added.length%20===0)report({count:added.length})
 }catch(e){errors.push(dest+' · '+(copied?'已复制，请重新扫描。':'')+(e.code==='EEXIST'?'同名文件已跳过':e.message))}
 finally{
 if(owned&&!copied)try{
 await validate(origin,parent,trusted)
 const stat=await existing(tmp)
 if(stat?.isFile()&&meta(stat).fid===owned)await f.unlink(tmp)
 }catch(e){errors.push(tmp+' · 临时文件未清理：'+e.message)}
 }
 }
 if(job.cancel)errors.push('已停止后续复制，完成的文件已保留。')
 return {first:added[0],count:added.length,folders:made.length,errors}
}
module.exports={plan,planCopy,commit}
