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
  rows.push({pid:p.id,project:p.name,archived:!!p.archived,view,id,name,extra,time,hasVersion,labels,body,title,source,boardId})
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
  add(p,1,f.id,f.alias||f.name,[f.rel||f.name,f.note,...(f.groups||[])].filter(Boolean).join(' · '),f.mtime,f.tags,saved.get(p.id)?.files.has(f.id),'',f.name)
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
  for(const e of events.values())if(!e.removed)add(p,3,e.id,e.title,[e.type,e.note,...e.items.map(i=>i.locator)].filter(Boolean).join(' · '),e.date,e.tags,saved.get(p.id)?.events.has(e.id))
 }
 for(const v of versions){
  const p=byProject.get(v.pid)
  if(p)add(p,4,v.id,v.title,v.items.length+' 份留存文件',v.time,'',true)
 }
 return rows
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
  if(!contains(r.body,words))continue
  // Rank across the entire result set before the view takes a page.
  const rank=r.title===phrase||r.source===phrase?0:
   r.title.startsWith(phrase)||r.source.startsWith(phrase)?1:
   contains(r.title,words)||contains(r.source,words)?2:
   words.some(w=>r.title.includes(w)||r.source.includes(w))?3:4
  buckets[rank].push(r)
 }
 return [].concat(...buckets)
}
