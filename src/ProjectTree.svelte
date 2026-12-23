<script>
 import Icon from './Icon.svelte'
 export let cats,projects,pid,cat,home,go,addCat,editCat,moveCat,fold,foldAll,projectMenu,categoryMenu,projectKey,expandRail
 let dragging=null,over=null,origin=null
 function begin(e,id){if(e.button===0)origin={id,x:e.clientX,y:e.clientY}}
 function track(e){
 if(!origin||dragging)return
 if(Math.hypot(e.clientX-origin.x,e.clientY-origin.y)>=7)dragging=origin.id
 }
 $: roots=build(cats,projects)
 $: canCollapse=cats.some(c=>!c.folded&&(cats.some(x=>x.parent===c.id)||projects.some(x=>x.cat===c.id&&!x.archived&&!x.removed)))
 function build(cats,projects){
  const groups=new Map(cats.map(c=>[c.id,{...c,children:[],items:[],count:0}]))
  const roots=[]
  for(const c of groups.values())(groups.get(c.parent)?.children||roots).push(c)
  for(const p of projects)if(!p.removed&&!p.archived)groups.get(p.cat)?.items.push(p)
  for(const c of [...groups.values()].reverse()){
   c.items.sort((a,b)=>Number(!!b.pin)-Number(!!a.pin)||(a.created||0)-(b.created||0))
   c.count+=c.items.length
   if(groups.has(c.parent))groups.get(c.parent).count+=c.count
  }
  return roots
 }
 function end(){dragging=null;over=null;origin=null}
 function drop(parent){
  if(dragging&&dragging!==parent)moveCat(dragging,parent)
  end()
 }
 function catKey(e,c){
  if(e.isComposing)return
  if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();fold(c.id,e.key==='ArrowLeft')}
  if(e.key==='F2'){e.preventDefault();editCat(c)}
 }
