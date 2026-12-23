const fs=require('node:fs'),path=require('node:path')
const {inside,safe,meta,uid}=require('./catalog.cjs')
const key=p=>path.resolve(p).toLowerCase()
const missing=e=>['ENOENT','ENOTDIR'].includes(e.code)
const temp=/^\.xuye-[\da-f-]{36}\.part$/i
function observe(lib,report,busy){
 let current
 function stop(){
  if(!current)return
  clearTimeout(current.timer)
  current.job.cancel=true
  for(const w of current.handles)w.close()
  current=null
 }
 function interrupt(){if(current?.running)current.job.cancel=true}
 async function start(pid){
  stop()
  if(!pid)return false
  const roots=lib.project(pid).roots.filter(r=>r.folder)
  if(!roots.length)return false
  const s=current={pid,roots,handles:[],job:{},queue:new Map(),running:false}
  const rules=lib.data.settings.ignore.split(/[,，\n]/).filter(x=>x.trim()).map(x=>new RegExp('^'+x.trim().split('*').map(v=>v.replace(/[.*+?^$(){}|[\]\\]/g,'\\$&')).join('.*')+'$','i'))
  function failed(){
   if(s===current&&!s.failed){s.failed=true;report({watchError:pid})}
  }
  function enqueue(r,name){
   if(s!==current)return
   if(name&&name.split(path.sep).some(n=>temp.test(n)||rules.some(re=>re.test(n))))return
   const p=path.resolve(r.p,name||'')
   if(!inside(p,r.p)||inside(p,lib.base))return
   let list=s.queue.get(r)||new Set()
   if(!name||list.size>512)list=new Set([r.p])
   else if(!list.has(r.p))list.add(p)
   s.queue.set(r,list)
   schedule()
  }
  function schedule(){
   if(current!==s||s.running||!s.queue.size)return
   clearTimeout(s.timer)
   s.since??=Date.now()
   s.timer=setTimeout(run,Math.max(10,Math.min(320,1400-(Date.now()-s.since))))
  }
  async function run(){
   if(s!==current)return
   if(busy()){s.since=undefined;return schedule()}
   s.running=true;s.job={};s.since=undefined
   const batch=s.queue;s.queue=new Map()
   try{
    const changes=await collect(lib,batch,s.job)
    if(!s.job.cancel&&s===current&&apply(lib,s,changes))report({changed:pid})
   }catch(e){if(!s.job.cancel)failed()}
   finally{
    s.running=false
    if(s.job.cancel)for(const r of batch.keys())enqueue(r,'')
    schedule()
   }
  }
  for(const r of roots){
   try{
    const stat=await safe(r.p)
    if(s!==current)return false
    if(!stat.isDirectory()||inside(r.p,lib.base))throw Error('目录不可用')
    const w=fs.watch(r.p,{recursive:true,persistent:false},(_,name)=>enqueue(r,name))
    w.on('error',failed)
    s.handles.push(w)
    enqueue(r,'')
   }catch{failed()}
  }
  return !s.failed&&s===current
 }
 return {start,stop,interrupt}
}

// Gather filesystem changes before writing any catalogue rows. A foreground
// operation cancels this pass, and affected roots are reconciled again later.
async function collect(lib,batch,job){
 const found=new Map(),trees=[],lost=new Set()
 for(const [r,paths] of batch){
  const done=[]
  for(const p of [...paths].sort((a,b)=>a.length-b.length)){
   if(job.cancel)throw Error('cancel')
   if(done.some(d=>inside(p,d)))continue
   let stat
   try{stat=await safe(p)}catch(e){
    if(missing(e)&&key(p)!==key(r.p)){
     lost.add(key(p));trees.push({r,p,dirs:[]});done.push(p)
    }else if(!e.message.startsWith('不跟随链接'))throw e
    continue
   }
   function add(p,st){if(!found.has(key(p)))found.set(key(p),{p,r,...meta(st)})}
   if(stat.isFile()){add(p,stat);continue}
   if(!stat.isDirectory())continue
   done.push(p)
   const dirs=p===r.p?[]:[path.relative(r.p,p)]
   const errors=await lib.walk({p,folder:true},lib.data.settings.ignore,job,add,rel=>dirs.push(path.relative(r.p,path.join(p,rel))))
   if(!errors.length)trees.push({r,p,dirs})
  }
 }
 return {found,trees,lost}
}

