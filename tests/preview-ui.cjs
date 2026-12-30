// Run with node tests/preview-ui.cjs. No native app, project files or user library required.
const assert=require('node:assert/strict')
const fs=require('node:fs')
const {compile}=require('svelte/compiler')
const {chromium}=require('playwright-core')
const esbuild=require('esbuild')

async function test(){
 const {outputFiles}=await esbuild.build({
  stdin:{resolveDir:process.cwd(),contents:`
   import {mount,unmount} from 'svelte'
   import {writable,fromStore} from 'svelte/store'
   import Preview from './src/Preview.svelte'
   window.loads=0
   window.desk={call:async(key,id)=>{window.loads++;return {value:await window.samples[id]}}}
   window.launchDialog=()=>{
    const modal=document.createElement('div')
    modal.className='dialog fileViewer'
    document.body.append(modal)
    window.viewer=mount(Preview,{target:modal,props:{file:{id:'md',name:'demo.md',citation:'变形曲线'}}})
   }
   window.openPreview=async(id,name,citation='')=>{
    if(window.preview)await unmount(window.preview)
    const store=writable({id,name,citation}),file=fromStore(store)
    window.refresh=changes=>store.update(old=>({...old,...changes}))
    window.preview=mount(Preview,{target:document.querySelector('.body'),props:{get file(){return file.current}}})
   }`},
  bundle:true,write:false,conditions:['browser'],plugins:[{name:'preview',setup(build){
   build.onLoad({filter:/\.svelte$/},({path})=>({contents:compile(fs.readFileSync(path,'utf8'),{filename:path,css:'injected'}).js.code}))
   build.onResolve({filter:/^pdfjs-dist\/.*\?url$/},args=>({path:args.path.slice(0,-4),namespace:'worker'}))
   build.onLoad({filter:/.*/,namespace:'worker'},({path})=>({
    contents:'export default URL.createObjectURL(new Blob(['+JSON.stringify(fs.readFileSync(require.resolve(path),'utf8'))+'],{type:"text/javascript"}))'
   }))
  }}]
 })
 const browser=await chromium.launch({channel:'msedge',headless:true})
 try{
  const page=await browser.newPage({viewport:{width:1050,height:750},deviceScaleFactor:2})
  const errors=[]
  page.on('pageerror',e=>errors.push(e))
  page.setDefaultTimeout(4000)
  await page.setContent('<!doctype html><div class="shell reduce glass"><div class="dialog wide fileViewer"><div class="body stack"></div></div></div>')
  for(const style of ['style','finish','materials','controls'])await page.addStyleTag({path:'src/'+style+'.css'})
  await page.addScriptTag({content:outputFiles[0].text})
  await page.evaluate(()=>{
   const canvas=document.createElement('canvas')
   canvas.width=1620;canvas.height=1320
   window.samples={
    md:{markdown:true,canRecode:true,text:'**变形**曲线 [A]+\n\n'+'背景\n\n'.repeat(40)+'变形曲线 [a]+'},
    sheet:{office:{type:'sheets',pages:['A','B'].map(name=>({name,colNames:['A','B'],first:1,rows:[[name,'目标']]}))}},
    wide:{office:{type:'sheets',pages:[{name:'宽表',colNames:[...'ABCDEFGHIJKLMNO'],first:101,
      rows:Array.from({length:80},(_,i)=>Array.from({length:15},(_,j)=>i===58&&j===9?'目标数值':'1234567890'))}]}},
    photo:{width:1620,height:1320,url:canvas.toDataURL()},
    many:{text:'甲'.repeat(501)},
    code:{text:'~~~\n'+'line\n'.repeat(64)+'0'.repeat(200)+'target\n~~~',markdown:true},
    slow:new Promise(resolve=>window.resolveSlow=resolve)
   }
   window.escapes=0
   window.addEventListener('keydown',e=>{if(e.key==='Escape')window.escapes++})
   return window.openPreview('md','check.md','变形曲线')
  })
  const loc=s=>page.locator(s),press=key=>page.keyboard.press(key)
  const active=()=>page.evaluate(()=>[...CSS.highlights.get('folio-citation')][0].toString())
  const find=loc('.findBar input')
  await loc('.citation small').filter({hasText:'1 / 2'}).waitFor()
  assert.equal(await active(),'变形曲线')
  await press('Control+f')
  await find.fill('[A]+')
  await loc('.findBar small').filter({hasText:'1 / 2'}).waitFor()
  await press('Enter')
  assert.equal(await active(),'[a]+')
  await page.evaluate(()=>window.refresh({note:'新备注'}))
  assert.equal(await page.evaluate(()=>window.loads),1)
  assert(await find.evaluate(e=>e===document.activeElement))
  assert.equal(await active(),'[a]+')
  assert(await loc('.rendered').evaluate(e=>e.scrollTop>0))
  await press('Shift+Enter')
  assert.equal(await active(),'[A]+')
  await press('Escape')
  assert.equal(await page.evaluate(()=>window.escapes),0)
  assert.equal(await active(),'变形曲线')
  await page.getByText('查看源码',{exact:true}).click()
  await loc('.citation small').filter({hasText:'1 / 1'}).waitFor()
  await page.evaluate(()=>window.refresh({citation:'[A]+'}))
  await loc('.citation small').filter({hasText:'1 / 2'}).waitFor()
  assert.equal(await page.evaluate(()=>window.loads),1)
  await page.evaluate(()=>window.refresh({mtime:123}))
  await loc('.rendered strong').waitFor()
  assert.equal(await page.evaluate(()=>window.loads),2)
  console.log('PASS stable focus and result on refresh, independent citation and modified content reload')
  console.log('PASS formatted citation, literal find, shortcuts, scroll, Escape and source view')
  await page.evaluate(()=>window.openPreview('sheet','test.xlsx'))
  await loc('.sheet').waitFor()
  await press('Control+f')
  await find.fill('A目标')
  assert.equal(await loc('.findBar small').innerText(),'无匹配')
  await find.fill('B')
  await loc('[title="下一项"]').click()
  await loc('.findBar small').filter({hasText:'1 / 2'}).waitFor()
  await page.evaluate(()=>window.openPreview('wide','matrix.xlsx'))
  await loc('.sheet').waitFor()
  await press('Control+f')
  await find.fill('目标')
  await loc('.findBar small').filter({hasText:'1 / 1'}).waitFor()
  const sheet=loc('.sheet')
  const sheetCheck=()=>sheet.evaluate(area=>{
   const first=area.querySelector('thead th').getBoundingClientRect()
   const hit=[...CSS.highlights.get('folio-citation')][0].getBoundingClientRect()
   const box=area.getBoundingClientRect()
   const earlier=area.querySelector('tbody th').getBoundingClientRect()
   return area.scrollTop>0&&area.scrollLeft>0&&earlier.bottom<box.top&&
    Math.abs(first.top-box.top)<1&&Math.abs(first.left-box.left)<1&&
    hit.left>=first.right&&hit.right<=box.left+area.clientWidth&&hit.top>=first.bottom&&hit.bottom<=box.top+area.clientHeight
  })
  assert(await sheetCheck(),'Matched cell or frozen headings hidden')
  assert.deepEqual(await loc('th[data-found]').allTextContents(),['J','159'])
  assert(await loc('th[data-found]').evaluateAll(nodes=>nodes.every(th=>{
   const normal=th.closest('table').querySelector('th[scope="'+th.scope+'"]:not([data-found])')
   const a=getComputedStyle(th),b=getComputedStyle(normal)
   return a.backgroundColor!==b.backgroundColor&&a.color!==b.color
  })),'Matched row and column must visibly differ from adjacent headings')
  await sheet.evaluate(area=>area.scrollLeft+=28)
  await press('Enter')
  assert(await sheetCheck(),'Result under sticky row numbers was not revealed')
  await press('Escape')
  assert.equal(await loc('th[data-found]').count(),0)
  console.log('PASS frozen sheet headings and two-axis search navigation')

  const pdf=new (require('@napi-rs/canvas').PDFDocument)()
  for(const [w,h] of [[4200,6000],[1200,600]]){
   const ctx=pdf.beginPage(w,h)
   ctx.fillStyle='#336655';ctx.fillRect(0,0,w,h);pdf.endPage()
  }
  await page.evaluate(bytes=>{
   window.samples.pdf={pdf:Uint8Array.from(bytes)}
   return window.openPreview('pdf','demo.pdf')
  },[...pdf.close()])
  const canvas=loc('.preview canvas'),scroll=loc('.preview .scroll')
  await page.waitForFunction(()=>document.querySelector('.preview canvas')?.width>1150)
  assert(await canvas.evaluate(c=>c.width*c.height<=6000000&&c.height<=4000))
  const first=await canvas.boundingBox()
  const anchor=[Math.round(first.x+first.width*.59),Math.round(first.y+first.height*.77)]
  const u=(anchor[0]-first.x)/first.width,v=(anchor[1]-first.y)/first.height
  await page.mouse.click(...anchor)
  await loc('canvas.real').waitFor()
  const second=await canvas.boundingBox()
  assert(Math.abs(second.x+second.width*u-anchor[0])<2&&Math.abs(second.y+second.height*v-anchor[1])<2,'Zoom drift '+JSON.stringify({first,second,anchor,box:await scroll.boundingBox()}))
  const offset=()=>scroll.evaluate(s=>[s.scrollLeft,s.scrollTop])
  const start=await offset()
  await page.mouse.down()
  await page.mouse.move(anchor[0]-36,anchor[1]-45,{steps:5})
  await page.mouse.up()
  assert.equal(await loc('canvas.real').count(),1)
  const end=await offset()
  assert(Math.abs(end[0]-start[0]-36)<2&&Math.abs(end[1]-start[1]-45)<2)
  await press('ArrowRight')
  await page.waitForFunction(()=>document.querySelector('.preview canvas')?.width>document.querySelector('.preview canvas')?.height)
  assert.deepEqual(await offset(),[0,0])
  await page.getByLabel('适应窗口',{exact:true}).click()
  assert(await scroll.evaluate(s=>s.clientWidth===s.scrollWidth&&s.clientHeight===s.scrollHeight))
  console.log('PASS PDF high DPI limit, zoom anchor, pan, page reset and fit')
  await page.evaluate(()=>window.openPreview('many','many.txt'))
  await page.getByLabel('在预览中查找').click()
  await find.fill('甲')
  assert.equal(await loc('.findBar small').innerText(),'1 / 500+')
  await page.evaluate(async()=>{
   await window.openPreview('slow','slow.txt')
   await window.openPreview('photo','image.png')
   window.resolveSlow({text:'stale'})
  })
  assert.equal(await page.evaluate(()=>CSS.highlights.size),0)
  console.log('PASS separate table cells, sheet navigation, bounded matches and stale preview')
  const photo=loc('.pictureView img'),box=loc('.pictureView')
  await photo.waitFor()
  const pos=()=>box.evaluate(e=>[e.scrollLeft,e.scrollTop])
  const fits=()=>box.evaluate(e=>e.scrollWidth===e.clientWidth&&e.scrollHeight===e.clientHeight)
  assert(await fits())
  await photo.hover()
  await page.mouse.down()
  await page.mouse.move(380,310,{steps:4})
  await page.mouse.up()
  assert.equal(await loc('img.manual').count(),0,'Dragging a fitted image triggered click-to-zoom')
  await photo.click()
  await loc('img.manual').waitFor()
  assert.equal(await photo.evaluate(e=>e.clientWidth),1620)
  const [x,y]=await pos()
  assert(x>0&&y>0)
  await page.mouse.down()
  await page.mouse.move(320,240,{steps:4})
  await page.mouse.up()
  assert.notDeepEqual(await pos(),[x,y])
  await page.keyboard.down('Control')
  await page.mouse.wheel(0,-100)
  await page.keyboard.up('Control')
  await page.getByText('125%',{exact:true}).waitFor()
  const before=await pos()
  await page.evaluate(()=>window.refresh({alias:'重命名资料'}))
  assert.equal(await loc('.ratio').innerText(),'125%')
  assert.deepEqual(await pos(),before)
  await loc('[title="图片适应窗口"]').click()
  assert(await fits())
  await page.evaluate(()=>{
   document.querySelector('.dialog').className='inspector'
   document.querySelector('.inspector').style.width='242px'
   document.querySelector('.body').className='body stack'
   document.querySelector('.body').style.padding='0'
  })
  for(const style of ['classic','dark glass','paper']){
   await page.evaluate(style=>document.querySelector('.shell').className='shell reduce '+style,style)
   assert(await fits())
   assert(await loc('.preview').evaluate(e=>e.scrollWidth===e.clientWidth))
   await loc('[title="原始尺寸 (100%)"]').click()
   assert.equal(await photo.evaluate(e=>e.clientWidth),1620)
   await loc('[title="图片适应窗口"]').click()
  }
  console.log('PASS picture fit, actual size, pan, wheel and three narrow themes')
  await page.evaluate(()=>window.openPreview('code','code.md'))
  await loc('pre').click()
  await press('Control+f')
  await find.fill('target')
  await loc('.findBar small').filter({hasText:'1 / 1'}).waitFor()
  assert(await loc('pre').evaluate(e=>e.scrollTop>0&&e.scrollLeft>0))
  await page.evaluate(()=>window.openPreview('md','sample.md'))
  await page.getByLabel('在预览中查找').click()
  await find.fill('变形曲线')
  await loc('.findBar small').filter({hasText:'1 / 2'}).waitFor()
  assert(await loc('.preview').evaluate(e=>e.scrollWidth===e.clientWidth))
  await page.evaluate(()=>window.launchDialog())
  await loc('.dialog .citation small').filter({hasText:'1 / 2'}).waitFor()
  await press('Control+f')
  await loc('.dialog .findBar input').fill('曲线')
  assert.equal(await active(),'曲线')
  assert(await page.evaluate(()=>CSS.highlights.has('folio-inspector')))
  await page.evaluate(()=>window.openPreview('photo','photo.png'))
  assert.equal(await active(),'曲线')
  assert(!await page.evaluate(()=>CSS.highlights.has('folio-inspector')))
  assert.deepEqual(errors,[])
  console.log('PASS nested code scrolling and independent inspector/dialog searches')
 }finally{await browser.close()}
}
test().catch(e=>{console.error(e);process.exitCode=1})
