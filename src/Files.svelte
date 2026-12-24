<script module>
 let preferredWidth=238
</script>
<script>
 import {tick,onDestroy} from 'svelte'
 import Icon from './Icon.svelte'
 import FileIcon from './FileIcon.svelte'
 export let detachRoot,openBoard,mapFolder,newFolder,importExternal
 import {directoryIndex} from './directoryIndex.mjs'
 import DirectoryTree from './DirectoryTree.svelte'
 import Preview from './Preview.svelte'
 import {call,size,fmt,base,sourcePath,short,ext,match,reverse,relations} from './lib'
 export let p,roots,pf,files,data,versions,selected,checked,info,editFile,relate,reference,inspect,binding,scan,addGroup,renameGroup,openFile,contextMenu,eventEdit,snap,relocate,go,update,notify
 export let menuAt,confirmBox,removeGroup,jumpToken,sendToBoard,moveFiles
 export let directories={}
 let mode='',q='',year='',type='',tag='',group='',root='',prefix='',offset=0,box,grid=false,last='',limit=80,sort='',asc=true
 let sequence=0,inspector,master
 let areaWidth=1000,requestedWidth=preferredWidth,drag=null,hideTree=false,hideGroups=false
 let filesPane,treeView,gesture=null,moving=false,dropKey='',ghostX=0,ghostY=0,ghostText='',targetName=''
 let hoverKey='',hoverTimer,frame,blockClick=false,clearClick
 const minWidth=174
 $: detailWidth=areaWidth<920?276:areaWidth<1040?296:316
 $: maxWidth=Math.max(minWidth,Math.min(520,areaWidth-(a?detailWidth:0)-306))
 $: paneWidth=Math.max(minWidth,Math.min(requestedWidth,maxWidth))
 $: activeDir=mode==='root'?root+':'+prefix:''
 let pickedFolder='',crumbBar
 $: catalogue=directoryIndex(roots,pf,directories)
 $: currentDir=catalogue.folders.get(activeDir)
 $: crumbs=ancestors(currentDir)
 function ancestors(node){
  const path=[]
  for(let n=node;n;n=n.parent)path.unshift(n)
  return path
 }
 $: if(crumbBar&&activeDir)scrollPath(activeDir)
 async function scrollPath(key){
  await tick()
  if(crumbBar&&key===activeDir)crumbBar.scrollTo(crumbBar.scrollWidth,0)
 }
 $: checkedSet=new Set(checked)
 $: a=selected?pf.find(x=>x.id===selected):undefined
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
 $: if(pickedFolder&&!folders.some(n=>n.key===pickedFolder))pickedFolder=''
 $: filtering=!!(year||tag||type||q)
 $: visibleChecked=checked.length?list.reduce((n,x)=>n+Number(checkedSet.has(x.id)),0):0
 $: if(master)setMixed(master,visibleChecked>0&&visibleChecked<list.length)
 function setMixed(el,mixed){el.indeterminate=mixed}
 $: years=[...new Set(pf.map(x=>new Date(x.mtime).getFullYear().toString()))].sort().reverse()
 $: types=[...new Set(pf.map(x=>ext(x.name)))].filter(Boolean).sort()
 $: h=data.settings.compact?42:54
 $: start=Math.max(0,Math.min(sorted.length-1,Math.floor(offset/h)-6))
 $: if(mode==='root'&&!roots.some(r=>r.id===root))filter()
 $: if(mode==='group'&&!p.groups.includes(group))filter()
 $: if(year&&!years.includes(year))year=''
 $: if(type&&!types.includes(type))type=''
 $: if(activeDir&&prefix&&!currentDir)filter('root',root)
 $: if(box)resetScroll(q,year,type,tag,mode,group,root,prefix,sort,asc,grid)
 $: if(box)externalJump(jumpToken)
 $: if(inspector&&a)resetInspector(a.id)
 onDestroy(()=>{sequence++;cancelMove();clearTimeout(clearClick)})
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
 function explorerKey(e){
  if(e.isComposing||e.shiftKey||e.target.closest('input:not([type=checkbox]),textarea,select,[contenteditable=true],.inspector,.dirResize'))return
  if(currentDir?.parent&&(e.altKey&&e.key==='ArrowUp'||e.key==='Backspace'&&!e.ctrlKey)){
   e.preventDefault();e.stopPropagation();if(!e.repeat)enterFolder(currentDir.parent);return
  }
  if(e.altKey)return
  if(e.ctrlKey&&e.key.toLowerCase()==='a'&&e.target.closest('.filemain')){
   e.preventDefault();e.stopPropagation();checked=list.map(x=>x.id);return
  }
  if(e.key==='Escape'&&checked.length){e.preventDefault();checked=[];last='';return}
  const op=e.ctrlKey?({c:'copy',x:'cut',v:'paste'})[e.key.toLowerCase()]:e.key==='F2'?'rename':e.key==='Delete'?'trash':''
  if(!op)return
  const node=e.target.closest('[data-dir],[data-tree-file],[data-file]')
  const file=node&&pf.find(x=>x.id===(node.dataset.file||node.dataset.treeFile))
  const [rid,sub]=node?.dataset.dir?.split(':')||[]
  const r=roots.find(r=>r.id===rid)
  const item=op==='paste'?(r?targetFolder(r,sub):file&&parentOf(file)||activeFolder()):r?folderItem(r,sub):file||a
  e.preventDefault();e.stopPropagation()
  if(e.repeat)return
  if(checked.length&&e.target.closest('.filemain')&&['copy','cut','trash'].includes(op))return actOnChecked(op)
  if(!item)return notify('请先选择目标文件夹或文件')
  diskAction(op,item)
 }
 export function hiddenSelection(){return checked.length-visibleChecked}
 function keepVisible(){
  checked=list.filter(x=>checkedSet.has(x.id)).map(x=>x.id)
  last=''
 }
 function actOnChecked(op){
  if(hiddenSelection())return notify('部分勾选已被筛选隐藏，请先点击“取消隐藏项的勾选”')
  const first=pf.find(x=>checkedSet.has(x.id))
  if(first)diskAction(op,first)
 }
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
 function outsideTarget(x,y,scroll=false){
  const node=dropFolder(x,y,scroll,true)
  if(node)return node
  const el=document.elementFromPoint(x,y)
  if(!el?.closest('.dirViewport,.filelist,.scopeBar'))return
  if(el.closest('.dirRow'))return
  const folders=roots.filter(r=>r.folder)
  if(!folders.length)return
  const selected=mode==='root'&&folders.find(r=>r.id===root)
  const r=selected||folders.length===1&&folders[0]
  if(!r)return {choose:true,key:'choose'}
  const path=selected?prefix:''
  return {key:r.id+':'+path,r,path,name:path?base(path.slice(0,-1)):base(r.p),children:[]}
 }
 function dropFolder(x,y,scroll=false,external=false){
  const el=document.elementFromPoint(x,y)?.closest('[data-dir]')
  if(el&&box?.contains(el))return catalogue.folders.get(el.dataset.dir)
  return treeView?.dropAt(x,y,scroll,external)
 }
 export function outsideDrag(d){
  if(d.kind==='leave'){if(gesture?.external)cancelMove();return}
  const x=d.x/window.devicePixelRatio,y=d.y/window.devicePixelRatio
  if(d.kind==='drop'){
   const target=outsideTarget(x,y)
   if(gesture?.external)cancelMove()
   if(target?.choose)return target
   if(target)return {root:target.r.id,prefix:target.path.replace(/\\$/,''),name:target.name}
   return
  }
  if(!roots.some(x=>x.folder))return
  if(d.kind==='enter'||!gesture?.external){
   cancelMove();hideTree=false
   gesture={external:true,hidden:false,x,y}
   ghostText=d.count?'从外部拖入 '+d.count+' 项':'从外部拖入'
   targetName='放到文件夹复制 · 其他区域关联'
   moving=true;frame=requestAnimationFrame(trackDrop)
  }
  gesture.x=x;gesture.y=y
  ghostX=Math.max(8,Math.min(innerWidth-248,x+22))
  ghostY=y>innerHeight-88?y-80:y+26
  trackTarget(false)
 }
 export async function revealImport(root,prefix,id){
  hideTree=false;grid=false
  const key=root+':'+(prefix?prefix+'\\':'')
  browse({id:root},key.slice(root.length+1))
  await tick()
  await treeView?.revealFolder(key)
  if(id&&list.some(x=>x.id===id))await reveal(id)
 }
 function beginMove(e,file){
  if(e.button!==0||e.isPrimary===false||e.pointerType==='touch'||e.shiftKey||e.altKey||e.metaKey||drag||gesture||draggingOut||e.target.closest('input'))return
  gesture={pointer:e.pointerId,file,x:e.clientX,y:e.clientY,hidden:hideTree}
 }
 async function dragOutside(e){
  const {file,ids,reason}=gesture
  const originals=ids.length>1?pf.filter(x=>checkedSet.has(x.id)):[file]
  cancelMove()
  if(filesPane.hasPointerCapture(e.pointerId))filesPane.releasePointerCapture(e.pointerId)
  if(reason)return notify(reason)
  if(originals.length!==ids.length||originals.some(x=>locked(x)||!x.p||x.ver))return notify('请选择当前项目内可用的原件')
  draggingOut=true
  try{await call('dragOut',p.id,originals.map(x=>x.p))}
  catch(error){notify(error.message)}
  finally{draggingOut=false}
 }
 function movePointer(e){
  if(!gesture||e.pointerId!==gesture.pointer)return
  if(!(e.buttons&1)||filesPane.closest('[inert]'))return cancelMove()
  if(!moving){
   if(Math.hypot(e.clientX-gesture.x,e.clientY-gesture.y)<7)return
   filesPane.setPointerCapture(e.pointerId)
   const file=gesture.file,grouped=checkedSet.has(file.id)&&checked.length>1
   gesture.ids=grouped?[...checked]:[file.id]
   gesture.reason=grouped?(hiddenSelection()?'请先取消隐藏项的勾选':checked.length>500?'每次最多移动 500 份原件':''):locked(file)
   targetName=gesture.reason||'拖到目录移动 · 拖出窗口复制'
   const dir=x=>x.root+':'+x.rel.replaceAll('/','\\').replace(/[^\\]*$/,'')
   const origin=dir(file)
   gesture.origin=grouped&&pf.some(x=>checkedSet.has(x.id)&&dir(x)!==origin)?'':origin
   ghostText=grouped?'已勾选 '+checked.length+' 份资料':file.name
   moving=true
   if(!gesture.reason)hideTree=false
   frame=requestAnimationFrame(trackDrop)
  }
  e.preventDefault()
  gesture.x=e.clientX;gesture.y=e.clientY
  if(e.clientX<0||e.clientY<0||e.clientX>=innerWidth||e.clientY>=innerHeight)return dragOutside(e)
  ghostX=Math.min(innerWidth-232,e.clientX+16)
  ghostY=e.clientY>innerHeight-86?e.clientY-78:e.clientY+16
  trackTarget(false)
 }
 function trackDrop(){
  if(!moving)return
  if(filesPane.closest('[inert]'))return cancelMove()
  trackTarget(true)
  frame=requestAnimationFrame(trackDrop)
 }
 function trackTarget(scroll){
  if(gesture.reason)return
  const node=gesture.external?outsideTarget(gesture.x,gesture.y,scroll):dropFolder(gesture.x,gesture.y,scroll)
  const movingFolder=gesture.file?.folder&&gesture.file
  const invalid=movingFolder&&node?.r?.id===movingFolder.root&&node.path.toLowerCase().startsWith(movingFolder.rel.toLowerCase()+'\\')
  const key=invalid?'invalid':node?.key||''
  if(hoverKey===key)return
  hoverKey=key;clearTimeout(hoverTimer)
  if(node?.children?.length)hoverTimer=setTimeout(()=>treeView?.expandDrop(key),540)
  dropKey=invalid||key===gesture.origin?'':key
  if(invalid){targetName='不能移到自身或子目录';return}
  targetName=gesture.external?(node?.choose?'松开后选择项目文件夹':node?'复制到 '+node.name:'放到文件夹复制 · 其他区域关联'):node?dropKey?'移动到 '+node.name:'文件已在此目录':'拖到目录移动 · 拖出窗口复制'
 }
 function cancelMove(){
  if(moving){
   hideTree=gesture.hidden
   cancelAnimationFrame(frame);clearTimeout(hoverTimer)
   moving=false;hoverKey=dropKey=targetName=''
   blockClick=true;clearTimeout(clearClick)
   clearClick=setTimeout(()=>blockClick=false,0)
  }
  gesture=null
 }
 function finishMove(e){
  if(!gesture||e.pointerId!==gesture.pointer)return
  const dest=moving&&e.button===0&&!filesPane.closest('[inert]')&&dropFolder(e.clientX,e.clientY)
  const valid=dest&&dropKey===dest.key&&!e.ctrlKey
  const ids=gesture.ids,folder=gesture.file?.folder&&gesture.file
  cancelMove()
  if(dest&&e.ctrlKey)return notify('项目内复制可使用 Ctrl+C、Ctrl+V')
  if(valid&&folder)return diskAction('move',folder,targetFolder(dest.r,dest.path))
  if(valid)moveFiles(ids,dest.r.id,dest.path.replace(/\\$/,''))
 }
 function cancelKey(e){
  if(gesture&&e.key==='Escape'){
   e.preventDefault();e.stopImmediatePropagation();cancelMove()
  }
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
  box.scrollTo(0,0);offset=0;last='';limit=80
  if(selected&&!list.some(x=>x.id===selected))selected=''
 }
 function filter(m='',r='',s=''){
  if((mode==='root'||m==='root')&&(m!==mode||r!==root||s!==prefix)){checked=[];last='';selected=''}
  pickedFolder='';mode=m;root=r;prefix=s;group=r
 }
 function browse(r,path){
  selected='';q='';year='';type='';tag=''
  filter('root',r.id,path)
 }
 export async function openDirectory(key){
  const node=catalogue.folders.get(key)
  if(!node)return notify('找不到该文件夹，请检查目录关联或重新扫描项目')
  hideTree=false
  await enterFolder(node)
 }
 async function enterFolder(node){
  if(!node)return
  browse(node.r,node.path)
  await tick()
  if(activeDir!==node.key)return
  box?.focus({preventScroll:true})
  await treeView?.revealFolder(node.key)
 }
 function selectFolder(node){
  pickedFolder=node.key;selected='';last='';checked=[]
 }
 function choose(x){
  const parent=catalogue.leaves.get(x.id)?.parent
  if(parent)browse(parent.r,parent.path)
  else clearFilters()
  tick().then(()=>reveal(x.id))
 }
 function treeMenu(e,x){fileMenu(e,x);choose(x)}
 function clearFilters(){filter();q='';year='';type='';tag=''}
 function externalJump(){
  if(!selected)return
  const id=selected
  clearFilters();hideTree=false;reveal(id)
 }
 async function reveal(id,focus=false){
  const token=++sequence
  if(!list.some(x=>x.id===id))clearFilters()
  pickedFolder='';selected=id
  if(grid&&sorted.findIndex(x=>x.id===id)>=limit)grid=false
  await tick()
  if(token!==sequence||!box||id!==selected)return
  const i=sorted.findIndex(x=>x.id===id)
  if(i<0){selected='';return}
  if(grid&&i>=limit){grid=false;await tick()}
  if(token!==sequence||!box||id!==selected)return
  if(!grid){
   const top=i*h
   if(top<box.scrollTop||top+h>box.scrollTop+box.clientHeight){
    box.scrollTo(0,Math.max(0,top-(box.clientHeight-h)/2))
    offset=box.scrollTop
    await tick()
   }
  }
  if(token!==sequence||!box||id!==selected)return
  const row=box.querySelector('[data-file="'+CSS.escape(id)+'"]')
  if(grid)row?.scrollIntoView({block:'nearest'})
  if(focus)row?.focus({preventScroll:true})
  last=id
 }
 function toggle(id){checked=checkedSet.has(id)?checked.filter(x=>x!==id):[...checked,id];last=id}
 function selectList(on){
  let next=new Set(checked)
  for(let x of list)if(on)next.add(x.id);else next.delete(x.id)
  checked=[...next]
 }
 function click(e,x){
 pickedFolder=''
 if(e.shiftKey&&last){
  const anchor=sortedFiles.findIndex(a=>a.id===last),i=sortedFiles.indexOf(x)
  if(anchor>=0)checked=[...new Set([...checked,...sortedFiles.slice(Math.min(i,anchor),Math.max(i,anchor)+1).map(a=>a.id)])]
 }else{
  if(e.ctrlKey)toggle(x.id)
  last=x.id
 }
 selected=x.id
 }
 function fileMenu(e,x){
  e.preventDefault();e.stopPropagation()
  pickedFolder='';selected=x.id;last=x.id;contextMenu(e,x)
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
  if(e.key==='Enter'){e.preventDefault();selected=x.id;if(!e.repeat)activate(x)}
  if(e.code==='Space'){e.preventDefault();if(!e.repeat){selected=x.id;toggle(x.id)}}
  if(e.key==='F2'){e.preventDefault();selected=x.id;editFile(x)}
  stepRow(e,x)
 }
 function folderKey(e,n){
  if(e.isComposing)return
  if(e.key==='Enter'){e.preventDefault();if(!e.repeat)enterFolder(n)}
  else if(e.code==='Space'){e.preventDefault();selectFolder(n)}
  else stepRow(e,n)
 }
 async function stepRow(e,x){
  if(!['ArrowUp','ArrowDown'].includes(e.key))return
  e.preventDefault()
  const i=sorted.indexOf(x)+(e.key==='ArrowUp'?-1:1)
  const next=sorted[i]
  if(!next)return
  if(!next.children)return reveal(next.id,true)
  selectFolder(next)
  if(grid&&i>=limit)limit=i+1
  if(!grid&&(i*h<box.scrollTop||(i+1)*h>box.scrollTop+box.clientHeight))box.scrollTop=offset=Math.max(0,i*h-(box.clientHeight-h)/2)
  await tick()
  box?.querySelector('[data-dir="'+CSS.escape(next.key)+'"]')?.focus()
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
   ['Layers','查看分组资料',()=>{clearFilters();filter('group',g)}],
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
<svelte:window onpointermove={movePointer} onpointerup={finishMove} onpointercancel={cancelMove} onblur={()=>{if(!gesture?.external)cancelMove()}} onkeydowncapture={cancelKey}/>
<div class="files" onkeydowncapture={explorerKey} class:inspecting={!!a} bind:clientWidth={areaWidth} bind:this={filesPane} class:resizing={!!drag}
 onlostpointercapture={e=>{if(gesture?.pointer===e.pointerId)cancelMove()}}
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
 <div class="row tools"><button class="quiet dirPanel" title={hideTree?'显示目录栏':'隐藏目录栏'} aria-expanded={!hideTree} onclick={()=>hideTree=!hideTree}><Icon name="PanelLeft"/></button>
 <input class="grow" placeholder="筛选文件名或备注" bind:value={q}/>
 <button title="重新扫描" onclick={scan}><Icon name="RefreshCw"/></button>
 <button title="切换视图" aria-pressed={!!grid} onclick={()=>{grid=!grid;if(selected&&!grid)reveal(selected)}}><Icon name={grid?'List':'LayoutGrid'}/></button>
 <button onclick={addMenu} title="添加资料" aria-haspopup="menu"><Icon name="Plus"/><span>添加资料</span></button></div>
 <div class="row filters">
 <select bind:value={year}><option value="">所有年份</option>{#each years as y}<option>{y}</option>{/each}</select>
 <select bind:value={type}><option value="">所有类型</option>{#each types as t}<option>{t}</option>{/each}</select>
 <input placeholder="标签" bind:value={tag} class="grow"/><small>{activeDir?sorted.length+' 项':list.length+' 份'}</small></div>
 {#if mode}
 <div class="row scopeBar">
 {#if currentDir}
 <button class="quiet" title="上一级目录" disabled={!currentDir.parent} onclick={()=>enterFolder(currentDir.parent)}><Icon name="ArrowUp" size={15}/></button>
 <nav class="row scopeChip trail" aria-label="当前位置" bind:this={crumbBar}>
 {#each crumbs as n,i}
 {#if i}<Icon name="ChevronRight" size={13}/>{:else}<Icon name="FolderOpen" size={15}/>{/if}
 <button class="quiet" aria-current={n===currentDir?'location':undefined} title={n.r.p+(n.path?'\\'+n.path:'')} onclick={()=>enterFolder(n)}>{n.name}</button>
 {/each}
 </nav>
 <button class="quiet" title="返回全部资料" onclick={clearFilters}><Icon name="X" size={14}/></button>
 {:else}
 <button class="quiet scopeChip" title="取消分类筛选" onclick={()=>filter()}>
 <Icon name={mode==='group'?'Layers':mode==='pin'?'Pin':'Link2'} size={14}/>
 <span class="ellipsis" title={group}>{mode==='group'?group:mode==='pin'?'已固定':'跨项目引用'}</span>
 <Icon name="X" size={13}/></button>{/if}
 </div>
 {/if}
 {#if checked.length}
 <div class="row batch wrap"><button class="quiet" title="清空所有勾选" onclick={()=>{checked=[];last=''}}><Icon name="X"/>已选 {checked.length}</button>
 {#if checked.length>visibleChecked}<button class="quiet accent" onclick={keepVisible} title="保留当前筛选结果中已勾选的文件">取消隐藏项的勾选 · {checked.length-visibleChecked}</button>{/if}
 <select value="" onchange={e=>{let g=e.target.value;e.target.value='';if(g==='+')addGroup(checked);else if(g)info(checked,{addGroup:g})}}><option value="">加入分组</option><option value="+">＋ 新分组</option>{#each p.groups as g}<option>{g}</option>{/each}</select>
 <button onclick={()=>eventEdit(null,checked)}>关联事件</button><button onclick={()=>snap(null,checked)}>存快照</button>
 <button class="toBoard" onclick={()=>sendToBoard([...checked])}><Icon name="Network" size={15}/>加入画布</button>
 <button class="moveFiles" title="移动勾选的原件" onclick={()=>hiddenSelection()?notify('请先取消隐藏项的勾选'):moveFiles([...checked])}><Icon name="Folder" size={15}/>移动到…</button>
 <button class="trashChecked" title="将勾选的原件移到 Windows 回收站" onclick={()=>actOnChecked('trash')}><Icon name="Trash2" size={15}/>移到回收站</button>
 </div>{/if}
 <div class="row fileHead"><input type="checkbox" bind:this={master} title="全选或取消当前列表中的文件" disabled={!list.length} checked={!!list.length&&visibleChecked===list.length} onchange={e=>selectList(e.target.checked)}/>
 <button class="quiet grow" onclick={()=>sortBy('name')}>{activeDir?'名称':'名称与来源'} {sort==='name'?(asc?'↑':'↓'):''}</button><button class="quiet datecol" onclick={()=>sortBy('mtime')}>修改日期 {sort==='mtime'?(asc?'↑':'↓'):''}</button><button class="quiet bytes" onclick={()=>sortBy('size')}>大小 {sort==='size'?(asc?'↑':'↓'):''}</button></div>
 <div class="filelist" tabindex="0" role="region" aria-label="文件列表" oncontextmenu={blankMenu} bind:this={box} onscroll={()=>offset=box.scrollTop}>
 {#if !sorted.length}
 <div class="empty"><Icon name="FolderOpen" size={30}/>
 {#if currentDir&&!filtering}此文件夹为空
 {:else if activeDir||mode||pf.length||filtering}没有符合条件的资料<button onclick={()=>activeDir?browse(currentDir.r,currentDir.path):clearFilters()}>清除筛选</button>
 {:else}{roots.some(r=>r.folder)?'拖入文件或文件夹，复制到项目':'拖入文件或文件夹，关联到项目'}<button onclick={binding}>关联资料</button>{/if}
 </div>
 {:else if grid}
 <div class="thumbs">{#each sorted.slice(0,limit) as x (x.key||x.id)}
 {#if x.children}{@render folderRow(x,true)}{:else}
 <div class="thumb" role="button" tabindex="0" data-file={x.id} class:active={selected===x.id} title={x.p} onpointerdown={e=>beginMove(e,x)} onclick={e=>click(e,x)} onkeydown={e=>fileKey(e,x)} ondblclick={()=>activate(x)} oncontextmenu={e=>fileMenu(e,x)}>{@render checkbox(x)}<Preview file={x} ver={x.ver} thumb/><span class="ellipsis">{x.alias||x.name}</span></div>{/if}
 {/each}</div>{#if limit<sorted.length}<button onclick={()=>limit+=80}>更多缩略图</button>{/if}
 {:else}
 <div style:height={h*sorted.length+'px'}>
 <div style:transform={'translateY('+start*h+'px)'}>
 {#each sorted.slice(start,start+50) as x (x.key||x.id)}
 {#if x.children}{@render folderRow(x,false)}{:else}
 <div role="button" tabindex="0" data-file={x.id} class="row fileline" class:active={selected===x.id} style:height={h+'px'} title={x.p} onpointerdown={e=>beginMove(e,x)} onclick={e=>click(e,x)} onkeydown={e=>fileKey(e,x)} ondblclick={()=>activate(x)} oncontextmenu={e=>fileMenu(e,x)}>
 {@render checkbox(x)}
 <FileIcon name={x.name} size={21}/><div class="grow"><div class="ellipsis">{short(x.alias||x.name,36)}</div>{#if !activeDir}<div class="small ellipsis">{x.source?'引用 · ':''}{x.ver?'历史副本 · ':''}{sourcePath(roots.find(r=>r.id===x.root)?.p,x.rel)}</div>{/if}</div>
 {#if x.pin}<Icon name="Pin" size={13}/>{/if}<small class="datecol">{fmt(x.mtime)}</small><small class="bytes">{size(x.size)}</small></div>{/if}
 {/each}</div></div>
 {/if}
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
 {#if moving}
 <div class="moveGhost" class:acceptDrop={!!dropKey} style:left={ghostX+'px'} style:top={ghostY+'px'}>
 <Icon name={dropKey?'FolderOpen':'Files'} size={20}/>
 <div class="grow"><div class="ellipsis">{ghostText}</div><div class="small ellipsis">{targetName||'拖到左侧目录 · Esc 取消'}</div></div>
 </div>
 {/if}
</div>
{#snippet folderRow(n,tile)}
 {@const item=folderItem(n.r,n.path)}
 <div role="button" tabindex="0" class="folderEntry" class:thumb={tile} class:row={!tile} class:fileline={!tile} class:active={pickedFolder===n.key}
 class:dropTarget={dropKey===n.key} style:height={tile?null:h+'px'} title={item.p} data-dir={n.key}
 onpointerdown={e=>beginMove(e,item)} onclick={()=>selectFolder(n)} onkeydown={e=>folderKey(e,n)} ondblclick={()=>enterFolder(n)}
 oncontextmenu={e=>{selectFolder(n);rootMenu(e,n.r,n.path)}}>
 {#if !tile}<span class="folderSpacer"></span>{/if}
 <svg aria-hidden="true" width={tile?64:22} height={tile?58:20} viewBox="0 0 22 20">
 <path fill="var(--accent)" d="M1 4a2 2 0 0 1 2-2h5l2.6 2H18a2 2 0 0 1 2 2v9.4a2.6 2.6 0 0 1-2.6 2.6H3.6A2.6 2.6 0 0 1 1 15.4Z"/>
 <rect fill="var(--panel)" x="3" y="6" width="15" height="8" rx="1.1"/>
 <path class="flap" d="M1 8a1.2 1.2 0 0 1 1.2-1.2h16.6A1.2 1.2 0 0 1 20 8v7.4a2.6 2.6 0 0 1-2.6 2.6H3.6A2.6 2.6 0 0 1 1 15.4Z"/>
 </svg>
 <span class="ellipsis" class:grow={!tile}>{n.name}</span>
 {#if !tile}<small class="bytes">{n.children.length} 项</small>{/if}
 </div>
{/snippet}
{#snippet checkbox(x)}
 <input type="checkbox" aria-label={'勾选 '+(x.alias||x.name)} checked={checkedSet.has(x.id)} onclick={e=>e.stopPropagation()} ondblclick={e=>e.stopPropagation()} onkeydown={e=>{if(e.key==='Enter'){e.preventDefault();e.stopPropagation();if(!e.repeat)toggle(x.id)}}} onchange={()=>toggle(x.id)}/>
{/snippet}
<style>
.thumb{position:relative}.thumb input{position:absolute;left:8px;top:8px}.owner{max-width:38%}
.files{display:flex;flex:1;min-height:0;position:relative;background:var(--panel)}
.moveGhost{position:fixed;z-index:50;pointer-events:none;width:218px;padding:9px 12px;display:flex;align-items:center;gap:10px;font-size:13px;font-weight:500;border-radius:12px;background:var(--glass);backdrop-filter:blur(24px);border:1px solid var(--line);box-shadow:0 4px 24px #0e214327,0 1px 4px #0001}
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
.trail{min-width:0;overflow-x:auto;scrollbar-width:none;gap:1px;color:var(--accent);padding:0 3px 0 8px;background:var(--sel);border-radius:8px}
 .trail button{flex:none;max-width:240px;display:block;overflow:hidden;text-overflow:ellipsis}
 .trail button[aria-current]{font-weight:600}
 .trail button:hover{background:var(--panel)}
 .folderEntry .flap{fill:color-mix(in srgb,var(--hue) 72%,white);stroke:color-mix(in srgb,var(--accent) 35%,transparent);stroke-width:.6}
 .folderEntry.dropTarget{box-shadow:inset 0 0 0 2px var(--accent);background:var(--sel)!important;border-radius:8px}
 .folderSpacer{width:15px;flex:none}
 .scopeBar{padding:0 12px 8px;gap:4px}
.scopeBar button{height:26px;font-size:12px;color:var(--accent);padding:0 7px}
.scopeBar .scopeChip{flex-shrink:1;background:var(--sel)}
.scopeChip span{direction:rtl;text-align:left;unicode-bidi:plaintext}
.batch{background:var(--sel);padding:6px 12px;gap:6px}.batch>*{height:28px;font-size:12px;max-width:100%}
.batch select{max-width:40%;overflow:hidden;text-overflow:ellipsis}
.fileHead,.fileline{padding:0 16px;border-bottom:1px solid var(--rule);gap:10px}.fileHead{background:var(--bg);height:38px}.fileHead button{font-size:12px;color:var(--muted);padding:0;justify-content:start}
.datecol{width:90px}.bytes{width:66px;text-align:right}.fileHead .bytes{justify-content:end}
.fileline{cursor:pointer}.fileline:hover,.thumb:hover{background:var(--bg)}
.filelist{overflow:auto;flex:1}.thumbs{display:grid;grid-template-columns:repeat(auto-fill,minmax(138px,1fr));gap:10px;padding:12px}.thumb{height:136px;display:flex;flex-direction:column;gap:12px;align-items:center;justify-content:center;border:1px solid var(--rule);border-radius:8px;cursor:pointer}.thumb span{max-width:95%;font-size:12px}
@container(max-width:550px){.datecol{display:none}}
@container(max-width:410px){.bytes{display:none}}
@media(max-width:1100px){.inspector{padding:12px}.inspector .row button{padding:0 7px}.folders{padding:10px 7px}}
@media(max-height:680px){.folders>button,.groupList>button{height:29px}.folders{padding-top:7px}.groupTitle{margin-top:5px;padding-top:4px}}
 @container(max-width:475px){.tools,.filters,.fileHead,.fileline{padding-left:9px;padding-right:9px;gap:5px}.tools button span{display:none}.filters select{max-width:92px;padding:0 5px}.filters input{width:60px}.fileline .grow{font-size:13px}}
 @container(max-width:365px){.tools button{padding:0 7px}.tools input{font-size:12px;padding:0 6px}.filters select{max-width:85px}.filters input{padding:0 5px}.batch{padding:6px 9px}.batch button{padding:0 6px}}
</style>
