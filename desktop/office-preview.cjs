'use strict'
const path=require('node:path'),{Worker}=require('node:worker_threads')
let active=0
const queue=[]
function next(){
 if(active>=2||!queue.length)return
 const {file,ext,resolve,reject}=queue.shift()
 active++
 let worker,timer
 function finish(reason,result){
  clearTimeout(timer)
  worker?.removeAllListeners()
  worker?.terminate().catch(()=>{})
  active--;next()
  if(reason)reject(Error(reason))
  else resolve({office:result})
 }
 const failed='无法提取正文，文件可能加密、损坏或超出简易预览范围。可用原应用查看。'
 try{
  worker=new Worker(path.join(__dirname,'office-worker.cjs'),{workerData:{file,ext,previewOffice:true},resourceLimits:{maxOldGenerationSizeMb:192}})
  timer=setTimeout(()=>finish('读取时间过长，请使用原应用打开。'),12000)
  worker.once('error',()=>finish(failed))
  worker.once('exit',()=>finish(failed))
  worker.once('message',data=>finish(data.failed?failed:'',data))
 }catch{finish(failed)}
}
module.exports=(file,ext)=>new Promise((resolve,reject)=>{
 if(queue.length>=3)queue.shift().reject(Error('预览请求已替换，请重试。'))
 queue.push({file,ext,resolve,reject});next()
})

