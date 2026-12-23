'use strict'
const fs=require('node:fs'),zlib=require('node:zlib'),path=require('node:path')
function directory(buf){
 let end=-1,start=Math.max(0,buf.length-65557)
 for(let i=buf.length-22;i>=start;i--)if(buf.readUInt32LE(i)===0x06054b50){end=i;break}
 if(end<0)throw Error('Office 文件缺少有效的 ZIP 目录')
 const entries=buf.readUInt16LE(end+10),size=buf.readUInt32LE(end+12),off=buf.readUInt32LE(end+16)
 if(entries>12000||off+size>end)throw Error('Office 文件目录异常或规模超限')
 const out=new Map();let pos=off,total=0
 for(let i=0;i<entries;i++){
  if(pos+46>buf.length||buf.readUInt32LE(pos)!==0x02014b50)throw Error('Office 压缩包目录无效')
  const flags=buf.readUInt16LE(pos+8),method=buf.readUInt16LE(pos+10),packed=buf.readUInt32LE(pos+20),raw=buf.readUInt32LE(pos+24),nl=buf.readUInt16LE(pos+28),xl=buf.readUInt16LE(pos+30),cl=buf.readUInt16LE(pos+32),local=buf.readUInt32LE(pos+42)
  const name=buf.toString('utf8',pos+46,pos+46+nl)
  if(flags&1)throw Error('加密 Office 文档无法读取')
  total+=raw;if(total>48*1024*1024||raw>12*1024*1024)throw Error('Office 文本内容超出安全读取限额')
  if(name.includes('..')||name.startsWith('/'))throw Error('Office 文件包含异常路径')
  if(!name.endsWith('/')&&(/\.(xml|rels)$/i.test(name)))out.set(name,{method,packed,raw,local})
  pos+=46+nl+xl+cl
 }
 if(pos>off+size)throw Error('Office 文件目录长度无效')
 return out
}
function entry(buf,zip,name){
 const a=zip.get(name);if(!a)return ''
 const i=a.local;if(i+30>buf.length||buf.readUInt32LE(i)!==0x04034b50)throw Error('Office 文件数据无效')
 const n=buf.readUInt16LE(i+26),x=buf.readUInt16LE(i+28),start=i+30+n+x
 if(start+a.packed>buf.length)throw Error('Office 内容被截断')
 const data=buf.subarray(start,start+a.packed),out=a.method===0?data:a.method===8?zlib.inflateRawSync(data,{maxOutputLength:Math.max(1,a.raw)}):null
 if(!out)throw Error('不支持的 Office 压缩方式')
 if(out.length!==a.raw)throw Error('Office 内容长度校验失败')
 return out.toString('utf8')
}
const decode=s=>s.replace(/&#x([\da-f]{1,6});/gi,(_,n)=>String.fromCodePoint(parseInt(n,16))).replace(/&#(\d{1,7});/g,(_,n)=>String.fromCodePoint(Number(n))).replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&apos;/g,"'").replace(/&amp;/g,'&')
function text(xml){return decode(xml.replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').trim())}
function values(xml,tag){return [...xml.matchAll(new RegExp('<(?:[\\w.-]+:)?'+tag+'(?:\\s[^>]*)?>([\\s\\S]*?)<\\/(?:[\\w.-]+:)?'+tag+'>','g'))].map(m=>text(m[1]))}
function documentXml(xml){return values(xml,'p').map(x=>x).filter(Boolean)}
function sharedStrings(xml){return [...xml.matchAll(/<(?:\w+:)?si(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?si>/g)].map(a=>values(a[1],'t').join(''))}
function sheetRows(xml,shared){return [...xml.matchAll(/<(?:\w+:)?row\b[^>]*>([\s\S]*?)<\/(?:\w+:)?row>/g)].map(a=>[...a[1].matchAll(/<(?:\w+:)?c\b([^>]*)>([\s\S]*?)<\/(?:\w+:)?c>/g)].map(c=>{const v=text((c[2].match(/<(?:\w+:)?v(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?v>/)||[])[1]||values(c[2],'t').join(''));return /\bt="s"/.test(c[1])?shared[Number(v)]||'':v}))}
function safeXml(p,limit=24*1024*1024){if(fs.statSync(p).size>limit)throw Error('文件超过读取上限');const b=fs.readFileSync(p);return [b,directory(b)]}
function extractOfficeText(p,extension){
 extension=extension.toLowerCase();if(extension==='.docx'||extension==='docx'){
 const [b,z]=safeXml(p),xml=entry(b,z,'word/document.xml'),paras=[...xml.matchAll(/<(?:w:)?p(?:\s[^>]*)?>([\s\S]*?)<\/(?:w:)?p>/g)].map(a=>text(a[1])).filter(Boolean)
 if(!paras.length)throw Error('文档未发现可提取的正文段落')
 const comments=entry(b,z,'word/comments.xml')
 return '# 文档正文\n\n'+paras.join('\n\n')+(comments?'\n\n# 批注\n\n'+[...comments.matchAll(/<(?:w:)?comment\b[^>]*>([\s\S]*?)<\/(?:w:)?comment>/g)].map(a=>text(a[1])).filter(Boolean).join('\n\n'):'')
 }
 if(extension==='.xlsx'||extension==='xlsx'){
 const [b,z]=safeXml(p),shared=sharedStrings(entry(b,z,'xl/sharedStrings.xml')),book=entry(b,z,'xl/workbook.xml'),rels=entry(b,z,'xl/_rels/workbook.xml.rels'),targets={}
 for(const m of rels.matchAll(/<(?:\w+:)?Relationship\b([^>]*)\/?\s*>/g)){const a=m[1],id=(a.match(/\bId="([^"]+)/)||[])[1],target=(a.match(/\bTarget="([^"]+)/)||[])[1];if(id&&target&&!target.includes('..'))targets[id]=target.startsWith('/')?target.slice(1):path.posix.normalize('xl/'+target)}
 const sheets=[...book.matchAll(/<(?:\w+:)?sheet\b([^>]*)\/?\s*>/g)].map(m=>({name:(m[1].match(/\bname="([^"]*)"/)||[])[1]||'工作表',id:(m[1].match(/(?:r:)?id="([^"]*)"/)||[])[1]}))
 return sheets.map(({name,id})=>'# 工作表 · '+decode(name)+'\n\n'+(targets[id]?sheetRows(entry(b,z,targets[id]),shared).map(row=>'| '+row.join(' | ')+' |').join('\n'):'工作表正文不可读取')).join('\n\n')
 }
 if(extension==='.pptx'||extension==='pptx'){
 const [b,z]=safeXml(p),names=[...z.keys()].map(x=>x.match(/^ppt\/slides\/slide(\d+)\.xml$/)).filter(Boolean).map(m=>Number(m[1])).sort((a,b)=>a-b)
 const slides=names.map(n=>{const xml=entry(b,z,'ppt/slides/slide'+n+'.xml'),paras=[...xml.matchAll(/<(?:a:)?p(?:\s[^>]*)?>([\s\S]*?)<\/(?:a:)?p>/g)].map(m=>text(m[1])).filter(Boolean);return '## 幻灯片 '+n+'\n\n'+(paras.join('\n\n')||'（此页没有可提取文本或只包含图片）')})
 if(!slides.length)throw Error('未发现可读取的幻灯片')
 return '# 幻灯片文本（不含图片文字识别）\n\n'+slides.join('\n\n')
 }
 throw Error('不支持该 Office 格式')
}
module.exports={extractOfficeText}
