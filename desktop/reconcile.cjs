const fs=require('node:fs'),path=require('node:path')
const {inside,uid,indexLink}=require('./catalog.cjs')
const key=p=>path.resolve(p).toLowerCase()

// The path may have disappeared while Explorer was moving a file. Permission
// failures, missing volumes, and ambiguous hard links aren't evidence of a move.
function absent(p){
 try{fs.lstatSync(p);return false}catch(e){return e.code==='ENOENT'||e.code==='ENOTDIR'}
}
function reconcile(lib,pid,reserved,seen){
 const {db}=lib
 const projects=new Map(lib.data.projects.map(pr=>[pr.id,pr]))
 const byPath=db.prepare('SELECT * FROM files WHERE p=?')
 // Start with the physical ID index. Starting with pid scans the entire project
 // for each file, holding the live sync write lock for quadratic time.
 const byId=db.prepare("SELECT f.* FROM files f CROSS JOIN links l ON l.id=f.id WHERE f.fid=? AND l.pid=? AND l.root!='' AND l.hidden<2")
 const put=db.prepare('INSERT INTO files VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET p=excluded.p,size=excluded.size,mtime=excluded.mtime,status=excluded.status')
 const link=indexLink(db)
 const refs=db.prepare('SELECT pid,root,info FROM links WHERE id=? AND hidden<2')
 const relink=db.prepare('UPDATE links SET root=?,rel=?,info=? WHERE pid=? AND id=?')
 const dropLink=db.prepare('DELETE FROM links WHERE id=?')
 const dropFile=db.prepare('DELETE FROM files WHERE id=?')
 const roots=projects.get(pid).roots.filter(r=>r.folder)
 function move(old,file){
  const updates=[]
  for(const ref of refs.all(old.id)){
   const pr=projects.get(ref.pid)
   const info=JSON.parse(ref.info)
   const from=pr?.roots.find(r=>r.id===ref.root)
   if(from&&!from.folder)return false
   const dest=ref.root&&!info.source&&(pr?.roots.find(r=>r===from&&inside(file.p,r.p))||pr?.roots.find(r=>r.folder&&inside(file.p,r.p)))
   if(!dest&&!info.source&&ref.pid!==pid)info.source=pid
   updates.push([dest?.id||'',dest?path.relative(dest.p,file.p):path.basename(file.p),JSON.stringify(info),ref.pid,old.id])
  }
  for(const row of updates)relink.run(...row)
  return true
 }
 return function record(p,file,r){
  const k=key(p)
  if(reserved.has(k))return false
  let old=byPath.get(p)
  // Resolve the physical identity first, even when an older version has already
  // indexed the destination as a second plain file. Never merge two used IDs.
  if(r.folder&&file.single&&!file.fid.endsWith('-0')&&(!old||old.fid===file.fid)){
   const matches=byId.all(file.fid,pid).filter(x=>x.id!==old?.id)
   const a=matches[0]
   if(matches.length===1&&!reserved.has(key(a.p))&&!seen.has(key(a.p))&&
      roots.some(root=>inside(a.p,root.p)&&fs.existsSync(root.p))&&absent(a.p)&&
      (!old||lib.canMerge(old.id,pid))&&move(a,{p})){
    if(old){dropLink.run(old.id);dropFile.run(old.id)}
    old=a
   }
  }
  const id=old?.id||uid()
  const status=old&&old.fid!==file.fid?'身份待核对':''
  let changed=false
  if(!old||old.p!==p||old.mtime!==file.mtime||old.size!==file.size||old.status!==status){
   if(old&&old.p!==p&&key(old.p)===k)move(old,{p})
   put.run(id,p,file.size,file.mtime,file.fid,status)
   changed=true
  }
  return !!link.run(pid,id,r.id,r.folder?path.relative(r.p,p):path.basename(p)).changes||changed
 }
}
module.exports={reconcile,absent}
