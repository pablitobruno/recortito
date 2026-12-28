// Qué se elige con cada gesto. Todo en píxeles físicos relativos al monitor.
import type { Pt, Rect } from '../../shared/doc'
import type { WindowInfo } from '../../shared/types'
import { isCovered, windowAt } from '../../shared/windows'
import { intersect } from '../editor/geometry'

export { partialNote, topAt, windowAt } from '../../shared/windows'

export type Size = { w: number; h: number }

export const clampPt = (p: Pt, s: Size): Pt => ({ x: Math.min(s.w - 1, Math.max(0, p.x)), y: Math.min(s.h - 1, Math.max(0, p.y)) })

/** Los dos píxeles de las puntas quedan incluidos: así se llega al último de la pantalla. */
export const span = (a: Pt, b: Pt): Rect =>
  ({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x) + 1, h: Math.abs(a.y - b.y) + 1 })

/** Corre las dos puntas juntas sin que ninguna salga del monitor. */
export function slide(a: Pt, b: Pt, d: Pt, s: Size): [Pt, Pt] {
  const r = span(a, b)
  const x = Math.min(s.w - r.x - r.w, Math.max(-r.x, d.x)), y = Math.min(s.h - r.y - r.h, Math.max(-r.y, d.y))
  return [{ x: a.x + x, y: a.y + y }, { x: b.x + x, y: b.y + y }]
}

export const moveRect = (r: Rect, d: Pt, s: Size): Rect =>
  ({ ...r, x: Math.min(s.w - r.w, Math.max(0, r.x + d.x)), y: Math.min(s.h - r.h, Math.max(0, r.y + d.y)) })

export const visiblePart = (r: Rect, s: Size): Rect | null => {
  const v = intersect(r, { x: 0, y: 0, ...s })
  return v.w > 0 && v.h > 0 ? v : null
}
export const fits = (r: Rect, s: Size): boolean => r.x >= 0 && r.y >= 0 && r.x + r.w <= s.w && r.y + r.h <= s.h

/** La imagen congelada ya la muestra entera. */
export const isUncovered = (w: WindowInfo, list: readonly WindowInfo[], s: Size): boolean =>
  fits(w.bounds, s) && !isCovered(w, list)

/** Ventana a la que pertenece una región, para el nombre del archivo y el historial: la que está en su centro. */
export const ownerOf = (list: readonly WindowInfo[], r: Rect): WindowInfo | null =>
  windowAt(list, { x: Math.floor(r.x + r.w / 2), y: Math.floor(r.y + r.h / 2) })
