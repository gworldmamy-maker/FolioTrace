// Build a fictional library and capture the real packaged UI, without user data.
const fs=require('node:fs'),path=require('node:path'),{Catalog,uid}=require('../desktop/catalog.cjs')
module.exports=async({start,sleep})=>{
 const root=fs.mkdtempSync(path.resolve('tests/showcase-')),db=path.join(root,'library'),src=path.join(root,'海岸观测站')
 const lib=new Catalog(db)
 const code=require('esbuild').transformSync(fs.readFileSync('src/lib.ts','utf8'),{loader:'ts',format:'cjs'}).code
 const mod={exports:{}};new Function('module','exports',code)(mod,mod.exports)
 const {create,board,node}=mod.exports
 const items=[
  ['海岸观测站',0,'试运行','完成秋季采样与数据校验'],
  ['潮间带物种多样性',1,'返修','更新样带分布图与物种名录'],
  ['自然观察手册',2,'上线','发布冬季观鸟路线'],
  ['城市声音档案',3,'采集','整理公园与街巷的录音'],
  ['林下光照实验',0,'评审','复核传感器标定结果'],
  ['湿地恢复评估',1,'初稿','对比两期卫星影像']
 ]
 lib.data.cats.push({name:'个人收藏',id:uid()})
 lib.data.cats[0].name='观测项目'
 lib.data.cats[2].name='网站与出版'
 lib.data.settings.tint=1
 lib.data.projects=items.map(([name,type,stage,summary],i)=>{
  const p=create(type,lib.data.cats[type].id,name)
  p.boards=[board('项目总图',name)]
  p.visited=Date.parse('2026-11-26T09:00:00')-i*86400000
  p.stage=stage;p.pin=i<3
  p.events=[{id:uid(),date:'2026-11-'+(26-i),title:summary,type:'记录',recorded:p.visited,items:[]}]
  return p
 })
 const p=lib.data.projects[0]
 const samples=['观测计划/站点说明.md','观测计划/布点方案.pdf','观测计划/设备清单.xlsx','观测计划/采样日历.csv','观测计划/安全须知.md','原始数据/八月/潮位.csv','原始数据/九月/潮位.csv','原始数据/十月/潮位.csv','原始数据/十月/水温.csv','原始数据/十月/盐度.csv','分析脚本/数据校验.py','分析脚本/潮位统计.py','分析脚本/绘制剖面.py','成果报告/秋季观测报告.pdf','成果报告/阶段汇报.pptx','成果报告/交付清单.xlsx','现场记录/采样日志.md','现场记录/维护手册.md','现场记录/工作交接.md']
 for(const [i,name] of samples.entries()){
  const f=path.join(src,name)
  fs.mkdirSync(path.dirname(f),{recursive:true})
  fs.writeFileSync(f,'# 海岸观测站\n\n记录潮汐变化、温度和盐度。\n\n## 采样计划\n\n- 每日两次观测\n- 每周校验设备\n- 每月整理记录\n'.repeat(1+i*7))
  const t=new Date('2026-11-'+(26-Math.floor(i/2))+'T09:00:00')
  fs.utimesSync(f,t,t)
 }
 p.roots=await lib.inspect([src])
 lib.save(lib.data);await lib.scan(p.id,{},()=>{})
 const data=lib.data,pr=lib.project(p.id),files=lib.list()
 const by=name=>files.find(x=>x.name===name)
 const names=['站点说明.md','布点方案.pdf','秋季观测报告.pdf','潮位统计.py','设备清单.xlsx']
 lib.info(p.id,names.slice(0,2).map(n=>by(n).id),{pin:true})
 data.recent=names.map((name,i)=>({pid:p.id,id:by(name).id,time:p.visited-i*18000000}))
 const b=pr.boards[0],center=b.nodes[0]
 function add(label,x,y,parent=center,ref={}){const n=node(label,parent.id,{x,y,...ref});b.nodes.push(n);return n}
 const folder=(name,x,y)=>add(name,x,y,center,{dir:p.roots[0].id,prefix:name+'\\'})
 const file=(name,x,y,parent)=>add(name,x,y,parent,{file:by(name).id})
 const plan=folder('观测计划',-230,-125),raw=folder('原始数据',-230,125)
 const tools=folder('分析脚本',230,-125),docs=folder('成果报告',230,125)
 file('站点说明.md',-456,-214,plan);file('布点方案.pdf',-456,-125,plan);file('设备清单.xlsx',-456,-36,plan)
 file('潮位.csv',-456,55,raw);file('水温.csv',-456,144,raw);file('盐度.csv',-456,233,raw)
 file('数据校验.py',456,-214,tools);file('潮位统计.py',456,-125,tools);file('绘制剖面.py',456,-36,tools)
 file('秋季观测报告.pdf',456,55,docs);file('阶段汇报.pptx',456,144,docs);file('交付清单.xlsx',456,233,docs)
 const ev=pr.events[0];ev.note='复核三个站点的潮位和水温记录，补充缺测说明。'
 ev.items=names.slice(2,4).map((name,i)=>({id:by(name).id,role:i?'内部依据':'对外文件'}))
 pr.events.push({id:uid(),title:'确认采样位置与设备配置',type:'会议',date:'2026-11-12',recorded:p.visited-1209600000,note:'固定三个观测点，统一采样时间与数据格式。',items:names.slice(0,2).map(name=>({id:by(name).id,role:'内部依据'}))})
 lib.save(data);lib.close()
 const page=await start(db)
 await page.setViewportSize({width:1440,height:900})
 const dest='docs/images'
 fs.mkdirSync(dest,{recursive:true})
 const capture=async name=>{
  await page.mouse.move(1422,878);await sleep(650)
  const body=await page.locator('body').innerText()
  if(/[a-z]:[\\/]|showcase-|work-/.test(body))throw Error('Unexpected path in '+name)
  await page.screenshot({path:dest+'/'+name+'.png'})
 }
 await capture('projects')
 await page.locator('article').first().click()
 const tab=t=>page.locator('.tabs').getByText(t,{exact:true}).click()
 await tab('资料')
 await page.getByTitle('展开 观测计划',{exact:true}).click()
 await page.getByTitle('展开 原始数据',{exact:true}).click()
 await page.locator('.fileHead button').first().click()
 await capture('files')
 await page.locator('.dirRoot').first().click({button:'right'})
 await capture('unlink')
 await page.keyboard.press('Escape')
 await tab('画布')
 await page.getByTitle('展开 观测计划',{exact:true}).click()
 await page.getByTitle('展开 成果报告',{exact:true}).click()
 await page.getByTitle('适应窗口',{exact:true}).first().click()
 await capture('canvas')
 await tab('历程')
 await capture('timeline')
}
