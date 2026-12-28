import { execFileSync, spawnSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { deflateSync } from 'node:zlib'
import { afterAll, describe, expect, it } from 'vitest'
import type { Pixels } from '../../src/shared/types'
import { encodeBmp, encodeGif, encodePdf, encodeTiff, shrink, toBgra } from '../../src/main/output/encode'
import { decodePng, encodePng, pngSize } from '../../src/main/output/png'
import { picture, plain, tempDir } from './apoyo'

const hasPillow = spawnSync('python', ['-c', 'import PIL']).status === 0
const hasPdf = spawnSync('python', ['-W', 'ignore', '-c', 'import pymupdf']).status === 0
const t = tempDir()
afterAll(() => t.clean())

interface Read { format: string; mode: string; size: [number, number]; dpi: [number, number]; frames: number; pages: number[][]; repaired: boolean }
function read(name: string, data: Uint8Array): Read & { rgba: Buffer } {
  const file = join(t.dir, name)
  writeFileSync(file, data)
  const [info] = JSON.parse(execFileSync('python', ['-I', join(import.meta.dirname, 'leer.py'), file], { encoding: 'utf8' })) as Read[]
  return { ...info!, rgba: readFileSync(`${file}.rgba`) }
}
const over = (px: Pixels): Buffer => {
  const b = Buffer.from(toBgra(px))
  for (let i = 0; i < b.length; i += 4) { const x = b[i]!; b[i] = b[i + 2]!; b[i + 2] = x }
  return b
}
const same = (a: Uint8Array, b: Uint8Array): boolean => Buffer.compare(a, b) === 0

describe('PNG', () => {
  it('ida y vuelta, con y sin transparencia, en medidas raras', () => {
    for (const [w, h] of [[1, 1], [3, 7], [257, 5], [64, 300]] as const) for (const alpha of [false, true]) {
      const px = picture(w, h, 3, alpha), png = encodePng(px, 96, 6)
      expect(pngSize(png)).toEqual({ width: w, height: h })
      expect(same(decodePng(png).data, px.data)).toBe(true)
    }
  })
  it('entiende los cinco filtros', () => {
    const w = 9, h = 10, src = picture(w, h, 5, true), row = w * 4, raw = Buffer.alloc(h * (row + 1))
    const at = (x: number, y: number): number => x < 0 || y < 0 ? 0 : src.data[y * row + x]!
    for (let y = 0; y < h; y++) {
      const f = raw[y * (row + 1)] = y % 5
      for (let x = 0; x < row; x++) {
        const a = at(x - 4, y), b = at(x, y - 1), c = x < 4 ? 0 : at(x - 4, y - 1), p = a + b - c
        const paeth = Math.abs(p - a) <= Math.abs(p - b) && Math.abs(p - a) <= Math.abs(p - c) ? a : Math.abs(p - b) <= Math.abs(p - c) ? b : c
        raw[y * (row + 1) + 1 + x] = at(x, y) - [0, a, b, (a + b) >> 1, paeth][f]!
      }
    }
    const good = encodePng(src, 96, 6), idat = good.indexOf('IDAT') - 4, z = deflateSync(raw), len = Buffer.alloc(4)
    len.writeUInt32BE(z.length)
    const png = Buffer.concat([good.subarray(0, idat), len, Buffer.from('IDAT'), z, Buffer.alloc(4), good.subarray(-12)])
    expect(same(decodePng(png).data, src.data)).toBe(true)
  })
  it('un archivo dañado da error en vez de colgarse', () => {
    const png = encodePng(picture(50, 50), 96, 6)
    for (const bad of [Buffer.alloc(0), Buffer.from('hola'), png.subarray(0, png.length / 2), Buffer.concat([png.subarray(0, 100), Buffer.alloc(300)])])
      expect(() => decodePng(bad)).toThrow('dañada')
    const lie = Buffer.from(png)
    lie.writeUInt32BE(9, 16)
    expect(() => decodePng(lie)).toThrow('dañada')
  })
})

describe.skipIf(!hasPillow)('los demás programas leen lo mismo (Pillow)', () => {
  it('PNG con densidad', () => {
    const px = picture(131, 77, 2, true), r = read('a.png', encodePng(px, 144, 6))
    expect(r).toMatchObject({ format: 'PNG', mode: 'RGBA', size: [131, 77], dpi: [144, 144] })
    expect(same(r.rgba, px.data)).toBe(true)
    expect(read('b.png', encodePng(picture(10, 10), 96, 1)).mode).toBe('RGB')
  })
  it('BMP y TIFF aplanados sobre blanco, con densidad', () => {
    // 600 filas = varias tiras de TIFF; 131 de ancho = relleno de fila en BMP
    const px = picture(131, 600, 2, true)
    for (const [name, format, data] of [['a.bmp', 'BMP', encodeBmp(px, 120)], ['a.tiff', 'TIFF', encodeTiff(px, 120)]] as const) {
      const r = read(name, data)
      expect(r).toMatchObject({ format, size: [131, 600], dpi: [120, 120] })
      expect(same(r.rgba, over(px))).toBe(true)
    }
    expect(same(read('c.tiff', encodeTiff(plain(1, 1, 9, 8, 7), 96)).rgba, Buffer.from([9, 8, 7, 255]))).toBe(true)
  })
  it('GIF exacto hasta 256 colores y aproximado por encima', () => {
    const few = plain(40, 30, 200, 10, 30)
    for (let i = 0; i < 255; i++) few.data.set([i, 255 - i, 77], i * 4)
    const a = read('a.gif', encodeGif(few))
    expect(a).toMatchObject({ format: 'GIF', size: [40, 30], frames: 1 })
    expect(same(a.rgba, few.data)).toBe(true)
    const many = picture(200, 150), b = read('b.gif', encodeGif(many))
    let diff = 0
    for (let i = 0; i < many.data.length; i++) diff += Math.abs(many.data[i]! - b.rgba[i]!)
    expect(diff / many.data.length).toBeLessThan(12)
    expect(same(read('c.gif', encodeGif(plain(3, 3, 1, 2, 3))).rgba, plain(3, 3, 1, 2, 3).data)).toBe(true)
  })
  it.skipIf(!hasPdf)('PDF de una página y paginado', () => {
    const px = picture(120, 80), one = read('a.pdf', encodePdf(px, 96))
    expect(one).toMatchObject({ repaired: false, pages: [[120, 80, 90, 60]] })
    expect(same(one.rgba, px.data)).toBe(true)
    const tall = picture(100, 1000, 4), many = read('b.pdf', encodePdf(tall, 96))
    expect(many.pages.map(p => p[1])).toEqual([141, 141, 141, 141, 141, 141, 141, 13])
    expect(many.repaired).toBe(false)
    expect(same(many.rgba, tall.data)).toBe(true)
  })
})

describe('miniaturas', () => {
  it('reduce promediando y nunca agranda', () => {
    const px = plain(400, 100, 0, 0, 0)
    for (let i = 0; i < px.data.length; i += 8) px.data.set([255, 255, 255], i)
    const s = shrink(px, 200, 200)
    expect([s.width, s.height]).toEqual([200, 50])
    expect([...s.data.subarray(0, 4)]).toEqual([128, 128, 128, 255])
    expect(shrink(px, 900, 900)).toBe(px)
    expect(shrink(picture(5000, 1), 100, 100)).toMatchObject({ width: 100, height: 1 })
  })
})
