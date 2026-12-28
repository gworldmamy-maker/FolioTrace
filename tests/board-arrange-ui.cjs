const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const {Catalog,uid}=require('../desktop/catalog.cjs')
module.exports=async({start,stop,sleep,out})=>{
 const dir=fs.mkdtempSync(path.resolve('tests/canvas-tree-')),db=path.join(dir,'db')
 const lib=new Catalog(db)
 const nodes=[
  {label:'试验数据',x:-360,y:-55,width:146,height:70,lock:true},
  {label:'清洗与标注',x:-150,y:62,width:142,height:58,shape:'pill',color:'#d6f4e9'},
  {label:'模型验证',x:120,y:18,width:168,height:80,kind:'step',color:'#e1ebff'},
  {label:'报告归档',x:365,y:-95,width:130,height:66,shape:'round',color:'#ffebc9'}
 ].map(n=>({id:uid(),parent:'',...n}))
 const flows=nodes.slice(1).map((n,i)=>({id:uid(),from:nodes[i].id,to:n.id,label:''}))
 flows.push({id:uid(),from:nodes[2].id,to:{x:218,y:120},label:'补充验证'})
 const board={id:uid(),name:'项目总图',nodes,flows}
 const folded={id:uid(),x:0,y:0,label:'复核任务',parent:'',fold:true}
 const target={id:uid(),x:1600,y:740,label:'待复核样本',parent:folded.id,width:1450,height:120}
 const detail={id:uid(),name:'复核专题',nodes:[folded,target]}
 const project={id:uid(),name:'试验流程',cat:lib.data.cats[0].id,stage:'验证',type:0,groups:[],fields:[],events:[],related:[],view:2,created:Date.now(),roots:[],boards:[board,detail]}
 const other={id:uid(),x:-1100,y:-610,label:'异地归档',parent:''}
 lib.data.projects.push(project,{...project,id:uid(),name:'对照试验',boards:[{id:uid(),name:'项目总图',nodes:[other]}]})
 lib.save(lib.data);lib.close()
 let page
 async function boot(){
  page=await start(db)
  await page.setViewportSize({width:1440,height:900})
  await page.locator('article').filter({hasText:'试验流程'}).first().click()
  await page.locator('.node.center').waitFor()
  await sleep(300)
 }
 const boxes=()=>page.locator('.node').evaluateAll(els=>els.map(n=>({
  x:parseFloat(n.style.left),y:parseFloat(n.style.top),w:n.offsetWidth,h:n.offsetHeight
 })))
 const press=k=>page.keyboard.press(k)
 const title=t=>page.locator('button[title="'+t+'"]').first().click()
 const node=i=>page.locator('[data-node="'+nodes[i].id+'"]')
 async function search(target,all=false){
  await press('Control+k')
  if(all)await page.getByLabel('搜索范围').selectOption('')
  const input=page.getByLabel('搜索关键词')
  await input.fill(target.label)
  await input.press('Enter')
  const chosen=page.locator('.node.chosen[data-node="'+target.id+'"]')
  await chosen.waitFor()
  await sleep(430)
  assert.equal(await page.locator('.node.chosen').count(),1)
  assert.equal(await page.locator('.flow.active').count(),0)
  const box=await chosen.boundingBox(),view=await page.locator('.stagebox').boundingBox()
  assert(Math.abs(box.x+box.width/2-view.x-view.width/2)<2)
  assert(Math.abs(box.y+box.height/2-view.y-view.height/2)<2)
  assert(box.width<view.width&&box.height<view.height)
 }
 try{
  await boot()
  await press('Control+f')
  const find=page.getByLabel('定位节点',{exact:true})
  assert(await find.evaluate(n=>document.activeElement===n))
  await find.fill('无此节点');await press('Enter')
  await page.locator('.nodeFind .miss').waitFor()
  assert.equal(await page.locator('.toast').count(),0)
  await find.fill('验')
  for(const [key,i] of [['Enter',0],['Enter',2],['Enter',0],['Shift+Enter',2]]){
   await press(key)
   await page.locator('.node.chosen[data-node="'+nodes[i].id+'"]').waitFor()
  }
  await press('Escape')
  assert.equal(await find.inputValue(),'')
  console.log('PASS canvas find next/previous and no-match inline feedback')
  const before=await boxes()
  await node(1).click()
  await node(2).click({modifiers:['Shift']})
  await node(1).click({button:'right'})
  await page.getByRole('menuitem',{name:'对齐与分布'}).click()
  assert.equal(await page.locator('.arrangeTools button:disabled').count(),2)
  await press('Escape')
  assert.equal(await page.locator('.node.chosen').count(),2)
  await press('Control+a')
  const view=()=>page.locator('.world').evaluate(el=>el.style.transform)
  const originalView=await view()
  await title('对齐与分布')
  await title('垂直居中')
  const aligned=await boxes()
  assert(aligned.every(n=>n.y===before[0].y))
  await title('横向等距')
  const result=await boxes()
  assert.deepEqual(result[0],before[0])
  const gaps=result.slice(1).map((n,i)=>n.x-result[i].x-(n.w+result[i].w)/2)
  assert(Math.max(...gaps)-Math.min(...gaps)<.01)
  assert.equal(await view(),originalView)
  assert.equal(await page.locator('.flow.active').count(),4)
  await page.screenshot({path:out+'board-arrange.png'})
  await title('横向等距') // no extra undo when the plan is empty
  await search(nodes[2]) // same board: keep undo history, clear mixed selection
  await press('Control+z');assert.deepEqual(await boxes(),aligned)
  await press('Control+z');assert.deepEqual(await boxes(),before)
  await press('Control+y');await press('Control+y')
  assert.deepEqual(await boxes(),result)
  await page.setViewportSize({width:920,height:690})
  await press('Control+a')
  await title('对齐与分布')
  assert(await page.locator('.floating').evaluate(el=>el.scrollWidth<=el.clientWidth+1))
  await title('完成对齐与分布')
  await sleep(800);await stop();await boot()
  assert.deepEqual(await boxes(),result)
  assert.equal(await page.locator('.flow').count(),4)
  assert.equal(await page.locator('.endpoint-handle.loose').count(),1)
  await node(1).click()
  await title('锁定位置')
  assert(await page.locator('button[title="撤销"]').isEnabled())
  await search(target)
  assert(await page.locator('button[title="撤销"]').isDisabled())
  await press('Alt+ArrowLeft')
  await page.locator('.node.chosen[data-node="'+nodes[1].id+'"]').waitFor()
  await press('Alt+ArrowRight')
  await page.locator('.node.chosen[data-node="'+target.id+'"]').waitFor()
  await search(other,true)
  assert(await page.locator('button[title="撤销"]').isDisabled())
  console.log('PASS board arrangement, locks, viewport, wires, undo/redo, restart, search, expansion and isolated board history')
 }catch(error){await page?.screenshot({path:out+'board-arrange-error.png'}).catch(()=>{});throw error}
}
