<script>
 import {columnBranch} from './mapDesign.mjs'
 import {boardReview} from './projectBrief.mjs'
 import {separateNodes} from './boardSeparate.mjs'
 import BoardReview from './BoardReview.svelte'
 import {slide} from './slide.mjs'
 import {available,missingOriginal} from './availability.mjs'
 import {copyNodes,pasteNodes,canPasteNodes,copiedFlowIds} from './boardClipboard.mjs'
 import {boardScreenshot} from './boardScreenshot.mjs'
 import {fitLabel} from './boardText.mjs'
 import StylePanel from './StylePanel.svelte'
 import Icon from './Icon.svelte'
 import DirectoryTree from './DirectoryTree.svelte'
 import {directoryIndex} from './directoryIndex.mjs'
 import FileIcon from './FileIcon.svelte'
 import {board,node,match,base,fmt,uid} from './lib'
 import {linePicker} from './boardSelection.mjs'
 import {edgePan,linkTip} from './boardAutoPan.mjs'
 import {minZoom,maxZoom,zoomAt,resizeAroundCenter,revealNode} from './boardViewport.mjs'
 import {planArrangement} from './boardArrange.mjs'
 import {branchColors,isPoint,sameEnd,resolveEnd,reconnectLine,snapLines,removeNodes,flowPaths,layoutFlow,route,bendAt,via,translateFreeEnds} from './boardFlow.mjs'
 import {incoming,hasBranch,setIncoming,branchView,wouldCycle} from './boardBranches.mjs'
 import {Diamond,RectangleHorizontal,MoveRight,
  AlignStartVertical,AlignCenterVertical,AlignEndVertical,AlignHorizontalSpaceBetween,
  AlignStartHorizontal,AlignCenterHorizontal,AlignEndHorizontal,AlignVerticalSpaceBetween} from '@lucide/svelte'
 import {onMount,tick} from 'svelte'
 export let p,pf,onlineFiles,roots,relocate,data,save,inspect,go,relate,reference,promptBox,notify,versions,openFile
 export let menuAt,confirmBox,detachRoot,goFolder
 export let boardRequest=null,directories={},watching=false,binding=()=>{}
 let dirView,activeDir='',lastIndex,skipClick=false
 let areaWidth=1200,preferred=0,resize=null
 $: maxPane=Math.min(520,Math.max(210,areaWidth-355))
 $: defaultPane=areaWidth<800?210:Math.min(326,Math.max(242,Math.round(areaWidth*.21)))
 $: pane=Math.min(maxPane,Math.max(200,preferred||defaultPane))
 function resizeStart(e){
  if(e.button!==0)return
  if(e.isTrusted)e.currentTarget.setPointerCapture(e.pointerId)
  resize={id:e.pointerId,x:e.clientX,w:pane}
 }
 function resizeKey(e){
  if(e.altKey||!['ArrowLeft','ArrowRight','Enter','Home','End'].includes(e.key))return
  e.preventDefault()
  preferred=e.key==='Enter'?0:e.key==='Home'?200:e.key==='End'?maxPane:Math.max(200,Math.min(maxPane,pane+(e.key==='ArrowLeft'?-16:16)))
 }
 function indexFor(roots,files,dirs){
  if(lastIndex?.roots!==roots||lastIndex.files!==files||lastIndex.dirs!==dirs)
   lastIndex={roots,files,dirs,tree:directoryIndex(roots,files,dirs)}
  return lastIndex.tree
 }
 $: catalogue=indexFor(roots,onlineFiles,directories)
 $: extras=onlineFiles.filter(a=>!catalogue.leaves.has(a.id))
 $: moreFiles=extras.filter(a=>match(query,a.name,a.alias,a.rel))
 $: moreEvents=activeEvents.filter(e=>match(query,e.title))
 const dirKey=n=>n.dir+':'+(n.prefix||'')
 const folderItem=(r,path)=>({dir:r.id,prefix:path,label:catalogue.folders.get(r.id+':'+path)?.name||base(r.p)})
 const browse=(r,path)=>activeDir=r.id+':'+path
 const addFolder=(item,pos=null)=>add(item.label,cur,{dir:item.dir,prefix:item.prefix},pos)
 function rootMenu(e,r,path){
  if(!r.folder)return menuAt(e,base(r.p),[['Link2Off','解除关联',()=>detachRoot(r)]])
  const item=folderItem(r,path)
  menuAt(e,item.label,[
   ['FolderPlus','加入画布',()=>addFolder(item)],
   ['Files','在资料页查看',()=>openNode(item)],
   ['FolderOpen','在目录树中展开',()=>dirView?.revealFolder(dirKey(item))],
   !path&&['Link2Off','解除关联',()=>detachRoot(r)]
  ])
 }
 function fileMenu(e,a){
  menuAt(e,a.alias||a.name,[
   ['Network','加入画布',()=>ref(a)],
   ['Eye','预览资料',()=>inspect(a)],
   ['Files','查看资料详情',()=>go(p.id,1,a.id)],
   p.roots.some(r=>!r.folder&&r.id===a.root)&&['Link2Off','解除关联',()=>detachRoot(p.roots.find(r=>r.id===a.root))]
  ])
 }
 export function selection(){
  const chosen=lineSelection()
  return {board_id:b?.id,node_id:selected,node_ids:multi.size?[...multi]:selected&&!edgeId&&!selectedAux?[selected]:[],
   flow_id:edgeId,flow_ids:flows.filter(f=>chosen.has(f.id)).map(f=>f.id),zoom:scale}
 }
 const kinds={start:'开始',step:'步骤',decision:'判断',end:'结束'}
 let seenRequest,mounted=false,relationView=false,viewWidth=0,viewHeight=0,overview=true
 let linkFrom='',targetId='',pointer=null,portDown=null,edgeId='',sizes=new Map()
 let multi=new Set(),pickedLines=new Set(),marquee=null
 $: grouped=multi.size>0||pickedLines.size>0
 $: groupText=[multi.size&&multi.size+' 个节点',pickedLines.size&&pickedLines.size+' 条线'].filter(Boolean).join(' · ')
 const lineSelection=()=>pickedLines.size?pickedLines:new Set(edgeId?[edgeId]:selectedAux?[selectedAux]:[])
 const endName=(id,names)=>names.get(id)||'自由端点'
 let lineDrag=null,selectedAux=''
 let grab=null,ghost=null,frame=0,moveEvent=null,panState=null,gesture=false,animTimer
 let index=0,selected='',stage,scale=1,ox=0,oy=0,drag,space=false,undo=[],redo=[],query='',find='',outline=false,lines=true,drawer=innerWidth>=1100,amount=80
 $: b=p.boards[index]||p.boards[0]
 let resizeDraft=null
 $: nodes=resizeDraft?b.nodes.map(n=>n.id===resizeDraft.id?resizeDraft:n):b.nodes
 $: root=nodes[0]
 $: cur=nodes.find(n=>n.id===selected)||root
 $: byId=new Map(pf.map(x=>[x.id,x]))
 $: eventById=new Map(p.events.map(x=>[x.id,x]))
 $: sources=new Map(p.roots.map(x=>[x.id,x]))
 $: activeEvents=p.events.filter(e=>!e.removed)
 $: labels=new Map(nodes.map(n=>[n.id,display(n,byId,eventById,sources)]))
 let findBox,lastHit='',boardNote='',noteTimer
 $: term=find.trim()
 $: hits=term?nodes.filter(n=>match(term,labels.get(n.id),sourceLabel(n,byId,eventById,sources))):[]
 $: hitIndex=lastHit?hits.findIndex(n=>n.id===lastHit):-1
 function findKey(e){
  if(e.isComposing||e.keyCode===229)return
  if(e.key==='Escape'){
   e.preventDefault();find=lastHit='';stageFocus();return
  }
  if(e.key!=='Enter')return
  e.preventDefault()
  if(!hits.length)return
  const next=hitIndex<0?(e.shiftKey?hits.length-1:0):(hitIndex+(e.shiftKey?-1:1)+hits.length)%hits.length
  lastHit=hits[next].id
  focus(hits[next],true)
 }
 function note(text=''){
  clearTimeout(noteTimer)
  boardNote=text
  if(text)noteTimer=setTimeout(()=>boardNote='',1800)
 }
 $: treeById=new Map(nodes.map(x=>[x.id,x]))
 $: ({parents,visible,branches}=branchView(nodes,treeById))
 $: flows=b.flows||[]
 $: paths=flowPaths(flows,visible,sizes,lineDrag?.bend?lineDrag:null)
 $: bends=lineDrag?.aux&&lineDrag.bend?{...b.bends,[lineDrag.id]:lineDrag.bend}:b.bends||{}
 $: reconnect=lineDrag?.end&&lineDrag.moved?lineDrag:null
 $: activeFlow=flows.find(f=>f.id===edgeId)
 $: treeTarget=selectedAux.startsWith('tree:')?branches.find(e=>e.key===selectedAux):null
 $: parallel=new Set(flows.filter(f=>!isPoint(f.from)&&!isPoint(f.to)).map(f=>pairKey(f.from,f.to)))
 const pairKey=(a,z)=>a<z?a+':'+z:z+':'+a

 let branchMode=false,styling=false,arranging=false,arrangePanel
 const arrangements=[
  ['x','start','左对齐',AlignStartVertical],['x','center','水平居中',AlignCenterVertical],
  ['x','end','右对齐',AlignEndVertical],['x','space','横向等距',AlignHorizontalSpaceBetween],
  ['y','start','顶端对齐',AlignStartHorizontal],['y','center','垂直居中',AlignCenterHorizontal],
  ['y','end','底端对齐',AlignEndHorizontal],['y','space','纵向等距',AlignVerticalSpaceBetween]
 ]
 function showArrangement(){
  if(multi.size<2||drag||lineDrag)return
  styling=false;arranging=true
  tick().then(()=>arrangePanel?.querySelector('button')?.focus({preventScroll:true}))
 }
 function arrange(axis,mode){
  if(drag||lineDrag)return
  const {warning,moves}=planArrangement(visible.filter(n=>multi.has(n.id)),sizes,axis,mode)
  if(warning)return notify(warning)
  if(!moves.length)return
  stash()
  for(const [n,value] of moves)n[axis]=value
  b.nodes=nodes;commit()
 }
 $: decor=activeFlow||treeTarget?.branch||(selectedAux?b.lineStyles?.[selectedAux]:cur)||{}
 function showStyle(){arranging=false;styling=!styling}
 function applyStyle(patch,keepFocus=false){
  stash()
  if(pickedLines.size&&!multi.size){
   b.flows=flows.map(f=>pickedLines.has(f.id)?{...f,...patch}:f)
   for(const n of nodes){
    const sources=incoming(n)
    if(sources.some(e=>pickedLines.has(e.key)))setIncoming(b,n,sources.map(e=>pickedLines.has(e.key)?{...e,branch:{...e.branch,...patch}}:e))
   }
   for(const key of pickedLines)if(key.startsWith('relation:'))b.lineStyles={...b.lineStyles,[key]:{...b.lineStyles?.[key],...patch}}
   b.nodes=nodes
  }else if(activeFlow)b.flows=flows.map(f=>f.id===edgeId?{...f,...patch}:f)
  else if(treeTarget){
   const n=treeTarget.n
   setIncoming(b,n,incoming(n).map(e=>e.key===selectedAux?{...e,branch:{...e.branch,...patch}}:e))
   b.nodes=nodes
  }else if(selectedAux){
   b.lineStyles={...b.lineStyles,[selectedAux]:{...b.lineStyles?.[selectedAux],...patch}}
  }else{
   for(const n of nodes)if(multi.size?multi.has(n.id):n===cur)Object.assign(n,patch)
   b.nodes=nodes
  }
  commit();if(!keepFocus)stageFocus()
 }
 const hex=c=>/^#[a-f0-9]{6}$/i.test(c)?c:''
 function ink(c){
  if(!hex(c))return ''
  const rgb=[1,3,5].map(i=>parseInt(c.slice(i,i+2),16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4)
  return rgb[0]*.2126+rgb[1]*.7152+rgb[2]*.0722>.18?'#10141c':'#fff'
 }
 const dash=(key,fallback='none')=>({solid:'none',dash:'9 5',dot:'1 5',dashdot:'10 4 1 4'})[key]||fallback
 function copySelected(cut=false,duplicate=false){
  const chosen=lineSelection()
  const ids=copyNodes(b,selection().node_ids,p.id,cut,chosen,sizes)
  const copied=copiedFlowIds()
  if(!ids.length&&!copied.length)return notify(cut?'请选择可剪切的节点或连线':'请选择节点或连线')
  if(cut){
   const cutIds=new Set(ids)
   const internal=nodes.filter(n=>cutIds.has(n.id)).flatMap(n=>incoming(n).filter(e=>cutIds.has(e.from)).map(e=>e.key))
   remove(new Set([...copied,...internal]),true)
  }
  else if(duplicate)return pasteSelected()
  note((cut?'已剪切 ':'已复制 ')+(ids.length+copied.length)+' 项')
  stageFocus()
 }
 function pasteSelected(pos=null){
  if(!canPasteNodes(p.id))return notify('请先在本项目的画布中复制节点')
  note();stash();clearLink()
  const pasted=[],ids=pasteNodes(b,p.id,uid,pos,pasted)
  const added=new Set(ids)
  const internal=b.nodes.filter(n=>added.has(n.id)).flatMap(n=>incoming(n).map(e=>e.key))
  b={...b};selectMany(added,new Set([...pasted,...internal]));commit();stageFocus()
  tick().then(()=>{
   if(!stage)return
   const picked=b.nodes.filter(n=>added.has(n.id))
   const outside=n=>ox+n.x*scale<40||ox+n.x*scale>stage.clientWidth-40||oy+n.y*scale<20||oy+n.y*scale>stage.clientHeight-75
   const newLines=new Set(pasted)
   if(paths.some(p=>newLines.has(p.f.id)&&(outside(p.from)||outside(p.to))))fit()
   else if(picked.some(outside))fit(picked)
  })
 }
 function clipRows(cut=true,pos=null){
  return [['Copy','复制',()=>copySelected(),false,'Ctrl+C'],
   cut&&['Scissors','剪切',()=>copySelected(true),false,'Ctrl+X'],
   canPasteNodes(p.id)&&['ClipboardPaste','粘贴',()=>pasteSelected(pos),false,'Ctrl+V']]
 }
 function disconnect(key,n=branches.find(e=>e.key===key)?.n){
  if(!n||n===root)return
  stash();clearLink()
  setIncoming(b,n,incoming(n).filter(e=>e.key!==key))
  b.nodes=nodes;selected=n.id;commit();stageFocus()
 }
 function attach(from,to){
  const n=treeById.get(to),parent=treeById.get(from)
  if(n===root)return notify('中心节点不能设为子主题')
  if(wouldCycle(treeById,from,to))return notify('无法将上级主题放进自己的分支')
  const sources=incoming(n)
  const connected=sources.some(e=>e.from===from)
  if(!connected||parent.fold){
   stash()
   if(!connected)setIncoming(b,n,[...sources,{from,branch:{}}])
   parent.fold=false;b.nodes=nodes;commit()
  }
  selectedAux=incoming(n).find(e=>e.from===from).key;selected=to;stageFocus()
 }
 $: preview=linkFrom&&pointer&&treeById.has(linkFrom)?route(treeById.get(linkFrom),treeById.get(targetId)||pointer,sizes):null
 $: relationships=data.edges.filter(e=>(!e.pid||e.pid===p.id)&&byId.has(e.a)&&byId.has(e.b))
 $: edges=lines?connections(relationships,visible):[]
 $: if(mounted&&boardRequest&&seenRequest!==boardRequest)jump(boardRequest)
 function reportSize(id,w,h){
  if(!w){sizes.delete(id);return}
  if(resizeDraft?.id===id&&drag?.mode==='resize')anchorResize(w,h)
  const previous=sizes.get(id)
  if(previous?.w===w&&previous?.h===h)return
  sizes.set(id,{w,h});sizes=sizes
 }
 async function jump(req){
 seenRequest=req
 // Let the current Svelte update finish before changing the board index.
 // Otherwise b and treeById may still describe the previously visible board.
 await tick()
 if(!stage||req!==boardRequest)return
 const i=p.boards.findIndex(x=>x.id===req.boardId)
 if(i<0)return
 // Searches and navigation are not edits. External edits, in contrast, can
 // replace the current board without going through this component's history.
 choose(i,req.resetHistory||i!==index||b.id!==req.boardId)
 await tick()
 if(!stage||req!==boardRequest||b.id!==req.boardId)return
 const n=treeById.get(req.nodeId)
 if(n)focus(n)
 }
 function connections(edges,visible){
 let m=new Map(),result=[],lanes=new Map()
 for(let x of visible)if(x.file){if(!m.has(x.file))m.set(x.file,[]);m.get(x.file).push(x)}
 for(let e of edges)if((!e.pid||e.pid===p.id)&&m.has(e.a)&&m.has(e.b))for(let a of m.get(e.a))for(let z of m.get(e.b)){
 const key=[a.id,z.id].sort().join(':')
 const lane=lanes.get(key)||0
 lanes.set(key,lane+1);result.push({a,z,e,lane,key:'relation:'+a.id+':'+z.id+':'+e.type})
 }
 return result
 }
 $: details=byId.get(cur.file)
 function sourceLabel(n,files,events,dirs){
 const a=files.get(n.file)
 return a?.alias||a?.name||events.get(n.event)?.title||(n.dir&&base(n.prefix?.replace(/\\$/,'')||dirs.get(n.dir)?.p))
 }
 function display(n,files,events,dirs){
 return n.follow&&sourceLabel(n,files,events,dirs)||n.label
 }
 function status(n,files,events,dirs,folders){
 if(n.file){
  const a=files.get(n.file)
  if(!a)return '引用已移除'
  return available(a)?(a.ver?'':a.status||''):'找不到原件'
 }
 if(n.event&&(!events.has(n.event)||events.get(n.event).removed))return '事件已移除'
 if(n.dir&&!dirs.has(n.dir))return '目录已移除'
 if(n.dir&&!folders.has(dirKey(n)))return '找不到目录'
 return ''
 }
 onMount(()=>{
 // An old custom title cannot reliably be distinguished from a renamed source.
 for(const map of [...p.boards,...(p.removedBoards||[])])for(const n of map.nodes){
 if(n.follow===undefined&&(n.file||n.event||n.dir)){
 const from=sourceLabel(n,byId,eventById,sources)
 if(from)n.follow=n.label===from
 }
 }
 selected=root.id;fit();mounted=true
 tick().then(()=>{if(stage&&!drag)fit()})
 const narrow=window.matchMedia('(max-width: 1099px)')
 function adapt(){drawer=!narrow.matches}
 narrow.addEventListener('change',adapt)
 const observer=new ResizeObserver(resizeView);observer.observe(stage)
 return ()=>{narrow.removeEventListener('change',adapt);observer.disconnect();abort();clearTimeout(animTimer);clearTimeout(noteTimer)}
 })

 export async function screenshot(q){
  await tick()
  return boardScreenshot(stage,b.id,q)
 }
 let inspection=null,showCaption=false
 $: selectedCaption=grouped||linkFrom||reconnect?'':activeFlow?.caption||treeTarget?.branch?.caption||(!edgeId&&!selectedAux&&selected?(cur.caption||(cur===root?b.intent:'')):'')
 $: if(!selectedCaption)showCaption=false
 export function reviewBoard(){
  const captions=[]
  for(const el of stage.querySelectorAll('[data-flow] .flow-label')){
   if(!el.textContent)continue
   const {x,y,width,height}=el.getBBox()
   if(width&&height)captions.push({id:el.parentElement.dataset.flow,caption:true,left:x-3,right:x+width+3,top:y-2,bottom:y+height+2})
  }
  return {board_id:b.id,measurement:'mounted',...boardReview(b,sizes,{captions,available:n=>!status(n,byId,eventById,sources,catalogue.folders)})}
 }
 function toggleReview(){
  if(inspection){inspection=null;stageFocus();return}
  if(!drag&&!lineDrag&&!linkFrom)inspection=reviewBoard()
 }
 function locateIssue(issue){
  inspection=null
  const {x,y,width,height}=issue.region
  const ids=new Set(issue.nodes?.filter(id=>visible.some(n=>n.id===id)))
  const wires=new Set(issue.ids.filter(id=>paths.some(l=>l.f.id===id)||branches.some(e=>e.key===id)))
  clearLink();selectMany(ids,wires);glide()
  overview=false
  scale=Math.max(minZoom,Math.min(1.35,(stage.clientWidth-32)/width,(stage.clientHeight-80)/height))
  ox=stage.clientWidth/2-(x+width/2)*scale
  oy=(stage.clientHeight-48)/2-(y+height/2)*scale
  stageFocus()
 }
 function separate(){
  if(drag||lineDrag||linkFrom)return 0
  const changes=separateNodes(visible,sizes)
  if(!changes.length)return 0
  stash()
  for(const {id,x,y} of changes)Object.assign(treeById.get(id),{x,y})
  b.nodes=nodes;commit();inspection=null
  tick().then(()=>{glide();fit()})
  stageFocus()
  return changes.length
 }
 function separateUI(){
  try{
   const total=separate()
   if(!total)notify('未移动节点，请检查重叠节点的锁定状态')
   else note('已错开 '+total+' 个节点 · Ctrl+Z 撤销')
  }catch(e){notify(e.message)}
 }
 function fitSelection(){
  const ids=new Set(selection().node_ids),wires=lineSelection()
  const picked=visible.filter(n=>ids.has(n.id))
  const pathsToFit=paths.filter(l=>wires.has(l.f.id))
  for(const e of branches)if(wires.has(e.key))picked.push(e.parent,e.n)
  for(const path of pathsToFit)picked.push(path.from,path.to,{x:path.x,y:path.y})
  if(!picked.length)return false
  glide();fit(picked);return true
 }
 export async function command(q){
  if(drag||lineDrag||grab||linkFrom)throw Error('请先结束当前拖动')
  if(q.node_ids||q.flow_ids){
   if(q.flow_ids?.some(id=>!paths.some(path=>path.f.id===id)))throw Error('请选择当前可见流程线')
   if(q.node_ids?.some(id=>!visible.some(n=>n.id===id)))throw Error('请选择当前可见节点')
   clearLink();selectMany(new Set(q.node_ids),new Set(q.flow_ids))
  }
  await tick()
  const ids=selection().node_ids
  if(['copy','cut','duplicate','delete'].includes(q.action)&&!ids.length&&!lineSelection().size)throw Error('请先选择节点或连线')
  if(['cut','delete'].includes(q.action)&&!lineSelection().size&&ids.every(id=>id===root.id))throw Error('不能移除中心节点')
  switch(q.action){
   case 'select_all':selectAll();break
   case 'copy':case 'cut':case 'duplicate':copySelected(q.action==='cut',q.action==='duplicate');break
   case 'paste':
    if(!canPasteNodes(p.id))throw Error('请先在本项目复制节点')
    pasteSelected(q);break
   case 'delete':remove();break
   case 'undo':case 'redo':revert(q.action==='redo');break
   case 'separate':return {...selection(),moved:separate()}
   case 'fit_selection':if(!fitSelection())throw Error('请先选择节点或连线');break
   case 'fit':fit();break
   case 'zoom':if(!q.zoom)throw Error('请指定 zoom');zoom(q.zoom/scale);break
  }
  await tick()
  return selection()
 }
 function snapshotBoard(){
  return structuredClone({nodes:b.nodes,flows:b.flows||[],bends:b.bends||{},lineStyles:b.lineStyles,ids:selection().node_ids,wires:[...lineSelection()]})
 }
 function stash(before=snapshotBoard()){undo=[...undo.slice(-39),before];redo=[]}
 function stageFocus(){tick().then(()=>stage?.focus({preventScroll:true}))}
 function commit(){if(p.boards[index]?.id!==b.id)return;p.boards[index]=b;save()}
 function revert(forward=false){
  forward=forward===true
  const stack=forward?redo:undo
  if(!stack.length||drag||lineDrag)return
  note()
  const prev=stack.at(-1),current=snapshotBoard()
  if(forward){undo=[...undo,current];redo=redo.slice(0,-1)}
  else{redo=[...redo,current];undo=undo.slice(0,-1)}
  clearLink()
  b.nodes=prev.nodes;b.flows=prev.flows;b.bends=prev.bends
  if(prev.lineStyles)b.lineStyles=prev.lineStyles;else delete b.lineStyles
  const existing=new Set(b.nodes.map(n=>n.id))
  selectMany(new Set(prev.ids.filter(id=>existing.has(id))),new Set(prev.wires))
  commit();stageFocus()
 }
 function choose(i,resetHistory=true){
 if(!p.boards[i])return
 if(drag)abort()
 if(resetHistory){undo=[];redo=[]}
 note();clearLink();index=i;selected=p.boards[i].nodes[0].id;find=lastHit='';gesture=false
 tick().then(fit);stageFocus()
 }
 function unique(name,except){
 if(p.boards.some(x=>x.id!==except&&x.name===name)){notify('已有同名画布，请换一个名称');return false}
 return true
 }
 function addBoard(){promptBox('新建专题图','',name=>{
 if(!unique(name))return
 p.boards=[...p.boards,board(name,name)];save();choose(p.boards.length-1)
 })}
 function renameBoard(){
 if(!index)return
 const id=b.id
 promptBox('重命名专题图',b.name,name=>{
 const i=p.boards.findIndex(x=>x.id===id)
 if(i<=0||!unique(name,id))return
 const map=p.boards[i]
 if(map.name===name)return stageFocus()
 if(map.nodes[0].label===map.name)map.nodes[0].label=name
 p.boards[i].name=name;undo=[];redo=[];save();stageFocus()
 })
 }
 function removeBoard(){
 if(!index)return
 const id=b.id
 confirmBox('移除专题图','移除“'+b.name+'”及其节点。可在画布菜单中恢复，原件和其他画布保持不变。',()=>{
 const i=p.boards.findIndex(x=>x.id===id)
 if(i<=0)return
 p.removedBoards=[p.boards[i],...(p.removedBoards||[])]
 p.boards=p.boards.filter(x=>x.id!==id)
 choose(Math.min(i,p.boards.length-1));save();note('可在画布菜单中恢复')
 })
 }
 function restoreBoard(id){
 const map=p.removedBoards?.find(x=>x.id===id)
 if(!map||p.boards.some(x=>x.id===id))return
 const old=map.name
 let name=old,num=1
 while(p.boards.some(x=>x.name===name))name=old+'（恢复 '+num+++'）'
 if(map.nodes[0].label===old)map.nodes[0].label=name
 map.name=name
 p.removedBoards=p.removedBoards.filter(x=>x.id!==id)
 p.boards=[...p.boards,map];save();choose(p.boards.length-1)
 if(name!==old)note('已恢复为“'+name+'”')
 }
 function add(label,parent=cur,extra={},pos=null){
 clearLink();stash();parent.fold=false
 let sign=parent===root?(nodes.filter(x=>x.parent===root.id).length%2?1:-1):parent.x>=0?1:-1
 let x=pos?.x??parent.x+sign*248,y=pos?.y??parent.y
 if(extra.kind&&!pos){x=cur.x+300;y=cur.y}
 while(!pos&&nodes.some(n=>Math.abs(n.x-x)<235&&Math.abs(n.y-y)<(n.kind||extra.kind?105:61)))y+=extra.kind?124:78
 let n=node(label,extra.kind||pos?'':parent.id,{follow:!!(extra.file||extra.event||extra.dir),...extra,x,y});b.nodes=[...nodes,n]
 if(pos&&snapLines(b,n,sizes,scale,new Set(paths.map(p=>p.f.id)))){
  b={...b}
 }else if(pos&&!extra.kind)n.parent=parent.id
 selected=n.id;commit();stageFocus()
 if(!pos)tick().then(()=>{
  if(!stage||selected!==n.id)return
  const next=revealNode({ox,oy,scale},n,sizes.get(n.id),stage.clientWidth,stage.clientHeight,stage.querySelector('.floating')?.offsetHeight||46)
  if(next.ox===ox&&next.oy===oy)return
  if(overview)return fit()
  glide()
  ox=next.ox;oy=next.oy
 })
 }
 function addShape(kind,pos=null){
 promptBox('添加'+kinds[kind],kinds[kind],name=>add(name,root,{kind},pos))
 }
 function clearLink(){
 showCaption=false;inspection=null;stopMotion()
 styling=false;arranging=false;branchMode=false
 multi=new Set();pickedLines=new Set()
 lineDrag=null;selectedAux='';linkFrom='';pointer=null;portDown=null;targetId='';edgeId=''
 }
 function beginLink(n,e,branch=false){
 if(e){e.stopPropagation();if(e.button!==0)return;e.preventDefault()}
 clearLink();gesture=false;selected=n.id;linkFrom=n.id;branchMode=branch;stageFocus()
 if(e){
  portDown={pid:e.pointerId,x:e.clientX,y:e.clientY}
  if(e.isTrusted&&e.buttons)stage.setPointerCapture(e.pointerId)
 }
 if(!e||e.pointerType==='mouse')watchBorder(e?.pointerId)
 }
 function finishLink(to){
 const from=linkFrom,branch=branchMode
 clearLink()
 if(!from||from===to||!treeById.has(from)||!treeById.has(to))return
 if(branch)return attach(from,to)
 let f=flows.find(item=>item.from===from&&item.to===to)
 if(!f){
 stash()
 f={id:uid(),from,to,label:treeById.get(from)?.kind==='decision'?(flows.some(x=>x.from===from)?'否':'是'):'下一步'}
 b.flows=[...flows,f];commit()
 }
 selectEdge(f)
 }
 function selectEdge(f,e){
 if(e){e.stopPropagation();e.preventDefault()}
 clearLink();edgeId=f.id;selected='';stageFocus()
 }
 // Keep drag feedback transient. One release makes one undoable change.
 function beginLine(e,line,end='',aux=''){
 if(e.button!==0||space||linkFrom||drag||lineDrag)return
 e.preventDefault();e.stopPropagation()
 gesture=false
 const f=line.f
 if(!end&&(e.ctrlKey||e.shiftKey||e.metaKey)){
  const ids=new Set(selection().node_ids),wires=new Set(lineSelection()),id=aux||f.id
  if(wires.has(id))wires.delete(id);else wires.add(id)
  clearLink();selectMany(ids,wires);stageFocus();return
 }
 if(!end&&f&&isPoint(f.from)&&isPoint(f.to)&&!e.altKey){
  if(!pickedLines.has(f.id))selectEdge(f)
  drag={pid:e.pointerId,x:e.clientX,y:e.clientY,mode:'wires',wires:lineSelection(),items:visible.filter(n=>multi.has(n.id)&&!n.lock)}
  return
 }
 if(aux){clearSelection();selectedAux=aux;stageFocus()}
 else selectEdge(f)
 const a=aux?line.a:resolveEnd(f.from,treeById),z=aux?line.z:resolveEnd(f.to,treeById)
 lineDrag={id:aux||f.id,aux,end,f,a,z,x:line.x,y:line.y,sx:e.clientX,sy:e.clientY,pid:e.pointerId}
 if(end&&e.pointerType==='mouse')watchBorder(e.pointerId)
 }
 function adjustLine(e){
 const g=lineDrag
 if(!g||g.pid!==e.pointerId)return
 const dx=e.clientX-g.sx,dy=e.clientY-g.sy
 if(!g.moved&&Math.hypot(dx,dy)<3)return
 if(!g.moved&&e.buttons&&stage.hasPointerCapture&&!stage.hasPointerCapture(e.pointerId))stage.setPointerCapture(e.pointerId)
 if(g.end){
 const rect=stage.getBoundingClientRect()
 const fixed=g.end==='from'?g.z:g.a
 const hover=hitNode(e)
 targetId=hover!==fixed.id?hover:''
 const tip=linkTip(rect,e)||e
 const pin=treeById.get(targetId)||{x:(tip.clientX-rect.left-ox)/scale,y:(tip.clientY-rect.top-oy)/scale}
 lineDrag={...g,moved:true,pin,path:g.end==='from'?route(pin,fixed,sizes):route(fixed,pin,sizes)}
 }else{
 lineDrag={...g,moved:true,bend:bendAt(g.a,g.z,g.x+dx/scale,g.y+dy/scale)}
 }
 }
 function setBend(f,aux,bend){
 stash()
 if(aux){
 const next={...b.bends}
 if(bend)next[aux]=bend
 else delete next[aux]
 b.bends=next
 }else{
 b.flows=flows.map(x=>x.id===f.id?{...x,bend}:x)
 }
 commit();stageFocus()
 }
 function endLine(e){
 if(!lineDrag||!e||lineDrag.pid!==e.pointerId)return
 adjustLine(e)
 const g=lineDrag
 lineDrag=null;targetId=''
 if(!g.moved)return
 if(!g.end)return setBend(g.f,g.aux,g.bend)
 const node=hitNode(e)
 if(node===g.f[g.end]||!node&&!g.pin)return
 if(!node&&!canvasAt(e))return
 const before=snapshotBoard()
 const error=reconnectLine(b,g.f,g.end,node||dropPosition(e),treeById)
 if(error)return notify(error)
 undo=[...undo.slice(-39),before];redo=[]
 if(!b.flows.some(f=>f.id===g.id))clearSelection()
 b={...b};commit();stageFocus()
 }
 function auxMenu(e,id){
 if(pickedLines.has(id))return multiMenu(e)
 clearSelection();selectedAux=id
 menuAt(e,id.startsWith('tree:')?'分支线':'资料关系线',[
 ['Palette','连线样式',showStyle],
 id.startsWith('tree:')&&['Trash2','删除分支线',()=>disconnect(id),true,'Del'],
 b.bends?.[id]&&['RefreshCw','重置弯曲',()=>setBend(null,id,null)],
 undo.length&&['Undo2','撤销',revert]])
 }
 function editEdge(f=activeFlow){
 if(!f)return
 promptBox('编辑连线',f.label,label=>{
 if(!flows.includes(f))return
 if((f.label||'')===label)return stageFocus()
 stash();b.flows=flows.map(x=>x===f?{...x,label}:x);commit();stageFocus()
 },endName(f.from,labels)+' → '+endName(f.to,labels)+' · 留空可隐藏文字',true)
 }
 function deleteEdge(f=activeFlow){
 if(!f||!flows.includes(f))return
 stash();b.flows=flows.filter(x=>x!==f);clearLink();commit();stageFocus()
 }
 function reverseEdge(f){
 if(flows.some(x=>x!==f&&sameEnd(x.from,f.to)&&sameEnd(x.to,f.from)))return notify('反向连线已存在')
 stash();b.flows=flows.map(x=>x===f?{...f,from:f.to,to:f.from}:x);selected='';commit();stageFocus()
 }
 function edgeMenu(e,f){
 if(pickedLines.has(f.id))return multiMenu(e)
 selectEdge(f)
 menuAt(e,f.label||'流程线',[['Palette','连线样式',showStyle],['Pencil','编辑连线',()=>editEdge(f)],f.bend&&['Undo2','重置弯曲',()=>setBend(f,'',null)],['RefreshCw','反转方向',()=>reverseEdge(f)],['Trash2','删除连线',()=>deleteEdge(f),true]])
 }
 function showRelation(e){
 const files=[byId.get(e.a),byId.get(e.b)]
 if(!files.every(Boolean))return
 clearLink();lines=true
 const list=nodes.slice()
 let changed=false
 const pair=files.map((a,i)=>{
 let n=visible.find(n=>n.file===a.id)||list.find(n=>n.file===a.id)
 if(!n){
 if(!changed)stash()
 changed=true
 let x=root.x+(i?1:-1)*260,y=root.y
 while(list.some(item=>Math.abs(item.x-x)<235&&Math.abs(item.y-y)<100))y+=106
 n=node(a.alias||a.name,root.id,{file:a.id,follow:true,x,y})
 list.push(n)
 }
 for(let parent=treeById.get(n.parent);parent;parent=treeById.get(parent.parent))if(parent.fold){
 if(!changed)stash()
 changed=true;parent.fold=false
 }
 return n
 })
 selected=pair[0].id
 if(changed){b.nodes=list;commit()}
 tick().then(()=>{glide();fit(pair)});stageFocus()
 }
 function topic(sibling=false){
 let par=sibling?nodes.find(n=>n.id===cur.parent)||root:cur
 promptBox(sibling?'新增同级主题':'新增子主题','',s=>add(s,par))
 }
 function rename(n=cur){
 if(n===root&&index>0)return renameBoard()
 promptBox('修改显示名',labels.get(n.id),s=>{
 if(s===labels.get(n.id))return stageFocus()
 stash();n.label=s;n.follow=false;b.nodes=nodes;commit();stageFocus()
 },n.file||n.event||n.dir?'只修改当前节点的标题。':'')
 }
 function remove(wires=lineSelection(),cut=false){
  const ids=new Set(selection().node_ids)
  const keepCenter=ids.delete(root.id)
  const deletable=[...wires].filter(id=>!id.startsWith('relation:'))
  if(!ids.size&&!deletable.length)return notify(keepCenter?'画布中心节点需要保留':'资料关系可在资料详情中移除')
  stash();clearSelection()
  removeNodes(b,ids,{sizes,lineIds:new Set(deletable),uid})
  b={...b}
  commit();stageFocus()
  if(!cut)note('已移除 '+(ids.size+deletable.length)+' 项 · Ctrl+Z 撤销')
 }
 function selectAll(){
  clearLink();selectMany(new Set(visible.map(n=>n.id)),new Set([...paths.map(path=>path.f.id),...branches.map(e=>e.key)]));stageFocus()
 }
 function multiMenu(e,pos=null){
  menuAt(e,'已选 '+groupText,[
   ['Palette',multi.size?'节点样式':'连线样式',showStyle],
   multi.size>1&&['LayoutGrid','对齐与分布',showArrangement],...clipRows(true,pos),
   ['MousePointer2','全选节点和连线',selectAll,false,'Ctrl+A'],
   ['X','取消选择',()=>{clearSelection();stageFocus()},false,'Esc'],null,
   ['Trash2',pickedLines.size?'移除选中项':'移除选中节点',()=>remove(),true,'Del']])
 }
 function toggle(n,k){clearLink();stash();n[k]=!n[k];b.nodes=nodes;commit();stageFocus()}
 function place(){
 clearLink();stash()
 if(flows.length||nodes.some(n=>n.kind||n.extraBranches?.length||n!==root&&!n.parent)){
 layoutFlow(visible,flows,sizes);b.nodes=nodes;commit();tick().then(fit);stageFocus();return
 }
 let first=nodes.filter(n=>n.parent===root.id)
 const gapX=Math.max(244,...nodes.map(n=>(sizes.get(n.id)?.w||n.width||0)+30))
 const gapY=Math.max(76,...nodes.map(n=>(sizes.get(n.id)?.h||n.height||0)+28))
 for(let side of [-1,1]){
 let items=[],y=0
 function walk(n,depth){
 let children=n.fold?[]:nodes.filter(a=>a.parent===n.id)
 let start=y
 children.forEach(c=>walk(c,depth+1))
 if(!children.length)y+=gapY
 if(!n.lock){n.x=root.x+side*depth*gapX;n.y=(start+y-gapY)/2;items.push(n)}
 }
 first.filter((_,i)=>(i%2?1:-1)===side).forEach(n=>walk(n,1))
 items.forEach(n=>n.y+=root.y-(y-gapY)/2)
 }
 b.nodes=nodes;commit();tick().then(fit)
 }
 function glide(){gesture=true;clearTimeout(animTimer);animTimer=setTimeout(()=>gesture=false,300)}
 function resizeView(){
  if(!stage)return
  const width=stage.clientWidth,height=stage.clientHeight
  if(!width||!height||width===viewWidth&&height===viewHeight)return
  if(overview||!viewWidth||!viewHeight)return fit()
  const next=resizeAroundCenter({ox,oy},viewWidth,viewHeight,width,height)
  ox=next.ox;oy=next.oy
  viewWidth=width;viewHeight=height
 }
 function fit(items=visible){
 if(!stage||!visible.length)return
 overview=items===visible
 viewWidth=stage.clientWidth;viewHeight=stage.clientHeight
 let xs=items.map(n=>n.x),ys=items.map(n=>n.y)
 if(lines)for(let e of edges)if(items===visible||items.includes(e.a)&&items.includes(e.z)){let s=arc(e.a,e.z,e.lane,bends[e.key]);xs.push(s.x);ys.push(s.y)}
 const included=new Set(items)
 for(const n of items){
  const size=sizes.get(n.id)
  const w=Math.max(0,(size?.w||n.width||0)-220)/2,h=Math.max(0,(size?.h||n.height||0)-80)/2
  xs.push(n.x-w,n.x+w);ys.push(n.y-h,n.y+h)
 }
 for(const {n,key,parent} of branches){
  if(bends[key]&&included.has(n)&&included.has(parent)){const c=via(parent,n,bends[key]);xs.push(c.x);ys.push(c.y)}
 }
 if(items===visible)for(let path of paths){xs.push(path.x,path.from.x,path.to.x);ys.push(path.y,path.from.y,path.to.y)}
 let l=Math.min(...xs),r=Math.max(...xs),t=Math.min(...ys),d=Math.max(...ys)
 scale=Math.max(minZoom,Math.min(1.12,(stage.clientWidth-36)/(r-l+256),(stage.clientHeight-90)/(d-t+102)))
 ox=stage.clientWidth/2-(l+r)*scale/2;oy=(stage.clientHeight-50)/2-(t+d)*scale/2
 }
 function zoom(f,x=stage.clientWidth/2,y=stage.clientHeight/2){
  const next=zoomAt({ox,oy,scale},f,x,y)
  if(next.scale===scale)return
  overview=false;ox=next.ox;oy=next.oy;scale=next.scale
 }
 function wheelZoom(e){
  if(e.target.closest('.floating'))return
  e.preventDefault()
  if(lineDrag||drag||!e.deltaY)return
  gesture=false
  const r=stage.getBoundingClientRect()
  const delta=e.deltaY*(e.deltaMode===1?32:e.deltaMode===2?stage.clientHeight:1)
  stopMotion()
  zoom(Math.exp(-Math.max(-180,Math.min(180,delta))*.001),e.clientX-r.left,e.clientY-r.top)
  if(linkFrom){watchBorder();tick().then(()=>{if(linkFrom&&stage&&!drag)updatePreview(e)})}
 }
 function selectMany(ids,wires=new Set()){
  selected=ids.values().next().value||''
  const group=ids.size+wires.size>1
  multi=group?ids:new Set()
  pickedLines=group?wires:new Set()
  const key=!group&&wires.size?wires.values().next().value:''
  selectedAux=key.startsWith('tree:')||key.startsWith('relation:')?key:''
  edgeId=selectedAux?'':key
 }
 function clearSelection(){clearLink();selected=''}
 function startResize(e,n,corner){
  e.stopPropagation()
  if(e.button!==0||drag||lineDrag||linkFrom||n.lock)return
  if(space)return down(e)
  e.preventDefault();gesture=false;stage.focus({preventScroll:true})
  if(e.isTrusted&&e.buttons)stage.setPointerCapture(e.pointerId)
  const el=e.currentTarget.parentElement
  drag={mode:'resize',pid:e.pointerId,x:e.clientX,y:e.clientY,original:n,
    w:el.offsetWidth,h:el.offsetHeight,sx:corner.endsWith('e')?1:-1,sy:corner.startsWith('s')?1:-1}
 }
 function resizeNode(e){
  const {x,y,w,h,sx,sy,original:n}=drag
  const dx=(e.clientX-x)/scale,dy=(e.clientY-y)/scale
  if(!resizeDraft&&Math.hypot(dx,dy)*scale<3)return
  const width=Math.round(Math.max(64,Math.min(1600,w+sx*dx)))
  const height=Math.round(Math.max(32,Math.min(1000,h+sy*dy)))
  if(resizeDraft?.width===width&&resizeDraft.height===height)return
  resizeDraft={...n,width,height,x:n.x+sx*(width-w)/2,y:n.y+sy*(height-h)/2}
 }
 function anchorResize(actualWidth,actualHeight){
  const {original:n,w,h,sx,sy}=drag
  const x=n.x+sx*(actualWidth-w)/2,y=n.y+sy*(actualHeight-h)/2
  if(resizeDraft.x!==x||resizeDraft.y!==y)resizeDraft={...resizeDraft,x,y}
 }
 async function endResize(e){
  if(e)resizeNode(e)
  if(e&&resizeDraft){
   // Let the final drag position render and measure before saving one undoable edit.
   const active=drag
   await tick()
   await Promise.resolve()
   if(drag!==active)return
   if(b.nodes.includes(active.original)){
    const size=sizes.get(active.original.id)
    if(size)anchorResize(size.w,size.h)
    stash();Object.assign(active.original,resizeDraft);commit()
   }
  }
  drag=null;resizeDraft=null
 }
 function capturePan(e){
  if(e.button!==1)return
  e.preventDefault();e.stopPropagation()
  down(e)
 }
 function down(e,n=null){
  if(drag||lineDrag||![0,1].includes(e.button))return
  gesture=false
  stage.focus({preventScroll:true})
  const start={pid:e.pointerId,x:e.clientX,y:e.clientY}
  if(e.button===1||space||(!n&&e.pointerType==='touch')){
   e.preventDefault()
   stopMotion()
   drag={...start,mode:'pan'}
   if(e.isTrusted&&e.buttons)stage.setPointerCapture(e.pointerId)
   return
  }
  if(n&&linkFrom){finishLink(n.id);return}
  const prior=multi.size?multi:new Set(selected&&!edgeId&&!selectedAux&&!linkFrom?[selected]:[])
  const priorWires=lineSelection()
  const extend=e.shiftKey||e.ctrlKey||e.metaKey
  clearLink()
  if(!n){
   e.preventDefault()
   const base=extend?prior:new Set()
   const baseWires=extend?priorWires:new Set()
   selectMany(base,baseWires)
   drag={...start,mode:'box',prior,base,priorWires,baseWires,rect:stage.getBoundingClientRect()}
   return
  }
  if(extend){
   const ids=new Set(prior)
   if(ids.has(n.id))ids.delete(n.id);else ids.add(n.id)
   selectMany(ids,priorWires)
   return
  }
  selectMany(prior.has(n.id)?prior:new Set([n.id]),prior.has(n.id)?priorWires:new Set())
  selected=n.id
  if(n.lock)return
  drag={...start,n,mode:'nodes',items:multi.size?visible.filter(v=>multi.has(v.id)&&!v.lock):[n]}
 }
 function boxSelect(e){
  const r=drag.rect
  const x=Math.max(r.left,Math.min(r.right,e.clientX)),y=Math.max(r.top,Math.min(r.bottom,e.clientY))
  const left=Math.min(x,drag.x)-r.left,top=Math.min(y,drag.y)-r.top
  const w=Math.abs(x-drag.x),h=Math.abs(y-drag.y)
  marquee={left,top,w,h}
  const ids=new Set(drag.base)
  for(const n of visible){
   const size=sizes.get(n.id)
   if(!size)continue
   const cx=ox+n.x*scale,cy=oy+n.y*scale,rx=size.w*scale/2,ry=size.h*scale/2
   if(cx+rx>=left&&cx-rx<=left+w&&cy+ry>=top&&cy-ry<=top+h)ids.add(n.id)
  }
  const wires=new Set(drag.baseWires)
  drag.pick??=linePicker(stage,scale)
  drag.pick((left-ox)/scale,(top-oy)/scale,(left+w-ox)/scale,(top+h-oy)/scale,wires)
  selectMany(ids,wires)
 }
 function cancelDrag(){
  if(!drag)return
  if(drag.mode==='box')selectMany(drag.prior,drag.priorWires)
  if(drag.before&&drag.board===b){
   // Only positions and loose endpoints were previewed. Preserve unrelated edits.
   const original=new Map(drag.before.nodes.map(n=>[n.id,n]))
   for(const n of drag.items){
    const prior=original.get(n.id)
    if(prior){n.x=prior.x;n.y=prior.y}
   }
   b.nodes=nodes
   if(drag.originalFlows)b.flows=drag.originalFlows
  }
  marquee=null;resizeDraft=null;drag=null
 }
 function pickup(e,item){
  if(e.button!==0||drag||lineDrag)return
  skipClick=false;clearLink()
  grab={item,pid:e.pointerId,x:e.clientX,y:e.clientY}
 }
 function captureClick(e){if(skipClick){e.stopImmediatePropagation();e.preventDefault()}}
 let borderWatch=null
 function endWatch(){
  if(borderWatch)clearTimeout(borderWatch.timer)
  borderWatch=null
 }
 function stopMotion(){
  endWatch()
  if(frame)cancelAnimationFrame(frame)
  frame=0;panState=null;moveEvent=null
 }
 function canvasAt(e){
  const el=document.elementFromPoint(e.clientX,e.clientY)
  // A captured pointer can target the stage while over the toolbar or a dialog.
  if(el===stage||stage.contains(el)&&el.closest('.world'))return el
  return null
 }
 function queueMotion(e){
  moveEvent=e
  if(!frame)frame=requestAnimationFrame(motionFrame)
 }
 function leavingWindow(e){
  if(e.relatedTarget||!stage)return
  if(drag||!(linkFrom||lineDrag?.end)||e.pointerType!=='mouse'){
   if(panState||moveEvent)stopMotion()
   return
  }
  const held=portDown||lineDrag
  if(held&&held.pid!==e.pointerId)return
  queueMotion(e)
  watchBorder(e.pointerId,true)
 }
 // WebView2 can stop delivering mouse events without sending pointerout.
 // Only sample during a live link. Within the client, DOM movement wins.
 function watchBorder(pid=1,immediate=false){
  const core=window.__TAURI__?.core
  if(!core||!(linkFrom||lineDrag?.end)||drag)return
  if(borderWatch){
   if(!immediate)return
   endWatch()
  }
  const watch=borderWatch={timer:0,outside:false}
  async function follow(){
   if(borderWatch!==watch)return
   if(!stage||document.hidden||stage.closest('[inert]')||!(linkFrom||lineDrag?.end)||drag){endWatch();return}
   const sample=await core.invoke('canvas_border').catch(()=>null)
   if(borderWatch!==watch)return
   if(!sample){endWatch();return}
   const [x,y,pressed]=sample
   const outside=x===0||x===1||y===0||y===1
   const held=portDown||lineDrag
   if(outside&&held&&!pressed){abort();return}
   if(outside||watch.outside){
    queueMotion({clientX:x===0?-1:x*innerWidth,clientY:y===0?-1:y*innerHeight,
     pointerId:held?.pid??pid,buttons:pressed?1:0})
   }
   watch.outside=outside
   watch.timer=setTimeout(follow,outside?32:96)
  }
  if(immediate)follow()
  else watch.timer=setTimeout(follow,96)
 }
 function move(e){
  if(!grab&&!drag&&!linkFrom&&!lineDrag)return
  const active=drag||lineDrag||portDown||grab
  if(active&&active.pid!==e.pointerId)return
  if(borderWatch)borderWatch.outside=false
  queueMotion(e)
 }
 function motionFrame(now){
  frame=0
  const previous=panState,e=moveEvent||previous?.event
  panState=null
  if(!stage||!e)return
  if(moveEvent){moveEvent=null;applyMove(e)}
  const moving=drag?.moved&&['box','nodes','wires'].includes(drag.mode)
  const linking=!drag&&(lineDrag?.end&&lineDrag.moved||linkFrom&&(!portDown||portDown.moved))
  if(!moving&&(!linking||targetId))return
  if(stage.closest('[inert]')||document.hidden)return
  const rect=stage.getBoundingClientRect()
  const tip=linking&&linkTip(rect,e)
  if(!tip&&!canvasAt(e))return
  const next=edgePan(rect,tip||e,now,previous)
  if(!next)return
  panState={...next,event:e}
  if(next.dx||next.dy){
   overview=false;ox+=next.dx;oy+=next.dy
   if(moving){
    // Shift the marquee origin or previous grab point along with the viewport.
    // applyMove converts the difference into world units exactly once.
    drag.x+=next.dx;drag.y+=next.dy
    applyMove(e)
   }else{
    // Hit testing must see the new DOM transform, even with the pointer at rest.
    tick().then(()=>{if(panState?.event===e&&stage)applyMove(e)})
   }
  }
  frame=requestAnimationFrame(motionFrame)
 }
 function updatePreview(e,panning=false){
 const r=stage.getBoundingClientRect()
 targetId=panning?'':hitNode(e)
 const tip=linkTip(r,e)||e
 pointer={x:(tip.clientX-r.left-ox)/scale,y:(tip.clientY-r.top-oy)/scale}
 }
 function applyMove(e){
 if(drag&&drag.pid!==e.pointerId)return
 if(drag?.mode==='pan'){
  if(e.clientX!==drag.x||e.clientY!==drag.y)overview=false
  ox+=e.clientX-drag.x;oy+=e.clientY-drag.y
  drag.x=e.clientX;drag.y=e.clientY
  if(linkFrom)updatePreview(e,true)
  return
 }
 if(drag?.mode==='resize')return resizeNode(e)
 if(lineDrag)return adjustLine(e)
 if(linkFrom){
  if(portDown&&Math.hypot(e.clientX-portDown.x,e.clientY-portDown.y)>4)portDown.moved=true
  return updatePreview(e)
 }
 if(grab&&grab.pid===e.pointerId&&(ghost||Math.hypot(e.clientX-grab.x,e.clientY-grab.y)>5)){
  const r=stage.getBoundingClientRect(),item=grab.item
  ghost={x:e.clientX,y:e.clientY,label:item.alias||item.name||item.label,over:e.clientX>=r.left&&e.clientX<r.right&&e.clientY>=r.top&&e.clientY<r.bottom}
 }
 if(!drag||drag.pid!==e.pointerId)return
 let dx=e.clientX-drag.x,dy=e.clientY-drag.y
 if(!drag.moved){
 if(Math.hypot(dx,dy)<3)return
 if(drag.n||drag.wires){
  drag.before=snapshotBoard();drag.board=b
  if((drag.wires||pickedLines).size)drag.originalFlows=b.flows||[]
 }
 drag.moved=true
 if(e.isTrusted&&e.buttons&&stage.isConnected&&!stage.hasPointerCapture(e.pointerId))stage.setPointerCapture(e.pointerId)
 }
 if(drag.mode==='box')return boxSelect(e)
 drag.x=e.clientX;drag.y=e.clientY
 if(drag.n||drag.wires){
  for(const n of drag.items){n.x+=dx/scale;n.y+=dy/scale}
  b.nodes=nodes
  const moving=drag.wires||pickedLines
  if(moving.size)b.flows=translateFreeEnds(b.flows||[],moving,dx/scale,dy/scale)
 }

 }
 function hitNode(e){
 const el=document.elementFromPoint(e.clientX,e.clientY)?.closest('[data-node]')
 return el&&stage.contains(el)&&el.dataset.node!==linkFrom?el.dataset.node:''
 }
 function up(e){
 const active=drag||lineDrag||portDown||grab
 if(e&&active&&active.pid!==e.pointerId)return
 if(moveEvent)applyMove(moveEvent)
 stopMotion()
 if(drag?.mode==='pan'){
  if(e)applyMove(e)
  drag=null
  if(linkFrom&&e){watchBorder(e.pointerId);tick().then(()=>{if(linkFrom&&stage&&!drag)updatePreview(e)})}
  return
 }
 if(drag?.mode==='resize')return endResize(e)
 if(lineDrag)return endLine(e)
 if(portDown&&e&&(portDown.moved||Math.hypot(e.clientX-portDown.x,e.clientY-portDown.y)>4)){
  const hit=hitNode(e),surface=canvasAt(e)
  if(!hit&&!branchMode&&surface&&!surface.closest('[data-node]')){
   const f={id:uid(),from:linkFrom,to:dropPosition(e),label:''}
   stash();b.flows=[...flows,f];selectEdge(f);commit()
  }else finishLink(hit)
 }
 portDown=null
 if(linkFrom&&e?.pointerType==='mouse')watchBorder(e.pointerId)
 if(grab&&e)applyMove(e)
 if(skipClick)setTimeout(()=>skipClick=false,0)
 if(grab&&ghost){
  skipClick=true;setTimeout(()=>skipClick=false,0)
  if(ghost.over&&e?.button===0&&!stage.closest('[inert]')){
   const item=grab.item,pos=dropPosition(e)
   if(item.dir){
    if(catalogue.folders.has(dirKey(item)))addFolder(item,pos)
    else notify('目录已变化，请重新拖入')
   }else if(item.event)add(item.label,cur,{event:item.event},pos)
   else if(byId.has(item.id))ref(byId.get(item.id),pos)
   else notify('文件已变化，请重新拖入')
  }
 }
 grab=null;ghost=null
 if(drag&&e&&(drag.x!==e.clientX||drag.y!==e.clientY))applyMove(e)
 if(drag?.before)stash(drag.before)
 if(drag?.wires&&drag.moved)commit()
 else if(drag?.n&&drag.moved){
  if(!grouped&&snapLines(b,drag.n,sizes,scale,new Set(paths.map(p=>p.f.id))))b={...b}
  commit()
 }
 else if(drag?.n)selectMany(new Set([drag.n.id]))
 marquee=null;drag=null
 }
 function focus(n,keepInput=false){
 clearLink();glide()
 selected=n.id
 let parent=n,changed=false
 const seen=new Set()
 while(parent?.parent&&!seen.has(parent.id)){
  seen.add(parent.id);parent=treeById.get(parent.parent)
  if(parent?.fold){parent.fold=false;changed=true}
 }
 if(changed){b.nodes=nodes;commit()}
 // Measure after unfolded ancestors render. An initial ResizeObserver event
 // must not replace a just-centred search result with a whole-board fit.
 tick().then(()=>{
  if(!stage||selected!==n.id||treeById.get(n.id)!==n)return
  viewWidth=stage.clientWidth;viewHeight=stage.clientHeight
  const size=sizes.get(n.id)
  overview=false
  scale=Math.max(minZoom,Math.min(1,(viewWidth-48)/(size?.w||n.width||154),(viewHeight-140)/(size?.h||n.height||46)))
  ox=viewWidth/2-n.x*scale;oy=viewHeight/2-n.y*scale
 })
 if(!keepInput)stageFocus()
 }
 function shortcut(e){
  if(showCaption&&e.key==='Escape'&&!stage.closest('[inert]')&&!e.defaultPrevented){e.preventDefault();showCaption=false;stageFocus();return}
  if(inspection&&e.key==='Escape'&&!stage.closest('[inert]')&&!e.defaultPrevented){e.preventDefault();inspection=null;stageFocus();return}
  if(grab&&e.key==='Escape'){e.preventDefault();grab=null;ghost=null;skipClick=true;return}
  if(e.defaultPrevented||!stage||stage.closest('[inert]')||e.isComposing||e.keyCode===229||e.altKey||e.metaKey||document.querySelector('.overlay,.commandMenu'))return
  if(e.ctrlKey&&!e.shiftKey&&e.key.toLowerCase()==='f'&&!drag&&!lineDrag&&!grab){
   e.preventDefault();findBox?.focus();findBox?.select();return
  }
  if(e.target.closest?.('input,select,textarea,[contenteditable=true],.shelf,.rail,header'))return
  if(e.shiftKey&&!e.ctrlKey&&!drag&&!lineDrag&&!linkFrom&&['Digit1','Digit2'].includes(e.code)){
   e.preventDefault()
   if(e.code==='Digit1'){glide();fit()}else fitSelection()
   return
  }
  if(!e.ctrlKey&&e.key!=='Delete'&&e.key!=='Escape')return
  if(e.target!==stage&&(e.target===document.body||e.target.closest?.('.work,.tabs')))key(e,true)
 }
 function key(e,delegated=false){
 if(!delegated&&e.target!==stage||e.isComposing||e.keyCode===229||e.defaultPrevented||e.altKey||e.metaKey||e.shiftKey&&!(e.ctrlKey&&e.key.toLowerCase()==='z')||document.querySelector('.overlay,.commandMenu'))return
 if(drag){if(e.key==='Escape'){e.preventDefault();abort()}return}
 if(e.key==='Escape'&&(styling||arranging)){e.preventDefault();styling=false;arranging=false;stageFocus();return}
 if(e.ctrlKey&&['c','v','x','d'].includes(e.key.toLowerCase())&&!lineDrag&&!linkFrom){
  e.preventDefault()
  if(e.repeat)return
  const k=e.key.toLowerCase()
  return k==='v'?pasteSelected():copySelected(k==='x',k==='d')
 }
 if(e.ctrlKey&&e.key.toLowerCase()==='a'){e.preventDefault();selectAll();return}
 if(e.ctrlKey&&['z','y'].includes(e.key.toLowerCase())){e.preventDefault();return revert(e.shiftKey||e.key.toLowerCase()==='y')}
 if(e.ctrlKey)return
 if(e.key==='Escape'){clearSelection();return}
 if(lineDrag)return
 if(selectedAux&&['Delete','Backspace','F2','Enter'].includes(e.key)){
  e.preventDefault()
  if(!e.repeat){
   if(e.key==='F2'||e.key==='Enter')showStyle()
   else if(treeTarget)disconnect(selectedAux)
   else notify('资料关系可在资料详情中移除')
  }
  return
 }
 if(grouped&&['Delete','Backspace'].includes(e.key)){e.preventDefault();if(!e.repeat)remove();return}
 if(e.key==='Backspace'){e.preventDefault();if(!e.repeat){if(activeFlow)deleteEdge();else if(selected)remove()}return}
 if(activeFlow&&['Delete','F2','Enter'].includes(e.key)){
 e.preventDefault();if(!e.repeat)e.key==='Delete'?deleteEdge():editEdge();return
 }
 if(e.code==='Space'){e.preventDefault();space=true;return}
 if(grouped)return
 if(!selected&&['Delete','F2'].includes(e.key))return
 if(['Tab','Enter','F2','Delete'].includes(e.key)){e.preventDefault();if(e.repeat)return;if(e.key==='F2')rename();else if(e.key==='Delete')remove();else topic(e.key==='Enter')}
 }
 function openNode(n,inTree=false){
 if(n.studyId)return go(p.id,3,n.studyId)
 if(n.file){
 const a=byId.get(n.file)
 return a?inspect(a):go(p.id,1,n.file)
 }
 if(n.event)return go(p.id,3,n.event)
 if(n.dir){
 if(!sources.has(n.dir))return notify('该目录已移除，请在资料页重新关联')
 if(!catalogue.folders.has(dirKey(n)))return notify('找不到目录，可在项目的「关联资料」中重新定位')
 if(!inTree)return goFolder(dirKey(n),b.id,n.id)
  drawer=true;outline=false;relationView=false;query='';activeDir=dirKey(n)
  tick().then(()=>dirView?.revealFolder(activeDir))
 return
 }
 rename(n)
 }
 function nodeMenu(e,n){
 if(multi.has(n.id))return multiMenu(e)
 clearLink();selected=n.id
 const a=byId.get(n.file),evt=eventById.get(n.event)
 const actions=[]
 if(a&&!available(a))actions.push(['MapPin','重新定位原件',()=>relocate(null,a)],['Eye','查看引用',()=>inspect(a)])
 else if(a)actions.push(
 ['Eye',a.ver?'预览留存副本':'预览资料',()=>inspect(a)],
 ['Files','查看资料详情',()=>go(p.id,1,a.id)],
   p.roots.some(r=>!r.folder&&r.id===a.root)&&['Link2Off','解除关联',()=>detachRoot(p.roots.find(r=>r.id===a.root))],
 !missingOriginal(a)&&['FolderOpen','定位原件',()=>openFile(a,'show',null)],
 !missingOriginal(a)&&['Copy','复制原件路径',()=>openFile(a,'path',null)],
 ['GitBranch','建立资料关系',()=>relate(a)])
 else if(n.file)actions.push(['Link2','恢复引用',()=>openNode(n)])
 else if(n.event)actions.push(['History',evt&&!evt.removed?'查看事件':'恢复事件',()=>openNode(n)])
 else if(n.dir)actions.push(['Files','在资料页查看',()=>openNode(n)],['FolderOpen','在目录树中展开',()=>openNode(n,true)])
 if(actions.length)actions.push(null)
 actions.push(['Palette','节点样式',showStyle],['ArrowRight','连接节点',()=>beginLink(n)],['GitBranch','连接已有子主题',()=>beginLink(n,null,true)],['MapPin','定位节点',()=>focus(n)],['Plus','新增子主题',()=>topic()])
 if(n!==root)actions.push(['CornerDownRight','新增同级主题',()=>topic(true)])
 actions.push(['Pencil',n===root&&index?'重命名专题图':'修改显示名',()=>rename(n)])
 if(!n.follow&&sourceLabel(n,byId,eventById,sources))actions.push(['RefreshCw','跟随来源名称',()=>toggle(n,'follow')])
 if(parents.has(n.id))actions.push([n.fold?'ChevronRight':'ChevronDown',n.fold?'展开分支':'折叠分支',()=>toggle(n,'fold')])
 actions.push([n.lock?'UnlockKeyhole':'LockKeyhole',n.lock?'解除锁定':'锁定位置',()=>toggle(n,'lock')])
 actions.push(null,...clipRows(n!==root))
  const upstream=incoming(n)
  for(const edge of upstream)actions.push(['Link2Off',upstream.length>1?'断开来自「'+labels.get(edge.from)+'」的分支':'断开父分支',()=>disconnect(edge.key,n)])
 if(n!==root)actions.push(null,['Trash2','移除节点',()=>remove(),true])
 menuAt(e,labels.get(n.id),actions)
 }
 function boardMenu(e,background=false){
 if(grouped&&background)return multiMenu(e,dropPosition(e))
 if(!grouped)clearLink()
 const actions=[]
 if(background){
 const r=stage.getBoundingClientRect()
 const pos={x:(e.clientX-r.left-ox)/scale,y:(e.clientY-r.top-oy)/scale}
 if(canPasteNodes(p.id))actions.push(['ClipboardPaste','在此粘贴',()=>pasteSelected(pos),false,'Ctrl+V'])
 actions.push(['Plus','在此添加主题',()=>promptBox('新增一级主题','',name=>add(name,root,{},pos))])
 for(const k of Object.keys(kinds))actions.push(['ArrowRight','添加'+kinds[k],()=>addShape(k,pos)])
 actions.push(null)
 }
 if(!background)actions.push(['ArrowRight','添加开始',()=>addShape('start')],['ArrowRight','添加结束',()=>addShape('end')],null)
 actions.push(['Network','自动排版',place],['Maximize2','适应窗口',()=>{glide();fit()}],
 [lines?'EyeOff':'Eye',lines?'隐藏关系线':'显示关系线',()=>lines=!lines],
 ['List',drawer&&outline?'显示资料':'显示大纲',()=>{outline=!(drawer&&outline);relationView=false;drawer=true}])
 actions.push(['ShieldCheck','画布检查',toggleReview])
 if(selection().node_ids.length||lineSelection().size)actions.push(['Maximize2','聚焦所选',fitSelection,false,'Shift+2'])
 actions.push(['MousePointer2','全选节点和连线',selectAll,false,'Ctrl+A'])
 if(grouped)actions.push(['Trash2','移除选中项',()=>remove(),true,'Del'])
 if(undo.length)actions.push(['Undo2','撤销',()=>revert(),false,'Ctrl+Z'])
 if(redo.length)actions.push(['Redo2','重做',()=>revert(true),false,'Ctrl+Y'])
 actions.push(null,['Plus','新建专题图',addBoard])
 if(index>0)actions.push(['Pencil','重命名专题图',renameBoard],['Trash2','移除专题图',removeBoard,true])
 if(p.removedBoards?.length){
 actions.push(null)
 for(const map of p.removedBoards)actions.push(['History','恢复 · '+map.name,()=>restoreBoard(map.id)])
 }
 menuAt(e,b.name,actions)
 }
 function ref(a,pos=null){add(a.alias||a.name,cur,{file:a.id},pos)}
 function dropPosition(e){
  const r=stage.getBoundingClientRect()
  return {x:(e.clientX-r.left-ox)/scale,y:(e.clientY-r.top-oy)/scale}
 }
 function drop(e){
 e.preventDefault()
 const pos=dropPosition(e)
 let id=e.dataTransfer.getData('text/plain'),a=byId.get(id),dir=p.roots.find(x=>x.id===id)
 if(a)ref(a,pos);else if(dir?.folder)addFolder(folderItem(dir,''),pos)
 }
 function arc(a,z,lane=0,bend=null){
 const dx=z.x-a.x,dy=z.y-a.y
 let x=(a.x+z.x)/2,y=(a.y+z.y)/2,dir=dx>0?'→':'←'
 if(Math.abs(dx)<125){x+=126+lane*65;dir=dy>0?'↓':'↑'}
 else if(Math.abs(dx)>380)y+=((a.y+z.y)/2<root.y?-1:1)*(130+Math.abs(dx)*.065+lane*38)
 else y-=62+lane*38
 if(bend)return {...via(a,z,bend),dir}
 const d='M'+a.x+' '+a.y+' Q'+(2*x-(a.x+z.x)/2)+' '+(2*y-(a.y+z.y)/2)+' '+z.x+' '+z.y
 return {d,x,y,dir}
 }
 function curve(a,z,bend,measurements){if(bend)return via(a,z,bend);const rail=columnBranch(a,z,measurements);if(rail)return rail;let x=(a.x+z.x)/2;return {x,y:(a.y+z.y)/2,d:'M'+a.x+' '+a.y+' C'+x+' '+a.y+' '+x+' '+z.y+' '+z.x+' '+z.y}}
 function tree(n,all){
 const children=new Map(),list=[]
 for(const item of all){if(!hasBranch(item))continue;if(!children.has(item.parent))children.set(item.parent,[]);children.get(item.parent).push(item)}
 function walk(n,depth){list.push({n,depth});for(const c of children.get(n.id)||[])walk(c,depth+1)}
 walk(n,0);for(const item of all)if(item!==n&&!hasBranch(item))walk(item,0);return list
 }
 function abort(){
  stopMotion();cancelDrag()
  space=false;grab=null;ghost=null;lineDrag=null;linkFrom='';branchMode=false
  pointer=null;portDown=null;targetId=''
 }
</script>
<svelte:window onkeydown={shortcut} onpointermove={move} onpointerup={up} onpointercancel={abort} onpointerout={leavingWindow} onkeyup={e=>{if(e.code==='Space')space=false}} onblur={abort}/>
{#if ghost}<div class="popover dragLabel" class:ready={ghost.over} style:left={ghost.x+8+'px'} style:top={ghost.y+8+'px'}><Icon name={grab.item.dir?'Folder':grab.item.event?'History':'File'}/><span class="ellipsis">{ghost.label}</span>{#if ghost.over}<Icon name="Plus" size={14}/>{/if}</div>{/if}
<div class="work" onpointerdowncapture={e=>{if(inspection&&!e.target.closest('.reviewPanel,.checkBoard'))inspection=null}}>
{#if inspection&&inspection.board_id===b.id}
 <BoardReview report={inspection} {labels} locate={locateIssue} separate={separateUI} close={toggleReview}/>
{/if}
<div class="row bar">
 <select aria-label="切换画布" value={index} onchange={e=>choose(+e.target.value)} oncontextmenu={e=>boardMenu(e)}>{#each p.boards as x,i}<option value={i}>{x.name}</option>{/each}</select>
 <div class="toolSet" role="group" aria-label="画布管理">
 <button title="新建专题图" onclick={addBoard}><Icon name="Plus"/></button>
 <button title="画布菜单" aria-label="画布菜单" onclick={e=>boardMenu(e)} oncontextmenu={e=>boardMenu(e)}><Icon name="MoreHorizontal"/></button>
 <button title="资料或大纲" aria-expanded={drawer} onclick={()=>drawer=!drawer}><Icon name="PanelLeft"/>{#if !drawer}资料{/if}</button>
 </div>
 <div class="nodeFind">
  <input placeholder="定位节点" aria-label="定位节点" aria-keyshortcuts="Control+F" title="Ctrl+F 定位节点，Enter 下一个，Shift+Enter 上一个，Esc 返回画布" bind:this={findBox} bind:value={find} oninput={()=>lastHit=''} onkeydown={findKey} class={term?'counted':''}/>
  {#if term}<small role="status" class={hits.length?'':'miss'}>{!hits.length?'无匹配':hitIndex<0?hits.length+' 项':(hitIndex+1)+'/'+hits.length}</small>{/if}
 </div>
 <div class="grow boardNote" role="status"><small class="ellipsis">{boardNote}</small></div>
 <div class="toolSet" role="group" aria-label="插入节点">
 <button class="topic" onclick={()=>topic()}>子主题</button>
 <button title="添加步骤" onclick={()=>addShape('step')}><RectangleHorizontal size={17}/><span>步骤</span></button>
 <button title="添加判断" onclick={()=>addShape('decision')}><Diamond size={16}/><span>判断</span></button>
 </div>
 <div class="toolSet" role="group" aria-label="关系与排版">
 <button aria-pressed={!!lines} title="显示或隐藏关系" class:active={lines} onclick={()=>lines=!lines}><Icon name="GitBranch"/></button>
 <button class="checkBoard" title="画布检查" aria-label="画布检查" aria-pressed={!!inspection} onclick={toggleReview}><Icon name="ShieldCheck"/></button>
 <button title="自动排版" onclick={place}><Icon name="Network"/><span>排版</span></button>
 </div>
 <div class="toolSet" role="group" aria-label="编辑历史">
 <button title="撤销" aria-keyshortcuts="Control+Z" disabled={!undo.length} onclick={()=>revert()}><Icon name="Undo2"/></button>
 <button title="重做" aria-keyshortcuts="Control+Y" disabled={!redo.length} onclick={()=>revert(true)}><Icon name="Redo2"/></button>
 </div>
 <div class="toolSet zoomSet" role="group" aria-label="画布缩放">
 <button title="缩小" disabled={scale<=minZoom} onclick={()=>{glide();zoom(.83)}}><Icon name="ZoomOut"/></button>
 <small>{scale<.1?Math.round(scale*1000)/10:Math.round(scale*100)}%</small><button title="放大" disabled={scale>=maxZoom} onclick={()=>{glide();zoom(1.2)}}><Icon name="ZoomIn"/></button><button title="适应窗口" onclick={()=>{glide();fit()}}><Icon name="Maximize2"/></button>
 </div>
</div>
<div class="area" bind:clientWidth={areaWidth}>
{#if drawer}
<div class="shelf" style:width={pane+'px'} class:library={!outline&&!relationView} onclickcapture={captureClick}>
 <div class="switch shelfSwitch" role="group" aria-label="画布侧栏" use:slide style:--segment={outline?2:relationView?1:0}><button aria-pressed={!outline&&!relationView} class:active={!outline&&!relationView} onclick={()=>{outline=false;relationView=false}}>资料</button><button aria-pressed={!!relationView} class:active={relationView} onclick={()=>{outline=false;relationView=true}}>关系</button><button aria-pressed={!!outline} class:active={outline} onclick={()=>{outline=true;relationView=false}}>大纲</button></div>
 {#if outline}
 {#each tree(root,nodes) as x}
 {@const issue=status(x.n,byId,eventById,sources,catalogue.folders)}
 <button class="quiet" class:active={multi.size?multi.has(x.n.id):selected===x.n.id} style:padding-left={8+x.depth*12+'px'} onclick={()=>focus(x.n)} ondblclick={()=>{if(x.n.dir)openNode(x.n)}} oncontextmenu={e=>nodeMenu(e,x.n)} title={labels.get(x.n.id)+(issue?' · '+issue:'')}>
 {#if issue}<Icon name="Link2Off" size={14}/>{/if}<span class="ellipsis">{labels.get(x.n.id)}</span>
 </button>
 {/each}
 {:else if relationView}
 <div class="caption">资料关系 · {relationships.length}</div>
 {#each relationships.slice(0,amount) as e}
 {@const a=byId.get(e.a)}
 {@const z=byId.get(e.b)}
 <button class="material-link" onclick={()=>showRelation(e)} title={'在画布显示两份资料'+(e.note?' · '+e.note:'')}>
 <span class="ellipsis">{a.alias||a.name}</span><small>{e.type} →</small><span class="ellipsis">{z.alias||z.name}</span>
 </button>
 {:else}<p class="muted">选中资料节点，点击「建立关系」关联项目文件。</p>{/each}
 {#if relationships.length>amount}<button onclick={()=>amount+=80}>加载更多</button>{/if}
 {:else}
 <div class="shelfSearch"><Icon name="Search" size={15}/><input placeholder="搜索目录、文件或事件" bind:value={query} onkeydown={e=>{if(e.key==='Escape'&&!e.isComposing)query=''}}/>
 {#if query}<button class="quiet" title="清除搜索" onclick={()=>query=''}><Icon name="X" size={14}/></button>{/if}</div>
 <DirectoryTree boardTree={catalogue} bind:this={dirView} {roots} pf={onlineFiles} {directories} {watching} {binding} {activeDir} {folderItem} {browse} {notify} {fileMenu} {rootMenu} bind:query beginMove={pickup} selected="" choose={ref} activate={inspect} activateFolder={openNode} fileKey={()=>{}}/>
 <div class="supplement">
 {#if moreFiles.length}
 <div class="caption">其他资料 · {moreFiles.length}</div>
 {#each moreFiles.slice(0,amount) as a}<button onpointerdown={e=>pickup(e,a)} class="quiet" title={a.p} onclick={e=>{if(e.detail<2)ref(a)}} oncontextmenu={e=>fileMenu(e,a)}><FileIcon name={a.name}/><span class="ellipsis">{a.alias||a.name}</span></button>{/each}
 {#if moreFiles.length>amount}<button onclick={()=>amount+=80}>加载更多</button>{/if}
 {/if}
 {#if moreEvents.length}<div class="caption">历程 · {moreEvents.length}</div>
 {#each moreEvents.slice(0,amount) as e}<button class="quiet" title={e.title} onpointerdown={ev=>pickup(ev,{event:e.id,label:e.title})} onclick={ev=>{if(ev.detail<2)add(e.title,cur,{event:e.id})}}><Icon name="History"/><span class="ellipsis">{e.title}</span></button>{/each}
 {#if moreEvents.length>amount}<button onclick={()=>amount+=80}>加载更多</button>{/if}
 {/if}
 </div>
 <div class="shelfFoot"><button class="quiet accent" onclick={reference}><Icon name="Link2" size={15}/>引用已有资料</button>
 <small>选中父节点，再拖入文件或文件夹</small></div>
 {/if}
</div>
<div class="divider" role="separator" tabindex="0" aria-label="调整画布目录栏宽度" aria-orientation="vertical" aria-valuemin={200} aria-valuemax={maxPane} aria-valuenow={pane}
 title="拖动调整目录栏宽度，双击恢复" onpointerdown={resizeStart} onkeydown={resizeKey}
 onpointermove={e=>{if(resize?.id===e.pointerId)preferred=Math.max(200,Math.min(maxPane,resize.w+e.clientX-resize.x))}}
 onlostpointercapture={()=>resize=null} onpointerup={()=>resize=null} ondblclick={()=>preferred=0}><Icon name="GripVertical" size={13}/></div>
{/if}
<div class="stagebox" class:receiving={ghost?.over} class:panning={drag?.mode==='pan'} class:hand={space} class:linking={!!linkFrom||!!reconnect} class:editing={!!activeFlow} class:bending={!!lineDrag?.bend} tabindex="0" aria-label="项目画布" bind:this={stage} onkeydown={key} oncontextmenu={e=>boardMenu(e,true)} ondragover={e=>e.preventDefault()} ondrop={drop} onpointerdowncapture={capturePan} onpointerdown={e=>down(e)} onwheel={wheelZoom}>
 <div class="world" class:glide={gesture} style:transform={'translate('+ox+'px,'+oy+'px) scale('+scale+')'}>
 <svg width="1" height="1" style="position:absolute;inset:0;overflow:visible;pointer-events:none">
 <defs>
 <marker id="flow-tip" markerWidth="11" markerHeight="11" refX="10" refY="5.5" orient="auto" markerUnits="userSpaceOnUse"><path d="M0 0L11 5.5L0 11L2 5.5Z" fill="var(--accent)"/></marker>
 </defs>
 {#each branches as edge (edge.key)}
 {@const {n,parent,key,branch,colorIndex}=edge}
 {@const path=curve(parent,n,bends[key]||(parallel.has(pairKey(n.id,parent.id))?Math.abs(n.x-parent.x)>=Math.abs(n.y-parent.y)?{x:0,y:40}:{x:48,y:0}:null),sizes)}
 <g class="aux" data-wire={key} data-branch={n.id} data-from={parent.id} class:active={selectedAux===key||pickedLines.has(key)} onpointerdown={e=>beginLine(e,{...path,a:parent,z:n},'',key)} oncontextmenu={e=>auxMenu(e,key)}>
 <title>{labels.get(parent.id)} → {labels.get(n.id)} · 拖动调整分支线</title>
 <path d={path.d} stroke-dasharray={dash(branch?.pattern)} stroke-linecap="round" stroke={hex(branch?.color)||branchColors[colorIndex%4]} stroke-width="2" fill="none"/>
 <path class="branch-hit" d={path.d} stroke-width={Math.min(30,Math.max(14,14/scale))}/>
 </g>
 {/each}
 {#each edges as edge}
 {@const route=arc(edge.a,edge.z,edge.lane,bends[edge.key])}
 {@const lineStyle=b.lineStyles?.[edge.key]}
 <g class="aux" data-wire={edge.key} class:active={selectedAux===edge.key||pickedLines.has(edge.key)} onpointerdown={e=>beginLine(e,{...route,...edge},'',edge.key)} oncontextmenu={e=>auxMenu(e,edge.key)}>
 <title>拖动调整资料关系线 · {edge.e.type}</title>
 <path class="relation-hit" d={route.d} stroke-width={Math.min(30,Math.max(14,14/scale))}/>
 <path d={route.d} fill="none" stroke={hex(lineStyle?.color)||'var(--accent)'} opacity={[edge.a.id,edge.z.id].includes(selected)?1:.45} stroke-dasharray={dash(lineStyle?.pattern,'6 4')} stroke-linecap="round" stroke-width="1.6"/>
 <text x={route.x} y={route.y-5} paint-order="stroke" stroke="var(--bg)" stroke-width="5" fill={hex(lineStyle?.color)||'var(--accent)'} font-size={Math.min(22,Math.max(12,11/scale))} text-anchor="middle">{edge.e.type} {route.dir}</text>
 </g>
 {/each}
 {#each paths as line,i (line.f.id)}
 {@const f=line.f}
 {#if hex(f.color)}<marker id={'custom-'+i} markerWidth="11" markerHeight="11" refX="10" refY="5.5" orient="auto" markerUnits="userSpaceOnUse"><path d="M0 0L11 5.5L0 11L2 5.5Z" fill={hex(f.color)}/></marker>{/if}
 <g class="flow" style:--flow-color={hex(f.color)||'var(--accent)'} class:active={edgeId===f.id||pickedLines.has(f.id)} data-wire={f.id} data-flow={f.id} class:faded={reconnect?.id===f.id} onpointerdown={e=>beginLine(e,line)} oncontextmenu={e=>edgeMenu(e,f)} ondblclick={()=>editEdge(f)}>
 <title>{endName(f.from,labels)} → {endName(f.to,labels)} · {f.label}</title>
 <path class="flow-path" d={line.d} stroke-linecap="round" stroke-dasharray={dash(f.pattern)} marker-end={f.branchLine?undefined:hex(f.color)?'url(#custom-'+i+')':'url(#flow-tip)'}/>
 <path class="flow-hit" d={line.d} stroke-width={Math.min(30,Math.max(14,14/scale))}/>
 <text class="flow-label" x={line.x} y={line.y+4} text-anchor="middle">{f.label?.length>10?f.label.slice(0,9)+'…':f.label}</text>
 {#each ['from','to'] as end}
 {#if !reconnect&&(edgeId===f.id||!edgeId&&isPoint(f[end]))}
 <circle class="endpoint-handle" class:loose={isPoint(f[end])} data-handle={end} cx={line[end].x} cy={line[end].y} r={Math.min(11,Math.max(5,6/scale))} onpointerdown={e=>beginLine(e,line,end)} ondblclick={e=>e.stopPropagation()}>
 <title>拖动{end==='from'?'起':'终'}点到节点连接，拖到空白处放置</title>
 </circle>
 {/if}
 {/each}
 </g>
 {/each}
 {#if reconnect}<path d={reconnect.path.d} fill="none" stroke="var(--accent)" stroke-dasharray="5 4" stroke-width="2" marker-end="url(#flow-tip)"/>{/if}
 {#if preview}<path d={preview.d} fill="none" stroke="var(--accent)" stroke-dasharray="5 4" stroke-width="2" marker-end="url(#flow-tip)"/>{/if}
 </svg>
 {#each visible as n (n.id)}
 {@const a=byId.get(n.file)}
 {@const issue=status(n,byId,eventById,sources,catalogue.folders)}
 {@const note=issue||(a?.ver?fmt(versions.find(v=>v.id===a.ver)?.time)+' 留存':'')}
 {@const shape=n.shape||(n.kind==='decision'?'diamond':['start','end'].includes(n.kind)?'pill':'rect')}
 <div class="node" use:fitLabel={{report:reportSize,spec:[labels.get(n.id),note,shape,n.kind,n===root,n.width,n.height,!!(n.file||n.event||n.dir),!!n.lock,parents.has(n.id)]}} data-node={n.id} data-kind={n.kind||'topic'} data-shape={n.shape||''} class:tinted={!!hex(n.color)} style:--node-fill={hex(n.color)||null} style:--node-ink={ink(n.color)||null} class:center={n===root} class:chosen={!activeFlow&&!selectedAux&&(multi.size?multi.has(n.id):n.id===selected)} class:target={targetId===n.id} class:linked={activeFlow&&(activeFlow.from===n.id||activeFlow.to===n.id)} style:left={n.x+'px'} style:top={n.y+'px'} title={labels.get(n.id)} oncontextmenu={e=>nodeMenu(e,n)} onpointerdown={e=>{e.stopPropagation();down(e,n)}} ondblclick={e=>{if(!e.target.closest('button'))openNode(n)}}>
 {#if n.shape==='diamond'||!n.shape&&n.kind==='decision'}<svg class="decision-shape" width="100%" height="100%" preserveAspectRatio="none" viewBox="0 0 180 94"><path d="M83 5 Q90 1 97 5 L174 42 Q182 47 174 52 L97 89 Q90 93 83 89 L6 52 Q-2 47 6 42 Z"/></svg>{/if}
 <div class="nodeBody">
 {#if n.file}<FileIcon name={a?.name||n.label}/>{:else if n.event||n.dir}<Icon name={n.event?'History':'Folder'}/>{/if}
 <div class="nodeCopy"><div class="nodeTitle">{labels.get(n.id)}</div>{#if note}<div class="nodeNote" class:warn={!!issue}>{note}</div>{/if}</div>
 {#if n.lock}<Icon name="LockKeyhole" size={13}/>{/if}
 {#if parents.has(n.id)}<button class="quiet" title="折叠或展开" onpointerdown={e=>e.stopPropagation()} ondblclick={e=>e.stopPropagation()} onclick={e=>{if(e.detail<2)toggle(n,'fold')}}><Icon name={n.fold?'ChevronRight':'ChevronDown'} size={14}/></button>{/if}
 </div>
 {#if selected===n.id&&!n.lock&&!multi.size&&!selectedAux&&!activeFlow&&!linkFrom}
 {#each ['nw','ne','sw','se'] as corner}
 <button class="sizeHandle" tabindex="-1" title="拖动调整大小" data-corner={corner} style:--handle={Math.min(24,Math.max(9,12/scale))+'px'} onpointerdown={e=>startResize(e,n,corner)} ondblclick={e=>e.stopPropagation()}></button>
 {/each}
 {#if resizeDraft}<span class="sizeHint">{sizes.get(n.id)?.w||n.width} × {sizes.get(n.id)?.h||n.height}</span>{/if}
 {/if}
 <button tabindex="-1" class="flow-port" title="拖动连线" aria-label="拖动连线" onpointerdown={e=>beginLink(n,e)} onclick={e=>{e.stopPropagation();if(e.detail===0)beginLink(n)}} ondblclick={e=>e.stopPropagation()}><MoveRight size={14}/></button>
 </div>
 {/each}
 </div>
 {#if styling}
 <StylePanel left={!activeFlow&&!selectedAux&&ox+cur.x*scale>stage.clientWidth/2} size={sizes.get(cur.id)} line={!!(activeFlow||selectedAux||pickedLines.size&&!multi.size)} {decor} apply={applyStyle} close={()=>{styling=false;stageFocus()}}/>
 {/if}
 {#if marquee}<div class="marquee" style:left={marquee.left+'px'} style:top={marquee.top+'px'} style:width={marquee.w+'px'} style:height={marquee.h+'px'}></div>{/if}
 {#if selectedCaption&&showCaption}
  <div class="captionPanel" onpointerdown={e=>e.stopPropagation()} onwheel={e=>e.stopPropagation()}>
   <div class="row"><b class="grow">整理依据</b><button class="quiet" title="收起依据" onclick={()=>showCaption=false}><Icon name="X" size={16}/></button></div>
   {selectedCaption}
  </div>
 {/if}
 <div class="floating row" class:grouped onpointerdown={e=>e.stopPropagation()} oncontextmenu={e=>grouped?multiMenu(e):selectedAux?auxMenu(e,selectedAux):activeFlow?edgeMenu(e,activeFlow):nodeMenu(e,cur)}>
 {#if arranging&&multi.size>1}
 <div class="arrangeTools" bind:this={arrangePanel} role="group" aria-label="对齐与分布">
  {#each arrangements as [axis,mode,label,icon]}
   {@const disabled=mode==='space'&&multi.size<3}
   <button title={disabled?'等距分布需要至少 3 个节点':label} {disabled} onclick={()=>arrange(axis,mode)}>
    <svelte:component this={icon} size={17}/>{label}
   </button>
  {/each}
 </div>
 <button class="finishArrangement" title="完成对齐与分布" aria-keyshortcuts="Escape" onclick={()=>{arranging=false;stageFocus()}}><Icon name="Check" size={16}/>完成</button>
 {:else}
 {#if (selected||activeFlow||selectedAux||grouped)&&!marquee&&!linkFrom&&!reconnect}
 {#if selectedCaption}<button title="查看整理依据" aria-expanded={showCaption} onclick={()=>showCaption=!showCaption}><Icon name="BookOpen" size={16}/>依据</button>{/if}
 <button class:active={styling} title={activeFlow||selectedAux||pickedLines.size&&!multi.size?'连线样式':'节点样式'} aria-expanded={styling} onclick={showStyle}><Icon name="Palette" size={16}/>样式</button>
 {/if}
 {#if grouped}
 {#if multi.size>1&&!marquee}<button title="对齐与分布" onclick={showArrangement}><AlignStartVertical size={16}/>对齐</button>{/if}
 <b aria-live="polite">已选 {groupText}</b>
 {#if multi.has(root.id)}<small>保留中心节点</small>{/if}
 <button class="removeSelected" title="从画布移除所选节点和连线，资料关联保留" aria-keyshortcuts="Delete" onclick={()=>remove()}><Icon name="Trash2" size={15}/>移除所选 <small>Del</small></button>
 <button title="取消选择" onclick={()=>{clearSelection();stageFocus()}}>取消选择 <small>Esc</small></button>
 {:else if marquee||(!selected&&!activeFlow&&!selectedAux&&!linkFrom)}
 <small>{paths.some(p=>isPoint(p.f.from)||isPoint(p.f.to))?'拖入节点接回连线，或拖动空心圆改接':'框选节点和连线　·　中键平移　·　滚轮缩放'}</small>
 {:else if linkFrom}
 <MoveRight size={18}/><span class="ellipsis">{branchMode?'选择要挂到当前节点下的子主题':'选择目标节点'}</span><button title="取消连线" onclick={()=>{clearLink();stageFocus()}}>取消<small>Esc</small></button>
 {:else if selectedAux}
 <span>{selectedAux.startsWith('tree:')?'分支线':'资料关系线'}</span>
 {#if treeTarget}<button title="删除分支线" onclick={()=>disconnect(selectedAux)}><Icon name="Trash2"/>删除分支线</button>{/if}
 <button title="重置弯曲" disabled={!b.bends?.[selectedAux]} onclick={()=>setBend(null,selectedAux,null)}><Icon name="Undo2"/>重置弯曲</button>
 {:else if reconnect}
 <small>拖到节点连接，空白处放置 · Esc 取消</small>
 {:else if activeFlow}
 <span class="ellipsis endpoint">{endName(activeFlow.from,labels)}</span><MoveRight size={16}/><span class="ellipsis endpoint">{endName(activeFlow.to,labels)}</span>
 <button title="编辑连线" onclick={()=>editEdge()}><Icon name="Pencil"/><span class="ellipsis endpoint">{activeFlow.label||'添加文字'}</span></button>
 <button title="重置弯曲" disabled={!activeFlow.bend} onclick={()=>setBend(activeFlow,'',null)}><Icon name="Undo2"/><span class="endpoint">重置弯曲</span></button>
 <button title="反转方向" onclick={()=>reverseEdge(activeFlow)}><Icon name="RefreshCw"/></button>
 <button title="删除连线" onclick={()=>deleteEdge()}><Icon name="Trash2"/></button>
 {:else}
 <span class="ellipsis" style="max-width:135px">{labels.get(cur.id)}</span>
 <button class="connect" title="连接节点" onclick={()=>beginLink(cur)}><MoveRight size={17}/>连线</button>
 <button title="连接已有子主题" onclick={()=>beginLink(cur,null,true)}><Icon name="GitBranch" size={16}/>分支</button>
 <button title="改名 F2" onclick={()=>rename()}><Icon name="Pencil"/></button>
 <button title={cur.lock?'解除锁定':'锁定位置'} onclick={e=>{if(e.detail<2)toggle(cur,'lock')}}><Icon name={cur.lock?'LockKeyhole':'UnlockKeyhole'}/></button>
 {#if details&&!available(details)}<button onclick={()=>relocate(null,details)}>重新定位原件</button>{:else if details}<button onclick={()=>go(p.id,1,details.id)}>详情</button><button title="建立资料关系" onclick={()=>relate(details)}>建立关系</button>{/if}
 {#if cur.file&&!details}<button onclick={()=>openNode(cur)}>恢复引用</button>{/if}
 {#if cur.studyId}<button onclick={()=>openNode(cur)}>查看研究阶段</button>{/if}
 {#if cur.event}<button onclick={()=>openNode(cur)}>{eventById.get(cur.event)?.removed?'恢复事件':'查看事件'}</button>{/if}
 {#if cur.dir}<button onclick={()=>openNode(cur)}>在资料页查看</button>{/if}
 {#if cur!==root}<button title="移除节点" onclick={e=>{if(e.detail<2)remove()}}><Icon name="Trash2"/></button>{/if}
 {/if}
 {/if}
 </div>
 </div></div>
 </div>
<style>
.work,.area,.stagebox{flex:1;min-height:0;min-width:0;display:flex}.work{flex-direction:column}.bar{padding:9px 14px;background:var(--panel);border-bottom:1px solid var(--rule);overflow:auto;gap:5px}.bar input,.bar select{width:132px;flex-shrink:1}.bar button,.floating button{padding:0 8px}.shelf{padding:10px;background:var(--panel);border-right:1px solid var(--rule);overflow:auto}.shelf>button{width:100%;justify-content:start;font-size:13px}.shelf .switch{display:flex}.switch button{flex:1}.stagebox{position:relative;overflow:hidden;background-image:radial-gradient(var(--rule) 1px,transparent 1.3px);background-size:18px 18px;cursor:crosshair}.world.glide{transition:transform .28s cubic-bezier(.2,.88,.2,1)}.world{position:absolute;transform-origin:0 0}.node{display:flex;align-items:center;gap:7px;position:absolute;transform:translate(-50%,-50%);border:1px solid var(--rule);border-radius:8px;background:var(--panel);padding:10px 14px;max-width:225px;width:max-content;cursor:move;font-weight:500}.node.chosen{outline:2px solid var(--accent);outline-offset:3px}.node.center{background:#17675f;color:white;font-size:17px;padding:12px 16px}.node button{height:20px;padding:0}.floating{position:absolute;bottom:14px;left:50%;transform:translateX(-50%);background:var(--panel);padding:6px 10px;border-radius:10px;border:1px solid var(--rule);box-shadow:0 4px 18px #223c3210;cursor:default}
.work{container-type:inline-size;position:relative}
 .captionPanel{position:absolute;bottom:74px;left:50%;transform:translateX(-50%);z-index:5;max-height:40%;width:min(460px,90%);overflow:auto;white-space:pre-wrap;overflow-wrap:anywhere;user-select:text;cursor:text;padding:12px 16px;border-radius:14px;background:var(--panel);border:1px solid var(--rule);box-shadow:0 10px 28px #182b4024;line-height:1.65;font-size:13px}
 .captionPanel button{width:24px;height:24px;padding:0}
 .checkBoard[aria-pressed=true]{background:var(--sel);color:var(--accent)}
 @container(max-width:840px){.bar .checkBoard{display:none}}
.bar{flex-shrink:0}
.bar input,.bar select{min-width:98px}
 .nodeFind{position:relative;min-width:98px;width:132px}
 .bar .nodeFind input{width:100%;min-width:0}
 .bar .nodeFind input.counted{padding-right:50px}
 .nodeFind small{position:absolute;right:7px;top:50%;transform:translateY(-50%);font-size:11px;pointer-events:none;font-variant-numeric:tabular-nums}
 .nodeFind .miss{color:var(--danger)}
 .boardNote{position:relative;min-width:0}
 .boardNote small{position:absolute;inset-inline:3px;top:50%;transform:translateY(-50%);color:var(--accent)}
 @container(max-width:800px){.nodeFind{width:105px;min-width:90px}}
 @container(max-width:745px){.nodeFind{flex:1 1 100px}.boardNote small{clip-path:inset(50%)}}
.shelf{flex-shrink:0}
 .divider{position:relative;z-index:2;display:flex;align-items:center;justify-content:center;cursor:col-resize;touch-action:none;width:8px;margin:0 -4px;color:var(--muted)}
 .divider:before{content:'';position:absolute;inset-block:0;width:2px}
 .divider:is(:hover,:focus-visible,:active):before{background:var(--accent)}
 .divider :global(svg){background:var(--bg);border-radius:4px;height:24px;position:relative}
 .shelf.library{display:flex;flex-direction:column}
 .library>.switch,.shelfFoot,.shelfSearch{flex:none}
 .shelfSearch{position:relative;display:flex;align-items:center;margin:10px 0 0;color:var(--muted)}
 .shelfSearch input{width:100%;padding:0 26px 0 29px;height:31px;font-size:12px}
 .shelfSearch > :global(svg){position:absolute;left:9px;pointer-events:none}
 .shelfSearch button{position:absolute;right:1px;width:26px;height:27px;padding:0}
 .supplement{max-height:26%;flex:none;overflow-y:auto}
 .supplement:not(:empty),.shelfFoot{border-top:1px solid var(--rule);margin-top:6px}
 .supplement .caption{margin:9px 8px 3px}
 .supplement button,.shelfFoot button{width:100%;padding:0 8px;justify-content:start;font-size:13px}
 .supplement button{cursor:grab}
 .shelfFoot small{display:block;font-size:11px;padding:0 8px 3px}
 .dragLabel{display:flex;align-items:center;max-width:300px;gap:8px;padding:9px 12px;pointer-events:none}
 .dragLabel.ready{background:var(--accent);color:white}
 .stagebox.receiving{box-shadow:inset 0 0 0 2px var(--accent);background-color:color-mix(in srgb,var(--sel) 35%,transparent)}
.shelf .switch button{padding:0 4px}
.shelf button.material-link{height:auto;display:grid;grid-template-columns:minmax(0,1fr);justify-items:start;gap:2px;padding:9px;margin:7px 0;text-align:left}
.material-link span{max-width:100%}
.material-link small,.floating .connect{color:var(--accent);font-weight:600}
.flow,.aux{cursor:grab}
.aux:is(.active,:hover)>path:first-of-type:not(.relation-hit),.aux:is(.active,:hover) .relation-hit+path{opacity:1;stroke-width:3.4;filter:drop-shadow(0 0 3px var(--sel))}
.aux text{pointer-events:all}
.branch-hit,.relation-hit{pointer-events:stroke;stroke:transparent;fill:none}
.endpoint-handle{pointer-events:all;stroke:var(--accent);stroke-width:2;fill:var(--panel);cursor:crosshair}
.endpoint-handle.loose{fill:var(--panel);stroke:var(--flow-color);stroke-width:2.4;filter:drop-shadow(0 1px 3px #0002)}
.endpoint-handle:hover,.receiving .endpoint-handle.loose{fill:var(--flow-color);stroke:var(--panel)}
.flow.active .flow-path{filter:drop-shadow(0 0 3px var(--sel))}
.flow.faded{opacity:.25}
.bending,.bending .flow,.bending .aux{cursor:grabbing}
.linking :is(.aux text,.branch-hit,.relation-hit,.endpoint-handle){pointer-events:none}
.editing .node.linked .flow-port{visibility:hidden;pointer-events:none}
.flow-path{fill:none;stroke:var(--flow-color);stroke-width:2.1;opacity:.82}
.flow-hit{pointer-events:stroke;fill:none;stroke:transparent}
.flow-label{font-size:13px;fill:var(--flow-color);font-weight:600;paint-order:stroke;stroke:var(--bg);stroke-width:8;stroke-linejoin:round;pointer-events:all}
.flow:hover .flow-path,.flow.active .flow-path{opacity:1;stroke-width:3.2}
.flow.active .flow-label,.flow:hover .flow-label{stroke:var(--sel);stroke-width:10;fill:var(--ink)}
.stagebox{touch-action:none;user-select:none}
.stagebox.hand,.stagebox.hand .node{cursor:grab}
.stagebox.panning,.stagebox.panning :global(*){cursor:grabbing!important}
.marquee{position:absolute;pointer-events:none;box-sizing:border-box;border:1px solid var(--accent);border-radius:4px;background:color-mix(in srgb,var(--accent) 12%,transparent);box-shadow:inset 0 0 0 1px #ffffff30}
.node{touch-action:none}
.node.linked{border-color:var(--accent)}
.node.target{outline:3px solid var(--accent);outline-offset:4px}
.node[data-kind=step]{min-width:134px;justify-content:center;border-color:color-mix(in srgb,var(--accent) 45%,var(--panel));border-radius:9px}
.node[data-kind=start][data-shape=""],.node[data-kind=end][data-shape=""]{min-width:90px;justify-content:center;border-radius:30px;padding:9px 22px;background:var(--sel);border:1px solid var(--accent);color:var(--accent)}
.node[data-kind=end][data-shape=""]{background:var(--solid,var(--accent));color:white}
.node:is([data-shape=diamond],[data-shape=""][data-kind=decision]){background:transparent;box-shadow:none;border:none;outline:none;width:180px;height:94px;justify-content:center;padding:0 32px;color:var(--ink)}
.decision-shape{position:absolute;left:0;top:0;z-index:-1;fill:color-mix(in srgb,#ffbd50 16%,var(--panel));stroke:color-mix(in srgb,#d89130 70%,var(--panel));stroke-width:1.7}
.node:is([data-shape=diamond],[data-shape=""][data-kind=decision]):is(.chosen,.target,.linked) .decision-shape{stroke:var(--accent);stroke-width:3}
.node[data-kind][data-shape=rect]{border-radius:2px}
 .node[data-kind][data-shape=round]{border-radius:13px}
 .node[data-kind][data-shape=pill]{border-radius:999px;padding-inline:20px}
 .node[data-kind][data-shape=oval]{border-radius:50%;padding:18px 25px}
 .node.tinted[data-shape][data-kind]{color:var(--node-ink);background:var(--node-fill);border-color:color-mix(in srgb,var(--node-ink) 15%,var(--node-fill))}
 .node.tinted[data-kind]:is([data-shape=diamond],[data-shape=""][data-kind=decision]){background:transparent}
 .node.tinted .decision-shape{fill:var(--node-fill)}
 .node.tinted button.quiet{color:inherit}
 .node[data-kind][data-shape]{min-width:0;max-width:none;min-height:0;box-sizing:border-box;justify-content:center;padding:0}
 .nodeBody{display:flex;align-items:center;justify-content:center;gap:6px;width:max-content;flex:none;line-height:1.32;text-align:center}
 .nodeBody :global(svg){flex:none}
 .nodeBody button.quiet{width:16px;flex:none;padding:0}
 .nodeCopy{min-width:min-content;overflow-wrap:anywhere;white-space:normal;text-wrap:balance}
 .nodeTitle{font:inherit}
 .nodeNote{font-size:clamp(11px,.78em,16px);margin-top:2px;opacity:.85}
 .node button.sizeHandle{position:absolute;width:var(--handle);height:var(--handle);min-width:0;min-height:0;padding:0;box-shadow:none;background:transparent;border:none;touch-action:none;transform:translate(-50%,-50%);z-index:3}
 .sizeHandle:before{content:'';position:absolute;inset:15%;border-radius:3px;background:var(--panel);border:1.6px solid var(--accent)}
 .sizeHandle:hover:before{background:var(--accent)}
 .sizeHandle[data-corner^=n]{top:0}.sizeHandle[data-corner^=s]{top:100%}
 .sizeHandle[data-corner$=w]{left:0}.sizeHandle[data-corner$=e]{left:100%}
 .sizeHandle[data-corner=nw],.sizeHandle[data-corner=se]{cursor:nwse-resize}
 .sizeHandle[data-corner=ne],.sizeHandle[data-corner=sw]{cursor:nesw-resize}
 .sizeHint{position:absolute;top:calc(100% + 10px);left:50%;transform:translateX(-50%);padding:3px 8px;white-space:nowrap;font-size:13px;border-radius:6px;color:var(--ink);background:var(--panel);border:1px solid var(--rule);pointer-events:none}
 .node .flow-port{position:absolute;right:-19px;top:50%;transform:translateY(-50%);width:24px;height:24px;border-radius:50%;border:2px solid var(--panel);background:var(--solid,var(--accent));color:white;cursor:crosshair;opacity:0;pointer-events:none}
.node:hover,.node.chosen{z-index:2}
.node:hover .flow-port,.node.chosen .flow-port{opacity:1;pointer-events:auto}
.node .flow-port:hover:not(:disabled){background:var(--ink);color:var(--panel)}
.linking .node,.stagebox.linking{cursor:crosshair}
.linking .node button{pointer-events:none}
.linking .node .flow-port{visibility:hidden;pointer-events:none}
.linking .flow-hit,.linking .flow-label{pointer-events:none}
.floating{z-index:4;width:max-content;max-width:calc(100% - 16px);gap:4px;overflow:auto}
.floating>.ellipsis{padding:0 6px}
.floating .removeSelected{color:var(--danger,#c13f49)}.floating .removeSelected:hover{background:color-mix(in srgb,currentColor 9%,transparent)}
.floating>b{white-space:nowrap;padding:0 5px}
 .stagebox{container-type:inline-size}
 .arrangeTools{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:3px}
 .floating .arrangeTools button{gap:5px}
 .floating .finishArrangement{color:var(--accent);background:var(--sel)}
 @container(max-width:660px){.floating.grouped small{display:none}}
 @container(max-width:505px){
  .floating.grouped>b{font-size:12px;overflow:hidden;text-overflow:ellipsis}
  .floating .arrangeTools button,.floating .finishArrangement{flex-direction:column;height:50px;gap:3px;padding:0 4px}
 }
 @container(max-width:405px){.floating.grouped{flex-wrap:wrap;justify-content:center}.floating.grouped>b{order:-1;width:100%;text-align:center}}
.endpoint{max-width:128px}
@container(max-width:960px){.bar button span{display:none}.bar{padding:8px}.bar button{padding:0 7px}}
@container(max-width:800px){.bar{gap:3px}.bar input,.bar select{width:105px;min-width:90px}.bar button{padding:0 5px}.shelf{padding:8px}.floating button{padding:0 5px}}
@container(max-width:700px){.bar{flex-wrap:wrap}.bar input{flex:1}.floating>.ellipsis{display:none}}
</style>
