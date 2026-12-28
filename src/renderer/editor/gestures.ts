// Qué hace cada arrastre. Ninguno toca el historial hasta que termina: por eso cada gesto es un solo paso de deshacer.
import type { Doc, Obj, ObjType, Pt, Rect } from '../../shared/doc'
import { bounds, clampCrop, dragRect, move, overlaps, norm, resizeRect, rotPt, rotRect, simplify, snapAngle, undoTurns, type HandleId, type Mods, type Turns } from './geometry'
import { contrast } from './color'
import { fillOf, stampSide, stepRadius, strokeWidth, type Style } from './style'
import { applyHandle } from './transform'

export interface Gesture {
  move(p: Pt, m: Mods, path: readonly Pt[]): void
  /** `moved` es falso si fue un clic. */
  end(moved: boolean): void
  /** Recibe movimientos desde el primer píxel, sin esperar a que supere el umbral de clic. */
  immediate?: boolean
}

/** Lo que un gesto necesita del escenario. */
export interface GestureHost {
  readonly doc: Doc
  readonly unit: number
  /** Píxeles de imagen por píxel CSS. */
  readonly grain: number
  preview(doc: Doc | null): void
  commit(doc: Doc, select?: readonly string[]): void
  select(ids: readonly string[]): void
  click(p: Pt, add: boolean): void
  marquee(r: Rect | null): void
  cropTo(r: Rect): void
  editText(o: Extract<Obj, { t: 'text' | 'callout' }>, isNew: boolean, auto: boolean): void
}

let serial = 0
export const newId = (): string => `${Date.now().toString(36)}-${(serial++).toString(36)}-${Math.random().toString(36).slice(2, 7)}`

const add = (d: Doc, o: Obj): Doc => ({ ...d, objs: [...d.objs, o] })
const swap = (d: Doc, by: ReadonlyMap<string, Obj>): Doc => ({ ...d, objs: d.objs.map(o => by.get(o.id) ?? o) })
const whole = (p: Pt): Pt => ({ x: Math.round(p.x), y: Math.round(p.y) })
const wholeRect = (r: Rect): Rect => {
  const a = whole(r), b = whole({ x: r.x + r.w, y: r.y + r.h })
  return { ...a, w: b.x - a.x, h: b.y - a.y }
}

export const moveGesture = (s: GestureHost, ids: readonly string[], from: Pt, onClick: () => void): Gesture => {
  const start = s.doc, picked = start.objs.filter(o => ids.includes(o.id))
  let next: Doc | null = null
  return {
    move(p, m) {
      let dx = Math.round(p.x - from.x), dy = Math.round(p.y - from.y)
      if (m.ratio) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0 }
      next = swap(start, new Map(picked.map(o => [o.id, move(o, dx, dy)])))
      s.preview(next)
    },
    end(moved) {
      if (moved && next) s.commit(next, ids)
      else { s.preview(null); onClick() }
    }
  }
}

export const handleGesture = (s: GestureHost, o: Obj, id: HandleId, from: Pt): Gesture => {
  const start = s.doc
  let next: Doc | null = null
  return {
    move(p, m) {
      next = swap(start, new Map([[o.id, applyHandle(o, id, { x: p.x - from.x, y: p.y - from.y }, m, start.turns)]]))
      s.preview(next)
    },
    end(moved) {
      if (moved && next) s.commit(next, [o.id])
      else s.preview(null)
    }
  }
}

export const marqueeGesture = (s: GestureHost, from: Pt, keep: readonly string[]): Gesture => {
  const { objs } = s.doc
  let last = from
  return {
    move(p) {
      last = p
      const r = dragRect(from, p, { ratio: false, centre: false })
      s.marquee(r)
      s.select([...new Set([...keep, ...objs.filter(o => overlaps(bounds(o), r)).map(o => o.id)])])
    },
    end(moved) {
      s.marquee(null)
      if (!moved) s.click(last, keep.length > 0)
    }
  }
}

