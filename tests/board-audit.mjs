import assert from 'node:assert/strict'
import {auditBoard} from '../src/boardAudit.mjs'

const node=(id,x,y,parent='')=>({id,x,y,parent,width:40,height:24})
const link=(id,from,to,bend)=>({id,from,to,bend})
const audit=(nodes,flows=[],other={})=>auditBoard({nodes,flows,...other})
const title=node('title',0,-300)
assert.equal(audit([]).summary.total,0)
assert.equal(audit([title]).summary.total,0)

// Count each unordered pair once; exact size overrides the saved rectangle.
const pair={nodes:[node('a',0,0),node('b',44,0,'a')]}
assert.equal(auditBoard(pair).summary.crowded,1)
const sizes=new Map([['b',{w:80,h:24}]])
const snapshot=structuredClone([pair,sizes])
const collision=auditBoard(pair,sizes)
assert.equal(collision.summary.overlaps,1)
assert.equal(collision.summary.crowded,0)
assert.deepEqual(collision.issues[0].ids,['a','b'])
assert.deepEqual([pair,sizes],snapshot)
assert.deepEqual(JSON.parse(JSON.stringify(collision)),collision)

const span=[node('a',-180,0),node('b',180,0,'a'),node('c',0,-90),node('d',0,90)]
const cross=audit(span,[link('flow','c','d')])
assert.equal(cross.summary.edges,2)
assert.equal(cross.summary.crossings,1)
assert.deepEqual(new Set(cross.issues[0].ids),new Set(['tree:b','flow']))
assert.equal(cross.summary.total,1)
const diagonal=[node('a',-170,-90),node('b',170,90),node('c',-170,90),node('d',170,-90)]
assert.equal(audit(diagonal,[link('first','a','b'),link('second','c','d')]).summary.crossings,1)
assert.equal(audit(span,[link('branch-mate','a','b'),link('return','b','a')]).summary.crossings,0)
assert.equal(audit([title],[link('x',{x:0,y:0},{x:100,y:0}),link('y',{x:50,y:100},{x:50,y:0})]).summary.crossings,0)
const obstacle=[...span.slice(0,2),node('box',0,0)]
const blocked=audit(obstacle)
assert.equal(blocked.summary.obstructions,1)
assert.deepEqual(blocked.issues.find(x=>x.kind==='obstruction').ids,['tree:b','box'])
assert.equal(audit(obstacle,[],{bends:{'tree:b':{x:0,y:80}}}).summary.obstructions,0)
obstacle[1].parent=''
assert.equal(audit(obstacle,[link('curve','a','b',{x:0,y:80})]).summary.obstructions,0)
obstacle[2].y=80
assert.equal(audit(obstacle,[link('curve','a','b',{x:0,y:80})]).summary.obstructions,1)

// A long flow is routed above the row, not through the middle node.
const long=[node('a',-300,0),node('b',300,0),node('box',0,0)]
assert.equal(audit(long,[link('f','a','b')]).summary.obstructions,0)
long[2].y=-77
assert.equal(audit(long,[link('f','a','b')]).summary.obstructions,1)

const shared=[{...node('a',0,0),fold:true},node('b',0,200),
 {...node('c',300,200,'a'),extraBranches:[{from:'b'}]},node('hidden',0,200,'a')]
const folded=audit(shared,[link('hidden-link','hidden','c')])
assert.equal(folded.summary.edges,4)
assert.equal(folded.summary.visibleEdges,1)
assert.equal(folded.summary.visibleNodes,3)
assert.equal(folded.summary.total,0)
shared[0].fold=false
assert.equal(audit(shared).summary.overlaps,1)
assert.equal(audit(shared).summary.visibleEdges,3)

const broken=audit([title,node('a',0,0,'missing'),node('b',200,0),node('orphan',400,0)],
 [link('free','b',{x:250,y:80}),link('lost','a','missing')])
assert.equal(broken.summary.loose,3)
assert.equal(broken.summary.isolated,1)
assert.equal(broken.summary.visibleEdges,1)
assert.deepEqual(broken.issues.map(e=>e.ids[0]),['tree:a','free','lost','orphan'])
assert.equal(audit([node('a',0,0),{...title,mapRole:'title'}]).summary.isolated,0)

const columns=[title,{...node('s',0,0),width:258,height:56},
 ...[100,183,266].map((y,i)=>({...node('item'+i,18,y,'s'),branch:{routing:'rail'},width:218,height:58}))]
assert.equal(audit(columns).summary.total,0)
const bent=audit(columns,[],{bends:{'tree:item2':{x:0,y:-33}}})
assert(bent.summary.obstructions>0)
assert(bent.issues.some(i=>i.ids[0]==='tree:item2'))

const pile=n=>Array.from({length:n},(_,i)=>node('p'+i,0,0))
const full=audit(pile(40))
assert.equal(full.summary.overlaps,780)
assert.equal(full.summary.total,819)
assert.equal(full.issues.length,30)
assert(full.truncated&&!full.partial)
const large=audit(pile(1200))
assert(large.partial&&large.truncated)
assert.equal(large.summary.isolated,1199)
assert(large.notes.some(n=>n.includes('上限')))
assert.equal(large.issues.length,30)
const sparse=audit(Array.from({length:3000},(_,i)=>node('n'+i,0,i*80,i?'n'+(i-1):'')))
assert(!sparse.partial)
assert.equal(sparse.summary.total,0)
console.log('PASS board audit: routes, folds, shared rails, free ends, counts, limits and immutability')
