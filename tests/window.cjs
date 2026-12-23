const assert=require('node:assert/strict')
const path=require('node:path'),fs=require('node:fs')
const {Catalog,uid}=require('../desktop/catalog.cjs')

module.exports=async({start,stop,db,sleep,out})=>{
 const home=path.dirname(db)
 assert(/^run-\d+$/.test(path.basename(home))&&path.dirname(home)===path.resolve('tests'))
 const lib=new Catalog(db)
 const a=lib.data.projects[0],root=a.roots[0]
 a.name='海风工程 · 方案验证与试验数据汇总'
 lib.save(lib.data)
 const file=lib.db.prepare("INSERT INTO files VALUES(?,?,1,100,?,'')")
 const link=lib.db.prepare("INSERT INTO links VALUES(?,?,?,?,'{}',0)")
 lib.transaction(()=>{
  for(let i=lib.list().length;i<7768;i++){
   let id=uid(),name='海风工程分析'+i+'.txt'
   file.run(id,path.join(root.p,name),String(i));link.run(a.id,id,root.id,name)
  }
 })
 lib.close()
 const runs=[false,false]
 let page
 for(let i=0;i<runs.length;i++){
  delete process.env.FOLIOTRACE_UI_EXE
  const begin=performance.now()
  page=await start(db,true)
  await page.locator('article.project').first().waitFor({timeout:16000})
  console.log('FolioTrace',Math.round(performance.now()-begin),'ms to home, DOM',await page.evaluate(()=>Math.round(performance.now())))
  if(i<runs.length-1)await stop()
 }
 const el=s=>page.locator(s)
 const button=title=>page.getByTitle(title,{exact:true})
 const shot=async name=>{await sleep(350);await page.screenshot({path:out+name+'.png'})}
 page.setDefaultTimeout(7000)
 await button('最大化窗口').click()
 await button('还原窗口').waitFor()
 await button('还原窗口').click()
 await button('最大化窗口').waitFor()
 const space=el('header>.grow')
 await space.dispatchEvent('mousedown',{button:0,detail:2})
 await button('还原窗口').waitFor()
 await space.dispatchEvent('mousedown',{button:0,detail:2})
 await button('最大化窗口').waitFor()
 console.log('PASS native maximize, restore and toolbar double-click handler')
 await page.setViewportSize({width:1440,height:900})
 await shot('title-home')
 await el('article.project').first().click()
 await el('.tabs').getByText('画布',{exact:true}).click()
 await el('.node').first().waitFor()
 await shot('title-board')
 await el('.themeBtn').click()
 await button('海湾').click()
 await el('.mode').getByText('深色',{exact:true}).click()
 await el('.dialog').getByText('应用外观',{exact:true}).click()
 await el('.shell.dark').waitFor()
 await shot('title-dark')
 for(const width of [1280,1024,880]){
  await page.setViewportSize({width,height:680})
  await sleep(350)
  const btn=await el('header .primary').boundingBox()
  const frame=await el('.windowControls').boundingBox()
  assert(btn.x+btn.width<=frame.x)
  assert(await el('header>.grow').evaluate(n=>n.clientWidth>=50))
 }
 await shot('title-small')
 await el('header .search').click()
 await el('.dialog').waitFor()
 await page.keyboard.press('Escape')
 console.log('PASS dark theme, board, 880/1024/1280/1440 layout and search')
 const closed=page.waitForEvent('close',{timeout:8000})
 await button('关闭窗口').click().catch(e=>{if(!page.isClosed())throw e})
 await closed
 console.log('PASS native close')
}