type BoxTool = 'rect' | 'ellipse' | 'redact'
const boxGesture = (s: GestureHost, t: BoxTool, style: Style, a: Pt): Gesture => {
  const start = s.doc, common = { id: newId(), color: style.color, width: strokeWidth(t, style.width, s.unit) }
  let o: Obj | null = null
  return {
    move(p, m) {
      const r = wholeRect(dragRect(a, p, m)), fill = fillOf(style.fill, style.color)
      o = r.w < 2 && r.h < 2 ? null
        : t === 'redact' ? { ...common, t, ...r, mode: style.redact, strength: style.strength * s.unit }
        : { ...common, t, ...r, ...(fill ? { fill } : {}) }
      s.preview(o && add(start, o))
    },
    end(moved) {
      if (moved && o) s.commit(add(start, o), [o.id])
      else { s.preview(null); s.click(a, false) }
    }
  }
}

const lineGesture = (s: GestureHost, t: 'arrow' | 'line', style: Style, a: Pt): Gesture => {
  const start = s.doc, common = { id: newId(), color: style.color, width: strokeWidth(t, style.width, s.unit) }, c = whole(a)
  let o: Obj | null = null
  return {
    move(p, m) {
      const b = whole(m.ratio ? snapAngle(c, p) : p)
      o = { ...common, t, a: m.centre ? { x: 2 * c.x - b.x, y: 2 * c.y - b.y } : c, b }
      s.preview(add(start, o))
    },
    end(moved) {
      if (moved && o) s.commit(add(start, o), [o.id])
      else { s.preview(null); s.click(a, false) }
    }
  }
}

const penGesture = (s: GestureHost, t: 'pen' | 'highlight', style: Style, a: Pt): Gesture => {
  const start = s.doc, common = { id: newId(), t, color: style.color, width: strokeWidth(t, style.width, s.unit) }
  let pts: Pt[] = [a]
  const show = (): void => s.preview(add(start, { ...common, pts }))
  show()
  return {
    immediate: true,
    move(p, m, path) {
      if (m.ratio) pts = [a, snapAngle(a, p)]
      else for (const q of path) if (Math.hypot(q.x - pts.at(-1)!.x, q.y - pts.at(-1)!.y) >= s.grain * 0.75) pts.push(q)
      show()
    },
    end(moved) {
      if (!moved && t === 'highlight') { s.preview(null); s.click(a, false); return }
      const clean = simplify(moved ? pts : [a], s.grain * 0.4).map(q => ({ x: Math.round(q.x * 10) / 10, y: Math.round(q.y * 10) / 10 }))
      // Queda sin seleccionar: el trazo siguiente suele empezar pegado y tiene que dibujar, no mover.
      s.commit(add(start, { ...common, pts: clean }), [])
    }
  }
}

const stampGesture = (s: GestureHost, style: Style, a: Pt): Gesture => {
  const start = s.doc, side = stampSide(style.size, s.unit), c = whole(a)
  let o: Extract<Obj, { t: 'stamp' }> = { id: newId(), t: 'stamp', color: style.color, width: 1, kind: style.stamp, x: c.x - Math.round(side / 2), y: c.y - Math.round(side / 2), w: side, h: side }
  s.preview(add(start, o))
  return {
    move(p, m) {
      const r = wholeRect(dragRect(a, p, { ...m, ratio: true })), min = 12 * s.unit
      o = { ...o, ...r, w: Math.max(min, r.w), h: Math.max(min, r.h) }
      s.preview(add(start, o))
    },
    end() { s.commit(add(start, o), [o.id]) }
  }
}

const stepGesture = (s: GestureHost, style: Style, a: Pt): Gesture => {
  const start = s.doc
  let o: Extract<Obj, { t: 'step' }> = { id: newId(), t: 'step', color: style.color, width: 1, ...whole(a), r: stepRadius(style.size, s.unit) }
  s.preview(add(start, o))
  return {
    move(p) { o = { ...o, ...whole(p) }; s.preview(add(start, o)) },
    end() { s.commit(add(start, o), [o.id]) }
  }
}

