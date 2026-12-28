// Run the real desktop service with an isolated catalogue and a simulated shell.
// No system clipboard, Explorer windows or registered user projects are touched.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const {spawn}=require('node:child_process')
const {once}=require('node:events')
const {Catalog,uid,inside}=require('../desktop/catalog.cjs')
const {transferSources}=require('../desktop/explorer.cjs')
async function verifyConcurrency(lib,pid,batch){
 const lstat=fs.promises.lstat,paths=new Set(batch)
 const job={}
 let mode='normal',active=0,peak=0,visited=0
 fs.promises.lstat=async function(p,...args){
  if(!paths.has(p))return lstat(p,...args)
  active++;visited++;peak=Math.max(peak,active)
  try{
   await new Promise(resolve=>setTimeout(resolve,p===batch[0]?22:2))
   if(mode==='cancel')job.cancel=true
   if(mode==='fail')throw Error('模拟文件已变化')
   return await lstat(p,...args)
  }finally{active--}
 }
 try{
  const sources=await transferSources(lib,pid,[...batch,batch[0]],{job})
  assert.deepEqual(sources.map(x=>x.p),batch)
  assert.equal(visited,batch.length)
  assert(peak>1&&peak<=8)
  for(mode of ['fail','cancel']){
   visited=0
   await assert.rejects(transferSources(lib,pid,batch,{job}),mode==='fail'?/模拟文件已变化/:/已取消/)
   assert(visited<=8);assert.equal(active,0)
  }
  console.log('PASS bounded checks, stable ordering, deduplication, cancellation and failure drain, peak',peak)
 }finally{fs.promises.lstat=lstat}
}
async function run(){
 const parent=path.resolve('output')
 fs.mkdirSync(parent,{recursive:true})
 const temp=fs.mkdtempSync(path.join(parent,'transfers-'))
 const db=path.join(temp,'db'),a=(name='')=>path.join(temp,'原始',name),b=(name='')=>path.join(temp,'目标',name)
 const pid=uid(),other=uid(),single=path.join(temp,'单独关联.txt'),external=path.join(temp,'库外.txt')
 const put=(name,text)=>{fs.mkdirSync(path.dirname(name),{recursive:true});fs.writeFileSync(name,text)}
 const read=name=>fs.readFileSync(name,'utf8')
 let child,lib,timer
 try{
  for(const folder of [a('组件/参数/空目录'),a('平行'),b('成果'),b('冲突')])fs.mkdirSync(folder,{recursive:true})
  put(a('组件/参数/A.txt'),'A');put(a('平行/A.txt'),'B');put(a('报告.md'),'C')
  put(a('待移交/交付.txt'),'original');put(a('复核/原件.txt'),'review')
  const batch=Array.from({length:36},(_,i)=>a('并发/样例'+i+'.txt'))
  for(const file of batch)put(file,'fixture')
  fs.mkdirSync(b('.git'))
  put(single,'single');put(external,'external');put(b('冲突/报告.md'),'preserved')
  lib=new Catalog(db)
  const [root,destination,attached]=await lib.inspect([a(),b(),single])
  lib.data.projects=[{id:pid,roots:[root,destination,attached]},{id:other,roots:[]}].map(x=>({...x,name:x.id,events:[],boards:[],groups:[]}))
  lib.save(lib.data);await lib.scan(pid,{},()=>{})
  await verifyConcurrency(lib,pid,batch)
  const original=lib.list().find(x=>x.p===a('报告.md'))
  lib.reference(other,original.id,pid,'')
  lib.info(other,[original.id],{alias:'关联报告'})
  lib.close();lib=null
  const service=process.argv[2]?path.resolve(process.argv[2]):require.resolve('../desktop/service.cjs')
  child=spawn(process.execPath,[service],{env:{...process.env,FOLIOTRACE_TEST_DIR:db},windowsHide:true,stdio:['pipe','pipe','inherit']})
  const lines=require('node:readline').createInterface({input:child.stdout})[Symbol.asyncIterator]()
  timer=setTimeout(()=>child.kill(),45000)
  let id=0,dragged,clip
  const send=msg=>child.stdin.write(JSON.stringify(msg)+'\n')
  async function call(key,...args){
   send({id:++id,key,args})
   for(;;){
    const next=await lines.next()
    assert(!next.done,'service stopped')
    const msg=JSON.parse(next.value)
    if(msg.id===id){if(msg.error)throw Error(msg.error);return msg.value}
    if(!msg.native)continue
    let out=true
    switch(msg.native){
     case 'moveLocal':
      for(const p of [msg.source,msg.target])assert(inside(p,temp))
      if(fs.existsSync(msg.target))out={error:'conflict'}
      else fs.renameSync(msg.source,msg.target)
      break
     case 'dragOut':dragged=msg.paths;break
     case 'clipboardWrite':clip={paths:msg.paths,cut:msg.cut};break
     case 'clipboardRead':out=clip;break
     default:throw Error('Unexpected native operation '+msg.native)
    }
    send({nativeId:msg.nativeId,out})
   }
  }
  const plan=(paths,dir=destination,rel='成果')=>call('planCopy',pid,dir.id,rel,paths)
  const commit=plan=>call('importFiles',plan.token)
  const all=[a('组件/参数/A.txt'),a('组件'),a('平行'),a('报告.md'),a('组件')]
  const top=[a('组件'),a('平行'),a('报告.md')]
  assert(await call('dragOut',pid,all))
  assert.deepEqual(dragged,top)
  assert(await call('dragOut',pid,[a('组件/参数/空目录'),single]))
  assert.deepEqual(dragged,[a('组件/参数/空目录'),single])
  await call('clipWrite',pid,all,false)
  const copied=await call('clipRead',pid)
  assert(copied.internal&&!copied.cut)
  assert.deepEqual(copied.entries.map(e=>e.p),top)
  await assert.rejects(call('planImport',pid,destination.id,'成果',top),/重新选择/)
  const mixed=await plan(all)
  assert.equal(mixed.count,3);assert.equal(mixed.create,4);assert.equal(mixed.skipped,0)
  const copy=await commit(mixed)
  assert.equal(copy.count,3);assert.equal(copy.folders,4);assert.deepEqual(copy.errors,[])
  assert.equal(read(b('成果/组件/参数/A.txt')),'A');assert.equal(read(b('成果/平行/A.txt')),'B')
  assert(fs.statSync(b('成果/组件/参数/空目录')).isDirectory())
  await assert.rejects(commit(mixed),/失效/)
  assert.equal(read(a('报告.md')),'C')
  console.log('PASS mixed folders/files, deduplication, empty subfolders, clipboard, drag and one-shot authorization')
  for(const suffix of [' - 副本',' - 副本 (2)']){
   const result=await commit(await plan([a('组件'),a('报告.md')],root,''))
   assert.equal(result.count,2);assert.deepEqual(result.errors,[])
   assert.equal(read(a('组件'+suffix+'/参数/A.txt')),'A')
   assert.equal(read(a('报告'+suffix+'.md')),'C')
  }
  const pair=await commit(await plan([a('组件/参数/A.txt'),a('平行/A.txt')]))
  assert.equal(pair.count,2)
  assert.equal(read(b('成果/A.txt')),'A');assert.equal(read(b('成果/A - 副本.txt')),'B')
  const conflict=await plan([a('报告.md')],destination,'冲突')
  assert.equal(conflict.skipped,1);assert.equal(conflict.count,0)
  assert.equal(read(b('冲突/报告.md')),'preserved')
  const refs=(await call('files')).filter(f=>f.id===original.id)
  assert.equal(refs.length,2);assert(refs.every(f=>f.p===original.p));assert.equal(refs.find(f=>f.pid===other).alias,'关联报告')
  console.log('PASS repeat copies, duplicate basenames, no overwrite, independent IDs and project references')
  // A clipboard containing both a local source and a namesake from elsewhere
  // takes the external import route. It must not merge into either original.
  const outside=path.join(temp,'外部','平行')
  put(path.join(outside,'额外.txt'),'outside')
  clip={paths:[a('平行'),outside],cut:false}
  const mixedClip=await call('clipRead',pid)
  assert(!mixedClip.internal)
  const mixedImport=await call('planImport',pid,root.id,'',mixedClip.entries.map(x=>x.p))
  assert.equal(mixedImport.merged,0)
  assert.equal((await commit(mixedImport)).count,2)
  assert(!fs.existsSync(a('平行/额外.txt')))
  assert.equal(read(a('平行 - 副本 (2)/额外.txt')),'outside')
  const nested=await call('planImport',pid,root.id,'平行',clip.paths)
  assert.equal(nested.create,0);assert.equal(nested.count,0)
  await assert.rejects(plan([a('报告.md')],destination,'.git'))
  const ignoredMove=await call('operate',pid,'move',[a('报告.md')],destination.id,'.git','')
  assert.equal(ignoredMove.count,0);assert.equal(read(a('报告.md')),'C')
  console.log('PASS mixed external clipboard cannot merge into a selected original or an ignored destination')
  const review=(await call('files')).find(x=>x.p===a('复核/原件.txt'))
  const pending=await plan([a('复核')])
  await call('info',pid,[review.id],{hidden:1})
  const changed=await commit(pending)
  assert.equal(changed.count,0);assert(changed.errors.length)
  assert(!fs.existsSync(b('成果/复核/原件.txt')))
  await call('clipWrite',pid,[a('待移交')],true)
  fs.renameSync(a('待移交'),a('已移交'))
  put(a('待移交/无关.txt'),'unrelated')
  await assert.rejects(call('clipRead',pid),/变化/)
  assert.equal(read(a('待移交/无关.txt')),'unrelated')
  await call('clipWrite',pid,[a('待移交')],true)
  const confirmed=await call('clipRead',pid)
  fs.renameSync(a('待移交'),a('确认前'))
  put(a('待移交/确认后.txt'),'replacement')
  await assert.rejects(call('operate',pid,'move',confirmed.entries.map(x=>x.p),destination.id,'',''),/变化/)
  assert.equal(read(a('待移交/确认后.txt')),'replacement')
  assert(!fs.existsSync(b('待移交')))
  console.log('PASS hidden descendants after preview and replaced cut folders are protected')
  await assert.rejects(plan([a('组件')],root,'组件/参数'),/子目录/)
  await assert.rejects(plan([a('组件'),a('报告.md')],root,'组件'),/子目录/)
  const selfMove=await call('operate',pid,'move',[a('报告.md'),a('组件')],root.id,'组件/参数','')
  assert.equal(selfMove.count,0);assert.match(selfMove.errors[0],/子目录/)
  assert.equal(read(a('报告.md')),'C')
  await assert.rejects(plan(top,root,'..'))
  await assert.rejects(call('planCopy',other,root.id,'',top))
  put(a('未知.txt'),'unknown');fs.mkdirSync(a('未扫描'))
  const raw=a() + path.sep+'组件'+path.sep+'..'+path.sep+'报告.md'
  dragged=null
  for(const source of [raw,external,db,a(),a('未知.txt'),a('未扫描')]){
   await assert.rejects(plan([a('报告.md'),source]))
   await assert.rejects(call('dragOut',pid,[source]))
   await assert.rejects(call('clipWrite',pid,[source],false))
  }
  assert(!dragged)
  await assert.rejects(plan(Array(501).fill(a('报告.md'))))
  await assert.rejects(call('clipWrite',pid,[single],true))
  await call('info',pid,[original.id],{hidden:1})
  await assert.rejects(plan([a('报告.md')]))
  await call('info',pid,[original.id],{hidden:0})
  const late=await plan([a('平行')],destination,'')
  const loop=a('平行/返回父级')
  fs.symlinkSync(a(),loop,process.platform==='win32'?'junction':'dir')
  try{
   await assert.rejects(commit(late),/链接/)
   await assert.rejects(plan([a('平行')]),/链接/)
   await assert.rejects(call('dragOut',pid,[a('平行')]),/链接/)
   assert(!fs.existsSync(b('平行')))
  }finally{fs.unlinkSync(loop)}
  console.log('PASS unknown, hidden, out-of-scope, self and link rejection, including after preview')
  await call('clipWrite',pid,top,true)
  const cut=await call('clipRead',pid)
  assert(cut.internal&&cut.cut)
  const moved=await call('operate',pid,'move',cut.entries.map(e=>e.p),destination.id,'','')
  assert.deepEqual(moved,{count:3,errors:[]})
  assert.equal(read(b('报告.md')),'C');assert.equal(read(b('组件/参数/A.txt')),'A')
  const after=(await call('files')).filter(f=>f.id===original.id)
  assert.equal(after.length,2);assert(after.every(f=>f.p===b('报告.md')))
  assert.equal(read(external),'external')
  console.log('PASS mixed cut and move retaining shared references')
 }finally{
  clearTimeout(timer);lib?.close()
  if(child?.pid&&child.exitCode===null&&child.signalCode===null){
   const closed=once(child,'close');child.stdin.end();await closed
  }
  if(path.dirname(temp)===parent&&path.basename(temp).startsWith('transfers-'))fs.rmSync(temp,{recursive:true,force:true})
 }
}
run().catch(e=>{console.error(e);process.exitCode=1})
