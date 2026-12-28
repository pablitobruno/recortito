import { inflateSync } from 'node:zlib'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { cut, encodePng, enlarge, opaque } from '../../src/main/recognize/image'
import { resourcePaths } from '../../src/main/recognize/paths'
import { readWithWindows, scales, tempFolder } from '../../src/main/recognize/windows'
import type { Pixels } from '../../src/shared/types'

const image = (width: number, height: number): Pixels =>
  ({ width, height, data: Uint8Array.from({ length: width * height * 4 }, (_, i) => (i & 3) === 3 ? 255 : i % 251) })

describe('imagen', () => {
  it('escribe un PNG con exactamente el recorte pedido', async () => {
    const px = image(5, 4)
    const png = await encodePng(px, { x: 1, y: 2, w: 3, h: 2 })
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([3, 2])
    const raw = inflateSync(png.subarray(41, 41 + png.readUInt32BE(33)))
    const expected = cut(px, { x: 1, y: 2, w: 3, h: 2 }).data
    expect([...raw]).toEqual([0, ...expected.subarray(0, 12), 0, ...expected.subarray(12)])
  })

  it('lo transparente pasa a blanco sin tocar la imagen original', () => {
    const px: Pixels = { width: 3, height: 1, data: Uint8Array.of(10, 20, 30, 255, 0, 0, 0, 0, 100, 100, 100, 128) }
    expect([...opaque(px).data]).toEqual([10, 20, 30, 255, 255, 255, 255, 255, 177, 177, 177, 255])
    expect(px.data[7]).toBe(0)
    expect(opaque(image(2, 2)).data).toHaveLength(16)
  })

  it('amplía sin pasarse de los bordes', () => {
    const flat: Pixels = { width: 2, height: 2, data: new Uint8Array(16).fill(255) }
    const big = enlarge(flat, 2)
    expect([big.width, big.height, new Set(big.data)]).toEqual([4, 4, new Set([255])])
  })
})

describe('ampliación para Windows', () => {
  it('duplica una región común y deja como está una pantalla 4K', () => {
    expect(scales(800, 600).first).toBe(2)
    expect(scales(3840, 2160)).toMatchObject({ first: 1, second: 2 })
  })
  it('lleva los recortes mínimos a 40 px o más y nunca pasa de 10.000', () => {
    expect(18 * scales(60, 18).first).toBeGreaterThanOrEqual(40)
    for (const [w, h] of [[9000, 30], [30, 9999], [8000, 5000], [10_000, 10_000]]) {
      const { first, second } = scales(w, h)
      expect(Math.max(w, h) * Math.max(first, second)).toBeLessThanOrEqual(10_000)
      expect(first).toBeGreaterThanOrEqual(1)
    }
  })
})

describe('archivos temporales', () => {
  let root = ''
  beforeEach(() => { root = mkdtempSync(join(tmpdir(), 'prueba ñandú ')) })
  afterEach(() => { rmSync(root, { recursive: true, force: true }) })

  it('borra la imagen aunque el lector falle, y la carpeta al terminar', async () => {
    const temp = tempFolder(root)
    let seen = ''
    const helper = { languages: async () => ['es'], stop() {}, read: async (path: string) => { seen = path; expect(existsSync(path)).toBe(true); throw new Error('roto') } }
    await expect(readWithWindows(helper, temp, image(50, 50), 'es')).rejects.toThrow('roto')
    expect(seen).toContain('ñandú')
    expect(readdirSync(dirname(seen))).toEqual([])
    temp.clear()
    expect(readdirSync(root)).toEqual([])
  })

  it('limpia lo que dejó un proceso que ya no existe y respeta lo ajeno', async () => {
    mkdirSync(join(root, 'recortito-ocr-99999999-abc'))
    mkdirSync(join(root, 'recortito-ocr-otra-cosa'))
    const temp = tempFolder(root)
    await temp.file(new Uint8Array(1))
    const left = readdirSync(root)
    expect(left).toHaveLength(2)
    expect(left).toContain('recortito-ocr-otra-cosa')
    temp.clear()
  })

  it('repite con más ampliación solo si el texto es chico', async () => {
    const asked: number[] = []
    const helper = (h: number) => ({ languages: async () => ['es'], stop() {}, read: async (_: string, __: string, scale: number) => { asked.push(scale); return [[{ text: 'a', box: { x: 0, y: 0, w: 5, h } }]] } })
    const temp = tempFolder(root)
    await readWithWindows(helper(9), temp, image(300, 100), 'es')
    await readWithWindows(helper(20), temp, image(300, 100), 'es')
    expect(asked).toEqual([2, 3, 2])
    temp.clear()
  })
})

it('rutas en desarrollo y empaquetado', () => {
  const dev = resourcePaths('C:\\Mi app ñ', 'C:\\x', false)
  expect([dev.ocrScript, dev.wasm, ...dev.tessdata].every(p => p.includes('Mi app ñ'))).toBe(true)
  const real = resourcePaths(process.cwd(), '', false)
  expect([real.ocrScript, real.wasm, ...real.tessdata].filter(p => !existsSync(p))).toEqual([])
  const app = resourcePaths(join('R', 'app.asar'), 'R', true)
  expect(app.ocrScript).toBe(join('R', 'ocr', 'ocr.ps1'))
  expect(new Set(app.tessdata.map(dirname))).toEqual(new Set([join('R', 'tessdata')]))
  expect(app.worker).toBe(join('R', 'app.asar', 'out', 'main', 'recognizer.js'))
})
