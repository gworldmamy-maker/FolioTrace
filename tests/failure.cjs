const {Catalog,uid}=require('../desktop/catalog.cjs'),fs=require('fs'),path=require('path'),{spawn}=require('child_process'),assert=require('assert/strict')
const dir=path.dirname(fs.readFileSync('tests/latest.txt','utf8')),db=path.join(dir,'故障库')
const file=path.join(dir,'故障样本.bin')
async function run(){
 if(process.argv[2]==='child'){
 let lib=new Catalog(db),a=lib.list()[0]
 await lib.snapshot(a.pid,'模拟中断','',[{id:a.id}],{},()=>process.exit(19))
 throw Error('expected interruption')
 }
 if(process.argv[2]==='locked'){
 let lib=new Catalog(db),a=lib.list()[0]
 await assert.rejects(lib.snapshot(a.pid,'模拟占用','',[{id:a.id}],{},()=>{}),/EBUSY|EPERM|EACCES/)
 assert.equal(lib.versions().length,0);lib.close()
 console.log('PASS Windows file sharing violation did not publish a snapshot')
 return
 }
 let lib=new Catalog(db)
 let id=uid();fs.writeFileSync(file,Buffer.alloc(524288))
 lib.data.projects=[{id,roots:await lib.inspect([file]),events:[]}];lib.save(lib.data)
 await lib.scan(id,{},()=>{});lib.close()
 await new Promise((resolve,reject)=>{
 let proc=spawn(process.execPath,[__filename,'child'],{windowsHide:true,stdio:'inherit'})
 proc.once('exit',code=>code===19?resolve():reject(Error('unexpected code '+code)))
 })
 lib=new Catalog(db);assert.equal(lib.versions().length,0);assert.equal(lib.list().length,1);lib.close()
 console.log('PASS process interruption before publish; empty versions and existing index')
}
run().catch(e=>{console.error(e);process.exitCode=1})
