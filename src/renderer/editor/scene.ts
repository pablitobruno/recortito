// Dibujo del documento. La vista y el resultado final usan exactamente el mismo código.
import type { Doc, Obj, Rect } from '../../shared/doc'
import { checkSize, context, drawBase, type BaseImage, type Ctx } from './base'
import { bounds, intersect, outputSize, overlaps, rotRect, type Turns } from './geometry'
import { drawRedaction } from './redact'
import { drawArrow, drawBox, drawCallout, drawHighlight, drawLine, drawPen, drawStamp, drawStep, drawText } from './shapes'

export { bounds, hit, outputSize } from './geometry'
export { checkSize, cropPixels, fitsCanvas, fromPixels, ImageSizeError, MAX_AREA, MAX_SIDE, toPixels, trimToCrop, type BaseImage } from './base'

/** De píxeles de imagen a píxeles del canvas: escala, giro del documento y corrimiento. */
export type View = { scale: number; ox: number; oy: number }

export const applyView = (ctx: Ctx, v: View, turns: Turns): void => {
  const k = turns === 0 ? 1 : turns === 2 ? -1 : 0, n = turns === 1 ? 1 : turns === 3 ? -1 : 0
  ctx.setTransform(v.scale * k, v.scale * n, -v.scale * n, v.scale * k, v.ox, v.oy)
}

type Numbered = { o: Obj; b: Rect; n: number }

const paintObject = (ctx: Ctx, base: BaseImage, turns: Turns, list: readonly Numbered[], i: number): void => {
  const { o, b, n } = list[i]!
  ctx.save()
  ctx.strokeStyle = ctx.fillStyle = o.color
  ctx.lineWidth = o.width
  ctx.lineCap = ctx.lineJoin = 'round'
  switch (o.t) {
    case 'rect': case 'ellipse': drawBox(ctx, o); break
    case 'line': drawLine(ctx, o); break
    case 'arrow': drawArrow(ctx, o); break
    case 'pen': drawPen(ctx, o); break
    case 'highlight': drawHighlight(ctx, o, base); break
    case 'text': drawText(ctx, o, turns); break
    case 'callout': drawCallout(ctx, o, turns); break
    case 'step': drawStep(ctx, o, n, turns); break
    case 'stamp': drawStamp(ctx, o, turns); break
    case 'redact': {
      const under = list.slice(0, i).filter(u => overlaps(u.b, b))
      drawRedaction(ctx, o, base, turns, under.flatMap(u => [u.o, u.n]), (c, area) => {
        drawBase(c, base, area)
        under.forEach((_, j) => paintObject(c, base, turns, under, j))
      })
    }
  }
  ctx.restore()
}

/**
 * Dibuja la imagen y los objetos dentro de `clip` (por defecto, el recorte).
 * No borra el canvas: eso lo decide quien llama.
 */
export const draw = (ctx: Ctx, base: BaseImage, doc: Doc, v: View, clip: Rect = doc.crop): void => {
  ctx.save()
  applyView(ctx, v, doc.turns)
  ctx.beginPath()
  ctx.rect(clip.x, clip.y, clip.w, clip.h)
  ctx.clip()
  ctx.imageSmoothingEnabled = v.scale < 1
  ctx.imageSmoothingQuality = 'medium'
  drawBase(ctx, base, clip)
  let step = 0
  // El número de paso sale del orden: al borrar uno, los demás se corren solos.
  const list = doc.objs.map(o => ({ o, b: bounds(o), n: o.t === 'step' ? ++step : 0 }))
  list.forEach((e, i) => { if (overlaps(e.b, clip)) paintObject(ctx, base, doc.turns, list, i) })
  ctx.restore()
}

const full = (base: BaseImage): Rect => ({ x: 0, y: 0, w: base.width, h: base.height })

/** Vista que lleva la esquina de `r`, ya girada, a la posición (x, y) del canvas. */
export const viewAt = (r: Rect, turns: Turns, scale: number, x = 0, y = 0): View => {
  const u = rotRect(r, turns)
  return { scale, ox: x - u.x * scale, oy: y - u.y * scale }
}

/**
 * Imagen final. Se arma a tamaño real y recién después se escala: así la escala
 * solo mezcla píxeles ya ocultados y nunca los originales.
 */
export const flatten = (base: BaseImage, doc: Doc): OffscreenCanvas => {
  const crop = intersect(doc.crop, full(base)), out = outputSize({ ...doc, crop }), odd = doc.turns % 2
  const w = odd ? crop.h : crop.w, h = odd ? crop.w : crop.h
  checkSize(out.width, out.height)
  const ctx = context(w, h, { willReadFrequently: true })
  draw(ctx, base, { ...doc, crop }, viewAt(crop, doc.turns, 1))
  if (out.width === w && out.height === h) return ctx.canvas
  let src = ctx.canvas
  const step = (sw: number, sh: number): void => {
    const c = context(sw, sh, { willReadFrequently: true })
    c.imageSmoothingQuality = 'high'
    c.drawImage(src, 0, 0, sw, sh)
    src.width = src.height = 0
    src = c.canvas
  }
  // De a mitades: un solo salto grande se saltea píxeles y deja el texto dentado.
  while (src.width > out.width * 2 && src.height > out.height * 2) step(Math.ceil(src.width / 2), Math.ceil(src.height / 2))
  step(out.width, out.height)
  return src
}
