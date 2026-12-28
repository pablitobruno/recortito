// Codificadores propios. Corren en un worker (jobs.ts): ninguno usa Electron.
import { deflateSync } from 'node:zlib'
import * as gifenc from 'gifenc'
import type { Pixels } from '../../shared/types'

/** RGB (o BGR) sin transparencia, aplanado sobre blanco. */
export function toRgb({ data }: Pixels, bgr = false): Buffer {
  const out = Buffer.allocUnsafe(data.length / 4 * 3), r = bgr ? 2 : 0, b = bgr ? 0 : 2
  for (let i = 0, j = 0; i < data.length; i += 4, j += 3) {
    const a = data[i + 3]!
    if (a === 255) { out[j + r] = data[i]!; out[j + 1] = data[i + 1]!; out[j + b] = data[i + 2]! }
    else {
      const k = 255 * (255 - a) + 127
      out[j + r] = (data[i]! * a + k) / 255; out[j + 1] = (data[i + 1]! * a + k) / 255; out[j + b] = (data[i + 2]! * a + k) / 255
    }
  }
  return out
}

/** Lo que espera nativeImage.createFromBitmap, aplanado sobre blanco porque JPG no tiene transparencia. */
export function toBgra(px: Pixels): Uint8Array {
  const { data } = px, out = new Uint8Array(data.length)
  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3]!, k = 255 * (255 - a) + 127
    if (a === 255) { out[i] = data[i + 2]!; out[i + 1] = data[i + 1]!; out[i + 2] = data[i]! }
    else { out[i] = (data[i + 2]! * a + k) / 255; out[i + 1] = (data[i + 1]! * a + k) / 255; out[i + 2] = (data[i]! * a + k) / 255 }
    out[i + 3] = 255
  }
  return out
}

/** Reduce por promedio hasta entrar en el recuadro; nunca agranda. */
export function shrink(px: Pixels, maxW: number, maxH: number): Pixels {
  const { width: w, height: h, data } = px, k = Math.min(1, maxW / w, maxH / h)
  if (k === 1) return px
  const W = Math.max(1, Math.round(w * k)), H = Math.max(1, Math.round(h * k)), out = new Uint8Array(W * H * 4)
  for (let Y = 0; Y < H; Y++) {
    const y0 = Math.floor(Y * h / H), y1 = Math.max(y0 + 1, Math.floor((Y + 1) * h / H))
    for (let X = 0; X < W; X++) {
      const x0 = Math.floor(X * w / W), x1 = Math.max(x0 + 1, Math.floor((X + 1) * w / W))
      let r = 0, g = 0, b = 0, a = 0
      for (let y = y0; y < y1; y++) for (let x = x0, i = (y * w + x0) * 4; x < x1; x++, i += 4) {
        const al = data[i + 3]!
        r += data[i]! * al; g += data[i + 1]! * al; b += data[i + 2]! * al; a += al
      }
      const o = (Y * W + X) * 4
      if (a) { out[o] = r / a + 0.5; out[o + 1] = g / a + 0.5; out[o + 2] = b / a + 0.5; out[o + 3] = a / ((x1 - x0) * (y1 - y0)) + 0.5 }
    }
  }
  return { width: W, height: H, data: out }
}

export function encodeBmp(px: Pixels, dpi: number): Buffer {
  const { width: w, height: h } = px, stride = (w * 3 + 3) & ~3, size = 54 + stride * h, b = Buffer.alloc(size), bgr = toRgb(px, true)
  b.write('BM', 0, 'latin1'); b.writeUInt32LE(size, 2); b.writeUInt32LE(54, 10)
  b.writeUInt32LE(40, 14); b.writeInt32LE(w, 18); b.writeInt32LE(h, 22); b.writeUInt16LE(1, 26); b.writeUInt16LE(24, 28)
  b.writeUInt32LE(stride * h, 34)
  const ppm = Math.round(dpi / 0.0254)
  b.writeInt32LE(ppm, 38); b.writeInt32LE(ppm, 42)
  for (let y = 0; y < h; y++) bgr.copy(b, 54 + (h - 1 - y) * stride, y * w * 3, (y + 1) * w * 3)
  return b
}

