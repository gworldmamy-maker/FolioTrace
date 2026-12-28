import assert from 'node:assert/strict'
import {buildSearch,searchRows} from '../src/search.mjs'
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
console.log('PASS ranking, tags, aliases, boards, local dates, archive, snapshot scope and hidden records')

const follow={...project,fields:[{value:0}],events:[{id:'t',title:'新版标题',removed:true}],boards:[{id:'m',name:'节点',nodes:[
 {id:'s',event:'t',label:'旧版',follow:true},{id:'o',file:'offline',label:'旧版',follow:true}
]}]}
const more=buildSearch([follow,...ps.slice(1)],[{id:'offline',name:'离线引用',pid:'p',status:'离线'}],[],'p')
for(const q of ['新版标题','离线引用'])assert.deepEqual(searchRows(more,{query:q}).map(r=>r.view),[2])
assert.equal(searchRows(more,{query:'0'})[0].view,0)
assert.equal(more.some(r=>r.pid!=='p'),false)
