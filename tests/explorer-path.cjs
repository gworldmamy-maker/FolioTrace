const assert=require('node:assert/strict')
const fs=require('node:fs')
const {compile}=require('svelte/compiler')
const {chromium}=require('playwright-core')
const esbuild=require('esbuild')

// UI-only fixture. All paths, clipboard and file actions stay in memory.
const wrapper=[
 '<script>',
 "import ExplorerPath from './src/ExplorerPath.svelte'",
 "import {directoryIndex} from './src/directoryIndex.mjs'",
 'let currentDir,mode="",group="",dropKey=""',
 'let catalogue=directoryIndex(window.fixture.roots,window.fixture.files,window.fixture.dirs)',
 'window.unlink=key=>{catalogue.folders.delete(key);catalogue=catalogue}',
 'function enterFolder(dir){currentDir=dir;mode="root"}',
 'function choose(file){window.chosen=file.id;enterFolder(catalogue.leaves.get(file.id).parent)}',
 'function clearFilters(){currentDir=null;mode=""}',
 'const notify=msg=>window.notice=msg',
 '</script>',
 '<ExplorerPath {catalogue} {currentDir} {mode} {group} {enterFolder} {choose} {clearFilters} {notify} {dropKey}>',
 ' <div style="flex:none;width:55px"></div>',
 ' <div slot="actions" style="flex:none;width:60px"></div>',
 '</ExplorerPath>'
].join('\n')

