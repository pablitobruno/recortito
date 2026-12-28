import type { Rect } from '../../shared/doc'
import type { Pixels } from '../../shared/types'

/** Tope razonable: 16 K x 16 K entra en un lienzo de Chromium y ocupa 1 GB. */
export const MAX_SIDE = 32767
export const MAX_AREA = 16384 * 16384

/** Memoria propia y del tamaño justo: al cruzar procesos se copia el ArrayBuffer entero, no solo la vista. */
export const allocPixels = (width: number, height: number): Pixels =>
  ({ width, height, data: new Uint8Array(width * height * 4) })

/** BGRA a RGBA (y al revés) en el lugar. Con `opaque` fuerza alfa 255, que GDI deja en cero. */
export function swapRB(data: Uint8Array, opaque = true): Uint8Array {
  const p = new Uint32Array(data.buffer, data.byteOffset, data.byteLength >> 2)
  const or = opaque ? 0xff000000 : 0
  for (let i = 0; i < p.length; i++) {
    const v = p[i]!
    p[i] = (v & 0xff00ff00) | ((v & 0xff) << 16) | ((v >>> 16) & 0xff) | or
  }
  return data
}

export function intersect(a: Rect, b: Rect): Rect | null {
  const x = Math.max(a.x, b.x), y = Math.max(a.y, b.y)
  const w = Math.min(a.x + a.w, b.x + b.w) - x, h = Math.min(a.y + a.h, b.y + b.h) - y
  return w > 0 && h > 0 ? { x, y, w, h } : null
}

export const contains = (outer: Rect, inner: Rect): boolean =>
  inner.x >= outer.x && inner.y >= outer.y && inner.x + inner.w <= outer.x + outer.w && inner.y + inner.h <= outer.y + outer.h

/** Copia `src` sobre `dst` con la esquina en (x, y); lo que queda afuera se descarta. */
export function paste(dst: Pixels, src: Pixels, x: number, y: number): void {
  const r = intersect({ x: 0, y: 0, w: dst.width, h: dst.height }, { x, y, w: src.width, h: src.height })
  if (!r) return
  for (let row = 0; row < r.h; row++) {
    const from = ((r.y - y + row) * src.width + (r.x - x)) * 4
    dst.data.set(src.data.subarray(from, from + r.w * 4), ((r.y + row) * dst.width + r.x) * 4)
  }
}

/** Recorte propio, limitado a la imagen. null si no queda nada. */
export function crop(src: Pixels, area: Rect): Pixels | null {
  const r = intersect({ x: 0, y: 0, w: src.width, h: src.height }, area)
  if (!r) return null
  const out = allocPixels(r.w, r.h)
  for (let row = 0; row < r.h; row++) {
    const from = ((r.y + row) * src.width + r.x) * 4
    out.data.set(src.data.subarray(from, from + r.w * 4), row * r.w * 4)
  }
  return out
}

/** Las ventanas protegidas o sin contenido salen todas negras. */
export function isBlack(px: Pixels): boolean {
  const p = new Uint32Array(px.data.buffer, px.data.byteOffset, px.data.byteLength >> 2)
  for (let i = 0; i < p.length; i++) if (p[i]! & 0xffffff) return false
  return true
}

export const union = (rects: Rect[]): Rect => {
  const x = Math.min(...rects.map(r => r.x)), y = Math.min(...rects.map(r => r.y))
  return { x, y, w: Math.max(...rects.map(r => r.x + r.w)) - x, h: Math.max(...rects.map(r => r.y + r.h)) - y }
}

/** Une imágenes ubicadas en el escritorio virtual. Los huecos entre monitores quedan negros y opacos. */
export function compose(parts: { bounds: Rect; frame: Pixels }[]): { bounds: Rect; frame: Pixels } {
  const bounds = union(parts.map(p => p.bounds))
  if (bounds.w > MAX_SIDE || bounds.h > MAX_SIDE || bounds.w * bounds.h > MAX_AREA) {
    throw new Error('La unión de todos los monitores es demasiado grande para una sola imagen. Capturá cada monitor por separado.')
  }
  const frame = allocPixels(bounds.w, bounds.h)
  new Uint32Array(frame.data.buffer).fill(0xff000000)
  for (const p of parts) paste(frame, p.frame, p.bounds.x - bounds.x, p.bounds.y - bounds.y)
  return { bounds, frame }
}
