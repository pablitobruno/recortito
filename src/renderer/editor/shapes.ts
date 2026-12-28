import type { Obj, Pt, Rect, StampKind } from '../../shared/doc'
import type { BaseImage, Ctx } from './base'
import { contrast, DARK, LIGHT, luminance, rgb, scaled } from './color'
import { box, headLength, undoTurns, type Turns } from './geometry'
import { baseline, layout, lineHeight, padding, uprightBox, useFont, type TextObj } from './text'

type Has<O, T> = O extends Obj ? (T extends O['t'] ? O : never) : never
/** Miembro de Obj que incluye ese tipo; Extract no sirve porque algunos agrupan dos. */
type Of<T extends Obj['t']> = Has<Obj, T>

/** Curva suave que pasa cerca de todos los puntos. */
const trace = (ctx: Ctx, p: readonly Pt[]): void => {
  ctx.beginPath()
  ctx.moveTo(p[0]!.x, p[0]!.y)
  for (let i = 1; i < p.length - 1; i++) ctx.quadraticCurveTo(p[i]!.x, p[i]!.y, (p[i]!.x + p[i + 1]!.x) / 2, (p[i]!.y + p[i + 1]!.y) / 2)
  ctx.lineTo(p.at(-1)!.x, p.at(-1)!.y)
}

/** Con grosor impar, medio píxel de corrimiento deja el borde nítido. */
const half = (width: number): number => (Math.round(width) % 2 ? 0.5 : 0)

export const drawBox = (ctx: Ctx, o: Of<'rect' | 'ellipse'>): void => {
  const b = box(o), d = half(o.width)
  ctx.beginPath()
  if (o.t === 'rect') ctx.rect(b.x + d, b.y + d, b.w, b.h)
  else ctx.ellipse(b.x + b.w / 2, b.y + b.h / 2, b.w / 2, b.h / 2, 0, 0, 2 * Math.PI)
  if (o.fill) { ctx.fillStyle = o.fill; ctx.fill() }
  ctx.stroke()
}

export const drawLine = (ctx: Ctx, o: Of<'line'>): void => {
  const dx = o.a.x === o.b.x ? half(o.width) : 0, dy = o.a.y === o.b.y ? half(o.width) : 0
  ctx.beginPath()
  ctx.moveTo(o.a.x + dx, o.a.y + dy)
  ctx.lineTo(o.b.x + dx, o.b.y + dy)
  ctx.stroke()
}

/** Una sola figura: cola fina que se ensancha y punta con la base hundida. */
export const drawArrow = (ctx: Ctx, o: Of<'arrow'>): void => {
  const len = Math.hypot(o.b.x - o.a.x, o.b.y - o.a.y)
  if (len < 0.5) return
  const ux = (o.b.x - o.a.x) / len, uy = (o.b.y - o.a.y) / len
  // El trazo que redondea las esquinas suma su mitad hacia afuera: se descuenta para que la punta caiga justo en b.
  const round = Math.min(o.width * 0.45, len * 0.1), r = round / 2
  const head = headLength(o.width, len), wing = head * 0.46, neck = o.width * 0.58, tail = o.width * 0.33, tip = len - r * 1.6
  const at = (along: number, side: number): [number, number] => [o.a.x + ux * along - uy * side, o.a.y + uy * along + ux * side]
  const k = Math.min(1, head / (o.width * 2.2)), back = len - head
  ctx.beginPath()
  ctx.moveTo(...at(r, -Math.max(0.1, tail * k - r)))
  ctx.lineTo(...at(back + head * 0.16, -Math.max(0.1, neck * k - r)))
  ctx.lineTo(...at(back + r, -(wing - r)))
  ctx.lineTo(...at(tip, 0))
  ctx.lineTo(...at(back + r, wing - r))
  ctx.lineTo(...at(back + head * 0.16, Math.max(0.1, neck * k - r)))
  ctx.lineTo(...at(r, Math.max(0.1, tail * k - r)))
  ctx.closePath()
  ctx.lineWidth = round
  ctx.fill()
  ctx.stroke()
}

export const drawPen = (ctx: Ctx, o: Of<'pen'>): void => {
  trace(ctx, o.pts)
  ctx.stroke()
}

const darkness = new WeakMap<Of<'highlight'>, boolean>()
/** Sobre fondo oscuro, multiplicar no se ve: ahí el resaltador aclara en vez de oscurecer. */
const overDark = (o: Of<'highlight'>, base: BaseImage): boolean => {
  const known = darkness.get(o)
  if (known !== undefined) return known
  const { data } = base.pixels, seen: number[] = [], b = box(o), h = o.width / 3
  for (let i = 0; i < 40; i++) {
    const along = (i / 39) * (o.pts.length - 1), k = Math.min(o.pts.length - 1, Math.floor(along))
    const p = o.pts[k]!, q = o.pts[Math.min(o.pts.length - 1, k + 1)]!, f = along - k
    const x = Math.round(p.x + (q.x - p.x) * f), y = Math.round(p.y + (q.y - p.y) * f + (b.h < o.width ? ((i % 3) - 1) * h : 0))
    if (x < 0 || y < 0 || x >= base.width || y >= base.height) continue
    const j = (y * base.width + x) * 4
    seen.push(luminance(data[j]!, data[j + 1]!, data[j + 2]!))
  }
  seen.sort((x, y) => x - y)
  const dark = seen.length > 0 && seen[seen.length >> 1]! < 0.12
  darkness.set(o, dark)
  return dark
}

