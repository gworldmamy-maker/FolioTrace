// Resolve only against the project's existing index. Never probe arbitrary paths on disk.
const fold=s=>s.toLowerCase()
const drive=/^[a-z]:\\/i
const normalize=s=>s.replaceAll('/','\\').replace(/(?!^)\\{2,}/g,'\\')
const trimPath=s=>s.endsWith('\\')&&s.length>3?s.slice(0,-1):s

export function fullPath(node){
 const root=normalize(node.r.p).replace(/\\+$/,'')
 if(node.file)return normalize(node.file.p||node.r.p)
 if(!node.path)return /^[a-z]:$/i.test(root)?root+'\\':root
 return root+'\\'+node.path.replace(/\\$/,'')
}

export function ancestors(node){
 const trail=[]
 for(let n=node;n;n=n.parent)trail.push(n)
 return trail.reverse()
}

// Keep only references to linked folders. Project refreshes replace the actual nodes.
export function recentFolders(index,keys,current){
 const seen=new Set(current?[fold(fullPath(current))]:[]),folders=[]
 for(const key of keys){
  const node=index.folders.get(key)
  if(!node)continue
  const path=fold(fullPath(node))
  if(seen.has(path))continue
  seen.add(path);folders.push(node)
  if(folders.length===20)break
 }
 return folders
}

// Reserve a click target at the right of the last segment even when the address is very long.
export function visibleTrail(trail,width){
 if(trail.length<=1)return trail
 const cost=node=>Math.min(164,Array.from(node.name).reduce((w,ch)=>w+(ch.charCodeAt(0)>255?13:7),12))+22
 let remaining=width-24-cost(trail.at(-1))
 if(trail.reduce((n,x)=>n+cost(x),24)<=width)return trail
 const tail=[trail.at(-1)]
 remaining-=26
 if(remaining<72)return [null,...tail]
 remaining-=cost(trail[0])
 for(let i=trail.length-2;i>1&&cost(trail[i])<=remaining;i--){
  remaining-=cost(trail[i]);tail.unshift(trail[i])
 }
 return trail.length===2?trail:[trail[0],null,...tail]
}

export function resolveAddress(index,current,raw,limit=12){
 const text=normalize(raw.trim().replace(/^"(.*)"$/,'$1'))
 const roots=index.top.filter(n=>n.children||n.file)
 const outside='此路径不在项目已关联的目录或文件中'
 const invalid='未找到该路径，请核对名称或重新扫描项目'
 const exact=[],options=[]
 const add=(list,node)=>{if(!list.includes(node))list.push(node)}
 const suggest=node=>{if(options.length<limit)add(options,node)}
 function walk(parent,rest){
  const parts=rest.split('\\')
  for(let i=0;i<parts.length;i++){
   const part=fold(parts[i]),last=i===parts.length-1
   if(part==='..'){
    if(!parent.parent){escaped=true;return}
    parent=parent.parent
   }else if(last){
    if(!part||part==='.')add(exact,parent)
    for(const child of parent.children){
     const name=fold(child.name)
     if(name===part)add(exact,child)
     if(name.startsWith(part))suggest(child)
     if(!part&&options.length===limit)break
    }
    return
   }else if(part&&part!=='.'){
    parent=parent.children.find(c=>c.children&&fold(c.name)===part)
    if(!parent)return
   }
  }
  add(exact,parent)
 }
 let escaped=false,linked=false
 const absolute=drive.test(text)||text.startsWith('\\\\')
 if(!text)return {options:roots.slice(0,limit),error:'请输入已关联的目录或文件路径'}
 if(absolute){
  const address=fold(text)
  // Prefer the most specific registered root where projects have nested sources.
  const bases=roots.map(n=>[n,fold(fullPath(n)).replace(/\\$/,'')])
  bases.sort((a,b)=>b[1].length-a[1].length)
  for(const [node,base] of bases){
   if(address===base){linked=true;add(exact,node);suggest(node)}
   else if(address.startsWith(base+'\\')&&node.children){
    linked=true;walk(node,text.slice(base.length+1))
   }else if(base.startsWith(address))suggest(node)
  }
 }else{
  if(current)walk(current,text)
  else for(const root of roots)if(root.children)walk(root,text)
  if(!exact.length){
   const first=fold(text.split('\\')[0])
   for(const root of roots){
    const name=fold(root.name)
    if(text.includes('\\')){
     if(name===first&&root.children)walk(root,text.slice(first.length+1))
    }else{
     if(name===first)add(exact,root)
     if(name.startsWith(first)||fold(fullPath(root)).startsWith(first))suggest(root)
    }
   }
  }
 }
 const distinct=new Set(exact.map(n=>fold(trimPath(fullPath(n)))))
 const target=distinct.size===1?exact[0]:null
 const error=distinct.size>1?'多个来源包含此路径，请选择具体位置'
  :escaped||absolute&&!linked||!absolute&&/^(?:\\|[a-z]+:)/i.test(text)?outside:invalid
 if(exact.length&&text.endsWith('\\')&&target?.children)return {target,options,error:''}
 return {target,options:[...new Set([...exact,...options])].slice(0,limit),error:target?'':error}
}