const textGesture = (s: GestureHost, style: Style, a: Pt): Gesture => {
  const size = Math.round(style.size * s.unit), { turns } = s.doc
  const at = rotPt(a, turns)
  let box: Rect | null = null
  return {
    move(p, m) {
      box = dragRect(a, p, { ...m, ratio: false })
      s.marquee(box)
    },
    end(moved) {
      s.marquee(null)
      // Un clic arranca a escribir ahí; un arrastre fija el ancho al que se parten los renglones.
      const wide = moved && box ? rotRect(box, turns) : null
      const u = wide && wide.w > size * 2 ? { ...wide, h: size } : { x: at.x - size * 0.35, y: at.y - size * 0.8, w: 1, h: size }
      s.editText({
        id: newId(), t: 'text', color: style.color, width: 1, text: '', size, font: style.font, bold: style.bold,
        ...wholeRect(rotRect(u, undoTurns(turns))), ...(style.background ? { background: contrast(style.color) } : {})
      }, true, !(wide && wide.w > size * 2))
    }
  }
}

const calloutGesture = (s: GestureHost, style: Style, a: Pt): Gesture => {
  const start = s.doc, size = Math.round(style.size * s.unit), { turns } = start, tail = whole(a)
  const make = (centre: Pt): Extract<Obj, { t: 'callout' }> => {
    const w = 2 * Math.round(size * 2.2), h = 2 * Math.round(size * 1.15), c = whole(centre)
    return {
      id, t: 'callout', color: style.color, width: 1, text: '', size, font: style.font, bold: style.bold, tail,
      ...rotRect({ x: rotPt(c, turns).x - w / 2, y: rotPt(c, turns).y - h / 2, w, h }, undoTurns(turns))
    }
  }
  const id = newId(), up = rotPt({ x: size * 2.5, y: -size * 3 }, undoTurns(turns))
  let o = make({ x: a.x + up.x, y: a.y + up.y })
  return {
    // Se aprieta sobre lo que se quiere señalar y se suelta donde va el globo.
    move(p) { o = make(p); s.preview(add(start, o)) },
    end() { s.editText(o, true, true) }
  }
}

export const cropGesture = (s: GestureHost, rect: Rect, id: HandleId | 'move' | 'new', from: Pt, size: { w: number; h: number }, turns: Turns): Gesture => ({
  move(p, m) {
    const d = { x: p.x - from.x, y: p.y - from.y }
    if (id === 'new') s.cropTo(clampCrop(dragRect(from, p, m), size.w, size.h))
    else if (id === 'move') {
      const x = Math.min(size.w - rect.w, Math.max(0, Math.round(rect.x + d.x))), y = Math.min(size.h - rect.h, Math.max(0, Math.round(rect.y + d.y)))
      s.cropTo({ ...rect, x, y })
    } else if (id !== 'a' && id !== 'b' && id !== 'tail') {
      s.cropTo(clampCrop(norm(rotRect(norm(resizeRect(rotRect(rect, turns), id, rotPt(d, turns), m)), undoTurns(turns))), size.w, size.h))
    }
  },
  end() {}
})

export const drawGesture = (s: GestureHost, t: ObjType, style: Style, a: Pt): Gesture => {
  switch (t) {
    case 'rect': case 'ellipse': case 'redact': return boxGesture(s, t, style, a)
    case 'arrow': case 'line': return lineGesture(s, t, style, a)
    case 'pen': case 'highlight': return penGesture(s, t, style, a)
    case 'text': return textGesture(s, style, a)
    case 'callout': return calloutGesture(s, style, a)
    case 'step': return stepGesture(s, style, a)
    case 'stamp': return stampGesture(s, style, a)
  }
}
