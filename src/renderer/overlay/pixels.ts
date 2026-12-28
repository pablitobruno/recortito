import type { Pt, Rect } from '../../shared/doc'
import type { Pixels } from '../../shared/types'
import type { Rgb } from './color'

/** Copia `from` sobre `to`; lo que cae afuera se descarta. */
export function paste(to: Pixels, from: Pixels, x: number, y: number): void {
  const x0 = Math.max(0, x), x1 = Math.min(to.width, x + from.width)
  if (x1 <= x0) return
  for (let row = Math.max(0, -y); row < from.height && y + row < to.height; row++) {
    const at = (row * from.width + x0 - x) * 4
    to.data.set(from.data.subarray(at, at + (x1 - x0) * 4), ((y + row) * to.width + x0) * 4)
  }
}

export const copy = (px: Pixels): Pixels => ({ width: px.width, height: px.height, data: px.data.slice() })

export function colorAt(px: Pixels, p: Pt): Rgb {
  const i = (p.y * px.width + p.x) * 4
  return { r: px.data[i] ?? 0, g: px.data[i + 1] ?? 0, b: px.data[i + 2] ?? 0 }
}

/** Recorte con la forma del trazo. Afuera los píxeles quedan en cero: no viaja nada que el usuario no eligió. */
export function cutShape(px: Pixels, shape: Path2D, box: Rect): Pixels {
  const ctx = new OffscreenCanvas(box.w, box.h).getContext('2d')
  if (!ctx) throw new Error('No se pudo recortar por falta de memoria gráfica. Cerrá otras ventanas y probá de nuevo.')
  ctx.translate(-box.x, -box.y)
  ctx.fill(shape)
  const mask = ctx.getImageData(0, 0, box.w, box.h).data, data = new Uint8Array(box.w * box.h * 4)
  for (let y = 0; y < box.h; y++) {
    let to = y * box.w * 4, from = ((box.y + y) * px.width + box.x) * 4
    for (let x = 0; x < box.w; x++, to += 4, from += 4) {
      const a = mask[to + 3]!
      if (!a) continue
      data[to] = px.data[from]!
      data[to + 1] = px.data[from + 1]!
      data[to + 2] = px.data[from + 2]!
      data[to + 3] = a
    }
  }
  return { width: box.w, height: box.h, data }
}
