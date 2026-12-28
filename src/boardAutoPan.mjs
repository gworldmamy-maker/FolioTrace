// The raw pointer is still used for hit testing and release. Only project the
// preview tip onto the stage, so a link cannot latch onto an off-canvas target.
export function linkTip(rect,point){
 const {left,top,width,height}=rect
 const {clientX:x,clientY:y}=point
 if(!(width>0&&height>0&&Number.isFinite(x)&&Number.isFinite(y)))return null
 if(x>=left&&x<left+width&&y>=top&&y<top+height)return null
 const clip=(n,start,length)=>{
  const inset=Math.min(5,length/2)
  return Math.max(start+inset,Math.min(start+length-inset,n))
 }
 return {clientX:clip(x,left,width),clientY:clip(y,top,height)}
}

// CSS pixels. Pan the world opposite the pointer's edge, independently of zoom.
// A short dwell keeps ordinary passes over the edge from moving the canvas.
export function edgePan(rect, point, now, previous=null) {
 const x=point.clientX-rect.left,y=point.clientY-rect.top
 const {width,height}=rect
 if(!(x>=0&&x<width&&y>=0&&y<height))return null
 function pressure(p,size){
  const band=Math.min(44,size/5)
  return Math.max(0,1-p/band)-Math.max(0,1-(size-p)/band)
 }
 const h=pressure(x,width),v=pressure(y,height)
 if(!h&&!v)return null
 // Crossing a corner is continuous. Jumping to the opposite side starts afresh.
 const keep=previous&&previous.h*h+previous.v*v>0&&now-previous.last<200
 const start=keep?previous.start:now
 const elapsed=Math.max(0,now-start-120)
 const dt=keep?Math.min(40,elapsed,Math.max(0,now-previous.last)):0
 const distance=.56*dt*Math.min(1,elapsed/100)/Math.max(1,Math.hypot(h,v))
 return {start,last:now,h,v,dx:h*distance,dy:v*distance}
}
