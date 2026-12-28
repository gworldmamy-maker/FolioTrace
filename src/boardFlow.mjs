import {incoming, setIncoming, wouldCycle} from './boardBranches.mjs'

export const isPoint=p=>Number.isFinite(p?.x)&&Number.isFinite(p?.y)
export const sameEnd=(a,b)=>a===b||isPoint(a)&&isPoint(b)&&a.x===b.x&&a.y===b.y
export const resolveEnd=(end,map)=>isPoint(end)?end:map.get(end)
export const branchColors=['#4b9d8b','#be9566','#859acd','#819a8c']

// Work in unscaled canvas coordinates. Keep arrowheads clear of the node outline.
function extent(n, sizes) {
 const {w,h}=sizes.get(n.id) || {w:n.width||154,h:n.height||46}
 return {x:w/2+7,y:h/2+7}
}

// Store the bend relative to the pair so moving the two nodes moves their curve too.
export function bendAt(a,z,x,y){
 return {x:x-(a.x+z.x)/2,y:y-(a.y+z.y)/2}
}
export function via(a,z,bend,from=a,to=z){
 const x=(a.x+z.x)/2+bend.x,y=(a.y+z.y)/2+bend.y
 // B(.5) passes exactly through the handle.
 const cx=2*x-(from.x+to.x)/2,cy=2*y-(from.y+to.y)/2
 return {d:'M'+from.x+' '+from.y+' Q'+cx+' '+cy+' '+to.x+' '+to.y,x,y,from,to}
}
function clip(n,t,size){
 const dx=t.x-n.x,dy=t.y-n.y
 const ratio=Math.max(Math.abs(dx)/size.x,Math.abs(dy)/size.y)
 return ratio?{x:n.x+dx/ratio,y:n.y+dy/ratio}:{x:n.x+size.x,y:n.y}
}
export function route(a,z,sizes,reverse=false,bend=null,ports=null) {
 const dx=z.x-a.x,dy=z.y-a.y
 const A=a.id?extent(a,sizes):{x:0,y:0}, B=z.id?extent(z,sizes):{x:0,y:0}
 if(bend&&Number.isFinite(bend.x)&&Number.isFinite(bend.y)){
   const control={x:(a.x+z.x)/2+bend.x*2,y:(a.y+z.y)/2+bend.y*2}
   return via(a,z,bend,a.id?clip(a,control,A):a,z.id?clip(z,control,B):z)
 }
 if(!a.id||!z.id){
   const from=a.id?clip(a,z,A):a,to=z.id?clip(z,a,B):z
   return {d:'M'+from.x+' '+from.y+' L'+to.x+' '+to.y,from,to,x:(from.x+to.x)/2,y:(from.y+to.y)/2}
 }
 const horizontal=Math.abs(dx)>A.x+B.x+12 && Math.abs(dy)<Math.abs(dx)*1.15
 const sign=horizontal ? Math.sign(dx) : Math.sign(dy)||1
 const x=a.x+(horizontal?sign*A.x:0), y=a.y+(horizontal?0:sign*A.y)
 const u=z.x-(horizontal?sign*B.x:0), v=z.y-(horizontal?0:sign*B.y)
 // Return links and long jumps run outside the row instead of tracing through nodes.
 if(horizontal && (reverse || Math.abs(dx)>420 && Math.abs(dy)<100)) {
   const side=dx>0?-1:1, top=(side===-1?Math.min(a.y-A.y,z.y-B.y):Math.max(a.y+A.y,z.y+B.y))+side*58
   const start=a.y+side*A.y,end=z.y+side*B.y
   return {from:{x:a.x,y:start},to:{x:z.x,y:end},d:`M${a.x} ${start} Q${a.x} ${top} ${a.x+sign*40} ${top} H${z.x-sign*40} Q${z.x} ${top} ${z.x} ${end}`,x:(a.x+z.x)/2,y:top}
 }
 if(!horizontal && (reverse || Math.abs(dy)<A.y+B.y+12 || Math.abs(dy)>192 && Math.abs(dx)<100)) {
   if(Math.abs(dx)>110 && Math.abs(dy)<A.y+B.y+12) {
     const side=dx>0?-1:1, top=(side===-1?Math.min(a.y-A.y,z.y-B.y):Math.max(a.y+A.y,z.y+B.y))+side*56
     return {from:{x:a.x,y:a.y+side*A.y},to:{x:z.x,y:z.y+side*B.y},d:`M${a.x} ${a.y+side*A.y} C${a.x} ${top} ${z.x} ${top} ${z.x} ${z.y+side*B.y}`,x:(a.x+z.x)/2,y:(a.y+z.y+side*(A.y+B.y)+6*top)/8}
   }
   const side=dy>=0?1:-1, outside=side===1?Math.max(a.x+A.x,z.x+B.x)+66:Math.min(a.x-A.x,z.x-B.x)-66
   const start=a.x+side*A.x,end=z.x+side*B.x
   return {from:{x:start,y:a.y},to:{x:end,y:z.y},d:`M${start} ${a.y} C${outside} ${a.y} ${outside} ${z.y} ${end} ${z.y}`,x:(start+end+6*outside)/8,y:(a.y+z.y)/2}
 }
 if(ports)ports.axis=horizontal?'y':'x'
 return cubic(x,y,u,v,horizontal)
}
function cubic(x,y,u,v,horizontal){
 const midX=(x+u)/2,midY=(y+v)/2
 const d=horizontal?`M${x} ${y} C${midX} ${y} ${midX} ${v} ${u} ${v}`:`M${x} ${y} C${x} ${midY} ${u} ${midY} ${u} ${v}`
 return {d,x:midX,y:midY,from:{x,y},to:{x:u,y:v}}
}

