<script>
 import {palettes} from './themes'
 import Icon from './Icon.svelte'
 export let draft
 function appearance(x){draft.mode=x;draft.dark=x==='深色'}
 $: mode=draft.mode||(draft.dark?'深色':'浅色')
</script>
<div class="mode">
 {#each ['浅色','深色','跟随系统'] as m,i}
 <button class:pick={mode===m} onclick={()=>appearance(m)} aria-pressed={mode===m}>
 <span class="mini" class:night={i===1} class:auto={i===2}>
 <span class="mock"><span class="mockrail"><i></i><i></i><i></i></span><span class="mockmain"><i></i><i></i><i></i></span></span>
 </span>
 <span>{m}</span></button>
 {/each}
</div>
<div class="row"><b>主题色</b><div class="grow"></div><small>{palettes[draft.tint||0][0]}</small></div>
<div class="swatches">
 {#each palettes as color,i}
 <button title={color[0]} aria-label={color[0]} aria-pressed={i===(draft.tint||0)} class:pick={i===(draft.tint||0)} onclick={()=>draft.tint=i} style={'--deep:'+color[1]+';--shine:'+color[3]}>
 {#if i===(draft.tint||0)}<Icon name="Check" size={17}/>{/if}
 </button>{/each}
</div>
<div class="switches">
 {#each [['compact','紧凑列表'],['noCover','隐藏封面'],['noRecent','隐藏最近工作'],['reduce','减少动画'],['opaque','减少透明度']] as [k,s]}
 <label class="check"><input type="checkbox" checked={!!draft[k]} onchange={e=>draft={...draft,[k]:e.target.checked}}/>{s}</label>
 {/each}
</div>
<style>
.mode,.swatches{display:flex;justify-content:space-between;gap:16px}
.mode button{flex:1;flex-direction:column;height:auto;border:0;padding:0;background:none;font-size:13px;box-shadow:none}
.mini{height:78px;display:flex;width:100%;align-items:flex-end;justify-content:center;border-radius:12px;overflow:hidden;background:linear-gradient(125deg,var(--hue),var(--light));padding-top:10px;--window:#fbfcfe;--side:#e6eaf0;--line:#d3dbe2;box-shadow:inset 0 1px 3px #0001}
.mini.night{background:linear-gradient(125deg,#1d2d41,var(--solid));--window:#24282e;--side:#373e48;--line:#495364}
.mini.auto{background:linear-gradient(125deg,var(--hue),var(--light) 49.8%,var(--solid) 50%,#1d2d41);--window:linear-gradient(125deg,#fbfcfe 48%,#24282e 48.4%);--line:color-mix(in srgb,var(--hue) 25%,#9da9bc)}
.mock{width:83%;height:92%;border-radius:8px 8px 0 0;box-shadow:0 2px 12px #00112f30;display:flex;background:var(--window);overflow:hidden}
.mockrail,.mockmain{padding:10px 6px;width:33%;background:var(--side);display:flex;flex-direction:column;gap:6px}.mockmain{flex:1;background:none}
.mock i{height:5px;width:100%;background:var(--line)}.mockrail i:first-child{background:var(--solid)}.mockmain i:first-child{width:55%}.mockmain i:nth-child(2){height:14px;background:var(--hue);opacity:.67}
.pick .mini{outline:2px solid var(--accent);outline-offset:2px}.pick{font-weight:600;color:var(--accent)}
.swatches{padding:0 4px 6px}.swatches button{background:linear-gradient(150deg,var(--shine),var(--deep))!important;border:none;padding:0;height:32px;width:32px;border-radius:50%;color:#fff;box-shadow:inset 0 1px 2px #fff8,inset 0 -1px 3px #0002,0 2px 3px #0001}
.swatches button:hover{transform:translateY(-2px)}.swatches .pick{outline:2px solid var(--accent);outline-offset:3px}
.switches{display:grid;grid-template-columns:repeat(3,1fr);gap:14px 16px;padding:4px 0 7px}.switches .check{font-size:13px}.switches input{appearance:none;width:31px;height:19px;background:var(--rule);border:none;border-radius:18px;position:relative;padding:0}.switches input:checked{background:var(--accent)}
.switches input:before{content:"";display:block;position:absolute;background:white;width:15px;height:15px;border-radius:50%;top:2px;left:2px;box-shadow:0 1px 4px #0002;transition:transform .2s}.switches input:checked:before{transform:translateX(12px)}
</style>
