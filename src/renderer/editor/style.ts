import type { Obj, RedactMode, StampKind, Tool } from '../../shared/doc'
import type { Settings } from '../../shared/settings'
import { contrast, withAlpha } from './color'
import type { Turns } from './geometry'
import { defaultFont, fitText, hasNaturalWidth, isText, naturalWidth } from './text'

export type Fill = 'none' | 'tint' | 'solid'
/** Lo que muestran los controles. Tamaños en píxeles lógicos: se multiplican por la escala del monitor. */
export interface Style {
  color: string
  /** Lo que recuerda cada herramienta. El resaltador y ocultar tienen el suyo: con el rojo de las flechas no sirven. */
  colors: { draw: string; highlight: string; redact: string }
  width: number
  size: number
  font: string
  bold: boolean
  fill: Fill
  background: boolean
  redact: RedactMode
  strength: number
  stamp: StampKind
}

export const ranges = { width: [1, 24], size: [10, 96], strength: [6, 48] } as const

export const defaultStyle = (saved?: Partial<Settings['editor']>): Style => ({
  color: saved?.color ?? '#e81123',
  colors: { draw: saved?.color ?? '#e81123', highlight: saved?.highlight ?? '#ffe500', redact: saved?.redactColor ?? '#1b1b1b' },
  width: saved?.width ?? 4, size: saved?.fontSize ?? 20, font: defaultFont, bold: true,
  fill: 'none', background: false, redact: saved?.redact ?? 'solid', strength: 14, stamp: 'check'
})

export const colorSlot = (t: Tool): keyof Style['colors'] => t === 'highlight' || t === 'redact' ? t : 'draw'

const MARKER = 5
export const strokeWidth = (t: Obj['t'], width: number, unit: number): number => Math.max(1, Math.round(width * unit * (t === 'highlight' ? MARKER : 1)))
export const stepRadius = (size: number, unit: number): number => Math.max(8, Math.round(size * unit * 0.8))
export const stampSide = (size: number, unit: number): number => Math.max(12, Math.round(size * unit * 2))

export const fillOf = (fill: Fill, color: string): string | undefined => fill === 'none' ? undefined : fill === 'solid' ? color : withAlpha(color, 0.2)
const kindOf = (fill: string | undefined): Fill => !fill ? 'none' : fill.length === 9 ? 'tint' : 'solid'

/** Estilo de un objeto existente, sobre los valores actuales para lo que ese tipo no tiene. */
export const styleOf = (o: Obj, now: Style, unit: number): Style => {
  const s: Style = { ...now, color: o.color }
  switch (o.t) {
    case 'rect': case 'ellipse': return { ...s, width: o.width / unit, fill: kindOf(o.fill) }
    case 'arrow': case 'line': case 'pen': return { ...s, width: o.width / unit }
    case 'highlight': return { ...s, width: o.width / unit / MARKER }
    case 'text': return { ...s, size: o.size / unit, font: o.font, bold: o.bold, background: !!o.background }
    case 'callout': return { ...s, size: o.size / unit, font: o.font, bold: o.bold }
    case 'step': return { ...s, size: o.r / unit / 0.8 }
    case 'stamp': return { ...s, size: o.w / unit / 2, stamp: o.kind }
    case 'redact': return { ...s, redact: o.mode, strength: o.strength / unit }
  }
}

const restyleText = (o: Extract<Obj, { t: 'text' | 'callout' }>, p: Partial<Style>, unit: number, turns: Turns): Obj => {
  const next = {
    ...o, size: p.size === undefined ? o.size : Math.max(6, p.size * unit), font: p.font ?? o.font, bold: p.bold ?? o.bold
  }
  if (next.t === 'text') {
    const on = p.background ?? !!next.background
    if (on) next.background = contrast(next.color)
    else delete next.background
  }
  if (next.size === o.size && next.font === o.font && next.bold === o.bold) return next.t === 'text' && o.t === 'text' && next.background !== o.background ? next : o
  // Un texto que no se partió en renglones sigue sin partirse al agrandar la letra.
  return fitText(next, turns, hasNaturalWidth(o, turns) ? naturalWidth(next) : undefined)
}

/** Aplica solo lo que corresponde a ese tipo; devuelve el mismo objeto si nada cambia. */
export const restyle = (old: Obj, p: Partial<Style>, unit: number, turns: Turns): Obj => {
  const o = p.color === undefined || p.color === old.color ? old : { ...old, color: p.color }
  if (isText(o)) return p.color === undefined && p.size === undefined && p.font === undefined && p.bold === undefined && p.background === undefined ? o : restyleText(o, p, unit, turns)
  switch (o.t) {
    case 'rect': case 'ellipse': {
      if (p.color === undefined && p.fill === undefined && p.width === undefined) return o
      const { fill, ...rest } = o, next = fillOf(p.fill ?? kindOf(fill), o.color), width = p.width === undefined ? o.width : strokeWidth(o.t, p.width, unit)
      return next === fill && width === o.width ? o : { ...rest, width, ...(next ? { fill: next } : {}) }
    }
    case 'arrow': case 'line': case 'pen': case 'highlight':
      return p.width === undefined ? o : { ...o, width: strokeWidth(o.t, p.width, unit) }
    case 'step': return p.size === undefined ? o : { ...o, r: stepRadius(p.size, unit) }
    case 'stamp': {
      if (p.size === undefined && p.stamp === undefined) return o
      const side = p.size === undefined ? o.w : stampSide(p.size, unit)
      return { ...o, kind: p.stamp ?? o.kind, x: o.x + (o.w - side) / 2, y: o.y + (o.h - side) / 2, w: side, h: side }
    }
    case 'redact': return p.redact === undefined && p.strength === undefined ? o
      : { ...o, mode: p.redact ?? o.mode, strength: p.strength === undefined ? o.strength : p.strength * unit }
  }
}
