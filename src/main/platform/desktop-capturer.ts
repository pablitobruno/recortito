import { desktopCapturer, type Display } from 'electron'
import type { Rect } from '../../shared/doc'
import type { Pixels } from '../../shared/types'
import { swapRB } from './pixels'

/** Respaldo cuando falla el motor del sistema. Más lento, pero no depende de GDI ni de screencapture. */
export async function grabWithDesktopCapturer(d: Display, bounds: Rect): Promise<Pixels> {
  for (let i = 0; i < 3; i++) {
    let timer: NodeJS.Timeout | undefined
    const sources = await Promise.race([
      desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: bounds.w, height: bounds.h } }),
      new Promise<never>((_, no) => { timer = setTimeout(() => no(new Error('El sistema tardó demasiado en entregar la imagen de la pantalla.')), 8000) })
    ]).finally(() => clearTimeout(timer))
    // El tamaño pedido vale para todos los monitores: solo el buscado llega en su medida real
    const all = sources.filter(s => s.display_id === String(d.id))
    const img = (all[0] ?? (sources.length === 1 ? sources[0] : undefined))?.thumbnail
    if (img && !img.isEmpty()) {
      const { width, height } = img.getSize()
      return { width, height, data: swapRB(new Uint8Array(img.toBitmap())) }
    }
    await new Promise(r => setTimeout(r, 200))
  }
  throw new Error('El sistema devolvió una imagen vacía de la pantalla. Probá capturar de nuevo.')
}
