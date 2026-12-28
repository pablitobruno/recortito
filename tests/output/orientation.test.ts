import { describe, expect, it } from 'vitest'
import type { Pixels } from '../../src/shared/types'
import { jpegOrientation, orient } from '../../src/main/output/orientation'

/** Encabezado de un JPG con la etiqueta 0x0112, precedida por un bloque JFIF y otra etiqueta. */
function jpg(value: number, little: boolean): Uint8Array {
  const u16 = (n: number): number[] => little ? [n & 255, n >> 8] : [n >> 8, n & 255], u32 = (n: number): number[] => little ? [...u16(n), 0, 0] : [0, 0, ...u16(n)]
  const tiff = [...(little ? [0x49, 0x49] : [0x4d, 0x4d]), ...u16(42), ...u32(8), ...u16(2), ...u16(0x010f), ...u16(2), ...u32(1), ...u32(0), ...u16(0x0112), ...u16(3), ...u32(1), ...u16(value), 0, 0, ...u32(0)]
  const exif = [0x45, 0x78, 0x69, 0x66, 0, 0, ...tiff]
  return Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 4, 1, 1, 0xff, 0xe1, 0, exif.length + 2, ...exif, 0xff, 0xda, 0, 2])
}
/** Cada letra es un píxel. */
const of = (...rows: string[]): Pixels => {
  const text = rows.join(''), data = new Uint8Array(text.length * 4)
  for (let i = 0; i < text.length; i++) data.fill(text.charCodeAt(i), i * 4, i * 4 + 4)
  return { width: rows[0]!.length, height: rows.length, data }
}
const rows = (p: Pixels): string[] => Array.from({ length: p.height }, (_, y) => Array.from({ length: p.width }, (_, x) => String.fromCharCode(p.data[(y * p.width + x) * 4]!)).join(''))

describe('orientación de las fotos', () => {
  it('lee la etiqueta en los dos órdenes de bytes', () => {
    for (const little of [true, false]) for (let n = 1; n <= 8; n++) expect(jpegOrientation(jpg(n, little))).toBe(n)
  })
  it('lo que no se entiende queda como viene', () => {
    const good = jpg(6, true)
    for (const bad of [new Uint8Array(), Uint8Array.of(0x89, 0x50, 0x4e, 0x47), jpg(9, true), jpg(0, false), ...Array.from({ length: 40 }, (_, i) => good.subarray(0, i))]) expect(jpegOrientation(bad)).toBe(1)
  })
  it('endereza las ocho', () => {
    // Cómo queda guardada en cada caso la misma imagen, que derecha es abc / def
    const stored: Record<number, string[]> = {
      1: ['abc', 'def'], 2: ['cba', 'fed'], 3: ['fed', 'cba'], 4: ['def', 'abc'], 5: ['ad', 'be', 'cf'], 6: ['cf', 'be', 'ad'], 7: ['fc', 'eb', 'da'], 8: ['da', 'eb', 'fc']
    }
    for (const [n, saved] of Object.entries(stored)) expect([n, rows(orient(of(...saved), Number(n)))]).toEqual([n, ['abc', 'def']])
  })
  it('no depende de cómo estén alineados los bytes', () => {
    const p = of('ab', 'cd'), wide = new Uint8Array(17)
    wide.set(p.data, 1)
    expect(rows(orient({ ...p, data: wide.subarray(1) }, 3))).toEqual(['dc', 'ba'])
  })
})
