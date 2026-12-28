// Imágenes más grandes que lo que admite un motor: tiras solapadas y unión sin repetidos.
import type { Rect } from '../../shared/doc'
import type { RawLine, Word } from './layout'

export function strips(width: number, height: number, max: number, overlap: number): Rect[] {
  const cuts = (size: number): [number, number][] => {
    if (size <= max) return [[0, size]]
    const n = Math.ceil((size - overlap) / (max - overlap))
    const step = (size - max) / (n - 1)
    return Array.from({ length: n }, (_, i) => [Math.round(i * step), max])
  }
  return cuts(height).flatMap(([y, h]) => cuts(width).map(([x, w]) => ({ x, y, w, h })))
}

/** Cuánto le falta a la palabra para tocar un borde cortado (los bordes de la imagen no cuentan). */
function clearance(box: Rect, strip: Rect, width: number, height: number): number {
  return Math.min(
    strip.x > 0 ? box.x - strip.x : Infinity,
    strip.y > 0 ? box.y - strip.y : Infinity,
    strip.x + strip.w < width ? strip.x + strip.w - box.x - box.w : Infinity,
    strip.y + strip.h < height ? strip.y + strip.h - box.y - box.h : Infinity
  )
}

const area = (r: Rect): number => r.w * r.h
function same(a: Rect, b: Rect): boolean {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y)
  return w > 0 && h > 0 && w * h > 0.5 * Math.min(area(a), area(b))
}

/** Las líneas llegan en coordenadas de la imagen completa. Gana la copia de cada palabra más alejada del corte. */
export function mergeStrips(parts: { strip: Rect; lines: RawLine[] }[], width: number, height: number): RawLine[] {
  if (parts.length === 1) return parts[0].lines
  interface Item { word: Word; line: number; part: number; free: number }
  const items: Item[] = []
  let line = 0
  parts.forEach(({ strip, lines }, part) => {
    for (const l of lines) {
      for (const word of l) {
        const free = clearance(word.box, strip, width, height)
        // Tocando el corte está partida: la tira vecina la tiene entera.
        if (free > 2) items.push({ word, line, part, free })
      }
      line++
    }
  })
  const kept: Item[] = []
  for (const it of items.toSorted((a, b) => b.free - a.free)) {
    if (!kept.some(k => k.part !== it.part && same(k.word.box, it.word.box))) kept.push(it)
  }
  const out = Map.groupBy(kept, k => k.line)
  return [...out.entries()].toSorted((a, b) => a[0] - b[0]).map(([, l]) => l.map(i => i.word))
}
