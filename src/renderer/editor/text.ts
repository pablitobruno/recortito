import type { Obj, Rect } from '../../shared/doc'
import type { Ctx } from './base'
import { rotRect, undoTurns, type Turns } from './geometry'

export type TextObj = Extract<Obj, { t: 'text' | 'callout' }>
export const isText = (o: Obj): o is TextObj => o.t === 'text' || o.t === 'callout'

/** Entero, para que todos los renglones caigan en píxeles completos. */
export const lineHeight = (size: number): number => Math.round(size * 1.25)
export const fonts = [
  { id: 'sans', label: 'Normal', css: '"Segoe UI", system-ui, sans-serif' },
  { id: 'serif', label: 'Con serifa', css: 'Georgia, "Times New Roman", serif' },
  { id: 'mono', label: 'Monoespaciada', css: '"Cascadia Mono", Consolas, Menlo, monospace' },
  { id: 'hand', label: 'Manuscrita', css: '"Segoe Print", "Bradley Hand", cursive' }
] as const
export const defaultFont: string = fonts[0].css

type Face = Pick<TextObj, 'size' | 'font' | 'bold'>
export const fontCss = (o: Face): string => `${o.bold ? 700 : 400} ${o.size}px ${o.font}`

/** Sin ajuste a la grilla de píxeles, el ancho escala parejo con el zoom y el cursor cae donde se dibuja la letra. */
export const useFont = (ctx: Ctx, o: Face): void => {
  ctx.textRendering = 'geometricPrecision'
  ctx.fontKerning = 'normal'
  ctx.font = fontCss(o)
}

let probe: OffscreenCanvasRenderingContext2D | null = null
const measurer = (o: Face): ((s: string) => number) => {
  const ctx = (probe ??= new OffscreenCanvas(1, 1).getContext('2d')!)
  useFont(ctx, o)
  return s => ctx.measureText(s).width
}

/** Distancia del tope del renglón a la línea de base, igual que la calcula CSS. */
export const baseline = (o: Face): number => {
  measurer(o)
  const m = probe!.measureText('x'), up = Math.round(m.fontBoundingBoxAscent), down = Math.round(m.fontBoundingBoxDescent)
  return Math.floor((lineHeight(o.size) - up - down) / 2) + up
}

// Margen contra el redondeo: un texto que entra justo no tiene que saltar de renglón.
export const SLACK = 0.1

/** Estilo del texto como lo ve CSS. Lo comparten la medición y el campo donde se escribe. */
export const cssText = (o: Face): Partial<CSSStyleDeclaration> => ({
  font: `${o.bold ? 700 : 400} ${o.size}px/${lineHeight(o.size)}px ${o.font}`,
  whiteSpace: 'pre-wrap', overflowWrap: 'break-word', wordBreak: 'normal', letterSpacing: 'normal', wordSpacing: 'normal',
  textIndent: '0', textTransform: 'none', textRendering: 'geometricPrecision', fontKerning: 'normal'
})

const graphemes = new Intl.Segmenter('es', { granularity: 'grapheme' })

/**
 * Parte un párrafo donde lo parte el navegador. Chromium tiene reglas propias para guiones,
 * barras y números: preguntarle asegura que lo escrito y lo dibujado corten en el mismo lugar.
 */
const breakLines = (text: string, width: number, o: Face): string[] => {
  const el = document.createElement('div'), node = document.createTextNode(text), range = document.createRange()
  el.style.all = 'initial'
  Object.assign(el.style, { position: 'fixed', left: '0', top: '0', visibility: 'hidden', pointerEvents: 'none', width: `${width + SLACK}px` }, cssText(o))
  el.append(node)
  document.body.append(el)
  const out: string[] = []
  let from = 0, top = -Infinity
  for (const { segment, index } of graphemes.segment(text)) {
    range.setStart(node, index)
    range.setEnd(node, index + segment.length)
    const r = [...range.getClientRects()].find(q => q.width > 0)
    if (!r || r.top < top + lineHeight(o.size) / 2) continue
    if (index > from) { out.push(text.slice(from, index)); from = index }
    top = r.top
  }
  el.remove()
  out.push(text.slice(from))
  return out
}

export const padding = (o: TextObj): { x: number; y: number } => o.t === 'text'
  ? { x: Math.round(o.size * 0.35), y: Math.round(o.size * 0.15) }
  : { x: Math.round(o.size * 0.7), y: Math.round(o.size * 0.5) }

/** Caja vista derecha, es decir con el giro del resultado ya aplicado. */
export const uprightBox = (o: Rect, turns: Turns): Rect => rotRect(o, turns)

const same = (a: Face & { text: string }, b: Face & { text: string }): boolean => a.text === b.text && a.size === b.size && a.font === b.font && a.bold === b.bold
// Al arrastrar, cada cuadro trae un objeto nuevo con el mismo texto: así no se vuelve a medir.
const recent: { o: TextObj; w: number; lines: string[] }[] = []
const wrap = (o: TextObj, w: number): string[] => {
  const known = recent.find(r => r.w === w && same(r.o, o))
  if (known) return known.lines
  const width = measurer(o), lines = o.text.split('\n').flatMap(p => width(p.trimEnd()) <= w + SLACK ? [p] : breakLines(p, w, o))
  recent.unshift({ o, w, lines })
  if (recent.length > 24) recent.pop()
  return lines
}

const cache = new WeakMap<TextObj, { odd: number; lines: string[] }>()
export const layout = (o: TextObj, turns: Turns): string[] => {
  const known = cache.get(o)
  if (known && known.odd === turns % 2) return known.lines
  const w = Math.max(1, (turns % 2 ? o.h : o.w) - 2 * padding(o).x)
  const lines = wrap(o, w)
  cache.set(o, { odd: turns % 2, lines })
  return lines
}

export const naturalWidth = (o: TextObj): number => {
  const width = measurer(o)
  return Math.ceil(Math.max(...o.text.split('\n').map(width))) + 2 * padding(o).x
}
export const hasNaturalWidth = (o: TextObj, turns: Turns): boolean => Math.abs(naturalWidth(o) - uprightBox(o, turns).w) < 2

export const textHeight = (o: TextObj, turns: Turns): number => layout(o, turns).length * lineHeight(o.size) + 2 * padding(o).y

export type Anchor = { x: 0 | 0.5 | 1; y: 0 | 0.5 | 1 }
/** Ajusta la caja al contenido. `width`, el punto fijo y `minHeight` (solo globos) se dan en la vista derecha. */
export const fitText = (o: TextObj, turns: Turns, width?: number, anchor: Anchor = { x: 0, y: 0 }, minHeight = 0): TextObj => {
  // En los globos, medidas pares: crecen desde el centro y así los bordes siguen en píxeles enteros.
  const even = (n: number): number => o.t === 'callout' ? n + (n % 2) : n
  const u = uprightBox(o, turns), w = even(Math.max(Math.ceil(o.size) + 2 * padding(o).x, Math.round(width ?? u.w)))
  const place = (h: number): TextObj => ({
    ...o, ...rotRect({ x: u.x + (u.w - w) * anchor.x, y: u.y + (u.h - h) * anchor.y, w, h }, undoTurns(turns))
  })
  const need = textHeight(place(u.h), turns)
  return place(o.t === 'callout' ? even(Math.max(need, Math.round(minHeight))) : need)
}
