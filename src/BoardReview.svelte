<script>
 import Icon from './Icon.svelte'
 export let report,labels,locate,separate,close
 $: s=report.summary
 $: rows=[...report.issues,...report.review]
</script>
<section class="reviewPanel" aria-label="画布检查">
 <div class="row"><b class="grow">画布检查</b><button class="quiet" title="关闭检查" onclick={close}><Icon name="X" size={16}/></button></div>
 <div class="stats">
  <span><strong>{s.overlaps}</strong>重叠</span>
  <span><strong>{s.obstructions}</strong>穿过节点</span>
  <span><strong>{s.crossings}</strong>交叉</span>
  <span><strong>{s.loose}</strong>悬空</span>
 </div>
 <small>{s.visibleNodes} 个可见节点 · {report.evidence.unique_sources} 个关联来源</small>
 {#if s.overlaps}<button class="separate" title="保留锁定位置，按 Ctrl+Z 撤销" onclick={separate}><Icon name="LayoutGrid" size={15}/>错开重叠节点</button>{/if}
 <div class="checks">
 {#each rows as issue}
  <button class="quiet" onclick={()=>locate(issue)} disabled={!issue.region}>
   <span class="grow"><span>{issue.message}</span><small class="ellipsis">{issue.nodes?.map(id=>labels.get(id)).join(' · ')||'流程线'}</small></span>
   <Icon name="ChevronRight" size={14}/>
  </button>
 {:else}<p>未发现需要调整的项目</p>{/each}
 </div>
 {#if report.partial||report.truncated}<small>当前展示部分结果，可分区复核。</small>{/if}
 <small>按可见外框和连线估算，交叉与留白请结合图意判断。</small>
</section>
<style>
 .reviewPanel{position:absolute;z-index:9;right:12px;top:56px;max-height:calc(100% - 70px);width:min(338px,calc(100% - 24px));padding:14px;border:1px solid var(--rule);border-radius:15px;box-shadow:0 10px 40px #142d4721;background:var(--panel);display:flex;gap:10px;flex-direction:column;overflow:auto;user-select:none}
 .reviewPanel>.row button{width:26px;height:26px;padding:0}
 .stats{display:grid;grid-template-columns:repeat(4,1fr);padding:10px 4px;background:var(--soft);border-radius:10px}
 .stats span{font-size:12px;color:var(--muted);text-align:center}
 strong{display:block;font-size:20px;color:var(--ink);font-weight:600}
 .checks{overflow:auto;min-height:58px}
 .checks button{display:flex;width:100%;justify-content:start;height:auto;padding:9px 6px;text-align:left;font-size:13px;border-bottom:1px solid var(--rule)}
 .checks small{display:block;margin-top:3px;font-size:12px}
 .separate{background:var(--sel);color:var(--accent);flex-shrink:0}
 p{font-size:13px;color:var(--muted)}
</style>