</script>
<svelte:window onpointermove={track} onpointerup={end} onpointercancel={end} onblur={end}/>
<button class="openTree quiet" title="展开项目分类" onclick={expandRail}><Icon name="Folder" size={18}/></button>
<div class="caption treeTitle" onpointerup={()=>drop('')}>
 项目分类<div class="grow"></div>
 {#if roots.length}<button title={canCollapse?'全部收起':'全部展开'} class="quiet" onclick={()=>foldAll(canCollapse)}><Icon name={canCollapse?'ChevronsDownUp':'ChevronsUpDown'} size={15}/></button>{/if}
 <button class="quiet" title="新建分类" onclick={()=>addCat()}><Icon name="Plus" size={16}/></button>
</div>
<nav class="projectTree" aria-label="项目分类">
 {#each roots as c (c.id)}{@render branch(c)}{/each}
</nav>
{#snippet branch(c)}
 {@const full=c.children.length>0||c.items.length>0}
 <div class="catRow" class:filtering={!pid&&cat===c.id} class:target={over===c.id} style={'--indent:'+Math.min(54,c.level*14)+'px'}
 onpointerenter={()=>{if(dragging&&dragging!==c.id)over=c.id}} onpointerleave={()=>over=null}
 onpointerup={()=>drop(c.id)} oncontextmenu={e=>categoryMenu(e,c)}>
 <button class="twisty quiet" title={(c.folded?'展开':'收起')+' '+c.name} aria-expanded={full?!c.folded:undefined} class:unfolded={full&&!c.folded} disabled={!full} onclick={()=>fold(c.id,!c.folded)}><Icon name="ChevronRight" size={13}/></button>
 <button class="catName quiet" title={c.name} onpointerdown={e=>begin(e,c.id)} onkeydown={e=>catKey(e,c)} onclick={()=>home('全部项目',c.id)}>
 <Icon name={full&&!c.folded?'FolderOpen':'Folder'} color={c.color} size={16}/><em>{c.name}</em>
 </button>
 <small title="含子分类的项目数量">{c.count}</small>
 <button class="quiet treeMore" title={'管理分类 · '+c.name} aria-haspopup="menu" onclick={e=>categoryMenu(e,c)}><Icon name="MoreHorizontal" size={15}/></button>
 </div>
 {#if full&&!c.folded}
 <div class="branches">
 {#each c.children as child (child.id)}{@render branch(child)}{/each}
 {#each c.items as item (item.id)}
 <div class="projectLeaf" style={'--indent:'+Math.min(54,c.level*14)+'px'} class:currentLeaf={pid===item.id} oncontextmenu={e=>projectMenu(e,item)}>
 <button class="quiet leafTitle" title={item.name} aria-current={pid===item.id?'page':undefined} onclick={()=>go(item.id)} onkeydown={e=>projectKey(e,item)}><em>{item.name}</em>{#if item.pin}<Icon name="Pin" size={12}/>{/if}</button>
 <button class="quiet treeMore" title={'项目操作 · '+item.name} aria-haspopup="menu" onclick={e=>projectMenu(e,item)}><Icon name="MoreHorizontal" size={15}/></button>
 </div>
 {/each}
 </div>
 {/if}
{/snippet}
<style>
 .projectTree{min-height:0;overflow:auto;scrollbar-gutter:stable;flex:0 1 auto;margin-right:-8px;padding:2px 0 8px}
 .treeTitle{gap:1px;flex-shrink:0}.treeTitle button{width:25px;height:26px;color:var(--muted)}
 .projectTree .catRow,.projectTree .projectLeaf{display:flex;align-items:center;position:relative;gap:0;margin:1px 0;height:35px;padding:0 4px 0 var(--indent);border-radius:9px;transition:background-color .15s}
 .projectTree .catRow:hover,.projectTree .projectLeaf:hover{background:var(--soft)}
 .projectTree .filtering,.projectTree .currentLeaf{background:color-mix(in srgb,var(--panel) 77%,transparent);color:var(--accent);font-weight:600;box-shadow:0 1px 4px #16233109}
 .projectTree .currentLeaf:after{content:"";position:absolute;left:calc(18px + var(--indent));width:3px;height:14px;border-radius:2px;background:var(--accent)}
 .projectTree .target{outline:1px solid var(--accent);outline-offset:-1px}
 .projectTree .projectLeaf{height:31px;color:var(--muted);font-size:13px;padding-left:calc(44px + var(--indent))}
 .projectTree .projectLeaf.currentLeaf{color:var(--accent)}
 .projectTree .quiet,.treeTitle button{padding:0!important;height:26px;border:0}
 .projectTree .catName,.projectTree .leafTitle{flex:1;align-items:center;justify-content:flex-start;gap:7px;height:100%;font-size:inherit;min-width:0;overflow:hidden}
 .projectTree .catName:hover,.projectTree .leafTitle:hover{background:none!important}
 .projectTree .catName em,.projectTree .leafTitle em{font-style:normal;text-align:left;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
 .projectTree .catRow small{margin-left:4px;font-size:11px}
 .projectTree .twisty{width:21px;color:var(--muted);transition:transform .2s var(--ease)}
 .twisty.unfolded{transform:rotate(90deg)}.twisty:disabled{visibility:hidden}
 .projectTree .treeMore{width:23px;flex-shrink:0;color:var(--muted);opacity:.7;margin-left:2px}
 .projectLeaf .treeMore{opacity:0}.projectTree .treeMore:focus-visible,.projectTree .treeMore:hover,.projectLeaf:hover .treeMore,.projectLeaf:focus-within .treeMore{opacity:1}
 .branches{animation:branchOpen .18s var(--ease)}@keyframes branchOpen{from{opacity:.2;transform:translateY(-3px)}}
 :global(.shell) .openTree{display:none}
 :global(.shell.collapsed:not(.expanded)) .projectTree{display:none}
 :global(.shell.collapsed:not(.expanded)) .openTree{display:flex}
 @media(max-width:1279px){
 :global(.shell:not(.expanded)) .projectTree{display:none}
 :global(.shell:not(.expanded)) .openTree{display:flex}
 }
</style>
