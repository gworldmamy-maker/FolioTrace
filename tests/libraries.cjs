const fs=require('node:fs'),path=require('node:path'),{spawn}=require('node:child_process'),assert=require('node:assert/strict'),{once}=require('node:events')
const root=fs.mkdtempSync(path.join(__dirname,'switch-')),base=path.join(root,'initial')
let next=0,worker,lines,location
function start(){
 worker=spawn(process.execPath,['--no-warnings','release/FolioTrace-'+require('../package.json').version+'/runtime/service.cjs'],{env:{...process.env,FOLIOTRACE_TEST_DIR:base},windowsHide:true})
 lines=require('node:readline').createInterface({input:worker.stdout})[Symbol.asyncIterator]()
}
async function stop(){worker.stdin.end();await once(worker,'exit')}
async function call(key,...args){
 const id=++next,send=x=>worker.stdin.write(JSON.stringify(x)+'\n')
 send({key,args,id})
 for(;;){
 const r=JSON.parse((await lines.next()).value)
 if(r.native){assert(['dialog','restart'].includes(r.native));send({nativeId:r.nativeId,out:r.native==='dialog'?[location]:null});continue}
 if(r.id!==id)continue
 if(r.error)throw Error(r.error)
 return r.value
 }
}
async function run(){
 start();let ini=await call('load');assert.equal(ini.dir,base)
 location=root
 let bak=await call('backup',false)
 location=bak.out
 const result=await call('recover')
 await stop();start()
 assert((await call('load')).libraries.includes(result.target))
 await assert.rejects(call('switch',root))
 for(const target of [result.target,base,result.target]){
 await call('switch',target);await stop();start()
 const x=await call('load')
 assert.equal(x.dir,target);assert.equal(x.libraries.length,2)
 }
 const dest=path.join(root,'迁移测试')
 fs.mkdirSync(dest)
 location=dest
 const target=await call('chooseLocation')
 assert.equal(target,path.join(dest,'FolioTrace'))
 await assert.rejects(call('moveLibrary',root))
 const moved=await call('moveLibrary',target)
 assert.equal(moved.directory,target)
 await stop();start()
 const info=await call('libraryInfo')
 assert.equal(info.directory,target)
 assert.equal(info.active,path.join(target,path.basename(result.target)))
 assert.equal(info.libraries.length,2)
 console.log('PASS migration of active recovery and original library')
 console.log('PASS recovery after decline, restart and repeated switches, unknown directory rejected')
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(stop)
