// Render the approved master at each Windows size, including high-DPI taskbars.
const fs=require('node:fs'),path=require('node:path')
const {createCanvas,loadImage}=require('@napi-rs/canvas')
const file=ext=>path.join(__dirname,'icon.'+ext)
async function generate(){
 const svg=fs.readFileSync(file('svg'),'utf8')
 const sizes=[16,20,24,32,40,48,64,96,128,256]
 const header=Buffer.alloc(6+16*sizes.length)
 header.writeUInt16LE(1,2)
 header.writeUInt16LE(sizes.length,4)
 const buffers=[header]
 let offset=header.length
 for(const [index,size] of sizes.entries()){
  const canvas=createCanvas(size,size)
  const image=await loadImage(Buffer.from(svg.replace('width="1024" height="1024"',`width="${size}" height="${size}"`)))
  canvas.getContext('2d').drawImage(image,0,0,size,size)
  const png=canvas.toBuffer('image/png')
  const pos=6+16*index
  header[pos]=header[pos+1]=size%256
  header.writeUInt16LE(1,pos+4)
  header.writeUInt16LE(32,pos+6)
  header.writeUInt32LE(png.length,pos+8)
  header.writeUInt32LE(offset,pos+12)
  buffers.push(png)
  offset+=png.length
 }
 fs.writeFileSync(file('png'),buffers.at(-1))
 fs.writeFileSync(file('ico'),Buffer.concat(buffers))
}
generate().catch(error=>{console.error(error);process.exitCode=1})
