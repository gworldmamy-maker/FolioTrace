<script>
 import {tick} from 'svelte'
 import Icon from './Icon.svelte'
 import FileIcon from './FileIcon.svelte'
 import {match} from './lib'
 export let folderItem,watching=false
 export let roots,pf,selected,activeDir,binding,rootMenu,fileMenu,browse,choose,activate,fileKey,notify
 export let directories={},jumpToken=0,dropKey='',moving=false,beginMove
 import {directoryIndex} from './directoryIndex.mjs'
 export let boardTree=null,query=''
 const rowHeight=31
 let viewport,scroll=0,height=240,searching=false,searchInput,cursor=''
 let expanded=new Set(roots.length===1&&roots[0].folder?[roots[0].id+':']:[])
 let searchClosed=new Set()

 function matches(tree,text){
  if(!text)return null
  const result=new Set()
  function visit(node,include){
   const hit=include||match(text,node.name,node.file?.alias)
   if(hit)result.add(node)
   if(node.children)for(const child of node.children){
    visit(child,hit)
    if(result.has(child))result.add(node)
   }
  }
  for(const root of tree.top)visit(root,false)
  return result
 }
 function flatten(tree,opened,hits,closed){
  const rows=[]
  function walk(node){
   if(hits&&!hits.has(node))return
   rows.push(node)
   if(node.children&&(hits?!closed.has(node.key):opened.has(node.key)))for(const child of node.children)walk(child)
  }
  for(const root of tree.top)walk(root)
  return rows
 }
 $: tree=boardTree||directoryIndex(roots,pf,directories)
 $: hits=matches(tree,query.trim())
 $: rows=flatten(tree,expanded,hits,searchClosed)
 $: start=Math.max(0,Math.min(rows.length-1,Math.floor(scroll/rowHeight)-5))
 $: visible=rows.slice(start,start+Math.ceil(height/rowHeight)+11)
 $: tabKey=visible.find(n=>n.key===cursor)?.key||visible.find(n=>n.file&&n.file.id===selected)?.key||visible.find(n=>n.key===activeDir)?.key||visible[0]?.key
 $: hasExpanded=rows.some(n=>n.children?.length&&(hits?!searchClosed.has(n.key):expanded.has(n.key)))
 let lastJump=jumpToken
 $: if(viewport)syncSelection(selected,jumpToken)
 // Hit-test the rendered row, including its indent and icon, even during pointer capture.
 export function dropAt(x,y,autoScroll=false,external=false){
  if(!viewport)return
  const rect=viewport.getBoundingClientRect()
  if(x<rect.left||x>=rect.right||y<rect.top||y>=rect.bottom)return
  const el=document.elementFromPoint(x,y)
  if(!viewport.contains(el))return
  if(autoScroll){
   const edge=Math.min(35,rect.height/4)
   const dy=Math.min(0,y-rect.top-edge)+Math.max(0,y-rect.bottom+edge)
   if(dy){
    const last=viewport.scrollTop
    viewport.scrollTop+=Math.sign(dy)*Math.ceil(Math.abs(dy)*.36)
    scroll=viewport.scrollTop
    if(scroll!==last)return
   }
  }
  const row=el.closest('[data-dir]')
  if(row)return tree.folders.get(row.dataset.dir)
  if(external)return tree.leaves.get(el.closest('[data-tree-file]')?.dataset.treeFile)?.parent
 }
 export async function revealFolder(key){
  const node=tree.folders.get(key)
  if(!node)return false
  setSearch('');searching=false
  for(let p=node;p;p=p.parent)expanded.add(p.key)
  expanded=expanded
  await locate(node,false)
  return true
 }
 export function expandDrop(key){
  const node=tree.folders.get(key)
  if(node?.children.length)open(node,true)
 }
 function setSearch(value){query=value}
 $: resetSearch(query)
 function resetSearch(text){
  searchClosed=new Set();scroll=0
  if(viewport)viewport.scrollTop=0
 }
 async function toggleSearch(){
  searching=!searching
  if(!searching)setSearch('')
  else {await tick();searchInput?.focus()}
 }
 function toggleAll(){
  if(hits)searchClosed=hasExpanded?new Set(tree.folders.keys()):new Set()
  else expanded=hasExpanded?new Set():new Set(tree.folders.keys())
  viewport.scrollTop=scroll=0
 }
 function open(node,value){
  const target=hits?searchClosed:expanded
  if((hits?!value:value)===target.has(node.key))return
  if(hits?!value:value)target.add(node.key);else target.delete(node.key)
  if(hits)searchClosed=target;else expanded=target
 }
 function select(node){
  cursor=node.key
  if(node.children){
   const opened=hits?!searchClosed.has(node.key):expanded.has(node.key)
   open(node,boardTree?!opened:true);browse(node.r,node.path)
  }
  else if(node.file)choose(node.file)
  else notify('未找到文件引用，请重新扫描或在关联资料中恢复。')
 }
 function focusRow(e){
  e.currentTarget.parentElement.focus({preventScroll:true})
 }
 function syncSelection(id,token){
  if(lastJump!==token){
   lastJump=token;setSearch('');searching=false
  }
  const node=tree.leaves.get(id)
  if(!node)return
  if(hits&&!hits.has(node)){setSearch('');searching=false}
  for(let p=node.parent;p;p=p.parent){
   if(query.trim())open(p,true)
   else if(!expanded.has(p.key)){expanded.add(p.key);expanded=expanded}
  }
  locate(node,false)
 }
 async function locate(node,focus=true){
  cursor=node.key
  await tick()
  if(!viewport||cursor!==node.key)return
  const i=rows.indexOf(node)
  if(i<0)return
  const y=i*rowHeight
  if(y<viewport.scrollTop||y+rowHeight>viewport.scrollTop+viewport.clientHeight){
   viewport.scrollTop=Math.max(0,y-(viewport.clientHeight-rowHeight)/2)
   scroll=viewport.scrollTop
   await tick()
  }
  if(focus)viewport?.querySelector('[data-index="'+i+'"]')?.focus({preventScroll:true})
 }
 function keyboard(e,node,i,isOpen){
  if(e.isComposing||e.altKey||e.target!==e.currentTarget)return
  if(e.key==='ArrowUp'||e.key==='ArrowDown'||e.key==='Home'||e.key==='End'){
   e.preventDefault()
   const next=rows[e.key==='Home'?0:e.key==='End'?rows.length-1:i+(e.key==='ArrowUp'?-1:1)]
   if(next)locate(next)
  }else if(e.key==='ArrowLeft'){
   e.preventDefault()
   if(isOpen)open(node,false);else if(node.parent)locate(node.parent)
  }else if(e.key==='ArrowRight'&&node.children?.length){
   e.preventDefault()
   if(!isOpen)open(node,true);else if(rows[i+1]?.parent===node)locate(rows[i+1])
  }else if(e.key==='Enter'){
   e.preventDefault()
   if(!e.repeat){select(node);if(node.file&&!boardTree)activate(node.file)}
  }else if(!boardTree&&node.file&&(e.key==='F2'||e.code==='Space')){
   if(!e.repeat)select(node)
   fileKey(e,node.file)
  }else if(e.code==='Space'){
   e.preventDefault();if(!e.repeat)select(node)
  }
 }
