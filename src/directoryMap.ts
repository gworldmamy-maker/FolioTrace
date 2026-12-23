import {uid,base} from './lib'

// Convert only the selected branch. No origin file is accessed or copied.
export function directoryMap(root,prefix,dirs,files,depth,include){
 const label=base(prefix.replace(/\\$/,''))||base(root.p)||root.p
 const top={label,dir:root.id,prefix,children:[]}
 const byPath=new Map([['',top]])
 let count=1,fileCount=0
 function ensure(parts){
 let parent=top,path=''
 for(const name of parts){
 path+=name+'\\'
 if(!byPath.has(path)){
 const branch={label:name,dir:root.id,prefix:prefix+path,children:[]}
 byPath.set(path,branch);parent.children.push(branch);count++
 }
 parent=byPath.get(path)
 }
 return parent
 }
 for(const dir of dirs||[]){
 const path=dir+'\\'
 if(!path.startsWith(prefix))continue
 ensure(path.slice(prefix.length).split('\\').filter(Boolean).slice(0,depth))
 if(count>300)return {overflow:true}
 }
 for(const file of files){
 if(file.root!==root.id||!file.rel.startsWith(prefix))continue
 const pieces=file.rel.slice(prefix.length).split('\\')
 pieces.pop()
 const parent=ensure(pieces.slice(0,depth))
 if(include&&pieces.length<=depth){
 parent.children.push({label:file.alias||file.name,file:file.id,follow:true,children:[]});fileCount++;count++
 }
 if(count>300)return {overflow:true}
 }
 let y=0
 const nodes=[],compare=new Intl.Collator('zh-CN',{numeric:true}).compare
 function visit(item,parent,level){
 const {children,...props}=item
 const n={...props,id:uid(),parent,x:level*250,y:0,follow:!!props.file}
 nodes.push(n)
 const start=y
 children.sort((a,b)=>Number(!!a.file)-Number(!!b.file)||compare(a.label,b.label))
 for(const c of children)visit(c,n.id,level+1)
 if(!children.length)y+=74
 n.y=(start+y-74)/2
 }
 visit(top,'',0)
 const mid=nodes[0].y
 for(const n of nodes)n.y-=mid
 return {nodes,fileCount,folders:count-fileCount,overflow:false}
}
