<script>
 import {slide} from './slide.mjs'
 import {sourceLabel,pageFolder} from './explorerInteractions.mjs'
 import {onMount,tick,mount,unmount} from 'svelte'
 import {sketchBook} from './sketch.mjs'
 import {colors} from './themes'
 import {available,missingOriginal,browsingRoots} from './availability.mjs'
 import {operate} from './controlActions.mjs'
 import {inspectUI,interact} from './controlUI.mjs'
 import WindowControls from './WindowControls.svelte'
 import UpdateSettings from './UpdateSettings.svelte'
 import AgentSettings from './AgentSettings.svelte'
 import {directoryMap} from './directoryMap'
 import MoveFiles from './MoveFiles.svelte'
 import ProjectTree from './ProjectTree.svelte'
 import FolderArt from './FolderArt.svelte'
 import Appearance from './Appearance.svelte'
 import logo from '../art/icon.png'
 import Icon from './Icon.svelte'
 import FileIcon from './FileIcon.svelte'
 import Cover from './Cover.svelte'
 import SearchPanel from './SearchPanel.svelte'
 import Files from './Files.svelte'
 import Board from './Board.svelte'
 import Preview from './Preview.svelte'
 import Study from './Study.svelte'
 import {uid,types,stages,groups,fields,roles,relations,reverse,etypes,tabs,fmt,today,size,short,base,sourcePath,ext,match,split,board,create,appendRoots,call,flatten,diff} from './lib'
 let updateState
 function handleUpdate(next){
  if(next.phase==='ready'&&updateState?.phase!=='ready'&&updateState?.phase!=='installing')notify('FolioTrace '+next.next+' 已下载，可在设置中重启更新')
  updateState=next
 }
 function installUpdate(){
  if(busy||runningAgent)return notify('请等待当前任务完成')
  confirmBox('重启并更新','将退出 FolioTrace 并更新到 '+updateState.next+'。请先保存未提交的修改，关闭正在使用本程序的 MCP 客户端。更新会保留原位置和本地资料库。',async()=>{
   try{await call('updateInstall')}catch(e){failure(e)}
  })
 }
 let showProgress=false,filesView,dropTargets=new Map()
 let directories={},boardRequest=null,settingTab=0
 let data,versions=[],files=[],dir,storage,free,ready=false,fatal='',busy='',count=0,toast='',timer
 const media=window.matchMedia('(prefers-color-scheme: dark)')
 let osDark=media.matches,backList=[],future=[],jumping=false
 $: skin=modal==='设置'||modal==='外观'?draft:data?.settings||{}
 $: night=skin.mode==='跟随系统'?osDark:skin.mode?skin.mode==='深色':!!skin.dark
 const catColors=['#448f80','#bc8552','#7489c4','#9b78c8','#d06582','#359dc2','#78955e','#888e9d']
 const batchSize=25
 let pages={},batchPage=0,folded={},recordHit='',searchCategory=0
 function toggleRecord(id){folded={...folded,[id]:!folded[id]}}
 function toggleGroup(rows,collapse){
  const next={...folded}
  for(const row of rows)if(row.items.length)next[row.id]=collapse
  folded=next
 }
 function eventOrder(a,b,desc=true){
  if(!a.date||!b.date)return !a.date&&!b.date?b.recorded-a.recorded:a.date?-1:1
  return (desc?-1:1)*a.date.localeCompare(b.date)||b.recorded-a.recorded
 }
 $: picked=new Set(picks)
 $: catalog=indexFiles(files)
 $: snapshots=new Map(versions.map(v=>[v.id,new Set(v.items.map(i=>i.id))]))
 function indexFiles(list){
 const byProject=new Map(),byId=new Map()
 for(const x of list){
 if(!byProject.has(x.pid))byProject.set(x.pid,new Map())
 byProject.get(x.pid).set(x.id,x)
 if(!byId.has(x.id)||byId.get(x.id).hidden)byId.set(x.id,x)
 }
 return {byProject,byId}
 }
 let jumpToken=0,popup,cancelPrompt,libraries=[],expanded=false,onlyChanges=false
 let page='全部项目',pid='',cat='',tab=0,collapsed=false,order='最近使用',grouping='',selected='',checked=[],focusEvent='',sortDesc=true,filter='',boardId='',activeV='',context
 let modal='',draft={},query='',kind='',picks=[],form={},eventItems=[],estimate,searchBox,replaceFn,jobErrors=[],title='',msg='',answer,back='',ver='',include=false,showPaths=true,limit=100
 const nav=['全部项目','最近浏览','公共资料','已归档'],icons=['LayoutGrid','Clock3','LibraryBig','Archive']
 const notify=(s,ms=3800)=>{toast=s;clearTimeout(timer);timer=setTimeout(()=>toast='',ms)}
 function fileReport(message){
  if(filesView&&tab===1&&!modal)filesView.report(message)
  else notify(message,2200)
 }
 const failure=e=>notify(e.message||String(e))
 const save=()=>call('save',data)
 async function chooseLocation(){
  const target=await call('chooseLocation')
  if(!target)return
  confirmBox('更改资料库位置','将资料库、恢复库和版本快照复制到 '+target+'。校验通过后将重启 FolioTrace。原库保留为备份，关联的项目文件保持原位。',async()=>{
   try{await task('正在迁移资料库','moveLibrary',target)}catch(e){failure(e)}
  })
 }
 async function reload(all=true){
 let r=await call('load')
 if(!ready&&r.unresolvedMoves)notify('有 '+r.unresolvedMoves+' 份原件移动待核对，请连接原磁盘后重新扫描')
 data=r.data;data.cats.forEach((c,i)=>c.color??=catColors[i%catColors.length]);versions=r.versions;dir=r.dir;storage=r.base;libraries=r.libraries;free=r.free
 if(all)await refresh()
 }
 async function refreshFolders(){directories=await call('directories')}
 async function refresh(check=false){files=await call('files',check);await refreshFolders()}
 const book=sketchBook()
 async function renderSketch(project,map,max_size){
  const target=document.createElement('div')
  target.inert=true
  target.setAttribute('aria-hidden','true')
  target.style.cssText='position:fixed;inset:0 auto auto -24000px;display:flex;width:1600px;height:960px;pointer-events:none'
  document.querySelector('.shell').append(target)
  let view
  try{
   const pf=files.filter(f=>f.pid===project.id&&!f.hidden)
   const props={p:{...project,boards:[structuredClone(map)],removedBoards:[]},pf,onlineFiles:pf.filter(f=>available(f)),
    data,versions,directories,roots:project.roots,save:()=>{},notify:()=>{}}
   view=mount(Board,{target,props})
   await tick();await document.fonts.ready;await tick()
   const shot=await view.screenshot({mode:'full',max_size,draft:true})
   return {...shot,audit:view.reviewBoard()}
  }finally{
   if(view)await unmount(view)
   target.remove()
  }
 }
 let lastAgent=0,enabled=false,activity=[],runningAgent='',agentView,agentPanel=false
 async function toggle(on){
  try{enabled=await call('agentConfigure',on);book.clear();lastAgent=0;agentPanel=false;notify(enabled?'已开启 Agent 直接控制':'已停止接收新指令')}catch(e){failure(e)}
 }
 function agentState(){
  return {page:pid?tabs[tab]:page,project_id:pid,project:p?.name,selected,checked,focusEvent,activeV,modal,busy,menu:!!context,board:tab===2?agentView?.selection():undefined,notice:toast,latest:activity[0]}
 }
 async function agentShow(id,view,target='',map,resetHistory=false){
  if(!id){home();return}
  if(view===2)boardRequest={boardId:map||project(id).boards[0]?.id,nodeId:target,resetHistory}
  await go(id,view,target)
  await tick()
 }
 async function remote({token,key,input:q,label}){
  let value,error='',entry
  const brief=['ui','state','activity','list_projects','project','board','files','folders','board_audit','board_sketch','project_brief'].includes(key)
  try{
   if(!ready||!await call('agentCheck',token))throw Error('窗口未就绪或已断开')
   lastAgent=Date.now()
   if(busy&&!brief&&key!=='interact')throw Error('窗口正在'+busy)
   if(!brief){
    const pr=projects.find(x=>x.id===q.project_id),map=pr?.boards.find(b=>b.id===q.board_id)
    const object=q.name||q.title||q.label||map?.nodes.find(n=>n.id===q.node_id)?.label||catalog.byProject.get(q.project_id)?.get(q.file_id||q.file_ids?.[0])?.name||pr?.events.find(e=>e.id===q.event_id)?.title||map?.flows?.find(f=>f.id===q.flow_id)?.label||map?.name||q.relative||q.page||q.action||''
    const action=({board_screenshot:'截取画布',save_sketch:'保存专题图',research_map:'绘制研究过程',branch:'编辑分支',board_action:'操作画布',move_library:'迁移资料库',purge_project:'永久删除项目记录',node:'编辑节点',flow:'编辑连线',event:'更新事件',update_project:'修改项目',create_project:'新建项目',update_files:'修改资料',interact:'操作界面',disk:'操作原件',canvas:'修改画布',navigate:'切换页面',read_sources:'阅读资料',group:'修改分组',category:'修改分类',relation:'修改关联',bind:'关联原件',unbind:'解除关联',snapshot:'版本快照',preview:'预览资料'})[key]||label.split('，')[0]
    const verb=({move:'移动',rename:'改名',trash:'回收',mkdir:'新建目录',import:'导入',create:'新建',remove:'移除',layout:'排版',restore:'恢复'})[q.action]
    runningAgent=[verb||action,pr?.name,object].filter(Boolean).join(' · ')
    entry={text:runningAgent,time:new Date().toLocaleTimeString('zh-CN',{hour12:false}),status:'执行中'}
    activity=[entry,...activity.slice(0,79)]
    await tick()
   }
   if(key==='board_screenshot'){
    if(modal)throw Error('请先关闭对话框')
    const id=q.project_id||pid,pr=projects.find(a=>a.id===id&&!a.removed)
    const current=pid===id&&tab===2?agentView?.selection().board_id:null
    const map=q.board_id||current||pr?.boards[0]?.id
    if(!pr?.boards.some(b=>b.id===map))throw Error('请选择有效项目和画布')
    if(map!==current)await agentShow(id,2,'',map)
    await tick()
    if(agentView?.selection().board_id!==map)throw Error('画布已切换，请重试')
    value=await agentView.screenshot(q)
   }
   else if(key==='state')value=agentState()
   else if(key==='activity')value=activity
   else if(key==='ui')value={...inspectUI(q),state:agentState()}
   else if(key==='interact'){
    if(q.paths)await call('agentPaths',token,q.paths)
    try{
     value=await interact(q)
     await new Promise(ok=>setTimeout(ok,90))
     if(entry)entry.text=({click:'点击',double:'双击',context:'右键',key:'按键',scroll:'滚动',drag:'拖动',fill:'输入',select:'选择',focus:'聚焦',toggle:'切换'})[q.action]+' · '+value.control
     value.state=agentState()
    }finally{if(q.paths)await call('agentPaths',token,[])}
   }else if(key==='navigate'){
    if(modal&&modal!=='查看资料')throw Error('请先处理当前弹窗')
    if(modal)close()
    const index=['home','recent','public','archived','removed'].indexOf(q.page)
    if(index>=0)home([...nav,'已移除'][index])
    else if(q.page==='settings')settings()
    else if(q.page==='appearance'){draft=structuredClone(data.settings);modal='外观'}
    else if(q.page==='search'){find();query=q.query||''}
    else{
     const id=q.project_id||pid,pr=project(id)
     if(!pr||pr.removed)throw Error('请选择有效项目')
     const view=['overview','files','board','history','versions'].indexOf(q.page)
     if(view===2){
      const b=q.board_id?pr.boards.find(b=>b.id===q.board_id):pr.boards[0]
      if(!b||q.node_id&&!b.nodes.some(n=>n.id===q.node_id))throw Error('画布或节点不存在')
     }
     await agentShow(id,view,q.file_id||q.node_id||q.event_id||q.version_id,q.board_id)
    }
    await tick();value=agentState()
   }else{
    value=await operate(key,q,{token,book,renderSketch,data,files,directories,versions,modal,inspect,currentReview:(id,map)=>pid===id&&tab===2&&agentView?.selection().board_id===map?agentView.reviewBoard():null,show:(id,view,target,map)=>agentShow(id,view,target,map,true),task,boardAction:async(id,map,q)=>{
       if(pid!==id||tab!==2||agentView?.selection().board_id!==map)await agentShow(id,2,'',map)
       await tick();return agentView.command(q)
     },
     commit:async()=>{data=data;await save()},refresh:()=>reload(),folder:async(root,path)=>{await tick();await filesView?.revealImport(root,path)}})
   }
  }catch(e){error=e.message||String(e)}
  finally{
   if(entry){
    entry.status=error?'失败':'已执行'
    if(error)entry.text+=' · '+error.slice(0,160)
    activity=[...activity];runningAgent=''
   }
   await tick()
   await call('agentFinish',token,value??null,error)
  }
 }
 onMount(()=>{
 media.addEventListener('change',e=>osDark=e.matches)
 window.addEventListener('native-drag',({detail:d})=>{
  if(d.kind==='enter')context=null
  const dest=filesView?.outsideDrag(busy||modal?{kind:'leave'}:d)
  if(d.kind==='drop')dropTargets.set(d.id,{dest,pid,tab,modal,busy})
 })
 window.addEventListener('native-drop',({detail:r})=>{
  const target=dropTargets.get(r.dropId)
  dropTargets.delete(r.dropId)
  if(r.error)return notify(r.error)
  if(target&&(target.busy||target.pid!==pid||target.tab!==tab||modal!==target.modal||busy))return notify('当前页面已变化或正忙，请重新拖入')
  if(target?.dest?.blocked)return notify(target.dest.blocked)
  if(target?.dest?.choose){
   draft={entries:r.value};modal='选择复制位置';return
  }
  if(target?.dest)return importExternal(target.dest.root,target.dest.prefix,r.value)
  attachDrop(r)
 })
 document.addEventListener('scroll',e=>{if(context&&!popup?.contains(e.target)&&!e.target.closest?.('.dirViewport,.filelist,.inspector'))context=null},true)
  window.desk.progress(r=>{
 if(r.update){handleUpdate(r.update);return}
 if(r.control){remote(r.control).catch(failure);return}
 if(r.changed){if(r.changed===pid)scheduleRefresh();return}
 if(r.watchError){if(r.watchError===pid){watching=false;scheduleRefresh()}return}
 count=r.count;if(busy==='索引资料'&&count===25)refresh()})
 window.addEventListener('unhandledrejection',e=>{failure(e.reason);e.preventDefault()})
 openLibrary()
 })
 let opening=false
 async function openLibrary(){
  if(opening||ready)return
  opening=true;fatal=''
  try{
   const deadline=Date.now()+15000
   for(;;){
    try{await reload();break}
    catch(e){
     if(e.message!=='资料库正忙，请稍后重试')throw e
     if(Date.now()>=deadline){fatal='暂时无法打开项目，请稍后再试。';return}
     await new Promise(resolve=>setTimeout(resolve,450))
    }
   }
   ready=true
   call('checkRoots').then(changed=>{if(changed)scheduleRefresh()}).catch(failure)
   call('updateStatus').then(handleUpdate).catch(failure)
   call('agentSettings').then(s=>enabled=s.enabled).catch(failure)
  }catch(e){fatal=e.message||String(e)}
  finally{opening=false}
 }
 async function task(label,key,...args){
 if(busy)throw Error('请等待当前任务结束')
 busy=label;count=0
 const progress=setTimeout(()=>showProgress=true,240)
 try{return await call(key,...args)}finally{clearTimeout(progress);showProgress=false;busy=''}
 }
 $: projects=data?.projects||[]
 $: cats=flatten(data?.cats||[]).map(c=>({...c,color:c.color||catColors[data.cats.findIndex(a=>a.id===c.id)%catColors.length]}))
 $: p=projects.find(a=>a.id===pid)
 let watchKey='',watching=false,syncTimer
 function scheduleRefresh(){
 clearTimeout(syncTimer)
 const projectId=pid
 syncTimer=setTimeout(()=>{
 if(projectId!==pid)return
 if(busy||modal||context||filesView?.isDragging())return scheduleRefresh()
 refresh().catch(failure)
 },180)
 }
 async function watchProject(key,id){
 if(watchKey===key)return
 watchKey=key;watching=false
 try{const active=await call('watch',id);if(watchKey===key)watching=active}catch(e){failure(e)}
 }
 $: if(ready)watchProject(JSON.stringify([pid,p?.roots,data.settings.ignore]),pid)
 $: references=files.filter(a=>a.pid===pid&&!a.hidden)
 $: browsable=files.filter(a=>!a.hidden&&available(a))
 $: pf=browsable.filter(a=>a.pid===pid)
 $: visibleRoots=browsingRoots(p?.roots||[],pf,directories)
 $: existing=new Set(pf.map(a=>a.id))
 $: if(selected&&!existing.has(selected))selected=''
 $: if(checked.some(id=>!existing.has(id)))checked=checked.filter(id=>existing.has(id))
 $: pv=versions.filter(v=>v.pid===pid)
 $: deliveries=pid?data.exports.filter(x=>x.pid===pid):[]
 $: current=pf.find(a=>a.id===selected)
 $: tree=cat?[cat,...flatten(data.cats,cat).map(c=>c.id)]:[]
 $: cards=projects.filter(a=>page==='已移除'?a.removed:!a.removed&&!!a.archived===(page==='已归档')&&(!cat||tree.includes(a.cat))).sort((a,b)=>Number(!!b.pin)-Number(!!a.pin)||(order==='名称'?a.name.localeCompare(b.name,'zh-CN'):order==='创建时间'?b.created-a.created:(b.visited||b.created)-(a.visited||a.created)))
 $: sections=partition(cards,grouping)
 $: recents=(data?.recent||[]).filter(x=>{
  const a=catalog.byProject.get(x.pid)?.get(x.id)
  return a&&!a.hidden&&available(a,x.ver)&&projects.some(pr=>pr.id===x.pid&&!pr.removed)
 })
 $: history=p?.events.filter(e=>tab===3&&filter==='已移除'?e.removed:!e.removed&&(tab!==3||!filter||e.type===filter)).sort((a,b)=>eventOrder(a,b,tab!==3||sortDesc))||[]
 $: records=tab===3?history:pv
 $: allFolded=records.every(row=>!row.items.length||folded[row.id])
 $: foldable=records.filter(row=>row.items.length).length
 $: allPub=Array.from(new Set(data?.public||[])).map(id=>catalog.byId.get(id)).filter(a=>a&&!a.hidden&&available(a))
 $: pool=['关联资料','引用已有资料','建立关系','选择快照资料'].includes(modal)?browsable.filter(x=>(modal==='引用已有资料'?x.pid!==pid&&!project(x.pid)?.removed&&!existing.has(x.id):x.pid===pid&&x.id!==draft.exclude)&&match(query,x.name,x.alias,x.tags,x.rel,project(x.pid)?.name,data.public.includes(x.id)?'公共资料':'')):[]
 function project(id){return data.projects.find(x=>x.id===id)}
 function file(id,pr=pid){return catalog.byProject.get(pr)?.get(id)||catalog.byId.get(id)}
 function partition(cards,k){
 let out=new Map()
 for(let a of cards){
 let key=k==='单位'?a.fields.find(x=>x.name==='委托单位')?.value||'未填写单位':k==='年份'?fmt(a.created).slice(0,4)+' 年':a.pin?'置顶项目':'项目'
 if(!out.has(key))out.set(key,[]);out.get(key).push(a)
 }
 return [...out]
 }
 function location(){
  const board=pid&&tab===2?agentView?.selection():null
  const directory=pid&&tab===1?filesView?.locationState():undefined
  const record=pid&&(tab===3||tab===4)?{filter,sortDesc,folded,pages,recordHit}:undefined
  const scroll=document.querySelector('main > section.page')?.scrollTop
  return {pid,page,cat,tab,selected,focusEvent,activeV,directory,boardId:board?.board_id,nodeId:board?.node_ids[0],record,scroll}
 }
 function remember(){
 if(jumping)return
 const a=location(),last=backList.at(-1)
 if(!last||JSON.stringify(last)!==JSON.stringify(a))backList=[...backList.slice(-59),a]
 future=[]
 }
 async function navigate(next=false){
  const dest=(next?future:backList).at(-1)
  if(!dest||modal)return
  if(next){future=future.slice(0,-1);backList=[...backList,location()]}
  else{backList=backList.slice(0,-1);future=[...future,location()]}
  const target=dest.pid&&project(dest.pid)
  jumping=true
  try{
   if(!target||target.removed){
    home(dest.page,cats.some(c=>c.id===dest.cat)?dest.cat:'')
    if(!dest.pid)await restoreScroll(dest)
    return
   }
   if(dest.tab===2){
    const board=target.boards.find(b=>b.id===dest.boardId)
    boardRequest={boardId:board?.id||target.boards[0]?.id,nodeId:board?dest.nodeId:''}
   }
   const id=dest.tab===1&&!dest.directory?dest.selected:''
   const pending=go(dest.pid,dest.tab,id)
   if(dest.record){
    ;({filter,sortDesc,folded,pages,recordHit}=dest.record)
    focusEvent=dest.focusEvent;activeV=dest.activeV
   }
   pending.catch(failure)
  }finally{jumping=false}
  if(dest.scroll!=null)await restoreScroll(dest)
  if(dest.directory){
   await tick()
   if(pid===dest.pid&&tab===1)await filesView?.restoreLocation(dest.directory)
  }
 }
 async function restoreScroll(dest){
  await tick()
  if(pid===dest.pid&&(!pid||tab===dest.tab))document.querySelector('main > section.page')?.scrollTo({top:dest.scroll||0,behavior:'instant'})
 }
 function home(label='全部项目',c=''){
 if(pid||label!==page||cat!==c)remember()
 expanded=false;pid='';cat=c;page=label;selected='';checked=[];modal='';context=null
 }
 async function go(id,view,id2='',itemId=''){
 let a=project(id);if(!a)return
 if(a.removed)return confirmBox('恢复项目','“'+a.name+'”已移除。恢复并打开此项目？',async()=>{await restoreProject(a);go(id,view,id2)})
 if(view===1&&id2){
 const f=files.find(x=>x.pid===id&&x.id===id2)
 if(!f)return notify('未找到项目中的资料引用')
 if(f.hidden>=2)return notify('此来源已解除关联，可在「关联资料」重新添加')
 if(f.hidden)return confirmBox('恢复引用','“'+(f.alias||f.name)+'”已从项目移除。恢复引用并定位？',async()=>{await call('info',id,[id2],{hidden:0});await refresh();go(id,view,id2)})
 if(!available(f))return inspect(f,null)
 jumpToken++
 }
 if(view===3&&id2){
 const ev=a.events.find(x=>x.id===id2)
 if(ev?.removed)return confirmBox('恢复事件','恢复“'+ev.title+'”并在历程中查看？',async()=>{await update(ev,'removed',false);go(id,view,id2)})
 }
 if(id!==pid)revealCat(a.cat)
 expanded=false
 if(id!==pid||view!==tab||id2)remember()
 pid=id;page='全部项目';tab=view??a.view??0;selected=tab===1?id2:'';focusEvent=tab===3?id2:'';activeV=tab===4?id2:'';filter='';checked=[];modal='';context=null
 recordHit=''
 if(id2&&(tab===3||tab===4)){
  if(folded[id2])toggleRecord(id2)
  if(itemId){
   const record=tab===3?a.events.find(e=>e.id===id2):versions.find(v=>v.pid===id&&v.id===id2)
   const pos=record?.items.findIndex(i=>i.id===itemId)??-1
   if(pos>=0){pages={...pages,[id2]:Math.floor(pos/batchSize)};recordHit=itemId}
  }
 }
 a.visited=Date.now();a.view=tab;data=data;await save()
 if(id2&&id===pid&&view===tab)await jump(id2)
 }
 async function jump(id){
  await tick()
  const record=document.getElementById('item'+id)
  const hit=record?.querySelector('.recordHit')
  if(!record)return
  const area=record.closest('.page')
  const room=area?area.clientHeight-(area.querySelector('.recordTools')?.offsetHeight||0)-16:0
  const tall=record.clientHeight>room
  const target=tall&&hit?hit:record
  target.scrollIntoView({block:!hit&&tall?'start':'center',behavior:'instant'})
 }
 async function goFolder(key,boardId,nodeId){
  const id=pid
  if(boardId)boardRequest={boardId,nodeId}
  await go(id,1)
  await tick()
  if(pid===id&&tab===1)await filesView?.openDirectory(key)
 }
 function changeTab(i){if(i!==tab){remember();checked=[];selected='';recordHit=''}tab=i;p.view=i;filter='';save()}
 async function update(a,key,value){a[key]=value;data=data;await save()}
 let allowBlank=false
 function promptBox(label,value,cb,desc='',blank=false){
 allowBlank=blank
 back=modal;modal='填写';title=label;msg=desc;answer=value;replaceFn=cb;focus()
 }
 function confirmBox(label,desc,cb){
 back=modal;modal='确认';title=label;msg=desc;replaceFn=cb
 }
 function close(){
 if(busy)return
 if(modal==='填写'){cancelPrompt?.();cancelPrompt=null}
 modal=['填写','确认'].includes(modal)?back:modal==='关联资料'?'记录事件':modal==='选择快照资料'?'保存快照':''
 context=null
 }
 function accept(){if(busy)return;let fn=replaceFn;cancelPrompt=null;close();fn(answer?.trim())}
 async function focus(){await tick();searchBox?.focus();searchBox?.select()}
 function revealCat(id){
 let c
 while(id&&(c=data.cats.find(a=>a.id===id))){c.folded=false;id=c.parent}
 }
 function fold(id,value){update(data.cats.find(c=>c.id===id),'folded',value)}
 function foldAll(value){data.cats=data.cats.map(c=>({...c,folded:value}));save()}
 function addCat(parent=''){
 draft={name:'',parent,color:catColors[cats.length%catColors.length]};modal='新建分类';focus()
 }
 function editCat(c){
 draft={id:c.id,name:c.name,parent:c.parent||'',color:c.color};modal='编辑分类';focus()
 }
 function validParent(id,parent,name){
 if(id&&(id===parent||flatten(data.cats,id).some(c=>c.id===parent))){notify('不能移到自己或下级分类中');return false}
 if(cats.some(c=>c.id!==id&&(c.parent||'')===parent&&c.name.trim()===name)){notify('此层级下已有同名分类');return false}
 return true
 }
 function commitCat(){
 const {id,parent,color}=draft,name=draft.name.trim()
 if(!name||!validParent(id,parent,name))return
 if(id)Object.assign(data.cats.find(c=>c.id===id),{name,parent,color})
 else data.cats.push({id:uid(),name,parent,color})
 revealCat(parent);data=data;save();close()
 }
 function moveCat(id,parent){
 const c=data.cats.find(x=>x.id===id)
 if(!c||(c.parent||'')===parent||!validParent(id,parent,c.name))return
 c.parent=parent;revealCat(parent);data=data;save()
 }
 function swapCats(a,b){
 const list=[...data.cats],i=list.findIndex(c=>c.id===a.id),j=list.findIndex(c=>c.id===b.id)
 ;[list[i],list[j]]=[list[j],list[i]];data.cats=list;save()
 }
 function deleteCat(c){
 if(cats.length<2)return notify('需要保留至少一个分类')
 if(cats.some(x=>x.parent===c.id)||projects.some(a=>a.cat===c.id))return notify('请先移走子分类和项目，包括已归档和已移除的项目')
 confirmBox('删除分类','删除空分类“'+c.name+'”？',()=>{
 data.cats=data.cats.filter(x=>x.id!==c.id)
 if(cat===c.id)cat=c.parent||''
 save()
 })
 }
 async function fromFolder(){
  const roots=await call('pick',true)
  if(!roots?.length)return
  editProject(null,true)
  draft.roots=roots
  draft.name=base(roots[0].p)
 }
 function editProject(a=null,attach=false,category=cat){
 draft=a?structuredClone(a):create(0,category||data.cats[0]?.id)
 draft.groupText=draft.groups.join('，');modal=a?'编辑项目':'新建项目';kind=attach?'绑定':'';estimate=null;focus()
 }
 function template(t){
 let sample=create(t,draft.cat)
 draft={...draft,type:t,stage:sample.stage,fields:sample.fields,groupText:sample.groups.join('，')}
 }
 function copyStructure(a){
 draft.groupText=a.groups.join('，');draft.fields=a.fields.map(x=>({...x,value:x.type==='多选'?[]:''}));draft.stage=a.stage
 }
 async function commitProject(){
 if(!draft.name.trim())return notify('请填写项目名称')
 draft.name=draft.name.trim();let isNew=modal==='新建项目',a=structuredClone(draft);if(isNew)a.groups=[...new Set(split(a.groupText))];delete a.groupText
 if(isNew){a.boards=[board('项目总图',a.name,a.groups)];data.projects.push(a)}
 else{let old=project(a.id),prev=old.name;Object.assign(old,a);const root=old.boards[0]?.nodes[0];if(root?.label===prev&&root.follow!==false)root.label=a.name}
 revealCat(a.cat);data=data;modal='';await save()
 if(isNew){await go(a.id,a.roots.length?1:a.view);if(a.roots.length)await scan()}
 }
 function detachRoot(r){
 const projectId=pid,editing=modal==='关联目录与文件'
 const noun=r.folder?'目录':'文件'
 const description='解除与“'+base(r.p)+'”的关联？\n'+r.p+'\n\n只从本项目移除该来源，不删除磁盘文件。其他目录覆盖的资料、其他项目、画布节点、历程和快照都会保留。'
 confirmBox('解除'+noun+'关联',description,async()=>{
  if(pid!==projectId)return
  try{
   const result=await task('解除关联','detach',projectId,r.id)
   if(editing){draft.roots=draft.roots.filter(a=>a.id!==r.id);estimate=null}
   await reload()
   const stillHere=id=>files.some(x=>x.pid===projectId&&x.id===id&&!x.hidden)
   if(selected&&!stillHere(selected))selected=''
   checked=checked.filter(stillHere)
   if(editing&&!draft.roots.length)close()
   notify('已解除关联，原件已保留'+(result.retained?' · '+result.retained+' 份资料仍有关联':''))
  }catch(e){failure(e)}
 })
 }
 function binding(){draft={roots:structuredClone(p.roots)};estimate=null;modal='关联目录与文件'}
 function openLinkedRoot(r){
  if(draft.roots.some(item=>!p.roots.some(a=>a.id===item.id)))return notify('有新添加的资料，请先确认并索引')
  if(!visibleRoots.some(a=>a.id===r.id))return notify('目录无法访问，请检查磁盘连接')
  return goFolder(r.id+':')
 }
 async function pick(folder,drop=null){
 let roots=drop||await call('pick',folder)
 if(modal==='新建项目'&&!draft.name&&roots?.[0]?.folder)draft.name=base(roots[0].p)
 draft.roots=appendRoots(modal==='新建项目'?null:p,draft.roots,roots);estimate=null
 }
 async function importExternal(root,prefix,sources=null,internal=false){
 if(busy||modal||!p)return
 const projectId=pid
 const entries=sources||await call('pick',false)
 if(!entries?.length||pid!==projectId||modal||busy)return
 const plan=await task('核对导入范围',internal?'planCopy':'planImport',pid,root,prefix,entries.map(x=>x.p))
 draft={...plan,root,prefix,internal}
 if(sources&&!plan.skipped&&!plan.merged)return commitImport()
 modal='复制到项目文件夹'
 }
 async function commitImport(){
 const {token,root,prefix,skipped}=draft
 let result
 try{result=await task('复制资料','importFiles',token)}
 catch(e){modal='';return notify((e.message||'复制未完成')+'，请刷新后重新选择')}
 modal='';checked=[];selected=''
 await refresh();await tick()
 await filesView?.revealImport(root,prefix,result.first)
 const summary='已复制 '+result.count+' 份文件，创建 '+result.folders+' 个文件夹'+(skipped?'，跳过 '+skipped+' 项':'')
 if(result.errors.length)errors(summary,result.errors)
 else fileReport(summary)
 }
 function attachDrop(r){
 if(r.error)return notify(r.error)
 if(busy||modal&&!['新建项目','关联目录与文件'].includes(modal))return notify('请完成当前操作后再拖入资料')
 if(!modal){if(!p)editProject(null,true);else binding()}
 pick(false,r.value)
 }
 async function dropFiles(e){
 e.preventDefault();if(!e.dataTransfer.files.length||!window.desk.drop)return
 attachDrop(await window.desk.drop(Array.from(e.dataTransfer.files)))
 }
  async function scan(){
 if(!p.roots.length)return binding()
 let id=pid
 let r
 try{r=await task('索引资料','scan',id,false)}finally{await reload()}
 if(r.errors.length)errors('部分路径未能读取',r.errors);else if(filesView&&tab===1)fileReport('刷新完成')
 }
 function errors(label,list){title=label;jobErrors=list;modal='任务详情'}
 async function relocate(r,a){
 let res=await call('map',a?.source||a?.pid||pid,r?.id,a?.id)
 if(res){draft=res;picks=res.matches.filter(x=>x.reason==='文件 ID 一致').map(x=>x.id);modal='重新定位'}
 }
 async function info(ids,patch){
 await call('info',pid,ids,patch);await refresh();if(patch.hidden){checked=[];selected=''}context=null
 }
 async function openFile(a,action='',v=a.ver){
 if(!a)return
 context=null
 await call('open',a.id,v,action)
 if(action==='path')return fileReport('已复制路径')
 if(!action){data.recent=[{pid:a.pid,id:a.id,time:Date.now(),ver:v},...data.recent.filter(x=>x.id!==a.id||x.pid!==a.pid)].slice(0,120);await save()}
 }
 function inspect(a,v=a.ver){draft={...a};ver=v;modal='查看资料';context=null}
 function addGroup(ids=[]){promptBox('新建资料分组','',async name=>{
 if(!p.groups.includes(name)){p.groups=[...p.groups,name];data=data}await save();if(ids.length)await info(ids,{addGroup:name})
 })}
 function renameGroup(name){
 return new Promise(resolve=>{
 promptBox('重命名分组',name,async s=>{
 try{if(s!==name){await call('renameGroup',pid,name,s);await reload()}resolve(s)}
 catch(e){failure(e);resolve('')}
 })
 cancelPrompt=()=>resolve('')
 })
 }
 function removeGroup(name){
 confirmBox('移除分组','移除“'+name+'”及其分组标记？项目资料、原件和快照会保留。',async()=>{
 await call('removeGroup',pid,name);await reload()
 })
 }
  function editFile(a){draft={...a,groups:a.groups||[]};modal='资料信息';context=null;focus()}
 function relate(a){draft={exclude:a.id,type:'生成自',locator:''};modal='建立关系';query='';picks=[];focus()}
 function reference(){query='';modal='引用已有资料';picks=[];draft={};focus()}
 function choose(mode){modal=mode;query='';picks=eventItems.map(x=>x.id);draft={};focus()}
 function item(id){return {id,role:'内部依据',locator:'',ver:file(id)?.ver||''}}
 function togglePick(key){picks=picks.includes(key)?picks.filter(x=>x!==key):[...picks,key]}
 async function chosen(){
 if(!picks.length&&['建立关系','引用已有资料'].includes(modal))return notify('请选择资料')
 if(modal==='建立关系'){
 for(let id of picks)if(!data.edges.some(e=>e.pid===pid&&e.a===draft.exclude&&e.b===id&&e.type===draft.type))data.edges.push({a:draft.exclude,b:id,type:draft.type,note:draft.locator,pid})
 data=data;await save();modal='';return
 }
 if(modal==='引用已有资料'){
 if(new Set(picks.map(x=>x.split(':')[1])).size!==picks.length)return notify('同一份资料请选择一个来源项目')
 for(const key of picks){
  const [source,id]=key.split(':')
  const a=catalog.byProject.get(source)?.get(id)
  const snapshot=missingOriginal(a)?a.ver:draft[key]||''
  const owner=snapshot?versions.find(v=>v.id===snapshot)?.pid:source
  await call('reference',pid,id,owner||source,snapshot)
 }
 await refresh();modal='';selected=picks[0]?.split(':')[1];jumpToken++;return
 }
 const prior=new Map(eventItems.map(x=>[x.id,x]))
 batchPage=0;eventItems=picks.map(id=>prior.get(id)||item(id))
 modal=modal==='关联资料'?'记录事件':'保存快照'
 }
 function eventEdit(e=null,ids=[]){
 form=e?structuredClone(e):{id:uid(),title:'',date:today(),type:'汇报',note:'',tags:'',recorded:Date.now(),precision:'日'}
 batchPage=0;eventItems=e?structuredClone(e.items):ids.map(item);modal='记录事件';focus()
 }
 async function commitEvent(){
 if(!form.title.trim())return notify('请填写标题')
 if(form.precision==='未知')form.date=''
 if(form.date&&form.date>today())return notify('发生日期不能晚于今天')
 form.retro=!!form.retro||!form.date||form.date<fmt(form.recorded)
 p.events=[{...form,items:eventItems},...p.events.filter(e=>e.id!==form.id)]
 pages={...pages,[form.id]:0};folded={...folded,[form.id]:false};recordHit='';focusEvent=form.id;filter='';modal='';changeTab(3);await jump(form.id)
 }
 function snap(e=null,ids=[]){
 form={title:e?.title||'版本 '+(pv.length+1),eventId:e?.id||''};batchPage=0;eventItems=e?structuredClone(e.items):ids.map(item);modal='保存快照';focus()
 }
 async function commitSnap(){
 let v=await task('保存并校验快照','snapshot',pid,form.title,form.eventId,eventItems)
 await reload(false);modal='';recordHit='';activeV=v.id;changeTab(4);await jump(v.id)
 }
 function deliver(v){batchPage=0;draft=v;picks=v.items.filter(a=>!a.source&&!a.formerSource&&a.role==='对外文件').map(a=>a.id);modal='生成交付包'}
 function find(category=0){searchCategory=typeof category==='number'?category:0;query='';modal='搜索'}
 function openResult(r){
  if(r.view===2){
   if(pid===r.pid&&tab===2&&!r.id)remember()
   boardRequest={boardId:r.boardId,nodeId:r.id}
  }
  return go(r.pid,r.view,r.id,r.itemId)
 }
 function keys(e){
 if(e.defaultPrevented||e.isComposing||e.keyCode===229)return
 if(filesView&&tab===1&&!busy&&!modal&&!context&&!agentPanel){
 filesView.fromProject(e)
 if(e.defaultPrevented)return
 }
 if(e.key==='F5'&&filesView&&tab===1&&!busy&&!modal&&!context){e.preventDefault();if(!e.repeat)scan();return}
 if(modal&&!busy&&!context&&!e.altKey&&!e.shiftKey&&e.ctrlKey&&(e.key==='Enter'||e.key.toLowerCase()==='s')){
  const submit=document.querySelector('.dialog button[data-quick-save]')
  if(submit){
   e.preventDefault()
   if(!e.repeat&&!submit.disabled)submit.click()
   return
  }
 }
 if(e.key==='F5'||e.ctrlKey&&['r','p','s'].includes(e.key.toLowerCase())){e.preventDefault();return}
 if(context){
 if(e.key==='Escape'||e.key==='Tab'){e.preventDefault();dismissMenu();return}
 if(['ArrowDown','ArrowUp','Home','End'].includes(e.key)){
 e.preventDefault()
 const nodes=[...popup.querySelectorAll('button')],i=nodes.indexOf(document.activeElement)
 nodes[e.key==='Home'?0:e.key==='End'?nodes.length-1:(i+(e.key==='ArrowDown'?1:-1)+nodes.length)%nodes.length].focus()
 }
 return
 }
 if(busy||!ready)return
 if(e.key==='Escape'&&agentPanel&&!modal){agentPanel=false;return}
 if(e.key==='Escape'){if(expanded&&!modal)expanded=false;else close();return}
 if(!modal&&e.altKey&&['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();navigate(e.key==='ArrowRight');return}
 if(!modal&&e.ctrlKey&&pid&&(tab===3||tab===4)&&e.key.toLowerCase()==='f'){e.preventDefault();find(tab+1);return}
 if(!modal&&e.ctrlKey&&pid&&/^[1-5]$/.test(e.key)){e.preventDefault();changeTab(+e.key-1);return}
 if(!modal&&e.ctrlKey&&e.key===','){e.preventDefault();settings();return}
 if(e.ctrlKey&&e.key.toLowerCase()==='k'&&!modal){e.preventDefault();find()}
 }
 async function menuAt(e,title,rows){
 e.preventDefault();e.stopPropagation()
 if(modal||busy)return
 const anchor=e.currentTarget===window?document.elementFromPoint(e.clientX,e.clientY):e.currentTarget
 if(!anchor)return
 const rect=anchor.getBoundingClientRect()
 const mouse=(e.type==='contextmenu'||e.type==='pointerup')&&(e.clientX||e.clientY)
 const x=mouse?e.clientX:rect.left,y=mouse?e.clientY:rect.bottom+4
 const items=rows.filter(r=>r===null||Array.isArray(r)).filter((r,i,all)=>r||i>0&&i<all.length-1&&all[i-1])
 if(!items.length)return
 const state={title,items,anchor}
 context=state
 await tick()
 if(context!==state||!popup)return
 popup.style.left=Math.max(8,Math.min(x,innerWidth-popup.offsetWidth-8))+'px'
 popup.style.top=Math.max(8,Math.min(y,innerHeight-popup.offsetHeight-8))+'px'
 popup.querySelector('button')?.focus({preventScroll:true})
 }
 function dismissMenu(){
 const anchor=context?.anchor
 context=null
 if(anchor?.isConnected)(anchor.matches('button,[tabindex]')?anchor:anchor.querySelector('button:not(:disabled)'))?.focus({preventScroll:true})
 }
 function categoryMenu(e,c){
 const siblings=cats.filter(x=>(x.parent||'')===(c.parent||'')),i=siblings.findIndex(x=>x.id===c.id)
 menuAt(e,c.name,[
 ['Pencil','编辑分类',()=>editCat(c)],['FolderPlus','新建子分类',()=>addCat(c.id)],['Plus','在此新建项目',()=>editProject(null,false,c.id)],null,
 i>0&&['ArrowUp','上移',()=>swapCats(c,siblings[i-1])],
 i>=0&&i<siblings.length-1&&['ArrowDown','下移',()=>swapCats(c,siblings[i+1])],null,
 ['Trash2','删除分类',()=>deleteCat(c),true]])
 }
 function restoreProject(a){
 notify('已恢复到'+(a.archived?'已归档':cats.find(c=>c.id===a.cat)?.name||'全部项目'))
 if(!a.archived)revealCat(a.cat)
 return update(a,'removed',false)
 }
 function removeProject(a){
 confirmBox('移除项目','确定移除“'+a.name+'”？可在侧栏「已移除」中恢复。原件、历程和快照都会保留。',()=>{
 update(a,'removed',true)
 if(pid===a.id)home()
 notify('项目已移除，可在侧栏恢复')
 })
 }
 function askPurge(a){
  if(!a.removed||modal||busy)return
  context=null;draft={id:a.id,name:a.name,boards:a.boards.length+(a.removedBoards?.length||0),events:a.events.length,versions:versions.filter(v=>v.pid===a.id).length}
  modal='永久删除项目'
 }
 async function purgeProject(){
  if(busy||modal!=='永久删除项目')return
  const id=draft.id
  busy='正在永久删除项目'
  try{
   await call('purgeProject',id)
   backList=backList.filter(x=>x.pid!==id);future=future.filter(x=>x.pid!==id)
   modal='';draft={}
   await reload()
   notify('项目已永久删除，磁盘文件已保留')
  }finally{busy=''}
 }
 function projectKey(e,a){
 if(e.target!==e.currentTarget||e.isComposing||modal||busy||e.repeat)return
 if(a.removed){if(e.key==='Delete'){e.preventDefault();askPurge(a)}return}
 if(e.key==='F2'){e.preventDefault();editProject(a)}
 if(e.key==='Delete'){e.preventDefault();removeProject(a)}
 }
 function projectMenu(e,a){
 menuAt(e,a.name,a.removed?[['Undo2','恢复项目',()=>restoreProject(a)],null,['Trash2','永久删除…',()=>askPurge(a),true]]:[
 a.id!==pid&&['FolderOpen','打开项目',()=>go(a.id)],
 ['Pencil','编辑项目',()=>editProject(a)],
 ['Pin',a.pin?'取消置顶':'置顶项目',()=>update(a,'pin',!a.pin)],null,
 ['Archive',a.archived?'取消归档':'归档项目',()=>{
 if(a.archived)revealCat(a.cat)
 update(a,'archived',!a.archived)
 if(pid===a.id)home()
 notify(a.archived?'已移至「已归档」':'已恢复到「全部项目」')
 }],
 ['Trash2','移除项目',()=>removeProject(a),true]])
 }
 function diskItems(a){
 if(a.batch)return a.batch
 if(a.folder)return [a]
 if(checked.length<=1||!checked.includes(a.id))return [a]
 const ids=new Set(checked);return pf.filter(x=>ids.has(x.id))
 }
 function writable(a){
 return a&&!a.status&&!a.source&&p?.roots.some(r=>r.folder&&r.id===a.root)
 }
 function copyable(a){
 return writable(a)||a&&!a.folder&&!a.status&&!a.source&&!a.ver&&p?.roots.some(r=>!r.folder&&r.id===a.root)
 }
 function diskRows(a,dest){
 const ok=diskItems(a).every(writable)
 return [ok&&['Scissors','剪切',()=>diskAction('cut',a),false,'Ctrl+X'],
 diskItems(a).every(copyable)&&['Copy','复制',()=>diskAction('copy',a),false,'Ctrl+C'],
 dest&&['ClipboardPaste','粘贴',()=>diskAction('paste',dest),false,'Ctrl+V'],
 ok&&[a.folder?'Folder':'File',a.folder?'重命名…':'重命名原件…',()=>diskAction('rename',a),false,'F2'],
 ok&&['Trash2','移到回收站',()=>diskAction('trash',a),true,'Del']]
 }
 async function diskAction(op,a,dest=null){
 if(!a||busy||modal)return
 const items=diskItems(a),paths=items.map(x=>x.p)
 if(['copy','cut','trash'].includes(op)&&!a.folder&&checked.includes(a.id)&&filesView?.hiddenSelection())return notify('请先取消隐藏项的勾选')
 if(op==='trash'&&items.length>500)return notify('每次最多移入回收站 500 项，请缩小选择范围')
 if(op!=='paste'&&!items.every(op==='copy'?copyable:writable))return notify('请选择项目文件夹内可用的原件')
 if(op==='copy'||op==='cut'){
 await call('clipWrite',pid,paths,op==='cut')
 return fileReport((op==='cut'?'已剪切 ':'已复制 ')+paths.length+' 项')
 }
 if(op==='paste'){
 const project=pid
 const clip=await call('clipRead',pid)
 if(pid!==project||busy||modal)return
 if(clip.cut&&clip.internal)return diskAction('move',{...clip.entries[0],folder:true,root:a.root,paths:clip.entries.map(x=>x.p)},a)
 const copy=()=>importExternal(a.root,a.rel,clip.entries,clip.internal)
 if(clip.cut)return confirmBox('复制外部资料','剪贴板包含项目外的原件。要复制到 '+a.p+' 并保留原件吗？',copy)
 return copy()
 }
 const sources=a.paths||paths
 const run=async(name='')=>{
 const result=await task('处理磁盘文件','operate',pid,op,sources,dest?.root||a.root,dest?.rel||'',name)
 await reload();await tick()
 if(result.count){
 selected='';checked=[];filesView?.clearSelection()
 const next=op==='move'?dest:op==='rename'?{root:a.root,rel:a.rel.replace(/[^\\]+$/,()=>name)}:a.folder?{root:a.root,rel:a.rel.split('\\').slice(0,-1).join('\\')}:null
 if(next)await filesView?.revealImport(next.root,next.rel)
 }
 const summary=(op==='trash'?'已移到回收站 ':op==='rename'?'已重命名 ':'已移动 ')+result.count+' 项'
 if(result.errors.length)errors(summary,result.errors)
 else fileReport(summary)
 }
 if(op==='rename'){
 if(!a.folder)return renameOriginal(a)
 return promptBox('重命名文件夹',a.name,name=>{if(name!==a.name)return run(name)},'磁盘上的文件夹及其内容路径会一起改变。')
 }
 const subject=sources.length>1?sources.length+' 项':sources[0]
 if(op==='trash')return confirmBox('移到回收站','将 '+subject+' 移到 Windows 回收站？'+(items.some(x=>x.folder)?'文件夹中的全部内容也会移入，包括未索引的文件。':sources.length>1?'包含 '+items.slice(0,3).map(x=>x.name).join('、')+(items.length>3?' 等文件。':'。'):''),()=>run())
 confirmBox('移动到文件夹','将 '+subject+' 移到 '+dest.p+'？磁盘上的实际路径会改变。',()=>run())
 }
 function renameOriginal(a){
 const prefix=a.rel.split(/[\\/]/).slice(0,-1).join('\\')
 promptBox('重命名磁盘文件',a.name,async name=>{
 if(name===a.name)return
 const plan=await task('核对原件','planMove',pid,[a.id],a.root,prefix,name)
 if(!plan.entries.length)return notify(plan.blocked[0])
 if(plan.entries[0].source!==a.p)return notify('原件位置已变化，请刷新后重试')
 await performMove(plan.token,true)
 },'将修改磁盘上的文件名，请保留扩展名。FolioTrace中的引用会同步更新，外部程序中的路径需自行调整。')
 }
 function newFolder(root,sub){
 promptBox('新建子文件夹','',async name=>{
 await call('makeFolder',pid,root.id,sub,name)
 await refreshFolders();await tick()
 await filesView?.showNewFolder(root.id,sub,name)
 },'将在磁盘上创建文件夹，位置为 '+root.p+'\\'+sub)
 }
 function mapFolder(root,prefix){
 const label=base(prefix.replace(/\\$/,''))||base(root.p)||'目录'
 draft={root,prefix,depth:2,include:true,name:label+' · 目录图'};modal='生成目录画布';focus()
 }
 $: dirMap=modal==='生成目录画布'?directoryMap(draft.root,draft.prefix,directories[draft.root.id],pf,draft.depth,draft.include):null
 function buildMap(){
 const name=draft.name.trim()
 if(p.boards.some(b=>b.name===name))return notify('此名称已使用，请更换画布名称')
 const b={id:uid(),name,nodes:dirMap.nodes,flows:[]}
 p.boards=[...p.boards,b];data=data;modal='';openBoard(b.id)
 }
 function moveFiles(ids,root='',prefix=''){
 if(!ids.length)return
 if(ids.length>500)return notify('每次可移动 1 至 500 份文件，请分批处理')
 draft={ids,root,prefix};modal='移动原件'
 }
 async function performMove(token,rename=false){
 const result=await task('移动原件','moveFiles',token)
 modal='';checked=[];await reload()
 if(result.moved.length){
 const first=result.moved[0],file=files.find(x=>x.pid===pid&&x.id===first)
 if(!rename&&filesView&&file){
 const prefix=file.rel.split(/[\\/]/).slice(0,-1).join('\\')
 await tick();await filesView?.revealImport(file.root,prefix,first)
 }else{
 selected=first
 if(!rename)jumpToken++
 }
 }
 if(result.errors.length)errors('已移动 '+result.moved.length+' 份',result.errors)
 else if(rename)fileReport('已重命名，引用已更新')
 else fileReport('已移动 '+result.moved.length+' 份原件，引用已更新')
 }
 function openBoard(boardId,nodeId){
 boardRequest={boardId,nodeId}
 go(pid,2)
 }
 function sendToBoard(ids,event=null){
 if(ids.length>300)return notify('请分批添加，每次不超过 300 个节点')
 draft={ids,event,boardId:p.boards[0].id,parent:'',name:''};modal='加入画布'
 }
 function addToBoard(){
 let b=p.boards.find(b=>b.id===draft.boardId)
 if(!b){
 const name=draft.name.trim()
 if(!name||p.boards.some(b=>b.name===name))return notify('请输入不重复的专题图名称')
 b=board(name,name,[]);p.boards.push(b)
 }
 const parent=b.nodes.find(n=>n.id===draft.parent)||b.nodes[0]
 const refs=draft.event?[{event:draft.event.id,label:draft.event.title}]:draft.ids.map(id=>file(id)).filter(Boolean).map(a=>({file:a.id,label:a.alias||a.name}))
 const existing=new Map(b.nodes.map(n=>[n.file||n.event,n]))
 let first,added=0
 const startX=Math.max(...b.nodes.map(n=>n.x))+270
 for(const ref of refs){
 const key=ref.file||ref.event
 let n=existing.get(key)
 if(!n){
 n={...ref,id:uid(),follow:true,parent:parent.id,x:startX+Math.floor(added/8)*265,y:parent.y+(added%8)*92}
 added++;b.nodes.push(n);existing.set(key,n)
 }
 first??=n
 }
 parent.fold=false;data=data;modal='';openBoard(b.id,first?.id)
 if(added>1)notify('已加入 '+added+' 个节点 · '+b.name,2000)
 }
 function contextMenu(e,a){
 menuAt(e,a.alias||a.name,[
 ['Eye','预览资料',()=>inspect(a)],
 /\.(pdf|txt|png|jpe?g|webp|docx?|pptx?|xlsx?|csv|dwg|dxf|step|stp|sldprt|sldasm|slx|ame|mat)$/i.test(a.name)&&['ExternalLink',a.ver?'打开临时副本':'打开当前文件',()=>openFile(a)],
 !missingOriginal(a)&&['FolderOpen','在文件夹中定位',()=>openFile(a,'show',null)],
 !missingOriginal(a)&&['Copy','复制原件路径',()=>openFile(a,'path',null)],null,
 ['Pencil','编辑资料信息',()=>editFile(a)],
 ...diskRows(a,filesView?.parentOf(a)),null,
 ['Pin',a.pin?'取消固定':'固定资料',()=>info([a.id],{pin:!a.pin})],
 ['Link2','建立关系',()=>relate(a)],
 ['Network','加入画布',()=>sendToBoard([a.id])],
 !!a.root&&!a.source&&['Folder','移动到…',()=>moveFiles([a.id])],
 ['MapPin','重新定位文件',()=>relocate(null,a)],null,
 p.roots.some(r=>!r.folder&&r.id===a.root)&&['Link2Off','解除关联',()=>detachRoot(p.roots.find(r=>r.id===a.root))],
 ['Trash2','移除引用',()=>confirmBox('移除引用','从项目中移除“'+(a.alias||a.name)+'”？原件、事件和快照都会保留，可从「关联资料」恢复。',()=>info([a.id],{hidden:1})),true]])
 }
 function otherFileMenu(e,a,mode,v=a.ver){
 menuAt(e,a.alias||a.name,[
 ['Eye',v?'查看副本':'预览资料',()=>inspect(a,v)],missingOriginal(a)?['MapPin','重新定位原件',()=>relocate(null,a)]:['FolderOpen','查看关联',()=>go(a.pid,1,a.id)],
 !missingOriginal(a)&&['Copy','复制原件路径',()=>openFile(a,'path',null)],
 mode==='public'&&['Link2','引用到项目',()=>{draft=a;modal='引用到项目'}],
 mode==='public'&&['Trash2','移出公共资料',()=>update(data,'public',data.public.filter(x=>x!==a.id)),true],
 mode==='recent'&&['Trash2','移出最近浏览',()=>update(data,'recent',data.recent.filter(x=>x.id!==a.id||x.pid!==a.pid)),true]])
 }
 function eventMenu(e,ev){
 menuAt(e,ev.title,ev.removed?[['Undo2','恢复事件',()=>update(ev,'removed',false)]]:[
 ['Pencil','编辑事件',()=>eventEdit(ev)],['Network','加入画布',()=>sendToBoard([],ev)],['Boxes','保存快照',()=>snap(ev)],null,
 ['Trash2','移除事件',()=>confirmBox('移除事件','移除“'+ev.title+'”？原件和版本保留，可在历程筛选「已移除」恢复。',()=>update(ev,'removed',true)),true]])
 }
 async function verify(v){notify('通过 SHA-256 校验，共 '+await task('核验快照','verify',v.id)+' 份')}
 function versionMenu(e,v){
 menuAt(e,v.title,[['PackageCheck','校验快照',()=>verify(v)],['Download','生成交付包',()=>deliver(v)]])
 }
 function delivery(r){draft={...r,date:r.date||today()};modal='确认交付'}
 function deliveryMenu(e,r){
 menuAt(e,'交付记录',[['Pencil',r.date?'修改交付记录':'确认实际交付',()=>delivery(r)],
 !!r.date&&['Undo2','撤销交付确认',()=>confirmBox('撤销交付确认','清除交付日期和对象，保留交付包及其生成记录。',()=>{
 data.exports=data.exports.map(x=>x.id===r.id?{...x,date:'',recipient:''}:x);save()
 }),true]])
 }
  function setDraft(k,value){draft={...draft,[k]:value}}
 function settings(tab=0){settingTab=typeof tab==='number'?tab:0;expanded=false;draft=structuredClone(data.settings);modal='设置'}
 async function backup(){
 let r=await task('备份管理库','backup',include);if(r)errors('备份完成', [r.out,'已包含管理库、设置和 '+r.objects+' 个快照对象',include?'工作文件 '+r.originals+' 份，失败 '+r.failed.length+' 份':'未包含工作原件',...r.failed])
 }
 async function recover(){
 let r=await task('恢复并核验','recover');if(r){libraries=r.libraries;draft=r;modal='恢复核验完成'}
 }
 function last(a){return a.events.filter(e=>!e.removed).sort((u,v)=>v.date.localeCompare(u.date))[0]?.title||file(recents.find(x=>x.pid===a.id)?.id,a.id)?.name||(browsable.some(x=>x.pid===a.id)?'查看项目资料':'尚未添加资料')}
</script>
<svelte:window onwheel={e=>{if(context&&!popup?.contains(e.target))context=null}} onkeydown={keys} onblur={()=>context=null} onresize={()=>{context=null;if(innerWidth>=1280)expanded=false}} oncontextmenu={e=>{if(!e.target.closest('input:not([type=checkbox]):not([type=radio]),textarea,[contenteditable="true"]'))e.preventDefault()}} onpointerdown={e=>{if(!e.target.closest('.commandMenu'))context=null}} ondragover={e=>e.preventDefault()} ondrop={dropFiles}/>


{#if !ready}
 <main class="shell libraryStartup" style={colors(skin,night)} class:dark={data?night:osDark} data-tauri-drag-region="deep">
  <WindowControls/>
  <section aria-live="polite">
   <div class="wordmark"><img src={logo} alt="" width="46" height="46"/>FolioTrace</div>
   {#if fatal}<p>{fatal}</p>
    <button class="primary" onclick={openLibrary} disabled={opening}><Icon name="RefreshCw" size={15}/>重新尝试</button>
   {:else}<div class="launchProgress" role="progressbar" aria-label="启动中"></div>{/if}
  </section>
 </main>
{:else}
<div class="shell" class:expanded style={colors(skin,night)} class:dark={night} class:glass={skin.material==='glass'} class:paper={skin.material==='paper'} class:collapsed class:compact={skin.compact} class:reduce={skin.reduce} class:opaque={skin.opaque}>
<WindowControls/>
{#if expanded}<div class="railShade" onclick={()=>expanded=false}></div>{/if}
<aside class="rail" inert={!!modal||!!busy}>
 <div class="brand" data-tauri-drag-region="deep"><button title="展开导航" class="brandIcon quiet" onclick={()=>{if(innerWidth<1280)expanded=!expanded;else collapsed=false}}><img src={logo} width="32" alt="FolioTrace"/></button><strong style="font-size:19px;letter-spacing:-.6px">FolioTrace</strong><button class="quiet" title="折叠侧栏" onclick={()=>{if(expanded)expanded=false;else collapsed=!collapsed}}><Icon name="PanelLeft"/></button></div>
 {#each nav as n,i}
 <button class:active={!pid&&page===n&&!cat} title={n} onclick={()=>home(n)}><Icon name={icons[i]}/><span>{n}</span></button>
 {/each}
 <ProjectTree {cats} {projects} {pid} {cat} {home} {go} {addCat} {editCat} {moveCat} {fold} {foldAll} {projectMenu} {categoryMenu} {projectKey} expandRail={()=>{if(innerWidth<1280)expanded=true;else collapsed=false}}/>
 <div class="grow"></div>
 {#if page==='已移除'||projects.some(a=>a.removed)}<button class:active={!pid&&page==='已移除'} title="已移除" onclick={()=>home('已移除')}><Icon name="Trash2"/><span>已移除</span></button>{/if}
  {#if updateState?.phase==='ready'}<button class="accent" title="重启更新 FolioTrace" onclick={()=>settings(2)}><Icon name="Download"/><span>更新到 {updateState.next}</span></button>{/if}
  <button title="设置" onclick={settings}><Icon name="Settings2"/><span>设置</span></button>
 <div class="local"><Icon name="HardDrive" size={15}/><span>本地资料库</span><i></i></div>
</aside>
<main inert={!!modal||!!busy} onpointerdown={()=>agentPanel=false}>
 <header data-tauri-drag-region="deep" class:desktop={!!window.__TAURI__}>
 <div class="row historyNav"><button class="quiet" disabled={!backList.length} title="返回  Alt + ←" onclick={()=>navigate()}><Icon name="ChevronLeft" size={19}/></button><button class="quiet" disabled={!future.length} title="前进  Alt + →" onclick={()=>navigate(true)}><Icon name="ChevronRight" size={19}/></button></div>
 <button class="quiet crumb" onclick={()=>home()}>我的项目</button>
 {#if pid||page!=='全部项目'||cat}<Icon name="ChevronRight" size={14}/><b class="ellipsis">{p?.name||cats.find(c=>c.id===cat)?.name||page}</b>{/if}
 <div class="grow"></div>
 {#if enabled}<button data-agent-lock class="agentPulse" class:running={!!runningAgent} title="Agent 操作记录" onpointerdown={e=>e.stopPropagation()} onclick={()=>agentPanel=!agentPanel}><i></i><span class="ellipsis">{runningAgent||activity[0]?.text||'AI 控制已开启'}</span></button>{/if}
 <button class="quiet themeBtn" title="外观与主题色" onclick={()=>{draft=structuredClone(data.settings);modal='外观'}}><Icon name="Palette" size={18}/></button><button class="search" title="搜索项目、文件、画布等" aria-label="搜索项目、文件、画布等" onclick={find}><Icon name="Search"/><span class="ellipsis">搜索项目、文件、画布等</span><kbd>Ctrl K</kbd></button>
 {#if !pid}{#if projects.length||page!=='全部项目'}<button class="primary" onclick={()=>editProject()}><Icon name="Plus"/>新建项目</button>{/if}{:else}<button class="primary" onclick={()=>eventEdit(null,checked)}><Icon name="Plus"/>记录事件</button>{/if}
 </header>
 {#if !pid}
 <section class="page">
 <div class="row heading"><h1>{cats.find(c=>c.id===cat)?.name||page}</h1>
 {#if cat}<button title="分类设置" class="quiet" onclick={e=>categoryMenu(e,cats.find(c=>c.id===cat))} oncontextmenu={e=>categoryMenu(e,cats.find(c=>c.id===cat))}><Icon name="MoreHorizontal"/></button>{/if}
 <div class="grow"></div>
 {#if page==='最近浏览'}<button onclick={()=>confirmBox('清空最近浏览','仅清除应用内打开记录。',()=>{data.recent=[];save()})}>清空记录</button>
 {:else if page==='公共资料'}<small>仅显示手动加入的资料</small>
 {:else if cards.length}
 <div class="switch viewSwitch" use:slide role="group" aria-label="项目视图" style:--segment={data.settings.list?1:0}><button aria-pressed={!data.settings.list} class:active={!data.settings.list} title="卡片" onclick={()=>update(data.settings,'list',false)}><Icon name="LayoutGrid"/></button><button title="列表" aria-pressed={!!data.settings.list} class:active={data.settings.list} onclick={()=>update(data.settings,'list',true)}><Icon name="List"/></button></div>
 <select bind:value={grouping}><option value="">不分组</option><option value="单位">按单位</option><option value="年份">按年份</option></select>
 <select bind:value={order}><option>最近使用</option><option>创建时间</option><option>名称</option></select>
 {/if}</div>
 {#if page==='公共资料'}
 <div class="panel">{#each allPub as a}<div class="line" oncontextmenu={e=>otherFileMenu(e,a,'public')}><FileIcon name={a.name}/><button class="quiet ellipsis" onclick={()=>inspect(a)}>{a.alias||a.name}</button><small>{project(a.pid)?.name}</small><div class="grow"></div><button onclick={()=>{draft=a;modal='引用到项目'}}>引用到项目</button><button onclick={()=>update(data,'public',data.public.filter(x=>x!==a.id))}>移出</button></div>
 {:else}<div class="empty">在项目的资料页选中文件，点击“加入公共资料”。</div>{/each}</div>
 {:else if page==='最近浏览'}{@render recentRows(recents)}
 {:else if !cards.length}
 <div class="empty start"><FolderArt/>
 {#if page==='全部项目'}<h2>{cat?'这个分类还没有项目':'从第一个项目开始'}</h2><p>关联目录后，原件保留在原位。也可以先建项目，稍后添加资料。</p>
 <div class="row"><button class="primary" onclick={fromFolder}><Icon name="FolderPlus"/>从文件夹创建项目</button><button onclick={()=>editProject()}>创建空白项目</button></div>
 {:else}这里还没有项目{/if}</div>
 {:else}
 {#each sections as [heading,items]}
 <div class="section-title">{#if heading==='置顶项目'}<Icon name="Pin" size={15}/>{/if}{heading}<small>{items.length}</small></div>
 <div class:cards={!data.settings.list} class:panel={data.settings.list}>
 {#each items as a,j}
 <article style={'--delay:'+Math.min(7,j)*28+'ms'} class:list={data.settings.list} class="project" tabindex="0" role="button" onclick={()=>go(a.id)} oncontextmenu={e=>projectMenu(e,a)} onkeydown={e=>{if(e.target!==e.currentTarget)return;if(e.key==='Enter'||e.key===' '){e.preventDefault();go(a.id)}else projectKey(e,a)}}>
 {#if !data.settings.list&&!data.settings.noCover}<div class="artwork"><Cover p={a}/><div class="cardGlyph"><Icon name={['Boxes','BookOpen','PanelsTopLeft','Folder'][a.type]} size={20}/></div></div>{/if}
 <div class="summary">
 <div class="row"><h2 class="ellipsis" title={a.name}>{a.name}</h2><div class="grow"></div>
 {#if !a.removed}<button class="quiet" class:accent={a.pin} title={a.pin?'取消置顶':'置顶'} onclick={e=>{e.stopPropagation();update(a,'pin',!a.pin)}}><Icon name="Pin" size={15}/></button>{/if}
 <button class="quiet cardMore" title="项目操作" aria-haspopup="menu" onclick={e=>projectMenu(e,a)}><Icon name="MoreHorizontal" size={18}/></button></div>
 <div class="ellipsis muted">{last(a)}</div><div class="row small"><span class="stage">{a.stage}</span><div class="grow"></div>{fmt(a.visited||a.created)}</div>
 {#if a.removed}<div class="row removedActions">
 <button onclick={e=>{e.stopPropagation();restoreProject(a)}}><Icon name="Undo2" size={14}/>恢复</button>
 <button class="quiet purge" onclick={e=>{e.stopPropagation();askPurge(a)}}><Icon name="Trash2" size={14}/>永久删除</button>
 </div>{/if}
 </div></article>{/each}
 </div>
 {/each}
 {#if !data.settings.noRecent&&recents.some(r=>cards.some(x=>x.id===r.pid))}<div class="section-title"><Icon name="Clock3" size={16}/>最近工作</div>{@render recentRows(recents.filter(r=>cards.some(x=>x.id===r.pid)).slice(0,8))}{/if}
 {/if}
 </section>
 {:else}
 <div class="projectHead" oncontextmenu={e=>projectMenu(e,p)}>
 <div class="row"><h1 class="ellipsis" title={p.name}>{p.name}</h1><span class="stage">{p.stage}</span>{#if p.archived}<small>已归档</small>{/if}
 <div class="grow"></div>{#if tab!==1}<button onclick={binding}><Icon name="FolderPlus"/>关联资料</button>{/if}
 <button title="项目操作" aria-haspopup="menu" onclick={e=>projectMenu(e,p)}><Icon name="MoreHorizontal"/></button></div>
  <div class="tabs" role="group" aria-label="项目页面" use:slide style={'--tab:'+tab}><div class="tabIndicator"></div>{#each tabs as t,i}<button title={t+'  Ctrl + '+(i+1)} aria-pressed={tab===i} class:current={tab===i} onclick={()=>changeTab(i)}><Icon name={['LayoutGrid','Files','Network','History','Boxes'][i]} size={16}/>{t}</button>{/each}</div>
 </div>
 {#key pid}
 {#if tab===0}
 <section class="page overview"><div class="stack">
 <div class="panel pad"><div class="row"><h2>项目说明</h2><div class="grow"></div><button class="quiet" onclick={()=>editProject(p)}><Icon name="Pencil"/>编辑</button></div>
 <p>{p.desc||'还没有项目说明'}</p><small>{p.tags}</small></div>
 {#if p.research?.length}<button class="panel pad line" onclick={()=>changeTab(3)}><Icon name="GitBranch"/><b>研究过程</b><span class="ellipsis">{p.research[0].title}</span><Icon name="ArrowRight"/></button>{/if}
 <div class="panel pad"><div class="row"><h2>最近事件</h2><div class="grow"></div><button class="quiet accent" onclick={()=>changeTab(3)}>查看历程 <Icon name="ArrowRight"/></button></div>
 {#each history.slice(0,5) as e}<button class="line quiet" oncontextmenu={ev=>eventMenu(ev,e)} onclick={()=>go(pid,3,e.id)}><small>{e.date||'日期待确认'}</small><b>{e.type}</b><span class="ellipsis">{e.title}</span><div class="grow"></div><small>{e.items.length} 份资料</small></button>{:else}<p>记录一次汇报、修改或交付，方便以后找回相关资料。</p>{/each}</div>
 <div class="panel pad"><div class="row"><h2>固定资料</h2><div class="grow"></div><button class="quiet accent" onclick={()=>changeTab(1)}>全部资料 <Icon name="ArrowRight"/></button></div>
 {#each pf.filter(a=>a.pin) as a}<button class="line quiet" oncontextmenu={ev=>contextMenu(ev,a)} onclick={()=>go(pid,1,a.id)}><FileIcon name={a.name}/>{a.alias||a.name}</button>{:else}<p>在资料页固定常用文件。</p>{/each}</div>
 </div><div class="stack">
 <div class="panel"><Cover {p}/><div class="pad stack"><h2>{types[p.type]}</h2>
 {#each p.fields.filter(x=>Array.isArray(x.value)?x.value.length:x.value||x.value===0) as field}<div><small>{field.name}</small><div>{Array.isArray(field.value)?field.value.join('、'):field.value??'—'}</div></div>{:else}<button class="quiet accent" onclick={()=>editProject(p)}>补充项目字段 <Icon name="Pencil" size={14}/></button>{/each}
 <small>创建于 {fmt(p.created)}</small></div></div>
 <div class="panel pad"><div class="row"><h2>关联项目</h2><div class="grow"></div><button class="quiet" title="添加关联项目" onclick={()=>editProject(p)}><Icon name="Plus"/></button></div>
 {#each projects.filter(a=>!a.removed&&(p.related.includes(a.id)||a.related.includes(pid))) as a}<button class="quiet line" oncontextmenu={e=>projectMenu(e,a)} onclick={()=>go(a.id)}>{a.name}</button>{:else}<small>暂无关联</small>{/each}</div>
 </div></section>
 {:else if tab===1}
 <Files {detachRoot} {diskRows} {diskAction} {watching} bind:this={filesView} {importExternal} {mapFolder} {newFolder} {moveFiles} {directories} {sendToBoard} {openBoard} {menuAt} {confirmBox} {removeGroup} {jumpToken} {p} roots={visibleRoots} {pf} files={browsable} {versions} {data} bind:selected bind:checked {info} {editFile} {relate} {reference} {inspect} {binding} {scan} {addGroup} {renameGroup} {openFile} {contextMenu} {eventEdit} {snap} {relocate} {go} {update} {notify}/>
 {:else if tab===2}
 <Board {goFolder} {detachRoot} {directories} {watching} {binding} bind:this={agentView} {boardRequest} {menuAt} {confirmBox} {p} roots={visibleRoots} {relocate} pf={references} onlineFiles={pf} {data} {save} {inspect} {go} {relate} {reference} {promptBox} {notify} {versions} {openFile}/>
 {:else if tab===3}
 <section class="page records"><div class="row recordTools"><h2>项目历程</h2>{@render recordActions('事件')}<select aria-label="筛选事件类型" bind:value={filter}><option value="">所有事件</option>{#each etypes as t}<option>{t}</option>{/each}<option>已移除</option></select><button onclick={()=>sortDesc=!sortDesc}>{sortDesc?'从新到旧 ↓':'从旧到新 ↑'}</button></div>
 {#if p.research?.length}<Study entries={p.research} pf={references} {inspect} boards={p.boards} {openBoard} {focusEvent}/>{/if}
 {#if history.length||!p.research?.length||filter}<div class="timeline" class:noEvents={!history.length}>
 {#each history as e,i}
 {@const eventPage=pages[e.id]||0}
 {@const items=folded[e.id]?[]:e.items.slice(eventPage*batchSize,(eventPage+1)*batchSize)}
 {@const sources=items.map(i=>catalog.byProject.get(pid)?.get(i.id)||catalog.byId.get(i.id))}
 {@const folder=pageFolder(sources,p.roots)}
 {@const evs=pv.filter(v=>v.eventId===e.id)}
 {#if !i||e.date.slice(0,7)!==history[i-1].date.slice(0,7)}<h3>{e.date.slice(0,7)||'日期待确认'}</h3>{/if}
 <div id={'item'+e.id} class="panel pad event" oncontextmenu={ev=>eventMenu(ev,e)} class:highlight={focusEvent===e.id}>
 <div class="row recordTitle"><span class="stage">{e.type}</span><h2 title={e.title}>{e.title}</h2><div class="grow"></div>{#if e.removed}<button onclick={()=>update(e,'removed',false)}>恢复事件</button>{:else}<button onclick={()=>snap(e)}><Icon name="Boxes"/>保存快照</button><button title="编辑" onclick={()=>eventEdit(e)}><Icon name="Pencil"/></button>{/if}<button title="事件操作" class="quiet" onclick={ev=>eventMenu(ev,e)}><Icon name="MoreHorizontal"/></button></div>
 <div class="row wrap recordMeta">
 <small title={e.recorded?'记录于 '+fmt(e.recorded,true):''}>{e.date||'日期待确认'}</small>
 {#if e.retro||e.recorded&&e.date!==fmt(e.recorded)}<small>{e.retro?'补录':'记录'}于 {fmt(e.recorded,true)}</small>{/if}
 {#if e.tags}<small class="ellipsis" title={e.tags}>{e.tags}</small>{/if}
 {@render foldButton(e,folder)}</div>
 {#if e.note}<p>{e.note}</p>{/if}
 
 {#if !folded[e.id]}
 {@render pager(e.items.length,eventPage,n=>pages={...pages,[e.id]:n})}
 {#each items as i,j}
 {@const a=sources[j]}
 {@const saved=evs.filter(v=>snapshots.get(v.id).has(i.id))}
 {@const hit=focusEvent===e.id&&recordHit===i.id}
 {#if a}<div class="line recordRow eventFile" class:recordHit={hit} oncontextmenu={ev=>e.removed?eventMenu(ev,e):otherFileMenu(ev,a,'event',i.ver)}>
 <FileIcon name={a.name}/><div class="grow"><button class="quiet ellipsis" style="max-width:100%" title={[a.p,i.role,i.locator].filter(Boolean).join('\n')} onclick={()=>go(pid,1,i.id)}>{a.alias||a.name}</button>
 {#if !folder}<div class="small ellipsis" title={a.p}>{sourceLabel(a,p.roots.find(r=>r.id===a.root),a.source&&project(a.source)?.name)}</div>{/if}</div>
 {@render fileRole(i,hit)}
 {#if saved.length||i.ver}<select aria-label="查看留存版本" value="" onchange={e=>{let id=e.target.value;e.target.value='';if(id)inspect(a,id)}}>
 <option value="">留存版本 · {saved.length+(i.ver?1:0)}</option>
 {#if i.ver}{@const v=versions.find(x=>x.id===i.ver)}<option value={i.ver}>指定版本 · {v?.title} · {fmt(v?.time,true)}</option>{/if}
 {#each saved as v}<option value={v.id}>{v.retro?'补录':'留存'} · {v.title} · {fmt(v.time,true)}</option>{/each}</select>
 {:else}<span></span>{/if}
 {#if missingOriginal(a)}<small class="warn">找不到原件</small><button onclick={()=>relocate(null,a)}>重新定位</button>{:else}<button class="quiet recordAction" title={saved.length||i.ver?'查看当前文件':'仅关联当前文件，未留存快照'} onclick={()=>inspect(a,null)}>当前文件</button>{/if}</div>{/if}
 {/each}
 {/if}
 {#if evs.length}<div class="row wrap recordVersions">{#each evs as v}<button class="quiet accent" title={v.title+' · '+(v.retro?'事后补录 · 当前副本':'留存')+' · '+fmt(v.time,true)} onclick={()=>go(pid,4,v.id)}><Icon name="Boxes" size={15}/><span class="ellipsis">{v.title}</span><small>{v.retro?'补录 · ':''}{fmt(v.time)}</small></button>{/each}</div>{/if}
 </div>
 {:else}<div class="empty"><Icon name="History" size={32}/>{#if filter}{filter==='已移除'?'没有已移除的事件':'没有符合条件的事件'}<button onclick={()=>filter=''}>查看所有事件</button>{:else}还没有记录事件<button onclick={()=>eventEdit()}>记录事件</button>{/if}</div>{/each}
 </div>{/if}</section>
 {:else}
 <section class="page records"><div class="row recordTools"><h2>版本留存</h2>{@render recordActions('版本')}
 <button disabled={pv.length<2} onclick={()=>{onlyChanges=false;draft={a:pv[1].id,b:pv[0].id};modal='比较版本'}}>比较版本</button><button onclick={()=>snap()}><Icon name="Plus"/>保存快照</button></div>
 {#each pv as v}
 {@const versionPage=pages[v.id]||0}
 {@const items=folded[v.id]?[]:v.items.slice(versionPage*batchSize,(versionPage+1)*batchSize)}
 {@const folder=pageFolder(items,p.roots)}
 <div class="panel pad block" oncontextmenu={e=>versionMenu(e,v)} id={'item'+v.id} class:highlight={v.id===activeV}>
 <div class="row recordTitle"><b title={v.title}>{v.title}</b><div class="grow"></div><button onclick={()=>verify(v)}>校验</button><button class:primary={activeV===v.id} onclick={()=>deliver(v)}><Icon name="Download"/>生成交付包</button></div>
 <div class="row wrap recordMeta"><small title="留存时间">{fmt(v.time,true)}</small>{#if v.retro}<small class="warn">事后补录 · 当前副本　事件日期 {v.occurred||'待确认'}</small>{/if}
 {@render foldButton(v,folder)}</div>
 {#if !folded[v.id]}
 
 {@render pager(v.items.length,versionPage,n=>pages={...pages,[v.id]:n})}
 {#each items as a}
 {@const original=catalog.byProject.get(pid)?.get(a.id)||catalog.byId.get(a.id)}
 {@const hit=activeV===v.id&&recordHit===a.id}
 <div class="line recordRow versionFile" class:recordHit={hit} oncontextmenu={ev=>otherFileMenu(ev,original,'version',v.id)}>
 <FileIcon name={a.name}/><div class="grow" title={[sourcePath(a.origin,a.rel),a.role,a.locator].filter(Boolean).join('\n')}><div class="ellipsis">{a.name}</div>
 {#if !folder}<div class="small ellipsis">{sourceLabel({...a,p:a.origin},{folder:base(a.origin)!==a.rel,p:a.origin},a.source&&project(a.source)?.name)}</div>{/if}</div>
 {@render fileRole(a,hit)}<small class="fileSize">{size(a.size)}</small>
 <button class="quiet recordAction accent" onclick={()=>inspect({...original,name:a.name,size:a.size},v.id)}>查看副本</button>{#if missingOriginal(original)}<button onclick={()=>relocate(null,original)}>重新定位原件</button>{:else}<button class="quiet recordAction" onclick={()=>inspect(original,null)}>当前文件</button>{/if}</div>{/each}
 {/if}
 </div>{:else}<div class="empty"><Icon name="Boxes" size={32}/>保存快照后，可在此比较版本和生成交付包。</div>{/each}
 <div class="section-title" id="deliveryHistory">交付记录</div>
 {#each deliveries as r}
 {@const linked=pv.find(v=>v.id===r.vid)}
 <div class="panel pad block" oncontextmenu={e=>deliveryMenu(e,r)}><div class="row wrap deliveryHead"><b>已生成交付包</b><small>{fmt(r.time,true)} · {r.files.length} 份</small>
 {#if linked}<button class="quiet accent deliverySource" onclick={()=>go(pid,4,linked.id)} title={'查看来源版本 · '+linked.title}><Icon name="Boxes" size={15}/><span class="ellipsis">{linked.title}</span><Icon name="ArrowUpRight" size={14}/></button>{/if}<div class="grow"></div>
 {#if r.date}{r.date} 已交付给 {r.recipient}<button title="交付操作" onclick={e=>deliveryMenu(e,r)}><Icon name="MoreHorizontal"/></button>{:else}<button onclick={()=>delivery(r)}>确认实际交付</button>{/if}</div><p class="path">{r.out}</p>
 <details><summary>对外清单</summary>{#each r.files as x}<p>{x.path}　{size(x.bytes)}</p>{/each}</details></div>
 {:else}<small>尚未生成交付包</small>{/each}</section>
 {/if}
 {/key}
 {/if}
</main>
{#snippet recordActions(kind)}
 <small class="recordCount">{records.length}</small>
 <div class="grow"></div>
 {#if tab===4&&deliveries.length}<button class="quiet toDeliveries" onclick={()=>document.getElementById('deliveryHistory')?.scrollIntoView({block:'start'})} title="跳到交付记录"><Icon name="PackageCheck" size={16}/>交付记录</button>{/if}
 <button class="quiet findRecord" title={'查找'+kind+'或文件名 (Ctrl+F)'} onclick={()=>find(tab+1)}><Icon name="Search" size={16}/>查找{kind}</button>
 {#if foldable>1}<button class="quiet foldGroup" title={allFolded?'展开所有资料清单':'收起所有资料清单'} onclick={()=>toggleGroup(records,!allFolded)}><Icon name={allFolded?'ChevronsUpDown':'ChevronsDownUp'} size={17}/></button>{/if}
{/snippet}
{#snippet fileRole(item,hit)}
 {@const role=item.role==='内部依据'&&!hit?'':item.role}
 <small class="fileRole ellipsis" title={[item.role,item.locator].filter(Boolean).join(' · ')}>{[role,item.locator].filter(Boolean).join(' · ')}</small>
{/snippet}
{#snippet foldButton(r,folder)}
 {#if r.items.length}
 <button class="quiet foldFiles" title={folded[r.id]?'展开资料清单':'收起资料清单'} aria-expanded={!folded[r.id]} onclick={()=>toggleRecord(r.id)}><Icon name={folded[r.id]?'ChevronRight':'ChevronDown'} size={14}/>{r.items.length} 份资料</button>
 {#if folder}<small class="row pageFolder" title={'本页来源目录 · '+folder}><Icon name="Folder" size={14}/><span class="ellipsis">{folder}</span></small>{/if}
 {/if}
{/snippet}
{#snippet recentRows(rows)}
 <div class="panel">{#each rows as r}
 {@const a=file(r.id,r.pid)}
 {@const recentEvent=project(a.pid)?.events.find(x=>!x.removed&&x.items.some(i=>i.id===a.id))}
 <div class="line recent" oncontextmenu={e=>otherFileMenu(e,a,'recent',r.ver)}><FileIcon name={a.name}/><button title={a.p} class="quiet ellipsis" onclick={()=>inspect(a,r.ver)}>{short(a.alias||a.name,37)}{r.ver?' · 留存':''}</button><button class="quiet muted ellipsis" onclick={()=>go(a.pid,1,a.id)}>{project(a.pid)?.name} {recentEvent?' / '+recentEvent.title:''}</button><small>{fmt(r.time,true)}</small></div>
 {:else}<div class="empty">还没有浏览记录</div>{/each}</div>
{/snippet}


{#if context}
 <div class="popover commandMenu" bind:this={popup} role="menu" aria-label={context.title}>
 <div class="menuTitle ellipsis">{context.title}</div>
 {#each context.items as row}
 {#if row}<button role="menuitem" class:danger={row[3]} onclick={()=>{dismissMenu();row[2]()}}><Icon name={row[0]} size={16}/><span>{row[1]}</span>{#if row[4]}<small style="margin-left:auto">{row[4]}</small>{/if}</button>
 {:else}<hr/>{/if}
 {/each}
 </div>
{/if}
{#if modal}
<div class="overlay" onpointerdown={e=>{if(e.target===e.currentTarget&&!busy)close()}}>
 <div class="dialog" class:projectForm={['新建项目','编辑项目'].includes(modal)} class:preferences={modal==='设置'} class:fileViewer={modal==='查看资料'} class:looks={modal==='外观'} class:spot={modal==='搜索'} class:wide={['移动原件','设置','搜索','记录事件','查看资料','保存快照','生成交付包','重新定位','比较版本'].includes(modal)}>
 <div class="row dialogHead"><h2>{['确认','填写','任务详情'].includes(modal)?title:modal}</h2><div class="grow"></div><button class="quiet" title="关闭" onclick={close}><Icon name="X"/></button></div>
 <div class="body stack" inert={!!busy}>
 {#if modal==='永久删除项目'}
 <p>永久删除「{draft.name}」？删除后无法在 FolioTrace 中恢复。</p>
 <div class="panel pad">将删除项目资料关联、{draft.boards} 张画布、{draft.events} 条历程、{draft.versions} 条快照记录及交付记录。</div>
 <p>仅删除 FolioTrace 中的项目及关联记录。磁盘上的文件、文件夹、快照副本和已导出的交付包都会保留。</p>
 <footer><button onclick={close}>取消</button><button class="primary purgeConfirm" disabled={!!busy} onclick={purgeProject}>永久删除</button></footer>
 {:else if ['新建项目','编辑项目'].includes(modal)}
 <label>项目名称<input bind:this={searchBox} placeholder="输入项目名称" bind:value={draft.name} onkeydown={e=>{if(e.key==='Enter'&&!e.isComposing&&e.keyCode!==229&&!e.repeat&&!e.ctrlKey&&!e.altKey&&draft.name.trim()){e.preventDefault();commitProject()}}}/></label>
 {#if modal==='新建项目'}
 <div class="row templates" role="group" aria-label="项目类型">{#each types as t,i}<button class="grow" aria-pressed={draft.type===i} class:active={draft.type===i} onclick={()=>template(i)}>{t}</button>{/each}</div>
 {#if projects.length}<select onchange={e=>{if(e.target.value)copyStructure(project(e.target.value))}}><option value="">从已有项目复制字段与分组…</option>{#each projects as a}<option value={a.id}>{a.name}</option>{/each}</select>{/if}
 {/if}
 <div class="row"><label class="grow">分类<select bind:value={draft.cat}>{#each cats as c}<option value={c.id}>{'　'.repeat(c.level)+c.name}</option>{/each}</select></label>
 <label class="grow">阶段<input list="stages" bind:value={draft.stage}/><datalist id="stages">{#each stages[draft.type] as s}<option value={s}></option>{/each}</datalist></label></div>
 {#if modal==='新建项目'}{@render roots()}{/if}
 <label>项目说明<textarea rows="2" placeholder="简要说明工作内容和目标" bind:value={draft.desc}></textarea></label>
 <label>标签<input bind:value={draft.tags} placeholder="多个标签用逗号分隔"/></label>
 <details open={modal==='编辑项目'}><summary>更多设置 · 字段、分组与封面</summary><div class="stack block">
 {#if modal==='新建项目'}<label>虚拟分组<input bind:value={draft.groupText}/></label>{:else}<small>可在资料页新建分组，右键分组名可重命名。</small>{/if}
 {#each draft.fields as field,i}
 <div class="row"><input style="width:126px" bind:value={field.name} placeholder="字段名"/>
 <select bind:value={field.type} onchange={e=>field.value=e.target.value==='多选'?[]:''}>{#each ['文本','数字','日期','单选','多选'] as t}<option>{t}</option>{/each}</select>
 {#if ['单选','多选'].includes(field.type)}
 <input class="grow" placeholder="选项用逗号分隔" bind:value={field.options}/>
 {:else}<input class="grow" type={field.type==='日期'?'date':field.type==='数字'?'number':'text'} bind:value={field.value}/>{/if}
 <button class="quiet" title={'移除字段 · '+(field.name||i+1)} onclick={()=>draft.fields=draft.fields.filter((_,j)=>i!==j)}><Icon name="X"/></button></div>
 {#if field.type==='单选'}<select bind:value={field.value}><option value="">未选择</option>{#each split(field.options) as opt}<option>{opt}</option>{/each}</select>
 {:else if field.type==='多选'}<div class="row">{#each split(field.options) as opt}<label><input type="checkbox" bind:group={field.value} value={opt}/>{opt}</label>{/each}</div>{/if}
 {/each}
 <div class="row"><button onclick={()=>draft.fields=[...draft.fields,{name:'',type:'文本',value:''}]}>添加字段</button><button onclick={async()=>draft.cover=await call('cover')||draft.cover}>选择本地封面</button>{#if draft.cover}<button onclick={()=>draft.cover=''}>恢复默认封面</button>{/if}</div>
 {#if draft.cover}<Cover p={draft}/>{/if}
 {#if projects.length>1}<b>关联项目</b>{#each projects.filter(a=>a.id!==draft.id&&!a.removed) as a}<label class="check"><input type="checkbox" bind:group={draft.related} value={a.id}/>{a.name}</label>{/each}{/if}
 </div></details>
 <footer><button onclick={close}>取消</button><button class="primary" disabled={busy||!draft.name.trim()} data-quick-save title="Ctrl+Enter / Ctrl+S" onclick={commitProject}>{modal==='新建项目'?(draft.roots.length?'创建并索引':'创建项目'):'保存修改'}</button></footer>
 {:else if modal==='关联目录与文件'}
 {@render roots()}
 <footer><button onclick={close}>取消</button><button class="primary" disabled={!draft.roots.length||busy} onclick={async()=>{p.roots=draft.roots;await save();modal='';changeTab(1);await scan()}}>确认并索引</button></footer>
 {:else if modal==='编辑分类'||modal==='新建分类'}
 <label>分类名称<input bind:this={searchBox} placeholder="输入分类名称" bind:value={draft.name} onkeydown={e=>{if(e.key==='Enter'&&!e.isComposing)commitCat()}}/></label>
 <label>上级分类<select bind:value={draft.parent}><option value="">顶层分类</option>{#each cats.filter(c=>!draft.id||c.id!==draft.id&&!flatten(data.cats,draft.id).some(x=>x.id===c.id)) as c}<option value={c.id}>{'　'.repeat(c.level)+c.name}</option>{/each}</select></label>
 <div>文件夹颜色</div>
 <div class="row folderColors">{#each catColors as color,i}<button title={['松绿','琥珀','靛蓝','紫藤','玫瑰','海蓝','苔绿','石墨'][i]} style:background={color} aria-pressed={draft.color===color} onclick={()=>setDraft('color',color)}>{#if draft.color===color}<Icon name="Check" size={16}/>{/if}</button>{/each}</div>
 <footer><button onclick={close}>取消</button><button class="primary" disabled={!draft.name.trim()} data-quick-save title="Ctrl+Enter / Ctrl+S" onclick={commitCat}>{draft.id?'保存修改':'创建分类'}</button></footer>
 {:else if modal==='资料信息'}
 <div class="path">{draft.name}</div>
 <label>显示名<input bind:this={searchBox} placeholder={draft.name} bind:value={draft.alias}/></label>
 <label>标签<input bind:value={draft.tags} placeholder="用逗号分隔"/></label>
 <label>备注<textarea rows="3" bind:value={draft.note}></textarea></label>
 <div class="row wrap">{#each p.groups as g}<label class="check"><input type="checkbox" value={g} bind:group={draft.groups}/>{g}</label>{/each}</div>
 <footer><button class="primary" data-quick-save title="Ctrl+Enter / Ctrl+S" onclick={async()=>{let {alias='',groups,tags='',note=''}=draft;await info([draft.id],{alias,groups,tags,note});close()}}>保存</button></footer>
 {:else if modal==='引用到项目'}
 {#each projects.filter(a=>!a.removed&&!files.some(x=>x.id===draft.id&&x.pid===a.id&&!x.hidden)) as a}
 <button onclick={async()=>{await call('reference',a.id,draft.id,draft.pid,'');await refresh();go(a.id,1,draft.id)}}>{a.name}</button>
 {:else}所有项目都已引用此资料{/each}
 {:else if modal==='查看资料'}
 {@const item=versions.find(x=>x.id===ver)?.items.find(x=>x.id===draft.id)}
 <div class="row"><FileIcon name={item?.name||draft.name}/><b class="ellipsis" title={item?.name||draft.name}>{item?.name||draft.name}</b><div class="grow"></div><small>{ver?'留存于 '+fmt(versions.find(v=>v.id===ver)?.time,true):'当前文件'}</small></div>
 <Preview file={draft} {ver}/>
 <div class="viewerSource"><div class="path ellipsis" title={item?.rel||draft.p}>{item?.rel||draft.p}</div>{#if item}<small class="path ellipsis" title={item.hash}>SHA-256　{item.hash}</small>{/if}</div>
 <footer>{#if missingOriginal(draft)}<button class="primary" onclick={()=>relocate(null,draft)}>重新定位原件</button>
 {:else}{#if ver}<button onclick={()=>{ver=null;draft={...file(draft.id,draft.pid)}}}>切换当前文件</button>{:else}<button onclick={()=>openFile(draft,'show',null)}>定位</button>{/if}
 <button onclick={()=>go(draft.pid,1,draft.id)}>查看关联</button>{/if}
 {#if (ver||!missingOriginal(draft))&&/\.(pdf|txt|png|jpe?g|webp|docx?|pptx?|xlsx?|csv|dwg|dxf|step|stp|sldprt|sldasm|slx|ame|mat)$/i.test(item?.name||draft.name)}<button class="primary" onclick={()=>openFile(draft,'',ver)}>{ver?'打开临时副本':'打开当前文件'}</button>{/if}</footer>
 {:else if modal==='搜索'}
 <SearchPanel initialCategory={searchCategory} {projects} {files} {versions} {pid} {query} open={openResult}/>
 {:else if modal==='记录事件'||modal==='保存快照'}
 {@const eventMode=modal==='记录事件'}
 <div class="row">{#if eventMode}<select bind:value={form.type}>{#each etypes as t}<option>{t}</option>{/each}</select>{/if}<input class="grow" bind:value={form.title} bind:this={searchBox} placeholder={eventMode?'事件标题，例如第二轮汇报':'版本名称'}/></div>
 {#if eventMode}
 <div class="row">发生日期<select bind:value={form.precision} onchange={e=>form.date=e.target.value==='月'?today().slice(0,7):e.target.value==='日'?today():''}><option>日</option><option>月</option><option>未知</option></select>
 {#if form.precision!=='未知'}<input type={form.precision==='月'?'month':'date'} bind:value={form.date}/>{/if}
 <label class="check"><input type="checkbox" bind:checked={form.retro}/>事后补录</label><input class="grow" placeholder="标签" bind:value={form.tags}/></div>
 <textarea rows="3" placeholder="记录进展、反馈和下一步" bind:value={form.note}></textarea>
 {:else}
 <select bind:value={form.eventId} onchange={e=>{let a=p.events.find(x=>x.id===e.target.value);if(a){batchPage=0;eventItems=structuredClone(a.items);form.title=a.title}}}><option value="">独立版本</option>{#each p.events.filter(e=>!e.removed) as e}<option value={e.id}>{e.title} · {e.date||'日期待确认'}</option>{/each}</select>
 <small>保存选中文件的实际内容。请核对模型外部依赖和软件版本，未选文件不会留存。</small>
 {#if p.events.some(e=>e.id===form.eventId&&(e.retro||e.date<today()))}<div class="warn">事后补录 · 当前副本，不能证明是事件发生时的文件。</div>{/if}
 {/if}
 <div class="row"><b>关联资料 · {eventItems.length}</b><div class="grow"></div><button onclick={()=>choose(eventMode?'关联资料':'选择快照资料')}><Icon name="Plus"/>选择资料</button></div>
 {@render pager(eventItems.length,batchPage,n=>batchPage=n)}
 {#each eventItems.slice(batchPage*batchSize,(batchPage+1)*batchSize) as it (it.id)}
 {@const a=file(it.id)}
 <div class="row"><FileIcon name={a?.name}/><span class="grow ellipsis" title={a?.p}>{a?.alias||a?.name}{it.ver?' · 历史版本':''}</span>{#if !available(a,it.ver)}<small class="warn">找不到原件</small>{/if}
 <select bind:value={it.role}>{#each roles as r}<option>{r}</option>{/each}</select><input style="width:150px" placeholder="定位备注，如第 12 页" bind:value={it.locator}/>
 <button class="quiet" title="从事件中移除资料" onclick={()=>{eventItems=eventItems.filter(x=>x.id!==it.id);batchPage=Math.min(batchPage,Math.max(0,Math.ceil(eventItems.length/batchSize)-1))}}><Icon name="X"/></button></div>
 {/each}
 <small>{eventMode?'保存事件会关联文件。要保留文件内容，可在历程中保存快照。':'预计 '+size(eventItems.reduce((n,i)=>n+(file(i.id)?.size||0),0))+'　·　磁盘可用 '+size(free)}</small>
 <footer><button onclick={close}>取消</button><button class="primary" disabled={!form.title.trim()||!eventMode&&(!eventItems.length||eventItems.some(it=>!available(file(it.id),it.ver)))||busy} data-quick-save title="Ctrl+Enter / Ctrl+S" onclick={eventMode?commitEvent:commitSnap}>{eventMode?'保存事件':'保存并校验'}</button></footer>
 {:else if ['关联资料','选择快照资料','引用已有资料','建立关系'].includes(modal)}
 <input bind:this={searchBox} bind:value={query} placeholder="按文件名、项目、标签筛选"/>
 {#if modal==='建立关系'}<div class="row"><span class="ellipsis">{file(draft.exclude)?.name}</span><select bind:value={draft.type}>{#each relations as t}<option>{t}</option>{/each}</select><input placeholder="定位备注" bind:value={draft.locator}/></div>{/if}
 <div>{#each pool.slice(0,limit) as a}
 {@const key=modal==='引用已有资料'?a.pid+':'+a.id:a.id}
 <div class="line"><input type="checkbox" value={key} checked={picked.has(key)} onchange={()=>togglePick(key)}/><FileIcon name={a.name}/><button class="quiet grow ellipsis" title={a.p} onclick={()=>togglePick(key)}>{a.alias||a.name}</button>
 <small class="ellipsis">{project(a.pid)?.name} / {a.rel}</small>
 {#if modal==='引用已有资料'&&missingOriginal(a)}<small>历史副本</small>{:else if modal==='引用已有资料'}<select value={draft[key]||''} onchange={e=>setDraft(key,e.target.value)}><option value="">当前文件</option>{#each versions.filter(v=>v.pid===a.pid&&v.items.some(i=>i.id===a.id)) as v}<option value={v.id}>{project(v.pid)?.name} / {v.title} · {fmt(v.time,true)}</option>{/each}</select>{/if}</div>
 {:else}<p>没有符合条件的资料。</p>{/each}
 {#if limit<pool.length}<button onclick={()=>limit+=100}>加载更多</button>{/if}</div>
 <footer><button onclick={()=>modal=modal==='关联资料'?'记录事件':modal==='选择快照资料'?'保存快照':''}>返回</button><button class="primary" disabled={!picks.length&&['引用已有资料','建立关系'].includes(modal)} onclick={chosen}>确定 · {picks.length}</button></footer>
 {:else if modal==='生成交付包'}
 <small>来源目录仅供核对。仅导出手动确认的副本和对外清单。请人工复核 Office 内部属性、批注和路径名称。</small>
 {@render pager(draft.items.length,batchPage,n=>batchPage=n)}
 {#each draft.items.slice(batchPage*batchSize,(batchPage+1)*batchSize) as a}<label class="line check"><input type="checkbox" checked={picked.has(a.id)} onchange={()=>togglePick(a.id)}/><span class="ellipsis" title={a.origin}>{sourcePath(a.origin,a.rel)}</span><small>{a.role} · {a.formerSource?'留存副本':project(a.source||pid)?.name}</small><div class="grow"></div>{size(a.size)}</label>{/each}
 <footer><small>共 {picks.length} 份　{size(draft.items.filter(x=>picked.has(x.id)).reduce((n,x)=>n+x.size,0))}</small><button class="primary" disabled={!picks.length||busy} onclick={async()=>{let out=await task('导出交付包','deliver',draft.id,picks);if(out){await reload(false);modal='';notify('已生成交付包 '+out)}}}>确认范围并选择位置</button></footer>
 {:else if modal==='确认交付'}
 <input type="date" bind:value={draft.date}/><input bind:value={draft.recipient} placeholder="交付对象"/>
 <footer><button class="primary" disabled={!draft.recipient||!draft.date||draft.date>today()} onclick={()=>{data.exports=data.exports.map(r=>r.id===draft.id?draft:r);save();close()}}>确认已交付</button></footer>
 {:else if modal==='比较版本'}
 <div class="row">{#each ['a','b'] as side,i}{#if i}<Icon name="ArrowRight"/>{/if}<label class="grow">{i?'对比版本':'基准版本'}<select value={draft[side]} onchange={e=>setDraft(side,e.target.value)}>{#each pv as v,j}<option value={v.id}>#{pv.length-j}　{v.title}</option>{/each}</select><small>{new Date(pv.find(x=>x.id===draft[side]).time).toLocaleString('sv-SE')}</small></label>{/each}</div>
 <label class="check"><input type="checkbox" bind:checked={onlyChanges}/>仅看变化</label>
 {#each diff(pv.find(x=>x.id===draft.a),pv.find(x=>x.id===draft.b)).filter(c=>!onlyChanges||c.change!=='未变化').sort((a,b)=>Number(a.change==='未变化')-Number(b.change==='未变化')) as change}<div class="line" class:muted={change.change==='未变化'}><FileIcon name={change.name}/><span title={(change.before||'')+' → '+(change.after||'')} class="ellipsis">{change.name}</span><div class="grow"></div>{#if change.change==='未变化'}<small>未变化</small>{:else}<b class="accent">{change.change}</b>{/if}</div>{:else}<small>这两个版本没有差异。</small>{/each}
 {:else if modal==='重新定位'}
 <small>勾选要更新的位置，同一份资料在各项目中同步更新。未匹配 {draft.missing.length} 份。</small>
 {#each draft.matches as a}<label class="check"><input type="checkbox" value={a.id} bind:group={picks}/><div class="path">{a.old} → {a.p}<br/><small>{a.reason}</small></div></label>{/each}
 {#each draft.missing as a}<small>{a}</small>{/each}
 <footer><button onclick={()=>picks=draft.matches.map(a=>a.id)}>全选</button><button class="primary" disabled={!picks.length} onclick={async()=>{await call('remap',draft.token,picks);await reload();close()}}>确认映射 · {picks.length}</button></footer>
 {:else if modal==='外观'}
 <Appearance bind:draft/>
 <footer><button onclick={close}>取消</button><button class="primary" data-quick-save title="Ctrl+Enter / Ctrl+S" onclick={()=>{data.settings=draft;save();close()}}>应用外观</button></footer>
 {:else if modal==='生成目录画布'}
 <label>画布名称<input bind:this={searchBox} bind:value={draft.name}/></label>
 <div class="path">{draft.root.p}\\{draft.prefix}</div>
 <div class="row"><label class="grow">子目录深度<select bind:value={draft.depth}>
 {#each [0,1,2,3,4,5,99] as n}<option value={n}>{n===0?'仅本层':n===99?'全部层级':n+' 层'}</option>{/each}</select></label>
 <label class="check"><input type="checkbox" bind:checked={draft.include}/>带上文件节点</label></div>
 {#if dirMap.overflow}<div class="warn">超过 300 个节点。请减少层级、仅保留目录，或选择较小的分支。</div>
 {:else}<b>{dirMap.folders} 个文件夹 · {dirMap.fileCount} 份资料</b>{/if}
 <small>按当前目录结构创建可编辑的专题图。原件移动后文件节点仍可打开，画布布局保持不变。</small>
 <footer><button onclick={close}>取消</button><button class="primary" disabled={dirMap.overflow||!draft.name.trim()} onclick={buildMap}>生成并查看</button></footer>
 {:else if modal==='选择复制位置'}
 <p>将 {draft.entries.length} 项复制到哪个项目文件夹？外部原件会保留。</p>
 {#each visibleRoots.filter(r=>r.folder) as r}
 <button class="row" onclick={()=>{modal='';importExternal(r.id,'',draft.entries)}}><Icon name="FolderOpen" color="var(--accent)"/><span class="path">{r.p}</span></button>
 {/each}
 <small>要放进子目录，可直接将资料拖到左侧目录树的子文件夹上。</small>
 <footer><button onclick={close}>取消</button></footer>
 {:else if modal==='复制到项目文件夹'}
 <div class="row"><Icon name="FolderOpen" color="var(--accent)" size={22}/><b class="path">{draft.dir}</b></div>
 <div class="row wrap"><b>{draft.count} 份文件 · {size(draft.size)}</b><div class="grow"></div><small>新建 {draft.create} 个文件夹{draft.merged?' · 合并 '+draft.merged+' 个同名文件夹':''}</small></div>
 {#if draft.sample.length}<div class="importSample">{#each draft.sample as name}<div class="row"><FileIcon {name}/><span class="ellipsis" title={name}>{name}</span></div>{/each}
 {#if draft.count>draft.sample.length}<small>另有 {draft.count-draft.sample.length} 份文件</small>{/if}</div>{/if}
 {#if draft.skipped}<details open><summary class="warn">跳过 {draft.skipped} 项</summary>{#each draft.blocked as reason}<p class="small path">{reason}</p>{/each}</details>{/if}
 <small>复制后自动加入项目，保留原件。同名文件不会覆盖，子目录按扫描规则忽略链接和排除项。</small>
 <footer><button onclick={close}>取消</button><button class="primary" disabled={(!draft.count&&!draft.create)||busy} onclick={commitImport}>确认复制</button></footer>
 {:else if modal==='移动原件'}
 <MoveFiles {p} roots={visibleRoots} {pf} {directories} {draft} {close} move={performMove} {refreshFolders}/>
 {:else if modal==='加入画布'}
 <label>目标画布<select aria-label="目标画布" bind:value={draft.boardId} onchange={()=>draft.parent=''}>
 {#each p.boards as b}<option value={b.id}>{b.name}</option>{/each}<option value="">＋ 新建专题图</option></select></label>
 {#if !draft.boardId}<input placeholder="专题图名称" bind:value={draft.name}/>
 {:else}<label>连接到主题<select bind:value={draft.parent}><option value="">中心主题</option>
 {#each p.boards.find(b=>b.id===draft.boardId)?.nodes.slice(1)||[] as n}<option value={n.id}>{n.label}</option>{/each}</select></label>{/if}
 <small>将引用 {draft.event?'事件「'+draft.event.title+'」':draft.ids.length+' 份资料'}，已有节点会直接定位。原件保留在原位置。</small>
 <footer><button onclick={close}>取消</button><button class="primary" disabled={!draft.boardId&&!draft.name.trim()} onclick={addToBoard}>加入并查看</button></footer>
 {:else if modal==='设置'}
 <div class="switch settingsTabs" use:slide role="group" aria-label="设置页面" style:--segment={[0,3,1,2].indexOf(settingTab)}>
 {#each [[0,'常规','Settings2'],[3,'资料库','Database'],[1,'AI 与 MCP','Bot'],[2,'软件更新','RefreshCw']] as [i,t,icon]}
 <button class:active={settingTab===i} aria-pressed={settingTab===i} onclick={()=>settingTab=i}><Icon name={icon} size={16}/>{t}</button>
 {/each}
 </div>
 {#key settingTab}
 <div class="settingsPage stack">
 {#if settingTab===2}
 {#if updateState}<UpdateSettings bind:state={updateState} {notify} install={installUpdate}/>{:else}<small>正在读取版本信息…</small>{/if}
 {:else if settingTab===1}
 <AgentSettings {projects} current={pid} {lastAgent} {enabled} {toggle} {activity} {notify}/>
 {:else if settingTab===3}
 <section class="stack libraryCard">
 <div class="row"><Icon name="HardDrive" color="var(--accent)"/><b>本地资料库</b><div class="grow"></div><small>磁盘可用 {size(free)}</small></div>
 <div class="path">{dir}</div>
 <small>此处保存项目记录、快照和预览缓存。更改位置时，关联的原件留在原处。</small>
 <div class="row"><button onclick={chooseLocation}>更改位置…</button><button onclick={()=>call('folder')}>打开位置</button><button onclick={()=>confirmBox('清理临时副本','清理图片缓存和用系统程序打开历史快照时生成的临时文件。如曾在临时副本上编辑，请先另存。',async()=>notify('已清理 '+await call('cleanCache')+' 份临时文件'))}>清理临时副本</button></div>
 </section>
 {#each libraries.filter(d=>d!==dir) as lib}<div class="row"><small class="path grow">{lib}</small><button onclick={()=>confirmBox('切换资料库','重启并打开 '+lib+'？当前库会保留。',()=>call('switch',lib))}>{lib===storage?'切回初始库':'打开恢复库'}</button></div>{/each}
 <section class="stack libraryCard">
 <div class="row"><Icon name="ShieldCheck" color="var(--accent)"/><b>备份与恢复</b></div>
 <small>建议备份到另一块磁盘。快照和备份未加密，请只恢复可信备份。恢复时会先校验新目录，保留当前库。</small>
 <label class="check"><input type="checkbox" bind:checked={include}/>备份时附带已关联的工作原件</label>
 <div class="row"><button onclick={backup}><Icon name="Database"/>备份到…</button><button onclick={recover}><Icon name="History"/>从备份恢复…</button></div>
 </section>
 {:else}
 <Appearance bind:draft/>
 <label>扫描忽略规则，逗号分隔，支持 *<input bind:value={draft.ignore}/></label>
 {/if}
 </div>
 {/key}
 {#if settingTab===0}
 <footer><button onclick={()=>home('已移除')}>已移除的项目</button><div class="grow"></div><button class="primary" data-quick-save title="Ctrl+Enter / Ctrl+S" onclick={()=>{data.settings=draft;save();close()}}>保存设置</button></footer>
 {/if}
 {:else if modal==='恢复核验完成'}
 <div class="path">{draft.target}</div><p>已校验 {draft.count} 项，使用备份原件 {draft.moved} 份，失联 {draft.missing.length} 份。原库保留。</p>{#each draft.missing as s}<small>{s}</small>{/each}
 <footer><button onclick={close}>保留当前库</button><button class="primary" onclick={()=>call('switch',draft.target)}>重启并切换</button></footer>
 {:else if modal==='任务详情'}{#each jobErrors as s}<div class="path">{s}</div>{/each}
 {:else}
 {#if msg}<p>{msg}</p>{/if}
 {#if modal==='填写'}<input bind:this={searchBox} bind:value={answer} onkeydown={e=>{if(!e.isComposing&&e.key==='Enter'&&(allowBlank||answer.trim()))accept()}}/>{/if}
 <footer><button onclick={close}>取消</button><button class="primary" disabled={modal==='填写'&&!allowBlank&&!answer?.trim()} onclick={accept}>确定</button></footer>
 {/if}
 </div></div></div>
{/if}
{#if busy&&showProgress}<div class="busy"><Icon name="RefreshCw"/>{busy} · 已处理 {count} 项<button onclick={()=>call('cancel')}>{busy==='移动原件'?'停止后续移动':busy==='复制外部资料'?'停止后续复制':'取消'}</button></div>{/if}
{#if enabled&&agentPanel&&!modal}
 <div class="agentPanel panel pad" data-agent-lock>
 <div class="row"><Icon name="Bot"/><b class="grow">Agent 操作记录</b><button onclick={()=>toggle(false)}>断开控制</button><button title="收起记录" class="quiet" onclick={()=>agentPanel=false}><Icon name="X"/></button></div>
 {#each activity as e}<div class="line"><small>{e.time}</small><span class="grow">{e.text}</span><small>{e.status}</small></div>{:else}<p>等待本机 Agent 操作</p>{/each}
 </div>
{/if}
{#if toast}<div class="toast" class:aboveBoard={pid&&tab===2&&!modal} role="status" onclick={()=>toast=''}>{toast}</div>{/if}
</div>
{/if}
{#snippet pager(total,index,change)}
 {#if total>batchSize}
 <div class="row batchPages">
 <button class="quiet" disabled={!index} onclick={()=>change(index-1)}>上一页</button>
 <small>{index*batchSize+1} – {Math.min(total,(index+1)*batchSize)} / {total}</small>
 <button class="quiet" disabled={(index+1)*batchSize>=total} onclick={()=>change(index+1)}>下一页</button>
 </div>
 {/if}
{/snippet}
{#snippet roots()}
 <div class="stack source" class:highlight={kind==='绑定'&&modal==='新建项目'}>
 <div class="row"><button onclick={()=>pick(true)}><Icon name="FolderPlus"/>{draft.roots.length?'继续添加目录':'关联目录'}</button><button onclick={()=>pick(false)}>添加文件</button>
 {#if draft.roots.length}<button disabled={busy} onclick={async()=>estimate=await task('预估数量','scan',pid||draft.id,true,draft.roots)}>预估数量</button>{/if}</div>
 <small>只建立索引，原文件保留在原位。忽略 {data.settings.ignore||'无'}，跳过链接和资料库。</small>
 {#each draft.roots as r,i}<div class="row"><Icon name={r.folder?'Folder':'File'}/>
 {#if modal==='关联目录与文件'&&r.folder&&p.roots.some(a=>a.id===r.id)}
 <span class="path grow" title="双击在资料页查看" ondblclick={()=>openLinkedRoot(r)}>{r.p}</span>
 {:else}<span class="path grow">{r.p}</span>{/if}
 {#if draft.roots.some((a,j)=>j!==i&&r.p.toLowerCase().startsWith(a.p.toLowerCase()+'\\'))}<small>重叠，自动去重</small>{/if}
 {#if !p?.roots.some(a=>a.id===r.id)||modal==='新建项目'}<button class="quiet" title="从待关联列表移除" onclick={()=>{draft.roots=draft.roots.filter(a=>a!==r);estimate=null}}><Icon name="X"/></button>{:else}<button onclick={()=>relocate(r,r.folder?null:files.find(x=>x.pid===pid&&x.root===r.id))}>重新定位</button><button onclick={()=>detachRoot(r)}><Icon name="Link2Off" size={15}/>解除关联</button>{/if}</div>{/each}
 {#if modal==='关联目录与文件'&&files.some(a=>a.pid===pid&&a.hidden===1)}
 <details><summary>恢复已移除的引用</summary>{#each files.filter(a=>a.pid===pid&&a.hidden===1) as a}<div class="row"><span class="ellipsis grow" title={a.p}>{a.rel}</span><button onclick={()=>info([a.id],{hidden:0})}>恢复</button></div>{/each}</details>
 {/if}
 {#if estimate}<small>发现 {estimate.count} 份，读取失败 {estimate.errors.length} 项</small>{/if}
 </div>
{/snippet}


<style>
 .toast.aboveBoard{bottom:84px;pointer-events:none}
 .agentPulse{max-width:clamp(110px,18vw,310px);background:var(--sel);color:var(--accent);border-color:transparent;border-radius:20px;font-size:12px}
 .agentPulse i{width:7px;height:7px;border-radius:100%;background:#24b58b;flex:none}
 .agentPulse.running i{animation:activity 1s ease infinite alternate}
 @keyframes activity{to{box-shadow:0 0 0 5px #24b58b30}}
 .agentPanel{position:fixed;top:60px;right:32px;z-index:42;width:min(455px,90vw);max-height:60vh;overflow:auto;box-shadow:0 18px 62px #15253624}
 .agentPanel .line{font-size:13px;overflow-wrap:anywhere}
</style>
