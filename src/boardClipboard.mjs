import {incoming, setIncoming} from './boardBranches.mjs'

// Keep project references in the app. The Windows clipboard may contain real files.
let clipboard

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

// The caller owns undo and removal. A cut can never remove the board's center.
export function copyNodes(board, selection, projectId, cut = false) {
  if (!projectId || !board?.nodes?.length) return []
  const selected = new Set(selection)
  if (cut) selected.delete(board.nodes[0].id)
  const nodes = board.nodes.filter(n => selected.has(n.id))
  if (!nodes.length) return []
  const parents = new Map(nodes.map(n => [n.id, n.parent]))
  const flows = (board.flows || []).filter(f => parents.has(f.from) && parents.has(f.to))
  const ids = new Map(nodes.map(n => [n.id, n.id]))
  clipboard = structuredClone({projectId, nodes, flows, lineStyles:remapBends(board.lineStyles,ids,parents), bends: remapBends(board.bends, ids, parents)})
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

export function pasteNodes(board, projectId, uid, point = null) {
  if (!canPasteNodes(projectId) || !board?.nodes?.length) return []
  const {nodes, flows, bends, lineStyles} = structuredClone(clipboard)
  const delta = offset(nodes, board.nodes, point)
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
  for (const f of flows) {
    f.id = uid()
    f.from = ids.get(f.from)
    f.to = ids.get(f.to)
  }
  board.nodes = [...board.nodes, ...nodes]
  if (flows.length) board.flows = [...(board.flows || []), ...flows]
  if (Object.keys(nextBends).length) board.bends = {...board.bends, ...nextBends}
  return [...ids.values()]
}
