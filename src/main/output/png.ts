import { constants, crc32, deflateSync, inflateSync } from 'node:zlib'
import type { Pixels } from '../../shared/types'

const SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])

function chunk(type: string, d: Uint8Array): Buffer {
  const b = Buffer.allocUnsafe(d.length + 12)
  b.writeUInt32BE(d.length, 0)
  b.write(type, 4, 'latin1')
  b.set(d, 8)
  b.writeUInt32BE(crc32(b.subarray(4, d.length + 8)), d.length + 8)
  return b
}

export const isOpaque = ({ data }: Pixels): boolean => {
  for (let i = 3; i < data.length; i += 4) if (data[i] !== 255) return false
  return true
}

/** PNG de 8 bits con filtro "up": conserva la transparencia solo si hace falta. */
export function encodePng(px: Pixels, dpi: number, level: number): Buffer {
  const { width: w, height: h, data } = px, n = isOpaque(px) ? 3 : 4, row = w * n
  const raw = Buffer.allocUnsafe(h * (row + 1))
  for (let y = 0; y < h; y++) {
    let o = y * (row + 1), i = y * w * 4
    const up = w * 4
    raw[o++] = y ? 2 : 0
    for (const end = i + up; i < end; i += 4) {
      for (let c = 0; c < n; c++) raw[o++] = y ? data[i + c]! - data[i + c - up]! : data[i + c]!
    }
  }
  const head = Buffer.alloc(13)
  head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head.set([8, n === 3 ? 2 : 6, 0, 0, 0], 8)
  const phys = Buffer.alloc(9), ppm = Math.round(dpi / 0.0254)
  phys.writeUInt32BE(ppm, 0); phys.writeUInt32BE(ppm, 4); phys[8] = 1
  return Buffer.concat([SIGNATURE, chunk('IHDR', head), chunk('sRGB', Buffer.from([0])), chunk('pHYs', phys),
    chunk('IDAT', deflateSync(raw, { level, memLevel: 9 })), chunk('IEND', Buffer.alloc(0))])
}

/** Tamaño según la cabecera, sin descomprimir. */
export function pngSize(b: Uint8Array): { width: number; height: number } | null {
  if (b.length < 33 || SIGNATURE.some((v, i) => b[i] !== v)) return null
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), width = v.getUint32(16), height = v.getUint32(20)
  return width > 0 && height > 0 ? { width, height } : null
}

/** Lee los PNG que escribe esta app. Para cualquier otro archivo está nativeImage. */
export function decodePng(b: Uint8Array): Pixels {
  const size = pngSize(b), damaged = (): Error => new Error('La imagen guardada está dañada.')
  if (!size) throw damaged()
  const { width: w, height: h } = size, type = b[25]!
  if (b[24] !== 8 || (type !== 2 && type !== 6) || b[28] !== 0) throw damaged()
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength), parts: Uint8Array[] = []
  for (let at = 8; at + 12 <= b.length;) {
    const len = view.getUint32(at), name = Buffer.from(b.subarray(at + 4, at + 8)).toString('latin1')
    if (at + 12 + len > b.length) throw damaged()
    if (name === 'IDAT') parts.push(b.subarray(at + 8, at + 8 + len))
    if (name === 'IEND') break
    at += 12 + len
  }
  const n = type === 2 ? 3 : 4, row = w * n, expected = h * (row + 1)
  let raw: Buffer
  try { raw = inflateSync(Buffer.concat(parts), { maxOutputLength: expected, finishFlush: constants.Z_FINISH }) } catch { throw damaged() }
  if (raw.length !== expected) throw damaged()
  const data = new Uint8Array(w * h * 4)
  for (let y = 0; y < h; y++) {
    const at = y * (row + 1) + 1, up = at - row - 1, filter = raw[at - 1]!
    if (filter > 4) throw damaged()
    for (let x = 0; x < row; x++) {
      const a = x >= n ? raw[at + x - n]! : 0, u = y ? raw[up + x]! : 0
      let add = 0
      if (filter === 1) add = a
      else if (filter === 2) add = u
      else if (filter === 3) add = (a + u) >> 1
      else if (filter === 4) {
        const c = y && x >= n ? raw[up + x - n]! : 0, p = a + u - c, pa = Math.abs(p - a), pb = Math.abs(p - u), pc = Math.abs(p - c)
        add = pa <= pb && pa <= pc ? a : pb <= pc ? u : c
      }
      if (add) raw[at + x] = raw[at + x]! + add
    }
    for (let x = 0, i = at, o = y * w * 4; x < w; x++, i += n, o += 4) {
      data[o] = raw[i]!; data[o + 1] = raw[i + 1]!; data[o + 2] = raw[i + 2]!; data[o + 3] = n === 4 ? raw[i + 3]! : 255
    }
  }
  return { width: w, height: h, data }
}
