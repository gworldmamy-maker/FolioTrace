const fs=require('node:fs'),path=require('node:path')
const {inside,safe,meta}=require('./catalog.cjs')
const {reconcile,absent}=require('./reconcile.cjs')
const key=p=>path.resolve(p).toLowerCase()
const missing=e=>['ENOENT','ENOTDIR'].includes(e.code)
const temp=/^\.foliotrace-[\da-f-]{36}\.part$/i
function observe(lib,report,busy){
 let current
 function stop(){
  if(!current)return
  clearTimeout(current.timer)
  clearInterval(current.probe)
  current.job.cancel=true
  for(const w of current.handles.values())w.close()
  current=null
 }
 function interrupt(){if(current?.running)current.job.cancel=true}
 async function start(pid){
  stop()
  if(!pid)return false
  const roots=lib.project(pid).roots
  if(!roots.length)return false
  const s=current={pid,roots,handles:new Map(),job:{},queue:new Map(),running:false}
  const rules=lib.data.settings.ignore.split(/[,，\n]/).filter(x=>x.trim()).map(x=>new RegExp('^'+x.trim().split('*').map(v=>v.replace(/[.*+?^$(){}|[\]\\]/g,'\\$&')).join('.*')+'$','i'))
  function failed(){
   if(s===current&&!s.failed){s.failed=true;report({watchError:pid})}
  }
  function enqueue(r,name){
   if(s!==current)return
   if(r.folder&&name&&name.split(path.sep).some(n=>temp.test(n)||rules.some(re=>re.test(n))))return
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
  // A watch on a folder cannot reliably report movement of the root itself.
  // Probe roots only, including individually linked files, without scanning subtrees.
  const handles=s.handles,stamps=new Map()
  async function probe(){
   if(s.checking||s!==current||busy())return
   s.checking=true
   try{
    for(const r of roots){
     let stat
     try{stat=await safe(r.p)}catch{}
     if(s!==current||busy())return
     if(!stat||(r.folder?!stat.isDirectory():!stat.isFile())){
      handles.get(r)?.close();handles.delete(r);stamps.delete(r)
      if(!lib.unavailable.has(r.id)&&lib.markUnavailable(pid,r))report({changed:pid})
      continue
     }
     const stamp=r.folder?meta(stat).fid:[stat.ino,stat.mtimeNs,stat.size].join(':')
     if(stamps.get(r)===stamp&&(!lib.unavailable.has(r.id)||s.running||s.queue.has(r)))continue
     stamps.set(r,stamp)
     if(r.folder&&!inside(r.p,lib.base)){
      handles.get(r)?.close()
      try{
       const w=fs.watch(r.p,{recursive:true,persistent:false},(_,name)=>enqueue(r,name))
       w.on('error',()=>{if(handles.get(r)===w){stamps.delete(r);failed()}})
       handles.set(r,w)
      }catch{failed()}
     }
     enqueue(r,'')
    }
   }finally{s.checking=false}
  }
  await probe()
  if(s!==current)return false
  s.probe=setInterval(()=>probe().catch(failed),3000)
  s.probe.unref()
  return !s.failed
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
   function add(p,st){if(!found.has(key(p)))found.set(key(p),{p,r,...meta(st),single:st.nlink===1n})}
   if(stat.isFile()){if(!r.folder||key(p)!==key(r.p))add(p,stat);continue}
   if(!r.folder)continue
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
 const previous=db.prepare('SELECT f.* FROM files f JOIN links l ON l.id=f.id WHERE l.pid=? AND l.root=?')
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
 const record=reconcile(lib,pid,protectedPaths,found)
 lib.transaction(()=>{
  for(const [root,{before,items}] of dirData){
   const old=new Set(before)
   if(before.length===items.length&&items.every(x=>old.has(x)))continue
   db.prepare('INSERT OR REPLACE INTO directories VALUES(?,?)').run(root,JSON.stringify(items))
   changed=true
  }
  for(const file of found.values()){
   if(record(file.p,file,file.r))changed=true
   if(!file.r.folder&&lib.unavailable.delete(file.r.id))changed=true
  }
  for(const {r,p} of trees)if(p===r.p&&lib.unavailable.delete(r.id))changed=true
  for(const [root,paths] of groups){
   for(const a of previous.all(pid,root)){
    if(found.has(key(a.p))||protectedPaths.has(key(a.p)))continue
    if((lost.has(key(a.p))||paths.some(p=>inside(a.p,p)))&&absent(a.p)&&missingFile.run(a.id).changes)changed=true
   }
  }
 })
 return changed
}
module.exports={observe}
