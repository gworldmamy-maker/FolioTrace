// Remember a point on the fitted page/image. Apply after the updated layout
// is measurable so smaller, centred surfaces work as well as scrolling ones.
export function zoomAnchor(view,surface,event){
 const before=surface.getBoundingClientRect(),box=view.getBoundingClientRect()
 const x=event?.clientX??box.left+view.clientWidth/2,y=event?.clientY??box.top+view.clientHeight/2
 const fraction=(offset,length)=>length?Math.min(1,Math.max(0,offset/length)):.5
 const u=fraction(x-before.left,before.width),v=fraction(y-before.top,before.height)
 return ()=>{
  const after=surface.getBoundingClientRect()
  view.scrollLeft+=after.left+u*after.width-x
  view.scrollTop+=after.top+v*after.height-y
 }
}

// Keep normal click-to-zoom, but consume the click generated at drag end.
export function panSurface(node){
 const view=node.parentElement
 let drag,moved=false
 function start(e){
  if(!e.isPrimary||e.button!==0)return
  moved=false
  if(e.isTrusted&&e.buttons)node.setPointerCapture(e.pointerId)
  drag={id:e.pointerId,x:e.clientX,y:e.clientY,left:view.scrollLeft,top:view.scrollTop}
 }
 function move(e){
  if(drag?.id!==e.pointerId)return
  const dx=e.clientX-drag.x,dy=e.clientY-drag.y
  if(!moved&&Math.hypot(dx,dy)<4)return
  moved=true
  view.scrollTo(drag.left-dx,drag.top-dy)
 }
 function finish(e){if(drag?.id===e.pointerId)drag=null}
 function click(e){
  if(moved&&e.detail){e.preventDefault();e.stopImmediatePropagation()}
  moved=false
 }
 const controller=new AbortController()
 for(const [event,listener] of Object.entries({pointerdown:start,pointermove:move,pointerup:finish,pointercancel:finish,lostpointercapture:finish,click})){
  node.addEventListener(event,listener,{capture:true,signal:controller.signal})
 }
 return {destroy:()=>controller.abort()}
}
