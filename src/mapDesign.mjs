// An agent may opt into a shared vertical branch rail while the
// child remains below its parent in the same column; manual bends always win.
export function columnBranch(a,z,sizes=new Map()){
 if(z.branch?.routing!=='rail'||z.parent!==a.id||z.y<=a.y||Math.abs(a.x-z.x)>88)return null
 const A=sizes.get(a.id),B=sizes.get(z.id)
 const x=a.x-(A?.w||a.width||230)/2+12,y=a.y+(A?.h||a.height||54)/2
 const end=z.x-(B?.w||z.width||204)/2
 if(end-x<10||z.y-y<12)return null
 const r=Math.min(10,(end-x)*.5)
 return {x,y:z.y-12,d:'M'+x+' '+y+' V'+(z.y-r)+' Q'+x+' '+z.y+' '+(x+r)+' '+z.y+' H'+end,
  points:[{x,y},{x,y:z.y},{x:end,y:z.y}]}
}
