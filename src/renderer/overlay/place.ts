// Dónde va cada panel flotante alrededor de la selección. Todo en píxeles CSS.
import type { Pt, Rect } from '../../shared/doc'
import type { Size } from './pick'

const MARGIN = 8
const clamp = (v: number, min: number, max: number): number => Math.max(min, Math.min(v, Math.max(min, max)))
export type Side = 'below' | 'above' | 'right' | 'left' | 'inside'
export type Spot = Pt & { side: Side }

interface Options {
  gap?: number
  /** Lugar que ocupa la etiqueta de medidas arriba de la selección. */
  label?: number
  order?: readonly Side[]
}

/** Prueba los lados en orden; si no entra en ninguno, va adentro, contra el borde de abajo. Nunca sale de la pantalla. */
export function placeNear(sel: Rect, box: Size, view: Size, { gap = 10, label = 0, order = ['below', 'above', 'right', 'left'] }: Options = {}): Spot {
  const x = clamp(sel.x + (sel.w - box.w) / 2, MARGIN, view.w - box.w - MARGIN)
  const y = clamp(sel.y + sel.h - box.h, MARGIN, view.h - box.h - MARGIN)
  const spots: Record<Side, Pt> = {
    below: { x, y: sel.y + sel.h + gap },
    above: { x, y: sel.y - gap - label - box.h },
    right: { x: sel.x + sel.w + gap, y },
    left: { x: sel.x - gap - box.w, y },
    inside: { x: clamp(x, sel.x + gap, sel.x + sel.w - box.w - gap), y: clamp(sel.y + sel.h - gap - box.h, MARGIN, view.h - box.h - MARGIN) }
  }
  const room = (p: Pt): boolean => p.x >= MARGIN && p.y >= MARGIN && p.x + box.w <= view.w - MARGIN && p.y + box.h <= view.h - MARGIN
  const side = order.find(s => room(spots[s])) ?? 'inside', at = spots[side]
  return { x: clamp(at.x, MARGIN, view.w - box.w - MARGIN), y: clamp(at.y, MARGIN, view.h - box.h - MARGIN), side }
}

/** La lupa va abajo a la derecha del puntero y cambia de lado antes de salirse. */
export function placeLoupe(p: Pt, box: Size, view: Size, away = 20): Pt {
  const x = p.x + away + box.w + MARGIN <= view.w ? p.x + away : p.x - away - box.w
  const y = p.y + away + box.h + MARGIN <= view.h ? p.y + away : p.y - away - box.h
  return { x: clamp(x, MARGIN, view.w - box.w - MARGIN), y: clamp(y, MARGIN, view.h - box.h - MARGIN) }
}

/** Caja centrada con la proporción de la imagen, para lo que no entra en su lugar de la pantalla. */
export function placeLoose(image: Size, view: Size, k: number, below = 84): Rect {
  const w = view.w - 96, h = view.h - 48 - below, f = Math.min(1 / k, w / image.w, h / image.h)
  const size = { w: image.w * f, h: image.h * f }
  return { x: Math.round((view.w - size.w) / 2), y: Math.round(48 + (h - size.h) / 2), ...size }
}
