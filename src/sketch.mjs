import {setIncoming,incoming} from './boardBranches.mjs'

// The model chooses every position and every edge. Immutable revisions make
// alternative compositions comparable, and a failed revision cannot alter a prior draft.
export function sketchBook(){
 const drafts=new Map()
 return {
  clear:()=>drafts.clear(),
  get(q){
   const prior=drafts.get(q.draft_id)
   if(!prior||prior.project_id!==q.project_id)throw Error('草稿已过期或不属于该项目，请重新预演')
   return prior
  },
  keep(id,draft){
   drafts.set(id,draft)
   if(drafts.size>8)drafts.delete(drafts.keys().next().value)
  },
  remove:id=>drafts.delete(id)
 }
}

function revise(base,patch=[],omit=[],max,card=false){
 const entries=new Map(base),seen=new Set()
 for(const k of omit){
  if(!entries.delete(k))throw Error('草稿不存在 '+k)
 }
 for(const item of patch){
  const key=item.key
  if(seen.has(key))throw Error('重复的 key '+key)
  seen.add(key)
  const merged={...entries.get(key)}
  if(card&&(item.file_id||item.event_id||item.root_id)){
   for(const field of ['file_id','event_id','root_id','relative'])delete merged[field]
  }
  Object.assign(merged,item)
  entries.set(key,merged)
 }
 if(entries.size>max)throw Error('超出草稿容量，请拆分专题')
 return entries
}
export function composeSketch(q,prior,bind,uid){
 const nodes=revise(prior?.nodes,q.nodes,q.omit_nodes,180,true)
 const links=revise(prior?.links,q.links,q.omit_links,300)
 if(q.omit_nodes?.length){
  const removed=new Set(q.omit_nodes.filter(k=>!nodes.has(k)))
  const changed=new Set(q.links?.map(e=>e.key))
  for(const [key,e] of links)if(!changed.has(key)&&(removed.has(e.from)||removed.has(e.to)))links.delete(key)
 }
 const name=q.name||prior?.name,root=q.root_key||prior?.root||nodes.keys().next().value
 if(!name||!nodes.has(root))throw Error('请提供画布名称和有效的中心节点')
 const intent=q.intent??prior?.intent
 const b={id:uid(),name,intent,nodes:[],flows:[],bends:{}}
 const ids=new Map(),wires=new Map(),parents=new Map(),pairs=new Set()
 const keys=[root,...[...nodes.keys()].filter(k=>k!==root)]
 for(const key of keys){
  const {label,file_id,event_id,root_id,relative,x,y,width,height,shape,color,caption}=nodes.get(key)
  if(x===undefined||y===undefined)throw Error('请指定节点 '+key+' 的 x、y 中心坐标')
  const props=bind({label,file_id,event_id,root_id,relative})
  const n={id:uid(),parent:'',x,y,...props}
  for(const [k,v] of Object.entries({width,height,shape,color,caption}))if(v!==undefined)n[k]=v
  b.nodes.push(n);ids.set(key,n.id);parents.set(key,[])
 }
 for(const [key,e] of links){
  const {from,to,kind='flow',label,color,pattern,bend,routing,caption}=e
  if(!ids.has(from)||!ids.has(to)||from===to)throw Error('请检查连线 '+key+' 的起点和终点')
  const pair=JSON.stringify([kind,from,to])
  if(pairs.has(pair))throw Error('重复连线 '+key)
  pairs.add(pair)
  if(kind==='branch'){
   if(to===root)throw Error('不能将中心节点作为子分支')
   if(label)throw Error('分支不显示标签，请改用 caption 或 flow')
   parents.get(to).push({from,key,bend,branch:{color,pattern,routing,caption}})
  }else{
   if(routing==='rail')throw Error('rail 仅适用于分支')
   const f={id:uid(),from:ids.get(from),to:ids.get(to),label:label||'',color,pattern,bend,caption}
   b.flows.push(f);wires.set(key,f.id)
  }
 }
 const visiting=new Set(),done=new Set()
 function check(k){
  if(visiting.has(k))throw Error('归属分支存在循环 '+k+'，反馈回路请用 flow')
  if(done.has(k))return
  visiting.add(k)
  for(const e of parents.get(k))check(e.from)
  visiting.delete(k);done.add(k)
 }
 for(const [i,k] of keys.entries()){
  check(k)
  const n=b.nodes[i],arcs=parents.get(k)
  setIncoming(b,n,arcs.map(e=>({from:ids.get(e.from),branch:e.branch})))
  incoming(n).forEach((edge,j)=>{
   const original=arcs[j]
   if(original.bend)b.bends[edge.key]=original.bend
   wires.set(original.key,edge.key)
  })
 }
 return {project_id:q.project_id,root,name,intent,nodes,links,b,ids:Object.fromEntries(ids),wires:Object.fromEntries(wires)}
}
