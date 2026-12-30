<script>
 import {onMount,tick} from 'svelte'
 import {fmt} from './lib'
 import {buildSearch,searchRows,categories,resultDetail} from './search.mjs'
 import {slide} from './slide.mjs'
 import Icon from './Icon.svelte'
 import FileIcon from './FileIcon.svelte'
 export let projects,files,versions,pid,query,open,initialCategory=0
 let scope=pid,arch=!!projects.find(p=>p.id===pid)?.archived,from='',to='',tag='',snap=false,category=initialCategory
 let input,list,selected=0
 const pageSize=60
 const icons=['Folder','File','Network','History','Boxes']
 $: rows=buildSearch(projects,files,versions,scope)
 $: results=searchRows(rows,{scope,arch,from,to,tag,snap,category,query})
 $: resetPosition(results)
 $: offset=Math.floor(selected/pageSize)*pageSize
 // Highlight literal matches without injecting markup from file names.
 $: words=query.toLowerCase().trim().split(/\s+/).filter(Boolean)
 function highlight(name,words){
  const lower=name.toLowerCase()
  let start=-1,length=0
  for(const word of words){
   const i=lower.indexOf(word)
   if(i>=0&&(start<0||i<start||i===start&&word.length>length)){start=i;length=word.length}
  }
  return start<0?[name]:[name.slice(0,start),name.slice(start,start+length),name.slice(start+length)]
 }
 function resetPosition(){
  selected=0
  if(list)list.scrollTop=0
 }
 onMount(()=>{input.focus();input.select()})
 function reset(){
  scope='';arch=false;from=to=tag='';snap=false;category=0
  input.focus()
 }
 async function move(i){
  if(!results.length)return
  selected=(i+results.length)%results.length
  await tick()
  list?.querySelector('.spotChoice')?.scrollIntoView({block:'nearest'})
 }
 function key(e){
  if(e.isComposing||e.keyCode===229||!results.length)return
  if(e.key==='Enter')open(results[selected])
  else if(e.key==='ArrowDown')move(selected+1)
  else if(e.key==='ArrowUp')move(selected-1)
  else if(e.key==='PageDown')move(Math.min(results.length-1,offset+pageSize))
  else if(e.key==='PageUp')move(Math.max(0,offset-pageSize))
  else return
  e.preventDefault()
 }
 function changeScope(e){
  scope=e.currentTarget.value
  if(projects.find(p=>p.id===scope)?.archived)arch=true
 }
