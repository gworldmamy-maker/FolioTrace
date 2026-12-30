import assert from 'node:assert/strict'
import {buildSearch,searchRows,resultDetail} from '../src/search.mjs'
const project={id:'p',name:'海风',events:[{id:'e',title:'实验',date:'2026-12-28',items:[]},{id:'d',removed:true}],tags:'工程',boards:[{id:'b',name:'设想',nodes:[{id:'n',label:'旧文字',file:'a',follow:true}]}]}
const ps=[project,{...project,id:'z',name:'归档',archived:true,events:[],boards:[]},{...project,id:'x',removed:true}]
const fs=Array.from({length:50000},(_,i)=>({id:String(i),pid:'p',name:'前缀-试验.m-'+i,rel:'采样/'+i,mtime:new Date(2026,11,28,23,59).getTime()}))
fs.push({pid:'p',name:'试验.m',id:'a',alias:'横向响应',tags:'模型',note:'增益'},{pid:'z',id:'a',name:'复用'},{pid:'p',id:'h',hidden:true,name:'已隐藏'})
const t=performance.now()
const index=buildSearch(ps,fs,[{id:'v',eventId:'e',title:'最终稿',pid:'p',items:[{id:'a'}]}])
const built=performance.now()
const search=(query,opts)=>searchRows(index,{query,...opts})
const result=search('试验.M')
console.log('50k index ms',Math.round(built-t),'search ms',Math.round(performance.now()-built))
assert.equal(result.length,50001)
assert.equal(result[0].id,'a')
assert.deepEqual(search('海风 增益',{tag:'工程 模型'}).map(x=>x.id),['a'])
assert.deepEqual(search('横向响应',{category:3}).map(x=>[x.id,x.boardId]),[['n','b']])
assert.deepEqual(search('',{arch:true,snap:true}).map(x=>x.id),['','a','e','v'])
assert.equal(search('',{from:'2026-12-28',to:'2026-12-28'}).length,50001)
assert.equal(search('',{scope:'z'}).length,0)
assert.equal(search('',{scope:'z',arch:true}).length,2)
assert.equal(search('已隐藏').length,0)
assert.equal(search('旧文字').length,0)
assert.equal(search('采样/49999')[0].id,'49999')
assert.equal(resultDetail(search('横向响应',{category:2})[0],''),'海风 / 试验.m · 增益')
assert.equal(resultDetail(search('设想',{category:3})[0],''),'海风')
assert.equal(resultDetail(search('横向响应',{category:3})[0],'p'),'设想')
const paths=buildSearch(ps,[{id:'xx',pid:'p',name:'初稿.txt',rel:'文档\\交付\\初稿.txt',groups:['报告']}],[])
const original=searchRows(paths,{query:'交付\\初稿.txt'})[0]
assert.equal(resultDetail(original,''),'海风 / 文档 / 交付 · 报告')
assert.equal(resultDetail(original,'p'),'文档 / 交付 · 报告')
console.log('PASS ranking, tags, aliases, boards, local dates, archive, snapshot scope and hidden records')

const follow={...project,fields:[{value:0}],events:[{id:'t',title:'新版标题',removed:true}],boards:[{id:'m',name:'节点',nodes:[
 {id:'s',event:'t',label:'旧版',follow:true},{id:'o',file:'offline',label:'旧版',follow:true}
]}]}
const more=buildSearch([follow,...ps.slice(1)],[{id:'offline',name:'离线引用',pid:'p',status:'离线'}],[],'p')
for(const q of ['新版标题','离线引用'])assert.deepEqual(searchRows(more,{query:q}).map(r=>r.view),[2])
assert.equal(searchRows(more,{query:'0'})[0].view,0)
assert.equal(more.some(r=>r.pid!=='p'),false)

const record={...project,boards:[],events:[
 {id:'log',title:'阶段评审',type:'会议',items:[{id:'a',locator:'第13页'},{id:'b',locator:'第2页'}]},
 {id:'removed',title:'废弃',removed:true,items:[{id:'a'}]}]}
const saved={pid:'p',id:'v',title:'第一次留存',items:[{id:'a',name:'初稿.pdf',rel:'报告/初稿.pdf'},{id:'b',name:'附录.pdf'}]}
const records=buildSearch([record],[{pid:'p',id:'a',name:'定稿.pdf',alias:'交付材料'},{pid:'p',id:'b',name:'图纸.pdf'}],[saved])
const find=(query,category)=>searchRows(records,{query,category})
assert.equal(find('初稿.pdf',5)[0].itemId,'a')
assert.equal(find('pdf',0).find(r=>r.id==='v').hitCount,2)
assert.deepEqual(find('pdf',5).map(r=>r.itemId),['a','b'])
assert.equal(find('定稿',5).length,0)
assert.equal(find('留存 报告 初稿',5)[0].hit,'初稿.pdf · 报告')
assert.equal(find('评审 交付材料 第13页',4)[0].itemId,'a')
assert.equal(find('图纸 第13页',4).length,0)
assert.equal(find('交付材料',4).length,1)
assert.equal(find('会议',4)[0].itemId,undefined)
console.log('PASS attachment searches, snapshot names, aliases, record scope and locator isolation')
