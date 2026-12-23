<script>
 import {onDestroy,tick} from 'svelte'
 import {call,size,ext} from './lib'
 import Icon from './Icon.svelte'
 import FileIcon from './FileIcon.svelte'
 export let file,ver='',thumb=false
 let data,encoding='utf-8',page=1,real=false,canvas,pdf,err='',seq=0,draw
 let rendering=0,paintError='',retry=0,scroller,loading
 let raw=false,nativeError='',opening=false
 async function nativePreview(){
 if(opening)return
 opening=true;nativeError=''
 try{await call('nativeOffice',file.id)}catch(e){nativeError=e.message}finally{opening=false}
 }
 $: office=data?.office
 $: current=office?.pages?.[page-1]
 $: canOpenOffice=!ver&&!file.status&&['doc','docx','ppt','pptx','xls','xlsx'].includes(ext(file.name))
 function release(){
  rendering++
  draw?.cancel()
  draw=null
  loading?.destroy().catch(()=>{})
  loading=null
  pdf=null
 }
 let pane,hitCount=0,hitIndex=0,matches=[]
 function clearHits(){
  if(matches.length)globalThis.CSS?.highlights?.delete('folio-citation')
  matches=[];hitCount=0;hitIndex=0
 }
 function showHit(index){
  if(!matches.length)return
  hitIndex=(index+matches.length)%matches.length
  const hit=matches[hitIndex],box=hit.getBoundingClientRect(),area=pane.querySelector('.rendered')
  if(globalThis.CSS?.highlights)CSS.highlights.set('folio-citation',new Highlight(hit))
  const bounds=area.getBoundingClientRect()
  area.scrollTop+=box.top-bounds.top-area.clientHeight*.32
  if(box.right>bounds.right||box.left<bounds.left)area.scrollLeft+=box.left-bounds.left-35
 }
 async function locate(quote,res,num,mode){
  clearHits()
  if(!quote||!res)return
  await tick()
  if(res!==data||mode!==raw||num!==page)return
  const area=pane?.querySelector('.rendered')
  if(!area)return
  const walk=document.createTreeWalker(area,NodeFilter.SHOW_TEXT)
  const key=quote.trim().toLowerCase()
  if(!key)return
  let node
  while((node=walk.nextNode())&&matches.length<100){
   const value=node.data.toLowerCase()
   let start=0,pos
   while(matches.length<100&&(pos=value.indexOf(key,start))>=0){
    start=pos+key.length
    if(start>node.length)break
    const range=new Range()
    range.setStart(node,pos);range.setEnd(node,start)
    matches.push(range)
   }
  }
  hitCount=matches.length
  showHit(0)
 }
 $: locate(file.citation,data,page,raw)
 onDestroy(()=>{seq++;clearHits();release()})
 async function load(id,v,enc){
  let n=++seq;release();data=null;err='';paintError='';page=1;real=false;raw=false;nativeError=''
  try {
   if(!v&&(file.status==='失联'||file.status==='离线')){
    err=file.status==='失联'?'原件已移出或删除。可重新定位到现在的位置。':'原件所在目录离线，请检查磁盘连接。'
    return
   }
   if(thumb&&!['png','jpg','jpeg','webp'].includes(ext(file.name)))return
   let res=await call('preview',id,v,enc,thumb?160:0)
   if(n!==seq)return
   if(res.markdown||res.office?.html){
    const {render}=await import('./render-document.mjs')
    if(n!==seq)return
    res.formatted=render(res.markdown?res.text:res.office.html,res.markdown)
   }
   data=res
   if(res.pdf){
    const api=await import('pdfjs-dist')
    const worker=await import('pdfjs-dist/build/pdf.worker.min.mjs?url')
    api.GlobalWorkerOptions.workerSrc=worker.default
    if(n!==seq)return
    loading=api.getDocument({data:res.pdf,isEvalSupported:false,useSystemFonts:true,disableAutoFetch:true,disableStream:true,useWasm:false,maxImageSize:16000000})
    let doc=await loading.promise
    if(n===seq)pdf=doc
   }
  }catch(e){if(n===seq)err=e.message}
 }
 function gotoPage(input){
  if(!pdf)return
  const value=input.valueAsNumber
  if(Number.isInteger(value))page=Math.max(1,Math.min(pdf.numPages,value))
  input.value=String(page)
 }
 function pageKey(e){
  if(e.isComposing||e.keyCode===229)return
  if(e.key==='Enter'){e.preventDefault();gotoPage(e.currentTarget)}
  if(e.key==='Escape'){e.stopPropagation();e.currentTarget.value=String(page);e.currentTarget.blur()}
 }
 async function paint(doc,num,surface){
  const token=++rendering
  paintError=''
  try{
   draw?.cancel()
   surface.width=0
   let p=await doc.getPage(num)
   if(rendering!==token)return
   let v=p.getViewport({scale:1})
   let viewport=p.getViewport({scale:Math.min(1150/v.width,2000/v.height)})
   surface.width=viewport.width;surface.height=viewport.height
   scroller?.scrollTo(0,0)
   draw=p.render({canvas:surface,viewport});await draw.promise
  }catch(e){if(rendering===token&&e.name!=='RenderingCancelledException')paintError='第 '+num+' 页无法显示，请重试或切换页码。'}
 }
 $: load(file.id,ver,encoding,retry)
 $: if(pdf&&canvas)paint(pdf,page,canvas)
