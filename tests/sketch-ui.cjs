const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const {Client}=require('@modelcontextprotocol/sdk/client/index.js')
const {StdioClientTransport}=require('@modelcontextprotocol/sdk/client/stdio.js')
module.exports=async({start,stop,sleep,out})=>{
 const tmp=fs.mkdtempSync(path.resolve('tests/live-sketch-')),db=path.join(tmp,'db'),source=path.join(tmp,'采样材料')
 fs.mkdirSync(source);fs.mkdirSync(db)
 const inputs={'采样.csv':'站点,观测时刻,浊度\nA,10:00,12\nB,10:03,16','校时.md':'# 对时记录\nB 站时钟快 3 分钟。','复核意见.txt':'原始时间不能覆盖。请保留校正列。B 站缺少独立校准记录，暂不发布。'}
 for(const [k,v] of Object.entries(inputs))fs.writeFileSync(path.join(source,k),v)
 const client=new Client({name:'free-board-test',version:'1.0'})
 let p=await start(db)
 p.setDefaultTimeout(9000)
 const hit=t=>p.getByText(t,{exact:true}).first().click()
 const call=async(key,args={},bad=false)=>{
  const res=await client.callTool({name:'foliotrace_'+key,arguments:args},undefined,{timeout:25000})
  assert.equal(!!res.isError,bad,key+' '+(res.content[0]?.text||'').slice(0,360))
  if(bad)return
  const info=JSON.parse(res.content.find(t=>t.type==='text').text)
  if(res.content[0].type==='image'){
   const png=Buffer.from(res.content[0].data,'base64')
   assert.equal(png.readUInt32BE(16),info.width)
   fs.writeFileSync(out+'design-'+key+'-'+shot+'.png',png)
  }
  return info
 }
 let shot=0
 try{
  await p.setViewportSize({width:1500,height:930})
  await hit('设置');await hit('AI 与 MCP');await hit('查看指令、命令和配置')
  await p.getByLabel('接入方式').selectOption({label:'通用 JSON'})
  const cfg=JSON.parse(await p.getByLabel('接入内容').inputValue()).mcpServers.foliotrace
  await client.connect(new StdioClientTransport({...cfg,env:{...process.env,FOLIOTRACE_TEST_DIR:db}}))
  await hit('开启直接控制');await p.getByText('断开控制',{exact:true}).waitFor()
  await p.keyboard.press('Escape')
  const {id:project_id}=await call('create_project',{name:'港湾站点观测',paths:[source]})
  const x=(key,args,bad)=>call(key,{project_id,...args},bad)
  const files=(await x('files')).items
  const id=name=>files.find(f=>f.name===name).id
  const event=await x('event',{title:'外发暂缓，补充校准',file_ids:[id('复核意见.txt')]})
  const brief=await x('project_brief')
  assert.equal(brief.reading_queue[0].file_id,id('复核意见.txt'))
  assert.equal(brief.milestones[0].event_id,event.id)
  const read=await x('read_sources',{file_ids:files.map(x=>x.id)})
  assert(read.files.every(f=>f.readable))
  const old=await x('project'),before=await call('state')
  const name='为什么两站记录不能直接发布？'
  const spec={name,intent:'核对站点时间与发布条件，区分已知偏差和仍然缺失的证据。',root_key:'decision',nodes:[
   {key:'a',label:'A / B 原始观测',file_id:id('采样.csv'),x:-480,y:-82,width:196,height:56,shape:'round',caption:'10:00 与 10:03，原始读数保留。'},
   {key:'b',label:'B 站快 3 分钟',file_id:id('校时.md'),x:-480,y:82,width:196,height:56,shape:'round'},
   {key:'time',label:'建议新增校正列',x:-172,y:0,width:196,height:60,color:'#D8EEE9',shape:'round',caption:'校时记录与复核意见，原始时间不改写。'},
   {key:'decision',label:'暂缓发布',event_id:event.id,x:158,y:0,width:202,height:76,color:'#193952',shape:'round',caption:'独立校准记录缺失，沿用复核意见中的外发限制。'},
   {key:'memo',label:'复核意见',file_id:id('复核意见.txt'),x:158,y:-180,width:164,height:52,shape:'round'},
   {key:'gap',label:'待补 · 独立校准记录',x:505,y:0,width:216,height:60,color:'#FDE5C2',shape:'round'}
  ],links:[
   {key:'data',from:'a',to:'time',label:'保留原值',color:'#298171'},
   {key:'fix',from:'b',to:'time',label:'校正时差',color:'#298171'},
   {key:'limit',from:'time',to:'decision',label:'仍缺校准',color:'#35708F'},
   {key:'source',from:'memo',to:'decision',label:'要求',color:'#35708F'},
   {key:'todo',from:'decision',to:'gap',pattern:'dash',label:'待复核',color:'#B26A28'}]}
  const s=await x('board_sketch',spec)
  assert.equal(s.node_count,6);assert.equal(s.audit.evidence.bound_nodes,4)
  assert.deepEqual(await x('project'),old)
  const after=await call('state')
  for(const k of ['page','project_id','selected','modal','checked'])assert.deepEqual(after[k],before[k])
  console.log('PASS evidence queue, real content, no navigation or mutation during visual rehearsal',s.audit.summary)
  await x('board_sketch',{draft_id:s.draft_id,nodes:[{key:'b',file_id:'missing'}]},true)
  shot++
  const trial=await x('board_sketch',{draft_id:s.draft_id,nodes:[{key:'b',y:-82}]})
  assert.equal(trial.audit.summary.overlaps,1);assert(trial.audit.issues.find(i=>i.kind==='overlap').region)
  shot++
  const final=await x('board_sketch',{draft_id:trial.draft_id,nodes:[{key:'b',y:82}]})
  assert.equal(final.audit.summary.overlaps,0)
  assert.equal(final.audit.summary.labelCollisions,0)
  shot++
  // Reconsider the same material as independent review questions, not a sequence.
  const alternate=await x('board_sketch',{draft_id:s.draft_id,name:'发布复核依据',intent:'只列出发布复核所需的条件与记录，不推断时间先后。',
   omit_links:spec.links.map(l=>l.key),
   nodes:[{key:'decision',x:-400,y:0},{key:'time',x:-86,y:-104,label:'时间如何校正？',caption:'建议保留原始时间并新增校正列。'},
     {key:'gap',x:-86,y:104,label:'独立校准仍待补'},
     {key:'a',x:262,y:-154},{key:'b',x:262,y:-54},{key:'memo',x:262,y:104,width:196}],
   links:[['decision','time'],['decision','gap'],['time','a'],['time','b'],['gap','memo']].map(([from,to])=>({key:'under-'+to,kind:'branch',from,to,color:to==='gap'||to==='memo'?'#B26A28':'#298171'}))})
  assert.equal(alternate.audit.summary.total,0)
  assert.deepEqual(await x('project'),old)
  shot++
  const tight=await x('board_sketch',{draft_id:alternate.draft_id,omit_nodes:['a','b','gap','memo'],omit_links:['under-time'],
   nodes:[{key:'time',x:-165,y:0}],links:[{key:'test',from:'decision',to:'time',label:'检查文字是否被挡住'}]})
  assert(tight.audit.summary.labelCollisions>0)
  console.log('PASS alternative geometry, branch-only structure and rendered label collision check')
  const saved=await x('save_sketch',{draft_id:final.draft_id})
  assert.deepEqual(saved.ids,final.ids)
  const active=(key,q)=>x(key,{board_id:saved.board_id,...q})
  await x('save_sketch',{draft_id:final.draft_id},true)
  await p.locator('.node.center').filter({hasText:'暂缓发布'}).waitFor()
  const r=await active('board_audit')
  assert.equal(r.measurement,'mounted');assert.equal(r.summary.overlaps,0)
  await active('board_screenshot',{mode:'full'})
  await p.getByTitle('查看整理依据').click()
  await p.locator('.captionPanel').filter({hasText:'外发限制'}).waitFor()
  await p.keyboard.press('Escape')
  await active('board_action',{action:'fit_selection',node_ids:[saved.ids.b,saved.ids.a]})
  await active('board_action',{action:'fit'})
  await active('node',{node_id:saved.ids.b,y:-82})
  await sleep(330)
  await p.getByTitle('画布检查').click()
  await p.locator('.reviewPanel').getByText('节点外框重叠').waitFor()
  await p.screenshot({path:out+'design-review.png'})
  await hit('错开重叠节点')
  await sleep(380)
  assert.equal((await active('board_audit')).summary.overlaps,0)
  await active('board_action',{action:'undo'})
  assert.equal((await active('board_audit')).summary.overlaps,1)
  assert.equal((await active('board_action',{action:'separate'})).moved,1)
  assert.equal((await active('board_audit')).summary.overlaps,0)
  await sleep(500);await stop();p=await start(db)
  const maps=(await x('project')).boards
  assert.equal(maps.length,old.boards.length+1)
  assert.equal((await active('board')).intent,spec.intent)
  assert.equal((await active('board',{section:'flows'})).total,5)
  await x('save_sketch',{draft_id:s.draft_id},true)
  for(const [k,v] of Object.entries(inputs))assert.equal(fs.readFileSync(path.join(source,k),'utf8'),v)
  console.log('PASS sketch edits, failed reference, immutable revisions, save once, audit, UI separation, undo, MCP separation, provenance and restart')
 }catch(e){await p?.screenshot({path:out+'design-failure.png'}).catch(()=>{});throw e}
 finally{await client.close();await stop()}
}
