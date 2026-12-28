import type { Rect } from '../../shared/doc'
import type { CursorPatch, WindowInfo } from '../../shared/types'
import { isCovered } from '../../shared/windows'
import { contains, crop, intersect } from '../platform/pixels'

const area = (r: Rect | null): number => r ? r.w * r.h : 0

/** Monitor que contiene la mayor parte del rectángulo. null si no toca ninguno. */
export function mainMonitor(r: Rect, monitors: Rect[]): number | null {
  let best: number | null = null, top = 0
  monitors.forEach((m, i) => { const a = area(intersect(m, r)); if (a > top) { top = a; best = i } })
  return best
}

/** La última región, ajustada a los monitores que hay ahora. */
export function clampRegion(r: Rect | null, monitors: Rect[]): { monitor: number; region: Rect } | null {
  if (!r) return null
  const monitor = mainMonitor(r, monitors)
  return monitor === null ? null : { monitor, region: intersect(monitors[monitor]!, r)! }
}

export const relative = (r: Rect, to: Rect): Rect => ({ x: r.x - to.x, y: r.y - to.y, w: r.w, h: r.h })

/** Ventanas que se ven en ese monitor, en coordenadas relativas a él. Pueden salirse de sus bordes. */
export const windowsOn = (list: WindowInfo[], monitor: Rect): WindowInfo[] =>
  list.filter(w => intersect(w.bounds, monitor)).map(w => ({ ...w, bounds: relative(w.bounds, monitor) }))

/** Parte del puntero que cae en el monitor, relativa a él. */
export function cursorOn(c: CursorPatch | null, monitor: Rect): CursorPatch | null {
  if (!c) return null
  const r = intersect({ x: c.x, y: c.y, w: c.width, h: c.height }, monitor)
  if (!r) return null
  const px = crop(c, { x: r.x - c.x, y: r.y - c.y, w: r.w, h: r.h })
  return px && { ...px, x: r.x - monitor.x, y: r.y - monitor.y }
}

/** true si la imagen congelada muestra la ventana entera: está dentro de un monitor y nada ajeno la tapa. */
export const isUncovered = (w: WindowInfo, list: WindowInfo[], monitors: Rect[]): boolean =>
  monitors.some(m => contains(m, w.bounds)) && !isCovered(w, list)