export const drawHighlight = (ctx: Ctx, o: Of<'highlight'>, base: BaseImage): void => {
  const dark = overDark(o, base)
  ctx.globalCompositeOperation = dark ? 'screen' : 'multiply'
  if (dark) ctx.strokeStyle = scaled(o.color, 0.5)
  ctx.lineCap = o.pts.length === 1 ? 'round' : 'butt'
  trace(ctx, o.pts)
  ctx.stroke()
}

/** Corre el dibujo al centro de la caja y lo deja derecho para quien mira el resultado girado. */
const upright = (ctx: Ctx, r: Rect, turns: Turns): Rect => {
  const c = { x: r.x + r.w / 2, y: r.y + r.h / 2 }, t = undoTurns(turns), u = uprightBox(r, turns)
  const k = t === 0 ? 1 : t === 2 ? -1 : 0, n = t === 1 ? 1 : t === 3 ? -1 : 0
  ctx.transform(k, n, -n, k, c.x, c.y)
  return { x: -u.w / 2, y: -u.h / 2, w: u.w, h: u.h }
}

const drawLines = (ctx: Ctx, o: TextObj, r: Rect, turns: Turns, halo = ''): void => {
  const lines = layout(o, turns), pad = padding(o), step = lineHeight(o.size), base = baseline(o)
  useFont(ctx, o)
  ctx.textBaseline = 'alphabetic'
  ctx.textAlign = o.t === 'callout' ? 'center' : 'left'
  const x = o.t === 'callout' ? r.x + r.w / 2 : r.x + pad.x
  const y = o.t === 'callout' ? r.y + (r.h - lines.length * step) / 2 : r.y + pad.y
  if (halo) {
    ctx.strokeStyle = halo
    ctx.lineWidth = Math.max(2, o.size * 0.17)
    lines.forEach((l, i) => ctx.strokeText(l.trimEnd(), x, y + i * step + base))
  }
  lines.forEach((l, i) => ctx.fillText(l.trimEnd(), x, y + i * step + base))
}

export const drawText = (ctx: Ctx, o: Of<'text'>, turns: Turns): void => {
  if (o.background) {
    ctx.fillStyle = o.background
    ctx.beginPath()
    ctx.roundRect(o.x, o.y, o.w, o.h, Math.min(o.size * 0.3, o.w / 2, o.h / 2))
    ctx.fill()
    ctx.fillStyle = o.color
  }
  // Sin fondo, un borde de contraste lo mantiene legible sobre cualquier imagen.
  drawLines(ctx, o, upright(ctx, o, turns), turns, o.background ? '' : contrast(o.color))
}

const TAIL_BASE = 0.5
export const drawCallout = (ctx: Ctx, o: Of<'callout'>, turns: Turns): void => {
  const cx = o.x + o.w / 2, cy = o.y + o.h / 2, dx = o.tail.x - cx, dy = o.tail.y - cy, len = Math.hypot(dx, dy)
  const outside = o.tail.x < o.x || o.tail.y < o.y || o.tail.x > o.x + o.w || o.tail.y > o.y + o.h
  const shape = new Path2D()
  shape.roundRect(o.x, o.y, o.w, o.h, Math.min(o.size * 0.55, o.w / 2, o.h / 2))
  if (outside) {
    // La cola nace del costado que mira al destino, no del centro, para que no se afine demasiado.
    const side = Math.abs(dx) / o.w > Math.abs(dy) / o.h
    const b = Math.min(o.size * TAIL_BASE, (side ? o.h : o.w) * 0.3), inset = Math.min(o.size * 0.55, o.w / 2, o.h / 2) + b
    const slide = (v: number, from: number, size: number): number => size <= 2 * inset ? from + size / 2 : Math.min(from + size - inset, Math.max(from + inset, v))
    const root = side
      ? { x: dx > 0 ? o.x + o.w - 1 : o.x + 1, y: slide(cy + (dy * (o.w / 2)) / Math.abs(dx), o.y, o.h) }
      : { x: slide(cx + (dx * (o.h / 2)) / Math.abs(dy), o.x, o.w), y: dy > 0 ? o.y + o.h - 1 : o.y + 1 }
    const tail = new Path2D()
    if (side) { tail.moveTo(root.x, root.y - b); tail.lineTo(o.tail.x, o.tail.y); tail.lineTo(root.x, root.y + b) }
    else { tail.moveTo(root.x - b, root.y); tail.lineTo(o.tail.x, o.tail.y); tail.lineTo(root.x + b, root.y) }
    tail.closePath()
    ctx.lineWidth = Math.min(3, len * 0.05)
    ctx.fill(tail)
    ctx.stroke(tail)
  }
  ctx.fill(shape)
  ctx.fillStyle = contrast(o.color)
  drawLines(ctx, o, upright(ctx, o, turns), turns)
}

