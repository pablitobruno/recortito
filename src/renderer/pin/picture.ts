import type { Pixels } from '../../shared/types'

export interface Size { width: number; height: number }
export type Paint = (canvas: HTMLCanvasElement, window: Size, zoom: number) => void

/**
 * Con escalas como 125 % el sistema entrega una ventana unos píxeles más grande que la imagen, y no hay que deformarla por eso.
 * Más que este margen ya no es redondeo sino el tamaño mínimo del sistema, y main recorta lo que sobra.
 */
const ROUNDING = 8
export const drawnSize = (px: Size, window: Size, zoom: number): Size => {
  const fit = (image: number, room: number): number => room - image > ROUNDING ? Math.round(image) : room
  return { width: fit(px.width * zoom, window.width), height: fit(px.height * zoom, window.height) }
}

/** Dibuja la imagen en un canvas del tamaño exacto de la ventana. */
export async function loadPicture(px: Pixels): Promise<Paint> {
  const data = new ImageData(new Uint8ClampedArray(px.data.buffer as ArrayBuffer, px.data.byteOffset, px.data.byteLength), px.width, px.height)
  const bmp = await createImageBitmap(data, { colorSpaceConversion: 'none' })
  return (canvas, room, zoom) => {
    Object.assign(canvas, room)
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const { width, height } = drawnSize(px, room, zoom), over = { x: width - px.width, y: height - px.height }
    if (zoom === 1 && over.x >= 0 && over.y >= 0) {
      ctx.drawImage(bmp, 0, 0)
      // Se repite el borde en vez de estirar
      if (over.x) ctx.drawImage(canvas, px.width - 1, 0, 1, height, px.width, 0, over.x, height)
      if (over.y) ctx.drawImage(canvas, 0, px.height - 1, width, 1, 0, px.height, width, over.y)
      return
    }
    // Muy ampliada se miran píxeles, no una foto
    ctx.imageSmoothingEnabled = width < px.width * 3
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(bmp, 0, 0, width, height)
  }
}
