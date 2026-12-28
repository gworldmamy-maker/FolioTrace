<script>
 import {tick} from 'svelte'
 import Icon from './Icon.svelte'
 import {ancestors,fullPath,recentFolders,resolveAddress,visibleTrail} from './explorerPath.mjs'

 export let catalogue,currentDir,mode,group,enterFolder,choose,clearFilters,notify,dropKey=''
 let address,field,editButton,menu,trigger,width=0,trailWidth=0
 let panel='',branch='',text='',warning='',cursor=-1,scroll=0
 let visits=[],lastVisit,draft,filterBox,query=''
 $: visit(currentDir?.key)
 $: recent=recentFolders(catalogue,visits,currentDir)
 $: trail=ancestors(currentDir)
 $: compact=width<196&&trail.length>1
 $: inlineCopy=currentDir&&(width>=174||currentDir.name.length<=4)
 $: inlineRecent=width>=278&&recent.length>0
 $: segments=compact?[currentDir]:visibleTrail(trail,trailWidth-Math.min(30,4*trail.length))
 $: location=currentDir?fullPath(currentDir):''
 $: section=mode==='group'?group:mode==='pin'?'已固定':mode==='ref'?'跨项目引用':'全部资料'
 $: result=panel==='edit'?resolveAddress(catalogue,currentDir,text):null
 $: siblings=panel==='children'?catalogue.folders.get(branch)?.children.filter(n=>n.children)||[]:[]
 $: canFilter=panel==='children'&&(siblings.length>12||!!query)
 $: words=query.toLowerCase().trim().split(/\s+/)
 $: choices=panel==='roots'?[...(compact?trail.slice(1,-1):[]),...catalogue.top.filter(n=>n.children||n.file)]
  :panel==='recent'?recent
  :panel==='levels'?trail.slice(0,-1)
  :panel==='children'?(query?siblings.filter(n=>words.every(word=>n.name.toLowerCase().includes(word))):siblings)
  :result?.options||[]
 $: heading=panel==='roots'?(compact&&trail.length>2?'路径层级与项目来源':'项目来源'):panel==='recent'?'最近目录':panel==='levels'?'路径层级':panel==='children'?'子目录':text?'匹配的路径':'项目来源'
 $: if(panel&&cursor>=choices.length)cursor=-1
 $: detailed=panel==='roots'||panel==='edit'||panel==='recent'
 $: rowHeight=detailed?50:36
 $: first=Math.min(Math.max(0,choices.length-20),Math.max(0,Math.floor(scroll/rowHeight)-5))

 function visit(key){
  if(lastVisit===key)return
  lastVisit=key
  if(key)visits=[key,...visits.filter(k=>k!==key)].slice(0,21)
 }
 function top(){
  cursor=-1;scroll=0;warning=''
  menu?.scrollTo(0,0)
 }
 async function edit(value=location){
  draft=null
  trigger=editButton
  panel='edit';text=value;top()
  await tick()
  field?.focus();field?.select()
 }
 async function close(restore=false){
  if(restore&&draft){
   const {value,start,end}=draft
   await edit(value)
   field?.setSelectionRange(start,end)
   return
  }
  draft=null
  panel='';warning='';cursor=-1
  if(restore){
   await tick()
   const button=trigger?.isConnected?trigger:editButton
   button?.focus({preventScroll:true})
  }
 }
 async function openPanel(e,kind,key=''){
  if(panel===kind&&branch===key)return close(true)
  draft=kind==='recent'&&field?{value:text,start:field.selectionStart,end:field.selectionEnd}:null
  trigger=e.currentTarget===window?document.activeElement:e.currentTarget
  panel=kind;branch=key;query='';top()
  await tick()
  const focusNode=filterBox||menu
  focusNode?.focus({preventScroll:true})
 }
 function outside(e){
  if(panel&&!address?.contains(e.target))close()
 }
 function shortcuts(e){
  if(e.isComposing||e.keyCode===229||e.defaultPrevented||address?.closest('[inert]')||document.querySelector('.dialog,.commandMenu,.moveGhost'))return
  if(!e.shiftKey&&!e.metaKey&&!e.ctrlKey&&(e.altKey?e.key==='ArrowDown':e.key==='F4')){
   if(!address?.contains(e.target)&&e.target.closest?.('input,textarea,select,[contenteditable=true],.inspector'))return
   e.preventDefault();e.stopPropagation()
   if(!e.repeat)openPanel(e,'recent')
   return
  }
  if(!e.shiftKey&&!e.metaKey&&((e.ctrlKey&&!e.altKey&&e.key.toLowerCase()==='l')||
    (e.altKey&&!e.ctrlKey&&e.key.toLowerCase()==='d'))){
   e.preventDefault();e.stopPropagation()
   if(!e.repeat)edit(panel==='edit'?text:location)
  }
 }
 function go(node){
  close()
  if(node?.file)choose(node.file)
  else if(node?.children)enterFolder(node)
  else clearFilters()
 }
 function submit(){
  const node=choices[cursor]||(panel==='edit'?result?.target:choices[0])
  if(node)return go(node)
  warning=result?.error||''
  field?.focus()
 }
 function move(next){
  if(!choices.length)return
  cursor=(next+choices.length)%choices.length
  const y=cursor*rowHeight
  if(y<menu.scrollTop||y+rowHeight>menu.scrollTop+menu.clientHeight){
   menu.scrollTo(0,y<menu.scrollTop?y:y+rowHeight-menu.clientHeight)
   scroll=menu.scrollTop
  }
 }
 function fill(node){
  if(!node)return
  text=fullPath(node)
  if(node.children&&!text.endsWith('\\'))text+='\\'
  cursor=-1;warning='';scroll=0;menu?.scrollTo(0,0)
  tick().then(()=>{
   field?.focus();field?.setSelectionRange(text.length,text.length)
   if(field)field.scrollLeft=field.scrollWidth
  })
 }
 function keyboard(e){
  if(!panel||e.isComposing||e.keyCode===229)return
  const picking=e.target===menu||e.target===filterBox
  if(e.key==='Escape')close(true)
  else if(e.key==='ArrowDown')move(cursor+1)
  else if(e.key==='ArrowUp')move(cursor<0?choices.length-1:cursor-1)
  else if(picking&&['PageUp','PageDown'].includes(e.key)){
   const step=Math.max(1,Math.floor(menu.clientHeight/rowHeight))
   move(e.key==='PageUp'?Math.max(0,cursor-step):Math.min(choices.length-1,cursor+step))
  }
  else if(picking&&(e.target===menu||!query)&&['Home','End'].includes(e.key))move(e.key==='Home'?0:choices.length-1)
  else if(e.key==='Enter'&&(e.target===field||picking))submit()
  else if(e.key==='Tab'&&e.target===field&&!e.shiftKey&&choices.length&&!(cursor<0&&result.target?.file))fill(choices[cursor]||choices[0])
  else return
  e.preventDefault();e.stopPropagation()
 }
 async function copy(){
  if(panel)close(true)
  try{await navigator.clipboard.writeText(location);notify('已复制完整路径')}
  catch{edit();notify('路径已选中，按 Ctrl+C 复制')}
 }
