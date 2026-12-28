// Geometría pura del documento: sin canvas ni DOM, para poder probarla sola.
import type { Doc, Obj, Pt, Rect } from '../../shared/doc'

export type Turns = Doc['turns']
export type Corner = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w'
export type HandleId = Corner | 'a' | 'b' | 'tail'
/** Posición en píxeles de la imagen. Los nombres cardinales son los que ve el usuario, con el giro aplicado. */
export type Handle = { id: HandleId; p: Pt }

export const dirs: Record<Corner, Pt> = {
  nw: { x: -1, y: -1 }, n: { x: 0, y: -1 }, ne: { x: 1, y: -1 }, e: { x: 1, y: 0 },
  se: { x: 1, y: 1 }, s: { x: 0, y: 1 }, sw: { x: -1, y: 1 }, w: { x: -1, y: 0 }
}
export const isCorner = (id: HandleId): id is Corner => id in dirs

export const norm = (r: Rect): Rect => ({ x: Math.min(r.x, r.x + r.w), y: Math.min(r.y, r.y + r.h), w: Math.abs(r.w), h: Math.abs(r.h) })
export const grow = (r: Rect, d: number): Rect => ({ x: r.x - d, y: r.y - d, w: r.w + 2 * d, h: r.h + 2 * d })
export const overlaps = (a: Rect, b: Rect): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
export const inside = (p: Pt, r: Rect, tol = 0): boolean => p.x >= r.x - tol && p.y >= r.y - tol && p.x <= r.x + r.w + tol && p.y <= r.y + r.h + tol
export const intersect = (a: Rect, b: Rect): Rect => {
  const x = Math.max(a.x, b.x), y = Math.max(a.y, b.y)
  return { x, y, w: Math.max(0, Math.min(a.x + a.w, b.x + b.w) - x), h: Math.max(0, Math.min(a.y + a.h, b.y + b.h) - y) }
}
/** Rectángulo entero que contiene al dado. */
export const outward = (r: Rect): Rect => {
  const n = norm(r), x = Math.floor(n.x), y = Math.floor(n.y)
  return { x, y, w: Math.ceil(n.x + n.w) - x, h: Math.ceil(n.y + n.h) - y }
}
export const boxOf = (pts: readonly Pt[]): Rect => {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
  for (const p of pts) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y) }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }
}
export const union = (rs: readonly Rect[]): Rect => boxOf(rs.flatMap(r => [{ x: r.x, y: r.y }, { x: r.x + r.w, y: r.y + r.h }]))

/** Gira alrededor del origen en sentido horario (con Y hacia abajo). */
export const rotPt = (p: Pt, t: Turns): Pt =>
  t === 0 ? p : t === 1 ? { x: -p.y, y: p.x } : t === 2 ? { x: -p.x, y: -p.y } : { x: p.y, y: -p.x }
export const rotRect = (r: Rect, t: Turns): Rect => {
  const a = rotPt({ x: r.x, y: r.y }, t), b = rotPt({ x: r.x + r.w, y: r.y + r.h }, t)
  return norm({ x: a.x, y: a.y, w: b.x - a.x, h: b.y - a.y })
}
export const undoTurns = (t: Turns): Turns => ((4 - t) % 4) as Turns

/** Rectángulo que definen los datos del objeto, sin contar el grosor. */
export const box = (o: Obj): Rect => {
  switch (o.t) {
    case 'arrow': case 'line': return boxOf([o.a, o.b])
    case 'pen': case 'highlight': return boxOf(o.pts)
    case 'step': return { x: o.x - o.r, y: o.y - o.r, w: 2 * o.r, h: 2 * o.r }
    default: return norm(o)
  }
}

/** Largo de la punta de una flecha para un grosor y un largo dados. */
export const headLength = (width: number, length: number): number => Math.min(width * 3.6 + 6, length * 0.75)

/** Todo lo que el objeto puede pintar. */
export const bounds = (o: Obj): Rect => {
  switch (o.t) {
    case 'rect': case 'ellipse': case 'line': case 'pen': case 'highlight': return grow(box(o), o.width / 2 + 1)
    case 'arrow': return grow(box(o), headLength(o.width, Infinity) * 0.6 + 1)
    case 'callout': return grow(union([box(o), { ...o.tail, w: 0, h: 0 }]), 3)
    case 'step': case 'stamp': return grow(box(o), Math.max(2, box(o).w * 0.08))
    case 'redact': return outward(o)
    default: return grow(box(o), 1)
  }
}

