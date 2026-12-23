'use strict'
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const XLSX=require('@e965/xlsx'),CFB=require('cfb'),{zipSync}=require('fflate')
const preview=require('../desktop/office-preview.cjs')
const folder=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'foliotrace-preview-'))
const outputs=new Set()
async function get(ext,bytes){
 const file=path.join(folder,'文档'+ext)
 fs.writeFileSync(file,bytes)
 outputs.add(file)
 const result=await preview(file,ext)
 assert(fs.readFileSync(file).equals(bytes))
 return result.office
}
function pack(parts){return Buffer.from(zipSync(Object.fromEntries(Object.entries(parts).map(([key,s])=>[key,Buffer.from(s)]))))}
function record(flag,type,...pieces){
 const prefix=Buffer.alloc(8),data=Buffer.concat(pieces)
 prefix.writeUInt16LE(flag,0);prefix.writeUInt16LE(type,2);prefix.writeUInt32LE(data.length,4)
 return Buffer.concat([prefix,data])
}
async function run(){
 const book=XLSX.utils.book_new()
 for(const name of ['试验','对照'])XLSX.utils.book_append_sheet(book,XLSX.utils.aoa_to_sheet([['温度',null,'时间'],[45,0,name]]),name)
 for(const type of ['xls','xlsx']){
  const x=await get('.'+type,XLSX.write(book,{bookType:type,type:'buffer'}))
  assert.equal(x.pages.length,2);assert.deepEqual(x.pages[0].rows[0],['温度','','时间']);assert.deepEqual(x.pages[1].rows[1],['45','0','对照'])
 }
 const mime='application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml'
 const doc=await get('.docx',pack({'[Content_Types].xml':'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Override PartName="/word/document.xml" ContentType="'+mime+'"/></Types>','word/document.xml':'<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>正常显示</w:t></w:r></w:p></w:body></w:document>'}))
 assert(doc.html.includes('正常显示'))
 const pptx=await get('.pptx',pack({'ppt/presentation.xml':'<p:sldIdLst><p:sldId r:id="r2"/><p:sldId r:id="r1"/></p:sldIdLst>','ppt/_rels/presentation.xml.rels':'<Relationships><Relationship Id="r1" Target="slides/slide1.xml"/><Relationship Id="r2" Target="slides/slide2.xml"/></Relationships>','ppt/slides/slide2.xml':'<a:p><a:t>首页</a:t></a:p>','ppt/slides/slide1.xml':'<a:p><a:t>第二</a:t><a:t>页</a:t></a:p>'}))
 assert.deepEqual(pptx.pages.map(x=>x.text),['首页','第二页'])
 const ole=CFB.utils.cfb_new()
 CFB.utils.cfb_add(ole,'PowerPoint Document',record(15,1000,record(15,4080,...['旧版','第二页'].flatMap(t=>[record(0,1011,Buffer.alloc(20)),record(0,4000,Buffer.from(t,'utf16le'))]))))
 const ppt=await get('.ppt',CFB.write(ole,{type:'buffer'}))
 assert.deepEqual(ppt.pages.map(x=>x.text),['旧版','第二页'])
 await assert.rejects(get('.doc',Buffer.from('broken')))
 console.log('PASS worker XLS/XLSX blank cells & zero, DOCX, PPTX ordering, PPT binary text, malformed .doc, originals unchanged')
}
run().finally(()=>{
 for(const file of outputs)fs.unlinkSync(file)
 fs.rmdirSync(folder)
}).catch(err=>{console.error(err.message,err.stack.slice(0,300));process.exitCode=1})