export const drawStep = (ctx: Ctx, o: Of<'step'>, n: number, turns: Turns): void => {
  const r = upright(ctx, box(o), turns), label = String(n), ink = contrast(o.color)
  ctx.beginPath()
  ctx.arc(0, 0, -r.x, 0, 2 * Math.PI)
  ctx.fillStyle = rim(o.color)
  ctx.fill()
  ctx.beginPath()
  ctx.arc(0, 0, o.r * 0.9, 0, 2 * Math.PI)
  ctx.fillStyle = o.color
  ctx.fill()
  ctx.fillStyle = ink
  useFont(ctx, { size: o.r * [1.15, 1.15, 0.98, 0.75][Math.min(3, label.length)]!, font: '"Segoe UI", system-ui, sans-serif', bold: true })
  ctx.textAlign = 'center'
  ctx.textBaseline = 'alphabetic'
  const m = ctx.measureText(label)
  ctx.fillText(label, (m.actualBoundingBoxLeft - m.actualBoundingBoxRight) / 2, (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2)
}

const brightness = (color: string): number => {
  const { r, g, b } = rgb(color)
  return luminance(r, g, b)
}
/** Borde que separa del fondo: claro, salvo que el propio color ya lo sea. */
const rim = (color: string): string => brightness(color) > 0.8 ? DARK : LIGHT

const polygon = (pts: readonly (readonly [number, number])[]): Path2D => {
  const p = new Path2D()
  pts.forEach(([x, y], i) => i ? p.lineTo(x, y) : p.moveTo(x, y))
  p.closePath()
  return p
}
const star = (): Path2D => polygon(Array.from({ length: 10 }, (_, i) => {
  const a = (i * Math.PI) / 5 - Math.PI / 2, r = i % 2 ? 21 : 45
  return [Math.cos(a) * r, 3 + Math.sin(a) * r] as const
}))
const pointer = (): Path2D => polygon([[-26, -44], [-26, 30], [-9, 15], [2, 41], [15, 35.5], [4, 10], [27, 9]])

/** Sellos en una caja de 100 × 100 centrada en el origen. */
const stamps: Record<StampKind, (ctx: Ctx, color: string, ink: string) => void> = {
  check: (ctx, color, ink) => { disc(ctx, color); strokes(ctx, ink, 11, [[-22, 2], [-7, 17], [23, -15]]) },
  cross: (ctx, color, ink) => { disc(ctx, color); strokes(ctx, ink, 11, [[-17, -17], [17, 17]], [[17, -17], [-17, 17]]) },
  question: (ctx, color, ink) => {
    disc(ctx, color)
    ctx.strokeStyle = ink
    ctx.lineWidth = 10
    ctx.beginPath()
    ctx.moveTo(-14, -12)
    ctx.bezierCurveTo(-14, -34, 16, -33, 15, -13)
    ctx.bezierCurveTo(14.5, -2, 0, -2, 0, 10)
    ctx.stroke()
    dot(ctx, ink, 0, 25, 6.2)
  },
  warning: (ctx, color, ink) => {
    const p = polygon([[0, -33], [36, 31], [-36, 31]])
    outlined(ctx, p, color, 22, rim(color))
    outlined(ctx, p, color, 14, color)
    strokes(ctx, ink, 10, [[0, -13], [0, 8]])
    dot(ctx, ink, 0, 24, 5.8)
  },
  star: (ctx, color) => { const p = star(); outlined(ctx, p, color, 12, rim(color)); outlined(ctx, p, color, 5, color) },
  cursor: (ctx, color) => { const p = pointer(); outlined(ctx, p, color, 11, rim(color)); outlined(ctx, p, color, 3, color) }
}
const dot = (ctx: Ctx, color: string, x: number, y: number, r: number): void => {
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.arc(x, y, r, 0, 2 * Math.PI)
  ctx.fill()
}
const disc = (ctx: Ctx, color: string): void => { dot(ctx, rim(color), 0, 0, 50); dot(ctx, color, 0, 0, 45.5) }
const strokes = (ctx: Ctx, color: string, width: number, ...paths: (readonly [number, number])[][]): void => {
  ctx.strokeStyle = color
  ctx.lineWidth = width
  ctx.beginPath()
  for (const path of paths) path.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))
  ctx.stroke()
}
const outlined = (ctx: Ctx, p: Path2D, fill: string, width: number, stroke: string): void => {
  ctx.fillStyle = fill
  ctx.strokeStyle = stroke
  ctx.lineWidth = width
  ctx.stroke(p)
  ctx.fill(p)
}

export const drawStamp = (ctx: Ctx, o: Of<'stamp'>, turns: Turns): void => {
  const r = upright(ctx, box(o), turns)
  if (r.w < 0.5 || r.h < 0.5) return
  ctx.scale(r.w / 100, r.h / 100)
  stamps[o.kind](ctx, o.color, contrast(o.color))
}
