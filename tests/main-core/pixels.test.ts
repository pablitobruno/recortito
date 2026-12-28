import { describe, expect, it } from 'vitest'
import { allocPixels, compose, crop, intersect, isBlack, paste, swapRB } from '../../src/main/platform/pixels'
import { clampRegion, cursorOn, isUncovered, windowsOn } from '../../src/main/capture/geometry'
import type { Pixels, WindowInfo } from '../../src/shared/types'

const solid = (w: number, h: number, v: number): Pixels => { const p = allocPixels(w, h); p.data.fill(v); return p }
const at = (p: Pixels, x: number, y: number): number => p.data[(y * p.width + x) * 4]!

describe('píxeles', () => {
  it('cambia BGRA por RGBA y fuerza opacidad', () => {
    expect([...swapRB(new Uint8Array([1, 2, 3, 0, 9, 8, 7, 0]))]).toEqual([3, 2, 1, 255, 7, 8, 9, 255])
    expect([...swapRB(new Uint8Array([1, 2, 3, 40]), false)]).toEqual([3, 2, 1, 40])
  })
  it('recorta y pega sin salirse', () => {
    const base = solid(4, 4, 1)
    paste(base, solid(3, 3, 9), 2, -1)
    expect([at(base, 2, 0), at(base, 3, 1), at(base, 1, 0), at(base, 2, 2)]).toEqual([9, 9, 1, 1])
    paste(base, solid(2, 2, 5), 10, 10)
    const c = crop(base, { x: 2, y: 0, w: 50, h: 2 })!
    expect([c.width, c.height, at(c, 0, 0), c.data.length]).toEqual([2, 2, 9, 16])
    expect(crop(base, { x: 4, y: 0, w: 2, h: 2 })).toBeNull()
  })
  it('reconoce una imagen toda negra', () => {
    const p = allocPixels(3, 3)
    expect(isBlack(p)).toBe(true)
    p.data[17] = 1
    expect(isBlack(p)).toBe(false)
  })
  it('compone monitores con origen negativo y deja los huecos negros y opacos', () => {
    const { bounds, frame } = compose([
      { bounds: { x: 0, y: 0, w: 4, h: 4 }, frame: solid(4, 4, 200) },
      { bounds: { x: -2, y: 1, w: 2, h: 2 }, frame: solid(2, 2, 100) }
    ])
    expect(bounds).toEqual({ x: -2, y: 0, w: 6, h: 4 })
    expect([at(frame, 0, 0), at(frame, 0, 1), at(frame, 2, 0)]).toEqual([0, 100, 200])
    expect(frame.data[3]).toBe(255)
    expect(() => compose([{ bounds: { x: 0, y: 0, w: 1, h: 1 }, frame: solid(1, 1, 0) }, { bounds: { x: 90000, y: 0, w: 1, h: 1 }, frame: solid(1, 1, 0) }])).toThrow(/demasiado grande/)
  })
})

describe('geometría de la captura', () => {
  const A = { x: 0, y: 0, w: 1920, h: 1080 }, B = { x: 1920, y: -200, w: 2560, h: 1440 }
  const win = (id: string, z: number, x: number, y: number, w: number, h: number, app = id): WindowInfo => ({ id, root: id, z, app, title: id, bounds: { x, y, w, h } })

  it('ajusta la última región a los monitores que quedan', () => {
    expect(clampRegion(null, [A])).toBeNull()
    expect(clampRegion({ x: 1800, y: 10, w: 300, h: 100 }, [A, B])).toEqual({ monitor: 1, region: { x: 1920, y: 10, w: 180, h: 100 } })
    expect(clampRegion({ x: 1800, y: 10, w: 300, h: 100 }, [A])).toEqual({ monitor: 0, region: { x: 1800, y: 10, w: 120, h: 100 } })
    expect(clampRegion({ x: 3000, y: 0, w: 10, h: 10 }, [A])).toBeNull()
  })
  it('reparte las ventanas por monitor en coordenadas relativas', () => {
    const list = [win('a', 0, 1900, 0, 100, 100), win('b', 1, 10, 10, 50, 50)]
    expect(windowsOn(list, B).map(w => [w.id, w.bounds])).toEqual([['a', { x: -20, y: 200, w: 100, h: 100 }]])
    expect(windowsOn(list, A).map(w => w.id)).toEqual(['a', 'b'])
  })
  it('parte el puntero entre dos monitores', () => {
    const c = { ...solid(10, 10, 7), x: 1915, y: 5 }
    expect(cursorOn(c, A)).toMatchObject({ x: 1915, y: 5, width: 5, height: 10 })
    expect(cursorOn(c, B)).toMatchObject({ x: 0, y: 205, width: 5, height: 10 })
    expect(cursorOn(c, { x: 5000, y: 0, w: 5, h: 5 })).toBeNull()
    expect(cursorOn(null, A)).toBeNull()
  })
  it('sabe si una ventana está a la vista entera', () => {
    const w = win('w', 3, 100, 100, 200, 200)
    expect(isUncovered(w, [w, win('otra', 1, 500, 500, 10, 10)], [A])).toBe(true)
    expect(isUncovered(w, [win('encima', 1, 250, 250, 100, 100), w], [A])).toBe(false)
    expect(isUncovered(w, [{ ...win('menu', 1, 250, 250, 100, 100, 'w'), menu: true }, w], [A])).toBe(true)
    // Otra ventana del mismo programa tapa como cualquiera; un diálogo suyo, no
    expect(isUncovered(w, [win('menu', 1, 250, 250, 100, 100, 'w'), w], [A])).toBe(false)
    expect(isUncovered(w, [{ ...win('dialogo', 1, 250, 250, 100, 100, 'w'), root: 'w' }, w], [A])).toBe(true)
    expect(isUncovered(win('x', 0, 1900, 0, 100, 100), [], [A, B])).toBe(false)
  })
  it('intersecta', () => { expect(intersect(A, { x: 1920, y: 0, w: 5, h: 5 })).toBeNull() })
})
