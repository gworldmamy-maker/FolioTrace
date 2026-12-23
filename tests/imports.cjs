const assert=require('node:assert/strict')
const fs=require('node:fs'),os=require('node:os'),path=require('node:path')
const {Catalog,uid}=require('../desktop/catalog.cjs')
const imports=require('../desktop/imports.cjs')
const noop=()=>{}
const temp=/^\.foliotrace-[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}\.part$/i
function put(file,value){
 fs.mkdirSync(path.dirname(file),{recursive:true})
 fs.writeFileSync(file,value)
 return file
}
const read=p=>fs.readFileSync(p,'utf8')
function native(cmd,{source,target}){
 assert.equal(cmd,'moveLocal')
 assert.equal(path.dirname(source),path.dirname(target))
 assert.match(path.basename(source),temp)
 // A hard link provides no-replace creation even on hosts where rename replaces a file.
 try{fs.linkSync(source,target)}catch(e){return {error:e.message}}
 fs.unlinkSync(source)
 return true
}
async function run(){
 const fixture=fs.mkdtempSync(path.join(os.tmpdir(),'foliotrace-imports-'))
 const src=name=>path.join(fixture,'external',name)
 const dst=name=>path.join(fixture,'project','材料',name)
 const pid=uid()
 let lib
 try{
 fs.mkdirSync(dst(''),{recursive:true})
 lib=new Catalog(path.join(fixture,'db'))
 const [root]=await lib.inspect([path.join(fixture,'project')])
 lib.data.projects=[{id:pid,name:'导入安全验证',roots:[root],groups:[],events:[],boards:[]}]
 lib.save(lib.data)
 const plan=(...sources)=>imports.plan(lib,pid,root.id,'材料',sources,new Set(sources),{},noop)
 const commit=(p,fn=native,job={},report=noop)=>imports.commit(lib,p.token,job,report,fn)
 const absent=p=>{assert(!fs.existsSync(p),p);assert(!lib.list().some(row=>row.p===p),p)}
 const blocked=result=>{assert.equal(result.count,0);assert.ok(result.errors.length)}
 const noTemps=()=>assert.deepEqual(fs.readdirSync(dst(''),{recursive:true}).filter(x=>temp.test(path.basename(x))),[])

 const single=put(src('报告.txt'),'工况 03')
 const series=put(src('数据/工况/参数.csv'),'x,y\n1,2')
 const empty=put(src('数据/空.txt'),'')
 fs.mkdirSync(src('数据/工况/空目录'))
 put(dst('数据/原有.txt'),'keep')
 const first=await plan(single,src('数据'))
 assert.equal(first.count,3);assert.equal(first.create,2);assert.equal(first.merged,1)
 const ok=await commit(first)
 assert.deepEqual(ok.errors,[]);assert.equal(ok.count,3);assert.equal(ok.folders,2)
 assert.equal(lib.file(ok.first).p,dst('报告.txt'))
 assert.equal(read(single),read(dst('报告.txt')))
 assert.equal(read(series),read(dst('数据/工况/参数.csv')))
 assert.equal(read(empty),'');assert.equal(read(dst('数据/空.txt')),'')
 assert.equal(read(dst('数据/原有.txt')),'keep')
 assert(fs.statSync(dst('数据/工况/空目录')).isDirectory())
 for(const row of lib.list()){
 assert.equal(row.pid,pid);assert.equal(row.root,root.id)
 assert.equal(row.rel,path.relative(root.p,row.p))
 }
 await assert.rejects(commit(first),/失效/)
 assert.equal((await plan(single)).count,0)
 assert.equal((await plan(dst(''))).count,0)
 console.log('PASS normal files, nested and empty folders, merge, original retention and replay rejection')

 // A planned mkdir is no longer allowed to merge if the name appeared after preview.
 put(src('新建/子目录/文件.txt'),'original')
 const sibling=put(src('独立.txt'),'good')
 const planned=await plan(src('新建'),sibling)
 put(dst('新建/此处不可写.txt'),'keep')
 const partial=await commit(planned)
 assert.equal(partial.count,1);assert.ok(partial.errors.length)
 assert.equal(read(dst('独立.txt')),'good')
 assert.equal(read(dst('新建/此处不可写.txt')),'keep')
 absent(dst('新建/子目录'))

 // A pre-existing nested merge directory changes owner while the preview dialog is open.
 put(src('合并/子目录/私密.txt'),'private')
 put(dst('合并/子目录/原文件.txt'),'old')
 const replaced=await plan(src('合并'))
 fs.renameSync(dst('合并/子目录'),dst('合并/旧目录'))
 fs.mkdirSync(dst('合并/子目录'))
 blocked(await commit(replaced))
 absent(dst('合并/子目录/私密.txt'));absent(dst('合并/旧目录/私密.txt'))
 assert.equal(read(dst('合并/旧目录/原文件.txt')),'old')
 console.log('PASS late mkdir conflict, untrusted descendant suppression and replaced merge folder')

 const outside=path.join(fixture,'outside')
 fs.mkdirSync(outside)
 const makeLink=to=>fs.symlinkSync(outside,to,process.platform==='win32'?'junction':'dir')
 const lateLink=await plan(src('合并'))
 fs.renameSync(dst('合并/子目录'),dst('合并/保留'))
 makeLink(dst('合并/子目录'))
 blocked(await commit(lateLink))
 assert.equal((await plan(src('合并'))).count,0)
 makeLink(src('链接'))
 assert.equal((await plan(src('链接'))).count,0)
 assert.deepEqual(fs.readdirSync(outside),[])
 fs.unlinkSync(src('链接'));fs.unlinkSync(dst('合并/子目录'))
 console.log('PASS source and target junctions, including substitution after preview')

 const raced=put(src('竞争.txt'),'source')
 const late=await plan(raced)
 put(dst('竞争.txt'),'preserved')
 blocked(await commit(late))
 assert.equal(read(dst('竞争.txt')),'preserved');assert.equal(read(raced),'source')
 const last=put(src('最后一刻.txt'),'client file')
 const raceResult=await commit(await plan(last),(cmd,args)=>{
 assert.equal(read(args.source),'client file')
 put(args.target,'concurrent file')
 return native(cmd,args)
 })
 blocked(raceResult)
 assert.equal(read(dst('最后一刻.txt')),'concurrent file')
 assert.equal(read(last),'client file')
 assert(!lib.list().some(x=>x.p===dst('最后一刻.txt')))
 noTemps()
 console.log('PASS no overwrite during preview and at the native rename boundary')

 const file=put(src('变更.txt'),'before')
 const changed=await plan(file)
 put(file,'different after preview')
 blocked(await commit(changed));absent(dst('变更.txt'))
 const fail=await plan(file)
 blocked(await commit(fail,()=>{throw Error('native unavailable')}))
 absent(dst('变更.txt'));noTemps()
 const originalCopy=fs.promises.copyFile
 try{
 fs.promises.copyFile=async (source,staged,mode)=>{
 await originalCopy(source,staged,mode)
 fs.writeFileSync(staged,Buffer.alloc(fs.statSync(source).size,0xff))
 }
 const corrupt=await commit(await plan(file))
 blocked(corrupt);assert.match(corrupt.errors[0],/校验失败/)
 absent(dst('变更.txt'));noTemps()
 }finally{fs.promises.copyFile=originalCopy}
 const job={}
 const one=put(src('先.txt'),'one'),two=put(src('后.txt'),'two')
 const cancelled=await commit(await plan(one,two),native,job,()=>{job.cancel=true})
 assert.equal(cancelled.count,1);assert.equal(read(dst('先.txt')),'one')
 absent(dst('后.txt'));assert.equal(read(two),'two');noTemps()
 console.log('PASS changed source, native failure, equal-length corruption, cancellation and cleanup')
 }finally{
 lib?.close()
 if(path.dirname(fixture)===path.resolve(os.tmpdir())&&path.basename(fixture).startsWith('foliotrace-imports-'))fs.rmSync(fixture,{recursive:true,force:true})
 }
}
run().catch(e=>{console.error(e);process.exitCode=1})
