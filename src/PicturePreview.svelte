<script>
 import {tick} from 'svelte'
 import Icon from './Icon.svelte'
 export let data,name
 let view,picture,zoom=0,drag,natural=0,revision=0,width=0,height=0,pixelHeight=0
 const max=8
 $: scale=natural?Math.min(1,Math.min(width/natural,height/pixelHeight)):1
 $: min=Math.min(.1,scale)
 function ready(){
  natural=picture.naturalWidth;pixelHeight=picture.naturalHeight
 }
 // Keep the source pixel under the mouse (or the viewport center for toolbar clicks).
 async function resize(value,event){
  if(!natural)return
  const revisionAtStart=++revision
  const before=picture.getBoundingClientRect(),box=view.getBoundingClientRect()
  const x=event?.clientX??box.left+view.clientWidth/2,y=event?.clientY??box.top+view.clientHeight/2
  const u=Math.min(1,Math.max(0,(x-before.left)/before.width)),v=Math.min(1,Math.max(0,(y-before.top)/before.height))
  zoom=value?Math.min(max,Math.max(min,value)):0
  await tick()
  if(!picture||revisionAtStart!==revision)return
  if(!zoom){view.scrollTo(0,0);return}
  const after=picture.getBoundingClientRect()
  view.scrollLeft+=after.left+u*after.width-x
  view.scrollTop+=after.top+v*after.height-y
 }
 function wheel(node){
  const change=e=>{
   if(!e.ctrlKey||!e.deltaY||!natural)return
   e.preventDefault();e.stopPropagation()
   resize((zoom||scale)*Math.pow(1.25,-Math.sign(e.deltaY)),e)
  }
  node.addEventListener('wheel',change,{passive:false})
  return {destroy:()=>node.removeEventListener('wheel',change)}
 }
 function start(e){
  if(e.button!==0||!e.isPrimary||!natural)return
  picture.setPointerCapture(e.pointerId)
  drag={id:e.pointerId,x:e.clientX,y:e.clientY,left:view.scrollLeft,top:view.scrollTop,moved:false}
 }
 function move(e){
  if(drag?.id!==e.pointerId)return
  const dx=e.clientX-drag.x,dy=e.clientY-drag.y
  if(!drag.moved&&Math.hypot(dx,dy)<4)return
  drag.moved=true
  view.scrollTo(drag.left-dx,drag.top-dy)
 }
 function finish(e){
  if(drag?.id!==e.pointerId)return
  if(!drag.moved)resize(zoom?0:1,e)
  drag=null
 }
</script>
<div class="pictureView" use:wheel bind:this={view} bind:clientWidth={width} bind:clientHeight={height}
 style:aspect-ratio={data.width+' / '+data.height}>
 <img src={data.url} alt={name} bind:this={picture} onload={ready} draggable="false"
  class:manual={zoom!==0} class:dragging={drag?.moved} style:width={zoom?zoom*natural+'px':null}
  title="单击切换原始尺寸和适应窗口 · Ctrl + 滚轮缩放 · 拖动平移"
  onpointerdown={start} onpointermove={move} onpointerup={finish} onlostpointercapture={()=>drag=null}/>
</div>
<div class="pictureTools">
 <small title={data.width+' × '+data.height}>{data.width} × {data.height}</small>
 <button class="quiet" title="缩小图片" disabled={!natural||(zoom||scale)<=min} onclick={()=>resize((zoom||scale)/1.25)}><Icon name="ZoomOut" size={16}/></button>
 <button class="quiet ratio" title="原始尺寸 (100%)" disabled={!natural} onclick={()=>resize(1)}>{Math.round((zoom||scale)*100)}%</button>
 <button class="quiet" title="放大图片" disabled={!natural||(zoom||scale)>=max} onclick={()=>resize((zoom||scale)*1.25)}><Icon name="ZoomIn" size={16}/></button>
 <button class="quiet" class:active={!zoom} aria-pressed={!zoom} title="图片适应窗口" disabled={!natural} onclick={()=>resize(0)}><Icon name="Maximize2" size={15}/></button>
</div>
<style>
 .pictureView{display:flex;width:100%;max-height:330px;min-height:85px;overflow:auto;background:var(--bg);border-radius:9px;overscroll-behavior:contain}
 :global(.fileViewer) .pictureView{flex:1 0 74px;min-height:74px;max-height:none;aspect-ratio:auto!important}
 img{display:block;flex:none;margin:auto;max-width:100%;max-height:100%;object-fit:contain;cursor:zoom-in;touch-action:none;user-select:none}
 img.manual{max-width:none;max-height:none;cursor:grab}
 img.dragging{cursor:grabbing}
 .pictureTools{display:flex;flex:none;max-width:100%;align-items:center;gap:3px}
 .pictureTools small{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;flex-shrink:1;margin-right:5px}
 .pictureTools button{height:29px;min-width:28px;padding:0 4px}
 .pictureTools .ratio{width:48px;font-size:13px;font-variant-numeric:tabular-nums}
</style>
