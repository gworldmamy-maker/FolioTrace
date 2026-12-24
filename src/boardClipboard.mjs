import {incoming, setIncoming} from './boardBranches.mjs'
import {flowPaths, branchColors} from './boardFlow.mjs'

// Keep project references in the app. The Windows clipboard may contain real files.
let clipboard
let copied = []

export function copiedFlowIds() {
  return [...copied]
}

export function canPasteNodes(projectId) {
  return !!projectId && clipboard?.projectId === projectId
}

function remapBends(bends, ids, parents) {
  const result = {}
  for (const [key, bend] of Object.entries(bends || {})) {
    const [kind, a, b, ...type] = key.split(':')
    if (kind === 'tree' && ids.has(a) && ids.has(b || parents.get(a))) {
      result['tree:' + ids.get(a) + (b ? ':' + ids.get(b) : '')] = bend
    } else if (kind === 'relation' && ids.has(a) && ids.has(b)) {
      result[['relation', ids.get(a), ids.get(b), ...type].join(':')] = bend
    }
  }
  return result
}

function copyFlows(board, ids, lineIds, sizes) {
  const nodes = new Map(board.nodes.map(n => [n.id,n]))
  const flows = [...(board.flows || [])]
  // Fully copied branches travel in the node hierarchy. A selected branch
  // crossing the boundary becomes a wire, with only its copied end attached.
  if(lineIds.size)for(const [i,n] of board.nodes.entries()){
    for(const [j,edge] of incoming(n).entries()){
      if(!lineIds.has(edge.key)||ids.has(n.id)&&ids.has(edge.from))continue
      flows.push({id:edge.key,from:edge.from,to:n.id,branchLine:true,label:'',
        ...edge.branch,color:edge.branch?.color||branchColors[(i-1+j)%4],bend:board.bends?.[edge.key]})
    }
  }
  let paths
  const result = []
  for (const f of flows) {
    const bound = [f.from,f.to].filter(end => typeof end === 'string')
    // Include internal links and the dangling ends of selected nodes. A free
    // line has no owner, so only copy it when explicitly selected.
    if (bound.length && bound.every(id => ids.has(id))) {
      result.push(f)
    } else if (lineIds.has(f.id)) {
      if (!bound.length) { result.push(f); continue }
      paths ??= new Map(flowPaths(flows,board.nodes,sizes).map(p => [p.f.id,p]))
      const path = paths.get(f.id)
      if (!path) continue
      const detach = key => {
        const end = f[key]
        if (typeof end !== 'string' || ids.has(end)) return end
        const {x,y} = nodes.get(end)
        return {x:path[key].x, y:path[key].y, anchor:{x,y}}
      }
      result.push({...f,from:detach('from'),to:detach('to')})
    }
  }
  return result
}

// The caller owns undo and removal. A cut can never remove the board's center.
export function copyNodes(board, selection, projectId, cut = false, lineIds = new Set(), sizes = new Map()) {
  copied = []
  if (!projectId || !board?.nodes?.length) return []
  const selected = new Set(selection)
  if (cut) selected.delete(board.nodes[0].id)
  const nodes = board.nodes.filter(n => selected.has(n.id))
  const parents = new Map(nodes.map(n => [n.id, n.parent]))
  const ids = new Map(nodes.map(n => [n.id, n.id]))
  const flows = copyFlows(board,ids,lineIds,sizes)
  if (!nodes.length && !flows.length) return []
  clipboard = structuredClone({projectId, nodes, flows, lineStyles:remapBends(board.lineStyles,ids,parents), bends: remapBends(board.bends, ids, parents)})
  copied = flows.map(f => f.id)
  for (const n of clipboard.nodes) {
    const kept = incoming(n).filter(e => ids.has(e.from))
    setIncoming(clipboard, n, kept)
  }
  return [...ids.keys()]
}

function offset(nodes, existing, point) {
  if (Number.isFinite(point?.x) && Number.isFinite(point?.y)) {
    let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity
    for (const n of nodes) {
      left = Math.min(left, n.x)
      right = Math.max(right, n.x)
      top = Math.min(top, n.y)
      bottom = Math.max(bottom, n.y)
    }
    return {x: point.x - (left + right) / 2, y: point.y - (top + bottom) / 2}
  }
  // Repeated keyboard pastes cascade. Move the entire selection as a unit.
  const occupied = new Set(existing.map(n => n.x + ',' + n.y))
  let x = 36, y = 76
  while (nodes.some(n => occupied.has((n.x + x) + ',' + (n.y + y)))) {
    x += 36
    y += 76
  }
  return {x, y}
}

const freeEnds = flows => flows.flatMap(f => [f.from,f.to]).filter(e => typeof e !== 'string')

export function pasteNodes(board, projectId, uid, point = null, pastedFlowIds = []) {
  if (!canPasteNodes(projectId) || !board?.nodes?.length) return []
  const {nodes, flows, bends, lineStyles} = structuredClone(clipboard)
  const delta = nodes.length ? offset(nodes,board.nodes,point) :
    offset(freeEnds(flows),freeEnds(board.flows || []),point)
  const ids = new Map(nodes.map(n => [n.id, uid()]))
  const parents = new Map(nodes.map(n => [n.id, n.parent]))
  const nextStyles = remapBends(lineStyles, ids, parents)
  if (Object.keys(nextStyles).length) board.lineStyles = {...board.lineStyles,...nextStyles}
  const nextBends = remapBends(bends, ids, parents)
  for (const n of nodes) {
    const edges = incoming(n).map(e => ({...e,from:ids.get(e.from)}))
    setIncoming({},n,edges,ids.get(n.id))
    n.x += delta.x
    n.y += delta.y
  }
  const shift = p => ({x:p.x+delta.x,y:p.y+delta.y})
  function pasteEnd(end) {
    if (typeof end === 'string') return ids.get(end)
    return end.anchor ? {...shift(end),anchor:shift(end.anchor)} : shift(end)
  }
  for (const f of flows) {
    f.id = uid()
    f.from = pasteEnd(f.from)
    f.to = pasteEnd(f.to)
    pastedFlowIds.push(f.id)
  }
  board.nodes = [...board.nodes, ...nodes]
  if (flows.length) board.flows = [...(board.flows || []), ...flows]
  if (Object.keys(nextBends).length) board.bends = {...board.bends, ...nextBends}
  return [...ids.values()]
}
