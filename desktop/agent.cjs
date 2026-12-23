const fs=require('node:fs'),path=require('node:path')
function sourcePath(p,file){
 const root=p.roots.find(x=>x.id===file.root)
 if(!root?.p||!file.p)throw Error('缺少已授权的研究来源路径')
 const base=path.resolve(root.p),source=path.resolve(file.p)
 const relative=path.relative(base,source)
 const inside=relative!==''&&!path.isAbsolute(relative)&&relative!=='..'&&!relative.startsWith('..'+path.sep)
 if((root.folder?!inside:source!==base)||fs.realpathSync(source)!==source||fs.realpathSync(base)!==base||!fs.lstatSync(source).isFile())throw Error('研究证据路径不在安全授权范围内 '+file.rel)
 return source
}

async function read(lib,pid,ids,offset=0,limit=12000){
 const p=lib.project(pid),out=[]
 const lookup=lib.db.prepare('SELECT l.id,l.rel,l.root,f.p,f.status FROM links l JOIN files f ON f.id=l.id WHERE l.pid=? AND l.id=? AND l.hidden=0')
 for(const id of new Set(ids)){
  const row=lookup.get(pid,id)
  if(!row||row.status)throw Error('未找到可用原件 '+id)
  const source=sourcePath(p,row),extension=path.extname(source).toLowerCase()
  try{
   if(fs.statSync(source).size>24*1024*1024)throw Error('超过 24 MiB')
   let text
   if(/^\.(txt|markdown|md|csv|tsv|json|xml|m|py|js|ts|ps1|sh|sql|html|css|yaml|yml|ini|log|bat|c|cpp|h)$/.test(extension))text=await fs.promises.readFile(source,'utf8')
   else if(/^\.(docx|xlsx|pptx)$/.test(extension))text=await require('./office.cjs').extractOfficeText(source,extension)
   else throw Error('无法直接提取此格式，请在软件中预览')
   out.push({id,relative:row.rel,readable:true,characters:text.length,offset,next:text.length>offset+limit?offset+limit:null,text:text.slice(offset,offset+limit)})
  }catch(e){out.push({id,readable:false,reason:e.message})}
 }
 return {files:out}
}
module.exports={read}