export function flowPaths(flows,visible,sizes,draft=null) {
 const map=new Map(visible.map(n=>[n.id,n]))
 const pairs=new Set(flows.filter(f=>!isPoint(f.from)&&!isPoint(f.to)).map(f=>f.from+'>'+f.to))
 const result=[],groups=new Map(),changed=new Map()
 for(const f of flows) {
   const a=resolveEnd(f.from,map), z=resolveEnd(f.to,map)
   if(!a||!z||a===z)continue
   const ports={}
   const line={f,...route(a,z,sizes,a.id&&z.id&&pairs.has(f.to+'>'+f.from),draft?.id===f.id?draft.bend:f.bend,ports)}
   result.push(line)
   // Spread straight-on connectors sharing a face, leaving explicitly bent lines alone.
   if(!ports.axis)continue
   const axis=ports.axis,other=axis==='x'?'y':'x'
   for(const [n,end,peer] of [[a,line.from,z],[z,line.to,a]]){
     if(n.shape==='diamond'||n.shape==='oval')continue
     const key=n.id+':'+axis+':'+Math.sign(end[other]-n[other])
     if(!groups.has(key))groups.set(key,[])
     groups.get(key).push({line,n,end,axis,order:peer[axis]})
   }
 }
 for(const group of groups.values()){
   if(group.length<2)continue
   group.sort((a,b)=>a.order-b.order)
   const {axis,n}=group[0]
   const step=Math.min(22,(extent(n,sizes)[axis]-7)*1.15/(group.length-1))
   group.forEach(({line,end},i)=>{
     end[axis]+=step*(i-(group.length-1)/2)
     changed.set(line,axis)
   })
 }
 for(const [line,axis] of changed){
   const {from:a,to:z}=line
   Object.assign(line,cubic(a.x,a.y,z.x,z.y,axis==='y'))
 }
 return result
}

// Layer the directed graph. At a cycle, continue from its first remaining item.
// Tree-only branches remain attached to their nearest material or topic.
export function layoutFlow(nodes,flows,sizes=new Map()) {
 const graph=new Map(nodes.map(n=>[n.id,{n,rank:0,incoming:0,out:[],done:false}]))
 function connect(a,z) { if(a&&z&&a!==z){a.out.push(z);z.incoming++} }
 for(const f of flows)connect(graph.get(f.from),graph.get(f.to))
 const wired=new Set([...graph.values()].filter(v=>v.incoming||v.out.length))
 for(const item of graph.values()){
   // A topic's incidental parent must not tie a flow input to its own output.
   if(wired.has(item))continue
   for(const {from} of incoming(item.n)){
     const source=graph.get(from)
     if(source&&!source.n.fold&&!item.out.includes(source)&&!source.out.includes(item))connect(source,item)
   }
 }
 const all=[...graph.values()]
 const queue=all.filter(v=>!v.incoming)
 let head=0,cycle=0
 const columns=[]
 while(head<all.length) {
   if(head===queue.length) {
     while(all[cycle].done)cycle++
     queue.push(all[cycle])
   }
   const item=queue[head++]
   item.done=true
   ;(columns[item.rank]??=[]).push(item.n)
   for(const next of item.out)if(!next.done) {
     next.rank=Math.max(next.rank,item.rank+1)
     if(!--next.incoming)queue.push(next)
   }
 }
 const width=n=>Math.max(226,sizes.get(n.id)?.w||n.width||0),height=n=>Math.max(94,sizes.get(n.id)?.h||n.height||0)
 const locked=nodes.filter(n=>n.lock).sort((a,b)=>a.y-height(a)/2-(b.y-height(b)/2))
 let x=0,previous=0
 columns.forEach((column,col)=>{
   const w=Math.max(...column.map(width))
   if(col)x+=(previous+w)/2+102
   previous=w
   let y=-(column.reduce((total,n)=>total+height(n)+30,0)-30)/2
   for(const n of column){
     const h=height(n)
     if(!n.lock){
       for(const fixed of locked){
         if(Math.abs(x-fixed.x)>=(width(n)+width(fixed))/2+20)continue
         if(y+h+12<=fixed.y-height(fixed)/2)break
         y=Math.max(y,fixed.y+height(fixed)/2+12)
       }
       n.x=x;n.y=y+h/2
     }
     y+=h+30
   }
 })
}

