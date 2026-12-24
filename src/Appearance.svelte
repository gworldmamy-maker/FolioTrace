<script>
 import {slide} from './slide.mjs'
 import {palettes} from './themes'
 import Icon from './Icon.svelte'
 export let draft
 const materials=[['classic','经典'],['glass','液态玻璃'],['paper','纸感']]
 const modes=[['浅色','Sun'],['深色','Moon'],['跟随系统','PanelsTopLeft']]
 const switches=[
  ['内容显示',[['compact','紧凑列表'],['noCover','隐藏封面'],['noRecent','隐藏最近工作']]],
  ['辅助选项',[['reduce','减少动画'],['opaque','减少透明度']]]
 ]
 $: material=materials.some(([key])=>key===draft.material)?draft.material:'classic'
 $: mode=draft.mode||(draft.dark?'深色':'浅色')
 $: tint=palettes[draft.tint]?draft.tint:0
</script>
<div class="appearance">
 <b>界面风格</b>
 <div class="materials" role="group" aria-label="界面风格">
  {#each materials as [key,name]}
   <button class="quiet" class:pick={material===key} aria-pressed={material===key} onclick={()=>draft.material=key}>
    <span class="sample" class:sampleGlass={key==='glass'} class:samplePaper={key==='paper'} aria-hidden="true">
     <span class="mock">
      <span class="sidebar"><i></i><i></i><i></i></span>
      <span class="sampleWork"><i></i><i></i><i></i></span>
     </span>
    </span>
    <span class="sampleName">{name}{#if material===key}<span class="mark"><Icon name="Check" size={12}/></span>{/if}</span>
   </button>
  {/each}
 </div>
 <b>明暗模式</b>
 <div class="mode" use:slide role="group" aria-label="明暗模式" style:--segment={modes.findIndex(([key])=>key===mode)}>
  {#each modes as [name,icon]}
   <button class="quiet" class:pick={mode===name} aria-pressed={mode===name} onclick={()=>draft={...draft,mode:name,dark:name==='深色'}}>
    <Icon name={icon} size={15}/>{name}
   </button>
  {/each}
 </div>
 <b>主题色<small>{palettes[tint][0]}</small></b>
 <div class="swatches" role="group" aria-label="主题色">
  {#each palettes as color,i}
   <button title={color[0]} aria-label={color[0]} aria-pressed={i===tint} class:pick={i===tint} onclick={()=>draft.tint=i} style={'--deep:'+color[1]+';--shine:'+color[3]}>
    {#if i===tint}<Icon name="Check" size={16}/>{/if}
   </button>
  {/each}
 </div>
 {#each switches as [label,items]}
  <b>{label}</b>
  <div class="switches" role="group" aria-label={label}>
   {#each items as [key,name]}
    <label class="check"><input type="checkbox" use:slide checked={!!draft[key]} onchange={e=>draft={...draft,[key]:e.target.checked}}/>{name}</label>
   {/each}
  </div>
 {/each}
</div>
<style>
 .appearance{
  display:grid;grid-template-columns:84px minmax(0,1fr);gap:14px 12px;align-items:center;
  font-size:13px;--sample-height:60px;
 }
 .appearance b:first-child{align-self:start;margin-top:4px}
 .appearance b small{display:block;line-height:16px;margin-top:1px}
 .materials,.mode,.switches{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}
 .appearance button{font-size:13px;border:0;padding:0}
 .appearance button.pick{font-weight:600;color:var(--accent)}
 .appearance button:focus-visible,.appearance input:focus-visible{outline:2px solid var(--accent);outline-offset:3px}
 .materials button{
  display:flex;flex-direction:column;height:auto;gap:0;border-radius:12px;overflow:hidden;
  background:var(--panel);box-shadow:0 0 0 1px var(--rule);
 }
 .materials button:hover{box-shadow:0 0 0 1px var(--accent);background:var(--panel)}
 .materials button.pick{box-shadow:0 0 0 2px var(--accent);background:var(--panel)}
 .sampleName{display:flex;align-items:center;width:100%;justify-content:space-between;padding:0 10px;height:30px}
 .mark{width:16px;height:16px;display:grid;place-items:center;border-radius:50%;background:var(--solid);color:white}
 .sample{
  width:100%;height:var(--sample-height);display:flex;justify-content:center;align-items:flex-end;
  --paper:#fffdf6;--paper-edge:#d9c9aa;--paper-base:#ece5d6;--pane:#ffffff76;
  background:linear-gradient(135deg,color-mix(in srgb,var(--light) 50%,var(--bg)),var(--hue));
 }
 :global(.dark) .sample{
  --paper:#35312c;--paper-edge:#5b5142;--paper-base:#211e1b;--pane:#15223392;
  background:linear-gradient(135deg,#273446,var(--solid));
 }
 .mock{
  display:flex;width:80%;height:82%;border-radius:7px 7px 0 0;overflow:hidden;
  background:var(--panel);box-shadow:0 3px 12px #08234636;
 }
 .sidebar,.sampleWork{display:flex;flex-direction:column;gap:5px;padding:8px 6%;min-width:0}
 .sidebar{width:32%;background:var(--rail)}
 .sampleWork{flex:1}
 .sample i{display:block;flex:none;width:100%;height:4px;background:color-mix(in srgb,var(--muted) 28%,transparent);border-radius:2px}
 .sidebar i:first-child{background:var(--accent)}
 .sidebar i:last-child{width:74%}
 .sampleWork i:first-child{width:54%;background:color-mix(in srgb,var(--ink) 46%,transparent)}
 .sampleWork i:nth-child(2){height:12px;background:color-mix(in srgb,var(--hue) 68%,transparent)}
 .appearance .sampleGlass{
  background:radial-gradient(ellipse 41% 147% at 78% 123%,#b798ff 5%,transparent 71%),
   radial-gradient(circle at 17% 96%,#72e3ea 2%,transparent 44%),
   linear-gradient(132deg,var(--solid),var(--hue) 52%,#f4edff);
 }
 .sampleGlass .mock{
  height:86%;border-radius:13px 13px 0 0;background:linear-gradient(125deg,var(--pane),transparent 120%);
  border:1px solid #ffffffba;border-bottom:0;box-shadow:inset 1px 1px 4px #ffffff5c,0 4px 14px #10255139;
 }
 .sampleGlass .sidebar{background:var(--pane)}
 .sampleGlass i{border-radius:10px}
 .sampleGlass .sampleWork i:nth-child(2){background:var(--pane);border:1px solid #ffffffa8;box-shadow:0 1px 4px #334c7821}
 :global(.opaque) .sampleGlass .mock{background:var(--panel)}
 :global(.opaque) .sampleGlass .sidebar,:global(.opaque) .sampleGlass .sampleWork i:nth-child(2){background:var(--sel)}
 .appearance .samplePaper{background:var(--paper-base)}
 .samplePaper .mock{
  background:var(--paper);border-radius:3px 3px 0 0;border:1px solid var(--paper-edge);
  border-bottom:0;box-shadow:3px -2px var(--paper),4px -3px var(--paper-edge),0 2px 8px #5e442d1c;
 }
 .samplePaper .sidebar{background:transparent;border-right:1px solid var(--paper-edge)}
 .samplePaper i{border-radius:0;height:3px}
 .samplePaper .sampleWork i:nth-child(2){height:13px;background:repeating-linear-gradient(var(--paper-edge) 0 1px,transparent 1px 6px)}
 .mode{background:var(--soft);padding:3px;gap:3px;border-radius:10px}
 .mode button{height:29px;color:var(--muted);border-radius:8px}
 .mode button.pick{background:transparent;box-shadow:none}
 .swatches{display:flex;justify-content:space-between;gap:8px;padding:0 4px}
 .swatches button,.swatches button.pick{
  height:28px;width:28px;border-radius:50%;background:linear-gradient(145deg,var(--shine),var(--deep) 87%);
  color:white;box-shadow:inset 0 1px 1px #ffffff69,inset 0 -1px 2px #0002,0 1px 3px #0001;
 }
 .swatches button:hover{outline:1px solid var(--muted);outline-offset:3px}
 .swatches button.pick{outline:2px solid var(--accent);outline-offset:3px}
 .swatches button:focus-visible{outline:2px solid var(--ink);outline-offset:4px}
 .swatches :global(svg){filter:drop-shadow(0 1px 1px #12203480)}
 .switches .check{min-height:25px}
 .switches input{
  appearance:none;width:38px;height:22px;position:relative;padding:0;border:none;border-radius:18px;
  background:color-mix(in srgb,var(--muted) 38%,var(--panel));box-shadow:inset 0 0 0 1px var(--line);
 }
 .switches input:checked{background:color-mix(in srgb,var(--solid) 68%,var(--accent))}
 .switches input{transition:background-color .18s,box-shadow .18s;cursor:pointer}
 .switches label:hover input{box-shadow:0 0 0 3px var(--ring),inset 0 0 0 1px var(--line)}
 .switches input:active:before{width:21px}
 .switches input:checked:active:before{transform:translateX(13px)}
 .switches input:before{
  content:"";position:absolute;background:white;width:18px;height:18px;border-radius:50%;
  top:2px;left:2px;box-shadow:0 1px 3px #0003;transition:transform .22s var(--spring),width .13s;
 }
 .switches input:checked:before{transform:translateX(16px)}
 :global(.reduce) .switches input:before{transition:none}
 :global(.reduce) .appearance button:active{transform:none}
 @media(prefers-reduced-motion:reduce){
  .switches input:before,.appearance button{transition:none}
  .appearance button:active{transform:none}
 }
 @media(max-height:650px){
  .appearance{row-gap:11px;--sample-height:53px}
 }
 @media(max-width:560px){
  .appearance{grid-template-columns:1fr;gap:9px}
  .materials,.switches{gap:6px}
  .swatches{flex-wrap:wrap;row-gap:12px}
 }
</style>
