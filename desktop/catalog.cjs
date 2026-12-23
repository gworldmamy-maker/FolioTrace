const fs=require('node:fs'), f=fs.promises, path=require('node:path'), {DatabaseSync}=require('node:sqlite')
const {randomUUID:uid,createHash}=require('node:crypto')
const {execFileSync}=require('node:child_process')
const {pipeline}=require('node:stream/promises')
const schema=1
const driveArgs=()=>[path.join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe'),['-NoProfile','-NonInteractive','-Command',"[IO.DriveInfo]::GetDrives() | Where-Object { $_.DriveType -in 'Fixed','Removable','CDRom','Ram' } | ForEach-Object { $_.Name.Substring(0,2) }"],{windowsHide:true,encoding:'utf8',timeout:15000}]
const letters=s=>s.toUpperCase().split(/\s+/)
const drives=()=>process.platform==='win32'?letters(execFileSync(...driveArgs())):[]
let preparing
async function prepareDrives(){
 if(process.platform!=='win32'||local)return
 preparing??=require('node:util').promisify(require('node:child_process').execFile)(...driveArgs())
  .then(({stdout})=>{local??=letters(stdout)}).finally(()=>{preparing=null})
 await preparing
}
let local
function drive(p) {
 if(!path.isAbsolute(p)||process.platform==='win32'&&(!/^[a-z]:\\/i.test(p)||p.slice(2).includes(':')||!(local??=drives()).includes(p.slice(0,2).toUpperCase())))throw Error('仅支持本地磁盘，路径不可用 '+p)
 return path.normalize(p)
}
function inside(p,dir){let r=path.relative(dir,p);return r===''||!(r==='..'||r.startsWith('..'+path.sep)||path.isAbsolute(r))}
async function safe(p){
 if(!local)await prepareDrives()
 p=drive(p)
 let s=path.parse(p).root,stat
 for(let part of p.slice(s.length).split(path.sep).filter(Boolean)){
  s=path.join(s,part);stat=await f.lstat(s,{bigint:true})
  if(stat.isSymbolicLink())throw Error('不跟随链接 '+s)
 }
 return stat||f.stat(s,{bigint:true})
}
function clean(name){return name.replace(/[<>:"/\\|?*\x00-\x1f]/g,'_').replace(/[. ]+$/,'').replace(/^(con|prn|aux|nul|com\d|lpt\d)(?=\.|$)/i,'_$1').replace(/^\.+$/,'')||'未命名'}
function join(dir,rel){
 if(!rel||rel.split(/[\\/]/).some(x=>clean(x)!==x))throw Error('清单路径无效')
 let p=path.join(dir,rel)
 if(!inside(p,dir))throw Error('超出目录范围')
 return p
}
const stamp=()=>new Date().toISOString().replace(/[:.]/g,'-').slice(0,19)+'-'+uid().slice(0,5)
function meta(st){return {size:Number(st.size),mtime:Number(st.mtimeMs),fid:st.dev+'-'+st.ino}}
function check(job){if(job?.cancel)throw Error('任务已取消')}
function space(dir,n){let s=fs.statfsSync(dir);if(s.bavail*s.bsize<n)throw Error('磁盘剩余空间不足')}
async function digest(p,job){
 let h=createHash('sha256')
 for await(const buf of fs.createReadStream(p)){check(job);h.update(buf)}
 return h.digest('hex')
}
async function copy(src,dst,job,expect){
 let a=await safe(src)
 if(!a.isFile())throw Error('无效文件 '+src)
 await f.mkdir(path.dirname(dst),{recursive:true})
 let h=createHash('sha256')
 await pipeline(fs.createReadStream(src),async function*(input){for await(let b of input){check(job);h.update(b);yield b}},fs.createWriteStream(dst,{flags:'wx'}))
 let hash=h.digest('hex'),b=await safe(src)
 if(a.mtimeNs!==b.mtimeNs||a.ino!==b.ino||a.size!==b.size||expect&&expect!==hash||hash!==await digest(dst,job)||!expect&&hash!==await digest(src,job))throw Error('文件已变化或校验失败 '+src)
 return hash
}
// Bit 2 records a detached source. Restore the previous visibility on rebind.
function indexLink(db){
 return db.prepare(`INSERT INTO links(pid,id,root,rel,info,hidden) VALUES(?,?,?,?,'{}',0)
 ON CONFLICT(pid,id) DO UPDATE SET root=excluded.root,rel=excluded.rel,hidden=links.hidden-2
 WHERE links.hidden IN (2,3)`)
}
const defaults=()=>({cats:['工程项目','论文与科研','网站与个人作品'].map(name=>({id:uid(),name})),projects:[],recent:[],settings:{ignore:'.git,node_modules,~$*'},public:[],edges:[],exports:[]})
class Catalog{
 constructor(dir,base=dir){
 this.dir=dir;this.base=base;this.vault=path.join(dir,'vault');this.temp=path.join(dir,'cache')
 for(let d of [dir,this.vault,this.temp])fs.mkdirSync(d,{recursive:true})
 this.db=new DatabaseSync(path.join(dir,'catalog.sqlite'))
 try{
 this.db.exec("PRAGMA busy_timeout=900;PRAGMA foreign_keys=ON;PRAGMA journal_mode=WAL;PRAGMA synchronous=FULL;")
 // Take a short write reservation before reading state, so a previous instance
 // finishing a sync cannot leave us with an out-of-date in-memory catalogue.
 this.transaction(()=>{
 const version=this.db.prepare('pragma user_version').get().user_version
 if(version>schema)throw Error('请使用新版FolioTrace')
 this.db.exec('CREATE TABLE IF NOT EXISTS directories(root TEXT PRIMARY KEY,items TEXT);CREATE TABLE IF NOT EXISTS state(id INTEGER PRIMARY KEY, data TEXT NOT NULL); CREATE TABLE IF NOT EXISTS files(id TEXT PRIMARY KEY,p TEXT UNIQUE COLLATE NOCASE, size INTEGER,mtime INTEGER,fid TEXT,status TEXT); CREATE TABLE IF NOT EXISTS links(pid TEXT,id TEXT REFERENCES files(id),root TEXT,rel TEXT,info TEXT,hidden INTEGER DEFAULT 0,PRIMARY KEY(pid,id)); CREATE TABLE IF NOT EXISTS versions(id TEXT PRIMARY KEY,data TEXT NOT NULL);')
 if(version<schema)this.db.exec('PRAGMA user_version=1')
 this.db.exec('CREATE INDEX IF NOT EXISTS file_identity ON files(fid);CREATE INDEX IF NOT EXISTS links_by_file ON links(id)')
 const state=this.db.prepare('SELECT data FROM state WHERE id=1').get()
 if(state)this.data=JSON.parse(state.data)
 else this.save(defaults())
 })
 this.pending=new Map();this.unavailable=new Set()
 for(let t of fs.readdirSync(this.temp))if(/^[\da-f-]{36}\.part$/.test(t))fs.rmSync(path.join(this.temp,t),{force:true})
 }catch(e){this.db.close();throw e}
 }
 close(){this.db.close()}
 save(data){let json=JSON.stringify(data);this.db.prepare('INSERT OR REPLACE INTO state VALUES(1,?)').run(json);this.data=JSON.parse(json)}
 project(pid){let p=this.data.projects.find(x=>x.id===pid);if(!p)throw Error('项目不存在');return p}
 file(id){let x=this.db.prepare('SELECT * FROM files WHERE id=?').get(id);if(!x)throw Error('资料不存在');return x}
 list(){return this.db.prepare('SELECT f.*,l.pid,l.root,l.rel,l.info,l.hidden FROM links l JOIN files f ON f.id=l.id').all().map(({info,...x})=>({...x,...JSON.parse(info),name:path.basename(x.p)}))}
 versions(){return this.db.prepare('SELECT data FROM versions ORDER BY rowid DESC').all().map(x=>JSON.parse(x.data))}
 info(pid,ids,patch){this.transaction(()=>{
 let read=this.db.prepare('SELECT info,hidden FROM links WHERE pid=? AND id=?'),write=this.db.prepare('UPDATE links SET info=?,hidden=coalesce(?,hidden) WHERE pid=? AND id=?')
 let {hidden,addGroup,...rest}=patch
 for(let id of ids){
 const record=read.get(pid,id)
 if(!record||record.hidden>=2)throw Error('请先重新关联资料来源')
 let a=JSON.parse(record.info);if(addGroup)a.groups=[...new Set([...(a.groups||[]),addGroup])]
 write.run(JSON.stringify({...a,...rest}),hidden??null,pid,id)
 }
 })}
 reference(pid,id,source,ver){
 this.project(pid);let x=this.file(id)
 if(ver){if(!this.versions().some(v=>v.id===ver&&v.pid===source))throw Error('快照不属于所选来源项目');this.resolve(id,ver)}
 if(!this.db.prepare('SELECT 1 FROM links WHERE pid=? AND id=?').get(source,id))throw Error('来源无效')
 let prev=this.db.prepare('SELECT info FROM links WHERE pid=? AND id=?').get(pid,id)
 this.db.prepare('INSERT INTO links(pid,id,root,rel,info) VALUES(?,?,?,?,?) ON CONFLICT(pid,id) DO UPDATE SET hidden=0,info=excluded.info').run(pid,id,'',path.basename(x.p),JSON.stringify({...JSON.parse(prev?.info||'{}'),source,ver}))
 }
 detach(pid,root){
 const data=structuredClone(this.data),pr=data.projects.find(p=>p.id===pid)
 const source=pr?.roots.find(r=>r.id===root)
 if(!source)throw Error('此关联已失效，请刷新项目')
 pr.roots=pr.roots.filter(r=>r.id!==root)
 const rows=this.db.prepare('SELECT l.id,l.hidden,l.info,f.p FROM links l JOIN files f ON l.id=f.id WHERE l.pid=? AND l.root=?').all(pid,root)
 const change=this.db.prepare('UPDATE links SET root=?,rel=?,hidden=? WHERE pid=? AND id=?')
 let removed=0,retained=0
 // Restore folder node identity if the user later attaches this path again.
 const used=[...(pr.boards||[]),...(pr.removedBoards||[])].some(b=>b.nodes.some(n=>n.dir===root))
 if(used)pr.detachedDirs=[...(pr.detachedDirs||[]).filter(d=>d.id!==root),source]
 const previous=this.data
 try{
 this.transaction(()=>{
  for(const row of rows){
   const cross=JSON.parse(row.info).source
   const dest=!cross&&pr.roots.find(r=>r.folder?inside(row.p,r.p):path.relative(r.p,row.p)==='')
   if(dest||cross){
    change.run(dest?.id||'',dest?.folder?path.relative(dest.p,row.p):path.basename(row.p),row.hidden,pid,row.id)
    if(!row.hidden)retained++
   }else{
    change.run('',path.basename(row.p),row.hidden|2,pid,row.id)
    if(!row.hidden)removed++
   }
  }
  if(!data.projects.some(p=>p.roots.some(r=>r.id===root)))this.db.prepare('DELETE FROM directories WHERE root=?').run(root)
  this.save(data)
 })
 }catch(e){this.data=previous;throw e}
 this.movePlan=this.importPlan=null
 this.pending.clear()
 return {removed,retained}
 }
 renameGroup(pid,name,next){
 let data=structuredClone(this.data),p=data.projects.find(x=>x.id===pid)
 if(!p?.groups.includes(name))throw Error('找不到此分组')
 if(next!==null&&(!next||p.groups.includes(next)))throw Error('分组名重复或为空')
 p.groups=p.groups.map(x=>x===name?next:x).filter(x=>x!==null)
 this.transaction(()=>{
 let write=this.db.prepare('UPDATE links SET info=? WHERE pid=? AND id=?')
 for(let a of this.db.prepare('SELECT id,info FROM links WHERE pid=?').all(pid)){
 let o=JSON.parse(a.info)
 if(o.groups?.includes(name)){o.groups=o.groups.map(x=>x===name?next:x).filter(x=>x!==null);write.run(JSON.stringify(o),pid,a.id)}
 }
 this.save(data)
 })
 }
 checkOutput(dir){
 if(inside(dir,this.base)||this.data.projects.some(p=>p.roots.some(r=>r.folder&&inside(dir,r.p))))throw Error('请选择资料库和项目原始目录之外的位置，避免重复索引备份或交付包。')
 }
 transaction(fn){this.db.exec('BEGIN IMMEDIATE');try{fn();this.db.exec('COMMIT')}catch(e){this.db.exec('ROLLBACK');throw e}}
 resolve(id,v){
 if(!v)return this.file(id).p
 let item=JSON.parse(this.db.prepare('SELECT data FROM versions WHERE id=?').get(v)?.data||'{}').items?.find(i=>i.id===id)
 if(!item||!/^[0-9a-f]{64}$/.test(item.hash))throw Error('留存记录无效')
 return path.join(this.vault,item.hash)
 }
 async inspect(paths){
 local=drives()
 const out=[]
 for(let p of paths){
 let st=await safe(p)
 if(inside(p,this.base))throw Error('不能导入应用数据')
 out.push({id:uid(),p,folder:st.isDirectory()})
 }
 return out
 }
 async walk(root,ignore,job,visit,onFolder){
 let st=await safe(root.p),stack=[root.p],errors=[]
 if(!st.isDirectory()){if(root.folder)throw Error('目录已变化');await visit(root.p,st);return errors}
 let rules=ignore.split(/[,，\n]/).filter(x=>x.trim()).map(x=>new RegExp('^'+x.trim().split('*').map(v=>v.replace(/[.*+?^$(){}|[\]\\]/g,'\\$&')).join('.*')+'$','i'))
 while(stack.length){
 check(job);let d=stack.pop()
 try{
 for await(let entry of await f.opendir(d,{bufferSize:128})){
 check(job);let p=path.join(d,entry.name)
 if(/^\.foliotrace-[a-f0-9-]{36}\.part$/i.test(entry.name)||entry.isSymbolicLink()||inside(p,this.base)||inside(p,this.dir)||rules.some(r=>r.test(entry.name)))continue
 try{
 if(entry.isDirectory()){onFolder?.(path.relative(root.p,p));stack.push(p);continue}
 let s=await f.lstat(p,{bigint:true})
 if(s.isFile())await visit(p,s)
 }catch(e){check(job);errors.push(e.message)}
 }
 }catch(e){check(job);errors.push(e.message)}
 }
 return errors
 }
 markUnavailable(pid,r){
 const changed=!this.unavailable.has(r.id)
 this.unavailable.add(r.id)
 const result=this.db.prepare("UPDATE files SET status='离线' WHERE status!='离线' AND id IN (SELECT id FROM links WHERE pid=? AND root=?)").run(pid,r.id)
 return changed||!!result.changes
 }
 async checkRoots(){
 let changed=false
 if(!local)await prepareDrives()
 const initial=this.data
 for(let pr of this.data.projects.filter(a=>!a.removed))for(let r of pr.roots){
 try{
 const stat=await safe(r.p)
 if(r.folder?!stat.isDirectory():!stat.isFile())throw Error()
 if(initial!==this.data)return changed
 if(this.unavailable.delete(r.id))changed=true
 }catch{
 if(initial!==this.data)return changed
 if(this.markUnavailable(pr.id,r))changed=true
 }
 }
 return changed
 }
 async scan(pid,job,report,estimate=false,selected){
 const pending=estimate?[]:this.retryMoves?.()||[]
 const reserved=new Set(pending.flatMap(a=>[a.source.toLowerCase(),a.target.toLowerCase()]))
 let roots=selected||this.project(pid).roots, count=0,errors=[],seen=new Set(),batch=[]
 for(const row of pending)if(row.refs.includes(pid)||roots.some(r=>inside(row.target,r.p)||inside(row.source,r.p)))errors.push('移动待核对，暂不重复索引 '+row.target+' · '+row.reason+'，处理后请重新扫描')
 local=drives()
 const record=!estimate&&require('./reconcile.cjs').reconcile(this,pid,reserved,seen)
 const flush=()=>{
 if(!estimate)this.transaction(()=>{
 for(let [p,s,r] of batch)record(p,s,r)
 })
 batch=[];report({count,estimate})
 }
 for(let r of roots){
 check(job)
 try{
 const directories=[]
 let err=await this.walk(r,this.data.settings.ignore,job,async(p,s)=>{
 let key=p.toLowerCase();if(seen.has(key)||reserved.has(key))return;seen.add(key)
 count++;batch.push([p,{...meta(s),single:s.nlink===1n},r])
 if(batch.length===250||count===25)flush()
 },dir=>directories.push(dir))
 flush();errors.push(...err)
 if(!estimate&&!err.length){
 this.unavailable.delete(r.id)
 this.db.prepare('INSERT OR REPLACE INTO directories(root,items) VALUES(?,?)').run(r.id,JSON.stringify(directories))
 let old=this.db.prepare('SELECT f.* FROM files f JOIN links l ON f.id=l.id WHERE pid=? AND root=?').all(pid,r.id)
 let mark=this.db.prepare('UPDATE files SET status=? WHERE id=?')
 for(let a of old)if(!seen.has(a.p.toLowerCase())){check(job);try{await safe(a.p);if(a.status==='离线')mark.run('',a.id)}catch{mark.run('失联',a.id)}}
 }
 }catch(e){
 check(job)
 if(estimate||!['ENOENT','ENOTDIR'].includes(e.code))errors.push(r.p+' · '+e.message)
 if(!estimate)this.markUnavailable(pid,r)
 }
 }
 return {count,errors}
 }
 canMerge(id,pid){
 let refs=this.db.prepare('SELECT pid,info,hidden FROM links WHERE id=?').all(id)
 return refs.length===1&&refs[0].pid===pid&&!refs[0].hidden&&refs[0].info==='{}'&&!JSON.stringify(this.data).includes(id)&&!this.db.prepare('SELECT 1 FROM versions WHERE instr(data,?)>0').get(id)
 }
 async map(pid,root,to,id){
 local=drives()
 let list=id?[{...this.file(id),rel:path.basename(to)}]:this.db.prepare('SELECT f.*,l.rel FROM links l JOIN files f ON f.id=l.id WHERE pid=? AND root=?').all(pid,root)
 const matches=[],missing=[]
 for(let a of list){
 let p=id?to:join(to,a.rel)
 try{
 let s=await safe(p);if(!s.isFile())throw Error()
 let b=meta(s),exists=this.db.prepare('SELECT id FROM files WHERE p=?').get(p)
 if(exists&&exists.id!==a.id){
 if(a.fid!==b.fid||!this.canMerge(exists.id,pid))throw Error('目标已有独立引用')
 b.duplicate=exists.id
 }
 matches.push({...b,id:a.id,old:a.p,p,rel:a.rel,reason:b.fid===a.fid?'文件 ID 一致':a.size===b.size&&a.mtime===b.mtime?'大小及时间一致，请核对':'身份变化，请核对'})
 }catch{missing.push(a.p)}
 }
 let token=uid();this.pending.set(token,{matches,pid,root,to,id});return {token,matches,missing}
 }
 remap(token,ids){
 let {matches,pid,root,to,id}=this.pending.get(token),data=structuredClone(this.data)
 this.transaction(()=>{
 let pr=data.projects.find(p=>p.id===pid)
 if(!id)pr.roots.find(r=>r.id===root).p=to
 for(let a of matches)if(ids.includes(a.id)){
 let stat=fs.lstatSync(a.p,{bigint:true})
 if(!stat.isFile()||meta(stat).fid!==a.fid)throw Error('预览后目标已变化，请重新选择')
 if(a.duplicate){
 if(!this.canMerge(a.duplicate,pid))throw Error('新索引已有独立引用，无法合并')
 this.db.prepare('DELETE FROM links WHERE id=?').run(a.duplicate)
 this.db.prepare('DELETE FROM files WHERE id=?').run(a.duplicate)
 }
 this.db.prepare("UPDATE files SET p=?,size=?,mtime=?,fid=?,status='' WHERE id=?").run(a.p,a.size,a.mtime,a.fid,a.id)
 if(id){
 let previous=pr.roots.find(r=>r.p===a.old&&!r.folder)
 if(previous)previous.p=a.p
 let r=pr.roots.find(r=>r.folder&&inside(a.p,r.p))||previous
 if(!r){r={id:uid(),p:a.p,folder:false};pr.roots.push(r)}
 this.db.prepare('UPDATE links SET root=?,rel=? WHERE pid=? AND id=?').run(r.id,r.folder?path.relative(r.p,a.p):a.rel,pid,a.id)
 }else this.db.prepare('UPDATE links SET rel=? WHERE pid=? AND id=?').run(a.rel,pid,a.id)
 }
 this.save(data)
 });if(root)this.unavailable.delete(root);this.pending.delete(token)
 }


 async snapshot(pid,title,eventId,items,job,report){
 let pr=this.project(pid),event=pr.events.find(e=>e.id===eventId)
 let v={id:uid(),pid,title,eventId,occurred:event?.date,retro:!!event?.retro,items:[]}
 if(!items.length)throw Error('请选择资料')
 if(event&&(!event.date||event.date<new Date().toLocaleDateString('sv-SE')))v.retro=true
 space(this.vault,items.reduce((n,i)=>n+this.file(i.id).size,0))
 for(let i of items){
 check(job)
 let a=this.file(i.id)
 if(!i.ver&&(a.status==='身份待核对'||a.fid!==meta(await safe(a.p)).fid))throw Error('文件身份变化，请在资料页重新定位并核对后再留存 '+a.p)
 let l=this.db.prepare('SELECT * FROM links WHERE pid=? AND id=?').get(pid,i.id)
 if(!l)throw Error('无效引用')
 let tmp=path.join(this.temp,uid()+'.part'),src=this.resolve(i.id,i.ver)
 let prev=i.ver?this.versions().find(x=>x.id===i.ver).items.find(x=>x.id===i.id):null
 try{
 let hash=await copy(src,tmp,job,i.ver?path.basename(src):undefined)
 let obj=path.join(this.vault,hash)
 if(fs.existsSync(obj)){if(await digest(obj,job)!==hash)throw Error('已有快照损坏 '+hash)}
 else await f.rename(tmp,obj)
 let info=JSON.parse(l.info)
 v.items.push({id:i.id,name:prev?.name||path.basename(a.p),rel:prev?.rel||l.rel,root:l.root,origin:pr.roots.find(r=>r.id===l.root)?.p||path.dirname(a.p),groups:info.groups||[],role:i.role,locator:i.locator,source:info.source,hash,size:(await f.stat(obj)).size})
 report({count:v.items.length})
 }finally{await f.rm(tmp,{force:true})}
 }
 check(job);v.time=Date.now();this.db.prepare('INSERT INTO versions VALUES(?,?)').run(v.id,JSON.stringify(v));return v
 }
 async verify(id,job,report){
 let items=this.versions().find(v=>v.id===id).items, count=0
 for(let a of items){
 if(await digest(this.resolve(a.id,id),job)!==a.hash)throw Error('校验失败 '+a.name)
 report({count:++count})
 }
 return count
 }
 async deliver(dir,id,ids,job,report){
 let v=this.versions().find(x=>x.id===id),items=v.items.filter(x=>ids.includes(x.id))
 if(!items.length)throw Error('请明确勾选对外资料')
 await safe(dir);this.checkOutput(dir);space(dir,items.reduce((s,i)=>s+i.size,0))
 let name=stamp(),work=path.join(dir,'.生成中-'+name),out=path.join(dir,'交付包-'+name)
 await f.mkdir(work)
 let files=[]
 for(let a of items){
 let rel=String(files.length+1).padStart(3,'0')+'/'+a.rel.split(/[\\/]/).map(clean).join('/')
 await copy(this.resolve(a.id,id),join(work,rel),job,a.hash)
 files.push({path:rel,bytes:a.size,sha256:a.hash})
 report({count:files.length})
 }
 check(job);await f.writeFile(path.join(work,'交付清单.json'),JSON.stringify(files,null,2),{flag:'wx'})
 await f.rename(work,out)
 this.data.exports.unshift({id:uid(),pid:v.pid,vid:id,time:Date.now(),out,files})
 this.save(this.data);return out
 }
 async backup(dir,include,job,report){
 await safe(dir);this.checkOutput(dir)
 let name=stamp(),work=path.join(dir,'.备份中-'+name),out=path.join(dir,'FolioTrace备份-'+name)
 await f.mkdir(work)
 let dbfile=path.join(work,'catalog.sqlite')
 await require('node:sqlite').backup(this.db,dbfile)
 let db=new DatabaseSync(dbfile,{readOnly:true}),obj=new Set(),originals=[]
 try{
 for(let v of db.prepare('SELECT data FROM versions').all())for(let a of JSON.parse(v.data).items)obj.add(a.hash)
 if(include)originals=db.prepare('SELECT DISTINCT f.* FROM files f JOIN links l ON f.id=l.id WHERE l.hidden=0').all()
 }finally{db.close()}
 let files=[{rel:'catalog.sqlite',hash:await digest(dbfile,job)}],failed=[]
 for(let h of obj){
 let rel='vault/'+h
 files.push({rel,hash:await copy(join(this.dir,rel),join(work,rel),job,h)})
 report({count:files.length})
 }
 for(let a of originals){
 let rel='originals/'+a.id+'/'+clean(path.basename(a.p))
 try{files.push({rel,id:a.id,hash:await copy(a.p,join(work,rel),job)})}
 catch(e){check(job);failed.push(e.message)}
 report({count:files.length})
 }
 check(job);await f.writeFile(path.join(work,'backup.json'),JSON.stringify({schema,files,include,failed},null,2))
 await f.rename(work,out);return {out,failed,originals:files.length-1-obj.size,objects:obj.size}
 }
 async recover(dir,job,report){
 await safe(path.join(dir,'backup.json'))
 let manifest=JSON.parse(await f.readFile(path.join(dir,'backup.json'),'utf8'))
 if(manifest.schema!==schema||manifest.files[0].rel!=='catalog.sqlite')throw Error('备份结构不兼容')
 let target=path.join(this.base,'恢复-'+stamp()),count=0,has=new Set()
 await f.mkdir(target)
 for(let a of manifest.files){
 if(!/^(catalog\.sqlite|vault\/[0-9a-f]{64}|originals\/[a-f0-9-]{36}\/[^/\\]+)$/.test(a.rel)||!/^[0-9a-f]{64}$/.test(a.hash))throw Error('备份清单不合法')
 await copy(join(dir,a.rel),join(target,a.rel),job,a.hash);has.add(a.hash);report({count:++count})
 }
 let db=new DatabaseSync(path.join(target,'catalog.sqlite'))
 db.exec('PRAGMA trusted_schema=OFF; PRAGMA foreign_keys=ON')
 let missing=[],moved=0
 try{
 if(db.prepare('PRAGMA integrity_check').get().integrity_check!=='ok'||db.prepare('PRAGMA user_version').get().user_version!==schema||db.prepare('PRAGMA foreign_key_check').all().length)throw Error('数据库校验失败')
 let data=JSON.parse(db.prepare('SELECT data FROM state WHERE id=1').get().data)
 if(!Array.isArray(data.projects))throw Error('无效库')
 for(let v of db.prepare('SELECT data FROM versions').all())for(let a of JSON.parse(v.data).items)if(!has.has(a.hash)||!fs.existsSync(join(target,'vault/'+a.hash)))throw Error('缺少快照对象 '+a.name)
 let orig=new Map(manifest.files.filter(a=>a.rel.startsWith('originals/')).map(a=>[a.id,a.rel]))
 for(let a of db.prepare('SELECT * FROM files').all()){
 check(job)
 try{let now=meta(await safe(a.p));if(a.fid!==now.fid)db.prepare("UPDATE files SET status='身份待核对' WHERE id=?").run(a.id)}catch{
 if(orig.has(a.id)){
 let p=join(target,orig.get(a.id)),s=meta(await safe(p))
 db.prepare("UPDATE files SET p=?,fid=?,size=?,mtime=?,status='' WHERE id=?").run(p,s.fid,s.size,s.mtime,a.id)
 for(let link of db.prepare('SELECT pid,root FROM links WHERE id=?').all(a.id)){
 let project=data.projects.find(pr=>pr.id===link.pid)
 if(!project||!link.root)continue
 let original=project.roots.find(r=>r.id===link.root)
 let restored={id:uid(),p,folder:false,restored:true}
 project.roots.push(restored)
 db.prepare('UPDATE links SET root=?,rel=? WHERE pid=? AND id=?').run(restored.id,path.basename(p),link.pid,a.id)
 }
 moved++
 }else{missing.push(a.p);db.prepare("UPDATE files SET status='离线' WHERE id=?").run(a.id)}
 }
 }
 if(moved){
 const used=new Set(db.prepare('SELECT DISTINCT root FROM links').all().map(r=>r.root))
 for(let pr of data.projects)pr.roots=pr.roots.filter(r=>used.has(r.id)||fs.existsSync(r.p))
 db.prepare('UPDATE state SET data=? WHERE id=1').run(JSON.stringify(data))
 }
 }finally{db.close()}
 return {target,count,missing,moved}
 }
}
module.exports={Catalog,indexLink,meta,safe,drive,inside,clean,uid,digest,copy,space}
