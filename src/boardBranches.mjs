// Keep the first edge in the original fields so existing boards need no migration.
export function hasBranch(n) {
  return !!n.parent && (!n.kind || !!n.branch)
}
export function incoming(n) {
  if (!hasBranch(n)) return []
  const key = 'tree:' + n.id
  return [{from:n.parent, branch:n.branch, key},
    ...(n.extraBranches || []).map(edge => ({...edge, key:key + ':' + edge.from}))]
}

// Edge metadata follows its source when the first edge is removed or nodes are copied.
export function setIncoming(board, n, edges, nextId = n.id) {
  const prior = incoming(n)
  for (const dict of [board.bends, board.lineStyles]) {
    if (!dict) continue
    const values = edges.map(e => e.key && dict[e.key])
    for (const edge of prior) delete dict[edge.key]
    values.forEach((value,i) => {
      if (value) dict['tree:' + nextId + (i ? ':' + edges[i].from : '')] = value
    })
  }
  n.id = nextId
  n.parent = edges[0]?.from || ''
  if (edges.length && (edges[0].branch || n.kind)) n.branch = edges[0].branch || {}
  else delete n.branch
  if (edges.length > 1) n.extraBranches = edges.slice(1).map(({from,branch}) => ({from,branch:branch || {}}))
  else delete n.extraBranches
}

export function wouldCycle(byId, from, to) {
  const pending = [from], seen = new Set()
  while (pending.length) {
    const id = pending.pop()
    if (id === to) return true
    if (seen.has(id)) continue
    seen.add(id)
    const n = byId.get(id)
    if (n) for (const edge of incoming(n)) pending.push(edge.from)
  }
  return false
}

// Walk only expanded paths. A shared node is visible as long as one path reaches it.
export function branchView(nodes, byId) {
  const children = new Map(), reached = new Set(), queue = [], edges = []
  for (const [i,n] of nodes.entries()) {
    const sources = incoming(n).filter(e => byId.has(e.from))
    if (!sources.length || i === 0) { reached.add(n.id); queue.push(n) }
    for (const [j,edge] of sources.entries()) {
      if (!children.has(edge.from)) children.set(edge.from, [])
      children.get(edge.from).push(n)
      edges.push({...edge, parent:byId.get(edge.from), n, colorIndex:i-1+j})
    }
  }
  for (const parent of queue) {
    if (parent.fold) continue
    for (const n of children.get(parent.id) || []) {
      if (reached.has(n.id)) continue
      reached.add(n.id)
      queue.push(n)
    }
  }
  return {
    parents:new Set(children.keys()),
    visible:nodes.filter(n => reached.has(n.id)),
    branches:edges.filter(e => reached.has(e.from) && !e.parent.fold)
  }
}
