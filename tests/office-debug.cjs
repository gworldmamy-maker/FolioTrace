'use strict'
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),zlib=require('node:zlib')
const {extractOfficeText}=require('../desktop/office.cjs')
function archive(entries){
 const locals=[],central=[];let offset=0
 for(const [name,text] of Object.entries(entries)){
  const n=Buffer.from(name),raw=Buffer.from(text),packed=zlib.deflateRawSync(raw),local=Buffer.alloc(30+n.length),dir=Buffer.alloc(46+n.length)
  local.writeUInt32LE(0x04034b50,0);local.writeUInt16LE(20,4);local.writeUInt16LE(8,8);local.writeUInt32LE(packed.length,18);local.writeUInt32LE(raw.length,22);local.writeUInt16LE(n.length,26);n.copy(local,30)
  dir.writeUInt32LE(0x02014b50,0);dir.writeUInt16LE(20,4);dir.writeUInt16LE(20,6);dir.writeUInt16LE(8,10);dir.writeUInt32LE(packed.length,20);dir.writeUInt32LE(raw.length,24);dir.writeUInt16LE(n.length,28);dir.writeUInt32LE(offset,42);n.copy(dir,46)
  const body=Buffer.concat([local,packed]);locals.push(body);central.push(dir);offset+=body.length
 }
 const index=Buffer.concat(central),end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50,0);end.writeUInt16LE(central.length,8);end.writeUInt16LE(central.length,10);end.writeUInt32LE(index.length,12);end.writeUInt32LE(offset,16)
 return Buffer.concat([...locals,index,end])
}
const root=fs.mkdtempSync(path.join(os.tmpdir(),'foliotrace-office-'))
function put(name,entries){const p=path.join(root,name);fs.writeFileSync(p,archive(entries));return p}
try{
 let p=put('study.docx',{'word/document.xml':'<w:document><w:body><w:p><w:r><w:t>研究问题 &amp; 方法</w:t></w:r></w:p><w:p><w:r><w:t>测量 &lt;结果&gt;</w:t></w:r></w:p></w:body></w:document>'})
 let doc=extractOfficeText(p,'.docx');assert(doc.includes('研究问题 & 方法'));assert(doc.includes('测量 <结果>'))
 p=put('data.xlsx',{'xl/workbook.xml':'<workbook><sheets><sheet name="工况" r:id="rId1"/></sheets></workbook>','xl/_rels/workbook.xml.rels':'<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>','xl/sharedStrings.xml':'<sst><si><t>时间</t></si><si><t>偏角</t></si></sst>','xl/worksheets/sheet1.xml':'<worksheet><sheetData><row r="1"><c t="s"><v>0</v></c><c t="s"><v>1</v></c></row><row r="2"><c><v>0.5</v></c><c><v>12.7</v></c></row></sheetData></worksheet>'})
 let sheet=extractOfficeText(p,'.xlsx');console.log(sheet);assert(sheet.includes('工作表 · 工况'));assert(sheet.includes('| 时间 | 偏角 |'));assert(sheet.includes('| 0.5 | 12.7 |'))
 p=put('slides.pptx',{'ppt/slides/slide2.xml':'<p:sld><p:sp><p:txBody><a:p><a:r><a:t>验证结论</a:t></a:r></a:p></p:txBody></p:sp></p:sld>','ppt/slides/slide1.xml':'<p:sld><a:p><a:r><a:t>研究目标</a:t></a:r></a:p></p:sld>'})
 const slide=extractOfficeText(p,'.pptx');assert(slide.indexOf('研究目标')<slide.indexOf('验证结论'));assert(slide.includes('幻灯片 1'))
 assert.throws(()=>extractOfficeText(path.join(root,'absent.docx'),'.docx'))
 fs.writeFileSync(path.join(root,'invalid.docx'),Buffer.alloc(100));assert.throws(()=>extractOfficeText(path.join(root,'invalid.docx'),'.docx'))
 console.log('PASS DOCX paragraphs and entity decoding; XLSX ordered worksheets and shared strings; PPTX slide ordering; malformed archives rejected')
}finally{fs.rmSync(root,{recursive:true,force:true})}

