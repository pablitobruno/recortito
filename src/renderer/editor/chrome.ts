// Lo que se dibuja encima de la imagen y nunca forma parte del resultado. Todo en píxeles del canvas.
import type { Pt, Rect } from '../../shared/doc'
import type { HandleId } from './geometry'

type Ctx = CanvasRenderingContext2D
export type ViewHandle = { id: HandleId; p: Pt }

/** Borde del acento con halo claro: se distingue sobre cualquier fondo. */
const twoTone = (ctx: Ctx, accent: string, px: number, path: () => void): void => {
  for (const [color, width] of [['rgb(255 255 255 / .85)', 3], [accent, 1.5]] as const) {
    ctx.strokeStyle = color
    ctx.lineWidth = width * px
    ctx.beginPath()
    path()
    ctx.stroke()
  }
}

export const paintFrame = (ctx: Ctx, r: Rect, accent: string, px: number, dashed = false): void => {
  ctx.setLineDash(dashed ? [4 * px, 4 * px] : [])
  twoTone(ctx, accent, px, () => ctx.rect(r.x, r.y, r.w, r.h))
  ctx.setLineDash([])
}

export const HANDLE = 5
export const paintHandles = (ctx: Ctx, list: readonly ViewHandle[], accent: string, px: number): void => {
  for (const { p, id } of list) {
    ctx.beginPath()
    ctx.arc(p.x, p.y, (HANDLE + 1.5) * px, 0, 2 * Math.PI)
    ctx.fillStyle = 'rgb(0 0 0 / .22)'
    ctx.fill()
    ctx.beginPath()
    ctx.arc(p.x, p.y, HANDLE * px, 0, 2 * Math.PI)
    // La punta del globo va llena para distinguirla de las esquinas de la caja.
    ctx.fillStyle = id === 'tail' ? accent : '#fff'
    ctx.fill()
    ctx.strokeStyle = id === 'tail' ? '#fff' : accent
    ctx.lineWidth = 1.5 * px
    ctx.stroke()
  }
}

export const paintMarquee = (ctx: Ctx, r: Rect, accent: string, px: number): void => {
  ctx.globalAlpha = 0.12
  ctx.fillStyle = accent
  ctx.fillRect(r.x, r.y, r.w, r.h)
  ctx.globalAlpha = 1
  paintFrame(ctx, r, accent, px)
}

export const paintCrop = (ctx: Ctx, image: Rect, r: Rect, px: number): void => {
  ctx.fillStyle = 'rgb(0 0 0 / .55)'
  ctx.beginPath()
  ctx.rect(image.x, image.y, image.w, image.h)
  ctx.rect(r.x, r.y, r.w, r.h)
  ctx.fill('evenodd')
  ctx.lineWidth = px
  ctx.strokeStyle = 'rgb(255 255 255 / .35)'
  ctx.beginPath()
  for (const f of [1 / 3, 2 / 3]) {
    ctx.moveTo(r.x + r.w * f, r.y)
    ctx.lineTo(r.x + r.w * f, r.y + r.h)
    ctx.moveTo(r.x, r.y + r.h * f)
    ctx.lineTo(r.x + r.w, r.y + r.h * f)
  }
  ctx.stroke()
  ctx.strokeStyle = '#fff'
  ctx.lineWidth = 1.5 * px
  ctx.strokeRect(r.x, r.y, r.w, r.h)
}

export const paintFocus = (ctx: Ctx, r: Rect, accent: string, px: number): void => {
  const inset = 2 * px
  twoTone(ctx, accent, px * 1.4, () => ctx.rect(r.x + inset, r.y + inset, r.w - 2 * inset, r.h - 2 * inset))
}

/** Damero de las zonas transparentes, solo para la vista. */
let checker: OffscreenCanvas | null = null
export const paintChecker = (ctx: Ctx, r: Rect, px: number): void => {
  if (!checker) {
    checker = new OffscreenCanvas(16, 16)
    const c = checker.getContext('2d')!
    c.fillStyle = '#fff'
    c.fillRect(0, 0, 16, 16)
    c.fillStyle = '#d9d9d9'
    c.fillRect(0, 0, 8, 8)
    c.fillRect(8, 8, 8, 8)
  }
  const pattern = ctx.createPattern(checker, 'repeat')
  if (!pattern) return
  pattern.setTransform(new DOMMatrix([px, 0, 0, px, r.x, r.y]))
  ctx.fillStyle = pattern
  ctx.fillRect(r.x, r.y, r.w, r.h)
}
