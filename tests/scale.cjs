const fs=require('fs'),path=require('path'),os=require('os'),{Catalog,uid}=require('../desktop/catalog.cjs')
const root=fs.mkdtempSync(path.resolve('tests/perf-')),db=path.join(root,'db'),src=path.join(root,'资料')
const files=[]
async function run(testScale){
 let t=performance.now()
 console.log(os.cpus()[0].model,os.cpus().length,Math.round(os.totalmem()/2**30)+' GB',root)
 const lib=new Catalog(db)
 const p={id:uid(),name:'海风 性能测试',cat:lib.data.cats[0].id,type:0,events:[],groups:[],fields:[],stage:'评审',boards:[{id:uid(),name:'总图',nodes:[]}],view:1,tags:'',related:[],created:Date.now()}
 let r=uid()
 p.boards[0].nodes.push({id:r,label:p.name,x:0,y:0,parent:''})
 for(let i=1;i<300;i++)p.boards[0].nodes.push({id:uid(),label:'资料 '+i,x:(i%20-10)*210,y:(Math.floor(i/20)-7)*70,parent:r})
 for(let i=0;i<100;i++){
 let d=path.join(src,'分卷'+i);fs.mkdirSync(d,{recursive:true})
 for(let j=0;j<500;j++){let file=path.join(d,(j%10?'报告':'汇报')+'-'+i+'-'+j+(j%10?'.txt':'.pptx'));fs.writeFileSync(file,'test');files.push(file)}
 }
 p.roots=await lib.inspect([src]);lib.data.projects.push(p);lib.save(lib.data)
 let start=performance.now(),first
 let res=await lib.scan(p.id,{},r=>{if(!first)first=performance.now()-start})
 let end=performance.now()
 let all=lib.list(),queries=['汇报','海风 汇报 pptx','海风 报告 1000','报告 99-499','海风 汇报 98-490','海风 说明','其他','海风 报告 txt','海风 汇报 19-310','海风 汇报 55-0']
 const {buildSearch,searchRows}=await import('../src/search.mjs')
 const index=buildSearch([p],all,[])
 let times=[]
 for(let i=0;i<40;i++){
 let a=performance.now()
 searchRows(index,{query:queries[i%10]})
 times.push(performance.now()-a)
 }
 times.sort((a,b)=>a-b);lib.close()
 console.log(JSON.stringify({res,msFirstBatch:first,msScan:end-start,msSearchP95:times[37],msMax:times[39]}))
 // Test while the originals still exist. A later run against the cleaned up
 // database sees all of them as missing and cannot test the virtual file list.
 if(testScale)await testScale(db)
}
module.exports=testScale=>run(testScale).finally(()=>{
 for(const name of files)if(name.startsWith(src+path.sep))fs.unlinkSync(name)
})
if(require.main===module)module.exports().catch(e=>{console.error(e);process.exitCode=1})
