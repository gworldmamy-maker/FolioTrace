import assert from 'node:assert/strict'
import ops from '../desktop/operations.cjs'
import {minZoom,maxZoom,zoomAt,resizeAroundCenter,revealNode} from '../src/boardViewport.mjs'

const close=(a,b)=>assert(Math.abs(a-b)<1e-8,a+' != '+b)
const accepts=zoom=>ops.board_action.schema.safeParse({project_id:'p',board_id:'b',action:'zoom',zoom}).success
assert(accepts(minZoom)&&accepts(maxZoom)&&!accepts(minZoom-.001)&&!accepts(maxZoom+.01))
for(const scale of [minZoom,.016,.02,.055,.06,.65,1,1.25,maxZoom]){
 const view={ox:193.375,oy:-785.125,scale}
 for(const [x,y] of [[0,0],[431.5,364],[122,69.5]]){
  for(const factor of [.1,.83,1,1.2,15]){
   const next=zoomAt(view,factor,x,y)
   assert(next.scale>=minZoom&&next.scale<=maxZoom)
   assert(factor>1?next.scale>=scale:next.scale<=scale)
   close((x-view.ox)/scale,(x-next.ox)/next.scale)
   close((y-view.oy)/scale,(y-next.oy)/next.scale)
  }
 }
 const small=resizeAroundCenter(view,1223,715,483,454)
 close((1223/2-view.ox)/scale,(483/2-small.ox)/scale)
 close((715/2-view.oy)/scale,(454/2-small.oy)/scale)
 assert.deepEqual(resizeAroundCenter(small,483,454,1223,715),{ox:view.ox,oy:view.oy})
}
const v={ox:-20200,oy:49,scale:2}
const reveal=(x,y,w=100,h=50)=>revealNode(v,{x,y},{w,h},700,440,48)
assert.deepEqual(reveal(10250,70),{ox:v.ox,oy:v.oy})
assert.deepEqual(reveal(10500,70),{ox:700-18-100-38-21000,oy:v.oy})
assert.deepEqual(reveal(9890,70),{ox:18+100-19780,oy:v.oy})
assert.deepEqual(reveal(10250,170),{ox:v.ox,oy:440-14-48-18-50-340})
assert.deepEqual(reveal(10250,-140),{ox:v.ox,oy:18+50+280})
assert.deepEqual(reveal(10250,70,480,250),{ox:350-20500,oy:(440-14-48)/2-140})
console.log('PASS board zoom range, anchored wheel zoom, resize center, toolbar clearance and minimal pan')
