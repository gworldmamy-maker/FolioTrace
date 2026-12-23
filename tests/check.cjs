const fs=require('fs'),path=require('path'),assert=require('node:assert/strict')
const {Catalog,uid,digest,space,copy}=require('../desktop/catalog.cjs')
const root=path.resolve('tests/run-'+Date.now()),db=path.join(root,'db'),src=path.join(root,'工程样例'),other=path.join(root,'补充目录')
const code=require('esbuild').transformSync(fs.readFileSync('src/lib.ts','utf8'),{loader:'ts',format:'cjs'}).code
const mod={exports:{}};new Function('module','exports',code)(mod,mod.exports)
const {create,board,node,diff}=mod.exports
function add(name,text){let p=path.join(root,name);fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,text);return p}
const log=(...a)=>console.log(...a)
async function check(){
 const noop=()=>{}
 let lib=new Catalog(db)
 const files=[
 add('工程样例/汇报/阶段汇报.pptx','PPT V1'),add('工程样例/汇报/最终版.pptx','A'),
 add('补充目录/最终版.pptx','B'),add('工程样例/仿真/plot_case.m','% 按工况绘制横向偏差\ncaseId = 3;\nt = 0:0.01:10;\ny = exp(-0.4*t).*sin(2.5*t);\nplot(t,y); grid on;\nxlabel("时间 / s");'),
 add('工程样例/数据/case_03.mat','internal'),add('工程样例/评审/修改意见.docx','feedback'),add('工程样例/'+('中文子层/').repeat(10)+'深层.txt','ok'),add('网站/dist/index.html','index'),add('网站/build/app.js','123'),add('论文/返修记录.md','## 修改记录\n补充曲线分析')]
 const pic=require('@napi-rs/canvas').createCanvas(780,430),ctx=pic.getContext('2d')
 ctx.fillStyle='#ffffff';ctx.fillRect(0,0,780,430);ctx.strokeStyle='#d7e1dc'
 for(let i=0;i<10;i++){ctx.beginPath();ctx.moveTo(50,32+i*40);ctx.lineTo(750,32+i*40);ctx.stroke()}
 for(let j=0;j<2;j++){ctx.strokeStyle=j?'#d59047':'#0a766d';ctx.lineWidth=4;ctx.beginPath();for(let x=50;x<750;x++){let t=(x-50)/100;ctx.lineTo(x,215-170*Math.exp(-(j?.48:.32)*t)*Math.sin(3.2*t+j*.12))}ctx.stroke()}
 files.push(add('工程样例/图件/曲线对比.png',pic.toBuffer('image/png')))
 const doc=new (require('@napi-rs/canvas').PDFDocument)();let page=doc.beginPage(400,500);page.fillText('FolioTrace test',80,90);doc.endPage();files.push(add('工程样例/评审/设计说明.pdf',doc.close()))
 let hashes=await Promise.all(files.map(x=>digest(x)))
 let [p,q,w]=lib.data.projects=['海风 工程课题','海岸生态论文','个人网站'].map((name,i)=>{
 let a=create(i,lib.data.cats[i].id,name);a.stage=['评审','返修','上线'][i];a.pin=true;a.boards=[board('项目总图',name,a.groups)];a.visited=Date.now()-i*86400000
 a.desc=['整理模型、工况数据与历次汇报，跟踪评审意见和验证进展。','修订论文插图及回复信。','整理网站发布资料。'][i]
 a.events=[{id:uid(),type:['汇报','修改','发布'][i],title:['第二轮汇报','返修意见整理','首页改版发布'][i],date:'2025-05-'+(20-i),precision:'日',retro:true,recorded:Date.now(),items:[],note:'整理本次材料，确认后续修改内容。'}];return a})
 p.roots=await lib.inspect([src,other,path.join(src,'汇报')]);q.roots=await lib.inspect([path.join(root,'论文')]);w.roots=await lib.inspect([path.join(root,'网站')])
 lib.save(lib.data)
 for(let a of [p,q,w]){let res=await lib.scan(a.id,{},noop);assert.deepEqual(res.errors,[])}
 assert.equal(lib.list().length,files.length)
 let all=lib.list(),file=name=>all.find(a=>a.name===name),ppt=file('阶段汇报.pptx'),img=file('曲线对比.png'),script=file('plot_case.m'),mat=file('case_03.mat'),feedback=file('修改意见.docx')
 assert.equal(all.filter(a=>a.name==='最终版.pptx').length,2)
 assert(file('深层.txt')&&file('index.html')&&file('app.js'))
 lib.info(p.id,[img.id],{alias:'工况 03 · 曲线对比',groups:['图件'],tags:'工况 03',pin:true})
 lib.info(p.id,[ppt.id],{pin:true})
 lib.reference(q.id,img.id,p.id,'')
 lib.info(q.id,[img.id],{hidden:1});assert.equal(lib.list().find(a=>a.id===img.id&&a.pid===p.id).hidden,0);lib.reference(q.id,img.id,p.id,'')
 assert.deepEqual(await Promise.all(files.map(x=>digest(x))),hashes)
 log('PASS deep paths, duplicates, overlap, cross references, originals unchanged')
 let data=lib.data,pr=lib.project(p.id),ev=pr.events[0]
 ev.items=[ppt,img,script,mat,feedback].map((a,i)=>({id:a.id,role:i?'内部依据':'对外文件',locator:i?'':'第 12 页'}))
 let b=pr.boards[0],r=b.nodes[0];b.nodes=[r]
 function link(x,y,parent,label,ref={}){let n=node(label,parent.id,{x,y,...ref});b.nodes.push(n);return n}
 let e=link(245,0,r,'第二轮汇报',{event:ev.id}),g=link(-235,-67,r,'模型与数据'),h=link(-235,90,r,'来件与依据')
 link(-475,-108,g,script.name,{file:script.id});link(-475,-27,g,mat.name,{file:mat.id});link(-475,90,h,'设计说明.pdf',{file:file('设计说明.pdf').id})
 link(490,-108,e,'阶段汇报 · 第 12 页',{file:ppt.id});link(490,0,e,img.name,{file:img.id});link(490,108,e,feedback.name,{file:feedback.id})
 data.edges=[{a:img.id,b:script.id,type:'生成自',pid:p.id},{a:img.id,b:mat.id,type:'引用',pid:p.id},{a:ppt.id,b:img.id,type:'引用',note:'第 12 页',pid:p.id}]
 data.public=[img.id];data.recent=[ppt,img,script].map((a,i)=>({pid:p.id,id:a.id,time:Date.now()-i*3800000}));lib.save(data)
 let v1=await lib.snapshot(p.id,'第二轮汇报 · V1',ev.id,ev.items,{},noop)
 fs.writeFileSync(ppt.p,'PPT V2');let v2=await lib.snapshot(p.id,'第二轮汇报 · V2',ev.id,ev.items,{},noop)
 assert.equal(diff(v1,v2).filter(a=>a.change==='内容变化').length,1)
 assert.equal(fs.readFileSync(lib.resolve(ppt.id,v1.id),'utf8'),'PPT V1');assert.equal(await lib.verify(v2.id,{},noop),5)
 let out=await lib.deliver(root,v1.id,[ppt.id],{},noop)
 let manifest=fs.readFileSync(path.join(out,'交付清单.json'),'utf8')
 assert.equal(JSON.parse(manifest).length,1);assert(!manifest.includes(':\\')&&!manifest.includes('plot_case'))
 log('PASS two versions, diff, historic bytes, filtered delivery')
 let j={};await assert.rejects(lib.snapshot(p.id,'取消',ev.id,ev.items,j,()=>j.cancel=true))
 assert.equal(lib.versions().length,2);assert.throws(()=>space(root,Number.MAX_SAFE_INTEGER))
 fs.renameSync(other,other+'-新');await lib.scan(p.id,{},noop);assert(lib.list().some(a=>a.status==='离线'))
 let map=await lib.map(p.id,p.roots[1].id,other+'-新');lib.remap(map.token,map.matches.map(a=>a.id))
 await assert.rejects(lib.scan(p.id,{cancel:true},noop));assert.equal(lib.list().length,all.length+1)
 log('PASS cancelled scan/snapshot, space guard, offline folder and relocation')
 await assert.rejects(lib.backup(src,false,{},noop),/重复索引/)
 await assert.rejects(lib.deliver(src,v1.id,[ppt.id],{},noop),/重复索引/)
 lib.reference(q.id,ppt.id,p.id,v1.id)
 lib.info(q.id,[ppt.id],{alias:'外部资料',hidden:1})
 lib.reference(q.id,ppt.id,p.id,v2.id)
 let again=lib.list().find(x=>x.id===ppt.id&&x.pid===q.id)
 assert.equal(again.alias,'外部资料');assert.equal(again.ver,v2.id)
 assert.equal(fs.readFileSync(lib.resolve(again.id,again.ver),'utf8'),'PPT V2')
 lib.info(p.id,[img.id],{hidden:1});lib.renameGroup(p.id,'图件','图表');lib.info(p.id,[img.id],{hidden:0})
 assert(lib.list().find(x=>x.id===img.id&&x.pid===p.id).groups.includes('图表'))
 let renamed=path.join(src,'汇报','修改后的文件名.pptx')
 fs.renameSync(ppt.p,renamed)
 await lib.scan(p.id,{},noop)
 assert.equal(lib.file(ppt.id).p,renamed);assert.equal(lib.list().length,all.length+2)
 assert.equal(lib.list().find(x=>x.pid===p.id&&x.id===ppt.id).pin,true)
 assert.equal(fs.readFileSync(lib.resolve(ppt.id,v1.id),'utf8'),'PPT V1')
 fs.renameSync(renamed,ppt.p)
 let back=await lib.map(p.id,null,ppt.p,ppt.id);lib.remap(back.token,[ppt.id])
 log('PASS hidden group, explicit V2, nested export rejection, rename after refresh retaining V1')
 let bak=await lib.backup(root,true,{},noop);assert.equal(bak.failed.length,0)
 let rec=await lib.recover(bak.out,{},noop);let restored=new Catalog(rec.target,db)
 assert.equal(restored.list().length,lib.list().length);assert.equal(await restored.verify(v1.id,{},noop),5);restored.close()
 fs.renameSync(src,src+'-拔盘')
 try{
 let moved=await lib.recover(bak.out,{},noop),rr=new Catalog(moved.target,db);assert(moved.moved>0)
 await rr.checkRoots();await rr.scan(p.id,{},noop)
 assert.equal(rr.file(img.id).status,'');assert.equal(rr.file(ppt.id).status,'')
 assert.equal(fs.readFileSync(rr.resolve(ppt.id),'utf8'),'PPT V2');rr.close()
 log('PASS originals restored with unavailable source, reopened and refreshed')
 }finally{fs.renameSync(src+'-拔盘',src)}
 fs.writeFileSync(path.join(bak.out,'vault',v1.items[0].hash),'corrupt');await assert.rejects(lib.recover(bak.out,{},noop))
 lib.close();lib=new Catalog(db);assert.equal(lib.versions().length,2);await lib.verify(v1.id,{},noop);assert.equal(lib.project(p.id).events[0].items.length,5)
 lib.close();log('PASS migration, backup rejection, restart');fs.writeFileSync('tests/latest.txt',db)
}
check().catch(e=>{console.error(e);process.exitCode=1})
