// All measurements are in board pixels. Pan and zoom transform the parent only.
// Batch reads across nodes, including while pasting a selection or opening a board.
const pending = new Set()
let scheduled = false
const minFont = 12

function schedule(item) {
  pending.add(item)
  if (scheduled) return
  scheduled = true
  queueMicrotask(flush)
}

function metrics(shape, w, h) {
  // Inscribed rectangles leave room for the curved and sloping outlines.
  if (shape === 'diamond') return {x:.55, y:.36, insetX:0, insetY:0}
  if (shape === 'oval') return {x:.76, y:.58, insetX:0, insetY:0}
  if (shape === 'pill') return {x:.85, y:.73, insetX:6, insetY:0}
  return {x:1, y:1, insetX:w && w<95 ? 14 : 24, insetY:h && h<45 ? 8 : 14}
}

function prepare(item) {
  const {el, body, spec} = item
  const [label, , shape, kind, center, width, height, hasIcon, hasLock, hasControls] = spec
  const diamond = shape === 'diamond'
  const autoWidth = diamond ? 180 : kind === 'step' ? 134 : shape === 'pill' ? 90 : 0
  const autoHeight = diamond ? 94 : center ? 52 : 42
  const base = center ? 18 : 14
  const manual = width || height
  // Keep the preferred size proportional to the square root of the available area.
  const factor = Math.sqrt(((width || 160) / 160) * ((height || 52) / 52))
  const ceiling = manual ? Math.min(56, Math.max(minFont, Math.round(base * factor))) : base
  const room = metrics(shape,width,height)
  const maxWidth = width || (diamond ? 272 : 225)
  const available = Math.floor(maxWidth * room.x - room.insetX)
  // If even the smallest font cannot fit, reserve a few words beside the icons.
  const icons = (hasIcon ? 25 : 0) + (hasLock ? 19 : 0) + (hasControls ? 22 : 0)
  const minLine = Math.min(260, Math.ceil(Math.sqrt((label || '').length * 1.6)) * minFont)
  const fallback = Math.max(available, icons + Math.max(48, minLine))
  const inner = width && !height ? fallback : available
  body.style.maxWidth = inner + 'px'
  el.style.fontSize = ceiling + 'px'
  return {...item, room, width, height, autoWidth, autoHeight, inner, fallback,
    low:minFont, high:ceiling, font:ceiling}
}

function flush() {
  scheduled = false
  let active = Array.from(pending).filter(item => item.el.isConnected).map(prepare)
  pending.clear()
  const done = []
  while (active.length) {
    const next = []
    for (const item of active) {
      const {body, font, height, room, inner} = item
      const w = Math.max(body.offsetWidth, body.scrollWidth)
      const h = body.offsetHeight
      const fits = w <= inner && (!height || h <= height * room.y - room.insetY)
      if (font === minFont && !fits && item.fallback > inner) {
        item.inner = item.fallback
        next.push(item)
        continue
      }
      if (fits) item.low = font
      else item.high = font - 1
      if (item.low >= item.high && font === item.low) {
        item.w = Math.max(item.width || item.autoWidth, Math.ceil((w + room.insetX) / room.x))
        item.h = Math.max(height || item.autoHeight, Math.ceil((h + room.insetY) / room.y))
        done.push(item)
      } else {
        item.font = Math.max(item.low, Math.ceil((item.low + item.high) / 2))
        next.push(item)
      }
    }
    for (const item of next) {
      item.el.style.fontSize = item.font + 'px'
      item.body.style.maxWidth = item.inner + 'px'
    }
    active = next
  }
  for (const {el,w,h,report} of done) {
    el.style.width = w + 'px'
    el.style.height = h + 'px'
    report(el.dataset.node, w, h)
  }
}

export function fitLabel(el, options) {
  const item = {el, body:el.querySelector('.nodeBody'), ...options}
  schedule(item)
  return {
    update({spec}) {
      if (item.spec.every((value,i)=>value === spec[i])) return
      item.spec = spec
      schedule(item)
    },
    destroy() {
      pending.delete(item)
      item.report(el.dataset.node)
    }
  }
}
