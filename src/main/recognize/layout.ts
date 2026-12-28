// De palabras sueltas a líneas en orden de lectura. Puro: lo usan los dos motores y se prueba sin ellos.
import type { Rect } from '../../shared/doc'
import type { TextLine } from '../../shared/types'

export interface Word { text: string; box: Rect }
/** Una línea tal como la devuelve el motor. */
export type RawLine = Word[]

const right = (r: Rect): number => r.x + r.w
const bottom = (r: Rect): number => r.y + r.h
const midY = (r: Rect): number => r.y + r.h / 2
const overlap = (a0: number, a1: number, b0: number, b1: number): number => Math.min(a1, b1) - Math.max(a0, b0)
const median = (a: number[]): number => a.length ? a.toSorted((x, y) => x - y)[a.length >> 1] : 0

export const union = (boxes: Rect[]): Rect => {
  const x = Math.min(...boxes.map(b => b.x))
  const y = Math.min(...boxes.map(b => b.y))
  return { x, y, w: Math.max(...boxes.map(right)) - x, h: Math.max(...boxes.map(bottom)) - y }
}

/** Alto típico de línea; sirve para decidir si el texto es chico y conviene ampliar. */
export const lineHeight = (lines: RawLine[]): number => median(lines.filter(l => l.length).map(l => union(l.map(w => w.box)).h))

/** Trozo de línea sin huecos grandes adentro. */
interface Seg { words: Word[]; box: Rect }
const seg = (words: Word[]): Seg => ({ words, box: union(words.map(w => w.box)) })

function segments(lines: RawLine[]): Seg[] {
  const out: Seg[] = []
  for (const line of lines) {
    const words = line.filter(w => w.text.trim()).toSorted((a, b) => a.box.x - b.box.x)
    if (!words.length) continue
    const gap = 1.5 * union(words.map(w => w.box)).h
    let cur = [words[0]]
    for (const w of words.slice(1)) {
      if (w.box.x - right(cur[cur.length - 1].box) > gap) { out.push(seg(cur)); cur = [] }
      cur.push(w)
    }
    out.push(seg(cur))
  }
  return out
}

/** Agrupa lo que está a la misma altura. */
function rows(segs: Seg[]): Seg[][] {
  const out: { box: Rect; segs: Seg[] }[] = []
  for (const s of segs.toSorted((a, b) => midY(a.box) - midY(b.box))) {
    const row = out.findLast(r => overlap(r.box.y, bottom(r.box), s.box.y, bottom(s.box)) > 0.5 * Math.min(r.box.h, s.box.h))
    if (row) { row.segs.push(s); row.box = union([row.box, s.box]) } else out.push({ box: s.box, segs: [s] })
  }
  return out.map(r => r.segs.toSorted((a, b) => a.box.x - b.box.x))
}

/** Franjas horizontales separadas por espacio vacío. */
function bands(segs: Seg[]): Seg[][] {
  const out: Seg[][] = []
  let end = -Infinity
  for (const s of segs.toSorted((a, b) => a.box.y - b.box.y)) {
    if (s.box.y >= end) out.push([])
    out[out.length - 1].push(s)
    end = Math.max(end, bottom(s.box))
  }
  return out
}

type Span = [number, number]
const merge = (spans: Span[]): Span[] => {
  const out: Span[] = []
  for (const [a, b] of spans.toSorted((p, q) => p[0] - q[0])) {
    const last = out[out.length - 1]
    if (last && a <= last[1]) last[1] = Math.max(last[1], b)
    else out.push([a, b])
  }
  return out
}
const spans = (segs: Seg[]): Span[] => merge(segs.map(s => [s.box.x, right(s.box)]))

/** Centro del canal vertical más ancho, o null. */
function gutter(s: Span[], min: number): number | null {
  let best = min
  let at: number | null = null
  for (let i = 1; i < s.length; i++) {
    const w = s[i][0] - s[i - 1][1]
    if (w >= best) { best = w; at = s[i - 1][1] + w / 2 }
  }
  return at
}

/** Dos columnas se leen una después de la otra; una tabla o un formulario, fila por fila. */
function isColumns(a: Seg[], b: Seg[]): boolean {
  const ra = rows(a)
  const rb = rows(b)
  if (Math.min(ra.length, rb.length) < 3) return false
  const level = (r: Seg[]): number => midY(union(r.map(s => s.box)))
  const facing = (p: Seg[][], q: Seg[][]): number =>
    p.filter(r => q.some(o => Math.abs(level(o) - level(r)) < 0.25 * r[0].box.h)).length / p.length
  // Un menú lateral coincide de casualidad con algunos renglones de al lado; en una tabla coinciden de los dos lados.
  const table = Math.max(facing(ra, rb), facing(rb, ra)) >= 0.7 && Math.min(facing(ra, rb), facing(rb, ra)) >= 0.5
  const wordy = (r: Seg[][]): boolean => median(r.map(x => x.reduce((n, s) => n + s.words.length, 0))) >= 4
  return !table || (wordy(ra) && wordy(rb))
}

function order(segs: Seg[], min: number): Seg[][] {
  const out: Seg[][] = []
  const all = bands(segs)
  for (let i = 0; i < all.length;) {
    let covered = spans(all[i])
    let run = all[i]
    let at = gutter(covered, min)
    let j = i + 1
    // Se extiende mientras siga habiendo un canal común a todas las franjas.
    for (; at !== null && j < all.length; j++) {
      const next = merge([...covered, ...spans(all[j])])
      const nextAt = gutter(next, min)
      if (nextAt === null) break
      covered = next
      at = nextAt
      run = [...run, ...all[j]]
    }
    if (at !== null) {
      const x = at
      const a = run.filter(s => s.box.x < x)
      const b = run.filter(s => s.box.x >= x)
      if (isColumns(a, b)) { out.push(...order(a, min), ...order(b, min)); i = j; continue }
    }
    out.push(...rows(run))
    i = j
  }
  return out
}

export function readingOrder(lines: RawLine[]): TextLine[] {
  const segs = segments(lines)
  if (!segs.length) return []
  return order(segs, 1.5 * median(segs.map(s => s.box.h))).map(row => ({
    text: row.flatMap(s => s.words.map(w => w.text.trim())).join(' '),
    box: union(row.map(s => s.box))
  }))
}
