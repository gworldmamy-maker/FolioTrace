const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const {Catalog,uid}=require('../desktop/catalog.cjs')

module.exports=async({start,stop,sleep,out})=>{
 const temp=fs.mkdtempSync(path.resolve('tests/quiet-')),db=path.join(temp,'db')
 const root=path.join(temp,'沿海观测'),dir=path.join(root,'夏季','水位记录')
 fs.mkdirSync(dir,{recursive:true})
 for(let i=1;i<=120;i++){
  const name=(i<=3?'首测':'复测')+String(i).padStart(3,'0')+'.txt'
  fs.writeFileSync(path.join(dir,name),'水位记录 '+i)
 }
 const snapshot=()=>fs.readdirSync(root,{recursive:true}).sort().map(rel=>{
  const file=path.join(root,rel)
  return [rel,fs.statSync(file).isFile()?fs.readFileSync(file,'utf8'):null]
 })
 const original=snapshot()
 const lib=new Catalog(db)
 try{
  const pr={id:uid(),name:'潮位监测',cat:lib.data.cats[0].id,stage:'采样',type:0,groups:[],fields:[],events:[],related:[],view:1,created:Date.now(),roots:await lib.inspect([root]),boards:[]}
  lib.data.settings.material='glass';lib.data.projects.push(pr);lib.save(lib.data)
  await lib.scan(pr.id,{},()=>{})
 }finally{lib.close()}
 const page=await start(db),mouse=page.mouse,press=k=>page.keyboard.press(k)
 page.setDefaultTimeout(6200)
 const el=s=>page.locator(s),list=el('.filelist'),rows=list.locator('.fileline[data-file]')
 const here=name=>el('.trail [aria-current]').filter({hasText:name}).waitFor()
 const shot=async name=>{await sleep(160);await page.screenshot({path:out+'quiet-'+name+'.png'})}
 const center=async locator=>{
  const box=await locator.boundingBox()
  assert(box,'Missing drag target')
  return [box.x+box.width/2,box.y+box.height/2]
 }
 const nameAt=i=>center(rows.nth(i).locator('.dragContent'))
 const spaceAt=(i,fraction)=>rows.nth(i).evaluate((row,fraction)=>{
  const name=row.querySelector('.dragContent').getBoundingClientRect()
  const date=row.querySelector('.datecol').getBoundingClientRect()
  const box=row.getBoundingClientRect()
  const x=name.right+(date.left-name.right)*fraction,y=box.top+box.height/2
  const hit=document.elementFromPoint(x,y)
  if(date.left-name.right<100||hit.closest('.fileline')!==row||hit.closest('input,.dragContent,button'))throw Error('No usable whitespace between name and date')
  return [x,y]
 },fraction)
 // Also catch transient move feedback that disappears before the next screenshot.
 const observe=async()=>page.evaluate(()=>{
  window.quietEvents=[]
  const sample=()=>{
   const node=document.querySelector('.moveGhost,.dropHere,.dialog,.commandMenu,.files.hasDrop')
   const message=[...document.querySelectorAll('.toast,.dragHint')].find(n=>/移动|已在此目录|创建副本/.test(n.textContent))
   if((node||message)&&!window.quietEvents.length)window.quietEvents.push(node?.className||message.textContent)
  }
  new MutationObserver(sample).observe(document.body,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['class']})
  sample()
 })
 const quiet=async label=>assert.deepEqual(await page.evaluate(()=>window.quietEvents),[],label+' showed move feedback')
 const drag=async(from,to,check)=>{
  await mouse.move(...from);await mouse.down()
  try{
   await mouse.move(...to,{steps:12})
   await check()
  }finally{await mouse.up()}
 }
 const noMove=async(to,label)=>{
  await drag(await nameAt(1),to,async()=>{
   await el('.files.draggingItems').waitFor()
   await shot(label)
   await quiet(label)
   assert.equal(await el('.selectionBox').count(),0,'Filename drag started marquee selection')
  })
  await sleep(180);await quiet(label)
  assert.deepEqual(snapshot(),original,label+' changed files on disk')
 }
 const marked=async expected=>{
  await page.waitForFunction(n=>document.querySelectorAll('.filelist .marked').length===n,expected.length)
  assert.deepEqual(await rows.evaluateAll(nodes=>nodes.flatMap((n,i)=>n.classList.contains('marked')?[i]:[])),expected)
 }
 try{
  await page.setViewportSize({width:1440,height:890})
  await el('article.project').first().click();await list.waitFor();await here('全部资料')
  await el('.countSummary').filter({hasText:'120 项'}).waitFor()
  await rows.nth(5).waitFor();await observe()
  await noMove(await nameAt(4),'all-row')
  await el('.findFile input').fill('首测')
  await page.waitForFunction(()=>document.querySelectorAll('.filelist .fileline').length===3)
  const blank=await list.evaluate(list=>{
   const rect=list.getBoundingClientRect(),x=rect.left+rect.width*.6,y=rect.bottom-80
   if(document.elementFromPoint(x,y)!==list)throw Error('Filtered list has no blank area')
   return [x,y]
  })
  await noMove(blank,'all-blank')
  await el('[title="清除关键词"]').click();await rows.nth(5).waitFor()
  await here('全部资料')
  console.log('PASS all-files filename drags over another file and empty list space stay silent')
  await drag(await spaceAt(1,.8),await spaceAt(3,.35),async()=>{
   await el('.selectionBox').waitFor();await marked([1,2,3]);await shot('marquee')
  })
  await marked([1,2,3])
  await drag(await spaceAt(2,.7),await spaceAt(5,.3),async()=>{
   await el('.selectionBox').waitFor();await marked([2,3,4,5]);await shot('marked')
   await press('Escape');await el('.selectionBox').waitFor({state:'hidden'})
   await marked([1,2,3])
  })
  await marked([1,2,3]);await quiet('Marquee');await shot('restored')
  for(const [key,from,to,expected] of [['Control',5,3,[1,2,4,5]],['Shift',2,4,[1,2,3,4,5]]]){
   await page.keyboard.down(key)
   try{
    await drag(await spaceAt(from,.4),await spaceAt(to,.7),async()=>{await el('.selectionBox').waitFor();await marked(expected)})
   }finally{await page.keyboard.up(key)}
   await marked(expected)
  }
  await quiet('Modified marquee')
  console.log('PASS Ctrl toggles, Shift extends, reverse gestures keep row order')
  await list.focus();await press('Escape');await marked([])
  console.log('PASS broad row whitespace starts marquee on unmarked and marked rows, Escape restores the prior selection')
  await press('Control+l');await el('[aria-label="项目路径"]').fill(dir);await press('Enter')
  await here('水位记录');await rows.nth(5).waitFor()
  await noMove(await nameAt(4),'same-directory')
  await rows.nth(1).locator('svg').first().dragTo(rows.nth(2))
  await quiet('Icon drag')
  assert.equal(await el('.selectionBox,.marked').count(),0)
  await list.focus();await press('F5')
  await el('.statusLine [role=status]').filter({hasText:'刷新完成'}).waitFor()
  assert.equal(await el('.toast,.dialog').count(),0)
  assert.deepEqual(snapshot(),original)
  await here('水位记录');await marked([])
  console.log('PASS same-directory drag is silent, all 120 nested files retain their names, locations and contents')
  await el('.folders>button').filter({hasText:'全部资料'}).first().click()
  await here('全部资料')
  const outside=path.join(temp,'外来记录.txt'),received=path.join(root,path.basename(outside))
  fs.writeFileSync(outside,'来自外部的示例')
  const [x,y]=await spaceAt(2,.68)
  const incoming=kind=>page.evaluate(({kind,x,y})=>{
   window.dispatchEvent(new CustomEvent('native-drag',{detail:{kind,id:37,x:x*devicePixelRatio,y:y*devicePixelRatio,count:1}}))
  },{kind,x,y})
  await incoming('enter')
  await el('.moveGhost.acceptDrop').filter({hasText:'复制到 沿海观测'}).waitFor()
  await incoming('drop')
  await page.evaluate(p=>window.dispatchEvent(new CustomEvent('native-drop',{detail:{dropId:37,value:[{p,folder:false}]}})),outside)
  // This synthetic event has no Windows selection. Only native OLE can authorize the copy (drop.cjs).
  await el('.toast').filter({hasText:'请从资源管理器拖入或重新选择文件'}).waitFor()
  assert.equal(fs.existsSync(received),false)
  assert.deepEqual(snapshot(),original)
  console.log('PASS external hover keeps the single-root destination and unregistered paths cannot be imported')
 }catch(e){
  await shot('error').catch(()=>{});throw e
 }finally{await stop()}
}
