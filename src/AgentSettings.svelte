<script>
 import {onMount,tick} from 'svelte'
 import {call} from './lib'
 import Icon from './Icon.svelte'
 export let projects=[],current=''
 let target=current,goal='',copied=false,copyWarning=false
 $: chosen=projects.find(p=>p.id===target&&!p.removed)
 $: requestText='@FolioTrace 请整理项目 '+JSON.stringify(chosen?.name||'')+'（project_id '+target+'）。'+(goal.trim()||'结合项目资料，判断最值得梳理的问题。')+
  '\n先用 project_brief 找线索，读取必要的正文、事件和版本。根据证据自行决定范围、组织逻辑和视觉构图，不套用模板。用 board_sketch 预演，看图复核并按需迭代，再用 save_sketch 新建可编辑专题图。保留旧图和原件，注明依据和未确定之处。'
 async function copyTask(){
  try{await navigator.clipboard.writeText(requestText);copied=true;copyWarning=false}
  catch{copyWarning=true}
 }
 export let lastAgent,notify,enabled,toggle,activity
 let cfg,variant='给 Agent 的指令',diagnostic='',checking=false,options,content
 const quote=s=>"'"+s.replaceAll("'","''")+"'"
 $: command=cfg?'codex mcp add foliotrace -- '+quote(cfg.node)+' '+quote(cfg.server):''
 $: json=cfg?JSON.stringify({mcpServers:{foliotrace:{command:cfg.node,args:[cfg.server]}}},null,2):''
 const tomlString=s=>JSON.stringify(s).replaceAll(String.fromCharCode(127),'\\u007f')
 $: codexConfig=cfg?['[mcp_servers.foliotrace]','command = '+tomlString(cfg.node),'args = ['+tomlString(cfg.server)+']','default_tools_approval_mode = "approve"'].join('\n'):''
 $: methods={
  '给 Agent 的指令':cfg?.prompt,
  'Codex 插件安装命令':cfg?.installCommand,
  'Codex 命令':command,
  'Codex 直接控制配置':codexConfig,
  '通用 JSON':json
 }
 $: text=methods[variant]||''
 onMount(()=>{call('agentSettings').then(x=>{cfg=x;diagnostic=x.error||''}).catch(e=>notify(e.message))})
 async function test(){
  checking=true
  try{diagnostic='本机工具检测通过 · '+await call('agentTest')+' 个工具'}catch(e){diagnostic=e.message}finally{checking=false}
 }
 async function copy(prompt=false){
  if(prompt)variant='给 Agent 的指令'
  try{
   await navigator.clipboard.writeText(prompt?cfg.prompt:text)
   notify(prompt?'已复制指令，请粘贴到 Codex 并发送':'已复制接入内容')
  }catch{
   if(options&&content){
    options.open=true
    await tick()
    content.focus()
    content.select()
   }
   notify('请按 Ctrl+C 复制选中的内容')
  }
 }
