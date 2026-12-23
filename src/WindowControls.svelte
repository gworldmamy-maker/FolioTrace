<script>
 import {onMount} from 'svelte'
 const frame=window.__TAURI__?.window.getCurrentWindow()
 let maximized=false
 let resizeFrame=0
 async function sync(){maximized=await frame.isMaximized()}
 function resized(){
  cancelAnimationFrame(resizeFrame)
  resizeFrame=requestAnimationFrame(sync)
 }
 onMount(()=>{
  if(!frame)return
  sync()
  window.addEventListener('resize',resized)
  return ()=>{window.removeEventListener('resize',resized);cancelAnimationFrame(resizeFrame)}
 })
 async function toggle(){await frame.toggleMaximize();await sync()}
</script>
{#if frame}
<div class="windowControls" data-tauri-drag-region="deep" role="group" aria-label="窗口控制">
 <button class="quiet" title="最小化窗口" aria-label="最小化窗口" onclick={()=>frame.minimize()}>
  <svg viewBox="0 0 16 16"><path d="M2.5 8.5h11"/></svg>
 </button>
 <button class="quiet" title={maximized?'还原窗口':'最大化窗口'} aria-label={maximized?'还原窗口':'最大化窗口'} onclick={toggle}>
  <svg viewBox="0 0 16 16">
   {#if maximized}<path d="M5 4.5V3a.5.5 0 0 1 .5-.5H13a.5.5 0 0 1 .5.5v7.5a.5.5 0 0 1-.5.5h-1.5"/><rect x="2.5" y="5" width="8.5" height="8.5" rx="1"/>
   {:else}<rect x="2.5" y="2.5" width="11" height="11" rx="1.5"/>{/if}
  </svg>
 </button>
 <button class="quiet closeWindow" title="关闭窗口" aria-label="关闭窗口" onclick={()=>frame.close()}>
  <svg viewBox="0 0 16 16"><path d="m3 3 10 10M13 3 3 13"/></svg>
 </button>
</div>
{/if}
<style>
 .windowControls{position:fixed;top:0;right:0;height:60px;display:flex;align-items:center;z-index:50;padding:0 8px 0 13px;gap:2px;color:var(--muted)}
 .windowControls::before{content:"";position:absolute;left:0;width:1px;height:20px;background:var(--line)}
 .windowControls button.quiet{padding:0;width:36px;height:34px;color:inherit;cursor:default;box-shadow:none;border-radius:9px}
 .windowControls button.quiet:hover{color:var(--ink);background:var(--sel)}
 .windowControls button.closeWindow:hover{color:white;background:#d83a41}
 svg{width:15px;height:15px;fill:none;stroke:currentColor;stroke-width:1.25;stroke-linecap:round;stroke-linejoin:round}
</style>
