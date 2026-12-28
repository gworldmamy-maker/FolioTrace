import assert from 'node:assert/strict'
import {planArrangement} from '../src/boardArrange.mjs'

const original=[
 {id:'b',x:90,y:40,width:100,height:20},
 {id:'c',x:320,y:200,width:40,height:60},
 {id:'a',x:0,y:-100,width:80,height:40}
]
const sizes=new Map([['b',{w:60,h:30}]])
function apply(nodes,axis,mode){
 const before=structuredClone(nodes)
 const {moves,warning}=planArrangement(nodes,sizes,axis,mode)
 assert.deepEqual(nodes,before)
 assert.equal(warning,undefined)
 for(const [n,value] of moves){
  assert(!n.lock)
  n[axis]=value
 }
 assert.deepEqual(planArrangement(nodes,sizes,axis,mode),{moves:[]})
 return nodes.map(n=>n[axis])
}
for(const [axis,mode,expected] of [
 ['x','start',[-10,-20,0]],['x','center',[150,150,150]],['x','end',[310,320,300]],
 ['y','start',[-105,-90,-100]],['y','center',[55,55,55]],['y','end',[215,200,210]],
 ['x','space',[170,320,0]],['y','space',[45,200,-100]]
])assert.deepEqual(apply(structuredClone(original),axis,mode),expected)
const fixed=structuredClone(original)
fixed[0].lock=true
assert.deepEqual(apply(structuredClone(fixed),'x','start'),[90,80,100])
assert.deepEqual(apply(structuredClone(fixed),'x','space'),[90,240,-80])
fixed[2].lock=true
assert.deepEqual(apply(structuredClone(fixed),'x','space'),[90,160,0])
assert(planArrangement(fixed,sizes,'x','center').warning)
fixed[1].lock=true
assert(planArrangement(fixed,sizes,'x','space').warning)
assert(planArrangement(original.slice(1),sizes,'y','space').warning)
const stack=original.map(n=>({...n,x:0}))
assert(planArrangement(stack.map(n=>({...n,lock:true})),sizes,'x','space').warning)
const [b,c,a]=apply(stack,'x','space')
assert.equal(c-b-50,24)
assert.equal(a-c-60,24)
console.log('PASS six alignment directions, measured edge gaps on both axes, locks, overlap and no-op planning')
