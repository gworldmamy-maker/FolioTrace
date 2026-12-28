import {incoming} from './boardBranches.mjs'
import {auditBoard} from './boardAudit.mjs'

// A briefing is a reading queue, not a claim about a file's contents.
export function projectBrief(p,pf,versions,edges,q={}){
 const available=pf.filter(x=>!x.hidden)
 const events=p.events.filter(e=>!e.removed).sort((a,b)=>(b.date||'').localeCompare(a.date||''))
 const snapshots=versions.filter(v=>v.pid===p.id)
 const links=edges.filter(r=>r.pid===p.id)
 const refs=new Map(),buckets=new Map(),names=new Map()
 const mark=(id,key,value)=>{
  if(!refs.has(id))refs.set(id,{events:[],versions:[],relations:[]})
  refs.get(id)[key].push(value)
 }
 for(const e of events)for(const f of e.items||[])mark(f.id,'events',e.id)
 for(const v of snapshots)for(const f of v.items||[])mark(f.id,'versions',v.id)
 for(const r of links){mark(r.a,'relations',r.b);mark(r.b,'relations',r.a)}
 const filter=q.query?.trim().toLowerCase(),pool=[]
 for(const f of available){
  if(filter&&![f.alias,f.name,f.rel,f.note,f.tags,...(f.groups||[])].some(s=>String(s||'').toLowerCase().includes(filter)))continue
  const key=f.name.toLowerCase()
  names.set(key,(names.get(key)||0)+1)
  const r=refs.get(f.id),type=(f.name.split('.').pop()||'').toLowerCase()
  const kind=/^(docx?|pptx?|pdf|md|txt)$/.test(type)?'文档':/^(xlsx?|csv|json|mat|tsv)$/.test(type)?'数据':/^(m|py|slx|ame|ipynb|c|cpp|js)$/.test(type)?'模型与代码':/^(png|jpg|svg|jpeg|webp)$/.test(type)?'图像':'其他'
  const group=f.groups?.[0]||f.rel?.split(/[\\/]/).slice(0,-1).join('/')||p.roots.find(r=>r.id===f.root)?.p.split(/[\\/]/).at(-1)||'未分组'
  const score=(f.pin?9:0)+(r?Math.min(8,r.events.length*3)+Math.min(6,r.versions.length*2)+Math.min(4,r.relations.length):0)+(f.note?1:0)
  if(!buckets.has(group))buckets.set(group,{group,count:0,files:[]})
  const bucket=buckets.get(group);bucket.count++
  if(!f.status||f.ver)bucket.files.push({f,r,score,kind})
  pool.push(f)
 }
 const sorted=[...buckets.values()].sort((a,b)=>b.count-a.count)
 for(const b of sorted)b.files.sort((a,b)=>b.score-a.score||a.f.name.localeCompare(b.f.name,'zh-CN',{numeric:true}))
 const queue=[],limit=q.limit||16
 for(let i=0;queue.length<limit;i++){
  const start=queue.length
  for(const g of sorted){
   const candidate=g.files[i]
   if(!candidate)continue
   const {f,r,kind}=candidate
   queue.push({file_id:f.id,label:f.alias||f.name,relative:f.rel,root_id:f.root,group:g.group,kind,pinned:!!f.pin,
    ...(f.ver?{version_id:f.ver}:{}),...(f.note?{note:f.note.slice(0,160)}:{}),
    event_ids:r?.events.slice(0,4)||[],version_ids:r?.versions.slice(0,3)||[],related_files:r?.relations.slice(0,4)||[]})
   if(queue.length>=limit)break
  }
  if(queue.length===start)break
 }
 const used=new Set(queue.map(f=>f.file_id))
 return {project_id:p.id,name:p.name,stage:p.stage,description:p.desc?.slice(0,500),
  scope:{files:available.length,matched:pool.length,unavailable:pool.filter(f=>f.status&&!f.ver).length,
   duplicate_names:[...names].filter(([,n])=>n>1).length,events:events.length,versions:snapshots.length},
  groups:sorted.slice(0,24).map(({group,count})=>({group,count})),reading_queue:queue,
  milestones:events.filter(e=>!filter||e.items?.some(x=>used.has(x.id))||e.title.toLowerCase().includes(filter)).slice(0,12)
   .map(e=>({event_id:e.id,title:e.title,date:e.date||null,type:e.type,file_ids:e.items?.filter(x=>used.has(x.id)).map(x=>x.id)})),
  relations:links.filter(r=>used.has(r.a)&&used.has(r.b)).slice(0,20).map(({a,b,type})=>({a,b,type})),
  boards:p.boards.slice(0,20).map(b=>({board_id:b.id,name:b.name,nodes:b.nodes.length})),
  guidance:['阅读清单按固定、事件、版本及关系优先取样。需要时用 files 继续查找，先读正文再下结论。','围绕用户的目标提出并检验不同组织方式。分组、布局、颜色和连线由你决定。保留反例和缺口，未知关系不画。','board_sketch 返回未保存的实图和检查结果。按 key 调整，满意后 save_sketch 新建，保留旧图。']}
}

