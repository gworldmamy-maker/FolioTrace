// Only the Svelte component runs in a headless browser. No native pointer or files.
const assert=require('node:assert/strict')
const fs=require('node:fs')
const {compile}=require('svelte/compiler')
const {chromium}=require('playwright-core')
const esbuild=require('esbuild')

async function run(){
 const source=`
 import {mount,unmount,tick} from 'svelte'
 import {writable,fromStore} from 'svelte/store'
 import DirectoryTree from './src/DirectoryTree.svelte'
 import {directoryIndex} from './src/directoryIndex.mjs'
 const roots=[{id:'r',folder:true,p:'X:/资料'}]
 const dirs={r:['alpha/inside/inner','apple','beta',...Array.from({length:600},(_,i)=>'case'+i)]}
 const files=Array.from({length:12000},(_,i)=>({root:'r',name:'report'+i+'.txt',rel:'report'+i+'.txt',id:'f'+i}))
 files[11999].alias='核对样本'
 const index=directoryIndex(roots,files,dirs)
 const hover=writable(''),drop=fromStore(hover)
 const noop=()=>{}
 window.events=[]
 window.attach=async board=>{
  if(window.tree)await unmount(window.tree)
  window.tree=mount(DirectoryTree,{target:document.querySelector('main'),props:{
   roots,pf:files,directories:dirs,catalogue:index,boardTree:board?index:null,activeDir:'',selected:'',
   folderItem:noop,rootMenu:noop,fileMenu:noop,fileKey:noop,binding:noop,beginMove:noop,notify:noop,
   choose:file=>window.events.push('choose:'+file.id),activate:file=>window.events.push('open:'+file.id),
   browse:(r,path)=>window.events.push('browse:'+r.id+path),get dropKey(){return drop.current}
  }})
  await tick()
 }
 window.hover=async key=>{hover.set(key);await tick();await window.tree.expandDrop(key);await tick()}
 window.attach(false)
 `
 const {outputFiles}=await esbuild.build({stdin:{contents:source,resolveDir:process.cwd()},bundle:true,write:false,conditions:['browser'],plugins:[{
  name:'svelte',setup(build){
   build.onLoad({filter:/\.svelte$/},({path})=>({contents:compile(fs.readFileSync(path,'utf8'),{filename:path,css:'injected'}).js.code}))
  }
 }]})
 const browser=await chromium.launch({channel:'msedge',headless:true})
 try{
  const page=await browser.newPage({viewport:{width:850,height:500}})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.setDefaultTimeout(3500)
  await page.setContent('<div class="shell reduce"><main style="width:240px;flex:none;height:312px"></main></div>')
  for(const style of ['style','finish','materials','controls'])await page.addStyleTag({path:'src/'+style+'.css'})
  await page.addScriptTag({content:outputFiles[0].text})
  const loc=s=>page.locator(s),key=k=>page.keyboard.press(k)
  const tree=loc('.dirViewport'),rows=loc('.dirRow'),input=loc('.dirSearch input')
  const active=()=>page.evaluate(()=>document.activeElement.querySelector('.ellipsis')?.textContent)
  const current=()=>page.evaluate(()=>Number(document.activeElement.dataset.index))
  const top=()=>tree.evaluate(e=>e.scrollTop)
  await rows.first().waitFor()
  assert(await rows.count()<30)
  await rows.first().focus()
  await key('a');assert.equal(await active(),'alpha')
  await key('a');assert.equal(await active(),'apple')
  await key('Home');await key('b');await key('e')
  assert.equal(await active(),'beta')
  await key('Home');await key('ArrowRight')
  await key('ArrowRight');await key('ArrowRight')
  assert.equal(await active(),'inside')
  await key('ArrowLeft');assert.equal(await active(),'alpha')
  await key('ArrowLeft');assert.equal(await loc('.dirRow:focus').getAttribute('aria-expanded'),'false')
  await key('Home')
  const step=await tree.evaluate(e=>Math.max(1,Math.floor(e.clientHeight/31)-1))
  await key('PageDown');assert.equal(await current(),step)
  await key('PageDown');assert.equal(await current(),step*2)
  const y=await top()
  await key('ArrowDown');assert.equal(await top()-y,31)
  await key('PageUp');assert.equal(await current(),step+1)
  await key('End');assert.equal(await active(),'report11999.txt')
  assert(await rows.count()<30)
  assert.deepEqual(await page.evaluate(()=>window.events),[])
  console.log('PASS 12k files, bounded DOM, prefix cycling, branch navigation, pages and single-row scrolling')
  await key('/')
  await input.waitFor()
  await input.evaluate(el=>{
   el.value='zzz'
   el.dispatchEvent(new InputEvent('input',{bubbles:true,isComposing:true}))
   el.dispatchEvent(new KeyboardEvent('keydown',{bubbles:true,isComposing:true,key:'ArrowDown'}))
  })
  assert(await input.evaluate(e=>document.activeElement===e))
  assert(await rows.count()>1)
  await input.fill('核对 样本')
  await key('Enter')
  assert.equal(await active(),'report11999.txt')
  assert.deepEqual(await page.evaluate(()=>window.events),[])
  await key('Enter')
  assert.deepEqual(await page.evaluate(()=>window.events),['choose:f11999','open:f11999'])
  await key('/');await key('Escape')
  assert.equal(await page.evaluate(()=>document.activeElement.title),'搜索目录和文件')
  await tree.evaluate(e=>e.scrollTop=3177)
  await page.waitForFunction(()=>Number(document.querySelector('.dirRow[tabindex="0"]').dataset.index)===103)
  assert.equal(await loc('.dirRow[tabindex="0"]').count(),1)
  console.log('PASS composition-safe search, actual result focus, explicit activation and visible tab stop')
  const results=await tree.evaluate(async e=>{
   const rect=e.getBoundingClientRect()
   const bad=[]
   const start=e.scrollTop
   for(let i=0;i<24;i++){
    const x=rect.left+5,y=rect.bottom-3
    const hit=window.tree.dropAt(x,y,true,true)
    const actual=document.elementFromPoint(x,y).closest('[data-dir]')?.dataset.dir
    if(!hit||hit.key!==actual)bad.push({actual,key:hit?.key})
    await new Promise(requestAnimationFrame)
   }
   return {bad,delta:e.scrollTop-start}
  })
  assert.deepEqual(results.bad,[]);assert(results.delta>0)
  await page.evaluate(()=>window.hover('r:alpha\\inside\\'))
  assert(await top()<100)
  await page.getByText('inner',{exact:true}).waitFor()
  const before=await top()
  await page.evaluate(()=>window.hover('r:alpha\\'))
  assert.equal(await top(),before)
  await key('Tab')
  await page.evaluate(()=>window.attach(true))
  await rows.first().focus()
  await key('End')
  assert.equal(await active(),'核对样本')
  await key('Enter')
  assert.deepEqual(await page.evaluate(()=>window.events.slice(2)),['choose:f11999'])
  assert.deepEqual(errors,[])
  console.log('PASS edge-scroll drop targets, ancestor hover expansion, stable pointer rows and board actions')
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
