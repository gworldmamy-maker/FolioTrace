module.exports=async function(page){
 const stage=page.locator('.stagebox')
 const box=await stage.boundingBox()
 await page.mouse.move(box.x+16,box.y+30)
 await page.mouse.down()
 const measure=page.evaluate(async()=>{
 let frames=[],t=performance.now(),start=t
 while(t-start<1600){
 let next=await new Promise(requestAnimationFrame)
 if(next>t)frames.push(next-t)
 t=next
 }
 frames.sort((a,b)=>a-b)
 return {frames:frames.length,meanFps:(1000*frames.length/(t-start)).toFixed(1),p95ms:frames[Math.floor(frames.length*.95)]?.toFixed(1),over50ms:frames.filter(x=>x>50).length}
 })
 for(let i=0;i<48;i++){
 await page.mouse.move(box.x+16+i*3,box.y+30+Math.cos(i/7)*18)
 await new Promise(r=>setTimeout(r,17))
 }
 await page.mouse.up()
 console.log('Pan sample 300 nodes',JSON.stringify(await measure))
}