export function boardReview(b,sizes,context={}){
 const report=auditBoard(b,sizes,context.captions)
 const warnings=[],refs=new Map(),titles=new Map(),byId=new Map(b.nodes.map(n=>[n.id,n]))
 let bound=0
 function warn(kind,ids,message){if(warnings.length<24)warnings.push({kind,ids,message})}
 for(const n of b.nodes){
  const type=n.file?'file':n.event?'event':n.dir?'dir':''
  if(type){
   bound++
   const key=type+':'+(n.file||n.event||n.dir)+(n.prefix||'')
   if(refs.has(key))warn('repeated_source',[refs.get(key),n.id],'同一来源出现多次，检查是否适合改为一个多来源节点')
   refs.set(key,n.id)
   if(context.available&&!context.available(n))warn('unavailable',[n.id],'来源失联或已移除，不能作为当前结论依据')
  }
  const label=n.label?.trim()||''
  if(!label||label.length>36)warn('label',[n.id],'建议把显示名缩为一个明确的短语，保留来源绑定')
  if(label&&titles.has(label))warn('duplicate_title',[titles.get(label),n.id],'同名节点需区分用途、版本或来源')
  titles.set(label,n.id)
 }
 for(const f of b.flows||[]){
  if(f.label?.length>10)warn('long_link',[f.id],'画布箭头文字超过 10 个字符会省略，建议使用短动词')
  if(!f.label&&!f.branchLine&&byId.has(f.from)&&byId.has(f.to))warn('link_label',[f.id],'检查是否需要标注传递内容或动作')
 }
 const wires=new Map((b.flows||[]).map(f=>[f.id,[f.from,f.to]]))
 for(const n of b.nodes)for(const edge of incoming(n))wires.set(edge.key,[edge.from,n.id])
 for(const problem of [...report.issues,...warnings]){
  const points=problem.ids.flatMap(id=>wires.get(id)||[id]).map(p=>typeof p==='string'?byId.get(p):p).filter(Boolean)
  if(!points.length)continue
  const bounds=points.map(n=>{
   const w=(sizes?.get(n.id)?.w||n.width||154)/2+56,h=(sizes?.get(n.id)?.h||n.height||46)/2+56
   return [n.x-w,n.y-h,n.x+w,n.y+h]
  })
  const x=Math.max(-50000,Math.min(...bounds.map(a=>a[0]))),y=Math.max(-50000,Math.min(...bounds.map(a=>a[1])))
  problem.region={x,y,width:Math.min(100000,Math.max(...bounds.map(a=>a[2]))-x),height:Math.min(100000,Math.max(...bounds.map(a=>a[3]))-y)}
  problem.nodes=[...new Set(points.map(p=>p.id).filter(Boolean))]
 }
 return {...report,evidence:{bound_nodes:bound,unique_sources:refs.size},
  review:warnings,scope:'检查节点、分支与流程线。fit_1280x720 表示全图在常见窗口内的缩放比例上限。仅实测图检查流程文字外框。正文事实和实际可读性请另行复核。'}
}
