import {branchView,incoming} from './boardBranches.mjs'
import {flowPaths,isPoint,sameEnd,via} from './boardFlow.mjs'
import {columnBranch} from './mapDesign.mjs'

// Limits apply only to geometric comparisons. Structural checks cover the entire board.
const detailLimit=30, wireLimit=5000, pairLimit=500000, segmentLimit=4000000
const gap=12
const pair=(a,b)=>a<b?a+':'+b:b+':'+a

// Mirror Board.svelte's tree curves, including its automatic offset for a parallel flow.
function branchPoints({parent:a,n:z,key},b,parallel,sizes){
 const bend=b.bends?.[key]||(parallel.has(pair(a.id,z.id))?
  Math.abs(a.x-z.x)>=Math.abs(a.y-z.y)?{x:0,y:40}:{x:48,y:0}:null)
 if(bend)return polyline(via(a,z,bend).d)
 const column=columnBranch(a,z,sizes)
 if(column)return column.points
 const mid=(a.x+z.x)/2
 return polyline('M'+a.x+' '+a.y+' C'+mid+' '+a.y+' '+mid+' '+z.y+' '+z.x+' '+z.y)
}

// The renderer emits only absolute M/L/H/Q/C commands. Flatten its actual paths,
// rather than assuming that the centre-to-centre chord is visible on screen.
function polyline(d){
 const words=d.match(/[MLHQC]|[-+]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/gi)
 let i=0
 const point=()=>({x:+words[i++],y:+words[i++]})
 const out=[]
 while(i<words.length){
  const op=words[i++],a=out.at(-1)
  if(op==='M'||op==='L')out.push(point())
  else if(op==='H')out.push({x:+words[i++],y:a.y})
  else if(op==='Q'||op==='C'){
   const b=point(),c=op==='C'?point():null,z=point()
   const length=Math.hypot(z.x-a.x,z.y-a.y)
   const deviation=p=>Math.abs((z.x-a.x)*(p.y-a.y)-(z.y-a.y)*(p.x-a.x))/(length||1)
   const curvature=Math.max(deviation(b),c?deviation(c):0)
   const steps=Math.min(41,1+2*Math.ceil(Math.sqrt(curvature)))
   for(let j=1;j<steps;j++){
    const t=j/steps,s=1-t
    const at=k=>c?s**3*a[k]+3*s*s*t*b[k]+3*s*t*t*c[k]+t**3*z[k]:s*s*a[k]+2*s*t*b[k]+t*t*z[k]
    out.push({x:at('x'),y:at('y')})
   }
   out.push(z)
  }else throw Error('画布连线路径格式无效')
 }
 return out
}

function wire(id,from,to,points){
 let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity
 for(const p of points){
  left=Math.min(left,p.x);right=Math.max(right,p.x)
  top=Math.min(top,p.y);bottom=Math.max(bottom,p.y)
 }
 return {id,from,to,points,left,right,top,bottom}
}

// Separating axes for a segment and a rectangle. A touch at the boundary is not a cut.
function cuts(a,b,r){
 if(Math.max(a.x,b.x)<=r.left||Math.min(a.x,b.x)>=r.right||
    Math.max(a.y,b.y)<=r.top||Math.min(a.y,b.y)>=r.bottom)return false
 const dx=b.x-a.x,dy=b.y-a.y
 return Math.abs(dx*(a.y-r.y)-dy*(a.x-r.x)) < Math.abs(dx)*r.ry+Math.abs(dy)*r.rx
}

function crosses(a,b,c,d){
 const dx=b.x-a.x,dy=b.y-a.y,ex=d.x-c.x,ey=d.y-c.y
 const det=dx*ey-dy*ex
 if(Math.abs(det)<1e-8)return false
 const t=((c.x-a.x)*ey-(c.y-a.y)*ex)/det,u=((c.x-a.x)*dy-(c.y-a.y)*dx)/det
 // Collinear runs, shared rail bends and T junctions are not crossings.
 return t>0&&t<1&&u>0&&u<1
}

// Sweep along whichever axis has fewer projected neighbours. A column of
// hundreds of unrelated nodes should not exhaust the pair limit just on x.
function density(items,start,end){
 let lo=Infinity,hi=-Infinity,total=0
 for(const item of items){
  lo=Math.min(lo,item[start]);hi=Math.max(hi,item[end])
  total+=item[end]-item[start]+gap
 }
 return total/(hi-lo+gap)
}