</script>

<svelte:window onkeydowncapture={shortcuts} onpointerdowncapture={outside} onfocusin={outside} onblur={()=>close()}/>
<div class="row scopeBar" class:writing={panel==='edit'}>
 <slot/>
 <button class="quiet up" title="上一级目录" aria-keyshortcuts="Alt+ArrowUp" disabled={!currentDir?.parent} onclick={()=>enterFolder(currentDir.parent)}><Icon name="ArrowUp" size={16}/></button>
 <div class="address" role="group" aria-label="项目地址栏" class:editing={panel==='edit'} bind:this={address} bind:clientWidth={width} onkeydown={keyboard}>
  <button class="quiet source" title="切换项目来源" aria-expanded={panel==='roots'} aria-haspopup="listbox" onclick={e=>openPanel(e,'roots')}>
   <Icon name={currentDir?'FolderOpen':mode==='group'?'Layers':mode==='pin'?'Pin':mode==='ref'?'Link2':'Files'} size={16}/>
   {#if width>178}<Icon name="ChevronDown" size={11}/>{/if}
  </button>
  {#if panel==='edit'}
   <input type="text" bind:this={field} value={text} aria-label="项目路径" role="combobox" aria-expanded="true" aria-controls="path-options"
    aria-autocomplete="list" aria-activedescendant={cursor<0?undefined:'path-option-'+cursor} aria-invalid={!!warning}
    autocomplete="off" spellcheck="false" placeholder="输入项目目录或文件路径"
    oninput={e=>{text=e.currentTarget.value;top()}}/>
   <button class="quiet" title="转到路径" onclick={submit}><Icon name="ArrowRight" size={16}/></button>
   <button class="quiet" title="取消编辑路径" onclick={()=>close(true)}><Icon name="X" size={15}/></button>
  {:else}
   <nav class="row scopeChip trail" aria-label="当前位置" bind:clientWidth={trailWidth}>
    {#each segments as node}
     {#if !node}
      <button class="quiet levels" title="显示上级路径" aria-haspopup="listbox" aria-expanded={panel==='levels'} onclick={e=>openPanel(e,'levels')}><Icon name="MoreHorizontal" size={16}/></button>
     {:else}
      <button class="quiet segment" class:short={node!==currentDir&&node.name.length<=4} class:dropTarget={dropKey===node.key} data-dir={node.key} aria-current={node===currentDir?'location':undefined}
       title={fullPath(node)} onclick={()=>go(node)}><span class="ellipsis">{node.name}</span></button>
      {#if node!==currentDir||trailWidth>164&&node.children[0]?.children}
       <button class="quiet chevron" title={'浏览「'+node.name+'」的子目录'} aria-haspopup="listbox" aria-expanded={panel==='children'&&branch===node.key}
        onclick={e=>openPanel(e,'children',node.key)}><Icon name="ChevronRight" size={13}/></button>
      {/if}
     {/if}
    {:else}
     <button class="quiet segment" title={section} aria-current="location" onclick={()=>edit('')}><span class="ellipsis">{section}</span></button>
    {/each}
    <button class="quiet blank" title="编辑路径  Ctrl + L 或 Alt + D" aria-label="编辑路径" aria-keyshortcuts="Control+l Alt+d" bind:this={editButton} onclick={()=>edit()}>
     <kbd aria-hidden="true">Ctrl L</kbd>
    </button>
   </nav>
   {#if inlineRecent}
    <button class="quiet" title="最近目录  F4 或 Alt + ↓" aria-label="最近目录" aria-keyshortcuts="F4 Alt+ArrowDown" aria-haspopup="listbox" aria-expanded={panel==='recent'} onclick={e=>openPanel(e,'recent')}><Icon name="History" size={15}/></button>
   {/if}
   {#if inlineCopy}<button class="quiet copy" title="复制完整路径" onclick={copy}><Icon name="Copy" size={15}/></button>{/if}
   {#if mode&&!currentDir}<button class="quiet" title="取消分类筛选" onclick={()=>go(null)}><Icon name="X" size={14}/></button>{/if}
  {/if}
  {#if panel}
   <div class="pathPopup">
    {#if warning}<div role="alert" class="warn">{warning}</div>{/if}
    <div class="caption">
     <span>{heading}</span>
     {#if panel==='edit'&&choices.length}<small>↑ ↓ 选择　Tab 补全</small>{/if}
     {#if panel==='recent'&&visits.length}
      <button class="quiet minor" onclick={()=>{visits=[];close(true)}}>清空目录记录</button>
     {:else if panel==='roots'&&!inlineRecent}
      <button class="quiet minor" title="最近目录  F4 或 Alt + ↓" onclick={e=>openPanel(e,'recent')}><Icon name="History" size={14}/>最近目录</button>
     {:else if canFilter}<small>{choices.length} / {siblings.length}</small>{/if}
    </div>
    {#if canFilter}
     <input class="childQuery" type="text" role="combobox" aria-label="筛选子目录" placeholder="输入名称筛选子目录"
      aria-autocomplete="list" aria-expanded="true" aria-controls="path-options" aria-activedescendant={cursor<0?undefined:'path-option-'+cursor}
      bind:this={filterBox} value={query} autocomplete="off" spellcheck="false" oninput={e=>{query=e.currentTarget.value;top()}}/>
    {/if}
    <div class="pathOptions" role="listbox" aria-label={heading} tabindex="-1" bind:this={menu} id="path-options" onscroll={e=>{if(menu===e.currentTarget)scroll=menu.scrollTop}}
     aria-activedescendant={cursor<0?undefined:'path-option-'+cursor}>
     <div style:padding-top={first*rowHeight+'px'} style:padding-bottom={Math.max(0,choices.length-first-20)*rowHeight+'px'}>
     {#each choices.slice(first,first+20) as item,k}
      {@const i=k+first}
      <button role="option" tabindex="-1" id={'path-option-'+i} aria-selected={cursor===i} aria-setsize={choices.length} aria-posinset={i+1}
       style:height={rowHeight+'px'} class="quiet pathOption"
       class:here={trail.includes(item)} title={fullPath(item)} onmousedown={e=>e.preventDefault()} onclick={()=>go(item)}>
       <Icon name={item.file?'File':'Folder'} size={16}/>
       <span class="optionText">
        <span class="ellipsis">{item.name}</span>
        {#if detailed}<small class="ellipsis"><bdi dir="ltr">{fullPath(item)}</bdi></small>{/if}
       </span>
       {#if item===currentDir}<Icon name="Check" size={15}/>{/if}
      </button>
     {:else}
      {#if !warning}<small>{panel==='recent'?'还没有访问过其他目录':panel==='children'?(query?'没有匹配的子目录':'没有下级目录'):panel==='edit'&&text?'没有匹配的路径':'项目尚未关联本地来源'}</small>{/if}
     {/each}
     </div>
    </div>
    {#if panel==='roots'&&mode}
     <div class="rootActions">
      <button class="quiet" onclick={()=>go(null)}><Icon name="Files" size={15}/>返回全部资料</button>
      {#if currentDir&&!inlineCopy}<button class="quiet" title="复制完整路径" onclick={copy}><Icon name="Copy" size={15}/>复制完整路径</button>{/if}
     </div>
    {/if}
   </div>
  {/if}
 </div>
 <slot name="actions"/>
</div>
<style>
 .scopeBar{flex:none;position:relative;gap:6px;padding:12px 16px 0}
 .scopeBar button.quiet{height:28px;padding:0 4px;min-width:28px;gap:3px;font-size:13px;border-radius:calc(var(--radius) - 3px);color:var(--muted)}
 .scopeBar button.quiet:enabled:hover,.scopeBar button[aria-expanded=true]{color:var(--accent);background:var(--sel)}
 .scopeBar button:focus-visible,.scopeBar :global(.browseNav button:focus-visible){outline:2px solid var(--accent);outline-offset:-2px;background:var(--sel);color:var(--accent)}
 .address{position:relative;display:flex;align-items:center;flex:1;min-width:0;gap:1px;padding:2px 3px;min-height:34px;border:1px solid var(--line);border-radius:var(--radius);background:var(--sheen),var(--field);box-shadow:var(--lift)}
 .address.editing{border-color:var(--accent);box-shadow:0 0 0 3px var(--ring)}
 .address .source :global(svg:first-child){color:var(--accent)}
 .address>input[type=text]{flex:1;min-width:0;box-shadow:none!important;border:none!important;background:none;font-size:13px;height:26px;padding:0 3px}
 .trail{flex:1;gap:0;min-width:0}
 .trail button.quiet.segment{flex:0 2 auto;min-width:24px;max-width:160px;padding-inline:5px}
 .trail button.quiet.segment.short{flex-shrink:0}
 .trail button.quiet.segment[aria-current]{flex-shrink:1;max-width:340px;font-weight:600;color:var(--ink)}
 .trail button.quiet.segment.dropTarget{color:var(--accent);box-shadow:inset 0 0 0 2px var(--accent);background:var(--sel)}
 .trail button.quiet.chevron{padding:0;width:24px;min-width:24px}
 .trail .chevron[aria-expanded=true] :global(svg){transform:rotate(90deg)}
 .trail button.quiet.blank{flex:1;min-width:24px;cursor:text;padding-inline:0;container-type:inline-size}
 .scopeBar .trail .blank:enabled:hover{background:none}
 .blank kbd{display:none}
 @container(min-width:88px){
  .blank:is(:hover,:focus-visible) kbd{display:block;margin-right:8px;padding:1px 5px;background:var(--well);border:0;color:var(--muted);font-size:11px}
 }
 .pathPopup{position:absolute;z-index:9;inset:calc(100% + 5px) auto auto 0;width:min(450px,100%);padding:5px;border:1px solid var(--edge);border-radius:var(--group);background:var(--sheen),var(--sheet);box-shadow:var(--lift),0 12px 34px var(--shadow);backdrop-filter:blur(32px)}
 .pathPopup .caption{margin:0;padding:3px 4px 5px 9px;gap:6px;min-height:32px}
 .pathPopup .warn{font-size:13px;padding:5px 9px}
 .pathOptions{max-height:min(314px,40vh);overflow:auto;overscroll-behavior:contain;overflow-anchor:none;outline:none}
 .pathOptions:focus-visible:not(:has([aria-selected=true])){outline:2px solid var(--accent);outline-offset:-2px;border-radius:var(--radius)}
 .pathOptions>div>small{display:block;padding:7px 9px}
 .pathPopup button.quiet{width:100%;height:auto;min-height:32px;gap:9px;padding:5px 9px;color:var(--ink);text-align:left;justify-content:flex-start}
 .pathPopup .caption button.minor{width:auto;min-height:28px;color:var(--accent);padding:2px 6px;font-size:12px;gap:4px}
 .pathPopup .childQuery[type=text]{display:block;width:calc(100% - 8px);height:32px;margin:1px 4px 8px;padding:0 8px;background:var(--well);font-size:13px}
 .pathPopup .childQuery[type=text]:focus{outline:2px solid var(--accent);outline-offset:-2px}
 .pathPopup .pathOption.here :global(svg){color:var(--accent)}
 .pathPopup button.pathOption[aria-selected=true]{color:var(--accent);background:var(--sel);box-shadow:inset 3px 0 var(--accent)}
 @media(forced-colors:active){.pathPopup button.pathOption[aria-selected=true]{outline:2px solid Highlight;outline-offset:-2px}}
 .optionText{display:flex;flex-direction:column;min-width:0;flex:1}
 .optionText small{direction:rtl;text-align:left;font-weight:400}
 .rootActions{display:flex;flex-wrap:wrap;border-top:1px solid var(--line);padding-top:4px;margin-top:4px}
 .rootActions button.quiet{flex:1;color:var(--accent);font-size:12px;gap:6px}
 @container(max-width:475px){
  .scopeBar{gap:2px;padding:9px 8px 0}
  .scopeBar.writing>:global(:not(.address)){display:none}
  .address{position:static}
  .pathPopup{inset-inline:7px;width:auto}
  .scopeBar button.quiet{font-size:12px}
  .scopeBar .trail .segment{padding:0 2px}
 }
</style>
