<script>
 import Icon from './Icon.svelte'
 import {call} from './lib'
 import logo from '../art/icon.png'
 export let state,notify,install
 let saving=false
 $: phase=state.phase
 $: working=['checking','downloading','verifying','installing'].includes(phase)
 $: ready=phase==='ready'
 $: label=({
  idle:'当前版本 '+state.current,checking:'正在检查更新…',unpublished:'尚未找到公开发布的更新',
  latest:'已是最新稳定版',downloading:'正在下载 '+state.next,verifying:'正在校验更新包…',
  ready:'版本 '+state.next+' 已准备好',installing:'正在准备重启…',error:'更新未完成'
 })[phase]
 async function configure(event){
  saving=true
  try {state=await call('updateAuto',event.currentTarget.checked)}
  catch(e){notify(e.message);state={...state}}
  finally{saving=false}
 }
 async function check(){
  try{state=await call('updateCheck')}catch(e){notify(e.message)}
 }
</script>
<section aria-label="软件更新">
 <div class="identity">
  <img src={logo} alt="" width="54"/>
  <div class="grow"><h2>FolioTrace</h2><small>{state.current}　·　Windows x64</small></div>
  {#if ready}
   <button class="primary" onclick={install}><Icon name="RefreshCw" size={15}/>重启并更新</button>
  {:else}
   <button disabled={working||saving} onclick={check}><Icon name="RefreshCw" size={15}/>{phase==='error'?'重新检查':'检查更新'}</button>
  {/if}
 </div>
 <div class="status" role="status">
  <div class="row" class:warn={phase==='error'}>
   <Icon name={ready?'ShieldCheck':phase==='latest'?'Check':phase==='downloading'?'Download':'PackageCheck'}/>
   <b>{label}</b>
   {#if phase==='downloading'}<small>{Math.floor(100*state.received/state.bytes)}%</small>{/if}
  </div>
  {#if phase==='downloading'}<progress max={state.bytes} value={state.received}></progress>{/if}
  {#if state.error}<p>{state.error}</p>
  {:else if state.notes}<p>{state.notes}</p>
  {:else if phase==='unpublished'}<small>GitHub 上还没有可用的更新清单。你可以继续使用当前版本。</small>
  {:else if state.checked}<small>上次检查　{new Date(state.checked).toLocaleString()}</small>{/if}
  {#if ready}<small>关闭设置可稍后安装。更新包已通过签名和完整性校验。</small>{/if}
 </div>
 <div class="automatic">
 <label class="check"><input type="checkbox" checked={state.auto} disabled={saving||phase==='installing'} onchange={configure}/>自动检查并下载更新</label>
 <small>启动后及每隔 12 小时检查稳定版。下载完成后，由你决定何时重启。关闭此选项后仍可手动检查并下载。</small>
 </div>
 <div class="channel"><Icon name="PackageCheck" size={16}/>稳定版　·　GitHub Releases<span>{state.repo}</span></div>
</section>
<style>
 section{display:flex;flex-direction:column;gap:16px;min-height:100%;padding:0 2px}
 .identity{display:flex;align-items:center;gap:16px;padding:clamp(20px,4vh,34px) 22px;background:linear-gradient(110deg,var(--sel),var(--soft));border-radius:16px}
 .identity h2{font-size:22px;margin-bottom:5px}
 .identity img{filter:drop-shadow(0 4px 7px #1234)}
 .status{display:grid;gap:7px;padding:17px 18px;border-radius:15px;background:var(--panel);border:1px solid var(--line);overflow-wrap:anywhere}
 .status .row{color:var(--accent)}
 .status p{margin:1px 0;font-size:13px;line-height:1.75}
 progress{width:100%;height:6px;accent-color:var(--accent)}
 .automatic{display:grid;gap:10px;background:var(--soft);padding:20px;border-radius:15px}
 .automatic small{max-width:65ch;line-height:1.8}
 .channel{display:flex;align-items:center;gap:8px;margin-top:auto;color:var(--muted);font-size:12px;border-top:1px solid var(--line);padding-top:16px;user-select:text}
 .channel span{margin-left:auto}
 @media(max-height:650px){section{gap:12px}.identity,.automatic{padding:16px}}
</style>
