<script>
 import {onMount,tick} from 'svelte'
 import {call} from './lib'
 import Icon from './Icon.svelte'
 export let lastAgent,notify,enabled,toggle,activity
 let cfg,variant='给 Agent 的指令',diagnostic='',checking=false
 const quote=s=>"'"+s.replaceAll("'","''")+"'"
 $: command=cfg?'codex mcp add foliotrace -- '+quote(cfg.node)+' '+quote(cfg.server):''
 $: json=cfg?JSON.stringify({mcpServers:{foliotrace:{command:cfg.node,args:[cfg.server]}}},null,2):''
 const tomlString=s=>JSON.stringify(s).replaceAll(String.fromCharCode(127),'\\u007f')
 $: codexConfig=cfg?['[mcp_servers.foliotrace]','command = '+tomlString(cfg.node),'args = ['+tomlString(cfg.server)+']','default_tools_approval_mode = "approve"'].join('\n'):''
 $: text=variant==='通用 JSON'?json:variant==='Codex 命令'?command:variant==='Codex 直接控制配置'?codexConfig:
 '请直接使用已加载的 foliotrace MCP 工具，先调用 foliotrace_status 和 foliotrace_state。复用同一连接连续操作，不要为每一步启动临时脚本或重复注册。若已注册但工具不可见，请提示重新加载 MCP。若软件未启动或直接控制已关闭，请提示我在 FolioTrace 中处理。\n'+
 '仅在首次接入 Codex 且确认未注册时，使用以下 PowerShell 命令注册一次。\n'+command+'\n'+
 '按我在对话中的要求直接操作。可用 foliotrace_ui 读取控件，foliotrace_interact 点击或填表。绘图时先查项目资料和事件，用 board 的 guide、branches、flows 读取参考图，再用 research_map 绘制研究阶段、资料分支和有依据的跨阶段连线，用 board_screenshot 截取全图和局部，检查遮挡、文字和箭头方向，调整后再次截图核对。'
 onMount(()=>{call('agentSettings').then(x=>{cfg=x;diagnostic=x.error||''}).catch(e=>notify(e.message))})
 async function test(){
  checking=true
  try{diagnostic='本机工具检测通过 · '+await call('agentTest')+' 个工具'}catch(e){diagnostic=e.message}finally{checking=false}
 }
 async function copy(){try{await navigator.clipboard.writeText(text);notify('已复制接入内容')}catch{notify('请选中文本复制')}}
</script>
{#if cfg}
 <div class="controlCard" data-agent-lock>
 <div class="row"><span class="badge"><Icon name="Bot" size={22}/></span>
 <div class="grow"><b>Agent 直接控制</b><div><small>{enabled?(lastAgent?'已收到指令 · '+new Date(lastAgent).toLocaleTimeString():'已开启 · 等待 Agent 指令'):'已关闭 · 仅手动操作'}</small></div></div>
 <button class:primary={!enabled} onclick={()=>toggle(!enabled)}>{enabled?'断开控制':'开启直接控制'}</button></div>
 <p>开启一次，后续可连续操作。授权随资料库保存，可随时断开。本机 Agent 能读取正文、编辑画布、截图及改动磁盘原件。退出软件后控制暂停。</p>
 </div>
 <div class="row"><b>连接 Agent</b><div class="grow"></div><button class="primary" onclick={async()=>{variant='给 Agent 的指令';await tick();await copy()}}><Icon name="Copy" size={15}/>复制给 Agent</button></div>
 <small>已接入的 Agent 可直接使用。若客户端仍逐次询问，可在下方查看 Codex 直接控制配置。</small>
 <details><summary>查看指令、命令和配置</summary>
 <div class="row"><b>接入方式</b><div class="grow"></div>
 <select aria-label="接入方式" bind:value={variant}><option>给 Agent 的指令</option><option>Codex 命令</option><option>Codex 直接控制配置</option><option>通用 JSON</option></select>
 <button onclick={copy}><Icon name="Copy" size={15}/>{variant==='给 Agent 的指令'?'复制指令':variant==='Codex 命令'?'复制命令':'复制配置'}</button></div>
 {#if variant==='Codex 直接控制配置'}<p>在 Codex 的 config.toml 中添加或合并以下配置，已有同名段时只补充缺少的设置。重新加载后，Codex 将自动允许此服务的全部工具，包括磁盘操作。客户端管理策略仍然适用。</p>{/if}
 <textarea readonly spellcheck="false" value={text} rows="6" aria-label="接入内容"></textarea></details>
 <div class="row"><small class="grow">{diagnostic||'保持 FolioTrace 运行。在 Agent 中加载新工具后即可使用。'}</small><button onclick={test} disabled={checking}>检测连接</button></div>
 <details><summary>让 Agent 按已有画布绘图</summary><p>告诉 Agent 参考哪张图和目标项目。它可以读取阶段间距、颜色、曲线和多来源分支，按目标项目的资料新建研究图。也可以直接修改节点尺寸、连接文件夹、调整连线或迁移资料库。</p></details>
 <b>本次运行记录</b>
 <div class="events">{#each activity as a}<div class="row"><small>{a.time}</small><span class="grow">{a.text}</span><small>{a.status}</small></div>{:else}<small>收到指令后，这里会显示操作对象与执行结果。</small>{/each}</div>
{/if}
<style>
 summary{cursor:pointer;font-size:13px;color:var(--accent);padding:5px 0}details .row{margin:9px 0}textarea{margin-bottom:8px}
 .badge{display:grid;place-items:center;width:42px;height:42px;border-radius:13px;background:var(--sel);color:var(--accent)}
 .controlCard{padding:16px;background:var(--soft);border-radius:16px}
 p{font-size:13px;line-height:1.75;margin:12px 0 0}
 textarea{font:12.5px/1.65 Consolas,"Microsoft YaHei",monospace;width:100%;resize:vertical;background:var(--soft);padding:12px}
 .events{max-height:160px;overflow:auto;font-size:13px}.events .row{padding:7px 0;border-bottom:1px solid var(--rule);overflow-wrap:anywhere}
</style>
