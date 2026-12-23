import {board,create,appendRoots,uid,call,today,base} from './lib'
import {layoutFlow,removeNodes} from './boardFlow.mjs'
const required=(x,what='对象')=>{if(!x)throw Error('未找到或未指定'+what);return x}
const by=(list,id)=>required(list.find(x=>x.id===id))
const assign=(to,values)=>{for(const [key,value] of Object.entries(values))if(value!==undefined)to[key]=value}
function slice(list,q){const offset=q.offset||0,end=offset+(q.limit||50);return {items:list.slice(offset,end),total:list.length,next:end<list.length?end:null}}
const matches=(str,q)=>str.toLowerCase().includes((q.query||'').toLowerCase())
const rel=x=>{
 if(!x)return ''
 if(/[:*?"<>|\x00-\x1f]/.test(x)||/^[\\/]/.test(x)||x.split(/[\\/]/).some(v=>!v||/[. ]$/.test(v)))throw Error('需要项目根目录内的相对路径')
 return x.replaceAll('/','\\')
}
export async function operate(key,q,ctx){
 const {data,files,directories,versions,token,show,commit,refresh,modal}=ctx
 let p=q.project_id?by(data.projects,q.project_id):null
 const pf=p?files.filter(f=>f.pid===p.id):[]
 const file=id=>required(pf.find(f=>f.id===id&&!f.hidden),'项目资料')
 const version=id=>required(versions.find(v=>v.id===id&&v.pid===p.id),'项目版本')
 const cat=id=>by(data.cats,id)
 const getBoard=()=>by(p.boards,q.board_id)
 const open=(tab,id='',map)=>show(p.id,tab,id,map)
 const save=async(tab=0,id='',map)=>{await commit();await open(tab,id,map)}
 const read=['list_projects','project','files','folders','read_sources','board']
 if(!read.includes(key)&&modal)throw Error('当前打开了'+modal+'，请先使用 ui 和 interact 处理窗口')
 if(p?.removed&&!['update_project','project'].includes(key))throw Error('请先恢复已移除的项目')
 switch(key){
 case 'list_projects':
  return {...slice(data.projects.filter(a=>!!a.removed===!!q.removed&&matches(a.name,q)).map(a=>({id:a.id,name:a.name,stage:a.stage,category_id:a.cat,archived:!!a.archived})),q),categories:data.cats}
 case 'project':{
  const sections={events:p.events,relations:data.edges.filter(x=>x.pid===p.id),versions:versions.filter(v=>v.pid===p.id).map(({id,time,title,items})=>({id,time,title,count:items.length})),research:p.research||[]}
  if(q.section&&q.section!=='overview')return slice(sections[q.section],q)
  return {id:p.id,name:p.name,description:p.desc,category_id:p.cat,stage:p.stage,archived:!!p.archived,pinned:!!p.pin,tags:p.tags,fields:p.fields,roots:p.roots,groups:p.groups,files:pf.filter(f=>!f.hidden).length,events:p.events.length,boards:p.boards.map(b=>({id:b.id,name:b.name,root_id:b.nodes[0].id,nodes:b.nodes.length,flows:b.flows?.length||0})),removed_boards:p.removedBoards?.map(b=>({id:b.id,name:b.name}))}
 }
 case 'folders':return slice(p.roots.filter(r=>r.folder&&(!q.root_id||q.root_id===r.id)).flatMap(r=>['',...(directories[r.id]||[])].filter(x=>matches(x,q)).map(relative=>({root_id:r.id,root:r.p,relative}))),q)
 case 'files':return slice(pf.filter(a=>a.hidden===Number(!!q.hidden)&&(!q.root_id||a.root===q.root_id)&&(!q.group||a.groups?.includes(q.group))&&(!q.issues||a.status)&&matches([a.rel,a.name,a.tags,a.alias,a.note].join(' '),q)).map(a=>({id:a.id,name:a.name,alias:a.alias,note:a.note,tags:a.tags,groups:a.groups,root_id:a.root,relative:a.rel,pinned:!!a.pin,public:data.public.includes(a.id),size:a.size,status:a.status})),q)
 case 'read_sources':return call('agentRead',p.id,q.file_ids,q.offset,q.max_chars)
 case 'board':{
  const b=getBoard()
  return {...slice(q.section==='flows'?b.flows||[]:b.nodes,q),board_id:b.id,name:b.name}
 }
 case 'category':{
  let c=q.action==='create'?{id:uid(),name:required(q.name,'分类名')}:cat(q.category_id)
  if(q.action==='remove'){
   if(data.projects.some(a=>a.cat===c.id)||data.cats.some(a=>a.parent===c.id))throw Error('分类非空')
   data.cats=data.cats.filter(a=>a.id!==c.id)
  }else{
   let cursor=q.parent_id
   while(cursor){if(cursor===c.id)throw Error('分类不能包含自身');cursor=cat(cursor).parent}
   assign(c,{parent:q.parent_id,name:q.name,color:q.color})
   if(q.action==='create')data.cats.push(c)
  }
  await commit();await show('',0,'');return c
 }
 case 'create_project':{
  const category=q.category_id?cat(q.category_id).id:data.cats[0]?.id||''
  p=create(q.type??0,category,q.name)
  if(q.paths?.length)p.roots=await call('agentSelect',token,q.paths)
  p.boards=[board('项目总图',p.name,p.groups)]
  data.projects.push(p);await save()
  if(p.roots.length){const scan=await call('scan',p.id,false);await refresh();await open(1);return {id:p.id,roots:p.roots,scan}}
  return {id:p.id,name:p.name,board_id:p.boards[0].id}
 }
 case 'update_project':{
  if(q.category_id)cat(q.category_id)
  const old=p.name,root=p.boards[0]?.nodes[0]
  assign(p,{name:q.name,desc:q.description,stage:q.stage,cat:q.category_id,pin:q.pinned,archived:q.archived,removed:q.removed,tags:q.tags})
  for(const field of q.fields||[]){
   const old=p.fields.find(x=>x.name===field.name)
   if(old)old.value=old.type==='多选'?field.value.split(/[,，]/):field.value
   else p.fields.push({...field,type:'文本'})
  }
  if(q.name&&root?.label===old)root.label=p.name
  await commit();await show(p.removed?'':p.id,0,'')
  return {id:p.id,name:p.name,removed:!!p.removed,archived:!!p.archived}
 }
 case 'unbind':{
  by(p.roots,q.root_id)
  const result=await call('detach',p.id,q.root_id)
  await refresh();await open(1)
  return result
 }
 case 'bind':
 case 'scan':{
  if(q.paths){
   const extra=await call('agentSelect',token,q.paths)
   p.roots=appendRoots(p,p.roots,extra)
   await commit()
  }
  if(!p.roots.length)throw Error('项目还没有关联目录')
  const result=await call('scan',p.id,false);await refresh();await open(1)
  return {roots:p.roots,...result}
 }
 case 'preview':{
  const a=file(q.file_id)
  if(q.version_id)version(q.version_id)
  await open(1,a.id)
  if(q.native_office)await call('nativeOffice',a.id)
  else ctx.inspect({...a,citation:q.locator},q.version_id)
  return {id:a.id,name:a.name}
 }
 case 'group':{
  if(q.action==='create'){
   if(!p.groups.includes(q.name))p.groups.push(q.name)
   await commit()
  }else{
   await call('renameGroup',p.id,q.name,q.action==='remove'?null:required(q.new_name,'新名称'))
   await refresh()
  }
  await open(1)
  return {name:q.new_name||q.name,action:q.action}
 }
 case 'update_files':{
  const list=q.file_ids.map(id=>by(pf,id))
  if(q.alias!==undefined&&list.length>1)throw Error('请逐个设置显示名')
  for(const group of [...(q.groups||[]),q.add_group].filter(Boolean))if(!p.groups.includes(group))throw Error('请先新建分组 '+group)
  if(q.groups&&q.add_group)throw Error('请选择追加或替换分组')
  const patch={}
  assign(patch,{note:q.note,tags:q.tags,alias:q.alias,pin:q.pinned,hidden:q.hidden===undefined?undefined:Number(q.hidden),addGroup:q.add_group,groups:q.groups})
  if(Object.keys(patch).length)await call('info',p.id,q.file_ids,patch)
  if(q.public!==undefined){const set=new Set(data.public);for(const id of q.file_ids)q.public?set.add(id):set.delete(id);data.public=[...set];await commit()}
  await refresh();await open(1,(q.hidden??list[0].hidden)?'':list[0].id)
  return {count:list.length,name:list[0].name}
 }
 case 'reference':{
  required(files.find(a=>a.pid===q.source_project_id&&a.id===q.file_id&&!a.hidden),'来源')
  if(q.source_project_id===p.id||pf.some(f=>f.id===q.file_id&&!f.hidden))throw Error('项目已包含此资料')
  await call('reference',p.id,q.file_id,q.source_project_id,q.version_id||'')
  await refresh();await open(1,q.file_id);return {id:q.file_id}
 }
 case 'relation':{
  file(q.from);file(q.to)
  if(q.from===q.to)throw Error('请选择两份不同的资料')
  const edges=data.edges.filter(e=>!(e.pid===p.id&&e.a===q.from&&e.b===q.to&&e.type===q.type))
  if(q.action==='set')edges.push({pid:p.id,a:q.from,b:q.to,type:q.type,note:q.note||''})
  data.edges=edges;await save(1,q.from);return {from:q.from,to:q.to,type:q.type}
 }
 case 'disk':{
  const folder=rel(q.folder),source=q.file_id?file(q.file_id):null
  if(source&&(!source.root||source.source||source.ver||source.status))throw Error('请在原始资料所属项目操作可用原件')
  if(source&&q.root_id&&q.root_id!==source.root)throw Error('文件和来源目录不一致')
  const root=by(p.roots,source?source.root:q.root_id)
  if(!root.folder)throw Error('请选择项目目录')
  let dest=root.id,target=folder,result
  if(q.action==='mkdir'){
   target=await call('makeFolder',p.id,root.id,folder,required(q.name));result={relative:target}
  }else if(q.action==='import'){
   const picked=await call('agentSelect',token,required(q.paths))
   const planned=await call('planImport',p.id,root.id,folder,picked.map(x=>x.p))
   if(!planned.count&&!planned.create)throw Error(planned.blocked?.[0]||'未找到可复制的资料')
   result=await call('importFiles',planned.token);result.skipped=planned.skipped;result.blocked=planned.blocked
  }else{
   const relative=rel(required(source?.rel||q.relative,'来源路径'))
   const origin=root.p.replace(/[\\/]$/,'')+'\\'+relative
   if(q.action==='rename')required(q.name,'新名称')
   if(q.action==='move')dest=by(p.roots,q.destination_root||root.id).id
   result=await call('operate',p.id,q.action,[origin],dest,folder,q.name||'')
   if(q.action!=='move')target=relative.split('\\').slice(0,-1).join('\\')
  }
  await refresh();await open(1)
  await ctx.folder(dest,target)
  if(result.errors?.length&&!result.count)throw Error(result.errors.join(' '))
  return result
 }
 case 'event':{
  const e=q.event_id?by(p.events,q.event_id):{id:uid(),title:required(q.title,'事件标题'),recorded:Date.now(),type:'记录',note:'',tags:'',date:today(),items:[]}
  if(q.date&&q.date>today())throw Error('事件日期不能晚于今天')
  const items=q.file_ids&&[...new Set(q.file_ids)].map(id=>e.items.find(a=>a.id===id)||{id,role:'内部依据',locator:'',ver:file(id).ver||''})
  assign(e,{title:q.title,type:q.type,note:q.note,tags:q.tags,date:q.date,removed:q.removed,items})
  if(!q.event_id||q.date!==undefined){e.precision=e.date?'日':'未知';e.retro=!e.date||e.date<today()}
  if(!q.event_id)p.events.unshift(e)
  await save(3,e.removed?'':e.id);return e
 }
 case 'canvas':{
  let b
  if(q.action==='create'||q.action==='rename'){
   required(q.name,'画布名')
   if(p.boards.some(x=>x.name===q.name&&x.id!==q.board_id))throw Error('画布重名')
   if(q.action==='create'){b=board(q.name,q.name);p.boards.push(b)}
   else{b=getBoard();if(b===p.boards[0])throw Error('请在项目设置中修改项目名称');if(b.nodes[0].label===b.name)b.nodes[0].label=q.name;b.name=q.name}
  }else if(q.action==='restore'){
   b=by(p.removedBoards||[],q.board_id);p.removedBoards=p.removedBoards.filter(x=>x!==b);p.boards.push(b)
  }else{
   b=getBoard()
   if(q.action==='layout')layoutFlow(b.nodes,b.flows||[])
   else{
    if(b===p.boards[0])throw Error('项目总图不能移除')
    p.boards=p.boards.filter(x=>x!==b);p.removedBoards=[b,...(p.removedBoards||[])]
   }
  }
  await save(2,'',q.action==='remove'?p.boards[0].id:b.id)
  return {id:b.id,name:b.name,root_id:b.nodes[0].id}
 }
 case 'node':{
  const b=getBoard(),root=b.nodes[0],i=b.nodes.length-1
  const n=q.node_id?by(b.nodes,q.node_id):{id:uid(),x:300+Math.floor(i/5)*300,y:i%5*120,parent:root.id}
  if(q.remove){
   if(n===root||!q.node_id)throw Error('请选择非根节点')
   removeNodes(b,[n.id])
  }else{
   if(q.file_id&&q.event_id)throw Error('每个节点只能绑定一个来源')
   if(q.parent_id){
    if(n===root)throw Error('不能移动根节点到子节点')
    let up=q.parent_id
    while(up){if(up===n.id)throw Error('父节点循环');up=by(b.nodes,up).parent}
   }
   const f=q.file_id&&file(q.file_id),e=q.event_id&&by(p.events,q.event_id)
   if(f||e||q.detach){delete n.file;delete n.dir;delete n.event;delete n.studyId;n.follow=false}
   if(f||e){n.file=f?.id;n.event=e?.id;n.label=f?.alias||f?.name||e.title;n.follow=true}
   if(q.label)n.follow=false
   assign(n,{label:q.label,x:q.x,y:q.y,kind:q.kind,parent:q.parent_id,lock:q.locked,fold:q.folded})
   if(n.kind==='topic')delete n.kind
   required(n.label,'节点名称或关联资料')
   if(!q.node_id)b.nodes.push(n)
  }
  await save(2,q.remove?'':n.id,b.id)
  return n
 }
 case 'flow':{
  const b=getBoard(),list=b.flows||[]
  const f=q.flow_id?by(list,q.flow_id):{id:uid(),label:''}
  if(q.remove){
   required(q.flow_id);b.flows=list.filter(x=>x.id!==f.id)
  }else{
   const from=q.from||f.from,to=q.to||f.to
   by(b.nodes,from);by(b.nodes,to)
   if(from===to||list.some(x=>x!==f&&x.from===from&&x.to===to))throw Error('不能连接自身或重复连接')
   assign(f,{from,to,label:q.label,bend:q.bend})
   if(!q.flow_id)b.flows=[...list,f]
  }
  await save(2,'',b.id);return f
 }
 case 'snapshot':{
  if(q.action==='verify')return call('verify',version(q.version_id).id)
  const ids=required(q.file_ids,'资料列表')
  if(!ids.length)throw Error('没有选择资料')
  if(q.event_id)by(p.events,q.event_id)
  const result=await call('snapshot',p.id,required(q.title),q.event_id||'',ids.map(id=>({id,role:'内部依据',locator:'',ver:file(id).ver||''})))
  await refresh();await open(4,result.id);return {id:result.id,count:result.items.length}
 }
 case 'delivery':{
  const v=version(q.version_id)
  for(const id of q.file_ids)by(v.items,id)
  const result=await call('agentDelivery',token,q.directory,v.id,q.file_ids)
  await refresh();await open(4,v.id);return result
 }
 case 'backup':return call('agentBackup',token,q.directory,!!q.originals)
 default:throw Error('未识别的命令')
 }
}