function apply(lib,s,{found,trees,lost}){
 const {db}=lib,{pid,roots}=s
 const byPath=db.prepare('SELECT * FROM files WHERE p=?')
 const byId=db.prepare('SELECT f.* FROM files f JOIN links l ON l.id=f.id WHERE f.fid=? AND l.pid=? AND l.hidden<2')
 const previous=db.prepare('SELECT f.* FROM files f JOIN links l ON l.id=f.id WHERE l.pid=? AND l.root=?')
 const put=db.prepare('INSERT INTO files VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET p=excluded.p,size=excluded.size,mtime=excluded.mtime,status=excluded.status')
 const link=require('./catalog.cjs').indexLink(db)
 const relink=db.prepare('UPDATE links SET root=?,rel=? WHERE pid=? AND id=?')
 const missingFile=db.prepare("UPDATE files SET status='失联' WHERE id=? AND status!='失联'")
 const protectedPaths=new Set(db.prepare('SELECT record FROM file_moves').all().flatMap(({record})=>{
  const a=JSON.parse(record);return [key(a.source),key(a.target)]
 }))
 let changed=false
 const dirData=new Map(),groups=new Map()
 for(const {r,p,dirs} of trees){
  if(!groups.has(r.id))groups.set(r.id,[])
  groups.get(r.id).push(p)
  if(!dirData.has(r.id)){
   const before=JSON.parse(db.prepare('SELECT items FROM directories WHERE root=?').get(r.id)?.items||'[]')
   dirData.set(r.id,{before,items:before})
  }
  const d=dirData.get(r.id)
  d.items=d.items.filter(rel=>!inside(path.join(r.p,rel),p)).concat(dirs)
 }
 const knownProjects=new Map(lib.data.projects.map(x=>[x.id,x]))
 const refs=db.prepare("SELECT pid,root FROM links WHERE id=? AND root!=''")
 function move(old,file){
  const updates=[]
  for(const ref of refs.all(old.id)){
   const pr=knownProjects.get(ref.pid)
   const r=pr?.roots.find(a=>a.id===ref.root&&a.folder&&inside(file.p,a.p))||pr?.roots.find(a=>a.folder&&inside(file.p,a.p))
   if(!r)return false
   updates.push([r.id,path.relative(r.p,file.p),ref.pid,old.id])
  }
  for(const row of updates)relink.run(...row)
  return true
 }
 db.exec('CREATE INDEX IF NOT EXISTS file_identity ON files(fid)')
 lib.transaction(()=>{
  for(const [root,{before,items}] of dirData){
   const old=new Set(before)
   if(before.length===items.length&&items.every(x=>old.has(x)))continue
   db.prepare('INSERT OR REPLACE INTO directories VALUES(?,?)').run(root,JSON.stringify(items))
   changed=true
  }
  for(const [k,file] of found){
   if(protectedPaths.has(k))continue
   let old=byPath.get(file.p)
   if(!old&&!file.fid.endsWith('-0')){
    const matches=byId.all(file.fid,pid)
    const a=matches[0]
    if(matches.length===1&&!protectedPaths.has(key(a.p))&&!found.has(key(a.p))&&roots.some(r=>inside(a.p,r.p))&&!fs.existsSync(a.p)&&move(a,file))old=a
   }
   const id=old?.id||uid()
   const status=old&&old.fid!==file.fid?'身份待核对':''
   if(!old||old.p!==file.p||old.mtime!==file.mtime||old.size!==file.size||old.status!==status){
    if(old&&old.p!==file.p&&key(old.p)===k)move(old,file)
    put.run(id,file.p,file.size,file.mtime,file.fid,status);changed=true
   }
   if(link.run(pid,id,file.r.id,path.relative(file.r.p,file.p)).changes)changed=true
  }
  for(const [root,paths] of groups){
   for(const a of previous.all(pid,root)){
    if(found.has(key(a.p))||protectedPaths.has(key(a.p)))continue
    if((lost.has(key(a.p))||paths.some(p=>inside(a.p,p)))&&!fs.existsSync(a.p)&&missingFile.run(a.id).changes)changed=true
   }
  }
 })
 return changed
}
module.exports={observe}