export function translateFreeEnds(flows,selection,dx,dy){
 const shift=p=>({x:p.x+dx,y:p.y+dy})
 const end=p=>!isPoint(p)?p:p.anchor?{...shift(p),anchor:shift(p.anchor)}:shift(p)
 return flows.map(f=>selection.has(f.id)?{...f,from:end(f.from),to:end(f.to)}:f)
}

// A free end keeps the original socket and the former node's centre. This lets
// one drop replace all the wires of a large node, even after reopening a board.
export function removeNodes(board, ids, {sizes=new Map(),lineIds=new Set(),uid}={}) {
 const removed=new Set(ids)
 removed.delete(board.nodes[0].id)
 const byId=new Map(board.nodes.map(n=>[n.id,n]))
 const kept=board.nodes.filter(n=>!removed.has(n.id))
 const next=[]
 const detach=(id,p)=>{
  if(!removed.has(id))return id
  const n=byId.get(id)
  return {x:p.x,y:p.y,anchor:{x:n.x,y:n.y}}
 }
 const routes=new Map(flowPaths(board.flows||[],board.nodes,sizes).map(p=>[p.f,p]))
 for(const f of board.flows||[]){
  if(lineIds.has(f.id))continue
  const path=routes.get(f)
  if(path&&(removed.has(f.from)||removed.has(f.to))){
   next.push({...f,from:detach(f.from,path.from),to:detach(f.to,path.to)})
  }else next.push(f)
 }
 // Preserve a broken branch as a drawable wire. Only fully connected branches
 // belong to the hierarchy, otherwise folding/layout would hide the free end.
 for(const [index,n] of board.nodes.entries()){
  const edges=incoming(n),survivors=[]
  for(const e of edges){
   if(lineIds.has(e.key))continue
   if(!removed.has(n.id)&&!removed.has(e.from)){survivors.push(e);continue}
   const parent=byId.get(e.from)
   if(!parent||!uid)continue
   const bend=board.bends?.[e.key]
   const path=route(parent,n,sizes,false,bend)
   next.push({id:uid(),branchLine:true,label:'',...e.branch,
    color:e.branch?.color||branchColors[(index-1+edges.indexOf(e))%4],
    from:detach(e.from,path.from),to:detach(n.id,path.to),...(bend?{bend}:{})})
  }
  if(survivors.length!==edges.length)setIncoming(board,n,survivors)
 }
 board.nodes=kept
 board.flows=next
 for(const dict of [board.bends,board.lineStyles])if(dict)for(const k of Object.keys(dict)){
  const [kind,a,b]=k.split(':')
  if((kind==='tree'||kind==='relation')&&(removed.has(a)||removed.has(b)))delete dict[k]
 }
}

// Resolve a wire only if the new endpoints form a valid connection. Invalid
// drops leave the original line and its metadata untouched.
export function reconnectLine(board,f,end,value,byId){
 const next={...f,[end]:value}
 const {from,to}=next
 if(sameEnd(from,to))return '请选择另一个节点'
 if(next.branchLine&&!isPoint(from)&&!isPoint(to)){
  const n=byId.get(to)
  if(!n||!byId.has(from)||n===board.nodes[0]||wouldCycle(byId,from,to))return '无法连接到中心节点或形成循环分支'
  const sources=incoming(n)
  if(sources.some(e=>e.from===from))return '这条分支已存在'
  setIncoming(board,n,[...sources,{from,branch:{color:f.color,pattern:f.pattern}}])
  byId.get(from).fold=false
  if(f.bend)board.bends={...board.bends,[incoming(n).at(-1).key]:f.bend}
  board.flows=board.flows.filter(x=>x!==f)
 }else{
  if(board.flows.some(x=>x!==f&&!!x.branchLine===!!f.branchLine&&sameEnd(x.from,from)&&sameEnd(x.to,to)))return '这两个端点间已有同向连线'
  board.flows=board.flows.map(x=>x===f?next:x)
 }
}

// Only a single deliberate drag/drop can snap. Never attach during layout,
// loading, undo or group movement.
export function snapLines(board,n,sizes,scale=1,visibleIds=null){
 const byId=new Map(board.nodes.map(item=>[item.id,item]))
 const {w,h}=sizes.get(n.id)||{w:n.width||100,h:n.height||46}
 const pad=Math.min(30,12/scale)
 const near=p=>Math.abs(n.x-p.x)<=w/2+pad&&Math.abs(n.y-p.y)<=h/2+pad
 let count=0
 for(const f of board.flows||[]){
  if(visibleIds&&!visibleIds.has(f.id))continue
  if(f.from===n.id||f.to===n.id)continue
  const ends=['from','to'].filter(k=>isPoint(f[k])&&(near(f[k])||f[k].anchor&&near(f[k].anchor)))
  if(!ends.length)continue
  const distance=k=>Math.hypot(f[k].x-n.x,f[k].y-n.y)
  ends.sort((a,b)=>distance(a)-distance(b))
  if(!reconnectLine(board,f,ends[0],n.id,byId))count++
 }
 return count
}
