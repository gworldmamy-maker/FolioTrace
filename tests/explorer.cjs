const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict')
const {Catalog,uid}=require('../desktop/catalog.cjs')
const moves=require('../desktop/moves.cjs'),explorer=require('../desktop/explorer.cjs')
async function test(){
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'foliotrace-explorer-'))
 const a=(name='')=>path.join(tmp,'A',name),b=(name='')=>path.join(tmp,'B',name)
 const db=path.join(tmp,'db'),outside=path.join(tmp,'outside'),bin=path.join(tmp,'bin')
 const pid=uid(),shared=uid(),linked=uid()
 let lib
 const open=()=>{lib=new Catalog(db);moves.init(lib);explorer.init(lib)}
 try{
 const group='图件_100%!',child=path.join(group,'图','曲线.txt')
 for(const d of [a(path.join(group,'图','空目录')),a('并列'),b('交付'),outside,bin])fs.mkdirSync(d,{recursive:true})
 fs.writeFileSync(a(child),'content')
 fs.writeFileSync(a('并列/独立.txt'),'single')
 fs.writeFileSync(b('交付/冲突.txt'),'preserve')
 fs.writeFileSync(path.join(outside,'秘密.txt'),'private')
 open()
 const [r,s,t]=await lib.inspect([a(),b(),a()])
 lib.data.projects=[[pid,[r,s]],[shared,[t]],[linked,[]]].map(([id,roots])=>({id,roots,name:id,events:[],boards:[],groups:[]}))
 lib.save(lib.data)
 await lib.scan(pid,{},()=>{});await lib.scan(shared,{},()=>{})
 const file=lib.list().find(x=>x.pid===pid&&x.p===a(child))
 const id=file.id,single=lib.list().find(x=>x.name==='独立.txt').id
 lib.reference(linked,id,pid,'')
 lib.info(linked,[id],{alias:'论文配图'})
 lib.data.projects[0].events=[{items:[{id}]}]
 lib.data.projects[0].boards=[{nodes:[{file:id},{dir:r.id,prefix:group+path.sep,follow:true,label:group},{dir:r.id,prefix:path.join(group,'图')+path.sep,follow:false,label:'自定义标题'}]}]
 lib.save(lib.data)
 const ref=project=>lib.list().find(x=>x.pid===project&&x.id===id)
 const folders=root=>moves.folders(lib)[root.id]
 let calls=0
 function native(cmd,args){
 calls++
 const {source,target}=cmd==='moveLocal'?args:{source:args.path,target:path.join(bin,path.basename(args.path))}
 if(cmd!=='moveLocal')assert.equal(cmd,'recycle')
 if(fs.existsSync(target))return {error:'conflict'}
 fs.renameSync(source,target)
 return true
 }
 const run=(op,sources,name,fn=native,root=s.id,prefix='交付')=>explorer.operate(lib,pid,op,sources,root,prefix,name,fn)
 const pass=async p=>assert.deepEqual(await p,{count:1,errors:[]})
 const deny=async p=>{
 const prev=calls,res=await p
 assert.equal(res.count,0);assert(res.errors.length);assert.equal(prev,calls)
 }
 await deny(run('trash',[a()]))
 await deny(run('trash',[path.join(outside,'秘密.txt')]))
 await deny(run('trash',[db]))
 await deny(run('rename',[a(child)],'../bad'))
 await deny(run('move',[a(group)],null,native,r.id,path.join(group,'图')))
 await deny(run('move',[a(group)],null,native,s.id,'..'))
 const symlink=a('并列/链接')
 fs.symlinkSync(outside,symlink,process.platform==='win32'?'junction':'dir')
 await deny(run('trash',[symlink]))
 await deny(run('trash',[a('并列')]))
 await deny(run('trash',[path.join(symlink,'秘密.txt')]))
 await deny(run('move',[a(group)],null,native,r.id,path.join('并列','链接')))
 fs.unlinkSync(symlink)
 assert.equal(fs.readFileSync(path.join(outside,'秘密.txt'),'utf8'),'private')
 console.log('PASS root, traversal, self-move, child junction, source and target link rejection')

 await pass(run('move',[a(group),a(child),a(group)]))
 const moved=b(path.join('交付',child))
 assert.equal(lib.file(id).p,moved);assert.equal(ref(pid).root,s.id)
 assert.equal(ref(pid).rel,path.join('交付',child))
 assert.equal(ref(shared).source,pid);assert.equal(ref(shared).root,'')
 assert.equal(ref(linked).alias,'论文配图')
 assert(!folders(r).includes(group));assert(!folders(t).includes(group))
 assert(folders(s).includes(path.join('交付',group,'图','空目录')))
 const targetFolder=b('交付/评审')
 await pass(run('rename',[b(path.join('交付',group))],'评审'))
 const renamed=path.join(targetFolder,'图','曲线.txt')
 assert.equal(lib.file(id).p,renamed)
 const [,folderLink,nested]=lib.project(pid).boards[0].nodes
 assert.equal(folderLink.dir,s.id)
 assert.equal(folderLink.prefix,path.join('交付','评审')+path.sep)
 assert.equal(folderLink.label,'评审')
 assert.equal(nested.prefix,path.join('交付','评审','图')+path.sep)
 assert.equal(nested.label,'自定义标题')
 assert(folders(s).includes(path.join('交付','评审','图','空目录')))
 assert(!folders(s).includes(path.join('交付',group)))
 await pass(run('rename',[renamed],'绘图结果.txt'))
 const final=path.join(targetFolder,'图','绘图结果.txt')
 assert.equal(ref(linked).rel,'绘图结果.txt')
 assert.equal(lib.file(id).p,final)
 assert.equal(lib.project(pid).events[0].items[0].id,id)
 assert.equal(lib.project(pid).boards[0].nodes[0].file,id)
 console.log('PASS directory move and rename, empty subtree, file IDs, shared roots and external references')

 await pass(run('move',[a('并列/独立.txt')]))
 await deny(run('rename',[b('交付/独立.txt')],'冲突.txt'))
 assert.equal(fs.readFileSync(b('交付/冲突.txt'),'utf8'),'preserve')
 const failed=await run('trash',[b('交付/独立.txt')],null,()=>({error:'native rejection'}))
 assert.equal(failed.count,0);assert.match(failed.errors[0],/native rejection/)
 assert.equal(lib.file(single).status,'')
 await pass(run('trash',[b('交付/独立.txt')]))
 assert.equal(lib.file(single).status,'失联')
 await pass(run('trash',[targetFolder]))
 assert.equal(lib.file(id).status,'失联');assert.equal(ref(linked).alias,'论文配图')
 assert(!folders(s).includes(path.join('交付','评审')))
 fs.renameSync(path.join(bin,'评审'),targetFolder)
 await lib.scan(pid,{},()=>{})
 assert.equal(lib.file(id).status,'');assert.equal(lib.file(id).p,final)
 console.log('PASS no overwrite, recycle failure, recycle file and subtree, recovery after restore')

 const interrupted=await run('rename',[targetFolder],'已归档',(cmd,args)=>{
 native(cmd,args);throw Error('simulated interruption')
 })
 assert(interrupted.errors.length);lib.close();lib=null;open()
 assert.equal(lib.unresolvedMoves,0)
 assert.equal(lib.file(id).p,b('交付/已归档/图/绘图结果.txt'))
 assert.equal(ref(pid).rel,path.join('交付','已归档','图','绘图结果.txt'))
 assert(folders(s).includes(path.join('交付','已归档','图','空目录')))
 assert.equal(lib.db.prepare('SELECT count(*) n FROM explorer_ops').get().n,0)
 console.log('PASS interrupted native rename repaired on restart without repeating disk operations')
 }finally{
 lib?.close()
 if(path.dirname(tmp)===path.resolve(os.tmpdir())&&path.basename(tmp).startsWith('foliotrace-explorer-'))fs.rmSync(tmp,{recursive:true,force:true})
 }
}
test().catch(e=>{console.error(e);process.exitCode=1})
