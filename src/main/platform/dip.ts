import type { Display, Rectangle } from 'electron'
import type { Rect } from '../../shared/doc'
import { mainMonitor } from '../capture/geometry'

/** Conversión donde el sistema no ofrece una: usa el monitor que contiene la mayor parte del rectángulo. */
export function toDip(r: Rect, displays: Display[], physical: (d: Display) => Rect): Rectangle {
  const rects = displays.map(physical), i = mainMonitor(r, rects) ?? 0, d = displays[i]!, o = rects[i]!, s = d.scaleFactor
  return {
    x: Math.round(d.bounds.x + (r.x - o.x) / s), y: Math.round(d.bounds.y + (r.y - o.y) / s),
    width: Math.round(r.w / s), height: Math.round(r.h / s)
  }
}
