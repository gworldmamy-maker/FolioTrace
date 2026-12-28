// The same decision drives the pointer feedback and the actual drop.
// Native drags are copy-only; moves never cross a volume implicitly.
const canon=p=>p.replaceAll('/','\\').replace(/\\+$/,'').toLowerCase()
const drive=p=>p.match(/^(?:[a-z]:|\\\\[^\\]+\\[^\\]+)/i)?.[0]?.toLowerCase()
export function dropAction(sources,directory,{ctrl=false,shift=false,alt=false,external=false}={}){
 if(!directory)return {label:external?'拖到资料区或文件夹复制':''}
 if(directory.choose)return {mode:'choose',label:'松开后选择复制位置'}
 const to=canon(canon(directory.r.p)+'\\'+directory.path)
 const name=directory.name||to
 if(external)return {mode:'copy',label:'复制到 '+name}
 if(!sources.length)return {label:'请选择可用的原件'}
 let different=false,allHere=true,someHere=false
 for(const item of sources){
  const from=canon(item.p)
  if(item.folder&&to===from)return {label:''}
  if(item.folder&&to.startsWith(from+'\\'))return {label:'不能放入子目录'}
  if(drive(to)!==drive(from))different=true
  const here=from.slice(0,from.lastIndexOf('\\'))===to
  allHere&&=here
  someHere||=here
 }
 if(ctrl&&shift)return {label:'不支持创建快捷方式'}
 if(shift&&different)return {label:'跨盘请使用复制'}
 if(ctrl||different)return {mode:'copy',label:allHere?'在此创建副本':'复制到 '+name}
 if(someHere)return allHere?{label:''}:{label:'部分已在此目录 · 按 Ctrl 复制'}
 return alt?{mode:'ask',label:'松开选择移动或复制'}:{mode:'move',label:'移动到 '+name}
}

export function boxIndices(rect,{count,columns=1,rowHeight,cellWidth=Infinity,gap=0,inset=0}){
 if(!count||!rowHeight||!cellWidth)return []
 const first=Math.max(0,Math.floor((rect.top-inset)/rowHeight))
 const last=Math.min(Math.ceil(count/columns)-1,Math.floor((rect.bottom-inset)/rowHeight))
 const result=[]
 for(let r=first;r<=last;r++){
  const y=inset+r*rowHeight
  if(y+rowHeight-gap<=rect.top||y>=rect.bottom)continue
  for(let c=0;c<columns;c++){
   const index=r*columns+c
   if(index>=count)break
   if(cellWidth!==Infinity){
    const x=inset+c*cellWidth
    if(x+cellWidth-gap<=rect.left||x>=rect.right)continue
   }
   result.push(index)
  }
 }
 return result
}

export function edgeSpeed(y,height){
 const band=Math.min(38,height/4)
 if(y<band)return -Math.ceil(Math.min(1,(band-y)/band)*18)
 if(y>height-band)return Math.ceil(Math.min(1,(y-height+band)/band)*18)
 return 0
}
export const entryKey=x=>x.children?x.key:x.id
export function selectionKeys(items,anchor,target,base,extend,toggle){
 const set=new Set(toggle?base:[])
 const key=entryKey(target)
 const i=extend&&anchor?items.findIndex(x=>entryKey(x)===anchor):-1
 if(i>=0){
  const j=items.indexOf(target)
  for(let k=Math.min(i,j);k<=Math.max(i,j);k++)set.add(entryKey(items[k]))
 }else if(set.has(key))set.delete(key)
 else set.add(key)
 return set
}
