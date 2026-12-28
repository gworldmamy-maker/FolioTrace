import assert from 'node:assert/strict'
import {edgePan,linkTip} from '../src/boardAutoPan.mjs'

const rect={left:240,top:87,width:900,height:560}
const frame=(x,y,t,previous,area=rect)=>edgePan(area,{clientX:area.left+x,clientY:area.top+y},t,previous)
const speed=(x,y)=>frame(x,y,260,frame(x,y,240,frame(x,y,120,frame(x,y,0))))
const distance=s=>Math.hypot(s.dx,s.dy)

// Client coordinates include the shelf and toolbar. Neither those regions
// nor the middle of the board are hot, even after a previous edge hover.
for(const [x,y] of [[-1,50],[200,-1],[900,180],[34,560],[450,280],[44,516],[856,44],[NaN,1]]){
 assert.equal(frame(x,y,265,speed(0,0)),null)
}
assert.equal(frame(0,0,0,null,{...rect,width:0}),null)
assert.equal(frame(12,8,0,null,{...rect,width:60,height:40}),null)
const tip=(x,y)=>linkTip(rect,{clientX:x+rect.left,clientY:y+rect.top})
assert.equal(tip(40,95),null)
assert.equal(tip(0,0),null)
assert.equal(tip(NaN,300),null)
for(const [x,y,tx,ty] of [[210,560,210,555],[400,1400,400,555],[-97,160,5,160],[450,-90,450,5],[1900,256,895,256],[910,562,895,555],[-20,-100,5,5]]){
 const point=tip(x,y)
 assert.deepEqual(point,{clientX:rect.left+tx,clientY:rect.top+ty})
 const state=speed(tx,ty)
 assert(distance(state)>0&&distance(state)<=11.21)
}
console.log('PASS link tip beyond each side, deep overshoot and corners')
const first=frame(896,200,0)
assert.equal(distance(first),0)
assert.equal(distance(frame(896,200,119,first)),0)
assert(distance(frame(896,200,140,first))<distance(speed(896,200)))
assert.equal(distance(frame(4,200,276,speed(896,200))),0)
assert.equal(distance(frame(896,200,1500,speed(896,200))),0)
assert(distance(frame(895,550,276,speed(896,200)))>0)
console.log('PASS board bounds, small viewport, dwell, reversal and suspended-frame reset')

const right=speed(895,280),left=speed(5,280),top=speed(450,5),bottom=speed(450,555)
assert(right.dx<0&&left.dx>0&&top.dy>0&&bottom.dy<0)
assert.equal(left.dx,-right.dx)
assert.equal(top.dy,-bottom.dy)
assert.equal(right.dy,0)
assert.equal(bottom.dx,0)
assert(distance(right)>distance(speed(865,280)))
for(const x of [2,898])for(const y of [2,558]){
 const corner=speed(x,y)
 assert.equal(Math.sign(corner.dx),x===2?1:-1)
 assert.equal(Math.sign(corner.dy),y===2?1:-1)
 assert(Math.abs(distance(corner)-11.2)<1e-6)
}
assert(distance(frame(0,0,400,speed(0,0)))<=22.40001)
console.log('PASS pressure gradient, four sides and corners, diagonal speed and frame delta caps')

// No new pointer movement: one second under the same pointer should cover
// essentially the same CSS distance across displays and all zoom levels.
function simulate(rate,scale){
 const x=895,y=280,grab=17
 let state,offset=42,node=(x-42-grab)/scale
 for(let i=0;i<=rate;i++){
  state=frame(x,y,i*1000/rate,state)
  offset+=state.dx
  node-=state.dx/scale
  assert(Math.abs(offset+node*scale+grab-x)<1e-7)
 }
 return 42-offset
}
const baseline=simulate(60,1)
assert(baseline>400&&baseline<430)
for(const hz of [30,60,90,120,144])for(const scale of [.01,.35,1,2.3]){
 assert(Math.abs(simulate(hz,scale)-baseline)<7)
}
console.log('PASS stationary pointer, refresh-rate independence and drag anchor at multiple zoom levels')
