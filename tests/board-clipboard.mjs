import assert from 'node:assert/strict'
import {canPasteNodes, copyNodes, copiedFlowIds, pasteNodes} from '../src/boardClipboard.mjs'
import {removeNodes,layoutFlow,flowPaths,snapLines} from '../src/boardFlow.mjs'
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
assert.deepEqual(copiedFlowIds(),[])
const cut = copyNodes(source,['root','a','b','c'],'project',true)
assert.deepEqual(copiedFlowIds(),['first','second'])
removeNodes(source,cut,{lineIds:new Set(copiedFlowIds())})
assert.deepEqual(source.nodes.map(n=>n.id),['root'])
const [,second,third] = pasteNodes(source,'project',uid)
assert.equal(source.nodes[3].event,'event')
assert.deepEqual(source.bends['relation:'+second+':'+third+':引用'],{x:5,y:6})
assert.equal(source.flows.length,2)
console.log('PASS board clipboard selection, references, hierarchy, flow styles, bends, cross-board isolation, repeated paste, center protection')

const sizes = new Map([['left',{w:166,h:50}],['right',{w:126,h:52}]])
const lines = {
  nodes:[{id:'root',x:0,y:-120},{id:'left',x:0,y:0},{id:'right',x:320,y:0}],
  flows:[
    {id:'link',from:'left',to:'right',label:'下一步',color:'#2288ff'},
    {id:'tail',from:'left',to:{x:-80,y:10,anchor:{x:-140,y:10}},bend:{x:0,y:20}},
    {id:'head',from:{x:120,y:180},to:'left',label:'返回'},
    {id:'free',from:{x:60,y:120},to:{x:160,y:80},branchLine:true}
  ]
}
const original = structuredClone(lines)
const canvas = {nodes:[{id:'root',x:0,y:0}]}
assert.deepEqual(copyNodes(lines,[],'project',false,new Set(['link']),sizes),[])
assert.deepEqual(copiedFlowIds(),['link'])
const pasted = []
assert.deepEqual(pasteNodes(canvas,'other-project',uid,null,pasted),[])
assert.deepEqual(pasted,[])
assert.deepEqual(pasteNodes(canvas,'project',uid,{x:0,y:0},pasted),[])
assert.deepEqual(pasted,[canvas.flows[0].id])
assert.notEqual(pasted[0],'link')
assert.deepEqual(canvas.flows[0].from,{x:-80,y:0,anchor:{x:-170,y:0}})
assert.deepEqual(canvas.flows[0].to,{x:80,y:0,anchor:{x:150,y:0}})
assert.equal(canvas.flows[0].color,'#2288ff')
assert.equal(canvas.nodes.length,1)
pasteNodes(canvas,'project',uid)
pasteNodes(canvas,'project',uid)
assert.notDeepEqual(canvas.flows[1].from,canvas.flows[2].from)
copyNodes(lines,['left'],'project')
assert.deepEqual(copiedFlowIds(),['tail','head'])
const [left] = pasteNodes(canvas,'project',uid,{x:100,y:150})
const [tail,head] = canvas.flows.slice(-2)
assert.equal(tail.from,left)
assert.deepEqual(tail.to,{x:20,y:160,anchor:{x:-40,y:160}})
assert.deepEqual(tail.bend,{x:0,y:20})
assert.equal(head.to,left)
assert.deepEqual(head.from,{x:220,y:330})
copyNodes(lines,['right'],'project',false,new Set(['link','free']),sizes)
assert.deepEqual(copiedFlowIds(),['link','free'])
const [right] = pasteNodes(canvas,'project',uid,{x:360,y:120})
const [link,free] = canvas.flows.slice(-2)
assert.equal(link.to,right)
assert.deepEqual(link.from,{x:130,y:120,anchor:{x:40,y:120}})
assert.equal(free.branchLine,true)
assert.deepEqual(free.from,{x:100,y:240})
assert.deepEqual(free.to,{x:200,y:200})
assert.deepEqual(lines,original)
assert.equal(flowPaths(canvas.flows,canvas.nodes,sizes).length,canvas.flows.length)
copyNodes(lines,[],'project',true,new Set(['free']),sizes)
removeNodes(lines,[],{lineIds:new Set(copiedFlowIds())})
assert.deepEqual(lines.flows.map(f=>f.id),['link','tail','head'])
removeNodes(lines,['left'],{sizes,uid})
assert.equal(lines.flows.length,3)
assert.equal(lines.flows[0].to,'right')
assert.deepEqual(lines.flows[0].from,{x:90,y:0,anchor:{x:0,y:0}})
assert.equal(flowPaths(lines.flows,lines.nodes,sizes).length,3)
console.log('PASS isolated lines, explicit links, mixed endpoints, translated anchors, cut and dangling links')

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
removeNodes(shared,['p'],{uid})
assert.equal(lookup.get('z').parent,'q')
assert.deepEqual(shared.bends,other.bends)
assert.equal(lookup.get('z').branch.color,'#225588')
removeNodes(shared,['q'],{uid})
assert.equal(lookup.get('z').parent,'')
assert.equal(shared.flows.length,4)
assert(shared.flows.every(f=>f.branchLine))
const detached = shared.flows.filter(f=>f.to==='z')
assert.deepEqual(detached.map(f=>f.bend),[{x:1,y:5},{x:9,y:-20}])
assert.equal(detached[1].color,'#225588')
assert.equal(detached[1].pattern,'dot')
assert.deepEqual(shared.bends,{})
console.log('PASS shared branches, visibility, cycle guard, size-aware layout, partial clipboard, retained styles and bends')

const chain={nodes:[{id:'r',x:0,y:0},{id:'mid',parent:'r',x:300,y:0},{id:'end',parent:'mid',x:600,y:0}],
 bends:{'tree:mid':{x:0,y:55}},flows:[{id:'arrow',from:'mid',to:'end',label:'check',pattern:'dot'}]}
copyNodes(chain,[],'project',false,new Set(['tree:mid']))
assert.deepEqual(copiedFlowIds(),['tree:mid'])
const targetBoard={nodes:[{id:'r',x:0,y:0}]}
pasteNodes(targetBoard,'project',uid)
assert(targetBoard.flows[0].branchLine&&targetBoard.flows[0].from.anchor&&targetBoard.flows[0].to.anchor)
removeNodes(chain,['mid'],{uid})
const reopened=JSON.parse(JSON.stringify(chain))
const replacement={id:'new',x:300,y:0}
reopened.nodes.push(replacement)
assert.equal(snapLines(reopened,replacement,new Map()),3)
assert.deepEqual(reopened.flows,[{...chain.flows[0],from:'new'}])
assert.equal(replacement.parent,'r')
assert.equal(reopened.nodes[1].parent,'new')
assert.deepEqual(reopened.bends,{'tree:new':{x:0,y:55}})
console.log('PASS branch-only clipboard, serialization, restoring a middle node with two branches and a flow')
