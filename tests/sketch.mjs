import assert from 'node:assert/strict'
import {composeSketch,sketchBook} from '../src/sketch.mjs'
import {boardReview,projectBrief} from '../src/projectBrief.mjs'
import {separateNodes} from '../src/boardSeparate.mjs'
import {flowPaths} from '../src/boardFlow.mjs'
let seq=0
const compose=(q,prior)=>composeSketch({project_id:'p',...q},prior,({label,file_id,event_id})=>({label,file:file_id,event:event_id}),()=>String(++seq))
const first=compose({name:'复核',nodes:[
 {key:'c',x:374,y:-76,label:'读数',file_id:'f'},{key:'a',x:56,y:0,label:'结论'},{key:'d',x:374,y:76,label:'校准'},
 {key:'free',x:10,y:290,label:'哪些条件仍不确定？'}],root_key:'a'})
assert.equal(first.b.flows.length,0)
assert.equal(first.b.nodes[0].label,'结论')
assert(first.b.nodes.every(n=>!n.parent&&!n.color))
const before=structuredClone(first)
const links=[{key:'data',from:'c',to:'a'},{key:'check',from:'d',to:'a'}]
const v=compose({links},first)
assert.deepEqual(first,before)
const paths=flowPaths(v.b.flows,v.b.nodes,new Map())
assert(paths[0].to.y<paths[1].to.y)
const v2=compose({omit_nodes:['c'],nodes:[{key:'d',x:-123,event_id:'e'}]},v)
assert.equal(v2.b.flows.length,1)
assert.equal(v2.nodes.get('d').y,76)
assert.equal(v.b.flows.length,2)
assert.equal(compose({nodes:[{key:'c',event_id:'e'}]},v).nodes.get('c').file_id,undefined)
assert.throws(()=>compose({links:[{key:'a',from:'d',to:'b'}]},first),/起点/)
assert.throws(()=>compose({links:[{key:'a',from:'d',to:'c',kind:'branch'},{key:'b',from:'c',to:'d',kind:'branch'}]},first),/循环/)
assert.equal(compose({links:[{key:'a',from:'d',to:'c'},{key:'b',from:'c',to:'d'}]},first).b.flows.length,2)
assert.throws(()=>compose({nodes:[{key:'new',x:0}]},v),/中心坐标/)
assert.throws(()=>compose({links:[links[0],links[0]]},v),/重复/)
const book=sketchBook()
for(let i=0;i<9;i++)book.keep(i,v)
assert.throws(()=>book.get({project_id:'p',draft_id:0}))
assert.throws(()=>book.get({project_id:'other',draft_id:8}))
assert.equal(book.get({project_id:'p',draft_id:1}),v)
book.clear()
assert.throws(()=>book.get({project_id:'p',draft_id:8}))
const pile=[{id:'1',x:0,y:0},{id:'2',x:0,y:0,lock:true},{id:'3',x:0,y:0},{id:'4',x:0,y:70}]
const moves=separateNodes(pile)
assert.deepEqual(moves.map(x=>x.id),['1','3'])
assert.equal(pile[0].y,0)
const applied=pile.map(n=>moves.find(x=>x.id===n.id)||n)
assert.equal(boardReview({nodes:applied}).summary.overlaps,0)
const project={id:'p',name:'test',events:[],boards:[],roots:[]}
const brief=projectBrief(project,[{id:'1',name:'a.csv',status:1},{id:'2',name:'a.csv'},{id:'3',name:'b',hidden:1}],[],[])
assert.equal(brief.scope.duplicate_names,1)
assert.equal(brief.scope.unavailable,1)
assert.deepEqual(brief.reading_queue.map(f=>f.file_id),['2'])
console.log('PASS free composition, revisions, fan-in, reference changes, cycles, independent material, locked separation and source filtering')
