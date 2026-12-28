<script>
 import {call,base} from './lib'
 import Icon from './Icon.svelte'
 import {onMount} from 'svelte'
 export let p,roots,pf,directories,draft,close,move,refreshFolders
 let root=draft.root||roots.find(x=>x.folder)?.id||'',prefix=draft.prefix||'',query='',name='',creating=false,loading=false,review,err='',seq=0
 $: options=folders(root,directories,pf)
 $: results=options.filter(x=>!query||x.toLowerCase().includes(query.toLowerCase()))
 $: target=roots.find(x=>x.id===root)
 function folders(root,dirs,files){
 const names=new Set(['',...(dirs[root]||[])])
 for(const x of files)if(x.root===root&&x.rel.includes('\\'))names.add(x.rel.slice(0,x.rel.lastIndexOf('\\')))
 for(const dir of names){
 const i=dir.lastIndexOf('\\')
 if(i>0)names.add(dir.slice(0,i))
 }
 return [...names].sort(new Intl.Collator('zh-CN',{numeric:true}).compare)
 }
 function choose(id,path){
 seq++;root=id;prefix=path;review=null;err='';creating=false;name='';loading=false
 }
 async function preview(){
 const token=++seq
 loading=true;err=''
 try{
 const result=await call('planMove',p.id,draft.ids,root,prefix)
 if(token===seq)review=result
 }catch(e){if(token===seq)err=e.message}finally{if(token===seq)loading=false}
 }
 async function create(){
 loading=true;err=''
 try{
 const path=await call('makeFolder',p.id,root,prefix,name.trim())
 await refreshFolders();query='';choose(root,path)
 }catch(e){err=e.message}finally{loading=false}
 }
 onMount(()=>{if(draft.root)preview()})
</script>
{#if !root}
 <p>请先用项目顶部的「关联资料」添加目标目录，再移动原件。</p>
{:else if !review}
 <div class="row"><select aria-label="目标根目录" class="grow" disabled={loading} value={root} onchange={e=>{choose(e.target.value,'');query=''}}>{#each roots.filter(x=>x.folder) as r}<option value={r.id}>{r.p}</option>{/each}</select><input placeholder="搜索目标文件夹" bind:value={query}/></div>
 <div class="targets">
 {#each results.slice(0,300) as path}
 <button class="quiet" class:active={path===prefix} disabled={loading} onclick={()=>choose(root,path)} ondblclick={()=>{if(!loading)preview()}} title={path||target?.p}>
 <Icon name={path===prefix?'FolderOpen':'Folder'} size={17} color="var(--accent)"/><span class="ellipsis">{path||base(target?.p)||target?.p}</span>
 {#if !path}<small>根目录</small>{/if}</button>
 {:else}<p>未找到文件夹</p>{/each}
 {#if results.length>300}<small>已显示前 300 项，请搜索文件夹名。</small>{/if}
 </div>
 <small class="path">移至　{target?.p}{prefix?'\\'+prefix:''}</small>
 {#if creating}<div class="row"><input class="grow" placeholder="新文件夹名称" bind:value={name} onkeydown={e=>{if(e.key==='Enter'&&!e.repeat&&!e.isComposing&&e.keyCode!==229&&name.trim()&&!loading){e.preventDefault();create()}}}/><button disabled={!name.trim()||loading} onclick={create}>在磁盘创建</button><button onclick={()=>creating=false}>取消新建</button></div>{/if}
{:else}
 <b>移动 {review.entries.length} 份原件{#if review.blocked.length} · 跳过 {review.blocked.length} 份{/if}</b>
 <small>受影响的项目　{review.projects.join('、')||'无'}</small>
 <div class="items">{#each review.entries as a}<div class="path item"><small>{a.source}</small><div>→　{a.target}</div></div>{/each}
 {#each review.blocked as reason}<p class="warn">{reason}</p>{/each}</div>
 {#if review.entries.length}<small>磁盘路径会改变，项目引用将同步更新。其他软件中的链接可能需要手动更新。</small>{/if}
{/if}
{#if err}<div class="warn">{err}</div>{/if}
<footer>
 {#if !review&&root&&!creating}<button class="quiet" disabled={loading} onclick={()=>creating=true}><Icon name="FolderPlus"/>新建文件夹</button>{/if}
 <div class="grow"></div><button onclick={close}>取消</button>
 {#if review}<button onclick={()=>review=null}>重选位置</button>
 <button class="primary" disabled={!review.entries.length} onclick={()=>move(review.token)}>确认移动 {review.entries.length} 份</button>
 {:else if root}<button class="primary" disabled={loading||creating} onclick={preview}>{loading?'正在核对…':'核对位置 · '+draft.ids.length}</button>{/if}
</footer>
<style>
.targets,.items{max-height:38vh;overflow:auto}
.targets{padding:6px;background:var(--soft);border-radius:12px}
.targets button{width:100%;justify-content:flex-start}.targets small{margin-left:auto}
.item{padding:10px 0;border-bottom:1px solid var(--line);line-height:1.8}
select{max-width:64%}
</style>
