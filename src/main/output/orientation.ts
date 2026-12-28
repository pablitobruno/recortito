// Orientación que anotan las cámaras en los JPG (EXIF, etiqueta 0x0112).
import type { Pixels } from '../../shared/types'

/** De 1 (derecha) a 8. Si no está o no se entiende, 1. */
export function jpegOrientation(file: Uint8Array): number {
  const v = new DataView(file.buffer, file.byteOffset, file.byteLength)
  try {
    if (v.getUint16(0) !== 0xffd8) return 1
    // La nota va antes de la imagen (0xffda), en un bloque APP1 que empieza con "Exif"
    for (let at = 2; v.getUint8(at) === 0xff && v.getUint8(at + 1) !== 0xda; at += 2 + v.getUint16(at + 2)) {
      if (v.getUint8(at + 1) !== 0xe1 || v.getUint32(at + 4) !== 0x45786966) continue
      const tiff = at + 10, little = v.getUint16(tiff) === 0x4949, dir = tiff + v.getUint32(tiff + 4, little)
      for (let i = 0; i < v.getUint16(dir, little); i++) {
        const entry = dir + 2 + i * 12
        if (v.getUint16(entry, little) !== 0x0112) continue
        const n = v.getUint16(entry + 8, little)
        return n >= 1 && n <= 8 ? n : 1
      }
      return 1
    }
  } catch { /* cortado a la mitad: se muestra como viene */ }
  return 1
}

/** La imagen derecha. 2 a 4 espejan o dan vuelta; de 5 a 8 además cambian filas por columnas. */
export function orient(px: Pixels, orientation: number): Pixels {
  if (orientation === 1) return px
  const { width: w, height: h } = px, turned = orientation >= 5, width = turned ? h : w, height = turned ? w : h
  const flipX = [2, 3, 7, 8].includes(orientation), flipY = [3, 4, 6, 7].includes(orientation)
  const from = new Uint32Array(px.data.byteOffset % 4 ? px.data.slice().buffer : px.data.buffer, px.data.byteOffset % 4 ? 0 : px.data.byteOffset, w * h)
  const to = new Uint32Array(w * h)
  for (let y = 0, i = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const sx = turned ? y : x, sy = turned ? x : y
    to[i++] = from[(flipY ? h - 1 - sy : sy) * w + (flipX ? w - 1 - sx : sx)]!
  }
  return { width, height, data: new Uint8Array(to.buffer) }
}
