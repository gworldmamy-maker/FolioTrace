const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const {Catalog,uid}=require('../desktop/catalog.cjs')

module.exports=async({start,stop,sleep,out})=>{
 const db=path.join(fs.mkdtempSync(path.resolve('tests/viewport-')),'db')
 const nodes=[['项目总览',0],['前置试验',-16000],['复核记录',16000]].map(([label,x])=>({
  id:uid(),label,parent:'',x,y:0,width:168,height:60
 }))
 const lib=new Catalog(db)
 try{
  lib.data.projects.push({id:uid(),name:'长图浏览',cat:lib.data.cats[0].id,stage:'验证',type:0,groups:[],fields:[],events:[],related:[],view:2,created:Date.now(),roots:[],
   boards:[{id:uid(),name:'项目总图',nodes,flows:[]}]})
  lib.save(lib.data)
 }finally{lib.close()}
 const page=await start(db)
 const el=s=>page.locator(s),title=t=>el('.bar button[title="'+t+'"]')
 const press=k=>page.keyboard.press(k)
 const view=async()=>{
  await sleep(110)
  await el('.world.glide').waitFor({state:'detached'})
  return el('.stagebox').evaluate(stage=>{
   const matrix=new DOMMatrix(getComputedStyle(stage.querySelector('.world')).transform)
   return {scale:matrix.a,x:(stage.clientWidth/2-matrix.e)/matrix.a,y:(stage.clientHeight/2-matrix.f)/matrix.a}
  })
 }
 const sameView=async before=>{
  const after=await view()
  assert.equal(after.scale,before.scale)
  assert(Math.abs(before.x-after.x)<.1&&Math.abs(before.y-after.y)<.1,JSON.stringify({before,after}))
 }
 try{
  await page.setViewportSize({width:1440,height:900})
  await el('article.project').filter({hasText:'长图浏览'}).first().click()
  await el('.node.center').waitFor()
  const overview=await view()
  assert(overview.scale>.01&&overview.scale<.06,JSON.stringify(overview))
  await title('缩小').click()
  const smaller=await view()
  assert(smaller.scale<overview.scale&&smaller.scale>=.01,'Zoom out reversed at a low zoom')
  await title('适应窗口').click();await view()
  const drawer=title('资料或大纲')
  await drawer.click()
  assert((await view()).scale>overview.scale,'Overview should follow stage size')
  await drawer.click();await view()
  await press('Control+f')
  await page.getByLabel('定位节点',{exact:true}).fill('复核记录')
  await press('Enter');await press('Escape')
  const focused=await view()
  assert(Math.abs(focused.x-16000)<.1&&focused.scale===1)
  await drawer.click();await sameView(focused)
  await drawer.click();await sameView(focused)
  const divider=page.getByRole('separator',{name:'调整画布目录栏宽度'})
  await divider.focus();await press('ArrowRight');await sameView(focused)
  await page.setViewportSize({width:930,height:680});await sameView(focused)
  await title('放大').click()
  const zoomed=await view()
  assert(zoomed.scale>focused.scale)
  await drawer.click();await sameView(zoomed)
  await el('.stagebox').focus()
  await press('Tab')
  await el('.dialog input').fill('核对原始记录和评审结论')
  await el('.dialog').getByText('确定',{exact:true}).click()
  const created=el('.node.chosen').filter({hasText:'核对原始记录'})
  await created.waitFor()
  assert.equal((await view()).scale,zoomed.scale,'Adding a topic should not discard local zoom')
  const box=await created.boundingBox(),stage=await el('.stagebox').boundingBox(),tools=await el('.floating').boundingBox()
  assert(box.x>=stage.x&&box.x+box.width<=stage.x+stage.width+1&&box.y+box.height<tools.y)
  const port=await created.locator('.flow-port').boundingBox()
  assert(port.x+port.width<=stage.x+stage.width-8,'Port should stay fully within the stage')
  await page.screenshot({path:out+'board-viewport.png'})
  await press('Control+z')
  await created.waitFor({state:'detached'})
  assert(await title('撤销').isDisabled())
  console.log('PASS large board zoom direction, responsive overview, stable search/zoom while resizing, adding and undoing a child')
 }catch(err){
  await page.screenshot({path:out+'board-viewport-error.png'}).catch(()=>{})
  throw err
 }finally{await stop()}
}
