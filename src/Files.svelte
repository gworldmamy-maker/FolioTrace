<script module>
 let preferredWidth=238
</script>
<script>
 import ExplorerPath from './ExplorerPath.svelte'
 import {dropAction,boxIndices,edgeSpeed,entryKey,selectionKeys,sourceLabel} from './explorerInteractions.mjs'
 import {tick,onDestroy} from 'svelte'
 import Icon from './Icon.svelte'
 import FileIcon from './FileIcon.svelte'
 export let detachRoot,openBoard,mapFolder,newFolder,importExternal
 import {directoryIndex} from './directoryIndex.mjs'
 import DirectoryTree from './DirectoryTree.svelte'
 import Preview from './Preview.svelte'
 import {call,size,fmt,base,ext,match,reverse,relations} from './lib'
 export let p,roots,pf,files,data,versions,selected,checked,info,editFile,relate,reference,inspect,binding,scan,addGroup,renameGroup,openFile,contextMenu,eventEdit,snap,relocate,go,update,notify
 export let menuAt,confirmBox,removeGroup,jumpToken,sendToBoard,moveFiles
 export let directories={}
 let mode='',q='',year='',type='',tag='',group='',root='',prefix='',offset=0,box,grid=false,last='',sort='',asc=true
 let sequence=0,inspector,master
 let areaWidth=1000,requestedWidth=preferredWidth,drag=null,hideTree=false,hideGroups=false
 let filesPane,treeView,gesture=null,moving=false,dropKey='',ghostX=0,ghostY=0,ghostText='',targetName=''
 let hoverKey='',hoverTimer,frame,blockClick=false,clearClick
 const minWidth=174
 $: detailWidth=areaWidth<920?276:areaWidth<1040?296:316
 $: maxWidth=Math.max(minWidth,Math.min(520,areaWidth-(a?detailWidth:0)-306))
 $: paneWidth=Math.max(minWidth,Math.min(requestedWidth,maxWidth))
 $: activeDir=mode==='root'?root+':'+prefix:''
 let showDetails=true,gridDetails=false,pickedFolder='',queryField,listWidth=0,listHeight=0
 let previous=[],upcoming=[]
 $: catalogue=directoryIndex(roots,pf,directories)
 $: currentDir=catalogue.folders.get(activeDir)
 $: backIndex=destination(previous,catalogue,p.groups,mode,root,prefix)
 $: forwardIndex=destination(upcoming,catalogue,p.groups,mode,root,prefix)
 $: checkedSet=new Set(checked)
 $: detailsEnabled=grid?gridDetails:showDetails
 $: a=selected&&detailsEnabled?pf.find(x=>x.id===selected):undefined
 $: moveReason=a?locked(a):''
 $: visibleIds=new Set(files.map(x=>x.id))
 $: edges=data.edges.filter(e=>visibleIds.has(e.a)&&visibleIds.has(e.b))
 $: relatedIds=a?related(a,edges):new Set()
 // Keep folder rows separate from the file IDs used for events, snapshots and bulk actions.
 $: children=currentDir?.children||[]
 $: scoped=activeDir?children.filter(n=>n.file).map(n=>n.file):pf.filter(x=>!mode||mode==='pin'&&x.pin||mode==='group'&&x.groups?.includes(group)||mode==='ref'&&x.source)
 $: list=scoped.filter(x=>(!year||new Date(x.mtime).getFullYear()===+year)&&(!type||ext(x.name)===type)&&(!tag||match(tag,x.tags))&&(!q||match(q,x.alias,x.name,x.tags,activeDir?'':x.rel,x.note)))
 $: folders=year||tag||type?[]:children.filter(n=>n.children&&(!q||match(q,n.name)))
 $: sortedFiles=sort?[...list].sort((x,y)=>(asc?1:-1)*(sort==='name'?x.name.localeCompare(y.name,'zh-CN',{numeric:true}):x[sort]-y[sort])):list
 $: sorted=folders.length?[...(sort==='name'&&!asc?[...folders].reverse():folders),...sortedFiles]:sortedFiles
 $: folderKeys=new Set(folders.map(n=>n.key))
 $: if(pickedFolder&&!folderKeys.has(pickedFolder))pickedFolder=''
 $: filtering=!!(year||tag||type||q)
 $: visibleChecked=checked.length?list.reduce((n,x)=>n+Number(checkedSet.has(x.id)),0):0
 $: if(master)setMixed(master,visibleChecked+markedDirs.length>0&&visibleChecked+markedDirs.length<sorted.length)
 function setMixed(el,mixed){el.indeterminate=mixed}
 $: years=[...new Set(pf.map(x=>new Date(x.mtime).getFullYear().toString()))].sort().reverse()
 $: types=[...new Set(pf.map(x=>ext(x.name)))].filter(Boolean).sort()
 $: h=data.settings.compact?42:54
 $: if(activeDir&&!currentDir)recoverDirectory(root,prefix,catalogue)
 $: if(mode==='group'&&!p.groups.includes(group))filter('','','',false)
 $: if(year&&!years.includes(year))year=''
 $: if(type&&!types.includes(type))type=''
 // Explicit dependency keeps the virtual rows in sync with scrollTop on filter changes.
 $: if(box){resetScroll(q,year,type,tag,mode,group,root,prefix,sort,asc,grid);offset=0}
 $: start=Math.max(0,Math.min(sorted.length-1,Math.floor(offset/h)-6))
 $: columns=Math.max(1,Math.floor((listWidth-14)/148))
 $: gridStart=Math.max(0,Math.floor((offset-12)/146)-2)*columns
 $: gridEnd=gridStart+columns*(Math.ceil(listHeight/146)+5)
 $: if(box)externalJump(jumpToken)
 $: if(inspector&&a)resetInspector(a.id)
 onDestroy(()=>{clearTimeout(typeTimer);clearTimeout(feedbackTimer);sequence++;cancelMove();clearTimeout(clearClick)})
 function locked(x){
  if(!x.root||x.source)return '请在原始资料所属项目移动'
  if(x.status)return '请先核对原件位置和状态'
  return ''
 }
 export let diskRows,diskAction
 function folderItem(r,path=''){
  const rel=path.replace(/\\$/,'')
  return {folder:true,root:rel?r.id:'',targetRoot:r.id,rel,p:r.p.replace(/\\$/,'')+'\\'+rel,name:base(rel||r.p)}
 }
 function targetFolder(r,path=''){return {...folderItem(r,path),root:r.id}}
 export function parentOf(x){
  const r=roots.find(r=>r.folder&&r.id===x.root)
  if(r)return targetFolder(r,x.rel.split(/[\\/]/).slice(0,-1).join('\\'))
 }
 function activeFolder(){
  const folders=roots.filter(r=>r.folder)
  const r=folders.find(r=>mode==='root'&&r.id===root)
  if(r)return targetFolder(r,prefix)
  if(folders.length===1)return targetFolder(folders[0])
 }
 let markedDirs=[],showFilters=false,cursorKey='',typeKeys='',typeTimer
 $: markedSet=new Set(markedDirs)
 $: totalPicked=checked.length+markedDirs.length
 $: selectedBytes=checked.length&&!markedDirs.length?list.reduce((bytes,x)=>bytes+(checkedSet.has(x.id)?x.size||0:0),0):0
 $: hasPicked=!!(totalPicked||single)
 $: picked=folders.find(n=>n.key===pickedFolder)
 $: single=picked?folderItem(picked.r,picked.path):selected?pf.find(x=>x.id===selected):undefined
 $: destinationDir=currentDir?targetFolder(currentDir.r,currentDir.path):roots.filter(r=>r.folder).length===1?targetFolder(roots.find(r=>r.folder)) : null
 $: if(markedDirs.length&&markedDirs.some(k=>!folderKeys.has(k)))markedDirs=markedDirs.filter(k=>folderKeys.has(k))
 export function clearSelection(){
  selected=pickedFolder=last=cursorKey='';checked=[];markedDirs=[]
 }
 function rowKey(file){return file.folder?file.root+':'+file.rel+'\\':file.id}
 function isMarked(file){return file.folder?markedSet.has(rowKey(file)):checkedSet.has(file.id)}
 function entry(x){return x.children?folderItem(x.r,x.path):x}
 function selection(){
  return sorted.filter(x=>x.children?markedSet.has(x.key):checkedSet.has(x.id)).map(entry)
 }
 function applyKeys(keys){
  const dirs=[],ids=[]
  for(const key of keys)(catalogue.folders.has(key)?dirs:ids).push(key)
  checked=ids;markedDirs=dirs
 }
 function baseKeys(){
  return totalPicked?[...checked,...markedDirs]:single?[rowKey(single)]:[]
 }
 function perform(op,item=null){
  if(op==='paste'){
   const dest=item?.folder?item:destinationDir||item&&parentOf(item)
   if(!dest)return notify('请选择要粘贴到的原始目录')
   return diskAction(op,dest)
  }
  if(!totalPicked&&!item&&!single)return notify('请先选择文件或文件夹')
  if(totalPicked&&(!item||isMarked(item))){
   if(hiddenSelection())return notify('请先取消隐藏项的勾选')
   const batch=selection()
   if(!batch.length||batch.length!==totalPicked)return notify('选中内容已变化，请重新选择')
   if(op==='rename'&&batch.length>1)return notify('请选择一个项目重命名')
   return diskAction(op,{...batch[0],batch})
  }
  return diskAction(op,item||single)
 }
 async function copyPaths(){
  if(hiddenSelection())return notify('请先取消隐藏项的勾选')
  const items=totalPicked?selection():single?[single]:[]
  if(!items.length||items.some(x=>!x.p||x.ver||x.status))return notify('请选择有原件路径的文件或文件夹')
  try{
   await navigator.clipboard.writeText(items.map(x=>x.p).join('\r\n'))
   report('已复制 '+items.length+' 条路径')
  }catch{notify('无法写入剪贴板，请重试')}
 }
 function multiMenu(e){
  menuAt(e,'已选择 '+totalPicked+' 项',[
   ['Scissors','剪切',()=>perform('cut'),false,'Ctrl+X'],
   ['Copy','复制',()=>perform('copy'),false,'Ctrl+C'],
   ['Link2','复制完整路径',copyPaths,false,'Ctrl+Shift+C'],
   ['Trash2','移到回收站',()=>perform('trash'),true,'Del'],null,
   ['X','取消选择',clearSelection,false,'Esc']
  ])
 }
 function makeHere(){
  if(!destinationDir)return notify('请先进入一个原始目录')
  newFolder(roots.find(r=>r.id===destinationDir.root),destinationDir.rel?destinationDir.rel+'\\':'')
 }
 export function fromProject(e){
  if(filesPane.contains(e.target)||e.target.closest('input,textarea,select,[contenteditable=true]'))return
  if(e.ctrlKey&&!e.altKey&&(e.key.toLowerCase()==='f'||e.shiftKey&&e.key.toLowerCase()==='n')||
     e.altKey&&['ArrowLeft','ArrowRight','p','P'].includes(e.key))explorerKey(e)
 }
 function explorerKey(e){
  // WebView can deliver the next key to the old focus before the dialog takes focus.
  if(filesPane?.closest('[inert]'))return
  if(e.isComposing||e.keyCode===229||e.metaKey||e.defaultPrevented)return
  if(e.ctrlKey&&!e.altKey&&e.key.toLowerCase()==='f'&&!isDragging()&&!e.target.closest('.inspector,.dirSearch')){
   e.preventDefault();e.stopPropagation();queryField.focus();queryField.select();return
  }
  if(!e.ctrlKey&&e.altKey&&e.key.toLowerCase()==='p'&&!isDragging()){
   e.preventDefault();e.stopPropagation();if(!e.repeat)toggleDetails();return
  }
  if(e.target===queryField&&(e.key==='ArrowDown'||e.key==='Enter')&&sorted.length){
   e.preventDefault();e.stopPropagation();if(!e.repeat)focusRow(0,{});return
  }
  if(e.target===queryField&&e.key==='Escape'){
   e.preventDefault();e.stopPropagation()
   if(q)q=''
   else box.focus({preventScroll:true})
   return
  }
  if(e.altKey&&!e.ctrlKey&&['ArrowLeft','ArrowRight'].includes(e.key)){
   const forward=e.key==='ArrowRight'
   if((forward?forwardIndex:backIndex)<0&&!isDragging()&&!e.repeat)return
   e.preventDefault();e.stopPropagation()
   if(!e.repeat)travel(forward)
   return
  }
  if(e.target.closest('input:not([type=checkbox]),textarea,select,[contenteditable=true],.inspector,.dirResize'))return
  if(isDragging())return
  if(e.ctrlKey&&e.shiftKey&&e.key.toLowerCase()==='n'){
   e.preventDefault();if(!e.repeat)makeHere();return
  }
  if(e.target.closest('.scopeBar'))return
  if(currentDir?.parent&&(e.altKey&&e.key==='ArrowUp'||e.key==='Backspace'&&!e.ctrlKey)){
   e.preventDefault();e.stopPropagation();if(!e.repeat)enterFolder(currentDir.parent);return
  }
  if(e.altKey)return
  if(e.ctrlKey&&e.shiftKey&&e.key.toLowerCase()==='c'&&e.target.closest('.filemain')){
   e.preventDefault();e.stopPropagation();if(!e.repeat)copyPaths();return
  }
  if(e.ctrlKey&&e.key.toLowerCase()==='i'&&e.target.closest('.filemain')){
   e.preventDefault();e.stopPropagation()
   if(!e.repeat){
    const keys=new Set(baseKeys())
    for(const x of sorted){
     const key=entryKey(x)
     if(!keys.delete(key))keys.add(key)
    }
    applyKeys(keys);selected=pickedFolder=''
   }
   return
  }
  if(e.ctrlKey&&e.key.toLowerCase()==='a'&&e.target.closest('.filemain')){
   e.preventDefault();e.stopPropagation();selectList(true);return
  }
  if(e.key==='Escape'&&(totalPicked||single)){e.preventDefault();clearSelection();box.focus();return}
  if(box.contains(e.target)&&!e.target.closest('input,button')){
   if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','PageUp','PageDown','Home','End'].includes(e.key)){
    e.preventDefault();e.stopPropagation();return stepRow(e)
   }
   if(e.key==='Enter'&&e.target===box){
    const x=sorted.find(x=>entryKey(x)===cursorKey)
    if(x) x.children?enterFolder(x):activate(x)
    return
   }
   if(!e.ctrlKey&&e.key.length===1&&e.key!==' '){
    e.preventDefault();clearTimeout(typeTimer)
    typeKeys+=e.key.toLowerCase();typeTimer=setTimeout(()=>typeKeys='',850)
    const i=sorted.findIndex(x=>entryKey(x)===cursorKey)
    const repeat=typeKeys.length>1&&[...typeKeys].every(c=>c===typeKeys[0])
    const term=repeat?typeKeys[0]:typeKeys
    for(let j=0;j<sorted.length;j++){
     const index=(Math.max(0,i+(term.length===1?1:0))+j)%sorted.length
     const item=sorted[index]
     if((item.alias||item.name).toLowerCase().startsWith(term))return focusRow(index,e)
    }
    return
   }
  }
  if(e.shiftKey)return
  const op=e.ctrlKey?({c:'copy',x:'cut',v:'paste'})[e.key.toLowerCase()]:e.key==='F2'?'rename':e.key==='Delete'?'trash':''
  if(!op)return
  e.preventDefault();e.stopPropagation()
  if(e.repeat)return
  // Ctrl+arrow moves the keyboard focus independently of the selection.
  // Disk actions on this list must use exactly the same targets as the toolbar.
  if(e.target.closest('.filemain')){
   if(op==='paste'){
    const target=totalPicked?null:single
    perform(op,target?.folder?target:target&&parentOf(target)||activeFolder())
   }else if(hasPicked)perform(op)
   return
  }
  const node=e.target.closest('[data-dir],[data-tree-file],[data-file]')
  const file=node&&pf.find(x=>x.id===(node.dataset.file||node.dataset.treeFile))
  const [rid,sub]=node?.dataset.dir?.split(':')||[]
  const r=roots.find(r=>r.id===rid)
  const item=op==='paste'?(r?targetFolder(r,sub):file&&parentOf(file)||activeFolder()):r?folderItem(r,sub):file
  perform(op,item)
 }
 export function hiddenSelection(){return checked.length-visibleChecked}
 function keepVisible(){checked=list.filter(x=>checkedSet.has(x.id)).map(x=>x.id);last=''}
 function actOnChecked(op){perform(op)}
 function addMenu(e){
  const dest=activeFolder()
  menuAt(e,'添加资料',[
   ['FolderPlus','关联本地目录或文件',binding],
   dest&&['Copy','复制文件到「'+base(dest.p)+'」',()=>importExternal(dest.root,dest.rel)],
   ['Link2','引用其他项目资料',reference]
  ])
 }
 function blankMenu(e){
  if(e.target.closest('[data-file],[data-dir]'))return
  const dest=activeFolder()
  if(dest)rootMenu(e,roots.find(r=>r.id===dest.root),dest.rel?dest.rel+'\\':'',true)
  else menuAt(e,'资料',[['RefreshCw','重新扫描项目',scan],['FolderPlus','关联更多资料',binding]])
 }
 export let watching=false
 let draggingOut=false
 export function isDragging(){return !!gesture||!!drag||draggingOut}
 let dropZone='',marquee=null,listDrop=false,feedback='',feedbackTimer
 export function report(text){
  clearTimeout(feedbackTimer)
  feedback=text
  feedbackTimer=setTimeout(()=>feedback='',2400)
 }
 function dropFolder(x,y,scroll=false,external=false,hover=false){
  if(hover)listDrop=false
  let el=document.elementFromPoint(x,y)
  if(!el||!filesPane.contains(el))return
  const inList=box.contains(el)
  if(inList&&scroll){
   const rect=box.getBoundingClientRect()
   const speed=edgeSpeed(y-rect.top,rect.height)
   if(speed){
    box.scrollBy(0,speed)
    el=document.elementFromPoint(x,y)
    if(!box.contains(el))return
   }
  }
  const row=el.closest('[data-dir]')
  if(row&&(inList||row.closest('.scopeBar')))return catalogue.folders.get(row.dataset.dir)
  if(el.closest('.dirViewport'))return treeView?.dropAt(x,y,scroll,external)
  if(!inList)return
  if(hover)listDrop=true
  if(currentDir)return currentDir
  // Aggregate views have no current directory, even with just one linked root.
  if(!external)return
  const folders=roots.filter(r=>r.folder)
  if(folders.length===1)return catalogue.folders.get(folders[0].id+':')
  if(folders.length>1)return {choose:true,key:'choose'}
 }
 export function outsideDrag(d){
  if(d.kind==='leave'){if(gesture?.external)cancelMove();return}
  const x=d.x/window.devicePixelRatio,y=d.y/window.devicePixelRatio
  if(d.kind==='drop'){
   const target=dropFolder(x,y,false,true)
   if(gesture?.external)cancelMove()
   if(target?.choose)return target
   if(target)return {root:target.r.id,prefix:target.path.replace(/\\$/,''),name:target.name}
   if(roots.some(x=>x.folder)&&filesPane?.contains(document.elementFromPoint(x,y)))return {blocked:'请拖到资料列表、路径栏或原始目录中的文件夹'}
   return
  }
  if(!roots.some(x=>x.folder))return
  if(d.kind==='enter'||!gesture?.external){
   cancelMove()
   gesture={external:true,hidden:hideTree,x,y,items:[]}
   ghostText=d.count?'从外部拖入 '+d.count+' 项':'从外部拖入'
   moving=true;frame=requestAnimationFrame(trackDrop)
  }
  gesture.x=x;gesture.y=y
  showGhost(x,y);trackTarget(false)
 }
 function showGhost(x,y){
  ghostX=Math.max(8,Math.min(innerWidth-271,x+18))
  ghostY=y>innerHeight-86?Math.max(8,y-80):y+17
 }
 export async function revealImport(root,prefix,id){
  clearSelection()
  const key=root+':'+(prefix?prefix+'\\':'')
  browse({id:root},key.slice(root.length+1))
  await tick()
  await treeView?.revealFolder(key)
  if(id&&list.some(x=>x.id===id))await reveal(id,true)
  else box?.focus({preventScroll:true})
 }
 function beginMove(e,file){
  if(e.button!==0||e.isPrimary===false||e.pointerType==='touch'||e.metaKey||drag||gesture||draggingOut||e.target.closest('input'))return
  if(!grid&&box.contains(e.target)&&!e.target.closest('.dragContent,.sourceText,.fileline > svg')){
   // Include the small gap between the icon and its name in the drag handle.
   const icon=e.currentTarget.querySelector(':scope > svg')?.getBoundingClientRect()
   const label=e.currentTarget.querySelector('.dragContent')?.getBoundingClientRect()
   if(!icon||!label||e.clientX<icon.left||e.clientX>=label.left)return startBox(e,true)
  }
  // Capture before the first move, even if a fast stroke crosses the window edge.
  if(e.isTrusted)(e.target.closest('button')||e.currentTarget).setPointerCapture(e.pointerId)
  gesture={pointer:e.pointerId,file,x:e.clientX,y:e.clientY,hidden:hideTree}
 }
 function startBox(e,fromRow=false){
  if(e.button||gesture||drag||draggingOut||e.pointerType==='touch'||!fromRow&&e.target.closest('[data-dir],[data-file],button,input'))return
  const rect=box.getBoundingClientRect()
  if(e.clientX>=rect.left+box.clientWidth)return
  // Keep a stationary click or double click on its original row.
  if(!fromRow){e.preventDefault();box.focus({preventScroll:true})}
  if(e.isTrusted)e.currentTarget.setPointerCapture(e.pointerId)
  gesture={pointer:e.pointerId,rubber:true,fromRow,x:e.clientX,y:e.clientY,hidden:hideTree,
    sx:e.clientX-rect.left,sy:e.clientY-rect.top+box.scrollTop,
    initial:{checked,markedDirs},toggle:e.ctrlKey,base:e.ctrlKey||e.shiftKey?baseKeys():[]}
 }
 function gridLayout(){
  if(!grid)return {rowHeight:h,columns:1,count:sorted.length}
  const width=(listWidth-14)/columns
  return {cellWidth:width,rowHeight:146,columns,gap:10,inset:12,count:sorted.length}
 }
 function drawBox(scroll){
  const g=gesture,rect=box.getBoundingClientRect()
  if(scroll){
   const speed=edgeSpeed(g.y-rect.top,rect.height)
   if(speed)box.scrollBy(0,speed)
  }
  const x=Math.max(0,Math.min(box.clientWidth,g.x-rect.left))
  const y=Math.max(0,Math.min(rect.height,g.y-rect.top))+box.scrollTop
  const area={left:Math.min(g.sx,x),right:Math.max(g.sx,x),top:Math.min(g.sy,y),bottom:Math.max(g.sy,y)}
  const key=[x,y,box.scrollTop,columns].join(':')
  if(key===g.drawn)return
  g.drawn=key
  const hits=boxIndices(area,gridLayout())
  const set=new Set(g.base)
  for(const i of hits){
   const id=entryKey(sorted[i])
   if(g.toggle&&set.has(id))set.delete(id);else set.add(id)
  }
  applyKeys(set)
  marquee={...area}
 }
 function changeMods(e){
  if(!gesture||gesture.external||gesture.rubber)return
  gesture.ctrl=e.ctrlKey;gesture.shift=e.shiftKey;gesture.alt=e.altKey
  if(moving)trackTarget(false)
 }
 function startExport(e){
  const item=totalPicked?selection()[0]:single
  if(!item)return
  beginMove(e,item)
  if(gesture?.pointer===e.pointerId)gesture.exportOnly=true
 }
 function probeWindow(g){
  // Pointer capture keeps delivering client coordinates when an overlapping
  // window covers the list. Ask Windows only while the pointer is held.
  const core=window.__TAURI__?.core
  if(!core||g.reason||g.probing||performance.now()<(g.nextProbe||0))return
  g.probing=true;g.nextProbe=performance.now()+12
  core.invoke('drag_over_other_window').then(over=>{
   if(over&&g===gesture&&moving)dragOutside(g.pointer)
  }).catch(()=>{g.nextProbe=Infinity}).finally(()=>g.probing=false)
 }
 async function dragOutside(pointer){
  const {items,reason}=gesture
  cancelMove()
  if(filesPane.hasPointerCapture(pointer))filesPane.releasePointerCapture(pointer)
  if(reason)return notify(reason)
  draggingOut=true
  try{
   const copied=await call('dragOut',p.id,items.map(x=>x.p))
   if(copied)report('已拖出 '+items.length+' 项，原件已保留')
  }catch(error){notify(error.message)}
  finally{draggingOut=false}
 }
 function movePointer(e){
  if(!gesture||e.pointerId!==gesture.pointer)return
  if(!(e.buttons&1)||filesPane.closest('[inert]'))return cancelMove()
  const g=gesture
  if(!moving){
   if(Math.hypot(e.clientX-g.x,e.clientY-g.y)<5)return
   if(e.isTrusted)filesPane.setPointerCapture(e.pointerId)
   if(g.rubber)box.focus({preventScroll:true})
   else{
    const file=g.file,grouped=isMarked(file)
    g.items=grouped?selection():[file]
    g.reason=grouped&&hiddenSelection()?'请先取消隐藏项的勾选':
     g.items.length>500?'每次最多拖动 500 项':
     g.items.some(x=>locked(x)||x.ver||!x.p)?'请选择当前项目中可用的原件':''
    ghostText=g.items.length>1?'已选择 '+g.items.length+' 项':file.name
   }
   moving=true
   frame=requestAnimationFrame(trackDrop)
  }
  e.preventDefault()
  g.x=e.clientX;g.y=e.clientY
  if(g.rubber)return drawBox(false)
  if(!g.exportOnly)probeWindow(g)
  if(g.exportOnly||g.x<0||g.y<0||g.x>=innerWidth||g.y>=innerHeight)return dragOutside(g.pointer)
  showGhost(g.x,g.y);changeMods(e)
 }
 function trackDrop(){
  if(!gesture||!moving)return
  if(filesPane.closest('[inert]'))return cancelMove()
  if(gesture.rubber)drawBox(true)
  else{
   if(!gesture.external)probeWindow(gesture)
   trackTarget(true)
  }
  frame=requestAnimationFrame(trackDrop)
 }
 function trackTarget(scroll){
  const g=gesture
  const node=dropFolder(g.x,g.y,scroll,g.external,true)
  if(g.reason){targetName=node?g.reason:'';return}
  const key=[node?.key,g.ctrl,g.alt,g.shift].join('|')
  if(hoverKey===key)return
  hoverKey=key;clearTimeout(hoverTimer)
  const action=dropAction(g.items,node,g)
  dropKey=action.mode?node.key:''
  dropZone=action.mode||''
  if(dropKey&&node?.children?.length)hoverTimer=setTimeout(()=>treeView?.expandDrop(node.key),620)
  targetName=action.label
 }
 function cancelMove(commit=false){
  if(gesture?.rubber&&commit!==true){checked=gesture.initial.checked;markedDirs=gesture.initial.markedDirs}
  if(moving){
   cancelAnimationFrame(frame);clearTimeout(hoverTimer)
   moving=false;hoverKey=dropZone=dropKey=targetName=''
   blockClick=true;clearTimeout(clearClick)
   clearClick=setTimeout(()=>blockClick=false,0)
  }
  marquee=null;gesture=null
 }
 function finishMove(e){
  const g=gesture
  if(!g||e.pointerId!==g.pointer)return
  if(g.rubber){
   if(!moving&&!g.fromRow&&!g.base.length)clearSelection()
   if(moving){selected=pickedFolder='';cursorKey=last=checked.at(-1)||markedDirs.at(-1)||''}
   return cancelMove(true)
  }
  const dest=moving&&e.button===0&&!filesPane.closest('[inert]')&&dropFolder(e.clientX,e.clientY)
  if(!dest||g.reason)return cancelMove()
  const action=dropAction(g.items,dest,{ctrl:e.ctrlKey,shift:e.shiftKey,alt:e.altKey})
  const accepted=dropKey===dest.key
  cancelMove()
  if(!action.mode||!accepted)return
  const target=targetFolder(dest.r,dest.path)
  const copy=()=>importExternal(target.root,target.rel,g.items,true)
  const move=()=>g.items.some(x=>x.folder)?
   diskAction('move',{...g.items[0],batch:g.items},target):
   moveFiles(g.items.map(x=>x.id),target.root,target.rel)
  if(action.mode==='ask')return menuAt(e,'放到 '+dest.name,[
   ['Copy','复制到这里',copy],['Folder','移动到这里…',move],null,['X','取消',()=>{}]
  ])
  if(action.mode==='copy')return copy()
  move()
 }
 function cancelKey(e){
  if(gesture&&moving&&!gesture.rubber&&!gesture.external&&e.code==='Space'){
   e.preventDefault();e.stopImmediatePropagation();return dragOutside(gesture.pointer)
  }
  if(gesture&&e.key==='Escape'){
   e.preventDefault();e.stopImmediatePropagation();cancelMove()
  }else changeMods(e)
 }
 function adjustWidth(next){
  requestedWidth=preferredWidth=Math.min(maxWidth,Math.max(minWidth,next))
 }
 function resizeStart(e){
  if(e.button!==0)return
  e.currentTarget.setPointerCapture(e.pointerId)
  drag={id:e.pointerId,left:e.clientX,width:paneWidth}
 }
 function resizeKey(e){
  if(!['ArrowLeft','ArrowRight','Home','End','Enter'].includes(e.key)||e.altKey)return
  e.preventDefault()
  adjustWidth(e.key==='Home'?minWidth:e.key==='End'?maxWidth:e.key==='Enter'?238:paneWidth+(e.key==='ArrowLeft'?-12:12))
 }
 function resetInspector(){inspector.scrollTo(0,0)}
 function resetScroll(){
  box.scrollTo(0,0);last=''
  if(selected&&!list.some(x=>x.id===selected))selected=''
 }
 // Store values only. A refresh replaces catalogue nodes, and batch checks must never be revived.
 export function locationState(){
  return {mode,root,prefix,q,year,type,tag,selected,pickedFolder,grid,sort,asc,columns,hideTree,showDetails,gridDetails,top:box?.scrollTop||0}
 }
 function destination(stack,index,groups,m,r,s){
  return stack.findLastIndex(x=>{
   if(x.mode===m&&x.root===r&&x.prefix===s)return false
   if(x.mode==='root')return index.folders.has(x.root+':'+x.prefix)
   return x.mode!=='group'||groups.includes(x.root)
  })
 }
 function recoverDirectory(id,path,index){
  // A rescan or rename may have removed just the last path segment.
  while(path&&!index.folders.has(id+':'+path))path=path.slice(0,path.slice(0,-1).lastIndexOf('\\')+1)
  if(index.folders.has(id+':'+path))filter('root',id,path,false)
  else filter('','','',false)
 }
 function travel(forward){
  const i=forward?forwardIndex:backIndex
  if(i<0||isDragging())return
  const stack=forward?upcoming:previous,dest=stack[i]
  if(forward){previous=[...previous,locationState()];upcoming=stack.slice(0,i)}
  else{upcoming=[...upcoming,locationState()];previous=stack.slice(0,i)}
  return restoreView(dest)
 }
 // Global history owns cross-page jumps, including searches within this same project.
 export async function restoreLocation(state){
  if(!state||!box)return
  previous=[];upcoming=[]
  await restoreView(state)
 }
 async function restoreView(dest){
  if(dest.mode==='root')recoverDirectory(dest.root,dest.prefix,catalogue)
  else if(dest.mode==='group'&&!p.groups.includes(dest.root))filter('','','',false)
  else filter(dest.mode,dest.root,dest.prefix,false)
  const same=mode===dest.mode&&root===dest.root&&prefix===dest.prefix
  if(same){q=dest.q;year=dest.year;type=dest.type;tag=dest.tag}
  else resetFilters()
  sort=dest.sort;asc=dest.asc;grid=dest.grid
  hideTree=dest.hideTree??false;showDetails=dest.showDetails??true;gridDetails=dest.gridDetails??false
  clearSelection()
  const token=++sequence
  await tick()
  if(!box||token!==sequence)return
  if(same&&dest.selected&&list.some(x=>x.id===dest.selected))selected=last=cursorKey=dest.selected
  if(same&&dest.pickedFolder&&folders.some(n=>n.key===dest.pickedFolder))pickedFolder=last=cursorKey=dest.pickedFolder
  await tick()
  if(!box||token!==sequence)return
  await syncGrid()
  if(!box||token!==sequence)return
  const reflow=grid&&same&&cursorKey&&dest.columns!==columns
  const top=reflow?Math.floor(sorted.findIndex(x=>entryKey(x)===cursorKey)/columns)*146:dest.top
  box.scrollTo(0,same?top:0);offset=box.scrollTop
  box.focus({preventScroll:true})
  if(activeDir&&!selected)treeView?.revealFolder(activeDir)
  await tick()
  if(!box||token!==sequence)return
  const row=box.querySelector('.fileline.active,.thumb.active')
  if(row&&row.offsetHeight){
   const rect=row.getBoundingClientRect(),view=box.getBoundingClientRect()
   if(rect.bottom>view.top&&rect.top<view.bottom)row.focus({preventScroll:true})
  }
 }
 function sideButton(e){
  if(e.button!==3&&e.button!==4)return
  e.preventDefault();e.stopPropagation()
  if(e.type==='mouseup')travel(e.button===4)
 }
 function filter(m='',r='',s='',record=true){
  if(m!==mode||r!==root||s!==prefix){
   sequence++
   if(record){previous=[...previous.slice(-59),locationState()];upcoming=[]}
   clearSelection()
  }
  pickedFolder='';mode=m;root=r;prefix=s;group=r
 }
 function browse(r,path,record=true){
  filter('root',r.id,path,record)
  selected='';resetFilters()
 }
 export async function openDirectory(key){
  const node=catalogue.folders.get(key)
  if(!node)return notify('找不到该文件夹，请检查目录关联或重新扫描项目')
  hideTree=false
  // Opening from the canvas is a global jump. Alt+Left must lead back to the canvas.
  await enterFolder(node,false)
 }
 async function enterFolder(node,record=true){
  if(!node)return
  browse(node.r,node.path,record)
  await tick()
  if(activeDir!==node.key)return
  box?.focus({preventScroll:true})
  await treeView?.revealFolder(node.key)
 }
 export async function showNewFolder(id,prefix,name){
  const parent=catalogue.folders.get(id+':'+prefix)
  if(!parent)return
  await enterFolder(parent)
  const i=sorted.findIndex(n=>n.children&&n.name===name)
  if(i>=0)await focusRow(i,{})
 }
 // A details pane can change the column count before ResizeObserver runs.
 async function syncGrid(){
  if(grid&&box&&listWidth!==box.clientWidth){listWidth=box.clientWidth;await tick()}
 }
 async function toggleDetails(){
  if(grid)gridDetails=!gridDetails
  else showDetails=!showDetails
  await tick()
  if(!box)return
  if(grid&&selected)await reveal(selected,true)
  else box.focus({preventScroll:true})
 }
 function switchView(){
  const row=box.querySelector('.active')?.getBoundingClientRect(),view=box.getBoundingClientRect()
  const visible=row&&row.bottom>view.top&&row.top<view.bottom
  grid=!grid
  if(visible&&selected)tick().then(()=>reveal(selected))
 }
 function selectFolder(node){
  clearSelection();pickedFolder=cursorKey=last=node.key
 }
 function choose(x,focus=false){
  const parent=catalogue.leaves.get(x.id)?.parent
  if(parent)browse(parent.r,parent.path)
  else clearFilters()
  tick().then(()=>reveal(x.id,focus))
 }
 function treeMenu(e,x){fileMenu(e,x);choose(x)}
 function resetFilters(){q='';year='';type='';tag=''}
 function clearFilters(){filter();resetFilters()}
 async function externalJump(){
  if(!selected)return
  const id=selected,token=++sequence
  // Global navigation may arrive during a reactive update for a different
  // folder. Change scope after that update, then reveal in the rebuilt list.
  await tick()
  if(!box||token!==sequence||selected!==id)return
  previous=[];upcoming=[];markedDirs=[];showDetails=true
  filter('','','',false);resetFilters();hideTree=false
  const pending=sequence
  await tick()
  if(box&&sequence===pending)await reveal(id)
 }
 async function reveal(id,focus=false){
  if(!list.some(x=>x.id===id))clearFilters()
  const token=++sequence
  pickedFolder='';selected=id
  await tick()
  await syncGrid()
  if(token!==sequence||!box||id!==selected)return
  const i=sorted.findIndex(x=>x.id===id)
  if(i<0){selected='';return}
  if(token!==sequence||!box||id!==selected)return
  {
   const height=grid?146:h
   const top=grid?Math.floor(i/columns)*height+12:i*h
   if(top<box.scrollTop||top+height>box.scrollTop+box.clientHeight){
    box.scrollTo(0,Math.max(0,top-(box.clientHeight-height)/2))
    offset=box.scrollTop
    await tick()
   }
  }
  if(token!==sequence||!box||id!==selected)return
  const row=box.querySelector('[data-file="'+CSS.escape(id)+'"]')
  cursorKey=id
  if(focus)row?.focus({preventScroll:true})
  last=id
 }
 function syncDetails(){
  if(pickedFolder&&!markedDirs.includes(pickedFolder))pickedFolder=''
  if(!selected||checked.includes(selected))return
  // Retain an open preview only for a file still marked and in view.
  const remaining=new Set(checked)
  selected=list.find(x=>remaining.has(x.id))?.id||''
 }
 function toggle(id){
  checked=checkedSet.has(id)?checked.filter(x=>x!==id):[...checked,id]
  syncDetails()
  cursorKey=last=id
 }
 function toggleFolder(key){
  markedDirs=markedSet.has(key)?markedDirs.filter(k=>k!==key):[...markedDirs,key]
  syncDetails()
  cursorKey=last=key
 }
 function selectList(on){
  const next=new Set(checked)
  for(const x of list)if(on)next.add(x.id);else next.delete(x.id)
  checked=[...next];markedDirs=on?folders.map(n=>n.key):[]
  if(!on)selected=pickedFolder=''
 }
 function click(e,x){
  const key=entryKey(x)
  cursorKey=key
  if(e.shiftKey||e.ctrlKey){
   const keys=selectionKeys(sorted,last||selected||pickedFolder,x,baseKeys(),e.shiftKey,e.ctrlKey)
   applyKeys(keys)
   syncDetails()
   if(!e.shiftKey||!last)last=key
   return
  }
  checked=[];markedDirs=[];last=key
  if(x.children){pickedFolder=key;selected=''}
  else{pickedFolder='';selected=x.id}
 }
 function fileMenu(e,x){
  e.preventDefault();e.stopPropagation()
  if(isMarked(x)&&totalPicked>1)return multiMenu(e)
  clearSelection();cursorKey=last=x.id;selected=x.id;contextMenu(e,x)
 }
 function folderMenu(e,n){
  if(markedSet.has(n.key)&&totalPicked>1)return multiMenu(e)
  selectFolder(n);rootMenu(e,n.r,n.path)
 }
 function canOpen(x){
  const name=x.ver?versions.find(v=>v.id===x.ver)?.items.find(i=>i.id===x.id)?.name:x.name
  return /\.(pdf|txt|png|jpe?g|webp|docx?|pptx?|xlsx?|csv|dwg|dxf|step|stp|sldprt|sldasm|slx|ame|mat)$/i.test(name)
 }
 function activate(x){
  if(canOpen(x))return openFile(x)
  inspect(x)
 }
 function fileKey(e,x){
  if(e.isComposing||e.keyCode===229||e.target!==e.currentTarget)return
  if(e.key==='Enter'){
   e.preventDefault()
   if(e.repeat)return
   if(box.contains(e.target)&&totalPicked&&!checkedSet.has(x.id))click({},x)
   else selected=x.id
   activate(x)
  }
  if(e.code==='Space'){
   e.preventDefault()
   if(e.repeat)return
   if(e.ctrlKey&&box.contains(e.target))click(e,x)
   else if(e.ctrlKey)toggle(x.id)
   else inspect(x)
  }
 }
 function folderKey(e,n){
  if(e.isComposing||e.target!==e.currentTarget)return
  if(e.key==='Enter'){e.preventDefault();if(!e.repeat)enterFolder(n)}
  else if(e.code==='Space'){e.preventDefault();click(e,n)}
 }
 function stepRow(e){
  if(!sorted.length)return
  const {columns,rowHeight}=gridLayout()
  const page=columns*Math.max(1,Math.floor(box.clientHeight/rowHeight)-1)
  const step={ArrowUp:-columns,ArrowDown:columns,ArrowLeft:-1,ArrowRight:1,PageUp:-page,PageDown:page}
  const key=e.target.dataset.file||e.target.dataset.dir||cursorKey||selected||pickedFolder
  const i=sorted.findIndex(x=>entryKey(x)===key)
  const next=e.key==='Home'?0:e.key==='End'?sorted.length-1:i<0?0:i+step[e.key]
  return focusRow(Math.min(sorted.length-1,Math.max(next,0)),e)
 }
 async function focusRow(i,e){
  const next=sorted[i]
  if(!next)return
  if(e.ctrlKey&&!e.shiftKey)cursorKey=entryKey(next)
  else click(e,next)
  await tick();await syncGrid()
  if(!box||sorted[i]!==next)return
  const {columns,rowHeight,inset=0}=gridLayout()
  const top=Math.floor(i/columns)*rowHeight+inset
  if(top<box.scrollTop||top+rowHeight>box.scrollTop+box.clientHeight){
   box.scrollTo(0,top<box.scrollTop?top:top+rowHeight-box.clientHeight)
   offset=box.scrollTop
  }
  await tick()
  const row=box?.querySelector(next.children?'[data-dir="'+CSS.escape(next.key)+'"]':'[data-file="'+CSS.escape(next.id)+'"]')
  row?.focus({preventScroll:true})
 }
 function rootMenu(e,r,sub='',blank=false){
  e.preventDefault();e.stopPropagation()
  const target=r.folder?null:files.find(x=>x.pid===p.id&&x.root===r.id)
  const rows=[
   [r.folder?'FolderOpen':'File',r.folder?'查看目录资料':'查看文件',async()=>{
    if(target?.hidden)return notify('该引用已移除，可在关联资料窗口中恢复。')
    if(r.folder)return enterFolder(catalogue.folders.get(r.id+':'+sub))
    clearFilters()
    if(target){await tick();reveal(target.id)}
   }],
   r.folder&&['FolderOpen','在文件夹中定位',()=>call('showFolder',p.id,r.id,sub)],
   activeDir&&['X','取消目录筛选',()=>filter()],
   ...(blank?[['ClipboardPaste','粘贴',()=>diskAction('paste',targetFolder(r,sub)),false,'Ctrl+V']]:r.folder?diskRows(folderItem(r,sub),targetFolder(r,sub)):[]),null,
   r.folder&&['Download','导入外部文件…',()=>importExternal(r.id,sub.replace(/\\$/,''))],
   r.folder&&['FolderPlus','新建子文件夹',()=>newFolder(r,sub)],
   r.folder&&['Network','生成目录画布',()=>mapFolder(r,sub)],null,
   ['RefreshCw','重新扫描项目',scan],
   ['FolderPlus','关联更多资料',binding]
  ]
  if(!sub&&(r.folder||target))rows.push(null,['MapPin','重新定位'+(r.folder?'目录':'文件'),()=>relocate(r,target)])
  if(!sub&&!blank)rows.push(['Link2Off','解除关联',()=>detachRoot(r)])
  menuAt(e,base(sub.replace(/\\$/,''))||base(r.p)||r.p,rows)
 }
 function groupMenu(e,g){
  e.preventDefault();e.stopPropagation()
  menuAt(e,g,[
   ['Layers','查看分组资料',()=>{filter('group',g);resetFilters()}],
   ['Pencil','重命名分组',async()=>{
    const active=mode==='group'&&group===g
    const name=await renameGroup(g)
    if(name&&active)filter('group',name)
   }],
   ['Plus','新建分组',()=>addGroup()],
   null,['Trash2','移除分组',()=>removeGroup(g),true]
  ])
 }
 function sortBy(s){asc=s!==sort||!asc;sort=s}
 function linkTo(id,owner){
 let target=pf.find(x=>x.id===id)||files.find(x=>x.id===id&&!x.hidden&&x.pid===owner)
 if(!target||!data.projects.some(pr=>pr.id===target.pid&&!pr.removed))return notify('目标引用已移除，可先在所属项目中恢复。')
 if(target.pid===p.id)reveal(id);else go(target.pid,1,id)
 }
 function related(a,edges){
 let all=new Set([a.id])
 for(let i=0;i<4;i++)for(let e of edges){if(all.has(e.a)||all.has(e.b)){all.add(e.a);all.add(e.b)}}
 return all
 }
 function removeEdge(e,target){
  if(e.pid!==p.id)return
  const first=e.a===a.id?a:target,second=e.a===a.id?target:a
  confirmBox('移除资料关系','移除「'+(first?.alias||first?.name||'资料')+'」'+e.type+'「'+(second?.alias||second?.name||'资料')+'」的关系？原件和其他项目建立的关系会保留。',()=>{
   if(e.pid===p.id)update(data,'edges',data.edges.filter(x=>x!==e))
  })
 }
