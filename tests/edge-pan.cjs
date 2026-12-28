const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const {Catalog,uid}=require('../desktop/catalog.cjs')

module.exports=async({start,stop,sleep,out})=>{
 const db=path.join(fs.mkdtempSync(path.resolve('tests/edge-pan-')),'db')
 const nodes=[
  {label:'试验采集',x:0,y:0},
  {label:'数据复核',x:850,y:0},
  {label:'独立验证',x:795,y:-645}
 ].map(n=>({id:uid(),parent:'',width:142,height:60,...n}))
 const board={id:uid(),name:'试验流程',nodes,flows:[]}
 const lib=new Catalog(db)
 try{
  lib.data.projects.push({id:uid(),name:'跨屏连线',cat:lib.data.cats[0].id,stage:'验证',type:0,groups:[],fields:[],events:[],related:[],view:2,created:Date.now(),roots:[],boards:[board]})
  lib.save(lib.data)
 }finally{lib.close()}
 const page=await start(db),mouse=page.mouse,press=k=>page.keyboard.press(k)
 page.setDefaultTimeout(7500)
 const el=s=>page.locator(s),stage=el('.stagebox'),selector=i=>'[data-node="'+nodes[i].id+'"]'
 const node=i=>el(selector(i)),port=node(0).locator('.flow-port')
 const shot=name=>page.screenshot({path:out+'edge-pan-'+name+'.png'})
 const center=async locator=>{
  const box=await locator.boundingBox()
  assert(box,'Missing canvas target')
  return [box.x+box.width/2,box.y+box.height/2]
 }
 const position=()=>el('.world').evaluate(e=>{
  const {e:x,f:y,a:scale}=new DOMMatrix(getComputedStyle(e).transform)
  return {x,y,scale}
 })
 const stopped=async reason=>{
  await sleep(100)
  const initial=await position()
  await sleep(240)
  assert.deepEqual(await position(),initial,reason+' did not stop panning')
 }
 // A single pointer event must keep moving the view for multiple frames.
 const pan=async(point,axis,sign,expected=point,send=()=>mouse.move(...point))=>{
  const before=await position()
  await send()
  for(const start of [before,null]){
   const value=(start||await position())[axis]
   await page.waitForFunction(({axis,value,sign})=>{
    const matrix=new DOMMatrix(getComputedStyle(document.querySelector('.world')).transform)
    return ((axis==='x'?matrix.e:matrix.f)-value)*sign>42
   },{axis,value,sign})
  }
  const after=await position(),other=axis==='x'?'y':'x'
  assert.equal(after[other],before[other])
  assert.equal(after.scale,before.scale)
  const tip=await el('.world > svg > path[stroke-dasharray="5 4"]').evaluate(path=>{
   const p=path.getPointAtLength(path.getTotalLength()).matrixTransform(path.getScreenCTM())
   return [p.x,p.y]
  })
  assert(Math.hypot(tip[0]-expected[0],tip[1]-expected[1])<3,'Draft arrow drifted away from the stationary pointer')
 }
 const connect=async(from,to,point,axis,sign)=>{
  await mouse.move(...await center(from));await mouse.down()
  try{
   await pan(point,axis,sign)
   await page.waitForFunction(selector=>{
    const n=document.querySelector(selector).getBoundingClientRect()
    const r=document.querySelector('.stagebox').getBoundingClientRect()
    return n.right<r.right-100&&n.top>r.top+100
   },selector(to))
   await mouse.move(...await center(node(to)))
   await el(selector(to)+'.target').waitFor()
   await stopped('Hovering target')
   await shot(to===1?'connect':'reconnect')
  }finally{await mouse.up()}
  await el('.stagebox.linking').waitFor({state:'detached'})
  await stopped('Releasing pointer')
 }
 const wire=async to=>{
  const flow=el('.flow.active')
  await flow.waitFor()
  assert.equal(await el('.flow').count(),1)
  assert.equal(await el('.endpoint-handle.loose').count(),0)
  assert.deepEqual(await el('.floating > .endpoint').allTextContents(),[nodes[0].label,nodes[to].label])
  const shape=await flow.locator('.flow-path').evaluate((path,selectors)=>{
   const length=path.getTotalLength()
   const gaps=selectors.map((s,i)=>{
    const p=path.getPointAtLength(i?length:0).matrixTransform(path.getScreenCTM())
    const r=document.querySelector(s).getBoundingClientRect()
    return Math.hypot(Math.max(r.left-p.x,p.x-r.right,0),Math.max(r.top-p.y,p.y-r.bottom,0))
   })
   return {d:path.getAttribute('d'),gaps}
  },[selector(0),selector(to)])
  assert(shape.gaps.every(g=>g>3&&g<12),'Arrow does not meet the two node outlines: '+shape.gaps)
  return {id:await flow.getAttribute('data-flow'),d:shape.d}
 }
 try{
  await page.setViewportSize({width:1440,height:900})
  await el('article.project').filter({hasText:'跨屏连线'}).first().click()
  await el('.node.center').waitFor()
  const view=await stage.boundingBox()
  const right=[view.x+view.width-5,view.y+view.height*.25]
  const top=[view.x+view.width*.24,view.y+5]
  const focus=async()=>{
   await press('Control+f')
   await page.getByLabel('定位节点',{exact:true}).fill(nodes[0].label)
   await press('Enter');await press('Escape')
   await el('.world.glide').waitFor({state:'detached'})
   assert((await node(1).boundingBox()).x>view.x+view.width,'Destination should start beyond the right edge')
  }
  await focus()
  await port.click();await el('.stagebox.linking').waitFor()
  await pan(right,'x',-1)
  await mouse.move(view.x+view.width*.5,right[1])
  await stopped('Leaving edge')
  await el('.stagebox.linking').waitFor()
  await pan([view.x+5,right[1]],'x',1)
  await press('Escape');await stopped('Escape')
  assert.equal(await el('.stagebox.linking,.flow').count(),0)
  assert(await el('button[title="撤销"]').isDisabled())
  console.log('PASS click-to-connect pans continuously in both directions without a held button, stops away from edges and cancels without an undo step')
  await focus()
  const below=[view.x+view.width*.28,view.y+view.height+64]
  const belowTip=[below[0],view.y+view.height-5]
  const shelf=[view.x-84,right[1]]
  await port.click()
  await pan(shelf,'x',1,[view.x+5,shelf[1]])
  await mouse.move(view.x+view.width*.5,right[1]);await stopped('Return from shelf')
  // A real WebView may deliver pointerout and then no further moves beyond its border.
  await pan(below,'y',-1,belowTip,()=>stage.evaluate((s,[x,y])=>s.dispatchEvent(new PointerEvent('pointerout',{
   pointerId:1,pointerType:'mouse',clientX:x,clientY:y,relatedTarget:null,bubbles:true
  })),below))
  await shot('outside')
  await mouse.move(view.x+view.width*.5,right[1]+10);await stopped('Return from below window')
  await press('Escape')
  await focus()
  await mouse.move(...await center(port));await mouse.down()
  await pan(below,'y',-1,belowTip)
  await mouse.up();await stopped('Outside release')
  assert.equal(await el('.stagebox.linking,.flow').count(),0)
  assert(await el('button[title="撤销"]').isDisabled())
  console.log('PASS past shelf, beyond window without buttons, outside drag, clamped arrow and release without phantom link')
  await focus()
  await connect(port,1,right,'x',-1)
  const initial=await wire(1)
  const remote=await node(2).boundingBox()
  assert(remote.y+remote.height<view.y,'Replacement node should start above the viewport')
  await connect(el('.flow.active [data-handle="to"]'),2,top,'y',1)
  const changed=await wire(2)
  assert.equal(initial.id,changed.id);assert.notEqual(initial.d,changed.d)
  const finalView=await position()
  await press('Control+z');assert.deepEqual(await wire(1),initial)
  await press('Control+z');await el('.flow').waitFor({state:'detached'})
  assert(await el('button[title="撤销"]').isDisabled())
  await press('Control+y');assert.deepEqual(await wire(1),initial)
  await press('Control+y');assert.deepEqual(await wire(2),changed)
  assert.deepEqual(await position(),finalView)
  await el('button[title="适应窗口"]').click();await sleep(390);await shot('result')
  console.log('PASS port drag and endpoint reconnection reach offscreen nodes, arrow geometry, one undo per edit, redo and viewport preservation')
 }catch(error){
  await shot('error').catch(()=>{});throw error
 }finally{await stop()}
}