</script>
<div class="row queryRow">
 <Icon name="Search"/>
 <input class="grow" bind:this={input} value={query} oninput={e=>{if(!e.isComposing)query=e.currentTarget.value}} oncompositionend={e=>query=e.currentTarget.value} onkeydown={key} aria-label="搜索关键词" placeholder="搜索项目、文件、画布节点、事件或版本"/>
 {#if query}<button class="quiet" title="清空关键词" onclick={()=>{query='';input.focus()}}><Icon name="X" size={15}/></button>{/if}
 <select value={scope} onchange={changeScope} aria-label="搜索范围"><option value="">全部项目</option>
 {#each projects.filter(a=>!a.removed) as a}<option value={a.id}>{a.archived?'已归档 · ':''}{a.name}</option>{/each}</select>
</div>
<div class="stack options">
 <div class="row">
  <div class="switch searchTypes" role="group" aria-label="结果类型" use:slide style={'--count:6;--segment:'+category}>
   {#each categories as t,i}<button class:active={category===i} aria-pressed={category===i} onclick={()=>category=i}>{t}</button>{/each}
  </div>
  <div class="grow"></div>
  <label class="check"><input type="checkbox" bind:checked={snap}/>有快照</label>
  <label class="check"><input type="checkbox" bind:checked={arch} onchange={e=>{if(!e.currentTarget.checked&&projects.find(p=>p.id===scope)?.archived)scope=''}}/>含归档</label>
 </div>
 <div class="row criteria">
  <input type="date" bind:value={from} aria-label="开始日期"/><small>至</small><input type="date" bind:value={to} aria-label="结束日期"/>
  <input class="grow" placeholder="标签" aria-label="标签" value={tag} oninput={e=>{if(!e.isComposing)tag=e.currentTarget.value}} oncompositionend={e=>tag=e.currentTarget.value}/>
  <button class="quiet" onclick={reset} disabled={!scope&&!arch&&!from&&!to&&!tag&&!snap&&!category}>重置筛选</button>
 </div>
</div>
<div bind:this={list} class="matches">
 {#each results.slice(offset,offset+pageSize) as r,i}
  {@const detail=r.hit||resultDetail(r,scope)}
  <button class="quiet line" class:spotChoice={selected===offset+i} onclick={()=>open(r)} title={[r.name,r.project,r.hit,r.extra].filter(Boolean).join(' · ')} >
   {#if r.view===1}<FileIcon name={r.name}/>{:else}<Icon name={icons[r.view]}/>{/if}
   <span class="grow"><span class="ellipsis name">{@render marked(r.name,words)}</span>
    {#if r.archived||detail}<small class="ellipsis">
     {r.archived?(detail?'已归档 · ':'已归档'):''}{r.hit&&r.pid!==scope?r.project+' / ':''}{@render marked(detail,words)}{r.hitCount>1?' 等 '+r.hitCount+' 份':''}
    </small>{/if}
   </span>
   <small>{r.view===2&&r.id?'节点':categories[r.view+1]}</small>
   <small class="date">{typeof r.time==='number'?fmt(r.time):r.time||''}</small>
  </button>
 {:else}
  <div class="empty">{from&&to&&from>to?'开始日期不能晚于结束日期。':category===3&&(from||to||snap)?'画布没有日期或快照记录，请重置筛选。':'没有匹配结果，试试减少关键词或扩大范围。'}</div>
 {/each}
</div>
<div class="row summaryRow">
 <small role="status">{results.length>pageSize?offset+1+'–'+Math.min(offset+pageSize,results.length)+' / '+results.length+' 条':results.length+' 条结果'}</small>
 {#if results.length>pageSize}
  <button class="quiet" title="上一页" disabled={!offset} onclick={()=>move(offset-pageSize)}><Icon name="ChevronLeft"/></button>
  <button class="quiet" title="下一页" disabled={offset+pageSize>=results.length} onclick={()=>move(offset+pageSize)}><Icon name="ChevronRight"/></button>
 {/if}
 <div class="grow"></div><small>↑ ↓ 选择　 Enter 打开　 Esc 关闭</small>
</div>
{#snippet marked(text,words)}
 {#each highlight(text,words) as part,j}{#if j===1}<mark>{part}</mark>{:else}{part}{/if}{/each}
{/snippet}
<style>
 .queryRow select{max-width:30%}
 .options{gap:10px}
 .options>.row{gap:15px}
 .options .criteria{gap:10px}
 .criteria input[type=date]{width:154px}
 .options .searchTypes{width:390px}
 .searchTypes>button{flex:1;padding:0}
 .matches .line{height:54px;padding:3px 12px;gap:14px}
 .matches span,.matches small{display:block}
 .matches .line .grow small.ellipsis{max-width:100%}
 .matches mark{color:var(--accent);font-weight:650;background:color-mix(in srgb,var(--accent) 11%,transparent);border-radius:3px}
 .matches .date{width:82px;text-align:right;font-variant-numeric:tabular-nums}
 .matches .spotChoice{box-shadow:inset 3px 0 var(--accent)}
 .summaryRow{height:28px;border-top:1px solid var(--line);padding-top:10px}
 .summaryRow button{width:26px;height:26px}
 @media(max-height:690px){
  .options{gap:6px}
  .matches .line{height:48px}
 }
</style>
