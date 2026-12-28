// Keep every non-conflicting card anchored. For a displaced card, project
// nearby boxes onto each axis and choose the shortest free translation.
export function separateNodes(nodes,sizes=new Map()){
 if(nodes.length>2000)throw Error('请折叠部分分支后再整理，单次最多 2000 个可见节点')
 const fixed=[],moving=[],changes=[]
 const boxes=nodes.map(n=>({id:n.id,x:n.x,y:n.y,w:(sizes.get(n.id)?.w||n.width||154)/2,h:(sizes.get(n.id)?.h||n.height||46)/2,lock:n.lock}))
 const collides=(a,b)=>Math.abs(a.x-b.x)<a.w+b.w&&Math.abs(a.y-b.y)<a.h+b.h
 for(const b of boxes)if(b.lock)fixed.push(b)
 for(const b of boxes)if(!b.lock)(fixed.some(a=>collides(a,b))?moving:fixed).push(b)
 function nearest(n,key,axis,orthogonal,size){
  const spans=[]
  for(const a of fixed){
   if(Math.abs(a[orthogonal]-n[orthogonal])>=a[size]+n[size]+20)continue
   const pad=a[axis]+n[axis]+24
   spans.push([a[key]-pad,a[key]+pad])
  }
  let left=n[key],right=n[key]
  spans.sort((a,b)=>a[0]-b[0])
  for(const [lo,hi] of spans)if(lo<right&&hi>right)right=hi
  spans.sort((a,b)=>b[1]-a[1])
  for(const [lo,hi] of spans)if(lo<left&&hi>left)left=lo
  return [right,left].filter(p=>Math.abs(p)<=50000).sort((a,b)=>Math.abs(a-n[key])-Math.abs(b-n[key]))[0]
 }
 for(const n of moving){
  const x=nearest(n,'x','w','y','h'),y=nearest(n,'y','h','x','w')
  if(x===undefined&&y===undefined)throw Error('画布边界附近没有空间，请手动调整')
  if(y===undefined||Math.abs(x-n.x)<Math.abs(y-n.y))n.x=x
  else n.y=y
  changes.push({id:n.id,x:n.x,y:n.y})
  fixed.push(n)
 }
 return changes
}
