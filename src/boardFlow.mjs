import {incoming, setIncoming} from './boardBranches.mjs'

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
export function route(a,z,sizes,reverse=false,bend=null) {
 const dx=z.x-a.x,dy=z.y-a.y
 const A=a.id?extent(a,sizes):{x:0,y:0}, B=z.id?extent(z,sizes):{x:0,y:0}
 if(bend&&Number.isFinite(bend.x)&&Number.isFinite(bend.y)){
   const control={x:(a.x+z.x)/2+bend.x*2,y:(a.y+z.y)/2+bend.y*2}
   return via(a,z,bend,clip(a,control,A),z.id?clip(z,control,B):z)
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
 const midX=(x+u)/2,midY=(y+v)/2
 const d=horizontal?`M${x} ${y} C${midX} ${y} ${midX} ${v} ${u} ${v}`:`M${x} ${y} C${x} ${midY} ${u} ${midY} ${u} ${v}`
 return {d,x:midX,y:midY,from:{x,y},to:{x:u,y:v}}
}

export function flowPaths(flows,visible,sizes,draft=null) {
 const map=new Map(visible.map(n=>[n.id,n]))
 const pairs=new Set(flows.map(f=>f.from+'>'+f.to))
 const result=[]
 for(const f of flows) {
   const a=map.get(f.from), z=map.get(f.to)
   if(a&&z&&a!==z)result.push({f,...route(a,z,sizes,pairs.has(f.to+'>'+f.from),draft?.id===f.id?draft.bend:f.bend)})
 }
 return result
}

// Layer the directed graph. At a cycle, continue from its first remaining item.
// Tree-only branches remain attached to their nearest material or topic.
export function layoutFlow(nodes,flows,sizes=new Map()) {
 const graph=new Map(nodes.map(n=>[n.id,{n,rank:0,incoming:0,out:[],done:false}]))
 function connect(a,z) { if(a&&z&&a!==z){a.out.push(z);z.incoming++} }
 for(const f of flows)connect(graph.get(f.from),graph.get(f.to))
 for(const item of graph.values()){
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

// Remove view nodes only. Outside references, evidence and disk files stay intact.
export function removeNodes(board, ids) {
 const root=board.nodes[0]
 const removed=new Set(ids)
 removed.delete(root.id)
 const byId=new Map(board.nodes.map(n=>[n.id,n]))
 const kept=board.nodes.filter(n=>!removed.has(n.id))
 for(const n of kept){
  const edges=incoming(n)
  if(!edges.some(e=>removed.has(e.from)))continue
  const survivors=edges.filter(e=>!removed.has(e.from))
  // Retain direct links first. Only orphaned nodes need to move up a level.
  if(!survivors.length){
   const queue=edges.slice(),seen=new Set()
   for(const edge of queue){
    if(seen.has(edge.from))continue
    seen.add(edge.from)
    const source=byId.get(edge.from)
    if(!source)continue
    if(removed.has(edge.from))queue.push(...incoming(source))
    else survivors.push({from:edge.from,branch:edges[0].branch})
   }
  }
  setIncoming(board,n,survivors)
 }
 board.nodes=kept
 board.flows=(board.flows||[]).filter(f=>!removed.has(f.from)&&!removed.has(f.to))
 for(const dict of [board.bends,board.lineStyles])if(dict)for(const k of Object.keys(dict)){
  const [kind,a,b]=k.split(':')
  if(kind==='tree'&&(removed.has(a)||removed.has(b))||kind==='relation'&&(removed.has(a)||removed.has(b)))delete dict[k]
 }
}