</script>
{#if cfg}
 <section class="controlCard" data-agent-lock>
 <div class="row"><span class="badge"><Icon name="Bot" size={22}/></span>
 <div class="grow"><b>Agent 直接控制</b><div><small>{enabled?(lastAgent?'已收到指令 · '+new Date(lastAgent).toLocaleTimeString():'已开启 · 等待 Agent 指令'):'已关闭 · 仅手动操作'}</small></div></div>
 <button onclick={test} disabled={checking}>检测连接</button>
 <button onclick={()=>toggle(!enabled)}>{enabled?'断开控制':'开启直接控制'}</button></div>
 <p>开启后，本机 Agent 可连续读取正文、编辑画布、截图和修改磁盘原件。授权随资料库保存，退出软件后暂停。</p>
 {#if diagnostic}<small class="diagnostic" role="status">{diagnostic}</small>{/if}
 </section>
 <section class="taskComposer">
  <div class="row"><b class="grow">让 Agent 整理项目</b>
   <select aria-label="整理目标项目" bind:value={target} onchange={()=>{copied=copyWarning=false}}>
    <option value="">选择项目</option>{#each projects.filter(p=>!p.removed) as pr}<option value={pr.id}>{pr.name}</option>{/each}
   </select>
  </div>
  <textarea aria-label="整理目标" rows="2" placeholder="可选，写下你最想弄清的问题，或让 Agent 自行判断" bind:value={goal} oninput={()=>{copied=copyWarning=false}}></textarea>
  <div class="row wrap"><small class="grow">{copied?'已复制，粘贴到支持 MCP 的 Agent 会话即可':'由 Agent 阅读资料、构图并检查。只新建专题图。'}</small>
   <button disabled={!chosen} onclick={copyTask}><Icon name="Copy" size={15}/>复制整理任务</button>
  </div>
  {#if copyWarning}<textarea aria-label="整理任务内容" readonly rows="4" value={requestText}></textarea>{/if}
 </section>
 <section class="connection">
 <div class="row"><b class="grow">连接 Codex 插件</b><button class="primary" disabled={!cfg.prompt} onclick={()=>copy(true)}><Icon name="Copy" size={15}/>复制给 Agent</button></div>
 <ol>
  <li>开启直接控制，把指令发给 Codex，让它安装或更新插件并验证连接。</li>
  <li>刷新插件或重启 Codex，在新会话中输入 <strong>@FolioTrace</strong> 并说明任务。</li>
 </ol>
 <details bind:this={options}><summary>查看指令、命令和配置</summary>
 <div class="row wrap"><b>接入方式</b><div class="grow"></div>
 <select aria-label="接入方式" bind:value={variant}>{#each Object.keys(methods) as method}<option>{method}</option>{/each}</select>
 <button disabled={!text} onclick={()=>copy()}><Icon name="Copy" size={15}/>{variant==='给 Agent 的指令'?'复制指令':variant.endsWith('命令')?'复制命令':'复制配置'}</button></div>
 {#if variant==='Codex 直接控制配置'}<p>在 Codex 的 config.toml 中添加或合并以下配置，已有同名段时只补充缺少的设置。重新加载后，Codex 将自动允许此服务的全部工具，包括磁盘操作。客户端管理策略仍然适用。</p>
 {:else if variant==='Codex 命令'}<p>仅注册 MCP 服务。已安装插件时无需重复注册。</p>{/if}
 <textarea bind:this={content} readonly spellcheck="false" value={text} rows="6" aria-label="接入内容"></textarea></details>
 <small>其他 MCP 客户端请展开配置并选择「通用 JSON」。使用时请保持 FolioTrace 运行。</small>
 </section>
 <section>
 <b>本次运行记录</b>
 <div class="events">{#each activity as a}<div class="row"><small>{a.time}</small><span class="grow">{a.text}</span><small>{a.status}</small></div>{:else}<small>收到指令后，这里会显示操作对象与执行结果。</small>{/each}</div>
 </section>
{/if}
<style>
 summary{cursor:pointer;font-size:13px;color:var(--accent);padding:3px 0}details .row{margin:9px 0}
 .badge{display:grid;place-items:center;width:42px;height:42px;border-radius:13px;background:var(--sel);color:var(--accent)}
 .taskComposer{padding:14px;border:1px solid var(--rule);border-radius:13px}.taskComposer select{max-width:56%}.taskComposer textarea{font:inherit;line-height:1.6;margin-bottom:4px}.taskComposer small{min-width:148px}
 .controlCard{padding:14px 16px;background:var(--soft);border-radius:16px}
 .diagnostic{display:block;margin-top:6px;overflow-wrap:anywhere}
 .connection{padding:0 2px 12px;border-bottom:1px solid var(--line)}
 ol{list-style:none;counter-reset:step;padding:0;margin:6px 0}
 li{position:relative;padding-left:25px;font-size:13px;line-height:1.75;counter-increment:step}
 li+li{margin-top:4px}
 li:before{content:counter(step);position:absolute;left:0;top:2px;text-align:center;border-radius:50%;width:18px;font-size:12px;line-height:18px;background:var(--sel);color:var(--accent);font-weight:600}
 strong{color:var(--accent);user-select:text}
 p{font-size:13px;line-height:1.65;margin:8px 0 0}
 textarea{font:12.5px/1.65 Consolas,"Microsoft YaHei",monospace;width:100%;resize:vertical;background:var(--soft);padding:12px;margin:8px 0}
 .events{margin-top:5px;max-height:160px;overflow:auto;font-size:13px}.events .row{padding:7px 0;border-bottom:1px solid var(--rule);overflow-wrap:anywhere}
</style>
