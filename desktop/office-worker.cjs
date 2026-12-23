'use strict'
const {parentPort,workerData}=require('node:worker_threads')
const fs=require('node:fs'),path=require('node:path')
const {unzipSync,strFromU8}=require('fflate')
const MB=1024*1024
const maxChars=240000
function unpack(buffer,keep) {
 let count=0,total=0
 return unzipSync(buffer,{filter:e=>{
   if(++count>12000)throw Error('压缩包条目过多')
   if(!keep(e.name))return false
   total+=e.originalSize
   if(total>64*MB||e.originalSize>20*MB||e.originalSize<0)throw Error('解压后内容过大')
   return true
 }})
}
function sheets(buffer){
 const XLSX=require('@e965/xlsx')
 const book=XLSX.read(buffer,{type:'buffer',sheetRows:300,cellFormula:false,cellHTML:false,bookVBA:false,cellStyles:false,cellText:true})
 const pages=[]
 let partial=false,budget=maxChars,cells=16000
 for(const name of book.SheetNames){
  if(pages.length>=60||budget<=0||cells<=0){partial=true;break}
  const sheet=book.Sheets[name],rows=[]
  let colNames=[],first=1
  if(sheet?.['!ref']){
   const range=XLSX.utils.decode_range(sheet['!ref'])
   first=range.s.r+1
   const end=Math.min(range.e.c,range.s.c+39)
   if(sheet['!fullref']||range.e.c>end||range.e.r>299)partial=true
   for(let c=range.s.c;c<=end;c++)colNames.push(XLSX.utils.encode_col(c))
   for(let r=range.s.r;r<=Math.min(range.e.r,299);r++){
    if(cells<colNames.length||budget<=0){partial=true;break}
    rows.push(colNames.map(col=>{
     const cell=sheet[col+(r+1)],s=cell?XLSX.utils.format_cell(cell):''
     cells--
     const value=s.slice(0,Math.min(2000,budget));budget-=value.length
     if(value.length<s.length)partial=true
     return value
    }))
   }
  }
  pages.push({name,rows,colNames,first})
 }
 if(!pages.length)throw Error('没有可读工作表')
 return {type:'sheets',pages,partial}
}
function deck(list,legacy=false){
 if(!list.length)throw Error('文件没有可提取的幻灯片文本')
 let left=maxChars,partial=false
 const pages=[]
 for(const body of list){
  if(pages.length>=180||left<=0){partial=true;break}
  const text=body.slice(0,left)
  if(text.length<body.length)partial=true
  left-=text.length
  pages.push({name:'幻灯片 '+(pages.length+1),text})
 }
 return {type:'slides',pages,partial,legacy}
}
function presentation(zip){
 const xml=k=>zip[k]?strFromU8(zip[k]):''
 const attr=(s,k)=>s.match(new RegExp('(?:^|\\s)'+k+'=["\\x27]([^"\\x27]+)'))?.[1]
 const targets=new Map()
 for(const [tag] of xml('ppt/_rels/presentation.xml.rels').matchAll(/<Relationship\s[^>]*>/g)){
  const target=attr(tag,'Target')
  if(target)targets.set(attr(tag,'Id'),target.startsWith('/')?target.slice(1):path.posix.normalize('ppt/'+target))
 }
 let names=[]
 for(const [tag] of xml('ppt/presentation.xml').matchAll(/<p:sldId\s[^>]*>/g)){
  const name=targets.get(attr(tag,'r:id'))
  if(name&&zip[name])names.push(name)
 }
 if(!names.length)names=Object.keys(zip).filter(k=>/^ppt\/slides\/slide\d+\.xml$/.test(k)).sort((a,b)=>a.localeCompare(b,'en',{numeric:true}))
 const decode=s=>s.replace(/&#x([\da-f]{1,6});/gi,(_,n)=>String.fromCodePoint(parseInt(n,16))).replace(/&#(\d{1,7});/g,(_,n)=>String.fromCodePoint(+n)).replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&apos;/g,"'").replace(/&amp;/g,'&')
 return deck(names.map(name=>{
  const parts=[]
  for(const [tag,t] of xml(name).matchAll(/<a:t(?:\s[^>]*)?>([^<]*)<\/a:t>|<\/a:p>|<a:br\s*\/>/g))parts.push(t==null?'\n':decode(t))
  return parts.join('').trim()
 }))
}
function legacySlides(buf){
 const CFB=require('cfb')
 const stream=CFB.find(CFB.read(buf,{type:'buffer'}),'PowerPoint Document')
 if(!stream)throw Error('缺少旧版幻灯片内容')
 const b=Buffer.from(stream.content)
 const lists=[],fallback=[]
 function walk(start,end,level,parts){
  if(level>32)throw Error('幻灯片层级过深')
  let current=parts
  for(let i=start;i+8<=end;){
   const flag=b.readUInt16LE(i),type=b.readUInt16LE(i+2),pos=i+8,next=pos+b.readUInt32LE(i+4)
   if(next>end)break
   if(type===4080&&(flag>>4)===0){
    const list=[]
    walk(pos,next,level+1,{list})
    if(list.length)lists.push(list)
   }else if(type===1011&&parts?.list){
    current=[];parts.list.push(current)
   }else if(type===1006){
    const blocks=[];walk(pos,next,level+1,blocks);fallback.push(blocks)
   }else if((flag&15)===15)walk(pos,next,level+1,current)
   else if(Array.isArray(current)&&(type===4000||type===4008)){
    const value=b.toString(type===4000?'utf16le':'latin1',pos,next).replace(/\r|\v/g,'\n').replace(/\0/g,'').trim()
    if(value)current.push(value)
   }
   i=next
  }
 }
 walk(0,b.length,0,null)
 const list=lists.at(-1)||fallback
 return deck(list.map((parts,i)=>(parts.length?parts:fallback[i]||[]).join('\n')),true)
}
async function parseOffice(file,ext){
 if(fs.statSync(file).size>48*MB)throw Error('文件超过 48 MB')
 const b=fs.readFileSync(file)
 if(b.length>48*MB)throw Error('文件超过 48 MB')
 const modern=b[0]===80&&b[1]===75
 if(!modern&&b.readUInt32LE(0)!==0xe011cfd0)throw Error('格式不受支持')
 let zip
 if(modern){
  zip=unpack(b,name=>/^ppt\/(?:presentation\.xml|_rels\/presentation\.xml\.rels|slides\/slide\d+\.xml)$/.test(name))
  if(ext.startsWith('.ppt'))return presentation(zip)
  // Validate compressed member sizes before third-party parsers expand the file.
  let sum=0
  const {unzipSync}=require('fflate')
  unzipSync(b,{filter:e=>{
    sum+=e.originalSize
    if(sum>96*MB||e.originalSize>32*MB||e.originalSize<0)throw Error('压缩文档过大')
    return false
  }})
 }
 if(ext.startsWith('.xls'))return sheets(b)
 if(ext.startsWith('.ppt'))return legacySlides(b)
 if(modern){
  const mammoth=require('mammoth')
  const {value}=await mammoth.convertToHtml({buffer:b},{externalFileAccess:false,convertImage:mammoth.images.imgElement(()=>Promise.resolve({alt:'[图片]'}))})
  if(!value.trim())throw Error('无可读正文')
  return {type:'word',html:value.slice(0,maxChars),partial:value.length>maxChars}
 }
 const Extractor=require('word-extractor')
 const doc=await new Extractor().extract(b)
 const text=doc.getBody()
 if(!text.trim())throw Error('无可读正文')
 return {type:'word',text:text.slice(0,maxChars),partial:text.length>maxChars}
}
module.exports={parseOffice}
if(parentPort&&workerData?.previewOffice)parseOffice(workerData.file,workerData.ext).then(result=>parentPort.postMessage(result),()=>parentPort.postMessage({failed:true}))