</script>
{#if thumb}
 {#if data?.url}<img src={data.url} alt="" style="max-height:78px;max-width:96%"/>{:else}<FileIcon name={file.name} size={34}/>{/if}
{:else}
<div class="preview" bind:this={pane}>
{#if file.citation&&data}
 <div class="citation">
 <Icon name="Search" size={14}/><span title={file.citation}>{file.citation}</span>
 {#if hitCount}<small>{hitIndex+1} / {hitCount}</small>
 {#if hitCount>1}
 <button class="quiet" title="上一处引用" onclick={()=>showHit(hitIndex-1)}><Icon name="ChevronLeft"/></button>
 <button class="quiet" title="下一处引用" onclick={()=>showHit(hitIndex+1)}><Icon name="ChevronRight"/></button>
 {/if}
 {:else}<small>当前预览未匹配，请核对原文</small>{/if}
 </div>
{/if}
{#if office||canOpenOffice}
 <div class="officeTools">
  {#if office}
   <small>简易预览 · {office.type==='sheets'?'单元格值':'文字内容'}{office.partial?' · 已截取部分内容':''}</small>
   {#if current}
    <div class="row paging">
     <button title="上一项" disabled={page<=1} onclick={()=>page--}><Icon name="ChevronLeft"/></button>
     <select aria-label={office.type==='slides'?'选择幻灯片':'选择工作表'} bind:value={page}>
      {#each office.pages as item,i}<option value={i+1}>{item.name}</option>{/each}
     </select>
     <small class="pageNumber" aria-live="polite">{page} / {office.pages.length}</small>
     <button title="下一项" disabled={page>=office.pages.length} onclick={()=>page++}><Icon name="ChevronRight"/></button>
    </div>
   {:else}<small>Word · 只读</small>{/if}
  {/if}
  {#if canOpenOffice}
   <button class="quiet accent" title="使用本机 Office 插件在独立窗口预览原件" disabled={opening} onclick={nativePreview}><Icon name="ExternalLink" size={15}/>Office 原版预览</button>
  {/if}
 </div>
 {#if nativeError}<small class="warn">{nativeError}</small>{/if}
{/if}
{#if err}<div class="warn">{err}</div><button onclick={()=>retry++}>重试</button>
{:else if !data}<small>正在读取…</small>
{:else if data.url}
 <div class="scroll"><img src={data.url} alt={file.name} class:real onclick={()=>real=!real}/></div>
 <button class="quiet" onclick={()=>real=!real}>{data.width} × {data.height}　{real?'适应窗口':'原始尺寸'}</button>
{:else if office}
 {#key page}
 {#if office.type==='sheets'}
 <div class="rendered sheet">
  {#if current?.rows.length}
   <table><thead><tr><th></th>{#each current.colNames as col}<th>{col}</th>{/each}</tr></thead>
   <tbody>{#each current.rows as row,i}<tr><th>{current.first+i}</th>{#each row as value}<td>{value}</td>{/each}</tr>{/each}</tbody></table>
  {:else}<small>这个工作表没有可显示的单元格。</small>{/if}
 </div>
 {:else if office.type==='slides'}
  {@const lines=current.text.split('\n')}
  <div class="rendered slide">
   <div class="slideText"><h3>{lines[0]||'此页未提取到文字'}</h3>{lines.slice(1).join('\n')}</div>
  </div>
 {:else if data.formatted}
  <div class="rendered">{@html data.formatted}</div>
 {:else}<pre class="rendered">{office.text}</pre>{/if}
 {/key}
{:else if data.text!==undefined}
 <div class="row paging">
 {#if data.markdown}<button class="quiet" onclick={()=>raw=!raw}>{raw?'渲染预览':'查看源码'}</button>{:else}<small>只读</small>{/if}
 {#if data.canRecode}<select bind:value={encoding} aria-label="文本编码"><option>utf-8</option><option>gb18030</option><option>utf-16le</option></select>{/if}
 </div>
 {#if data.partial}<small>已截取部分内容</small>{/if}
 {#if data.markdown&&!raw}<div class="rendered">{@html data.formatted}</div>{:else}<pre class="rendered plain">{data.text}</pre>{/if}
{:else if data.pdf}
 {#if pdf}
 <div class="row paging">
  <button title="上一页" disabled={page<=1} onclick={()=>page=Math.max(1,page-1)}><Icon name="ChevronLeft"/></button>
  <input aria-label="PDF 页码" type="number" min="1" max={pdf.numPages} value={page} onkeydown={pageKey} onchange={e=>gotoPage(e.currentTarget)} onblur={e=>gotoPage(e.currentTarget)}/>
  <small>/ {pdf.numPages}</small>
  <button title="下一页" disabled={page>=pdf.numPages} onclick={()=>page=Math.min(pdf.numPages,page+1)}><Icon name="ChevronRight"/></button>
 </div>
 {#if paintError}<div class="warn">{paintError}</div><button onclick={()=>paint(pdf,page,canvas)}>重试当前页</button>{/if}
 {:else}正在载入 PDF…{/if}
 <div class="scroll" bind:this={scroller}><canvas bind:this={canvas} class:real title={real?'适应窗口':'放大查看'} onclick={()=>real=!real}></canvas></div>
 {#if pdf&&!paintError}<button class="quiet" onclick={()=>real=!real}><Icon name={real?'ZoomOut':'ZoomIn'}/>{real?'适应窗口':'放大查看'}</button>{/if}
{:else}
 <FileIcon name={file.name} size={44}/><small>{ext(file.name).toUpperCase()||'文件'}　·　{size(file.size)}　·　仅显示文件信息</small>
{/if}
</div>
{/if}
<style>
 :global(::highlight(folio-citation)){background:#ffda64;color:#302313}
 .citation{display:flex;align-items:center;width:100%;gap:8px;background:var(--sel);border-radius:9px;padding:6px 10px;color:var(--accent)}
 .citation span{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-align:left}
 .citation button{padding:2px;height:24px}
 .citation small{white-space:nowrap}
 .paging{max-width:100%;gap:5px}.paging button{padding:0 7px}.paging input{width:72px;padding:0 5px}
 .preview{display:flex;flex-direction:column;gap:8px;align-items:center;padding:12px;background:var(--bg);border:1px solid var(--rule);border-radius:8px;justify-content:center;min-height:130px;overflow-wrap:anywhere}.scroll,.rendered :global(pre){max-height:330px;max-width:100%;overflow:auto}img,canvas{display:block;max-width:100%;cursor:zoom-in}.real{max-width:none;cursor:zoom-out}.rendered{margin:0;padding:10px 18px;width:100%;max-height:min(65vh,700px);overflow:auto;text-align:left;user-select:text;font:14px/1.75 var(--font,system-ui)}.rendered :global(h1),.rendered :global(h2),.rendered :global(h3),.rendered :global(h4){line-height:1.3;margin:1.1em 0 .5em}.rendered :global(p){margin:.6em 0}.rendered :global(ul),.rendered :global(ol){padding-left:1.6em}.rendered :global(blockquote){border-left:3px solid var(--accent);padding-left:13px;color:var(--muted)}.rendered :global(pre){margin:10px 0;padding:12px;white-space:pre;overflow:auto;border-radius:7px;background:var(--panel);font:12px/1.6 Consolas,monospace}.rendered :global(code){padding:.1em .35em;background:var(--sel);border-radius:4px;font:12px Consolas,monospace}.rendered :global(.table-scroll){max-width:100%;overflow:auto}.rendered :global(table){border-collapse:collapse;min-width:max-content;max-width:100%}.rendered :global(th),.rendered :global(td){border:1px solid var(--rule);padding:5px 9px;vertical-align:top;text-align:left}.rendered :global(th){background:var(--panel)}.rendered :global(a){color:var(--accent)}
.paging select{width:auto;min-width:66px;max-width:165px;flex:1}
 .paging small{white-space:nowrap}
 .rendered{min-width:0;max-width:100%;max-height:345px}
 :global(.dialog) .rendered{max-height:min(58vh,700px)}
 .rendered :global(h1){font-size:1.45em;white-space:normal}
 .rendered :global(h2){font-size:1.2em}
 .rendered :global(h3){font-size:1.1em}
 .rendered :global(ul){list-style:disc}
 .rendered :global(ol){list-style:decimal}
 .rendered :global(li){margin:.2em 0}
 .rendered :global(pre code){padding:0;background:transparent}
 .rendered :global(.ref){color:var(--accent)}
 .rendered :global(:first-child){margin-top:0}
 .sheet{padding:0}
 .sheet th{position:sticky;top:0;z-index:2;background:var(--sel)}
 .sheet tbody th{left:0;z-index:1}
 .sheet td{max-width:280px;white-space:pre-wrap}
 .sheet tr:hover td{background:var(--sel)}
 .slide,pre.rendered{white-space:pre-wrap}
 .slide{padding:16px 20px;background:var(--bg);border-radius:10px}
 .plain{font:12px/1.6 Consolas,monospace;padding:8px 4px;tab-size:4}
 .officeTools{display:flex;flex-direction:column;align-items:center;gap:8px;width:100%;flex:none}
 .pageNumber{min-width:8ch;text-align:center;font-variant-numeric:tabular-nums}
 :global(.fileViewer) .officeTools{display:grid;grid-template-columns:1fr auto 1fr;min-height:34px;justify-items:center}
 :global(.fileViewer) .officeTools>small:first-child{justify-self:start}
 :global(.fileViewer) .officeTools>button{grid-column:3;justify-self:end}
 :global(.fileViewer) .officeTools select{width:134px}
 :global(.fileViewer) .preview{overflow:auto;justify-content:safe center}
 :global(.fileViewer) .paging,:global(.fileViewer) .citation{flex-shrink:0}
 :global(.fileViewer) .citation{min-height:36px}
 :global(.fileViewer) .rendered,:global(.fileViewer) .scroll{
  flex:1 0 74px;max-height:none;width:100%;overscroll-behavior:contain;scrollbar-gutter:stable;
 }
 :global(.fileViewer) .scroll{display:flex;background:var(--bg);border-radius:9px}
 :global(.fileViewer) .scroll>*{flex:none;margin:auto}
 :global(.fileViewer) .scroll>:not(.real){max-height:100%;object-fit:contain}
 :global(.fileViewer) .slide{
  display:flex;flex-direction:column;padding:clamp(16px,3vh,28px) clamp(18px,3.4vw,42px);
  background:linear-gradient(125deg,color-mix(in srgb,var(--hue) 7%,var(--bg)),var(--bg) 58%);
  font-size:15px;line-height:1.85;
 }
 :global(.fileViewer) .slideText{flex:none;margin:auto 0}
 :global(.fileViewer) .slide h3{margin:0 0 .8em;font-size:1.3em;line-height:1.45}
 :global(.fileViewer) .slide h3:before{content:'';display:block;width:32px;height:3px;border-radius:4px;background:var(--accent);margin-bottom:12px}
 @media(max-width:760px){
  :global(.fileViewer) .officeTools{display:flex;flex-direction:row;flex-wrap:wrap;justify-content:space-between}
  :global(.fileViewer) .officeTools .paging{order:-1}
  :global(.fileViewer) .officeTools select{width:108px}
 }
</style>


