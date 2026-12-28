// Qué se ve de cada ventana en la imagen congelada. Lo usan main y la capa: la lista viene de arriba hacia abajo.
import type { Pt, Rect } from './doc'
import type { WindowInfo } from './types'

const holds = (r: Rect, p: Pt): boolean => p.x >= r.x && p.y >= r.y && p.x < r.x + r.w && p.y < r.y + r.h
const overlap = (a: Rect, b: Rect): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h

/** La de más arriba en ese punto, sea de quien sea. */
export const topAt = (list: readonly WindowInfo[], p: Pt): WindowInfo | null => list.find(w => holds(w.bounds, p)) ?? null

/** La que se puede elegir en ese punto. Una captura fijada deja elegir lo de abajo; Completa no: es lo que se está viendo. */
export function windowAt(list: readonly WindowInfo[], p: Pt): WindowInfo | null {
  const w = list.find(x => x.own !== 'pin' && holds(x.bounds, p))
  return w && !w.own ? w : null
}

/** Algo ajeno le tapa una parte. Sus propios diálogos y los menús de su programa no cuentan: son parte de lo que se ve. */
export const isCovered = (w: WindowInfo, list: readonly WindowInfo[]): boolean =>
  list.some(o => o.z < w.z && o.root !== w.id && !(o.menu && o.app === w.app) && overlap(o.bounds, w.bounds))

/** Por qué salió solo lo que se veía de una ventana que no se dejó copiar aparte. */
export const partialNote = (w: WindowInfo, list: readonly WindowInfo[]): string => isCovered(w, list)
  ? 'Ese programa no dejó copiar la ventana entera: salió como se veía, con lo que la tapaba. Traela al frente y probá de nuevo.'
  : 'Ese programa no dejó copiar la ventana entera: salió solo la parte que entraba en el monitor.'
