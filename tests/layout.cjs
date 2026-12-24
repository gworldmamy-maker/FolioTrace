const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path')
const {Catalog}=require('../desktop/catalog.cjs')
const {zipSync,strToU8}=require('fflate')
module.exports=async({start,stop,sleep,out,controls})=>{
 const root=fs.mkdtempSync(path.resolve('tests/layout-')),db=path.join(root,'db'),src=path.join(root,'报告')
 fs.mkdirSync(src)
 const lib=new Catalog(db)
 const code=require('esbuild').transformSync(fs.readFileSync('src/lib.ts','utf8'),{loader:'ts',format:'cjs'}).code
 const mod={exports:{}};new Function('module','exports',code)(mod,mod.exports)
 const data=lib.data
 data.projects=['海岸观测站','采样方法研究','观测数据门户','野外工作记录'].map((name,i)=>{
  const project=mod.exports.create(i,data.cats[0].id,name)
  project.boards=[mod.exports.board('项目总图',name)]
  return project
 })
 const slides=['项目概述\n海岸观测站 · 年度观测计划','监测记录\n'+Array.from({length:40},(_,i)=>'样点 '+(i+1)+'　完成潮位和水温测量，记录采样时间，核对仪器编号。').join('\n')]
 fs.writeFileSync(path.join(src,'观测方案.pptx'),zipSync(Object.fromEntries(slides.map((s,i)=>['ppt/slides/slide'+(i+1)+'.xml',strToU8('<p:sld><p:sp><p:txBody>'+s.split('\n').map(t=>'<a:p><a:r><a:t>'+t+'</a:t></a:r></a:p>').join('')+'</p:txBody></p:sp></p:sld>')]))))
 const p=data.projects[0]
 p.roots=await lib.inspect([src]);lib.save(data);await lib.scan(p.id,{},()=>{})
 lib.data.recent=[{pid:p.id,id:lib.list()[0].id,time:Date.now()}];lib.save(lib.data);lib.close()
 const page=await start(db),dialog=page.locator('.dialog')
 page.setDefaultTimeout(8000)
 if(controls)return require('./controls.cjs')(page,dialog,out,sleep)
 const tab=name=>dialog.locator('.settingsTabs').getByText(name,{exact:true}).click()
 const frame=()=>dialog.boundingBox()
 const shot=async(name,target=dialog)=>{await sleep(320);await target.screenshot({path:out+'172-'+name+'.png'})}
 const colors=()=>page.locator('article .cardGlyph').evaluateAll(els=>els.map(e=>[getComputedStyle(e).color,getComputedStyle(e.parentNode.querySelector('stop')).stopColor]))
 for(const [width,height] of [[1320,840],[880,580]]){
  await page.setViewportSize({width,height})
  await page.keyboard.press('Control+,')
  await dialog.waitFor();await sleep(380)
  const box=await frame()
  if(width===1320){
   const themes=new Set()
   for(const swatch of await dialog.locator('.swatches button').all()){
    await swatch.click()
    const values=await colors()
    assert.equal(values.length,4)
    assert.equal(new Set(values.map(JSON.stringify)).size,1)
    themes.add(JSON.stringify(values[0]))
   }
   assert.equal(themes.size,10)
   await dialog.getByTitle('海湾',{exact:true}).click()
   for(const [name,material] of [['纸感','paper'],['经典','classic'],['液态玻璃','glass']]){
    await dialog.getByRole('button',{name,exact:true}).click()
    await shot('material-'+material)
    assert.deepEqual(await frame(),box)
    assert.equal(await page.locator('.shell').evaluate(n=>n.classList.contains('glass')?'glass':n.classList.contains('paper')?'paper':'classic'),material)
   }
  }else await dialog.getByText('深色',{exact:true}).click()
  for(const [name,key] of [['资料库','library'],['AI 与 MCP','agent'],['软件更新','update'],['常规','general']]){
   await tab(name)
   if(key==='agent')await dialog.locator('.controlCard').waitFor()
   await shot(width+'-'+key)
   assert.deepEqual(await frame(),box)
   assert.ok(await dialog.locator('.settingsPage').evaluate(e=>e.clientWidth===e.scrollWidth))
   if(key==='agent'){await dialog.locator('summary').first().click();assert.deepEqual(await frame(),box)}
  }
  await dialog.getByText('保存设置').click()
  if(width===1320){
   await shot('covers',page.locator('.cards').first())
   await page.screenshot({path:out+'glass-home.png'})
  }
  await page.keyboard.press('Control+k')
  await dialog.waitFor();await sleep(340)
  const search=await frame()
  await dialog.locator('input').first().fill('没有此名称的报告')
  await dialog.locator('.empty').waitFor()
  assert.deepEqual(await frame(),search)
  await page.keyboard.press('Escape')
  await page.getByTitle('最近浏览',{exact:true}).click()
  await page.locator('.recent').getByText('观测方案.pptx',{exact:true}).click()
  const slide=dialog.locator('.slide'),next=dialog.getByTitle('下一项',{exact:true})
  await slide.waitFor()
  await shot(width+'-short')
  const viewer=await frame(),arrow=await next.boundingBox()
  await next.click()
  await shot(width+'-long')
  assert.deepEqual(await frame(),viewer)
  assert.deepEqual(await next.boundingBox(),arrow)
  assert.ok(await slide.evaluate(e=>e.scrollHeight>e.clientHeight&&e.clientHeight>85))
  assert.ok(await dialog.locator('.body').evaluate(e=>e.scrollHeight===e.clientHeight))
  await page.keyboard.press('Escape')
  await page.getByTitle('全部项目',{exact:true}).click()
  console.log('PASS',width,box,viewer)
 }
 await sleep(500);await stop()
 const reopened=await start(db)
 await reopened.locator('.shell.glass.dark').waitFor()
 await reopened.keyboard.press('Control+,')
 await reopened.getByRole('button',{name:'纸感',exact:true}).click()
 await reopened.keyboard.press('Escape')
 await reopened.locator('.shell.glass.dark').waitFor()
 console.log('PASS material preview, persistence and cancel')
}
