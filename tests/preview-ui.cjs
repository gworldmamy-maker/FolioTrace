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
   build.onResolve({filter:/^pdfjs-dist/},args=>({path:args.path,external:true}))
  }}]
 })
 const browser=await chromium.launch({channel:'msedge',headless:true})
 try{
  const page=await browser.newPage({viewport:{width:1050,height:750}})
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
