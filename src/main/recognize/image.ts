// Píxeles para los motores de texto: PNG propio, recortes y ampliación. Sin Electron, sirve en cualquier proceso.
import { crc32, deflate } from 'node:zlib'
import { promisify } from 'node:util'
import type { Rect } from '../../shared/doc'
import type { Pixels } from '../../shared/types'

const deflateAsync = promisify(deflate)

const chunk = (type: string, body: Uint8Array): Buffer => {
  const out = Buffer.alloc(body.length + 12)
  out.writeUInt32BE(body.length, 0)
  out.write(type, 4, 'latin1')
  out.set(body, 8)
  out.writeUInt32BE(crc32(out.subarray(4, body.length + 8)), body.length + 8)
  return out
}

/** Copia sobre blanco si hay transparencia: lo vacío de una forma libre se leería como negro. */
export function opaque(px: Pixels): Pixels {
  const n = px.width * px.height * 4
  let i = 3
  while (i < n && px.data[i] === 255) i += 4
  if (i >= n) return px
  const data = px.data.slice(0, n)
  for (i -= 3; i < n; i += 4) {
    const a = data[i + 3]
    if (a === 255) continue
    for (let c = 0; c < 3; c++) data[i + c] = Math.round((data[i + c] * a) / 255) + 255 - a
    data[i + 3] = 255
  }
  return { width: px.width, height: px.height, data }
}

export async function encodePng(px: Pixels, area: Rect = { x: 0, y: 0, w: px.width, h: px.height }): Promise<Buffer> {
  const head = Buffer.alloc(13)
  head.writeUInt32BE(area.w, 0)
  head.writeUInt32BE(area.h, 4)
  head.set([8, 6, 0, 0, 0], 8)
  // Filas sin filtro: cada una lleva un byte 0 adelante.
  const stride = area.w * 4 + 1
  const raw = Buffer.alloc(stride * area.h)
  for (let y = 0; y < area.h; y++) {
    const from = ((area.y + y) * px.width + area.x) * 4
    raw.set(px.data.subarray(from, from + area.w * 4), y * stride + 1)
  }
  // Nivel 1: el archivo vive menos de un segundo, importa el tiempo y no el tamaño.
  const body = await deflateAsync(raw, { level: 1 })
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', body), chunk('IEND', new Uint8Array(0))
  ])
}

/** Ampliación bilineal, solo para el texto chico que lee Tesseract. */
export function enlarge(px: Pixels, factor: number): Pixels {
  const width = Math.round(px.width * factor)
  const height = Math.round(px.height * factor)
  const src = px.data
  const data = new Uint8Array(width * height * 4)
  const axis = (size: number, max: number): { a: Int32Array; b: Int32Array; f: Float32Array } => {
    const a = new Int32Array(size)
    const b = new Int32Array(size)
    const f = new Float32Array(size)
    for (let i = 0; i < size; i++) {
      const v = Math.min(max - 1, Math.max(0, (i + 0.5) / factor - 0.5))
      a[i] = Math.floor(v)
      b[i] = Math.min(max - 1, a[i] + 1)
      f[i] = v - a[i]
    }
    return { a, b, f }
  }
  const cx = axis(width, px.width)
  const cy = axis(height, px.height)
  for (let y = 0, o = 0; y < height; y++) {
    const r0 = cy.a[y] * px.width
    const r1 = cy.b[y] * px.width
    const fy = cy.f[y]
    for (let x = 0; x < width; x++) {
      const p = (r0 + cx.a[x]) * 4
      const q = (r0 + cx.b[x]) * 4
      const r = (r1 + cx.a[x]) * 4
      const s = (r1 + cx.b[x]) * 4
      const fx = cx.f[x]
      for (let c = 0; c < 4; c++) {
        const top = src[p + c] + (src[q + c] - src[p + c]) * fx
        data[o++] = top + (src[r + c] + (src[s + c] - src[r + c]) * fx - top) * fy + 0.5
      }
    }
  }
  return { width, height, data }
}

export function cut(px: Pixels, r: Rect): Pixels {
  if (r.w === px.width && r.h === px.height) return px
  const data = new Uint8Array(r.w * r.h * 4)
  for (let y = 0; y < r.h; y++) {
    const from = ((r.y + y) * px.width + r.x) * 4
    data.set(px.data.subarray(from, from + r.w * 4), y * r.w * 4)
  }
  return { width: r.w, height: r.h, data }
}
