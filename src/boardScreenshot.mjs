// Rasterize only the mounted board. No desktop, sidebar, file preview or clipboard access.
export async function boardScreenshot(stage,boardId,q){
 await document.fonts.ready
 if(!stage?.isConnected||!stage.clientWidth)throw Error('画布不可见')
 const world=stage.querySelector('.world')
 const matrix=new DOMMatrix(getComputedStyle(world).transform)
 let x=-matrix.e/matrix.a,y=-matrix.f/matrix.a,w=stage.clientWidth/matrix.a,h=stage.clientHeight/matrix.a
 const viewport=stage.getBoundingClientRect()
 const boxes=[...world.querySelectorAll('[data-node]')].map(el=>{
  const r=el.getBoundingClientRect()
  return {id:el.dataset.node,x:(r.left-viewport.left-matrix.e)/matrix.a,y:(r.top-viewport.top-matrix.f)/matrix.a,w:r.width/matrix.a,h:r.height/matrix.a}
 })
 const mode=q.mode||'viewport'
 if(mode==='region'){
  if(!q.region)throw Error('请指定画布中的截图区域')
  ;({x,y,width:w,height:h}=q.region)
 }else if(mode==='full'){
  const svg=world.querySelector('svg').getBBox()
  const area=[...boxes]
  if(svg.width||svg.height)area.push({x:svg.x,y:svg.y,w:svg.width,h:svg.height})
  x=Math.min(...area.map(a=>a.x))-48;y=Math.min(...area.map(a=>a.y))-48
  w=Math.max(...area.map(a=>a.x+a.w))-x+48;h=Math.max(...area.map(a=>a.y+a.h))-y+48
 }
 const size=q.max_size||1800
 const zoom=Math.min(size/Math.max(w,h),3)
 const width=Math.max(1,Math.ceil(w*zoom)),height=Math.max(1,Math.ceil(h*zoom))
 const root=stage.closest('.shell').cloneNode(false)
 const backdrop=stage.cloneNode(false),copy=world.cloneNode(true)
 root.style.cssText+=';display:block!important;position:relative!important;min-width:0!important;min-height:0!important;width:100%!important;height:100%!important;overflow:hidden'
 backdrop.style.cssText='position:absolute;inset:0;width:100%;height:100%;display:block'
 copy.style.cssText='left:0;top:0;transform-origin:0 0;transform:matrix('+[zoom,0,0,zoom,-x*zoom,-y*zoom].join(',')+')'
 copy.querySelectorAll('.sizeHandle,.flow-port,.sizeHint,.endpoint-handle').forEach(el=>el.remove())
 if(q.draft)copy.querySelectorAll('.node.chosen').forEach(el=>el.classList.remove('chosen'))
 const style=document.createElement('style')
 style.textContent=Array.from(document.styleSheets,s=>Array.from(s.cssRules,r=>r.cssText).join('\n')).join('\n')+'\n*{transition:none!important;animation:none!important}'
 root.append(style,backdrop);backdrop.append(copy)
 const body=new XMLSerializer().serializeToString(root)
 const svg='<svg xmlns="http://www.w3.org/2000/svg" width="'+width+'" height="'+height+'"><foreignObject width="100%" height="100%">'+body+'</foreignObject></svg>'
 const img=new Image()
 img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg)
 await img.decode()
 const canvas=document.createElement('canvas')
 canvas.width=width;canvas.height=height
 canvas.getContext('2d').drawImage(img,0,0)
 const png=canvas.toDataURL('image/png').split(',')[1]
 if(!png||png.length>6000000)throw Error('请缩小截图区域或降低 max_size')
 const nodes=boxes.filter(a=>a.x+a.w>=x&&a.y+a.h>=y&&a.x<x+w&&a.y<y+h)
 return {png,board_id:boardId,mode,width,height,origin:{x,y},pixels_per_unit:zoom,node_count:nodes.length,nodes:nodes.slice(0,100)}
}
