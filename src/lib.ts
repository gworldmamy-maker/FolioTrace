export const uid=()=>crypto.randomUUID()
export const types=['工程课题','单篇论文','网站','自定义']
export const stages=['启动 实施 评审 验收 结题','研究 初稿 投稿 返修 录用','策划 开发 上线 维护','进行中 已完成'].map(x=>x.split(' '))
export const groups=['来件 技术方案 模型与代码 数据 图件 会议 汇报 报告 交付','文献 实验 绘图脚本 插图 正文 投稿 审稿意见 回复','需求 设计稿 素材 源码 构建产物 发布记录',''].map(x=>x.split(' ').filter(Boolean))
export const fields=['委托单位 项目编号 开始日期 结束日期 交付要求','拟投期刊 稿件编号 投稿日期','站点名称 源码目录 版本标识',''].map(x=>x.split(' ').filter(Boolean))
export const roles=['内部依据','对外文件','反馈意见','原始数据','生成脚本','插图']
export const relations=['引用','生成自','取代','反馈于','用于']
export const reverse=['被引用于','生成了','被取代为','收到反馈','使用了']
export const etypes=['汇报','来件','会议','修改','反馈','发布','交付','里程碑','记录']
export const tabs=['概览','资料','画布','历程','版本与交付']
export const fmt=(t:number,time=false)=>t?new Date(t).toLocaleString('sv-SE').slice(0,time?16:10):'日期待确认'
export const today=()=>fmt(Date.now())
export const size=(n:number)=>n>=1073741824?(n/1073741824).toFixed(2)+' GB':n>=1048576?(n/1048576).toFixed(1)+' MB':n>=1024?(n/1024).toFixed(1)+' KB':n+' B'
export const short=(s:string,n=30)=>s?.length>n?s.slice(0,n-13)+'…'+s.slice(-12):s
export const base=(s:string)=>s?.split(/[\\/]/).pop()||s
export const sourcePath=(origin:string,rel:string)=>base(origin)&&base(origin)!==rel?base(origin)+' / '+rel:rel
export const ext=(s:string)=>s?.includes('.')?s.split('.').pop()?.toLowerCase():''
export const match=(q:string,...args:any[])=>{let hay=args.join(' ').toLowerCase();return q.toLowerCase().trim().split(/\s+/).every(x=>hay.includes(x))}
export const split=(s='')=>s.split(/[,，、\n]/).map(x=>x.trim()).filter(Boolean)
export const node=(label:string,parent='',extra={})=>({id:uid(),label,parent,x:0,y:0,...extra})
export function board(name:string,title:string,gs=[]){
 let root=node(title)
 return {id:uid(),name,nodes:[root,...gs.map((s,i)=>node(s,root.id,{x:i%2?256:-256,y:(Math.floor(i/2)-Math.floor((gs.length-1)/4))*84}))]}
}
export function appendRoots(project,roots,extra){
 const merged=[...roots]
 for(const entry of extra){
  const same=(r:any)=>r.p.toLowerCase()===entry.p.toLowerCase()
  if(merged.some(same))continue
  const prior=project?.detachedDirs?.find(same)
  merged.push(prior&&entry.folder&&!merged.some(r=>r.id===prior.id)?{...entry,id:prior.id}:entry)
 }
 return merged
}
export function create(type:number,cat:string,name=''){
 return {id:uid(),created:Date.now(),name,type,cat,groups:[...groups[type]],stage:stages[type][0],fields:fields[type].map(name=>({name,type:name.includes('日期')?'日期':'文本',value:''})),tags:'',desc:'',roots:[],events:[],boards:[],related:[],view:0}
}
export async function call(key:string,...a:any[]){
 let r=await (window as any).desk.call(key,...a)
 if(r.error)throw Error(r.error)
 return r.value
}
export function flatten(cats,parent='',level=0){return cats.filter(x=>(x.parent||'')===parent).flatMap(x=>[{...x,level},...flatten(cats,x.id,level+1)])}
export function diff(a,b){
 const left=new Map(a.items.map(x=>[x.id,x])),right=new Map(b.items.map(x=>[x.id,x]))
 return [...new Set([...left.keys(),...right.keys()])].map(id=>{
 let l=left.get(id),r=right.get(id)
 return {name:(r||l).name,change:!l?'新增':!r?'删除':[l.hash!==r.hash?'内容变化':'',l.rel!==r.rel||l.root!==r.root?'改名或迁移':''].filter(Boolean).join('、')||'未变化',before:l?.rel,after:r?.rel}
 })
}