async function run(){
 const {recentFolders}=await import('../src/explorerPath.mjs')
 const folders=new Map(Array.from({length:25},(_,i)=>[String(i),{r:{p:'T:\\项目'},path:'任务'+i+'\\'}]))
 folders.set('duplicate',{r:{p:'t:\\项目\\任务1'},path:''})
 const recent=recentFolders({folders},['stale','duplicate',...folders.keys()],folders.get('0'))
 assert.equal(recent.length,20)
 assert.equal(recent[0],folders.get('duplicate'))
 assert.equal(recent.at(-1),folders.get('20'))
 const {outputFiles}=await esbuild.build({
  stdin:{resolveDir:process.cwd(),contents:"import {mount} from 'svelte';import Wrapper from './Wrapper.svelte';mount(Wrapper,{target:document.querySelector('main')})"},
  bundle:true,write:false,conditions:['browser'],plugins:[{name:'test',setup(build){
   build.onResolve({filter:/Wrapper\.svelte$/},()=>({path:require('node:path').resolve('Wrapper.svelte')}))
   build.onLoad({filter:/\.svelte$/},({path})=>({contents:compile(path.endsWith('Wrapper.svelte')?wrapper:fs.readFileSync(path,'utf8'),{filename:path,css:'injected'}).js.code}))
  }}]
 })
 const browser=await chromium.launch({channel:'msedge',headless:true})
 try{
  const page=await browser.newPage({viewport:{width:1200,height:680}})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.setDefaultTimeout(2400)
  await page.setContent('<div class="shell" style="--hue:#42bca8"><main style="container-type:inline-size;flex:none;width:950px"></main></div>')
  for(const sheet of ['style','finish','materials','controls'])await page.addStyleTag({path:'src/'+sheet+'.css'})
  await page.evaluate(()=>{
   Object.defineProperty(navigator,'clipboard',{value:{writeText:async value=>{window.copied=value}}})
   window.fixture={
    roots:[{id:'first',p:'T:\\源资料',folder:true},{id:'next',p:'\\\\example\\工作组\\样例',folder:true}],
    files:[{root:'first',id:'item',name:'报告 A.txt',rel:'初稿\\报告 A.txt',p:'T:\\源资料\\初稿\\报告 A.txt'}],
    dirs:{first:['初稿\\图件\\输出\\此处是特别长的名称用于测试路径是否正确折叠','归档',...Array.from({length:5000},(_,i)=>'归档\\批次'+i)],next:['归档']}
   }
  })
  await page.addScriptTag({content:outputFiles[0].text})
  const key=k=>page.keyboard.press(k),el=s=>page.locator(s),input=el('.address input')
  const current=name=>el('.trail [aria-current]').filter({hasText:name}).waitFor()
  const keyboardRing=async selector=>assert(await el(selector).evaluate(node=>{
   const style=getComputedStyle(node)
   return node===document.activeElement&&style.outlineStyle!=='none'&&parseFloat(style.outlineWidth)>=2
  }),selector+' lacks a visible keyboard focus indicator')
  const visibleSelection=async()=>assert(await el('.pathOption[aria-selected=true]').evaluate(node=>{
   const box=node.getBoundingClientRect(),menu=node.closest('.pathOptions').getBoundingClientRect()
   return box.top>=menu.top-1&&box.bottom<=menu.bottom+1&&box.height>=36&&getComputedStyle(node).boxShadow!=='none'
  }),'Keyboard selection is clipped or lacks a visual indicator')
  assert.equal(await el('button[aria-label="最近目录"]').count(),0)
  await key('Tab')
  await keyboardRing('.source')
  await key('Control+l')
  await input.fill('归档');await key('Enter')
  assert.match(await el('[role=alert]').innerText(),/多个来源/)
  await input.fill('T:\\源资料2\\初稿');await key('Enter')
  assert.match(await el('[role=alert]').innerText(),/不在项目/)
  await input.fill('t:/源资料/初')
  await key('Tab')
  assert.equal(await input.inputValue(),'T:\\源资料\\初稿\\')
  await key('Enter')
  await current('初稿')
  await el('[title="复制完整路径"]').click()
  assert.equal(await page.evaluate(()=>window.copied),'T:\\源资料\\初稿')
  assert.equal(await el('.trail [data-dir]').first().getAttribute('data-dir'),'first:')
  await key('Alt+d')
  await input.fill('.\\报告 a.TXT')
  await key('Enter')
  assert.equal(await page.evaluate(()=>window.chosen),'item')
  await el('.trail .blank').click()
  await input.fill('..\\归档')
  await key('Enter')
  await current('归档')
  await el('.trail .chevron').last().click()
  assert.equal(await el('.pathOption').count(),20)
  const filter=page.getByLabel('筛选子目录')
  await keyboardRing('.childQuery')
  await key('ArrowUp')
  await el('.pathOption[aria-selected=true]').filter({hasText:'批次4999'}).waitFor()
  await key('Home')
  assert.equal(await el('.pathOption[aria-selected=true] .optionText span').innerText(),'批次0')
  await key('PageDown')
  assert.notEqual(await el('.pathOption[aria-selected=true]').innerText(),'批次0')
  await key('End')
  await el('.pathOption[aria-selected=true]').filter({hasText:'批次4999'}).waitFor()
  await visibleSelection()
  await filter.fill('不存在')
  await el('.pathOptions').getByText('没有匹配的子目录').waitFor()
  await filter.fill('批次 4997')
  assert.equal(await el('.pathOption').count(),1)
  await key('Enter')
  await current('批次4997')
  await key('F4')
  assert.deepEqual(await el('.optionText span').allTextContents(),['归档','初稿'])
  await keyboardRing('.pathOptions')
  await key('ArrowDown')
  await visibleSelection()
  await key('Enter')
  await current('归档')
  await key('Control+l')
  await input.fill('.\\批次49')
  await key('Alt+ArrowDown')
  assert.deepEqual(await el('.optionText span').allTextContents(),['批次4997','初稿'])
  await key('Escape')
  assert.equal(await input.inputValue(),'.\\批次49')
  assert(await input.evaluate(e=>e===document.activeElement))
  await key('Escape')
  await el('[aria-label="最近目录"]').click()
  await page.evaluate(()=>window.unlink('first:归档\\批次4997\\'))
  assert.deepEqual(await el('.optionText span').allTextContents(),['初稿'])
  await el('.minor').click()
  await key('F4')
  await el('.pathOptions').getByText('还没有访问过其他目录').waitFor()
  await key('Escape')
  await el('.trail .chevron').first().click()
  await el('.pathOption').filter({hasText:'初稿'}).click()
  await current('初稿')
  await key('Control+l')
  await input.fill('图件\\输出\\此')
  await key('ArrowDown');await key('Enter')
  await current('特别长')
  for(const width of [1100,700,410,295]){
   for(const theme of ['classic','dark glass','paper']){
    await page.evaluate(([width,theme])=>{
     document.querySelector('main').style.width=width+'px'
     document.querySelector('.shell').className='shell reduce '+theme
    },[width,theme])
    await page.waitForTimeout(65)
    const geometry=await el('.scopeBar').evaluate(bar=>({
     overflow:[bar,...bar.querySelectorAll('.address,.trail')].map(e=>e.scrollWidth-e.clientWidth),
     active:bar.querySelector('[aria-current]').clientWidth,
     readable:[...bar.querySelectorAll('.segment:not([aria-current]) .ellipsis')].every(e=>e.scrollWidth<=e.clientWidth+1),
     targets:[...bar.querySelectorAll('button')].every(b=>b.clientWidth>=24&&b.clientHeight>=28)
    }))
    assert(geometry.overflow.every(x=>x<=1)&&geometry.active>=60&&geometry.readable&&geometry.targets,JSON.stringify({width,theme,geometry}))
    if(width===295){
     await key('Control+l')
     assert(await input.evaluate(e=>e.clientWidth>160))
     await key('Escape')
     await keyboardRing('.blank')
     await el('.source').click()
     await el('.rootActions [title="复制完整路径"]').click()
     assert.match(await page.evaluate(()=>window.copied),/特别长/)
    }
   }
  }
  console.log('PASS address bar focus, target sizes and narrow path readability in 12 width/theme combinations')
  await el('[title="上一级目录"]').click()
  await current('输出')
  await el('[title="切换项目来源"]').click()
  await el('.minor').click()
  assert((await el('.optionText span').first().innerText()).includes('特别长'))
  await key('ArrowDown')
  await visibleSelection()
  const hint=el('.pathOption[aria-selected=true] small')
  assert(await hint.evaluate(e=>e.scrollWidth>e.clientWidth&&getComputedStyle(e).direction==='rtl'&&getComputedStyle(e.firstChild).direction==='ltr'))
  console.log('PASS menu focus rings, virtual end row visibility, selection accents and long path endings')
  await key('Escape')
  await el('[title="切换项目来源"]').click()
  await key('ArrowUp');await key('Enter')
  await current('样例')
  await key('Control+l')
  assert.equal(await input.inputValue(),'\\\\example\\工作组\\样例')
  await input.fill('\\\\EXAMPLE\\工作组\\样例\\归档');await key('Enter')
  await current('归档')
  await key('Alt+d');await key('Escape')
  assert.equal(await input.count(),0)
  assert.deepEqual(errors,[])
  console.log('PASS path completion, scope, UNC, files, breadcrumbs, 5000-folder filtering, virtual paging, recent folders, stale paths, drafts, copy, keyboard and responsive themes')
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
