import type { Obj, Rect } from '../../shared/doc'
import { context, type BaseImage, type Ctx } from './base'
import { opaque } from './color'
import { intersect, outward, type Turns } from './geometry'

export type Redaction = Extract<Obj, { t: 'redact' }>
/** Dibuja en ctx, en píxeles de imagen, la base y lo que está debajo de la zona. */
export type PaintBelow = (ctx: Ctx, area: Rect) => void

// Con celdas más chicas el texto común se podría reconstruir.
const MIN_CELL = 6
const MAX_CELL = 256
export const cellSize = (strength: number): number => Math.min(MAX_CELL, Math.max(MIN_CELL, Math.round(strength)))

/**
 * Promedio exacto de cada celda, leído de memoria. Es lo único que sale de la zona:
 * tanto el pixelado como el desenfoque se dibujan solo a partir de estos valores.
 */
export const averages = (data: ArrayLike<number>, stride: number, area: Rect, cell: number, allOpaque: boolean): ImageData => {
  const cw = Math.ceil(area.w / cell), ch = Math.ceil(area.h / cell), out = new ImageData(cw, ch), d = out.data
  const r = new Float64Array(cw), g = new Float64Array(cw), b = new Float64Array(cw), a = new Float64Array(cw)
  for (let cy = 0; cy < ch; cy++) {
    r.fill(0); g.fill(0); b.fill(0); a.fill(0)
    const y0 = cy * cell, y1 = Math.min(area.h, y0 + cell)
    for (let y = y0; y < y1; y++) {
      let i = ((area.y + y) * stride + area.x) * 4
      for (let cx = 0; cx < cw; cx++) {
        const n = Math.min(cell, area.w - cx * cell)
        let sr = 0, sg = 0, sb = 0, sa = 0
        if (allOpaque) {
          for (let x = 0; x < n; x++, i += 4) { sr += data[i]!; sg += data[i + 1]!; sb += data[i + 2]! }
          sa = n
        } else {
          for (let x = 0; x < n; x++, i += 4) {
            const w = data[i + 3]! / 255
            sr += data[i]! * w; sg += data[i + 1]! * w; sb += data[i + 2]! * w; sa += w
          }
        }
        r[cx]! += sr; g[cx]! += sg; b[cx]! += sb; a[cx]! += sa
      }
    }
    for (let cx = 0; cx < cw; cx++) {
      const o = (cy * cw + cx) * 4, w = a[cx]!, n = Math.min(cell, area.w - cx * cell) * (y1 - y0)
      if (w === 0) continue
      d[o] = Math.round(r[cx]! / w); d[o + 1] = Math.round(g[cx]! / w); d[o + 2] = Math.round(b[cx]! / w)
      d[o + 3] = Math.round(255 * w / n)
    }
  }
  return out
}

type Patch = { base: BaseImage; turns: Turns; below: readonly unknown[]; canvas: OffscreenCanvas }
// Los objetos son inmutables: si los de abajo son los mismos, el resultado también.
const cache = new WeakMap<Redaction, Patch>()

const patch = (o: Redaction, area: Rect, base: BaseImage, turns: Turns, below: readonly unknown[], paint: PaintBelow): OffscreenCanvas => {
  const old = cache.get(o)
  if (old && old.base === base && old.turns === turns && old.below.length === below.length && old.below.every((v, i) => v === below[i])) return old.canvas
  const cell = cellSize(o.strength)
  let cells: ImageData
  if (below.length === 0) cells = averages(base.pixels.data, base.width, area, cell, base.opaque)
  else {
    const ctx = context(area.w, area.h, { willReadFrequently: true })
    ctx.translate(-area.x, -area.y)
    paint(ctx, area)
    cells = averages(ctx.getImageData(0, 0, area.w, area.h).data, area.w, { x: 0, y: 0, w: area.w, h: area.h }, cell, base.opaque)
    ctx.canvas.width = ctx.canvas.height = 0
  }
  const small = context(cells.width, cells.height, { willReadFrequently: true })
  small.putImageData(cells, 0, 0)
  cache.set(o, { base, turns, below, canvas: small.canvas })
  return small.canvas
}

/** Siempre cubre píxeles enteros: un borde a medias dejaría ver una parte del original. */
export const drawRedaction = (ctx: Ctx, o: Redaction, base: BaseImage, turns: Turns, below: readonly unknown[], paint: PaintBelow): void => {
  const area = intersect(outward(o), { x: 0, y: 0, w: base.width, h: base.height })
  if (area.w === 0 || area.h === 0) return
  if (o.mode === 'solid') {
    ctx.fillStyle = opaque(o.color)
    ctx.fillRect(area.x, area.y, area.w, area.h)
    return
  }
  const cells = patch(o, area, base, turns, below, paint), cell = cellSize(o.strength)
  // Con zonas transparentes lo original asomaría por detrás del promedio.
  if (!base.opaque) ctx.clearRect(area.x, area.y, area.w, area.h)
  ctx.imageSmoothingEnabled = o.mode === 'blur'
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(cells, 0, 0, area.w / cell, area.h / cell, area.x, area.y, area.w, area.h)
}
