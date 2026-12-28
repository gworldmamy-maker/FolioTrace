const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const {Catalog,uid}=require('../desktop/catalog.cjs')

// Playwright sends pointer input to the private WebView only. The native Shell
// hand-off is separately exercised in src-tauri/src/drag_ole_tests.rs.
module.exports=async({start,stop,sleep,out})=>{
 const home=fs.mkdtempSync(path.resolve('tests/drag-export-')),db=path.join(home,'db')
 const src=path.join(home,'导出测试'),folder=path.join(src,'试验附件')
 const a=path.join(src,'01 试验记录.txt'),b=path.join(src,'02 复核.txt'),nested=path.join(folder,'原始结果.txt')
 fs.mkdirSync(folder,{recursive:true})
 for(const [i,file] of [a,b,nested].entries())fs.writeFileSync(file,'样本 '+i)
 const disk=()=>fs.readdirSync(src,{recursive:true}).sort().map(rel=>{
  const file=path.join(src,rel)
  return [rel,fs.statSync(file).isDirectory()?null:fs.readFileSync(file,'hex')]
 })
 const before=disk(),lib=new Catalog(db)
 const project={id:uid(),name:'拖出验证',cat:lib.data.cats[0].id,stage:'实施',type:0,groups:[],fields:[],events:[],
  related:[],view:1,created:Date.now(),roots:await lib.inspect([src]),boards:[]}
 lib.data.projects.push(project);lib.save(lib.data)
 await lib.scan(project.id,{},()=>{})
 lib.close()
 const page=await start(db),mouse=page.mouse,keys=page.keyboard
 const el=s=>page.locator(s),ghost=el('.moveGhost'),list=el('.filelist')
 const named=(selector,file)=>el(selector).filter({hasText:path.basename(file)})
 const row=file=>named('.fileline[data-file]',file)
 const tile=file=>named('.thumb[data-file]',file)
 const dir=()=>named('.folderEntry[data-dir]',folder)
 const tree=file=>named('.dirRow .dirName',file)
 const calls=()=>page.evaluate(()=>window.exportCalls)
 const expected=[]
 async function point(item){
  await item.scrollIntoViewIfNeeded()
  const label=item.locator('.dragContent')
  const rect=await ((await label.count())?label:item).boundingBox()
  assert(rect,'drag source must be visible')
  return [Math.floor(rect.x+rect.width/2),Math.floor(rect.y+rect.height/2)]
 }
 async function drag(item,paths,{cancel=false,mods=false,fast=false,left=false}={}){
  const [x,y]=await point(item)
  const edge=left?-16:(await page.evaluate(()=>innerWidth))+16
  await mouse.move(x,y)
  await mouse.down()
  try{
   if(!fast){
    await mouse.move(x+14,y,{steps:3})
    await el('.files.draggingItems').waitFor()
    if(mods){
     await mouse.move(...await point(dir()))
     await ghost.filter({hasText:'移动到'}).waitFor()
     await keys.down('Control')
     await ghost.filter({hasText:'复制到'}).waitFor()
     await page.screenshot({path:out+'drag-export-ctrl.png'})
     await keys.up('Control')
     await ghost.filter({hasText:'移动到'}).waitFor()
    }
    if(cancel){
     await keys.press('Escape')
     await ghost.waitFor({state:'hidden'})
    }
   }
   // An extra move outside must not cause a second Shell request.
   await mouse.move(edge,y)
   await mouse.move(edge,y+12)
  }finally{
   await mouse.up()
   if(mods)await keys.up('Control')
  }
  await ghost.waitFor({state:'hidden'})
  if(!cancel)expected.push([project.id,paths])
  assert.deepEqual(await calls(),expected,'each non-cancelled gesture must send its selected paths once')
  assert.equal(await el('.dialog,.commandMenu').count(),0)
  assert.deepEqual(disk(),before)
 }
 try{
  await page.setViewportSize({width:1410,height:900})
  await el('article.project').filter({hasText:project.name}).click()
  await list.waitFor()
  await page.evaluate(()=>{
   const original=window.desk.call.bind(window.desk)
   window.exportCalls=[]
   window.desk.call=async(key,...args)=>{
    if(key!=='dragOut')return original(key,...args)
    window.exportCalls.push(structuredClone(args))
    // A cancelled native drag must not leave the UI stuck in draggingOut.
    return {value:window.exportCalls.length!==1}
   }
  })
  await tree(src).click()
  await dir().waitFor()
  await drag(row(a),[],{cancel:true,mods:true})
  await drag(row(a),[a])
  await drag(row(b),[b],{fast:true})
  await drag(tree(a),[a],{left:true})
  await drag(tree(folder),[folder],{left:true})
  await el('button[title="切换视图"]').click()
  await drag(tile(b),[b])
  await drag(dir(),[folder])
  await el('button[title="切换视图"]').click()
  await row(a).click()
  await dir().click({modifiers:['Control']})
  await sleep(250)
  await drag(row(a),[folder,a])
  const grip=el('.exportGrip')
  await mouse.move(...await point(grip));await mouse.down()
  await mouse.move(...await point(row(a)),{steps:6});await mouse.up()
  expected.push([project.id,[folder,a]])
  assert.deepEqual(await calls(),expected)
  await mouse.move(...await point(row(a)));await mouse.down()
  await mouse.move(...await point(row(b)),{steps:5});await keys.press('Space');await mouse.up()
  expected.push([project.id,[folder,a]])
  assert.deepEqual(await calls(),expected)
  await drag(dir(),[folder,a])
  await list.focus()
  await keys.press('Escape')
  await el('.folders>button').filter({hasText:'全部资料'}).first().click()
  await row(nested).click()
  await row(a).click({modifiers:['Control']})
  await sleep(250)
  const order=await el('.fileline[data-file]').evaluateAll(entries=>entries.map(n=>n.querySelector('.dragContent').title))
  await drag(row(nested),order.filter(file=>file===a||file===nested))
  assert.equal(expected.length,11)
  console.log('PASS WebView drag-out: list, grid, tree, folder/file batch, multiple directories, rapid exit, Ctrl, Esc, one request per gesture and unchanged originals')
 }catch(error){
  await page.screenshot({path:out+'drag-export-error.png'}).catch(()=>{})
  console.error('Recorded exports:',await calls().catch(()=>[]))
  throw error
 }finally{await stop()}
}