export const segDistance = (p: Pt, a: Pt, b: Pt): number => {
  const dx = b.x - a.x, dy = b.y - a.y
  const u = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)))
  return Math.hypot(p.x - a.x - u * dx, p.y - a.y - u * dy)
}

const touches = (o: Obj, p: Pt, tol: number): boolean => {
  const r = o.width / 2 + tol
  switch (o.t) {
    case 'line': return segDistance(p, o.a, o.b) <= r
    case 'arrow': return segDistance(p, o.a, o.b) <= r || Math.hypot(p.x - o.b.x, p.y - o.b.y) <= headLength(o.width, Infinity) * 0.7 + tol
    case 'pen': case 'highlight':
      return o.pts.length === 1 ? Math.hypot(p.x - o.pts[0]!.x, p.y - o.pts[0]!.y) <= r : o.pts.some((q, i) => i > 0 && segDistance(p, o.pts[i - 1]!, q) <= r)
    case 'step': return Math.hypot(p.x - o.x, p.y - o.y) <= o.r + tol
    case 'rect': {
      const b = box(o)
      if (!inside(p, b, r)) return false
      return !!o.fill || b.w <= 2 * r || b.h <= 2 * r || !inside(p, grow(b, -r))
    }
    case 'ellipse': {
      const b = box(o), rx = Math.max(b.w / 2, 0.5), ry = Math.max(b.h / 2, 0.5)
      const d = Math.hypot((p.x - b.x - rx) / rx, (p.y - b.y - ry) / ry)
      return o.fill ? d <= 1 + r / Math.min(rx, ry) : Math.abs(d - 1) * Math.min(rx, ry) <= r
    }
    case 'callout': return inside(p, box(o), tol) || segDistance(p, o.tail, { x: o.x + o.w / 2, y: o.y + o.h / 2 }) <= Math.min(o.w, o.h) * 0.1 + tol
    default: return inside(p, box(o), tol)
  }
}

/**
 * Objeto de más arriba en ese punto. Si no toca ninguno, vale el interior de un
 * rectángulo o elipse sin relleno: el más chico, que es al que se suele apuntar.
 */
export const hit = (doc: Doc, p: Pt, tol = 6): Obj | undefined => {
  const top = doc.objs.findLast(o => touches(o, p, tol))
  if (top) return top
  const area = (o: Obj): number => box(o).w * box(o).h
  return doc.objs.filter(o => (o.t === 'rect' || o.t === 'ellipse') && inside(p, box(o))).sort((a, b) => area(a) - area(b))[0]
}
export const hits = (o: Obj, p: Pt, tol: number): boolean => touches(o, p, tol)

const shift = (p: Pt, dx: number, dy: number): Pt => ({ x: p.x + dx, y: p.y + dy })
export const move = <T extends Obj>(o: T, dx: number, dy: number): T => {
  const q: Obj = o
  switch (q.t) {
    case 'arrow': case 'line': return { ...q, a: shift(q.a, dx, dy), b: shift(q.b, dx, dy) } as Obj as T
    case 'pen': case 'highlight': return { ...q, pts: q.pts.map(p => shift(p, dx, dy)) } as Obj as T
    case 'callout': return { ...q, x: q.x + dx, y: q.y + dy, tail: shift(q.tail, dx, dy) } as Obj as T
    default: return { ...q, x: q.x + dx, y: q.y + dy } as Obj as T
  }
}

/** Lleva el objeto de un rectángulo a otro. `to` puede tener ancho o alto negativos: lo dibujado se espeja. */
export const fitTo = (o: Obj, from: Rect, to: Rect): Obj => {
  if (o.t === 'pen' || o.t === 'highlight') {
    const kx = Math.abs(from.w) > 0.01 ? to.w / from.w : 1, ky = Math.abs(from.h) > 0.01 ? to.h / from.h : 1
    return { ...o, pts: o.pts.map(p => ({ x: to.x + (p.x - from.x) * kx, y: to.y + (p.y - from.y) * ky })) }
  }
  const r = norm(to)
  if (o.t === 'step') return { ...o, x: r.x + r.w / 2, y: r.y + r.h / 2, r: Math.max(6, Math.min(r.w, r.h) / 2) }
  if (o.t === 'arrow' || o.t === 'line') return o
  return { ...o, ...r }
}