export function encodeTiff(px: Pixels, dpi: number): Buffer {
  const { width: w, height: h } = px, rgb = toRgb(px), rps = 256, strips: Buffer[] = []
  for (let y = 0; y < h; y += rps) strips.push(deflateSync(rgb.subarray(y * w * 3, Math.min(h, y + rps) * w * 3), { level: 6 }))
  const n = strips.length, tags = 12, ifd = 8, bits = ifd + 2 + tags * 12 + 4, res = bits + 6, offs = res + 8, cnts = offs + n * 4, dataAt = cnts + n * 4
  const head = Buffer.alloc(dataAt)
  head.write('II', 0, 'latin1'); head.writeUInt16LE(42, 2); head.writeUInt32LE(ifd, 4); head.writeUInt16LE(tags, ifd)
  let p = ifd + 2
  const tag = (id: number, type: 3 | 4 | 5, count: number, value: number): void => {
    head.writeUInt16LE(id, p); head.writeUInt16LE(type, p + 2); head.writeUInt32LE(count, p + 4)
    if (type === 3 && count === 1) head.writeUInt16LE(value, p + 8); else head.writeUInt32LE(value, p + 8)
    p += 12
  }
  let at = dataAt
  const off = strips.map(s => { const o = at; at += s.length; return o })
  tag(256, 4, 1, w); tag(257, 4, 1, h); tag(258, 3, 3, bits); tag(259, 3, 1, 8); tag(262, 3, 1, 2)
  tag(273, 4, n, n === 1 ? off[0]! : offs); tag(277, 3, 1, 3); tag(278, 4, 1, rps); tag(279, 4, n, n === 1 ? strips[0]!.length : cnts)
  tag(282, 5, 1, res); tag(283, 5, 1, res); tag(296, 3, 1, 2)
  for (let i = 0; i < 3; i++) head.writeUInt16LE(8, bits + i * 2)
  // Racional con milésimas: 120 dpi con escala 125 % da exacto, 100.8 también
  head.writeUInt32LE(Math.round(dpi * 1000), res); head.writeUInt32LE(1000, res + 4)
  off.forEach((o, i) => { head.writeUInt32LE(o, offs + i * 4); head.writeUInt32LE(strips[i]!.length, cnts + i * 4) })
  return Buffer.concat([head, ...strips])
}

/** Una página del tamaño de la imagen; las capturas más altas que una A4 se cortan en varias. */
export function encodePdf(px: Pixels, dpi: number): Buffer {
  const { width: w, height: h } = px, rgb = toRgb(px), ratio = 297 / 210
  const pageH = h / w <= ratio ? h : Math.max(1, Math.floor(w * ratio)), pages = Math.ceil(h / pageH)
  // El formato admite páginas de hasta 14400 puntos por lado
  const k = Math.min(72 / dpi, 14400 / Math.max(w, pageH))
  const objs: Buffer[] = []
  const add = (dict: string, stream?: Buffer): void => {
    const id = objs.length + 1
    objs.push(stream
      ? Buffer.concat([Buffer.from(`${id} 0 obj\n<< ${dict} /Length ${stream.length} >>\nstream\n`, 'latin1'), stream, Buffer.from('\nendstream\nendobj\n')])
      : Buffer.from(`${id} 0 obj\n<< ${dict} >>\nendobj\n`, 'latin1'))
  }
  const kids = Array.from({ length: pages }, (_, i) => 3 + i * 3)
  add('/Type /Catalog /Pages 2 0 R')
  add(`/Type /Pages /Count ${pages} /Kids [${kids.map(x => `${x} 0 R`).join(' ')}]`)
  for (let i = 0; i < pages; i++) {
    const hh = Math.min(pageH, h - i * pageH), W = +(w * k).toFixed(3), H = +(hh * k).toFixed(3), id = kids[i]!
    add(`/Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /XObject << /I ${id + 2} 0 R >> >> /Contents ${id + 1} 0 R`)
    add('', Buffer.from(`q ${W} 0 0 ${H} 0 0 cm /I Do Q`))
    add(`/Type /XObject /Subtype /Image /Width ${w} /Height ${hh} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode`,
      deflateSync(rgb.subarray(i * pageH * w * 3, (i * pageH + hh) * w * 3), { level: 6 }))
  }
  const head = Buffer.from('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n', 'latin1')
  let at = head.length
  const xref = objs.map(o => { const s = `${String(at).padStart(10, '0')} 00000 n \n`; at += o.length; return s })
  return Buffer.concat([head, ...objs, Buffer.from(`xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${xref.join('')}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${at}\n%%EOF\n`, 'latin1')])
}

// Es CommonJS: según quién lo cargue, las funciones quedan en el espacio de nombres o en default
const gif = 'quantize' in gifenc ? gifenc : (gifenc as { default: typeof gifenc }).default

/** Paleta exacta cuando hay 256 colores o menos, que en capturas de interfaz es frecuente. */
function exactPalette(rgb: Buffer): { index: Uint8Array; palette: number[][] } | null {
  const seen = new Map<number, number>(), palette: number[][] = [], index = new Uint8Array(rgb.length / 3)
  for (let i = 0, p = 0; i < rgb.length; i += 3, p++) {
    const key = rgb[i]! << 16 | rgb[i + 1]! << 8 | rgb[i + 2]!
    let at = seen.get(key)
    if (at === undefined) {
      if (palette.length === 256) return null
      at = palette.length
      seen.set(key, at)
      palette.push([rgb[i]!, rgb[i + 1]!, rgb[i + 2]!])
    }
    index[p] = at
  }
  return { index, palette }
}

export function encodeGif(px: Pixels): Buffer {
  const rgb = toRgb(px)
  let frame = exactPalette(rgb)
  if (!frame) {
    const flat = new Uint8Array(px.data.length)
    for (let i = 0, j = 0; i < flat.length; i += 4, j += 3) { flat[i] = rgb[j]!; flat[i + 1] = rgb[j + 1]!; flat[i + 2] = rgb[j + 2]!; flat[i + 3] = 255 }
    const palette = gif.quantize(flat, 256)
    frame = { index: gif.applyPalette(flat, palette), palette }
  }
  const e = gif.GIFEncoder()
  e.writeFrame(frame.index, px.width, px.height, { palette: frame.palette })
  e.finish()
  return Buffer.from(e.bytes())
}
