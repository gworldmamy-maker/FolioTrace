// Cache geometry for one drag. Query the actual SVG route, including automatic
// detours and hand-bent branches. A bounding box alone selects empty corners.
export function linePicker(stage,scale){
 const paths=Array.from(stage.querySelectorAll('[data-wire]'),group=>{
  const path=group.querySelector('.branch-hit,.relation-hit,.flow-hit')
  const box=path.getBBox()
  const length=path.getTotalLength(),points=new Map()
  function point(d){
   if(!points.has(d))points.set(d,path.getPointAtLength(d))
   return points.get(d)
  }
  return {id:group.dataset.wire,box,length,point}
 })
 return (left,top,right,bottom,ids)=>{
  const tolerance=2/scale
  for(const {id,box,length,point} of paths){
   if(box.x>right+tolerance||box.x+box.width<left-tolerance||
      box.y>bottom+tolerance||box.y+box.height<top-tolerance)continue
   // No point on a sub-arc can be farther than half its length from its midpoint.
   function intersects(start,end){
    const mid=(start+end)/2,p=point(mid)
    const distance=Math.max(left-p.x,p.x-right,top-p.y,p.y-bottom)
    if(distance<=tolerance)return true
    if(distance>tolerance+(end-start)/2||end-start<=tolerance)return false
    return intersects(start,mid)||intersects(mid,end)
   }
   if(intersects(0,length))ids.add(id)
  }
 }
}
