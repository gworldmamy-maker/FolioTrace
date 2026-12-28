import {tick} from 'svelte'
const refs=new Map(),keys=new WeakMap()
let serial=0
function visible(el){
 return el?.isConnected&&!el.closest('[inert],[data-agent-lock],details:not([open]) > :not(summary)')&&el.getClientRects().length&&getComputedStyle(el).visibility!=='hidden'
}
function label(el){
 return (el.getAttribute('aria-label')||(el.matches('button[data-quick-save]')&&el.innerText)||el.title||el.placeholder||el.labels?.[0]?.innerText||el.innerText||el.getAttribute('data-node')||el.closest('label')?.innerText||el.tagName).trim().replace(/\s+/g,' ').slice(0,180)
}
export function inspectUI(q){
 const root=document.querySelector('.commandMenu')||document.querySelector('.dialog')||document.querySelector('.shell')
 const selector='button,summary,select,input,textarea,label,a,article,[tabindex],[role=button],[draggable=true],[data-handle],.line,.card,.node,.stagebox,.flow-hit,.flow-label,.branch-hit,.relation-hit,.fileline,.dirRow,.leafTitle,.rendered,.page,.filelist,.inspector,.dirViewport,.dialog,.tabs,.commandMenu,.menuItem,.tile,canvas,img,.scroll,.step,.treeItem,.category,.event,.leaf,.dirName,.dirToggle,.fileRow,[role=menuitem],[role=treeitem],[role=option],[data-tree-file],[data-dir],.gridItem,.tag,.row[draggable],.fileTile,.folderTile,svg text'
 for(const [k,v] of refs)if(!v.el.isConnected)refs.delete(k)
 let items=[]
 for(const el of root.querySelectorAll(selector)){
  if(!visible(el))continue
  const title=label(el)
  if(q.query&&!title.toLowerCase().includes(q.query.toLowerCase()))continue
  let ref=keys.get(el)
  if(!ref){ref='c'+(++serial);keys.set(el,ref)}
  refs.set(ref,{el,title})
  const r=el.getBoundingClientRect()
  items.push({ref,label:title,role:el.type||el.getAttribute('role')||el.tagName.toLowerCase(),class:el.getAttribute('class')?.split(' ')[0],node_id:el.dataset.node,disabled:el.disabled||undefined,checked:el.type==='checkbox'?el.checked:undefined,selected:el.matches('.active,.chosen,[aria-pressed=true]')||undefined,value:el.matches('textarea,input,select')?el.value.slice(0,1400):undefined,options:el.options?Array.from(el.options).slice(0,150).map(o=>o.text):undefined,center:[Math.round(r.x+r.width/2),Math.round(r.y+r.height/2)]})
 }
 const start=q.offset||0,end=start+(q.limit||50)
 return {text:root.innerText.slice(0,4800),items:items.slice(start,end),total:items.length,next:end<items.length?end:null}
}
function resolve(ref){
 const row=refs.get(ref),el=row?.el
 if(!visible(el)||el.disabled||row.title!==label(el))throw Error('控件不可用或已变化，请重新读取 ui')
 return el
}
const center=el=>{const r=el.getBoundingClientRect();return {clientX:r.x+r.width/2,clientY:r.y+r.height/2}}
export async function interact(q){
 const el=q.ref?resolve(q.ref):q.action==='key'?document.activeElement:q.action==='scroll'?document.querySelector('.dialog,.page'):null
 if(!el||el.closest('[data-agent-lock]'))throw Error('请选择当前界面可用的控件')
 const action=q.action,description=action==='key'?[q.ctrl&&'Ctrl',q.shift&&'Shift',q.alt&&'Alt',q.value].filter(Boolean).join(' + '):label(el).slice(0,50)
 if(action!=='scroll'&&action!=='key')el.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'})
 const opts={bubbles:true,cancelable:true,composed:true,ctrlKey:q.ctrl,shiftKey:q.shift,altKey:q.alt,...center(el)}
 const fire=(kind,extra={})=>el.dispatchEvent(new MouseEvent(kind,{...opts,...extra}))
 const ptr=(type,extra={})=>el.dispatchEvent(new PointerEvent(type,{...opts,pointerId:1,isPrimary:true,pointerType:'mouse',button:0,...extra}))
 if(!matchMedia('(prefers-reduced-motion: reduce)').matches&&!el.closest('.reduce'))el.animate?.([{outline:'2px solid #3689fa',outlineOffset:'2px'},{outline:'2px solid transparent',outlineOffset:'6px'}],{duration:550})
 if(action==='key'){
  if(!q.value)throw Error('缺少按键')
  if(q.ref)el.focus()
  const key=q.value,code=key===' '?'Space':/^[0-9]$/.test(key)?'Digit'+key:key.length===1?'Key'+key.toUpperCase():key
  const ok=el.dispatchEvent(new KeyboardEvent('keydown',{...opts,key,code}))
  if(ok&&(key==='Enter'||key===' ')&&el.matches('button,summary'))el.click()
  el.dispatchEvent(new KeyboardEvent('keyup',{...opts,key,code}))
 }else if(action==='focus')el.focus()
 else if(action==='scroll')el.scrollBy({top:q.dy||0,left:q.dx||0,behavior:'instant'})
 else if(action==='drag'){
  const target=q.target?resolve(q.target):null,dest=target?center(target):{clientX:opts.clientX+(q.dx||0),clientY:opts.clientY+(q.dy||0)}
  ptr('pointerdown',{buttons:1})
  for(let i=1;i<=6;i++){
   ptr('pointermove',{buttons:1,clientX:opts.clientX+(dest.clientX-opts.clientX)*i/6,clientY:opts.clientY+(dest.clientY-opts.clientY)*i/6})
   await new Promise(ok=>setTimeout(ok,18))
  }
  ptr('pointerup',dest)
 }else if(action==='fill'||action==='select'){
  if(!el.matches('input:not([type=file],[type=checkbox],[type=radio]),textarea,select')||el.readOnly||q.value===undefined)throw Error('请指定可编辑控件和 value')
  el.focus()
  if(el.options){
   const i=Array.from(el.options).findIndex(x=>!x.disabled&&(x.text===q.value||x.value===q.value))
   if(i===-1)throw Error('没有该选项')
   el.selectedIndex=i
  }else el.value=q.value
  el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}))
 }else if(action==='context')fire('contextmenu',{button:2})
 else{
  ptr('pointerdown',{buttons:1});ptr('pointerup')
  if(!q.ctrl&&!q.shift&&!q.alt&&el.click)el.click()
  else fire('click',{detail:1})
  if(action==='double'){fire('click',{detail:2});fire('dblclick',{detail:2})}
 }
 await tick()
 return {control:description,action}
}