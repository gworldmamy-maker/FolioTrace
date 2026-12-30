export const minZoom=.01,maxZoom=2.3

// ox / oy are the board origin in CSS pixels. Keep the world point under
// the wheel or zoom button's anchor fixed, even when reaching a zoom limit.
export function zoomAt({ox,oy,scale},factor,x,y){
 const next=Math.max(minZoom,Math.min(scale*factor,maxZoom))
 if(next===scale)return {ox,oy,scale}
 return {ox:x-(x-ox)*next/scale,oy:y-(y-oy)*next/scale,scale:next}
}

export function resizeAroundCenter({ox,oy},oldWidth,oldHeight,width,height){
 return {ox:ox+(width-oldWidth)/2,oy:oy+(height-oldHeight)/2}
}

// Reveal only the part that was clipped. A new node wider than the viewport
// has no fully visible position at the current zoom, so center that axis.
export function revealNode({ox,oy,scale},node,size,width,height,toolbarHeight){
 function shift(center,extent,limit,extra=0){
  const radius=extent*scale/2
  const min=radius+18,max=limit-radius-18-extra
  return (min>max?limit/2:Math.min(max,Math.max(min,center)))-center
 }
 return {
  // The flow port projects 19 world units beyond a selected node.
  ox:ox+shift(ox+node.x*scale,size?.w||node.width||154,width,19*scale),
  oy:oy+shift(oy+node.y*scale,size?.h||node.height||46,Math.max(1,height-toolbarHeight-14))
 }
}