</script>
<div class="caption dirHeader">
 <span class="grow">原始目录{#if watching}<span class="syncDot" title={boardTree?'正在监听磁盘变化':'正在监听磁盘变化 · 从资源管理器拖到文件夹即可复制'} aria-label="实时同步"></span>{/if}</span>
 {#if roots.length}
 {#if !boardTree}<button class="quiet" class:accent={searching} title="搜索目录和文件" aria-pressed={searching} onclick={toggleSearch}><Icon name="Search" size={15}/></button>{/if}
 {#if tree.folders.size}
 <button class="quiet" title={hasExpanded?'收起所有目录':'展开所有目录'} onclick={toggleAll}><Icon name={hasExpanded?'ChevronsDownUp':'ChevronsUpDown'} size={15}/></button>
 {/if}
 {/if}
 <button class="quiet" onclick={binding} title="管理目录"><Icon name="Plus" size={16}/></button>
</div>
{#if searching}
 <div class="dirSearch">
 <input bind:this={searchInput} value={query} placeholder="搜索目录和文件" oninput={e=>setSearch(e.currentTarget.value)} onkeydown={e=>{if(e.key==='Escape'&&!e.isComposing){e.stopPropagation();toggleSearch()}else if(e.key==='ArrowDown'&&rows.length){e.preventDefault();locate(rows[0])}}}/>
 <button class="quiet" title="关闭目录搜索" onclick={toggleSearch}><Icon name="X" size={14}/></button>
 </div>
{/if}
{#if roots.length}
<div role="tree" aria-label="原始目录" class="dirViewport" class:onBoard={!!boardTree} class:moving bind:this={viewport} bind:clientHeight={height} onscroll={()=>scroll=viewport.scrollTop}>
 <div style:height={rows.length*rowHeight+'px'}>
 <div style:transform={'translateY('+start*rowHeight+'px)'}>
 {#each visible as n,i (n.key)}
 {@const directory=!!n.children}
 {@const opened=!!n.children?.length&&(hits?!searchClosed.has(n.key):expanded.has(n.key))}
 {@const chosen=directory?activeDir===n.key&&!selected:!!n.file&&n.file.id===selected}
 {@const full=n.parent?n.file?.p||n.r.p.replace(/[\\/]+$/,'')+'\\'+n.path:n.r.p}
 <div role="treeitem" class="dirRow" class:active={chosen} class:dirRoot={!n.parent} class:scopedDir={activeDir===n.key} class:dropTarget={dropKey===n.key} tabindex={n.key===tabKey?0:-1}
  data-index={start+i} data-dir={directory?n.key:undefined} data-tree-file={n.file?.id}
  style:height={rowHeight+'px'} style:--level={n.depth} aria-expanded={n.children?.length?opened:undefined} aria-level={n.depth+1} aria-selected={chosen}
  onfocus={()=>cursor=n.key} onkeydown={e=>keyboard(e,n,start+i,opened)} onpointerdown={e=>{if(n.file)beginMove(e,n.file);else if((n.parent||boardTree)&&directory&&!e.target.closest('.dirToggle'))beginMove(e,folderItem(n.r,n.path))}}
  oncontextmenu={e=>n.file?fileMenu(e,n.file):rootMenu(e,n.r,n.path)}>
  {#if n.children?.length}
  <button class="quiet dirToggle" class:opened tabindex="-1" title={(opened?'收起 ':'展开 ')+n.name} onclick={e=>{focusRow(e);open(n,!opened)}}><Icon name="ChevronRight" size={13}/></button>
  {:else}<span class="dirSpacer"></span>{/if}
  <button class="quiet dirName" tabindex="-1" title={full+(n.file?.alias?'\n别名 · '+n.file.alias:'')+(n.file?.status?'\n'+n.file.status:'')} onclick={e=>{if(boardTree&&e.detail>1)return;focusRow(e);select(n)}} ondblclick={()=>{if(n.file&&!boardTree)activate(n.file)}}>
   {#if directory}
   <svg class="folderGlyph" class:openGlyph={opened||dropKey===n.key} width="18" height="17" viewBox="0 0 22 20" aria-hidden="true">
    <path fill="var(--accent)" d="M1 4a2 2 0 0 1 2-2h5l2.6 2H18a2 2 0 0 1 2 2v9.4a2.6 2.6 0 0 1-2.6 2.6H3.6A2.6 2.6 0 0 1 1 15.4Z"/>
    <rect fill="var(--panel)" x="3" y="6" width="15" height="8" rx="1.1"/>
    <path class="flap" d="M1 8a1.2 1.2 0 0 1 1.2-1.2h16.6A1.2 1.2 0 0 1 20 8v7.4a2.6 2.6 0 0 1-2.6 2.6H3.6A2.6 2.6 0 0 1 1 15.4Z"/>
   </svg>
   {:else}<FileIcon name={n.name} size={16}/>{/if}
   <span class="ellipsis">{boardTree&&n.file?.alias||n.name}</span>
   {#if directory}<small>{n.count}</small>{:else if n.file?.status}<span class="warn"><Icon name="Link2Off" size={12}/></span>{/if}
  </button>
 </div>
 {:else}
 <button class="quiet noPaths" onclick={()=>setSearch('')}>无匹配项 · 清除搜索</button>
 {/each}
 </div></div>
</div>
{:else}
 <button class="quiet addPath" onclick={binding}><Icon name="FolderPlus"/>添加目录</button>
{/if}
<style>
 .syncDot{display:inline-block;width:6px;height:6px;border-radius:50%;background:#36b587;margin:0 0 2px 7px;box-shadow:0 0 0 3px #36b5871a}
 .dirHeader{margin:11px 0 3px;padding-left:9px;gap:1px;flex-shrink:0}
 .dirHeader button,.dirSearch button{height:24px;width:24px;padding:0;color:var(--muted)}
 .dirSearch{position:relative;margin:0 3px 4px}
 .dirSearch input{width:100%;height:29px;padding:0 24px 0 8px;font-size:12px}
 .dirSearch button{position:absolute;right:2px;top:2px}
 .dirViewport{overflow:auto;overflow-x:hidden;min-height:98px;flex:1;overflow-anchor:none;overscroll-behavior:contain;scrollbar-gutter:stable;margin-right:-6px}
 .dirRow{--indent:min(calc(var(--level)*15px),34%);--branch:color-mix(in srgb,var(--muted) 20%,transparent);display:flex;align-items:center;padding-left:var(--indent);font-size:13px;position:relative;border-radius:8px;outline-offset:-2px}
 .dirRow:not(.dirRoot)::before{content:"";position:absolute;left:0;top:0;width:var(--indent);height:100%;background:repeating-linear-gradient(to left,transparent 0 6px,var(--branch) 6px 7px,transparent 7px 15px);pointer-events:none}
 .dirRow:not(.dirRoot)::after{content:"";position:absolute;left:calc(var(--indent) - 7px);top:50%;width:7px;border-top:1px solid var(--branch);pointer-events:none}
 .dirRow:hover{background:var(--soft)}
 .dirRow.scopedDir,.dirRow.active{color:var(--accent);font-weight:600;--branch:color-mix(in srgb,var(--accent) 32%,transparent)}
 .dirRow.active{box-shadow:inset 3px 0 var(--accent),inset 0 0 0 1px color-mix(in srgb,var(--accent) 10%,transparent)}
 .dirRow.scopedDir:not(.active){background:color-mix(in srgb,var(--sel) 54%,transparent)}
 .moving .dirRow[data-dir]{background:color-mix(in srgb,var(--sel) 38%,transparent)}
 .dirViewport.moving .dirRow.dropTarget{background:var(--sel)!important;box-shadow:inset 0 0 0 2px var(--accent);color:var(--accent);font-weight:600}
 .folderGlyph{overflow:visible;filter:drop-shadow(0 1px 1px #26335114)}
 .folderGlyph .flap{fill:color-mix(in srgb,var(--hue) 72%,white);stroke:color-mix(in srgb,var(--accent) 35%,transparent);stroke-width:.7px;transform-origin:1px 18px;transition:transform .16s var(--ease)}
 .folderGlyph.openGlyph .flap{transform:skewX(-13deg) scaleY(.82)}
 .dirRow.active .flap,.dropTarget .flap{fill:var(--hue)}
 .dirRow button.quiet{height:100%;padding:0;border:0;transform:none;background:transparent!important}
 .dirSpacer,.dirToggle{width:18px;flex-shrink:0;color:var(--muted)}
 .dirToggle{transition:transform .16s var(--ease)}
 .dirToggle.opened{transform:rotate(90deg)!important}
 .dirToggle:hover{color:var(--accent)}
 .dirRow .dirName{flex:1;justify-content:flex-start;gap:6px;overflow:hidden;padding-right:6px!important}
 .onBoard .dirName{cursor:grab;touch-action:none}
 .onBoard .dirName:active{cursor:grabbing}
 .dirRoot .dirName{font-weight:600}
 .dirName small,.dirName .warn{margin-left:auto;font-size:11px;font-weight:400;font-variant-numeric:tabular-nums}
 .dirRow.active small{color:inherit}
 .noPaths,.addPath{font-size:13px;justify-content:flex-start;color:var(--muted)}
</style>
