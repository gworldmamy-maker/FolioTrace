// Match formatted phrases across inline tags, never across paragraphs or table cells.
export function findInPreview(area,term,limit=500){
 const matches=[]
 if(!term)return {matches,more:false}
 const pattern=new RegExp(term.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),'giu')
 const walk=document.createTreeWalker(area,NodeFilter.SHOW_TEXT)
 let block,nodes=[],text=''
 function collect(){
  let i=0
  for(const match of text.matchAll(pattern)){
   if(matches.length===limit)return true
   const end=match.index+match[0].length
   while(nodes[i].end<=match.index)i++
   const range=new Range()
   range.setStart(nodes[i].node,match.index-nodes[i].start)
   while(nodes[i].end<end)i++
   range.setEnd(nodes[i].node,end-nodes[i].start)
   matches.push(range)
  }
  nodes=[];text=''
  return false
 }
 for(let node=walk.nextNode();node;node=walk.nextNode()){
  if(!node.length)continue
  const group=node.parentElement.closest('p,h1,h2,h3,h4,h5,h6,li,td,th,pre,blockquote,div')
  if(group!==block&&text&&collect())return {matches,more:true}
  block=group
  nodes.push({node,start:text.length,end:text.length+node.length})
  text+=node.data
 }
 return {matches,more:collect()}
}
