const path=require('node:path')
const {uid,inside}=require('./catalog.cjs')

// Called only after explicit confirmation on an already removed project.
// Project data, link ownership and snapshot references commit together.
function purgeProject(lib,pid){
 const {db}=lib,data=structuredClone(lib.data)
 const removed=data.projects.find(p=>p.id===pid)
 if(!removed?.removed)throw Error('只能永久删除已移除的项目')
 for(const table of ['file_moves','explorer_ops']){
  if(!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(table))continue
  for(const row of db.prepare('SELECT record FROM '+table).all()){
   const op=JSON.parse(row.record)
   if(op.pid===pid||op.refs?.includes(pid))throw Error('项目有未完成的文件移动，请先连接原磁盘并重新扫描')
  }
 }
 data.projects=data.projects.filter(p=>p.id!==pid)
 const projects=new Map(data.projects.map(p=>[p.id,p]))
 data.recent=data.recent.filter(x=>x.pid!==pid)
 data.exports=data.exports.filter(x=>x.pid!==pid)
 data.edges=data.edges.filter(x=>x.pid!==pid)
 const versions=lib.versions()
 const owned=new Map(versions.filter(v=>v.pid===pid).map(v=>[v.id,v]))
 const retained=new Map()
 const keepIds=new Set()
 // Transfer only the referenced items. Different projects may use different
 // subsets of one snapshot. The vault content itself remains deduplicated.
 function preserve(pr,item){
  const v=owned.get(item.ver)
  if(!v)return
  const source=v.items.find(i=>i.id===item.id)
  if(!source)throw Error('其他项目引用的快照不完整，请先核对资料库')
  const key=pr.id+':'+v.id
  if(!retained.has(key))retained.set(key,{id:uid(),pid:pr.id,title:v.title,time:v.time,eventId:'',items:[]})
  const copy=retained.get(key)
  if(!copy.items.some(i=>i.id===item.id))copy.items.push({...source,source:undefined,formerSource:true,root:''})
  item.ver=copy.id
 }
 for(const pr of data.projects){
  pr.related=(pr.related||[]).filter(id=>id!==pid)
  for(const e of pr.events||[])for(const item of e.items||[])preserve(pr,item)
 }
 for(const item of data.recent)if(projects.has(item.pid))preserve(projects.get(item.pid),item)
 const roots=new Set(data.projects.flatMap(p=>p.roots.map(r=>r.id)))
 const removedRoots=[...removed.roots,...(removed.detachedDirs||[])].filter(r=>!roots.has(r.id))
 lib.transaction(()=>{
  const update=db.prepare('UPDATE links SET root=?,rel=?,info=? WHERE pid=? AND id=?')
  const rows=db.prepare("SELECT l.*,f.p FROM links l JOIN files f ON l.id=f.id WHERE l.pid<>? AND l.info<>'{}'").all(pid)
  for(const row of rows){
   const info=JSON.parse(row.info),pr=projects.get(row.pid)
   if(!pr||info.source!==pid&&!owned.has(info.ver))continue
   const item={id:row.id,ver:info.ver}
   preserve(pr,item)
   info.ver=item.ver
   if(info.source===pid){
    delete info.source
    if(!info.ver&&!row.root&&row.hidden<2){
     // Keep a live external file independently usable without linking its siblings.
     let root=pr.roots.find(r=>r.folder?inside(row.p,r.p):path.relative(row.p,r.p)==='')
     if(!root){root={id:uid(),p:row.p,folder:false};pr.roots.push(root)}
     row.root=root.id
     row.rel=root.folder?path.relative(root.p,row.p):path.basename(row.p)
    }
   }
   update.run(row.root,row.rel,JSON.stringify(info),row.pid,row.id)
  }
  const drop=db.prepare('DELETE FROM versions WHERE id=?')
  for(const id of owned.keys())drop.run(id)
  const insert=db.prepare('INSERT INTO versions(id,data) VALUES(?,?)')
  const adjust=db.prepare('UPDATE versions SET data=? WHERE id=?')
  const added=new Set([...retained.values()].map(v=>v.id))
  for(const v of [...versions.filter(v=>v.pid!==pid),...retained.values()]){
   let changed=false
   for(const i of v.items){
    keepIds.add(i.id)
    if(i.source===pid){delete i.source;i.formerSource=true;changed=true}
   }
   if(added.has(v.id))insert.run(v.id,JSON.stringify(v))
   else if(changed)adjust.run(JSON.stringify(v),v.id)
  }
  const linked=db.prepare('SELECT id FROM links WHERE pid=?').all(pid)
  db.prepare('DELETE FROM links WHERE pid=?').run(pid)
  const dropFile=db.prepare('DELETE FROM files WHERE id=? AND NOT EXISTS (SELECT 1 FROM links WHERE id=files.id)')
  const forgotten=new Set()
  for(const {id} of linked)if(!keepIds.has(id)&&dropFile.run(id).changes)forgotten.add(id)
  data.public=data.public.filter(id=>!forgotten.has(id))
  data.edges=data.edges.filter(e=>!forgotten.has(e.a)&&!forgotten.has(e.b))
  const dropRoot=db.prepare('DELETE FROM directories WHERE root=?')
  for(const r of removedRoots)dropRoot.run(r.id)
  db.prepare('UPDATE state SET data=? WHERE id=1').run(JSON.stringify(data))
 })
 lib.data=data
 for(const r of removedRoots)lib.unavailable.delete(r.id)
 lib.pending.clear();lib.importPlan=lib.movePlan=null
 return {retained:retained.size}
}
module.exports={purgeProject}
