// Códigos QR y de barras con zxing. El .wasm se lee del disco: nunca se descarga nada.
import { readFile } from 'node:fs/promises'
import { prepareZXingModule, readBarcodes, type ReaderOptions, type ReadResult } from 'zxing-wasm/reader'
import type { CodeHit, Pixels } from '../../shared/types'
import type { Pt } from '../../shared/doc'
import { cut } from './image'
import { strips } from './strips'

const MAX = 6000
const OVERLAP = 800

export async function loadCodes(wasm: string): Promise<void> {
  const b = await readFile(wasm)
  await prepareZXingModule({
    overrides: { wasmBinary: b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer },
    fireImmediately: true
  })
}

const scan = (px: Pixels, options: ReaderOptions): Promise<ReadResult[]> => readBarcodes(
  { width: px.width, height: px.height, data: new Uint8ClampedArray(px.data.buffer, px.data.byteOffset, px.width * px.height * 4), colorSpace: 'srgb' } as ImageData,
  { tryHarder: true, tryRotate: true, maxNumberOfSymbols: 50, ...options }
)

function invert(px: Pixels): Pixels {
  const data = new Uint8Array(px.data.length)
  for (let i = 0; i < data.length; i++) data[i] = (i & 3) === 3 ? 255 : 255 - px.data[i]
  return { ...px, data }
}

const near = (a: Pt[], b: Pt[]): boolean => a.every((p, i) => Math.hypot(p.x - b[i].x, p.y - b[i].y) < 20)

export async function readCodes(px: Pixels): Promise<CodeHit[]> {
  const out: CodeHit[] = []
  for (const r of strips(px.width, px.height, MAX, OVERLAP)) {
    const part = cut(px, r)
    let found = await scan(part, { tryInvert: true })
    // tryInvert alcanza para los códigos cuadrados; los de barras claras sobre fondo oscuro hay que darlos vuelta.
    if (!found.length) found = await scan(invert(part), { tryInvert: false, formats: ['AllLinear', 'PDF417'] })
    for (const f of found) {
      const p = f.position
      const hit: CodeHit = {
        format: f.format,
        text: f.text,
        points: [p.topLeft, p.topRight, p.bottomRight, p.bottomLeft].map(q => ({ x: q.x + r.x, y: q.y + r.y }))
      }
      // En el solape de dos tiras el mismo código aparece dos veces.
      if (hit.text && !out.some(o => o.text === hit.text && o.format === hit.format && near(o.points, hit.points))) out.push(hit)
    }
  }
  return out
}
