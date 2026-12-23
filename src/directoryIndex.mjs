import {base} from './lib'

 const compare=new Intl.Collator('zh-CN',{numeric:true,sensitivity:'base'}).compare
 // Build the path index once per catalogue update. Files keep the original link objects.
 export function directoryIndex(roots,files,directories){
  const folders=new Map(),leaves=new Map(),top=[],byRoot=new Map()
  function folder(r,parent,name,path){
   const key=r.id+':'+path
   let node=folders.get(key)
   if(!node){
    node={key,r,parent,name,path,children:[],count:0,depth:parent?parent.depth+1:0}
    folders.set(key,node)
    if(parent)parent.children.push(node)
   }
   return node
  }
  for(const r of roots){
   const name=base(r.p.replace(/[\\/]+$/,''))||r.p
   const node=r.folder?folder(r,null,name,''):{key:'single:'+r.id,r,name,depth:0}
   top.push(node);byRoot.set(r.id,node)
   if(r.folder&&Array.isArray(directories?.[r.id])){
    for(const entry of directories[r.id]){
     if(typeof entry!=='string')continue
     let parent=node
     const parts=entry.split(/[\\/]+/).filter(Boolean)
     if(parts.some(part=>part==='.'||part==='..'))continue
     for(const part of parts)parent=folder(r,parent,part,parent.path+part+'\\')
    }
   }
  }
  for(const file of files){
   if(file.status==='失联'&&byRoot.get(file.root)?.r.folder)continue
   let parent=byRoot.get(file.root)
   if(!parent)continue
   if(!parent.children){parent.file=file;leaves.set(file.id,parent);continue}
   const rel=file.rel.replaceAll('/','\\')
   parent.count++
   let start=0,end
   while((end=rel.indexOf('\\',start))>=0){
    if(end>start){
     parent=folder(parent.r,parent,rel.slice(start,end),rel.slice(0,end+1))
     parent.count++
    }
    start=end+1
   }
   const node={key:'file:'+file.id,r:parent.r,parent,file,depth:parent.depth+1,name:file.name}
   parent.children.push(node);leaves.set(file.id,node)
  }
  for(const dir of folders.values())dir.children.sort((a,b)=>Number(!!b.children)-Number(!!a.children)||compare(a.name,b.name))
  return {top,folders,leaves}
 }
