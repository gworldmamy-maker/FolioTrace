const win=window as any
if(win.__TAURI__){
 let counter=0,progress,failed=''
 const pending=new Map()
 const listening=win.__TAURI__.event.listen('desk-message',async({payload:r})=>{
 if(r.fatal){failed=r.fatal;pending.forEach(cb=>cb({error:failed}));pending.clear();return}
 if(r.progress){progress?.(r.progress);return}
 if(r.drag){window.dispatchEvent(new CustomEvent('native-drag',{detail:r.drag}));return}
 if(r.id===0){window.dispatchEvent(new CustomEvent('native-drop',{detail:r}));return}
 if(!pending.has(r.id))return
 try{
  if(r.value?.pdf){
   const bytes=r.value.pdf
   r.value.pdf=typeof Uint8Array.fromBase64==='function'
    ?Uint8Array.fromBase64(bytes)
    :Uint8Array.from(atob(bytes),ch=>ch.charCodeAt(0))
  }
  if(r.value?.clipboard)await navigator.clipboard.writeText(r.value.clipboard)
 }catch{
  pending.get(r.id)?.({error:r.value?.clipboard?'复制路径失败，请从资料详情中选中路径复制':'PDF 数据读取失败，请重试'})
  pending.delete(r.id)
  return
 }
 pending.get(r.id)?.(r);pending.delete(r.id)
 })
 win.desk={progress:cb=>progress=cb,call:async(key,...args)=>{
 await listening
 if(failed)return {error:failed}
 const id=++counter
 return new Promise(resolve=>{
 pending.set(id,resolve)
 win.__TAURI__.core.invoke('request',{id,key,args}).catch(e=>{pending.delete(id);resolve({error:String(e)})})
 })
 }}
}
