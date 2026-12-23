// Exercise the packaged service. Capture Explorer arguments without opening a window.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const {spawn}=require('node:child_process')
const {Catalog,uid}=require('../desktop/catalog.cjs')
const {version}=require('../package.json')
async function test(){
 const home=fs.mkdtempSync(path.resolve('tests/show-folder-')),db=path.join(home,'db')
 const dir=path.join(home,'项目 1'),sub='资料, 记录\\试验 & 归档'
 fs.mkdirSync(path.join(dir,sub),{recursive:true})
 fs.writeFileSync(path.join(dir,'说明.txt'),'test')
 const lib=new Catalog(db),pid=uid(),roots=await lib.inspect([dir])
 lib.data.projects.push({id:pid,name:'定位测试',roots,events:[],boards:[],groups:[],related:[],fields:[]})
 lib.save(lib.data);lib.close()
 const rt=path.resolve('release/FolioTrace-'+version,'runtime')
 const child=spawn(path.join(rt,'node.exe'),['-e',String.raw`
  const cp=require('node:child_process'),exec=cp.execFile
  cp.execFile=new Proxy(exec,{apply(target,self,params){
   const [file,args]=params
   if(require('node:path').basename(file).toLowerCase()!=='explorer.exe')return Reflect.apply(target,self,params)
   console.log(JSON.stringify({explorer:args}))
  }})
  require('./service.cjs')
 `],{cwd:rt,windowsHide:true,env:{...process.env,FOLIOTRACE_TEST_DIR:db},stdio:['pipe','pipe','inherit']})
 const lines=require('node:readline').createInterface({input:child.stdout})[Symbol.asyncIterator]()
 const timer=setTimeout(()=>child.kill(),20000)
 try{
  let id=0
  for(const prefix of ['',sub+'\\','不存在','说明.txt','..\\db']){
   const valid=++id<=2
   child.stdin.write(JSON.stringify({id,key:'showFolder',args:[pid,roots[0].id,prefix]})+'\n')
   let args
   for(;;){
    const result=await lines.next()
    assert.ok(!result.done,'Service ended before replying')
    const msg=JSON.parse(result.value)
    if(msg.explorer)args=msg.explorer
    if(msg.id!==id)continue
    assert.equal(!msg.error,valid,msg.error)
    assert.deepEqual(args,valid?['/select,',path.resolve(dir,prefix)]:undefined)
    break
   }
  }
  console.log('PASS packaged Explorer selection, root and nested folders, missing, file and out-of-scope paths')
 }finally{clearTimeout(timer);child.stdin.end()}
}
test().catch(e=>{console.error(e);process.exitCode=1})