export function auditBoard(b,sizes=new Map(),captions=[]){
 const nodes=b.nodes||[],flows=b.flows||[],byId=new Map(nodes.map(n=>[n.id,n]))
 const {visible,branches}=branchView(nodes,byId)
 const shown=new Set(visible.map(n=>n.id)),attached=new Set()
 const summary={nodes:nodes.length,edges:0,visibleNodes:shown.size,visibleEdges:branches.length,
  overlaps:0,crossings:0,obstructions:0,loose:0,isolated:0,crowded:0,labelCollisions:0,total:0}
 const issues=[],notes=[]
 function flag(kind,a,b,message){
  summary.total++
  if(issues.length<detailLimit)issues.push({kind,ids:b===undefined?[a]:[a,b],message})
 }
 function inspect(id,from,to){
  summary.edges++
  if(byId.has(from))attached.add(from)
  if(byId.has(to))attached.add(to)
  if(!byId.has(from)||!byId.has(to)||sameEnd(from,to)){
   summary.loose++
   flag('loose',id,undefined,sameEnd(from,to)?'连线两端重合':'连线有未接入节点的端点')
  }
 }
 for(const n of nodes)for(const e of incoming(n))inspect(e.key,e.from,n.id)
 const drawn=[],parallel=new Set()
 for(const f of flows){
  inspect(f.id,f.from,f.to)
  if(!isPoint(f.from)&&!isPoint(f.to))parallel.add(pair(f.from,f.to))
  if((isPoint(f.from)||shown.has(f.from))&&(isPoint(f.to)||shown.has(f.to))&&!sameEnd(f.from,f.to)){
   summary.visibleEdges++
   if(drawn.length<wireLimit)drawn.push(f)
  }
 }
 let estimates=0
 const items=visible.map(n=>{
  const size=sizes.get(n.id)
  if(!(size?.w||n.width)||!(size?.h||n.height))estimates++
  const rx=(size?.w||n.width||154)/2,ry=(size?.h||n.height||46)/2
  return {id:n.id,x:n.x,y:n.y,rx,ry,left:n.x-rx,right:n.x+rx,top:n.y-ry,bottom:n.y+ry}
 })
 let partial=summary.visibleEdges>wireLimit
 for(const {f,d} of flowPaths(drawn,visible,sizes))items.push(wire(f.id,f.from,f.to,polyline(d)))
 for(const e of branches.slice(0,wireLimit-drawn.length)){
  items.push(wire(e.key,e.from,e.n.id,branchPoints(e,b,parallel,sizes)))
 }

 for(const caption of captions.slice(0,wireLimit))items.push(caption)
 const bounds={left:Infinity,top:Infinity,right:-Infinity,bottom:-Infinity}
 for(const item of items){
  bounds.left=Math.min(bounds.left,item.left);bounds.top=Math.min(bounds.top,item.top)
  bounds.right=Math.max(bounds.right,item.right);bounds.bottom=Math.max(bounds.bottom,item.bottom)
 }
 const width=Math.ceil(bounds.right-bounds.left),height=Math.ceil(bounds.bottom-bounds.top)
 const composition=items.length?{width,height,fit_1280x720:Math.floor(100*Math.min(1,1200/width,640/height))/100}:null

 // Skip distant objects. Count each pair once, even
 // when a curved wire goes through the same node more than once.
 let pairs=0,segments=0
 const vertical=density(items,'top','bottom')<density(items,'left','right')
 const start=vertical?'top':'left',end=vertical?'bottom':'right'
 items.sort((a,b)=>a[start]-b[start])
 sweep:for(let i=0;i<items.length;i++){
  const a=items[i]
  for(let j=i+1;j<items.length;j++){
   const b=items[j]
   if(b[start]>=a[end]+gap)break
   if(++pairs>pairLimit){partial=true;break sweep}
   const dx=Math.max(a.left-b.right,b.left-a.right),dy=Math.max(a.top-b.bottom,b.top-a.bottom)
   if(dx>=gap||dy>=gap)continue
   if(a.caption||b.caption){
    if(!a.points&&!b.points&&dx<0&&dy<0){
     summary.labelCollisions++
     flag('label_collision',a.id,b.id,a.caption&&b.caption?'两处连线文字重叠':'连线文字被节点挡住')
    }
    continue
   }
   if(!a.points&&!b.points){
    if(dx<0&&dy<0){
     summary.overlaps++;flag('overlap',a.id,b.id,'节点外框重叠')
    }else if(Math.hypot(Math.max(0,dx),Math.max(0,dy))<gap){
     summary.crowded++;flag('crowded',a.id,b.id,'节点间距不足 12 像素')
    }
   }else if(dx<=0&&dy<=0){
    if(a.points&&b.points){
     if(sameEnd(a.from,b.from)||sameEnd(a.from,b.to)||sameEnd(a.to,b.from)||sameEnd(a.to,b.to))continue
     const x=a.points,y=b.points
     check:for(let k=1;k<x.length;k++)for(let l=1;l<y.length;l++){
      if(++segments>segmentLimit){partial=true;break sweep}
      if(crosses(x[k-1],x[k],y[l-1],y[l])){
       summary.crossings++;flag('crossing',a.id,b.id,'两条连线交叉')
       break check
      }
     }
    }else{
     const line=a.points?a:b,box=a.points?b:a
     if(box.id===line.from||box.id===line.to)continue
     for(let k=1;k<line.points.length;k++){
      if(++segments>segmentLimit){partial=true;break sweep}
      if(cuts(line.points[k-1],line.points[k],box)){
       summary.obstructions++;flag('obstruction',line.id,box.id,'连线穿过其他节点')
       break
      }
     }
    }
   }
  }
 }
 // The root may intentionally serve as a free-standing research map title.
 for(const n of nodes)if(n!==nodes[0]&&n.mapRole!=='title'&&!attached.has(n.id)){
  summary.isolated++;flag('isolated',n.id,undefined,'节点没有分支或流程连线')
 }
 if(estimates)notes.push(estimates+' 个节点的尺寸采用估值')
 if(visible.length<nodes.length)notes.push('折叠隐藏的内容只检查连接状态')
 if(partial)notes.push('大图检查达到上限（'+wireLimit+' 条线、'+pairLimit+' 对对象或 '+segmentLimit+' 次线段测试），几何问题仅计已发现项，连接状态已完整检查')
 return {summary,issues,composition,truncated:summary.total>issues.length,partial,notes}
}
