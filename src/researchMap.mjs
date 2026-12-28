import {incoming,setIncoming} from './boardBranches.mjs'
const mean=(xs,fallback)=>xs.length?Math.round(xs.reduce((a,b)=>a+b,0)/xs.length):fallback
export function guide(b){
 const stages=b?.nodes.slice(1).filter(n=>!incoming(n).length&&!n.file&&!n.dir&&!n.event).sort((a,b)=>a.x-b.x)||[]
 const ids=new Set(stages.map(n=>n.id))
 const main=(b?.flows||[]).filter(f=>ids.has(f.from)&&ids.has(f.to))
 const dashed=b?.flows?.find(f=>f.pattern==='dash')
 return {
  intent:b?.intent||'',
  stages:stages.map(({id,label,x,y,color})=>({id,label,x,y,color})),
  titleColor:b?.nodes[0].color||'#374151',stageColor:stages.find(s=>s.color)?.color||'#2563eb',
  spacing:mean(stages.slice(1).map((s,i)=>s.x-stages[i].x),1100),
  rise:mean(main.filter(f=>f.bend?.y<0).map(f=>-f.bend.y),400),
  transferColor:dashed?.color||'#d74949',
  shared:b?.nodes.filter(n=>incoming(n).length>1).map(n=>n.id)||[],
  instructions:'参考图只提供视觉规则。按目标项目的真实资料、事件和决策组织，用分支表示归属，箭头表示已核实的流向。共用资料保留一个节点。阶段并列时传 sequence=false。'
 }
}
export function researchMap(b,q,reference,bind,uid){
 const style=guide(reference),nodes=new Map(),children=new Map(),flows=[],seen=new Set()
 function add(item,props){
  if(nodes.has(item.key))throw Error('重复的节点 key '+item.key)
  const n={id:uid(),parent:'',...props}
  nodes.set(item.key,n);children.set(item.key,[]);b.nodes.push(n)
 }
 const get=k=>{if(!nodes.has(k))throw Error('未知节点 '+k);return nodes.get(k)}
 for(const s of q.stages)add(s,{label:s.label,color:style.stageColor})
 for(const item of q.items)add(item,bind(item))
 for(const item of q.items){
  const n=get(item.key),parents=[...new Set(item.parents)]
  setIncoming(b,n,parents.map(k=>({from:get(k).id,branch:{}})))
  children.get(parents[0]).push(item.key)
 }
 const active=new Set()
 function check(k){
  if(active.has(k))throw Error('分支不能循环')
  if(seen.has(k))return
  active.add(k)
  for(const e of incoming(get(k)))check(keys.get(e.from))
  active.delete(k);seen.add(k)
 }
 const keys=new Map([...nodes].map(([k,n])=>[n.id,k]))
 for(const k of nodes.keys())check(k)
 const width=k=>Math.max(1,children.get(k).reduce((total,c)=>total+width(c),0))
 const depth=k=>Math.max(0,...children.get(k).map(c=>1+depth(c)))
 const step=310,row=144
 function place(k,x,y,dir){
  const n=get(k)
  n.x=x;n.y=y
  let top=y-width(k)*row/2
  for(const c of children.get(k)){
   const size=width(c)*row
   place(c,x+dir*step,top+size/2,dir)
   top+=size
  }
 }
 const rise=Math.max(240,Math.min(style.rise,850),...q.stages.map(s=>width(s.key)*row/2+130))
 function connect(from,to,props){
  const a=get(from),z=get(to)
  if(a===z||flows.some(f=>f.from===a.id&&f.to===z.id))throw Error('请检查自连或重复连线')
  flows.push({id:uid(),from:a.id,to:z.id,...props})
 }
 let x=0
 for(const [i,s] of q.stages.entries()){
  const last=i===q.stages.length-1
  if(i){
   const prev=q.stages[i-1].key
   x+=Math.max(720,Math.min(1800,style.spacing),(depth(prev)+(last?depth(s.key):0)+1)*step)
   if(q.sequence!==false&&!q.links?.some(l=>l.from===prev&&l.to===s.key))
    connect(prev,s.key,{label:s.transition||'',color:style.stageColor,bend:{x:0,y:-rise}})
  }
  place(s.key,x,0,last?-1:1)
 }
 Object.assign(b.nodes[0],{label:q.title||q.name,x:x/2,y:-rise-165,color:style.titleColor,mapRole:'title'})
 for(const {from,to,label,color,pattern,bend} of q.links||[]){
  const dashed=pattern?pattern==='dash':/输出|计算|导出/.test(label)
  connect(from,to,{label,color:color??(dashed?style.transferColor:style.stageColor),pattern:pattern??(dashed?'dash':'solid'),bend:bend===undefined?{x:0,y:90}:bend})
 }
 b.flows=flows
 return Object.fromEntries([...nodes].map(([k,n])=>[k,n.id]))
}
