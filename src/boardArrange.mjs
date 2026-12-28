// Work in unscaled board coordinates. Compute a complete plan before opening
// an undo entry so locked nodes can veto a change without partially applying it.
const epsilon=1e-6
const conflict={warning:'锁定位置有冲突，请减少选中的锁定节点或先解锁'}

export function planArrangement(nodes,sizes,axis,mode){
 const spacing=mode==='space'
 if(nodes.length<(spacing?3:2))return {warning:spacing?'等距分布需要至少 3 个节点':'请选择至少 2 个节点'}
 const horizontal=axis==='x'
 const boxes=nodes.map(n=>({
  n,c:n[axis],
  half:(horizontal?sizes.get(n.id)?.w||n.width||154:sizes.get(n.id)?.h||n.height||46)/2
 }))
 let position
 if(spacing){
  // Preserve the order and outside endpoints when there's room. If the
  // selection overlaps, expand it around its centre (or the locked anchor).
  boxes.sort((a,b)=>a.c-b.c)
  let width=0
  const fixed=[]
  for(const [i,box] of boxes.entries()){
   box.offset=width+box.half
   width+=2*box.half
   if(box.n.lock)fixed.push(i)
  }
  const first=boxes[0],last=boxes.at(-1)
  const left=first.c-first.half,right=last.c+last.half
  let gap=(right-left-width)/(boxes.length-1)
  if(fixed.length>=2){
   const i=fixed[0],j=fixed.at(-1)
   gap=(boxes[j].c-boxes[i].c-(boxes[j].offset-boxes[i].offset))/(j-i)
   if(gap < -epsilon)return conflict
  }else if(gap < -epsilon)gap=24
  const anchor=boxes[fixed[0]]
  const start=anchor?anchor.c-anchor.offset-gap*fixed[0]:(left+right-width-gap*(boxes.length-1))/2
  position=(box,i)=>start+box.offset+gap*i
 }else{
  const anchor=boxes.find(box=>box.n.lock)
  const direction=mode==='start'?-1:mode==='end'?1:0
  let lo=Infinity,hi=-Infinity
  for(const box of boxes){
   lo=Math.min(lo,box.c-box.half)
   hi=Math.max(hi,box.c+box.half)
  }
  const guide=anchor?anchor.c+direction*anchor.half:direction<0?lo:direction>0?hi:(lo+hi)/2
  position=box=>guide-direction*box.half
 }
 const moves=[]
 for(const [i,box] of boxes.entries()){
  const value=position(box,i)
  if(Math.abs(value-box.c)<=epsilon)continue
  if(box.n.lock)return conflict
  moves.push([box.n,value])
 }
 return {moves}
}