</script>
<svelte:window onpointermove={movePointer} onpointerup={finishMove} onpointercancel={cancelMove} onblur={()=>{if(!gesture?.external)cancelMove()}} onkeydowncapture={cancelKey} onkeyup={changeMods}/>
<div class="files" class:hasDrop={!!dropZone} class:draggingItems={moving&&!marquee} onkeydowncapture={explorerKey} class:inspecting={!!a} bind:clientWidth={areaWidth} bind:this={filesPane} class:resizing={!!drag}
 onmousedowncapture={sideButton} onmouseupcapture={sideButton} onauxclickcapture={sideButton}
 onlostpointercapture={e=>{if(e.target===filesPane&&gesture?.pointer===e.pointerId&&!filesPane.hasPointerCapture(e.pointerId))cancelMove()}}
 onclickcapture={e=>{if(blockClick){e.stopPropagation();e.preventDefault()}}}>
<div class="folders" class:hiddenTree={hideTree} style:width={paneWidth+'px'}>
 <button class:active={!mode} onclick={()=>filter()}><Icon name="Files"/>全部资料<small>{pf.length}</small></button>
 <button class:active={mode==='pin'} onclick={()=>filter('pin')}><Icon name="Pin"/>已固定</button>
 <button class:active={mode==='ref'} onclick={()=>filter('ref')}><Icon name="Link2"/>跨项目引用</button>
 <DirectoryTree {catalogue} {folderItem} {watching} bind:this={treeView} {roots} {directories} {pf} {selected} {jumpToken} {activeDir} {binding} {rootMenu} fileMenu={treeMenu} {browse} {choose} {activate} {fileKey} {notify} {beginMove} {moving} {dropKey}/>
 <div class="caption groupTitle">
 <button class="quiet grow" aria-expanded={!hideGroups} onclick={()=>hideGroups=!hideGroups}>我的分组<Icon name={hideGroups?'ChevronRight':'ChevronDown'} size={13}/></button>
 <button title="新建分组" class="quiet" onclick={()=>{hideGroups=false;addGroup()}}><Icon name="Plus" size={16}/></button></div>
 {#if !hideGroups&&p.groups.length}
 <div class="groupList">
 {#each p.groups as g}<button class="quiet" title={g} class:active={mode==='group'&&g===group} onclick={()=>filter('group',g)} oncontextmenu={e=>groupMenu(e,g)}><Icon name="Layers" size={15}/><span class="ellipsis">{g}</span></button>{/each}
 </div>{/if}
 </div>
 {#if !hideTree}
 <div class="dirResize" role="separator" tabindex="0" aria-label="调整目录栏宽度" aria-orientation="vertical" aria-valuemin={minWidth} aria-valuemax={maxWidth} aria-valuenow={paneWidth}
  title="拖动调整目录栏宽度，双击恢复" style:left={paneWidth-4+'px'} onpointerdown={resizeStart} onkeydown={resizeKey}
  onpointermove={e=>{if(drag?.id===e.pointerId)adjustWidth(drag.width+e.clientX-drag.left)}}
  onlostpointercapture={()=>drag=null} ondblclick={()=>adjustWidth(238)}><Icon name="GripVertical" size={13}/></div>
 {/if}
 <div class="filemain">
 <ExplorerPath {catalogue} {currentDir} {mode} {group} {enterFolder} choose={x=>choose(x,true)} {clearFilters} notify={report} {dropKey}>
  <div class="row browseNav" role="group" aria-label="资料浏览历史">
   <button class="quiet" title="后退  Alt + ←" aria-label="资料后退" disabled={backIndex<0} onclick={()=>travel(false)}><Icon name="ArrowLeft" size={16}/></button>
   <button class="quiet" title="前进  Alt + →" aria-label="资料前进" disabled={forwardIndex<0} onclick={()=>travel(true)}><Icon name="ArrowRight" size={16}/></button>
  </div>
  <svelte:fragment slot="actions">
   {#if filtering&&sorted.length}
    <button class="quiet clearFilters" title="清除筛选条件" aria-label="清除筛选" onclick={resetFilters}>清除筛选</button>
   {/if}
  </svelte:fragment>
 </ExplorerPath>
 <div class="row tools">
  <button class="quiet dirPanel" title={hideTree?'显示目录栏':'隐藏目录栏'} aria-expanded={!hideTree} onclick={()=>hideTree=!hideTree}><Icon name="PanelLeft"/></button>
  <button class="addSource" onclick={addMenu} title="添加资料" aria-haspopup="menu"><Icon name="Plus"/><span>添加资料</span></button>
  <div class="row diskTools" role="group" aria-label="文件操作">
   <button class="quiet" title="新建文件夹  Ctrl + Shift + N" disabled={!destinationDir} onclick={makeHere}><Icon name="FolderPlus"/></button>
   <button class="quiet" title="剪切  Ctrl + X" disabled={!totalPicked&&!single} onclick={()=>perform('cut')}><Icon name="Scissors"/></button>
   <button class="quiet" title="复制  Ctrl + C" disabled={!totalPicked&&!single} onclick={()=>perform('copy')}><Icon name="Copy"/></button>
   <button class="quiet" title="粘贴到当前目录  Ctrl + V" disabled={!destinationDir} onclick={()=>perform('paste',destinationDir)}><Icon name="ClipboardPaste"/></button>
   <button class="quiet less" title="重命名原件  F2" disabled={totalPicked>1||!totalPicked&&!single} onclick={()=>perform('rename')}><Icon name="Pencil"/></button>
   <button class="quiet less trash" title="移到回收站  Delete" disabled={!totalPicked&&!single} onclick={()=>perform('trash')}><Icon name="Trash2"/></button>
  </div>
  <div class="grow findFile"><Icon name="Search" size={15}/><input placeholder="筛选文件名或备注" title="筛选文件名或备注  Ctrl + F" aria-keyshortcuts="Control+f" bind:this={queryField} bind:value={q}/>
   {#if q}<button class="quiet resetQuery" title="清除关键词" aria-label="清除关键词" onclick={()=>{q='';queryField.focus()}}><Icon name="X" size={14}/></button>{/if}
  </div>
  <button class="quiet" title="筛选条件" class:active={showFilters||year||tag||type} aria-expanded={showFilters} onclick={()=>showFilters=!showFilters}><Icon name="Filter" size={16}/></button>
  <button class="quiet" title="重新扫描" aria-keyshortcuts="F5" onclick={scan}><Icon name="RefreshCw" size={16}/></button>
  <button class="quiet" title="切换视图" aria-pressed={!!grid} onclick={switchView}><Icon name={grid?'List':'LayoutGrid'}/></button>
 </div>
 {#if showFilters}
  <div class="row filters">
   <select aria-label="年份" bind:value={year}><option value="">所有年份</option>{#each years as y}<option>{y}</option>{/each}</select>
   <select aria-label="类型" bind:value={type}><option value="">所有类型</option>{#each types as t}<option>{t}</option>{/each}</select>
   <input placeholder="标签" bind:value={tag} class="grow"/>
  </div>
 {/if}
 <div class="row fileHead"><input type="checkbox" bind:this={master} title="全选或取消当前列表中的文件及文件夹" disabled={!sorted.length} checked={!!sorted.length&&visibleChecked+markedDirs.length===sorted.length} onchange={e=>selectList(e.target.checked)}/>
 <button class="quiet grow" class:sortedBy={sort==='name'} onclick={()=>sortBy('name')}>{activeDir?'名称':'名称与来源'} {sort==='name'?(asc?'↑':'↓'):''}</button><button class="quiet datecol" class:sortedBy={sort==='mtime'} onclick={()=>sortBy('mtime')}>修改日期 {sort==='mtime'?(asc?'↑':'↓'):''}</button><button class="quiet bytes" class:sortedBy={sort==='size'} onclick={()=>sortBy('size')}>大小 {sort==='size'?(asc?'↑':'↓'):''}</button></div>
 <div class="filelist" class:dropHere={!!dropZone&&listDrop} onpointerdown={startBox} bind:clientWidth={listWidth} bind:clientHeight={listHeight} tabindex="0"  role="region" aria-label="文件列表" oncontextmenu={blankMenu} bind:this={box} onscroll={()=>offset=box.scrollTop}>
 {#if !sorted.length}
 <div class="empty"><Icon name="FolderOpen" size={30}/>
 {#if currentDir&&!filtering}此文件夹为空
 {:else if activeDir||mode||pf.length||filtering}没有符合条件的资料<button onclick={filtering?resetFilters:clearFilters}>{filtering?'清除筛选':'返回全部资料'}</button>
 {:else}{roots.some(r=>r.folder)?'拖入文件或文件夹，复制到项目':'拖入文件或文件夹，关联到项目'}<button onclick={binding}>关联资料</button>{/if}
 </div>
 {:else if grid}
 <div style:height={Math.ceil(sorted.length/columns)*146+14+'px'}>
 <div class="thumbs" style:grid-template-columns={'repeat('+columns+',minmax(0,1fr))'} style:transform={'translateY('+Math.floor(gridStart/columns)*146+'px)'}>{#each sorted.slice(gridStart,gridEnd) as x (x.key||x.id)}
 {#if x.children}{@render folderRow(x,true)}{:else}
 <div class="thumb" role="button" tabindex="0" data-file={x.id} class:active={selected===x.id&&!totalPicked} class:marked={checkedSet.has(x.id)} title={x.p} onpointerdown={e=>beginMove(e,x)} onclick={e=>click(e,x)} onkeydown={e=>fileKey(e,x)} ondblclick={()=>activate(x)} oncontextmenu={e=>fileMenu(e,x)}>{@render checkbox(x)}<Preview file={x} ver={x.ver} thumb/><span class="ellipsis">{x.alias||x.name}</span></div>{/if}
 {/each}</div></div>
 {:else}
 <div style:height={h*sorted.length+'px'}>
 <div style:transform={'translateY('+start*h+'px)'}>
 {#each sorted.slice(start,start+Math.ceil(listHeight/h)+13) as x (x.key||x.id)}
 {#if x.children}{@render folderRow(x,false)}{:else}
 <div role="button" tabindex="0" data-file={x.id} class="row fileline" class:active={selected===x.id&&!totalPicked} class:marked={checkedSet.has(x.id)} style:height={h+'px'} onpointerdown={e=>beginMove(e,x)} onclick={e=>click(e,x)} onkeydown={e=>fileKey(e,x)} ondblclick={()=>activate(x)} oncontextmenu={e=>fileMenu(e,x)}>
 {@render checkbox(x)}
 <FileIcon name={x.name} size={21}/><div class="grow"><div class="ellipsis dragContent" title={x.p}>{x.alias||x.name}</div>
 {#if !activeDir||x.alias&&x.alias!==x.name}
 <div class="small ellipsis sourceText" title={x.p}>{activeDir?x.name:sourceLabel(x,roots.find(r=>r.id===x.root),x.source&&data.projects.find(pr=>pr.id===x.source)?.name)}</div>
 {/if}</div>
 {#if x.pin}<Icon name="Pin" size={13}/>{/if}<small class="datecol">{fmt(x.mtime)}</small><small class="bytes">{size(x.size)}</small></div>{/if}
 {/each}</div></div>
 {/if}
 {#if marquee}
 <div class="selectionBox" style:left={marquee.left+'px'} style:top={marquee.top+'px'} style:width={marquee.right-marquee.left+'px'} style:height={marquee.bottom-marquee.top+'px'}></div>
 {/if}
 </div>
 {#if totalPicked&&!marquee}
 <div class="row batch wrap"><button class="quiet" title="清空所有勾选" onclick={clearSelection}><Icon name="X"/>已选 {totalPicked}</button>
 {#if checked.length>visibleChecked}<button class="quiet accent" onclick={keepVisible} title="保留当前筛选结果中已勾选的文件">取消隐藏项的勾选 · {checked.length-visibleChecked}</button>{/if}
 {#if markedDirs.length}
 <button onclick={()=>perform('cut')}><Icon name="Scissors" size={15}/>剪切</button>
 <button onclick={()=>perform('copy')}><Icon name="Copy" size={15}/>复制</button>
 {:else}
 <select value="" onchange={e=>{let g=e.target.value;e.target.value='';if(g==='+')addGroup(checked);else if(g)info(checked,{addGroup:g})}}><option value="">加入分组</option><option value="+">＋ 新分组</option>{#each p.groups as g}<option>{g}</option>{/each}</select>
 <button onclick={()=>eventEdit(null,checked)}>关联事件</button><button onclick={()=>snap(null,checked)}>存快照</button>
 <button class="toBoard" onclick={()=>sendToBoard([...checked])}><Icon name="Network" size={15}/>加入画布</button>
 <button class="moveFiles" title="移动勾选的原件" onclick={()=>hiddenSelection()?notify('请先取消隐藏项的勾选'):moveFiles([...checked])}><Icon name="Folder" size={15}/>移动到…</button>
 {/if}
 <button class="trashChecked" title="将勾选的原件移到 Windows 回收站" onclick={()=>actOnChecked('trash')}><Icon name="Trash2" size={15}/>移到回收站</button>
 </div>{/if}
 <div class="row statusLine">
  <small class="countSummary ellipsis" aria-live="polite">{filtering?'匹配 ':''}{sorted.length} 项{totalPicked?'　已选 '+totalPicked+' 项':single&&!single.folder?'　'+size(single.size):''}{#if totalPicked&&visibleChecked===checked.length&&!markedDirs.length}<span class="weight">　{size(selectedBytes)}</span>{/if}</small>
  <div class="grow"></div>
  <small class="dragHint ellipsis" role="status" title={feedback}>{draggingOut?'正在交给 Windows…':moving?'':feedback}</small>
  {#if hasPicked}
   <button class="quiet exportGrip" title="按住这个按钮拖到 Windows 文件夹，原件会保留" aria-label="拖出原件" disabled={draggingOut} onpointerdown={startExport} onclick={()=>report('按住拖到目标文件夹，或按 Ctrl+C 复制')}><Icon name="ArrowUpRight" size={15}/>拖出</button>
  {/if}
  <button class="quiet" title="显示或隐藏资料详情" aria-pressed={detailsEnabled} aria-keyshortcuts="Alt+p" onclick={toggleDetails}><Icon name="PanelsTopLeft" size={15}/>详情</button>
 </div>
 </div>
 {#if a}
 <div class="inspector stack" bind:this={inspector} id={'item'+a.id} style:width={detailWidth+'px'}>
 <div class="row"><b>资料详情</b><div class="grow"></div><button class="quiet" title={a.pin?'取消固定':'固定'} class:accent={a.pin} onclick={()=>info([a.id],{pin:!a.pin})}><Icon name="Pin"/></button><button class="quiet" title="关闭资料详情" onclick={()=>selected=''}><Icon name="X"/></button></div>
 <div class="row"><FileIcon name={a.name} size={23}/><b class="path">{a.alias||a.name}</b></div>
 {#key a.id}<Preview file={a} ver={a.ver}/>{/key}
 <div class="row wrap"><button onclick={()=>inspect(a)}>放大预览</button>
 {#if canOpen(a)}<button onclick={()=>openFile(a)}><Icon name="ExternalLink"/>{a.ver?'打开副本':'打开'}</button>{/if}
 {#if !a.ver}<button title="定位原件" onclick={()=>openFile(a,'show',null)}><Icon name="FolderOpen"/></button>
 <button title="复制原件路径" onclick={()=>openFile(a,'path',null)}><Icon name="Copy"/></button>{/if}</div>
 <small class="path">{a.ver?a.rel:a.p}</small><small>{size(a.size)} · 修改于 {fmt(a.mtime,true)}</small>
 {#if a.source}<small>来自 {data.projects.find(x=>x.id===a.source)?.name} · {a.ver?'指定历史版本':'当前文件'}</small>{/if}
 <div class="row wrap metadata"><button onclick={()=>editFile(a)}>编辑信息</button><button onclick={()=>update(data,'public',data.public.includes(a.id)?data.public.filter(id=>id!==a.id):[...data.public,a.id])}>{data.public.includes(a.id)?'移出公共资料':'加入公共资料'}</button>
 <button class="toBoard" onclick={()=>sendToBoard([a.id])}><Icon name="Network" size={15}/>加入画布</button>
 <button class="moveFiles" title={moveReason||'移动原件'} disabled={!!moveReason} onclick={()=>moveFiles([a.id])}><Icon name="Folder" size={15}/>移动到…</button></div>
 {#if a.tags||a.note||a.groups?.length}<div class="path">{a.tags}　{a.groups?.join('、')}<p>{a.note}</p></div>{/if}
 <hr/><div class="row"><b>资料关系</b><div class="grow"></div><button class="quiet accent" onclick={()=>relate(a)}><Icon name="Plus"/>建立关系</button></div>
 {#each edges.filter(e=>[e.a,e.b].includes(a.id)) as e}
 {@const id=e.a===a.id?e.b:e.a}
 {@const target=files.find(x=>x.id===id&&x.pid===e.pid)||files.find(x=>x.id===id)}
 <div class="row"><button class="quiet grow ellipsis" title={target?.p} onclick={()=>linkTo(id,e.pid)}>{e.a===a.id?e.type:reverse[relations.indexOf(e.type)]} {e.note} · {target?.name||'已移除'}</button>
 {#if e.pid===p.id}<button class="quiet" title="移除关系" onclick={()=>removeEdge(e,target)}><Icon name="X" size={14}/></button>
 {:else}<small class="ellipsis owner" title="仅可在所属项目移除关系">{data.projects.find(x=>x.id===e.pid)?.name||'其他项目'}</small>{/if}</div>
 {:else}<small>还没有建立关系</small>{/each}
 {#each p.boards.filter(b=>b.nodes.some(n=>n.file===a.id)) as map}
 <button class="quiet accent ellipsis" title={'在画布定位 · '+map.name} onclick={()=>openBoard(map.id,map.nodes.find(n=>n.file===a.id).id)}><Icon name="Network" size={15}/>{map.name}</button>
 {/each}
 <b>关联事件与来源</b>
 {#each data.projects.filter(x=>!x.removed) as pr}
 {#if pr.id!==p.id&&files.some(x=>x.pid===pr.id&&x.id===a.id&&!x.hidden)}<button class="quiet accent" onclick={()=>go(pr.id,1,a.id)}>引用于 {pr.name}</button>{/if}
 {#each pr.events.filter(e=>!e.removed&&e.items.some(i=>relatedIds.has(i.id))) as ev}
 <button class="quiet ellipsis" onclick={()=>go(pr.id,3,ev.id)}>{ev.items.some(i=>i.id===a.id)?'':'间接 · '}{ev.title}　{ev.date}</button>
 {/each}{/each}
 {#each versions.filter(v=>v.items.some(i=>i.id===a.id)) as v}<button class="quiet accent" onclick={()=>inspect(a,v.id)}>{v.title} · {fmt(v.time)}</button>{/each}
 </div>
 {/if}
 {#if moving&&!marquee&&targetName}
 <div class="moveGhost" class:acceptDrop={!!dropKey} style:left={ghostX+'px'} style:top={ghostY+'px'}>
 <Icon name={dropKey?'FolderOpen':'Files'} size={20}/>
 <div class="grow"><div class="ellipsis">{ghostText}</div><div class="small ellipsis">{targetName}</div></div>
 </div>
 {/if}
</div>
{#snippet folderRow(n,tile)}
 {@const item=folderItem(n.r,n.path)}
 <div role="button" tabindex="0" class="folderEntry" class:thumb={tile} class:row={!tile} class:fileline={!tile} class:active={pickedFolder===n.key&&!totalPicked}
 class:dropTarget={dropKey===n.key} style:height={tile?null:h+'px'} title={tile?item.p:undefined} data-dir={n.key}
 onpointerdown={e=>beginMove(e,item)} onclick={e=>click(e,n)} class:marked={markedSet.has(n.key)} onkeydown={e=>folderKey(e,n)} ondblclick={()=>enterFolder(n)}
 oncontextmenu={e=>folderMenu(e,n)}>
 <input type="checkbox" aria-label={'勾选 '+n.name} checked={markedSet.has(n.key)} onclick={e=>e.stopPropagation()} ondblclick={e=>e.stopPropagation()} onchange={()=>toggleFolder(n.key)}/>
 <svg aria-hidden="true" width={tile?64:22} height={tile?58:20} viewBox="0 0 22 20">
 <path fill="var(--accent)" d="M1 4a2 2 0 0 1 2-2h5l2.6 2H18a2 2 0 0 1 2 2v9.4a2.6 2.6 0 0 1-2.6 2.6H3.6A2.6 2.6 0 0 1 1 15.4Z"/>
 <rect fill="var(--panel)" x="3" y="6" width="15" height="8" rx="1.1"/>
 <path class="flap" d="M1 8a1.2 1.2 0 0 1 1.2-1.2h16.6A1.2 1.2 0 0 1 20 8v7.4a2.6 2.6 0 0 1-2.6 2.6H3.6A2.6 2.6 0 0 1 1 15.4Z"/>
 </svg>
 {#if tile}<span class="ellipsis">{n.name}</span>{:else}<div class="grow"><div class="ellipsis dragContent" title={item.p}>{n.name}</div></div>{/if}
 {#if !tile}<small class="bytes">{n.children.length} 项</small>{/if}
 </div>
{/snippet}
{#snippet checkbox(x)}
 <input type="checkbox" aria-label={'勾选 '+(x.alias||x.name)} checked={checkedSet.has(x.id)} onclick={e=>e.stopPropagation()} ondblclick={e=>e.stopPropagation()} onkeydown={e=>{if(e.key==='Enter'){e.preventDefault();e.stopPropagation();if(!e.repeat)toggle(x.id)}}} onchange={()=>toggle(x.id)}/>
{/snippet}
<style>
.thumb{position:relative}.thumb input{position:absolute;left:8px;top:8px}.owner{max-width:38%}
.files{display:flex;flex:1;min-height:0;position:relative;background:var(--panel)}
.moveGhost{position:fixed;z-index:50;pointer-events:none;width:254px;padding:9px 12px;display:flex;align-items:center;gap:10px;font-size:13px;font-weight:500;border-radius:12px;background:var(--glass);backdrop-filter:blur(24px);border:1px solid var(--line);box-shadow:0 4px 24px #0e214327,0 1px 4px #0001}
.moveGhost.acceptDrop{border-color:var(--accent)}
.moveGhost.acceptDrop .small,.moveGhost :global(svg){color:var(--accent)}
.thumb :global(img){-webkit-user-drag:none}
.folders,.inspector{overflow:auto;flex-shrink:0}
.folders{display:flex;flex-direction:column;padding:12px 9px 10px;border-right:1px solid var(--rule);overflow-x:hidden}
.folders.hiddenTree{display:none}
.folders>button,.groupList>button{justify-content:flex-start;width:100%;background:none;border:none;font-size:13px;height:32px;padding:0 9px}
.folders small{margin-left:auto}
.groupTitle{flex-shrink:0;gap:0;border-top:1px solid var(--line);margin:8px 0 3px;padding:7px 0 0 9px}
.groupTitle button{padding:0;width:24px;height:24px;color:var(--muted)}
.groupTitle .grow{justify-content:flex-start;gap:5px}
.groupList{overflow:auto;overflow-x:hidden;max-height:30%;min-height:32px;overscroll-behavior:contain;margin-right:-6px;padding-right:6px}
.groupList button:hover{background:var(--soft)}
.dirResize{position:absolute;inset-block:0;width:8px;z-index:3;display:flex;align-items:center;justify-content:center;cursor:col-resize;touch-action:none;color:var(--muted)}
.dirResize::before{content:"";position:absolute;width:2px;inset-block:0;transition:background-color .15s}
.dirResize:hover::before,.dirResize:focus-visible::before,.resizing .dirResize::before{background:var(--accent)}
.dirResize :global(svg){background:var(--bg);border-radius:4px;position:relative;height:24px;opacity:.76}
.dirResize:hover :global(svg),.resizing .dirResize :global(svg){opacity:1;color:var(--accent)}
.inspector{padding:16px;border-left:1px solid var(--rule);background:var(--panel);animation:fade .18s}
.metadata{gap:6px;display:grid;grid-template-columns:1fr 1fr}
.metadata button{font-size:13px;padding:0 6px;min-width:max-content}
.toBoard{color:var(--accent);font-weight:500;gap:4px}
.metadata .toBoard{background:var(--sel)}
.filemain{display:flex;flex:1;flex-direction:column;min-width:0;container-type:inline-size}
.tools,.filters,.batch{padding:12px 16px 0}.filters{padding-bottom:12px}.filters input,.filters select{height:30px;font-size:12px}
.tools .dirPanel{padding:0 4px;color:var(--muted)}
 .folderEntry .flap{fill:color-mix(in srgb,var(--hue) 72%,white);stroke:color-mix(in srgb,var(--accent) 35%,transparent);stroke-width:.6}
 .folderEntry.dropTarget{box-shadow:inset 0 0 0 2px var(--accent);background:var(--sel)!important;border-radius:8px}
 .browseNav{flex:none;gap:0}
 .browseNav button{width:27px;height:28px;padding:0;color:var(--ink)}
 .browseNav button:enabled:hover{background:var(--sel);color:var(--accent)}
 .clearFilters{background:var(--sel);color:var(--accent);font-size:12px;height:26px;padding-inline:5px}
 .batch{background:var(--sel);padding:6px 12px;gap:6px}.batch>*{height:28px;font-size:12px;max-width:100%}
.batch select{max-width:40%;overflow:hidden;text-overflow:ellipsis}
.fileHead,.fileline{padding:0 16px;border-bottom:1px solid var(--rule);gap:10px}.fileHead{background:var(--bg);height:38px}.fileHead button{font-size:12px;color:var(--muted);padding:0;justify-content:start}
.datecol{width:90px}.bytes{width:66px;text-align:right}.fileHead .bytes{justify-content:end}
.fileline{cursor:default}
 .fileline :is(.dragContent,.sourceText){width:fit-content;max-width:calc(100% - min(12%,80px))}
 .fileline :is(.dragContent,.sourceText),.fileline > :global(svg){cursor:grab}
.files.draggingItems :global(*),.fileline :is(.dragContent,.sourceText):active,.fileline > :global(svg):active{cursor:grabbing}
 .fileline:hover,.thumb:hover{background:var(--bg)}
.filelist{overflow:auto;flex:1}.thumbs{display:grid;grid-template-columns:repeat(auto-fill,minmax(138px,1fr));gap:10px;padding:12px}.thumb{height:136px;display:flex;flex-direction:column;gap:12px;align-items:center;justify-content:center;border:1px solid var(--rule);border-radius:8px;cursor:pointer}.thumb span{max-width:95%;font-size:12px}
@container(max-width:550px){.datecol{display:none}}
@container(max-width:410px){.bytes{display:none}}
@media(max-width:1100px){.inspector{padding:12px}.inspector .row button{padding:0 7px}.folders{padding:10px 7px}}
@media(max-height:680px){.folders>button,.groupList>button{height:29px}.folders{padding-top:7px}.groupTitle{margin-top:5px;padding-top:4px}}
 @container(max-width:475px){.tools,.filters,.fileHead,.fileline{padding-left:9px;padding-right:9px;gap:5px}.tools button span{display:none}.filters select{max-width:92px;padding:0 5px}.filters input{width:60px}.fileline .grow{font-size:13px}}
 @container(max-width:365px){.tools button{padding:0 7px}.tools input{font-size:12px;padding:0 6px}.filters select{max-width:85px}.filters input{padding:0 5px}.batch{padding:6px 9px}.batch button{padding:0 6px}}
 .filemain .tools{gap:4px;padding:9px 14px 10px;flex:none}
 .filemain .tools button{height:30px;padding:0 8px;font-size:13px}
 .tools .diskTools{gap:0;padding-inline:6px;margin-inline:3px;border-inline:1px solid var(--line)}
 .filemain .tools .diskTools button{width:30px;padding:0}
 .tools .trash:enabled:hover,.batch .trashChecked:hover{color:var(--danger)}
 .tools .findFile{position:relative;max-width:360px;margin-left:auto}
 .findFile>:global(svg){pointer-events:none;position:absolute;top:8px;left:9px;color:var(--muted)}
 .filemain .tools .findFile input{width:100%;height:31px;font-size:13px;padding-left:30px}
 .filemain .tools .findFile .resetQuery{position:absolute;right:3px;top:3px;width:25px;height:25px;padding:0;color:var(--muted)}
 .filemain .tools .findFile:has(.resetQuery) input{padding-right:29px}
 .filters{padding-top:0}
 .filemain .fileHead button.sortedBy{color:var(--accent);font-weight:650}
 .filemain .fileHead button:hover{color:var(--ink)}
 .filemain .fileHead{padding-right:26px}
 .filemain .fileline .datecol,.filemain .fileline .bytes,.countSummary{font-variant-numeric:tabular-nums}
 .filemain .fileline .small{font-size:11.5px;color:var(--muted);line-height:1.45}
 .filemain .fileline :global(svg){flex-shrink:0}
 .filemain .tools .diskTools button:enabled:hover{background:var(--sel);color:var(--accent)}
 .filemain .tools .diskTools .trash:enabled:hover{color:var(--danger)}
 .filemain .filelist .thumb{border-radius:11px;background:var(--panel)}
 .filemain .filelist .thumb:hover{border-color:var(--accent);background:var(--hover)}
 .filemain .filelist .thumb.active{background:var(--sel);border-color:var(--accent)}
 .filemain .filelist .thumb:not(:hover,:focus-within,.marked) input{opacity:.44}
 .filemain .filelist :is(.fileline,.thumb):focus-visible{outline:2px solid var(--accent)}
 .countSummary{color:var(--muted);flex-shrink:0}
 .countSummary .weight{color:var(--accent);font-weight:500}
 @container(max-width:560px){.countSummary .weight{display:none}.countSummary{max-width:46%;flex-shrink:1}}
 .fileHead,.statusLine{flex:none}
 .filemain .fileline{padding-inline:18px}.filemain .fileHead{padding-left:18px}
 .filelist{position:relative;overflow-anchor:none;overscroll-behavior:contain;scrollbar-gutter:stable}
 .filelist.dropHere{box-shadow:inset 0 0 0 2px var(--accent);background:var(--sel)}
 .selectionBox{pointer-events:none;position:absolute;z-index:3;border:1px solid var(--accent);background:color-mix(in srgb,var(--accent) 13%,transparent);border-radius:3px}
 .filelist .marked{background:var(--sel)!important;color:var(--accent);box-shadow:inset 3px 0 var(--accent)}
 .filelist .thumb.marked{box-shadow:inset 0 0 0 1px var(--accent)}
 .filelist .thumb{min-width:0;overflow:hidden}
 .filelist :is(.fileline,.thumb){user-select:none}
 .filelist .thumb span.ellipsis{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;white-space:normal;overflow-wrap:anywhere;text-align:center;line-height:1.35}
 .filelist :is(.fileline,.thumb):focus-visible{outline-offset:-2px}
 .statusLine{border-top:1px solid var(--line);padding:3px 12px 3px 16px;min-height:33px}
 .statusLine button{height:25px;font-size:12px;gap:5px;color:var(--muted)}
 .statusLine button[aria-pressed=true]{color:var(--accent)}
 .statusLine .exportGrip{cursor:grab;user-select:none;color:var(--accent);background:var(--sel);font-weight:600;padding-inline:9px}
 .statusLine .exportGrip:active{cursor:grabbing}
 @container(max-width:365px){.statusLine{gap:2px}.statusLine button{padding-inline:4px}.statusLine small{font-size:11px}}
 .batch{max-height:30%;overflow:auto;flex:none}
 @container(max-width:730px){.tools .diskTools .less{display:none}.tools .addSource span{display:none}}
 @container(max-width:560px){.tools .diskTools{display:none}.statusLine .dragHint{max-width:36%}}
 @container(max-width:435px){.filemain .tools{padding:7px 8px;gap:1px}.filemain .tools>button.quiet{width:28px}.filemain .findFile input{font-size:12px}.statusLine{padding-inline:8px}}
</style>
