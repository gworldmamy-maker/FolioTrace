const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const {Catalog,uid}=require('../desktop/catalog.cjs')
module.exports=async({start,stop,sleep,out})=>{
 const dir=fs.mkdtempSync(path.resolve('tests/canvas-tree-')),db=path.join(dir,'db')
 const lib=new Catalog(db)
 const nodes=[]
 function add(label,x,y,props={}){
  const n={id:uid(),label,x,y,parent:nodes[0]?.id||'',...props}
  nodes.push(n)
  return n
 }
 const root=add('转弯控制验证',0,0,{width:216,height:86})
 const short=add('仿真对比',-315,-165,{shape:'pill',width:230,height:86,color:'#d6f4e9'})
 const d=add('不同工况下的误差是否满足设计要求？',0,-165,{kind:'decision',width:250,height:126})
 add('海岸监测站传感器误差分析报告（第一版）20240101.docx',310,-165,{shape:'round',width:228,height:92})
 add('ControllerSensitivityAnalysis_case07_20261223.xlsx',-315,0,{shape:'round',width:208,height:78,dir:'none',follow:false})
 add('前轮转弯角与侧向力对比',310,0,{shape:'oval',width:218,height:100,color:'#e1ebff'})
 add('全尺寸仿真',-315,153,{shape:'rect',width:158,height:56})
 add('不同胎压下的转弯半径与航向角变化趋势',0,153)
 add('阶段汇报',310,153,{shape:'pill',width:220,height:86,color:'#ffebc9'})
 const tiny=[{id:uid(),label:'小模块',x:0,y:0,parent:''}]
 for(const [i,shape] of ['diamond','oval','pill','rect'].entries()){
  tiny.push({id:uid(),x:210+i*250,y:0,label:'工况'+i+'试验验证报告.xlsx',width:64,height:32,dir:'missing',lock:true,parent:tiny[0].id,shape,follow:false})
 }
 const pr={id:uid(),name:'转弯控制验证',cat:lib.data.cats[0].id,stage:'验证',type:0,groups:[],fields:[],events:[],related:[],view:2,created:Date.now(),roots:[],boards:[{id:uid(),name:'项目总图',nodes},{id:uid(),name:'小模块测试',nodes:tiny}]}
 lib.data.projects.push(pr);lib.save(lib.data);lib.close()
 let page
 async function boot(){
  page=await start(db);await page.setViewportSize({width:1480,height:940})
  await page.locator('article').first().click()
  await page.locator('.nodeTitle').first().waitFor()
  await sleep(350)
 }
 const node=n=>page.locator('[data-node="'+n.id+'"]')
 const dimensions=()=>page.locator('.node').evaluateAll(list=>list.map(n=>{
  const t=n.querySelector('.nodeTitle'),style=getComputedStyle(t),b=n.getBoundingClientRect()
  const copy=n.querySelector('.nodeCopy'),r=copy.getBoundingClientRect()
  const body=n.querySelector('.nodeBody')
  const font=parseFloat(style.fontSize)
  const overflow=r.left<b.left-1||r.right>b.right+1||r.top<b.top-1||r.bottom>b.bottom+1||t.scrollWidth>t.clientWidth+1||body.scrollWidth>body.clientWidth+1
  return {w:n.offsetWidth,h:n.offsetHeight,font,overflow,label:t.textContent,lines:Math.round(t.offsetHeight/parseFloat(style.lineHeight))}
 }))
 const check=async items=>{
  const dims=await dimensions()
  assert.deepEqual(dims.map(x=>x.label),items.map(n=>n.label))
  assert(dims.every(x=>!x.overflow&&x.font>=12),JSON.stringify(dims))
  return dims
 }
 try{
  await boot()
  await page.keyboard.press('Escape')
  const initial=await check(nodes)
  console.log(JSON.stringify(initial))
  assert(initial[1].font>initial[3].font)
  assert(initial[2].lines>1&&initial[3].lines>1&&initial[4].lines>1&&initial[7].lines>1)
  await page.screenshot({path:out+'board-text.png'})
  await page.locator('[title="缩小"]').first().click()
  await sleep(410)
  assert.deepEqual(await check(nodes),initial)
  await node(short).click()
  const handle=await node(short).locator('[data-corner="se"]').boundingBox()
  await page.mouse.move(handle.x+handle.width/2,handle.y+handle.height/2)
  await page.mouse.down()
  await page.mouse.move(handle.x+85,handle.y+55,{steps:8})
  await sleep(100)
  const enlarged=await check(nodes)
  assert(enlarged[1].font>initial[1].font)
  await page.mouse.up()
  await page.keyboard.press('Control+z')
  assert.deepEqual(await check(nodes),initial)
  await node(d).click()
  const corner=await node(d).locator('[data-corner="se"]').boundingBox()
  const initialBox=await node(d).boundingBox()
  await page.mouse.move(corner.x+corner.width/2,corner.y+corner.height/2)
  await page.mouse.down()
  await page.mouse.move(initialBox.x+40,initialBox.y+20,{steps:8})
  await sleep(100)
  for(const releasing of [false,true]){
   if(releasing)await page.mouse.up()
   const box=await node(d).boundingBox()
   assert(Math.abs(box.x-initialBox.x)<1&&Math.abs(box.y-initialBox.y)<1,'fixed corner while auto fitting')
   await check(nodes)
  }
  await page.keyboard.press('Control+z')
  assert.deepEqual(await check(nodes),initial)
  await node(d).click();await page.keyboard.press('F2')
  await page.locator('.dialog input').fill('达标？')
  await page.locator('.dialog .primary').click()
  const result=await dimensions()
  assert(result[2].font>initial[2].font)
  await page.keyboard.press('Control+z')
  await sleep(300)
  assert.deepEqual(await check(nodes),initial)
  await page.locator('select[aria-label="切换画布"]').selectOption({label:'小模块测试'})
  await sleep(400)
  await page.screenshot({path:out+'board-text-small.png'})
  const small=await check(tiny)
  console.log(JSON.stringify(small))
  assert(small.every(n=>n.lines<=4))
  await stop();await boot()
  assert.deepEqual(await check(nodes),initial)
  console.log('PASS live font resize, long names, auto wrap, shapes, zoom stability, rename, undo, minimum size and restart')
 }catch(err){await page?.screenshot({path:out+'board-text-error.png'}).catch(()=>{});throw err}
}
