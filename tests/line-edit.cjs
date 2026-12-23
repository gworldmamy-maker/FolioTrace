const assert=require('node:assert/strict')
const fs=require('node:fs')
const {chromium}=require('playwright-core')
const {compile}=require('svelte/compiler')
const esbuild=require('esbuild')

async function test(){
 const {bendAt,via,flowPaths,route}=await import('../src/boardFlow.mjs')
 const sizes=new Map(), a={id:'a',x:0,y:0}, z={id:'z',x:350,y:0}
 const bend=bendAt(a,z,120,-75)
 const saved=JSON.parse(JSON.stringify([{id:'f',from:'a',to:'z',bend}]))
 const p=flowPaths(saved,[a,z],sizes)[0]
 assert.equal(p.x,120);assert.equal(p.y,-75)
 assert.equal(flowPaths(saved,[a],sizes).length,0)
 assert.equal(via({...a,x:4},{...z,x:354},bend).x,124)
 for(const dest of [z,{...z,x:610},{...z,x:10,y:-48},{...z,x:0,y:600},{...z,x:0,y:-90},{...z,x:-120,y:10}]){
  for(const reverse of [false,true])for(const point of [null,bend]){
   const path=route(a,dest,sizes,reverse,point)
   assert(path.from&&path.to&&!/NaN|Infinity/.test(path.d))
  }
 }
 console.log('PASS geometry, endpoint handles and serialization')
 if(process.argv.includes('--geometry'))return
 const source=`
 import {mount} from 'svelte'
 import Board from './src/Board.svelte'
 const project={id:'p',boards:[{id:'board',name:'review',nodes:[
 {id:'a',label:'one',parent:'',x:0,y:0},{id:'z',parent:'a',label:'two',x:340,y:0},{id:'c',parent:'a',label:'three',x:340,y:220,file:'A'},{id:'d',parent:'a',label:'four',x:0,y:220,file:'B'}
 ],flows:[{id:'f',from:'a',to:'z',label:'step'}]}],events:[],roots:[]}
 const pf=[{id:'A',name:'A.md'},{id:'B',name:'B.md'}]
 const noop=()=>{}
 window.project=project;window.saves=0
 mount(Board,{target:document.body,props:{p:project,pf,roots:project.roots,onlineFiles:pf,data:{edges:[{pid:'p',a:'A',b:'B',type:'引用'}]},versions:[],save:()=>window.saves++,menuAt:(e,label,rows)=>{e.stopPropagation();e.preventDefault();window.menu=rows.filter(Boolean).map(a=>a[1])},notify:noop,promptBox:()=>window.prompted=true,confirmBox:noop,inspect:noop,go:noop,relate:noop,reference:noop,openFile:noop}})
 `
 const {outputFiles}=await esbuild.build({stdin:{contents:source,resolveDir:process.cwd()},bundle:true,write:false,conditions:['browser'],plugins:[{name:'svelte',setup(build){
   build.onLoad({filter:/\.svelte$/},({path})=>({contents:compile(fs.readFileSync(path,'utf8'),{filename:path,css:'injected'}).js.code}))
 }}]})
 const browser=await chromium.launch({channel:'msedge',headless:true})
 try{
 const page=await browser.newPage({viewport:{width:1260,height:800}})
 const errors=[]
 page.on('pageerror',e=>errors.push(e))
 page.setDefaultTimeout(3000)
 await page.route('https://canvas.test/',route=>route.fulfill({contentType:'text/html',body:'<!doctype html>'}))
 await page.goto('https://canvas.test/')
 await page.setContent('<style>*{box-sizing:border-box}body{margin:0;display:flex;height:100vh;--accent:teal;--bg:white;--rule:#ddd;--panel:white}.row{display:flex}button{height:32px}</style>')
 await page.addScriptTag({content:outputFiles[0].text})
 const loc=s=>page.locator(s).first(), m=page.mouse
 const snap=()=>page.evaluate(()=>window.project.boards[0])
 const mid=async sel=>{
  if(sel.includes('branch-hit'))return loc(sel).evaluate(path=>{
   const p=path.getPointAtLength(path.getTotalLength()/2).matrixTransform(path.getScreenCTM())
   return [p.x,p.y]
  })
  const box=await loc(sel).boundingBox();assert(box,sel);return [box.x+box.width/2,box.y+box.height/2]}
 async function drag(sel,dx,dy,cancel=false){
  const [x,y]=await mid(sel)
  await m.move(x,y);await m.down();await m.move(x+dx,y+dy,{steps:9});await page.waitForTimeout(50)
  if(cancel)await page.keyboard.press('Escape')
  await m.up()
 }
 await page.waitForTimeout(220)
 if(errors.length)throw errors[0]
 await loc('.flow-label').dblclick()
 assert(await page.evaluate(()=>window.prompted))
 await loc('button[title="缩小"]').click()
 await page.waitForTimeout(380)
 const before=await mid('.flow-label')
 await drag('.flow-label',30,-64)
 const after=await mid('.flow-label')
 assert(Math.abs(after[1]-before[1]+64)<1)
 assert((await snap()).flows[0].bend)
 await loc('.flow-label').click({button:'right'})
 assert((await page.evaluate(()=>window.menu)).includes('重置弯曲'))
 await loc('button[title="重置弯曲"]').click()
 assert(!(await snap()).flows[0].bend)
 await page.keyboard.press('Control+z')
 assert((await snap()).flows[0].bend)
 const history=await snap()
 await drag('.flow-label',-12,66,true)
 assert.deepEqual(await snap(),history)
 await loc('.flow-label').click()
 for(const [end,node] of [['from','d'],['to','c']]){
  const sel='[data-handle="'+end+'"]',pos=await mid(sel),target=await mid('[data-node="'+node+'"]')
  await drag(sel,target[0]-pos[0],target[1]-pos[1])
  assert.equal((await snap()).flows[0][end],node)
 }
 await page.keyboard.press('Control+z')
 await page.keyboard.press('Control+z')
 assert.deepEqual(await snap(),history)
 assert.equal(await page.locator('.branch-hit').count(),3)
 await drag('.branch-hit',-12,68)
 assert.equal(Object.keys((await snap()).bends).length,1)
 await drag('.aux text',14,45)
 assert.equal(Object.keys((await snap()).bends).length,2)
 await page.keyboard.press('Control+z')
 assert.equal(Object.keys((await snap()).bends).length,1)
 const left=await mid('[data-node="a"]'),right=await mid('[data-node="z"]')
 const xy=async (x,y,u,v,button='left')=>{
  await m.move(x,y);await m.down({button});await m.move(u,v,{steps:6});await m.up({button})
 }
 const model=await snap()
 await xy(right[0]+75,right[1]+45,left[0]-75,left[1]-50)
 assert.equal(await page.locator('.node.chosen').count(),2)
 await drag('[data-node="z"]',50,30)
 const shifted=await snap()
 assert(shifted.nodes[0].x>40)
 assert(Math.abs(shifted.nodes[1].x-shifted.nodes[0].x-340)<.01)
 assert.deepEqual(shifted.nodes.slice(2),model.nodes.slice(2))
 await page.keyboard.press('Control+z')
 assert.deepEqual(await snap(),model)
 await xy(left[0],left[1],left[0]+54,left[1]+23,'middle')
 const moved=await mid('[data-node="a"]')
 assert(Math.abs(moved[0]-left[0]-54)<1&&Math.abs(moved[1]-left[1]-23)<1)
 assert.deepEqual(await snap(),model)
 await m.click(left[0]-80,left[1]-65)
 assert.equal(await page.locator('.node.chosen').count(),0)
 await m.click(left[0]-80,left[1]-65,{button:'right'})
 assert((await page.evaluate(()=>window.menu)).includes('适应窗口'))
 console.log('PASS reverse marquee, zoomed group drag & undo, middle pan on node, click to clear, blank context menu')
 const pan=async sel=>{
   const initial=await mid('[data-node="a"]'),[x,y]=await mid(sel), prior=await snap()
   await xy(x,y,x-26,y+12,'middle')
   const pos=await mid('[data-node="a"]')
   assert(Math.abs(pos[0]-initial[0]+26)<1&&Math.abs(pos[1]-initial[1]-12)<1,sel)
   assert.deepEqual(await snap(),prior)
 }
 await loc('.flow-label').click()
 for(const sel of ['.flow-label','.endpoint-handle','.branch-hit'])await pan(sel)
 assert.equal(await page.locator('.flow.active').count(),1)
 await loc('[data-node="d"]').click()
 await loc('[title="连接节点"]').click()
 await pan('[data-node="z"]')
 assert.equal(await page.locator('.stagebox.linking').count(),1)
 await loc('[data-node="z"]').click()
 if(errors.length)throw errors[0]
 assert.equal((await snap()).flows[1].from,'d')
 await page.keyboard.press('Control+z')
 const attach=async()=>{
  await loc('[data-node="z"]').click()
  await loc('[title="连接已有子主题"]').click()
  await pan('[data-node="a"]')
  await loc('[data-node="c"]').click()
 }
 await attach();await attach()
 assert.equal(await page.locator('[data-branch="c"]').count(),2)
 await page.keyboard.press('Delete')
 assert.equal(await page.locator('[data-branch="c"]').count(),1)
 await page.keyboard.press('Control+z')
 await loc('[data-node="z"] [title="折叠或展开"]').click()
 assert.equal(await page.locator('[data-branch="c"]').count(),1)
 assert.equal(await page.locator('[data-node="c"]').count(),1)
 await page.keyboard.press('Control+z')
 await page.keyboard.press('Control+z')
 assert.deepEqual(await snap(),model)
 console.log('PASS pan on line, endpoint, branch and in both connect modes, multiple parents, dedupe, fold and delete')
 const zNode=loc('[data-node="z"]')
 await zNode.click()
 const font=()=>zNode.evaluate(n=>parseFloat(getComputedStyle(n.querySelector('.nodeTitle')).fontSize))
 const initialFont=await font()
 const original=await zNode.boundingBox()
 await drag('[data-corner="se"]',80,47)
 const enlarged=await zNode.boundingBox()
 assert(await font()>initialFont,'resize should enlarge short text')
 assert(Math.abs(enlarged.width-original.width-80)<2&&Math.abs(enlarged.height-original.height-47)<2)
 assert(Math.abs(enlarged.x-original.x)<1&&Math.abs(enlarged.y-original.y)<1)
 await drag('[data-corner="nw"]',24,18,true)
 assert.deepEqual(await zNode.boundingBox(),enlarged)
 await page.keyboard.press('Control+z')
 assert.deepEqual(await snap(),model)
 assert.equal(await font(),initialFont)
 console.log('PASS zoomed node & font resize, fixed opposite corner, Escape cancel and undo')
 const savedBoard=await snap()
 const press=k=>page.keyboard.press(k)
 await press('Control+a')
 assert.equal(await page.locator('.node.chosen').count(),4)
 await press('Delete')
 assert.equal((await snap()).nodes.length,1)
 assert.equal((await snap()).flows.length,0)
 assert.equal(Object.keys((await snap()).bends).length,0)
 await press('Control+z')
 assert.deepEqual(await snap(),savedBoard)
 await press('Control+y')
 assert.equal((await snap()).nodes.length,1)
 await press('Control+z')
 assert.deepEqual(await snap(),savedBoard)
 await press('Control+Shift+Z')
 assert.equal((await snap()).nodes.length,1)
 await press('Control+z')
 assert.deepEqual(await snap(),savedBoard)
 await press('Escape')
 await loc('[data-node="d"]').click()
 await loc('[data-node="c"]').click({modifiers:['Shift']})
 await loc('[data-node="d"]').click({button:'right'})
 assert((await page.evaluate(()=>window.menu)).includes('移除选中节点'))
 assert.equal(await page.locator('.node.chosen').count(),2)
 await loc('.removeSelected').click()
 assert.deepEqual((await snap()).nodes.map(x=>x.id),['a','z'])
 await press('Control+z')
 assert.deepEqual(await snap(),savedBoard)
 await loc('[placeholder="定位节点"]').fill('测试输入')
 await press('Control+a');await press('Delete')
 assert.deepEqual(await snap(),savedBoard)
 console.log('PASS select-all delete, preserve root, clean bends, undo/redo, Shift multi menu, input isolation')
 assert.deepEqual(errors,[])
 console.log('PASS Edge drag at zoom, reset, cancel, double-click, menu, undo, both endpoint reconnects, branch and relation bends')
 }finally{await browser.close()}
}
test().catch(e=>{console.error(e);process.exitCode=1})
