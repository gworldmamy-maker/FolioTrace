<script>
 import {available} from './availability.mjs'
 import Icon from './Icon.svelte'
 import {tick} from 'svelte'
 export let entries=[]
 export let pf=[]
 export let inspect,boards,openBoard,focusEvent
 let open=entries[0]?.id
 async function reveal(id){
  if(!id)return
  const study=entries.find(r=>r.steps.some(s=>s.id===id))
  if(!study)return
  open=study.id
  await tick()
  if(focusEvent===id)document.getElementById('study-'+id)?.scrollIntoView({block:'nearest'})
 }
 $: reveal(focusEvent)
 $: byId=new Map(pf.map(file=>[file.id,file]))
 const states={documented:'有文档依据',provisional:'暂定解释',gap:'待补资料'}
 const roles={problem:'研究问题',prior_work:'前期依据',input:'输入数据',method:'方法',model:'模型',result:'结果',validation:'验证依据',interpretation:'解释依据',feedback:'反馈',delivery:'交付'}
</script>
<section class="research panel pad">
 <div class="row"><Icon name="GitBranch" size={18}/><h2>研究过程</h2></div>
 {#each entries as study (study.id)}
 {@const board=boards.find(b=>b.id===study.boardId||b.name===study.title+' · 研究过程')}
 <details open={open===study.id} ontoggle={e=>{if(e.currentTarget.open)open=study.id;else if(open===study.id)open=null}}>
 <summary><span>{study.title}</span><small>{study.steps.length} 个阶段 · {study.flows.length} 条依据关系</small></summary>
 <div class="process">
 {#each study.steps as step,i}
 {@const items=step.evidence||[]}
 {@const node=board?.nodes.find(n=>n.studyId===step.id)}
 <article id={'study-'+step.id} class:highlight={step.id===focusEvent} class="step" class:gap={step.status==='gap'}>
 <div class="topline"><span class="stage">{i+1} · {step.phase}</span><span class="status">{states[step.status]||step.status}</span>{#if step.date}<small>{step.date}</small>{/if}</div>
 <div class="row stepTitle"><h3>{step.title}</h3>{#if node}<button class="quiet accent" onclick={()=>openBoard(board.id,node.id)}><Icon name="Network" size={14}/>在画布定位</button>{/if}</div>
 {#if step.question}<p><b>问题</b>{step.question}</p>{/if}
 {#if step.method}<p><b>方法</b>{step.method}</p>{/if}
 {#if step.observation}<p><b>文档记录</b>{step.observation}</p>{/if}
 {#if step.interpretation}<p><b>解释</b>{step.interpretation}</p>{/if}
 {#if step.limitation}<p><b>局限 / 待核实</b>{step.limitation}</p>{/if}
 <div class="evidence"><b>来源 · {items.length}</b>
 {#each items as source}
 {@const f=byId.get(source.file_id)}
 <button class="quiet source" disabled={!f} title={(f?.rel||source.relative)+(source.locator?' · '+source.locator:'')} onclick={()=>f&&(inspect({...f,citation:source.locator}))}>
 <Icon name={available(f)?'FileText':'Link2Off'} size={15}/><span>{source.name||f?.alias||f?.name||source.relative}</span>{#if f&&!available(f)}<small class="warn">找不到原件</small>{/if}<small>{step.dateSourceId===source.file_id?'日期依据 · ':''}{roles[source.role]||source.role}{source.locator?' · '+source.locator:''}</small>
 {#if source.note}<small>{source.note}</small>{/if}
 </button>
 {:else}<small>当前资料中未找到可引用证据</small>{/each}
 </div></article>
 {/each}
 </div>
 <h3>阶段关系</h3>
 <div class="flows">{#each study.flows as flow}
 {@const from=study.steps.find(step=>step.id===flow.from)?.title||'未知阶段'}
 {@const to=study.steps.find(step=>step.id===flow.to)?.title||'未知阶段'}
 <article class="flow"><div>{from}<Icon name="ArrowRight" size={15}/><b>{flow.label}</b><Icon name="ArrowRight" size={15}/>{to}</div>
 <small>关系证据</small>{#each flow.evidence||[] as source}{@const f=byId.get(source.file_id)}
 <button class="quiet source" disabled={!f} title={source.relative+(source.locator?' · '+source.locator:'')} onclick={()=>f&&(inspect({...f,citation:source.locator}))}><Icon name="FileText" size={14}/><span>{source.name||f?.alias||f?.name||source.relative}</span>{#if f&&!available(f)}<small class="warn">找不到原件</small>{/if}<small>{source.locator}</small></button>
 {/each}</article>
 {:else}<small>尚未记录阶段之间的依据关系。</small>{/each}</div>
 </details>
 {/each}
</section>
<style>
.research{display:grid;gap:12px;margin:14px 0;min-width:0;user-select:text}.research details{min-width:0}.step.highlight{outline:2px solid var(--accent)}.research summary:before{content:"›";color:var(--accent);font-size:22px}.research details[open] summary:before{transform:rotate(90deg)}.research .source{white-space:normal;overflow-wrap:anywhere}.research .source small{min-width:0;white-space:normal;overflow-wrap:anywhere}.research article{cursor:default}.research h2,.research h3{margin:0}.research> .row{gap:10px}.research .row> :global(svg){color:var(--accent)}details{border:1px solid var(--rule);border-radius:12px;padding:14px}summary{cursor:pointer;display:flex;gap:15px;align-items:center;flex-wrap:wrap}summary>span{font-weight:650;font-size:17px}summary small,.step small{color:var(--muted)}.process{display:grid;margin-block:12px;grid-template-columns:repeat(auto-fit,minmax(min(100%,320px),1fr));gap:12px}.step{border:1px solid var(--rule);border-radius:12px;padding:14px;min-width:0}.step.gap{border-color:color-mix(in srgb,#d99a38 50%,var(--rule));background:color-mix(in srgb,#f4bd67 7%,var(--panel))}.topline{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.status{font-size:12px;color:var(--muted)}.step.gap .status{color:var(--warn)}.stepTitle{flex-wrap:wrap;margin:8px 0 4px;gap:4px}
.stepTitle h3{flex:1 1 140px;min-width:0;overflow-wrap:anywhere}
.stepTitle .quiet{font-size:12px;height:28px;gap:5px;padding-inline:5px;margin-left:auto}
.step p{margin:7px 0;line-height:1.6;overflow-wrap:anywhere}.step p>b{display:inline-block;font-size:12px;color:var(--muted);min-width:76px}.evidence{border-top:1px solid var(--rule);margin-top:12px;padding-top:10px}.source{display:flex;justify-content:flex-start;flex-wrap:wrap;width:100%;height:auto;padding:8px 2px;text-align:left}.source span{max-width:100%;overflow-wrap:anywhere}.source small{font-size:11px}.flows{display:grid;gap:6px}.flow{border:1px solid var(--rule);border-radius:9px;padding:8px}.flows .flow>div{display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:6px 0}.flows :global(svg){color:var(--accent)}@media(max-width:620px){.research>.row{align-items:start;flex-wrap:wrap}.process{grid-template-columns:1fr}}
</style>
