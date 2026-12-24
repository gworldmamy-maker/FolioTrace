// Reuse the original button/checkbox click for every input method. Only the
// thumb moves while dragging, so crossing a tab never opens it or saves data.
export function slide(track){
 const toggle=track.matches('input[type=checkbox]')
 const buttons=()=>Array.from(track.querySelectorAll(':scope > button'))
 const listeners=new AbortController()
 const listen=(el,type,fn,capture=false)=>el.addEventListener(type,fn,{capture,signal:listeners.signal})
 let drag,blockClick=false
 function down(e){
  if(drag||e.button!==0||!e.isPrimary||track.disabled)return
  blockClick=false
  const items=toggle?[]:buttons()
  const owner=toggle?track:e.target.closest('button')
  if(!owner||owner.disabled||(!toggle&&!items.includes(owner)))return
  const rect=track.getBoundingClientRect()
  const centers=items.map(item=>{const r=item.getBoundingClientRect();return r.x+r.width/2})
  drag={id:e.pointerId,x:e.clientX,owner,items,centers,rect,sliding:false}
  owner.setPointerCapture(e.pointerId)
 }
 function move(e){
  if(!drag||drag.id!==e.pointerId)return
  const {rect,centers}=drag
  if(!drag.sliding&&Math.abs(e.clientX-drag.x)<4)return
  drag.sliding=true
  track.setAttribute('data-sliding','')
  const offset=toggle?(e.clientX-rect.left-10)/(rect.width-20):(e.clientX-centers[0])/(centers[1]-centers[0])
  drag.pos=Math.min(toggle?1:centers.length-1,Math.max(0,offset))
  track.style.setProperty('--slide-pos',String(drag.pos))
 }
 function finish(e,commit){
  if(!drag||e.pointerId!==undefined&&e.pointerId!==drag.id)return
  const {owner,id,sliding,items,rect,pos}=drag
  drag=null
  if(!commit&&owner.hasPointerCapture(id))owner.releasePointerCapture(id)
  track.removeAttribute('data-sliding')
  track.style.removeProperty('--slide-pos')
  if(!sliding&&commit)return
  // A native click can follow pointerup on the original captured button.
  blockClick=true
  if(!commit||e.clientY<rect.top-16||e.clientY>rect.bottom+16||
    e.clientX<rect.left-25||e.clientX>rect.right+25)return
  if(toggle){
   if(track.checked!==Boolean(Math.round(pos)))track.click()
  }else activate(items[Math.round(pos)])
 }
 function activate(item){
  if(!item||item.disabled)return
  item.focus({preventScroll:true})
  if(item.getAttribute('aria-pressed')!=='true')item.click()
 }
 listen(track,'pointerdown',down)
 listen(track,'pointermove',move)
 listen(track,'pointerup',e=>{move(e);finish(e,true)})
 listen(track,'lostpointercapture',e=>finish(e,false))
 listen(track,'pointercancel',e=>finish(e,false))
 listen(window,'blur',e=>finish(e,false))
 listen(track,'click',e=>{
  if(blockClick&&e.detail!==0){e.preventDefault();e.stopImmediatePropagation();blockClick=false}
 },true)
 listen(window,'keydown',e=>{
  if(drag&&e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();finish(e,false)}
 },true)
 listen(track,'keydown',e=>{
  if(drag||e.ctrlKey||e.altKey||e.metaKey||e.shiftKey||e.isComposing)return
  const items=buttons(),i=items.indexOf(e.target)
  const key=e.key
  if(!['ArrowLeft','ArrowRight','Home','End'].includes(key))return
  e.preventDefault()
  e.stopPropagation()
  const right=key==='ArrowRight'||key==='End'
  if(toggle){if(track.checked!==right)track.click();return}
  const index=key==='Home'?0:key==='End'?items.length-1:i+(right?1:-1)
  activate(items[index])
 })
 return {destroy(){listeners.abort()}}
}
