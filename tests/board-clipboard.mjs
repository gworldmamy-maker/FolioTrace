import assert from 'node:assert/strict'
import {canPasteNodes, copyNodes, pasteNodes} from '../src/boardClipboard.mjs'
import {removeNodes,layoutFlow} from '../src/boardFlow.mjs'
import {incoming,setIncoming,branchView,wouldCycle} from '../src/boardBranches.mjs'

const source = {
  nodes: [
    {id:'root', parent:'', x:0, y:0},
    {id:'a', parent:'root', dir:'folder', prefix:'plans', x:100, y:100},
    {id:'b', parent:'a', file:'report', label:'汇报', shape:'pill', x:300, y:250},
    {id:'c', parent:'root', event:'event', x:500, y:50}
  ],
  flows: [
    {id:'first', from:'a', to:'b', label:'', color:'#009977', bend:{x:14,y:25}},
    {id:'second', from:'b', to:'c', label:'下一步'}
  ],
  bends: {'tree:a':{x:1,y:3}, 'tree:b':{x:2,y:4}, 'relation:b:c:引用':{x:5,y:6}}
}
const dest = {nodes:[{id:'otherRoot', parent:'', x:0,y:0}]}
let next = 0
const uid = () => 'n' + ++next
assert.equal(canPasteNodes('project'),false)
assert.deepEqual(copyNodes(source,['a','b'],'project'),['a','b'])
assert.equal(canPasteNodes('project'),true)
assert.deepEqual(pasteNodes(dest,'different-project',uid),[])
const [a,b] = pasteNodes(dest,'project',uid,{x:0,y:0})
assert.deepEqual(dest.nodes.map(n=>[n.id,n.parent,n.x,n.y]),[
  ['otherRoot','',0,0], [a,'',-100,-75], [b,a,100,75]
])
assert.equal(dest.nodes[1].dir,'folder')
assert.equal(dest.nodes[2].file,'report')
assert.equal(dest.nodes[2].shape,'pill')
assert.deepEqual(dest.bends,{['tree:'+b]:{x:2,y:4}})
assert.equal(dest.flows.length,1)
assert.notEqual(dest.flows[0].id,source.flows[0].id)
assert.deepEqual(dest.flows[0],{...source.flows[0],id:dest.flows[0].id,from:a,to:b})
dest.flows[0].bend.x = 1000
dest.nodes[2].label = '改名'
assert.equal(source.flows[0].bend.x,14)
assert.equal(source.nodes[2].label,'汇报')
pasteNodes(dest,'project',uid)
pasteNodes(dest,'project',uid)
assert.equal(dest.flows[1].bend.x,14)
assert.equal(dest.nodes[4].label,'汇报')
assert.notEqual(dest.nodes[4].x,dest.nodes[6].x)
assert.equal(new Set(dest.nodes.map(n=>n.id)).size,dest.nodes.length)
assert.deepEqual(copyNodes(source,['root'],'project',true),[])
const cut = copyNodes(source,['root','a','b','c'],'project',true)
removeNodes(source,cut)
assert.deepEqual(source.nodes.map(n=>n.id),['root'])
const [,second,third] = pasteNodes(source,'project',uid)
assert.equal(source.nodes[3].event,'event')
assert.deepEqual(source.bends['relation:'+second+':'+third+':引用'],{x:5,y:6})
assert.equal(source.flows.length,2)
console.log('PASS board clipboard selection, references, hierarchy, flow styles, bends, cross-board isolation, repeated paste, center protection')

const shared = {nodes:[
 {id:'root',x:0,y:0},
 {id:'p',parent:'root',x:220,y:0,width:420,height:144},
 {id:'q',parent:'root',x:220,y:180},
 {id:'z',parent:'p',x:510,y:90,kind:'step',width:330,height:110,branch:{color:'#bbddff'},
  extraBranches:[{from:'q',branch:{color:'#225588',pattern:'dot'}}]},
 {id:'leaf',parent:'z',x:800,y:90}
],bends:{'tree:z':{x:1,y:5},'tree:z:q':{x:9,y:-20}}}
const lookup=new Map(shared.nodes.map(n=>[n.id,n]))
const view=()=>branchView(shared.nodes,lookup)
assert.equal(view().branches.length,5)
assert.equal(wouldCycle(lookup,'leaf','q'),true)
assert.equal(wouldCycle(lookup,'q','p'),false)
lookup.get('p').fold=true
assert.equal(view().visible.length,5)
assert.equal(view().branches.length,4)
lookup.get('q').fold=true
assert.equal(view().visible.length,3)
lookup.get('p').fold=lookup.get('q').fold=false
layoutFlow(shared.nodes,[])
assert(lookup.get('z').x-lookup.get('p').x>375)
assert(Math.abs(lookup.get('q').y-lookup.get('p').y)>119)
for(const selected of [['p','q','z'],['q','z'],['z']]){
 copyNodes(shared,selected,'project')
 const target={nodes:[{id:'newRoot'}]}
 const pasted=pasteNodes(target,'project',uid)
 const child=target.nodes.at(-1),sources=incoming(child)
 assert.deepEqual(sources.map(e=>e.from),pasted.slice(0,-1))
 assert.equal(child.width,330)
 assert.equal(child.height,110)
 if(sources.length){
  assert.equal(sources.at(-1).branch.color,'#225588')
  assert.deepEqual(target.bends[sources.at(-1).key],{x:9,y:-20})
 }else assert(!target.bends)
}
const other=structuredClone(shared)
const target=other.nodes[3]
setIncoming(other,target,incoming(target).slice(1))
assert.deepEqual(other.bends,{'tree:z':{x:9,y:-20}})
assert.equal(target.branch.pattern,'dot')
removeNodes(shared,['p'])
assert.equal(lookup.get('z').parent,'q')
assert.deepEqual(shared.bends,other.bends)
assert.equal(lookup.get('z').branch.color,'#225588')
removeNodes(shared,['q'])
assert.equal(lookup.get('z').parent,'root')
assert.deepEqual(shared.bends,{})
console.log('PASS shared branches, visibility, cycle guard, size-aware layout, partial clipboard, retained styles and bends')
