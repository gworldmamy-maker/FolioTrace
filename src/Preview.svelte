<script>
 import {onDestroy,tick} from 'svelte'
 import {call,size,ext} from './lib'
 import Icon from './Icon.svelte'
 import FileIcon from './FileIcon.svelte'
 import PicturePreview from './PicturePreview.svelte'
 import {findInPreview} from './previewFind.mjs'
 import {panSurface,zoomAnchor} from './previewSurface.mjs'
 export let file,ver='',thumb=false
 let data,encoding='utf-8',page=1,real=false,canvas,pdf,err='',seq=0,draw
 let rendering=0,paintError='',retry=0,scroller,loading,pageWidth=0
 let raw=false,nativeError='',opening=false
 async function nativePreview(){
 if(opening)return
 opening=true;nativeError=''
 const n=seq
 try{await call('nativeOffice',file.id)}catch(e){if(n===seq)nativeError=e.message}finally{opening=false}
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
 let pane,hitCount=0,hitIndex=0,matches=[],more=false,findSeq=0
 let activeHeaders=[]
 let searching=false,query='',findBox,findButton,hitName
 $: searchable=!thumb&&(!!office||data?.text!==undefined)
 function delayedHint(node){
  const timer=setTimeout(()=>node.hidden=false,180)
  return {destroy:()=>clearTimeout(timer)}
 }
 async function openFind(){
  const selected=window.getSelection()
  if(selected&&!selected.isCollapsed&&pane.querySelector('.rendered')?.contains(selected.anchorNode)
    &&pane.querySelector('.rendered')?.contains(selected.focusNode))query=selected.toString().trim().slice(0,256)
  searching=true
  await tick()
  findBox?.focus();findBox?.select()
 }
 function closeFind(){
  searching=false
  findButton?.focus({preventScroll:true})
 }
 function previewKeys(node){
  const key=e=>{
   if(e.isComposing||e.keyCode===229||e.defaultPrevented)return
   const dialog=document.querySelector('.dialog')
   if(dialog?!dialog.contains(node):!node.contains(e.target))return
   const pages=pdf?.numPages||(office?.type==='slides'?office.pages?.length:0)
   if(pages>1&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!e.shiftKey&&
    (e.key==='ArrowLeft'||e.key==='ArrowRight')&&!e.target.closest?.('input,select,textarea,[contenteditable]')&&
    window.getSelection()?.isCollapsed&&!e.repeat){
    page=Math.max(1,Math.min(pages,page+(e.key==='ArrowRight'?1:-1)))
   }
   else if(!searchable)return
   else if((e.ctrlKey||e.metaKey)&&!e.altKey&&e.key.toLowerCase()==='f')openFind()
   else if(searching&&e.key==='Escape')closeFind()
   else if(searching&&(e.key==='F3'||(e.key==='Enter'&&e.target===findBox)))showHit(hitIndex+(e.shiftKey?-1:1))
   else return
   e.preventDefault();e.stopPropagation()
  }
  document.addEventListener('keydown',key,true)
  return {destroy:()=>document.removeEventListener('keydown',key,true)}
 }
 function clearHeaders(){
  for(const heading of activeHeaders)heading.removeAttribute('data-found')
  activeHeaders=[]
 }
 function clearHits(){
  findSeq++
  clearHeaders()
  if(matches.length){
   globalThis.CSS?.highlights?.delete(hitName)
   globalThis.CSS?.highlights?.delete(hitName+'-all')
  }
  matches=[];hitCount=0;hitIndex=0;more=false
 }
 function showHit(index){
  if(!matches.length)return
  hitIndex=(index+matches.length)%matches.length
  const hit=matches[hitIndex],area=pane.querySelector('.rendered')
  if(globalThis.CSS?.highlights){
   const active=new Highlight(hit)
   active.priority=1
   CSS.highlights.set(hitName,active)
  }
  const code=hit.startContainer.parentElement.closest('pre')
  if(code&&code!==area){
   const box=hit.getBoundingClientRect(),bounds=code.getBoundingClientRect()
   code.scrollTop+=box.top-bounds.top-code.clientHeight*.32
   if(box.right>bounds.right||box.left<bounds.left)code.scrollLeft+=box.left-bounds.left-15
  }
  const box=hit.getBoundingClientRect(),bounds=area.getBoundingClientRect()
  clearHeaders()
  const cell=area.classList.contains('sheet')&&hit.startContainer.parentElement.closest('td,th')
  if(cell){
   const corner=area.querySelector('thead th').getBoundingClientRect()
   const row=cell.parentElement
   activeHeaders=[row.cells[0],area.querySelector('thead tr').cells[cell.cellIndex]].filter(Boolean)
   for(const heading of activeHeaders)heading.setAttribute('data-found','')
   // The top strip and left gutter are frozen. Avoid covering the match,
   // and do not pan an axis when its own frozen label is the result.
   if(!cell.closest('thead'))area.scrollTop+=box.top-bounds.top-corner.height-(area.clientHeight-corner.height)*.32
   if(cell.cellIndex&&(box.left<corner.right||box.right>bounds.left+area.clientWidth)){
    area.scrollLeft+=box.left-corner.right-9
   }
  }else{
   area.scrollTop+=box.top-bounds.top-area.clientHeight*.32
   if(box.right>bounds.right||box.left<bounds.left)area.scrollLeft+=box.left-bounds.left-35
  }
 }
 async function locate(quote,res){
  clearHits()
  const key=quote?.trim()
  if(!key||!res)return
  const n=findSeq
  await tick()
  if(n!==findSeq)return
  const area=pane?.querySelector('.rendered')
  if(!area)return
  const result=findInPreview(area,key)
  hitName=pane.closest('.inspector')?'folio-inspector':'folio-citation'
  matches=result.matches;more=result.more
  hitCount=matches.length
  if(searching&&hitCount>1&&globalThis.CSS?.highlights)CSS.highlights.set(hitName+'-all',new Highlight(...matches))
  showHit(0)
 }
 // A catalogue refresh replaces every file object. Depend on the source values
 // so a change elsewhere cannot reset the current hit, page or image zoom.
 $: ({id:sourceId,p:sourcePath,name:sourceName,status:sourceStatus,mtime:modified,size:bytes,citation}=file)
 $: locate(searching?query:citation,data,page,raw)
 onDestroy(()=>{seq++;clearHits();release()})
 async function load(id,v,enc){
  searching=false;query=''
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
 async function togglePdf(event){
  if(!canvas||!scroller||!canvas.width||!pageWidth)return
  const restore=zoomAnchor(scroller,canvas,event)
  const token=rendering
  real=!real
  await tick()
  if(token!==rendering||!scroller)return
  if(real)restore()
  else scroller.scrollTo(0,0)
 }
 async function paint(doc,num,surface){
  const token=++rendering
  paintError=''
  try{
   draw?.cancel()
   surface.width=0
   let p=await doc.getPage(num)
   if(rendering!==token)return
   const v=p.getViewport({scale:1})
   const fit=Math.min(1150/v.width,2000/v.height)
   pageWidth=v.width*fit
   // Keep the zoomed page in CSS pixels. Give dense displays more detail,
   // with a hard budget of ~6 MP and no canvas side above 4000 px.
   const density=Math.min(Math.max(1,window.devicePixelRatio),2,Math.sqrt(6000000/(pageWidth*v.height*fit)))
   const viewport=p.getViewport({scale:fit*density})
   surface.width=Math.max(1,Math.floor(viewport.width));surface.height=Math.max(1,Math.floor(viewport.height))
   scroller?.scrollTo(0,0)
   draw=p.render({canvas:surface,viewport});await draw.promise
  }catch(e){if(rendering===token&&e.name!=='RenderingCancelledException')paintError='第 '+num+' 页无法显示，请重试或切换页码。'}
 }
 $: load(sourceId,ver,encoding,retry,sourcePath,sourceName,sourceStatus,modified,bytes,thumb)
 $: if(pdf&&canvas)paint(pdf,page,canvas)
</script>
{#if thumb}
 {#if data?.url}<img src={data.url} alt="" style="max-height:78px;max-width:96%"/>{:else}<FileIcon name={file.name} size={34}/>{/if}
{:else}
<div class="preview" tabindex="-1" bind:this={pane} use:previewKeys>
{#if searching&&searchable}
 <div class="findBar" role="search">
  <input bind:this={findBox} value={query} oninput={e=>{if(!e.isComposing)query=e.currentTarget.value}}
   oncompositionend={e=>query=e.currentTarget.value} maxlength="256" aria-label="在当前预览中查找"
   placeholder={current?'查找当前页':'查找预览内容'} autocomplete="off" spellcheck="false"/>
  <small aria-live="polite">{query.trim()?(hitCount?(hitIndex+1)+' / '+hitCount+(more?'+':''):'无匹配'):''}</small>
  <button class="quiet" title="上一处 (Shift+Enter)" disabled={hitCount<2} onclick={()=>showHit(hitIndex-1)}><Icon name="ArrowUp" size={15}/></button>
  <button class="quiet" title="下一处 (Enter)" disabled={hitCount<2} onclick={()=>showHit(hitIndex+1)}><Icon name="ArrowDown" size={15}/></button>
  <button class="quiet" title="关闭查找 (Esc)" onclick={closeFind}><Icon name="X" size={15}/></button>
 </div>
{:else if file.citation&&data}
 <div class="citation">
 <Icon name="Search" size={14}/><span title={file.citation}>{file.citation}</span>
 {#if hitCount}<small>{hitIndex+1} / {hitCount}{more?'+':''}</small>
 {#if hitCount>1}
 <button class="quiet" title="上一处引用" onclick={()=>showHit(hitIndex-1)}><Icon name="ChevronLeft"/></button>
 <button class="quiet" title="下一处引用" onclick={()=>showHit(hitIndex+1)}><Icon name="ChevronRight"/></button>
 {/if}
 {:else}<small>{current?'本页未匹配':'预览未匹配'}</small>{/if}
 </div>
{/if}
{#if office||canOpenOffice}
 <div class="officeTools">
  {#if office}
   <small>{office.type==='sheets'?'单元格值':'文字预览'}{office.partial?' · 已截取':''}</small>
   {#if current}
    <div class="row paging">
     <button title="上一项" aria-keyshortcuts={office.type==='slides'?'ArrowLeft':undefined} disabled={page<=1} onclick={()=>page--}><Icon name="ChevronLeft"/></button>
     <select aria-label={office.type==='slides'?'选择幻灯片':'选择工作表'} bind:value={page}>
      {#each office.pages as item,i}<option value={i+1}>{item.name}</option>{/each}
     </select>
     <small class="pageNumber" aria-live="polite">{page} / {office.pages.length}</small>
     <button title="下一项" aria-keyshortcuts={office.type==='slides'?'ArrowRight':undefined} disabled={page>=office.pages.length} onclick={()=>page++}><Icon name="ChevronRight"/></button>
    </div>
   {/if}
  {/if}
  <div class="row officeActions">
  {#if office}{@render findControl()}{/if}
  {#if canOpenOffice}
   <button class="quiet accent" title="使用本机 Office 插件在独立窗口预览原件" disabled={opening} onclick={nativePreview}><Icon name="ExternalLink" size={15}/>Office 原版预览</button>
  {/if}
  </div>
 </div>
 {#if nativeError}<small class="warn">{nativeError}</small>{/if}
{/if}
{#if err}<div class="warn">{err}</div><button onclick={()=>retry++}>重试</button>
{:else if !data}<small hidden use:delayedHint>正在读取…</small>
{:else if data.url}
 <PicturePreview {data} name={file.name}/>
{:else if office}
 {#key page}
 {#if office.type==='sheets'}
 <div class="rendered sheet">
  {#if current?.rows.length}
   <table><thead><tr><th></th>{#each current.colNames as col}<th scope="col">{col}</th>{/each}</tr></thead>
   <tbody>{#each current.rows as row,i}<tr><th scope="row">{current.first+i}</th>{#each row as value}<td>{value}</td>{/each}</tr>{/each}</tbody></table>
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
 {#if data.markdown}<button class="quiet" onclick={()=>raw=!raw}>{raw?'渲染预览':'查看源码'}</button>{/if}
 {#if data.canRecode}<select bind:value={encoding} aria-label="文本编码"><option>utf-8</option><option>gb18030</option><option>utf-16le</option></select>{/if}
 {@render findControl()}
 </div>
 {#if data.partial}<small>已截取部分内容</small>{/if}
 {#if data.markdown&&!raw}<div class="rendered">{@html data.formatted}</div>{:else}<pre class="rendered plain">{data.text}</pre>{/if}
{:else if data.pdf}
 {#if pdf}
 <div class="row paging pdfTools">
  <button title="上一页" aria-keyshortcuts="ArrowLeft" disabled={page<=1} onclick={()=>page=Math.max(1,page-1)}><Icon name="ChevronLeft"/></button>
  <input aria-label="PDF 页码" type="number" min="1" max={pdf.numPages} value={page} onkeydown={pageKey} onchange={e=>gotoPage(e.currentTarget)} onblur={e=>gotoPage(e.currentTarget)}/>
  <small>/ {pdf.numPages}</small>
  <button title="下一页" aria-keyshortcuts="ArrowRight" disabled={page>=pdf.numPages} onclick={()=>page=Math.min(pdf.numPages,page+1)}><Icon name="ChevronRight"/></button>
  <button class="quiet" title={real?'适应窗口':'放大查看'} aria-label={real?'适应窗口':'放大查看'} onclick={()=>togglePdf()}><Icon name={real?'ZoomOut':'ZoomIn'}/></button>
 </div>
 {#if paintError}<div class="warn">{paintError}</div><button onclick={()=>paint(pdf,page,canvas)}>重试当前页</button>{/if}
 {:else}<small hidden use:delayedHint>正在载入 PDF…</small>{/if}
 <div class="scroll" bind:this={scroller}><canvas bind:this={canvas} class:real use:panSurface
  style:width={real?pageWidth+'px':null} title={real?'拖动平移 · 单击适应窗口':'单击放大当前位置'}
  onclick={e=>togglePdf(e.detail?e:undefined)}></canvas></div>
{:else}
 <FileIcon name={file.name} size={44}/><small>{ext(file.name).toUpperCase()||'文件'} · {size(file.size)} · 暂无预览</small>
{/if}
</div>
{/if}
{#snippet findControl()}
 <button class="quiet" class:active={searching} aria-pressed={searching} aria-label="在预览中查找" bind:this={findButton}
  title="在当前预览中查找 (Ctrl+F)" onclick={()=>searching?closeFind():openFind()}><Icon name="Search" size={16}/></button>
{/snippet}
<style>
 :global(::highlight(folio-citation)),:global(::highlight(folio-inspector)){background:#ffda64;color:#302313}
 :global(::highlight(folio-citation-all)),:global(::highlight(folio-inspector-all)){background:color-mix(in srgb,var(--hue) 28%,transparent)}
 .findBar{display:flex;align-items:center;gap:3px;width:min(100%,440px);flex:none}
 .findBar input{flex:1;height:30px;padding:0 8px;font-size:13px}
 .findBar small{font-variant-numeric:tabular-nums;white-space:nowrap;margin-inline:3px}
 .findBar button{height:28px;width:26px;padding:0}
 .citation{display:flex;align-items:center;width:100%;gap:8px;background:var(--sel);border-radius:9px;padding:6px 10px;color:var(--accent)}
 .citation span{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-align:left}
 .citation button{padding:2px;height:24px}
 .citation small{white-space:nowrap}
 .paging{max-width:100%;gap:5px}.paging button{padding:0 7px}.paging input{width:72px;padding:0 5px}
 .preview{display:flex;flex-direction:column;gap:8px;align-items:center;padding:12px;background:var(--bg);border:1px solid var(--rule);border-radius:8px;justify-content:center;min-height:130px;overflow-wrap:anywhere}.scroll,.rendered :global(pre){max-height:330px;max-width:100%;overflow:auto}img,canvas{display:block;max-width:100%;cursor:zoom-in}.real{max-width:none;cursor:zoom-out}.rendered{margin:0;padding:10px 18px;width:100%;max-height:min(65vh,700px);overflow:auto;text-align:left;user-select:text;font:14px/1.75 var(--font,system-ui)}.rendered :global(h1),.rendered :global(h2),.rendered :global(h3),.rendered :global(h4){line-height:1.3;margin:1.1em 0 .5em}.rendered :global(p){margin:.6em 0}.rendered :global(ul),.rendered :global(ol){padding-left:1.6em}.rendered :global(blockquote){border-left:3px solid var(--accent);padding-left:13px;color:var(--muted)}.rendered :global(pre){margin:10px 0;padding:12px;white-space:pre;overflow:auto;border-radius:7px;background:var(--panel);font:12px/1.6 Consolas,monospace}.rendered :global(code){padding:.1em .35em;background:var(--sel);border-radius:4px;font:12px Consolas,monospace}.rendered :global(.table-scroll){max-width:100%;overflow:auto}.rendered :global(table){border-collapse:collapse;min-width:max-content;max-width:100%}.rendered :global(th),.rendered :global(td){border:1px solid var(--rule);padding:5px 9px;vertical-align:top;text-align:left}.rendered :global(th){background:var(--panel)}.rendered :global(a){color:var(--accent)}
.paging select{width:auto;min-width:66px;max-width:165px;flex:1}
 .pdfTools button{padding-inline:4px;min-width:28px}
 .pdfTools input{min-width:45px}
 canvas{touch-action:none}
 canvas.real{cursor:grab}
 canvas.real:active{cursor:grabbing}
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
 .sheet{padding:0;isolation:isolate;font-variant-numeric:tabular-nums}
 .sheet table{border-collapse:separate;border-spacing:0}
 .sheet th,.sheet td{border-width:0 1px 1px 0}
 .sheet th{position:sticky;background:var(--field,var(--panel));background-color:color-mix(in srgb,var(--panel) 95%,var(--ink));text-align:center;color:var(--muted);font-size:12px;line-height:20px;white-space:nowrap}
 .sheet thead th{top:0;z-index:2}
 .sheet tbody th{left:0;z-index:1}
 .sheet thead th:first-child{left:0;z-index:3}
 .sheet th:global([data-found]){background:var(--sel);color:var(--accent)}
 .sheet td{max-width:280px;white-space:pre-wrap}
 .sheet tr:hover td{background:var(--sel)}
 .slide,pre.rendered{white-space:pre-wrap}
 .slide{padding:16px 20px;background:var(--bg);border-radius:10px}
 .plain{font:12px/1.6 Consolas,monospace;padding:8px 4px;tab-size:4}
 .officeTools{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:4px;width:100%;flex:none}
 .officeTools .paging{order:-1}
 .officeActions{gap:2px}
 .officeActions .quiet{padding-inline:4px;font-size:13px}
 .pageNumber{min-width:8ch;text-align:center;font-variant-numeric:tabular-nums}
 :global(.fileViewer) .officeTools{display:grid;grid-template-columns:1fr auto 1fr;min-height:34px;justify-items:center}
 :global(.fileViewer) .officeTools .paging{order:0}
 :global(.fileViewer) .officeTools>small:first-child{justify-self:start}
 :global(.fileViewer) .officeActions{grid-column:3;justify-self:end}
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


