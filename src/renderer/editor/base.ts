import type { Doc, Rect } from '../../shared/doc'
import type { Pixels } from '../../shared/types'
import { move, overlaps } from './geometry'

export type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D

// Medido en Electron 45: pasado esto el canvas falla sin avisar.
export const MAX_SIDE = 65_535
export const MAX_AREA = 16_384 * 16_384
const TILE_W = 4096
const TILE_H = 2048
// Los mosaicos se pisan para que no aparezca una línea entre ellos al achicar la vista.
const OVERLAP = 128

type Tile = Rect & { bmp: ImageBitmap }

/** Imagen original lista para dibujar, más una copia en memoria para leer píxeles sin tocar la pantalla. */
export interface BaseImage {
  readonly width: number
  readonly height: number
  readonly pixels: Pixels
  readonly opaque: boolean
  readonly tiles: readonly Tile[]
  close(): void
}

export class ImageSizeError extends Error {
  override name = 'ImageSizeError'
}

export const fitsCanvas = (w: number, h: number): boolean => w >= 1 && h >= 1 && w <= MAX_SIDE && h <= MAX_SIDE && w * h <= MAX_AREA

export const checkSize = (w: number, h: number): void => {
  if (fitsCanvas(w, h)) return
  const n = (v: number): string => v.toLocaleString('es-AR')
  throw new ImageSizeError(w < 1 || h < 1
    ? 'La imagen quedó vacía. Elegí un recorte de al menos 1 × 1 píxel.'
    : `La imagen de ${n(w)} × ${n(h)} píxeles es demasiado grande para procesarla. Recortala o bajá la escala: el máximo es ${n(MAX_SIDE)} píxeles por lado y ${n(Math.floor(MAX_AREA / 1e6))} megapíxeles en total.`)
}

export const context = (w: number, h: number, options?: CanvasRenderingContext2DSettings): OffscreenCanvasRenderingContext2D => {
  checkSize(w, h)
  const ctx = new OffscreenCanvas(w, h).getContext('2d', options)
  if (!ctx) throw new Error('No se pudo preparar la imagen por falta de memoria gráfica. Cerrá otras capturas y probá de nuevo.')
  return ctx
}

const clamped = (px: Pixels): Uint8ClampedArray<ArrayBuffer> => {
  if (px.data.byteLength !== px.width * px.height * 4) throw new Error('La captura llegó incompleta. Volvé a hacerla.')
  return new Uint8ClampedArray(px.data.buffer as ArrayBuffer, px.data.byteOffset, px.data.byteLength)
}

const isOpaque = (d: Uint8Array): boolean => {
  for (let i = 3; i < d.length; i += 4) if (d[i] !== 255) return false
  return true
}

/** Los píxeles se conservan: no hay que modificarlos después. */
export const fromPixels = async (px: Pixels): Promise<BaseImage> => {
  checkSize(px.width, px.height)
  const img = new ImageData(clamped(px), px.width, px.height), jobs: Promise<Tile>[] = []
  for (let y = 0; y < px.height; y += TILE_H) {
    for (let x = 0; x < px.width; x += TILE_W) {
      const w = Math.min(TILE_W + OVERLAP, px.width - x), h = Math.min(TILE_H + OVERLAP, px.height - y)
      jobs.push(createImageBitmap(img, x, y, w, h, { colorSpaceConversion: 'none' }).then(bmp => ({ x, y, w, h, bmp })))
    }
  }
  const tiles = await Promise.all(jobs)
  return {
    width: px.width, height: px.height, pixels: px, opaque: isOpaque(px.data), tiles,
    close: () => { for (const t of tiles) t.bmp.close() }
  }
}

export const drawBase = (ctx: Ctx, base: BaseImage, area: Rect): void => {
  for (const t of base.tiles) if (overlaps(t, area)) ctx.drawImage(t.bmp, t.x, t.y)
}

export const toPixels = (canvas: OffscreenCanvas): Pixels => {
  const { width, height } = canvas, ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('No se pudo leer la imagen final. Probá de nuevo.')
  const { data } = ctx.getImageData(0, 0, width, height)
  return { width, height, data: new Uint8Array(data.buffer, data.byteOffset, data.byteLength) }
}

export const cropPixels = (px: Pixels, r: Rect): Pixels => {
  const data = new Uint8Array(r.w * r.h * 4)
  for (let y = 0; y < r.h; y++) {
    const from = ((r.y + y) * px.width + r.x) * 4
    data.set(px.data.subarray(from, from + r.w * 4), y * r.w * 4)
  }
  return { width: r.w, height: r.h, data }
}

/** Descarta lo que quedó fuera del recorte y corre los objetos, para entregar solo la zona elegida. */
export const trimToCrop = (px: Pixels, doc: Doc): { base: Pixels; doc: Doc } => {
  const c = doc.crop
  if (c.x === 0 && c.y === 0 && c.w === px.width && c.h === px.height) return { base: px, doc }
  return { base: cropPixels(px, c), doc: { ...doc, crop: { x: 0, y: 0, w: c.w, h: c.h }, objs: doc.objs.map(o => move(o, -c.x, -c.y)) } }
}
