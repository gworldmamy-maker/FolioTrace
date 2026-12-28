// Interactive smoke fixture. Uses a native folder target, a private library, and no clipboard or input injection.
// node tests/shell-handoff.cjs [fixture|installed|open] then node tests/shell-handoff.cjs verify <fixture> <zero-based source indices>
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const {spawn}=require('node:child_process')
const {Catalog,uid}=require('../desktop/catalog.cjs')
const version=require('../package.json').version
const root=path.resolve('tests')
const files=['01 拖出验证.txt','02 监测数据.csv','03 第二次拖出.txt','04 取消测试.txt','资料附件','资料附件/子目录','资料附件/子目录/图例.txt','资料附件/空文件夹']
function snapshot(base) {
 return fs.readdirSync(base,{recursive:true}).sort().map(name=>{
  const p=path.join(base,name)
  return [name,fs.statSync(p).isDirectory()?null:fs.readFileSync(p).toString('hex')]
 })
}
async function run(){
 const verify=process.argv[2]==='verify'
 const reuse=process.argv[3]&&process.argv[2]!=='verify'
 const home=verify||reuse?path.resolve(process.argv[3]):fs.mkdtempSync(path.join(root,'handoff-'))
 assert.equal(path.dirname(home),root);assert.match(path.basename(home),/^handoff-\w+$/)
 const db=path.join(home,'db'),src=path.join(home,'源目录'),dest=path.join(home,'接收验证-'+path.basename(home))
 const proof=path.join(home,'baseline.json')
 if(verify){
  const original=JSON.parse(fs.readFileSync(proof,'utf8'))
  assert.deepEqual(snapshot(src),original,'source changed')
  const expect=process.argv.slice(4).map(i=>{assert(/^[0-4]$/.test(i));return files[Number(i)]})
  const received=snapshot(dest)
  console.log('Received',received.map(row=>row[0]))
  assert.deepEqual(received,original.filter(([rel])=>expect.includes(rel.split(path.sep)[0])))
  console.log('PASS exact destination tree and bytes, all original files and empty directories unchanged');return
 }
 if(!reuse){
 fs.mkdirSync(dest)
 for(const [i,name] of files.entries()){
  const p=path.join(src,name)
  if(!name.includes('.'))fs.mkdirSync(p,{recursive:true})
  else{fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,('FolioTrace 测试 '+i+' / '+path.basename(home)+'\n').repeat(1+i*100))}
 }
 fs.writeFileSync(proof,JSON.stringify(snapshot(src)))
 const lib=new Catalog(db)
 const p={id:uid(),name:'资源管理器实测',cat:lib.data.cats[0].id,stage:'测试',type:0,groups:[],fields:[],events:[],related:[],view:1,created:Date.now(),roots:await lib.inspect([src]),boards:[]}
 lib.data.projects.push(p);lib.save(lib.data);await lib.scan(p.id,{},()=>{});lib.close()
 }
 const exe=process.argv[2]==='fixture'?path.resolve('output/shell-fixture/FolioTrace.exe'):process.argv[2]==='installed'?'D:\\Programs\\FolioTrace\\FolioTrace.exe':path.resolve('release/FolioTrace-'+version+'/FolioTrace.exe')
 assert(fs.existsSync(exe))
 console.log(home,dest,exe)
 const program=spawn(exe,[],{cwd:path.dirname(exe),env:{...process.env,FOLIOTRACE_TEST_DIR:db,WEBVIEW2_USER_DATA_FOLDER:db+'-profile'},stdio:'ignore'})
 console.log('Isolated PID',program.pid)
 if(process.argv[2]==='open')setTimeout(()=>spawn(path.join(process.env.SystemRoot,'explorer.exe'),[dest],{stdio:'ignore'}).unref(),2000)
 program.on('exit',code=>console.log('Closed',code))
}
run().catch(err=>{console.error(err);process.exitCode=1})
