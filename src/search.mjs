import {available} from './availability.mjs'
export const categories=['全部','项目','文件','画布','事件','版本']
const lower=s=>(s||'').toLowerCase()
const terms=s=>lower(s).trim().split(/\s+/).filter(Boolean)
const contains=(s,words)=>words.every(w=>s.includes(w))

// Build only for the lifetime of the search window. Keep dates as local calendar
// days and scope snapshots to the project even when two projects share a file.
export function buildSearch(projects,files,versions,scope=''){
 const rows=[],byProject=new Map(),fileMap=new Map()
 const saved=new Map()
 for(const v of versions){
  if(scope&&scope!==v.pid)continue
  if(!saved.has(v.pid))saved.set(v.pid,{events:new Set(),files:new Set()})
  const ids=saved.get(v.pid)
  if(v.eventId)ids.events.add(v.eventId)
  for(const item of v.items)ids.files.add(item.id)
 }
 function add(p,view,id,name,extra,time,tags,hasVersion,boardId='',original=''){
  const title=lower(name),source=lower(original)
  const labels=[p.tags,tags].join(' ').toLowerCase()
  const body=[p.name,title,source,extra,labels].join(' ').toLowerCase()
  const row={pid:p.id,project:p.name,archived:!!p.archived,view,id,name,extra,time,hasVersion,labels,body,title,source,boardId}
  rows.push(row)
  return row
 }
 for(const p of projects)if(!p.removed&&(!scope||p.id===scope)){
  byProject.set(p.id,p)
  fileMap.set(p.id,new Map())
  add(p,0,'',p.name,[p.desc,...(p.fields||[]).map(f=>f.value)].filter(v=>v===0||v).join(' · '),p.created,'',saved.has(p.id))
 }
 for(const f of files){
  const p=byProject.get(f.pid)
  if(!p||f.hidden)continue
  fileMap.get(p.id).set(f.id,f)
  if(!available(f))continue
  const row=add(p,1,f.id,f.alias||f.name,[f.rel||f.name,f.note,...(f.groups||[])].filter(Boolean).join(' · '),f.mtime,f.tags,saved.get(p.id)?.files.has(f.id),'',f.name)
  row.file=f
 }
 for(const p of byProject.values()){
  const events=new Map(p.events.map(e=>[e.id,e]))
  for(const b of p.boards||[]){
   add(p,2,'',b.name,'画布',null,'',false,b.id)
   for(const n of b.nodes){
    const f=fileMap.get(p.id).get(n.file),event=events.get(n.event)
    const path=n.dir&&(n.prefix||p.roots?.find(r=>r.id===n.dir)?.p)
    const linked=f?.alias||f?.name||event?.title||(path&&path.split(/[\\/]/).filter(Boolean).at(-1))
    const label=n.follow&&linked||n.label
    if(label)add(p,2,n.id,label,b.name,null,'',false,b.id)
   }
  }
  for(const e of events.values())if(!e.removed){
   const row=add(p,3,e.id,e.title,[e.type,e.note].filter(Boolean).join(' · '),e.date,e.tags,saved.get(p.id)?.events.has(e.id))
   row.items=e.items.map(i=>attachment(i,fileMap.get(p.id).get(i.id)))
  }
 }
 for(const v of versions){
  const p=byProject.get(v.pid)
  if(p){
   const row=add(p,4,v.id,v.title,v.items.length+' 份留存文件',v.time,'',true)
   // A retained copy keeps its name even after a later rename or move.
   row.items=v.items.map(i=>attachment(i,i))
  }
 }
 return rows
}

// Keep full paths in the index and hover text. Only trim the visible subtitle.
export function resultDetail(row,scope){
 if(row.view===0)return row.extra||'项目概览'
 let extra=row.extra
 if(row.file){
  const f=row.file,parts=(f.rel||f.name).split(/[\\/]+/)
  if(parts.at(-1)===row.name)parts.pop()
  extra=[parts.join(' / '),f.note,...(f.groups||[])].filter(Boolean).join(' · ')
 }else if(row.view===2&&!row.id)extra=''
 return [scope===row.pid?'':row.project,extra].filter(Boolean).join(' / ')
}

function attachment(item,file){
 const display=file?.alias||file?.name||''
 const text=[display,file?.name,file?.rel,item.locator,item.role].filter(Boolean).join(' ').toLowerCase()
 const parts=(file?.rel||'').split(/[\\/]/)
 if(parts.at(-1)===display)parts.pop()
 const path=parts.join(' / ')
 return {id:item.id,display,path,locator:item.locator,text}
}

// All terms not accounted for by the parent must occur on the SAME file.
// A filename from one version entry cannot match a locator on another.
function matchItems(row,words,bucket,showEach){
 const missing=words.filter(w=>!row.body.includes(w))
 let first,count=0
 for(const item of row.items){
  if(!contains(item.text,missing))continue
  if(!first)first=item
  if(showEach)bucket.push(withHit(row,item,1))
  count++
 }
 if(first&&!showEach)bucket.push(withHit(row,first,count))
}
function withHit(row,item,count){
 const hit=[item.display,item.locator,item.path].filter(Boolean).join(' · ')||'关联资料'
 return {...row,itemId:item.id,hit,hitCount:count}
}

export function searchRows(rows,{query='',scope='',arch=false,from='',to='',tag='',snap=false,category=0}){
 const words=terms(query),phrase=words.join(' '),tags=terms(tag)
 const buckets=[[],[],[],[],[]]
 const start=from?new Date(from+'T00:00:00').getTime():-Infinity
 const end=to?new Date(to+'T23:59:59.999').getTime():Infinity
 for(const r of rows){
  if(scope&&r.pid!==scope||!arch&&r.archived||category&&r.view!==category-1||snap&&!r.hasVersion)continue
  if(from||to){
   if(!r.time)continue
   if(typeof r.time==='number'?r.time<start||r.time>end:from&&r.time<from||to&&r.time>to)continue
  }
  if(tags.length&&!contains(r.labels,tags))continue
  if(!words.length){buckets[0].push(r);continue}
  if(!contains(r.body,words)){
   if(r.items?.length){
    matchItems(r,words,buckets[4],!!category)
   }
   continue
  }
  // Rank across the entire result set before the view takes a page.
  const rank=r.title===phrase||r.source===phrase?0:
   r.title.startsWith(phrase)||r.source.startsWith(phrase)?1:
   contains(r.title,words)||contains(r.source,words)?2:
   words.some(w=>r.title.includes(w)||r.source.includes(w))?3:4
  buckets[rank].push(r)
 }
 return [].concat(...buckets)
}
