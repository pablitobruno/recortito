import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { beforeAll, expect, it } from 'vitest'
import { prepareZXingModule, writeBarcode, type WriteInputBarcodeFormat } from 'zxing-wasm/writer'
import { loadCodes, readCodes } from '../../src/main/recognize/codes'
import type { Pixels } from '../../src/shared/types'

const dist = join(process.cwd(), 'node_modules', 'zxing-wasm', 'dist')
beforeAll(async () => {
  await loadCodes(join(dist, 'reader', 'zxing_reader.wasm'))
  const b = readFileSync(join(dist, 'writer', 'zxing_writer.wasm'))
  await prepareZXingModule({ overrides: { wasmBinary: b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer }, fireImmediately: true })
})

const blank = (width: number, height: number): Pixels => ({ width, height, data: new Uint8Array(width * height * 4).fill(255) })

async function draw(px: Pixels, x0: number, y0: number, text: string, o: { format?: WriteInputBarcodeFormat; inverted?: boolean; turned?: boolean } = {}): Promise<void> {
  const { symbol } = await writeBarcode(text, { format: o.format ?? 'QRCode', scale: 1 })
  const s = 3
  const quiet = 10
  const bars = symbol.height === 1
  const h = bars ? 20 : symbol.height
  for (let v = 0; v < (h + 2 * quiet) * s; v++) {
    for (let u = 0; u < (symbol.width + 2 * quiet) * s; u++) {
      const mx = Math.floor(u / s) - quiet
      const my = Math.floor(v / s) - quiet
      const dark = mx >= 0 && my >= 0 && mx < symbol.width && my < h && symbol.data[(bars ? 0 : my) * symbol.width + mx] === 0
      const [x, y] = o.turned ? [x0 + v, y0 + u] : [x0 + u, y0 + v]
      px.data.fill(dark !== !!o.inverted ? 0 : 255, (y * px.width + x) * 4, (y * px.width + x) * 4 + 3)
    }
  }
}

it('lee varios códigos a la vez, girados e invertidos', async () => {
  const px = blank(900, 700)
  await draw(px, 0, 0, 'https://ejemplo.com/ñandú')
  await draw(px, 300, 0, 'girado', { turned: true })
  await draw(px, 600, 0, 'invertido', { inverted: true })
  await draw(px, 0, 350, '7791234567898', { format: 'EAN13' })
  expect((await readCodes(px)).map(c => c.text).toSorted()).toEqual(['7791234567898', 'girado', 'https://ejemplo.com/ñandú', 'invertido'])
})

it('lee barras claras sobre fondo oscuro', async () => {
  const px = blank(500, 200)
  await draw(px, 0, 0, 'ABC-1234', { format: 'Code128', inverted: true })
  expect(await readCodes(px)).toMatchObject([{ format: 'Code128', text: 'ABC-1234' }])
})

it('en una imagen larga no repite el código del solape y da su posición real', async () => {
  const px = blank(200, 9000)
  await draw(px, 0, 5400, 'largo')
  const found = await readCodes(px)
  expect(found).toHaveLength(1)
  expect(found[0].points[0].y).toBeGreaterThan(5400)
})
