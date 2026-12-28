import type { Obj, Pt, Rect } from '../../shared/doc'
import { box, dirs, fitTo, isCorner, resizeRect, rotPt, rotRect, snapAngle, undoTurns, type Corner, type HandleId, type Mods, type Turns } from './geometry'
import { fitText, hasNaturalWidth, isText, naturalWidth, type TextObj } from './text'

const ALL: readonly Corner[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w']
const CORNERS: readonly Corner[] = ['nw', 'ne', 'se', 'sw']

export const handleIds = (o: Obj): readonly HandleId[] => {
  switch (o.t) {
    case 'arrow': case 'line': return ['a', 'b']
    case 'text': return [...CORNERS, 'e', 'w']
    case 'callout': return [...ALL, 'tail']
    case 'step': case 'stamp': return CORNERS
    default: return ALL
  }
}

const anchorOf = (h: number, centre: boolean): 0 | 0.5 | 1 => centre ? 0.5 : h < 0 ? 1 : 0
const rounded = (r: Rect): Rect => {
  const x = Math.round(r.x), y = Math.round(r.y)
  return { x, y, w: Math.round(r.x + r.w) - x, h: Math.round(r.y + r.h) - y }
}

const resizeText = (o: TextObj, id: Corner, d: Pt, m: Mods, turns: Turns): Obj => {
  const u = rotRect(box(o), turns), h = dirs[id], corner = h.x !== 0 && h.y !== 0
  const anchor = { x: anchorOf(h.x, m.centre), y: anchorOf(h.y, m.centre) } as const
  if (o.t === 'text' && corner) {
    const f = Math.max(0.05, Math.abs(resizeRect(u, id, d, { ...m, ratio: true }).w) / u.w)
    const next = { ...o, size: Math.max(6, Math.round(o.size * f * 10) / 10) }
    return fitText(next, turns, hasNaturalWidth(o, turns) ? naturalWidth(next) : u.w * (next.size / o.size), anchor)
  }
  const to = resizeRect(u, id, d, m)
  return fitText(o, turns, Math.max(0, to.w), anchor, Math.max(0, to.h))
}

/** Mueve un control `d` píxeles de imagen desde la posición que tenía en `o`. */
export const applyHandle = (o: Obj, id: HandleId, d: Pt, m: Mods, turns: Turns): Obj => {
  if (o.t === 'arrow' || o.t === 'line') {
    const moving = id === 'a' ? o.a : o.b, other = id === 'a' ? o.b : o.a
    const raw = { x: Math.round(moving.x + d.x), y: Math.round(moving.y + d.y) }
    const centre = { x: (o.a.x + o.b.x) / 2, y: (o.a.y + o.b.y) / 2 }
    const p = m.ratio ? snapAngle(m.centre ? centre : other, raw) : raw
    const q = m.centre ? { x: 2 * centre.x - p.x, y: 2 * centre.y - p.y } : other
    return id === 'a' ? { ...o, a: p, b: q } : { ...o, a: q, b: p }
  }
  if (id === 'tail') return o.t === 'callout' ? { ...o, tail: { x: Math.round(o.tail.x + d.x), y: Math.round(o.tail.y + d.y) } } : o
  if (!isCorner(id)) return o
  const ud = rotPt(d, turns)
  if (isText(o)) return resizeText(o, id, ud, m, turns)
  const from = rotRect(box(o), turns), same = o.t === 'step' || o.t === 'stamp'
  const to = resizeRect(from, id, ud, { ...m, ratio: m.ratio || same })
  // Se vuelven a girar las dos esquinas sin ordenarlas, para no perder el espejado.
  const back = (r: Rect): Rect => {
    const a = rotPt({ x: r.x, y: r.y }, undoTurns(turns)), b = rotPt({ x: r.x + r.w, y: r.y + r.h }, undoTurns(turns))
    return { x: a.x, y: a.y, w: b.x - a.x, h: b.y - a.y }
  }
  const next = fitTo(o, back(from), back(to))
  if (next.t !== 'rect' && next.t !== 'ellipse' && next.t !== 'redact') return next
  const r = rounded(next)
  return { ...next, ...r, w: Math.max(1, r.w), h: Math.max(1, r.h) }
}