export type Mods = { ratio: boolean; centre: boolean }

export const resizeRect = (r: Rect, id: Corner, d: Pt, m: Mods): Rect => {
  const { x: hx, y: hy } = dirs[id], k = m.centre ? 2 : 1
  let w = r.w + hx * d.x * k, h = r.h + hy * d.y * k
  if (m.ratio && r.w > 0 && r.h > 0) {
    const fw = w / r.w, fh = h / r.h
    const f = hx === 0 ? Math.abs(fh) : hy === 0 ? Math.abs(fw) : Math.max(Math.abs(fw), Math.abs(fh))
    w = (w < 0 ? -1 : 1) * f * r.w
    h = (h < 0 ? -1 : 1) * f * r.h
  }
  return {
    x: m.centre || hx === 0 ? r.x + (r.w - w) / 2 : hx > 0 ? r.x : r.x + r.w - w,
    y: m.centre || hy === 0 ? r.y + (r.h - h) / 2 : hy > 0 ? r.y : r.y + r.h - h,
    w, h
  }
}

/** Rectángulo que nace al arrastrar de a hasta b. */
export const dragRect = (a: Pt, b: Pt, m: Mods): Rect => {
  let w = b.x - a.x, h = b.y - a.y
  if (m.ratio) {
    const s = Math.max(Math.abs(w), Math.abs(h))
    w = w < 0 ? -s : s
    h = h < 0 ? -s : s
  }
  return norm(m.centre ? { x: a.x - w, y: a.y - h, w: 2 * w, h: 2 * h } : { x: a.x, y: a.y, w, h })
}

/** Acerca b al ángulo múltiplo de 45° más próximo visto desde a. */
export const snapAngle = (a: Pt, b: Pt): Pt => {
  const an = Math.round(Math.atan2(b.y - a.y, b.x - a.x) / (Math.PI / 4)) * (Math.PI / 4)
  const ux = Math.cos(an), uy = Math.sin(an), l = (b.x - a.x) * ux + (b.y - a.y) * uy
  return { x: a.x + ux * l, y: a.y + uy * l }
}

/** Ramer-Douglas-Peucker sin recursión: quita puntos que no cambian el trazo. */
export const simplify = (pts: readonly Pt[], tol: number): Pt[] => {
  if (pts.length < 3) return [...pts]
  const keep = new Uint8Array(pts.length), stack: [number, number][] = [[0, pts.length - 1]]
  keep[0] = keep[pts.length - 1] = 1
  for (let s = stack.pop(); s; s = stack.pop()) {
    let far = 0, at = -1
    for (let i = s[0] + 1; i < s[1]; i++) {
      const d = segDistance(pts[i]!, pts[s[0]]!, pts[s[1]]!)
      if (d > far) { far = d; at = i }
    }
    if (at > 0 && far > tol) { keep[at] = 1; stack.push([s[0], at], [at, s[1]]) }
  }
  return pts.filter((_, i) => keep[i])
}

/** Tamaño del resultado: recorte, giro y escala. */
export const outputSize = (d: Doc): { width: number; height: number } => {
  const w = Math.max(1, Math.round(d.crop.w * d.scale)), h = Math.max(1, Math.round(d.crop.h * d.scale))
  return d.turns % 2 ? { width: h, height: w } : { width: w, height: h }
}

/** Mantiene el recorte dentro de la imagen, en píxeles enteros. */
export const clampCrop = (r: Rect, width: number, height: number): Rect => {
  const n = norm(r)
  const x0 = Math.min(width - 1, Math.max(0, Math.round(n.x))), y0 = Math.min(height - 1, Math.max(0, Math.round(n.y)))
  const x1 = Math.min(width, Math.max(x0 + 1, Math.round(n.x + n.w))), y1 = Math.min(height, Math.max(y0 + 1, Math.round(n.y + n.h)))
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }
}

/** Gira el resultado. Textos, globos y sellos siguen derechos para el que mira, así que su caja cambia de lado. */
export const rotateDoc = (d: Doc, by: 1 | -1): Doc => ({
  ...d,
  turns: ((d.turns + by + 4) % 4) as Turns,
  objs: d.objs.map(o => o.t === 'text' || o.t === 'callout' || o.t === 'stamp'
    ? { ...o, x: o.x + (o.w - o.h) / 2, y: o.y + (o.h - o.w) / 2, w: o.h, h: o.w }
    : o)
})
