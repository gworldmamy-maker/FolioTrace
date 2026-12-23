<script>
 import Icon from './Icon.svelte'
 export let line=false,decor={},apply,close,size=null,left=false
 function setDimension(el,key){
  const value=el.value?Math.round(Math.min(+el.max,Math.max(+el.min,el.valueAsNumber))):undefined
  el.value=value??''
  if(value!==decor[key])apply({[key]:value},true)
 }
 const colors=['#2563eb','#0891b2','#0f9281','#458336','#cc7b18','#d74949','#c34487','#7957ce','#374151','#e1ebff','#d6f4e9','#ffebc9','#ffdfe8','#ffffff']
 const shapes=[['round','圆角矩形',8],['rect','矩形',1],['pill','胶囊',12],['diamond','菱形',0],['oval','椭圆',0]]
 const patterns=[['solid','实线','none'],['dash','虚线','9 5'],['dot','点线','1 5'],['dashdot','点划线','10 4 1 4']]
</script>
<div class="stylePanel" class:left role="group" aria-label={line?'连线样式':'节点样式'} onpointerdown={e=>e.stopPropagation()} oncontextmenu={e=>e.stopPropagation()} onwheel={e=>e.stopPropagation()}>
 <div class="row"><strong class="grow">{line?'连线样式':'节点样式'}</strong>
 <button class="quiet" onclick={()=>apply(line?{color:'',pattern:''}:{color:'',shape:''})}>恢复默认</button>
 <button class="quiet" title="关闭样式" onclick={close}><Icon name="X" size={15}/></button></div>
 <div class="choices">
 {#if line}
 {#each patterns as [id,name,d]}
 <button title={name} aria-label={name} aria-pressed={decor.pattern===id} onclick={()=>apply({pattern:id})}><svg width="38" height="22"><path d="M2 11H36" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-dasharray={d}/></svg></button>
 {/each}
 {:else}
 {#each shapes as [id,name,r]}
 <button title={name} aria-label={name} aria-pressed={decor.shape===id} onclick={()=>apply({shape:id})}>
 <svg width="34" height="24" fill="none" stroke="currentColor" stroke-width="1.6">
 {#if id==='diamond'}<path d="M17 2L32 12L17 22L2 12Z"/>{:else if id==='oval'}<ellipse cx="17" cy="12" rx="15" ry="9"/>{:else}<rect x="2" y="3" width="30" height="18" rx={r}/>{/if}
 </svg></button>
 {/each}
 {/if}
 </div>
 {#if !line}
 <div class="row dimensions">
 {#each [['width','宽',64,1600,size?.w],['height','高',32,1000,size?.h]] as [key,label,min,max,current]}
 <label>{label}<input type="number" aria-label={'节点'+label+'度'} {min} {max} placeholder={current||'自动'} value={decor[key]??''} onchange={e=>setDimension(e.currentTarget,key)} onkeydown={e=>{if(e.key==='Enter')e.currentTarget.blur()}}/></label>
 {/each}
 <button class="quiet" title="恢复自动大小" onclick={()=>apply({width:undefined,height:undefined})}>自动大小</button>
 </div>
 {/if}
 <div class="row"><small class="grow">{line?'线条颜色':'填充颜色'}</small><small>{decor.color?.toUpperCase()||'自动'}</small></div>
 <div class="colors">
 {#each colors as color}<button title={color} aria-label={color} aria-pressed={decor.color===color} style:background={color} onclick={()=>apply({color})}></button>{/each}
 <label title="自定义颜色"><input aria-label="自定义颜色" type="color" value={decor.color||'#2563eb'} onchange={e=>apply({color:e.currentTarget.value})}/></label>
 <button class="reset" title="自动颜色" onclick={()=>apply({color:''})}><Icon name="RefreshCw" size={13}/></button>
 </div>
</div>
<style>
 .stylePanel{position:absolute;z-index:6;top:14px;right:14px;display:grid;grid-template-columns:minmax(0,1fr);gap:11px;background:var(--panel);width:288px;max-width:calc(100% - 16px);padding:14px;max-height:calc(100% - 96px);overflow:auto;cursor:default;border:1px solid var(--rule);border-radius:16px;box-shadow:0 10px 35px #0d21351c}
 .stylePanel.left{right:auto;left:14px}
 .stylePanel .row{min-width:0;gap:6px}
 .stylePanel .row button{min-width:0;width:auto;font-size:12px;padding:0 5px;height:24px}
 .dimensions label{display:flex;flex:1;align-items:center;gap:5px;font-size:12px;color:var(--muted);min-width:0}
 .dimensions input{width:100%;height:28px;min-width:0;padding:0 4px 0 7px;font-size:13px;font-variant-numeric:tabular-nums}
 .choices{display:flex;gap:4px}.choices button{flex:1;min-width:0;height:34px;padding:0;background:var(--bg);border:1px solid var(--rule)}
 .choices button[aria-pressed=true],.choices button:hover{color:var(--accent);background:var(--sel);border-color:var(--accent)}
 .colors{display:grid;grid-template-columns:repeat(8,1fr);justify-items:center;gap:8px 3px}
 .colors button,.colors label{min-width:0;min-height:0;display:grid;place-items:center;width:23px;height:23px;border:1px solid #80808042;border-radius:50%;padding:0;cursor:pointer;overflow:hidden}
 .colors button:is(:hover,[aria-pressed=true]),.colors label:focus-within{outline:2px solid var(--accent);outline-offset:2px}
 .colors label{position:relative;background:conic-gradient(#ed4f73,#f3ce41,#5fcf98,#5e9ffa,#aa73fb,#ed4f73)}
 .colors input{box-sizing:border-box;position:absolute;inset:0;opacity:0;cursor:pointer;width:100%;height:100%;padding:0;min-width:0}
</style>
