import { describe, expect, it } from 'vitest'
import { newDoc, type Doc, type Obj, type Rect } from '../../src/shared/doc'
import { box, clampCrop, dragRect, fitTo, hit, outputSize, resizeRect, rotateDoc, rotPt, rotRect, simplify, snapAngle, undoTurns, type Turns } from '../../src/renderer/editor/geometry'
import { applyHandle } from '../../src/renderer/editor/transform'
import { averages, cellSize } from '../../src/renderer/editor/redact'
import { History } from '../../src/renderer/editor/history'
import { Viewport } from '../../src/renderer/editor/viewport'
import { contrast, opaque } from '../../src/renderer/editor/color'
import { liteTools, tools } from '../../src/renderer/editor/tools'

class FakeImageData {
  data: Uint8ClampedArray
  constructor(public width: number, public height: number) { this.data = new Uint8ClampedArray(width * height * 4) }
}
globalThis.ImageData ??= FakeImageData as unknown as typeof ImageData

const none = { ratio: false, centre: false }
const rect = (id: string, x: number, y: number, w: number, h: number, more: object = {}): Obj => ({ id, t: 'rect', color: '#ff0000', width: 4, x, y, w, h, ...more })
const doc = (...objs: Obj[]): Doc => ({ ...newDoc(400, 300), objs })
const all: Turns[] = [0, 1, 2, 3]

describe('geometría', () => {
  it('girar y desgirar devuelve lo mismo', () => {
    for (const t of all) {
      const p = rotPt(rotPt({ x: 13, y: -7 }, t), undoTurns(t))
      expect([p.x + 0, p.y + 0]).toEqual([13, -7])
      expect(rotRect(rotRect({ x: 1, y: 2, w: 3, h: 4 }, t), undoTurns(t))).toEqual({ x: 1, y: 2, w: 3, h: 4 })
    }
  })
  it('redimensiona con ancla, proporción y centro', () => {
    const r: Rect = { x: 10, y: 10, w: 100, h: 50 }
    expect(resizeRect(r, 'se', { x: 20, y: 10 }, none)).toEqual({ x: 10, y: 10, w: 120, h: 60 })
    expect(resizeRect(r, 'nw', { x: 20, y: 10 }, none)).toEqual({ x: 30, y: 20, w: 80, h: 40 })
    expect(resizeRect(r, 'e', { x: 10, y: 99 }, { ratio: false, centre: true })).toEqual({ x: 0, y: 10, w: 120, h: 50 })
    expect(resizeRect(r, 'se', { x: 100, y: 0 }, { ratio: true, centre: false })).toEqual({ x: 10, y: 10, w: 200, h: 100 })
  })
  it('arrastra rectángulos y ajusta ángulos', () => {
    expect(dragRect({ x: 50, y: 50 }, { x: 20, y: 40 }, { ratio: true, centre: false })).toEqual({ x: 20, y: 20, w: 30, h: 30 })
    expect(dragRect({ x: 50, y: 50 }, { x: 60, y: 55 }, { ratio: false, centre: true })).toEqual({ x: 40, y: 45, w: 20, h: 10 })
    const s = snapAngle({ x: 0, y: 0 }, { x: 100, y: 8 })
    expect(s.y).toBeCloseTo(0)
  })
  it('elige el objeto de arriba, y el interior solo si no hay otro', () => {
    const d = doc(rect('grande', 0, 0, 200, 200), rect('chico', 50, 50, 50, 50), rect('lleno', 120, 120, 30, 30, { fill: '#00ff00' }))
    expect(hit(d, { x: 100, y: 1 })?.id).toBe('grande')
    expect(hit(d, { x: 75, y: 75 })?.id).toBe('chico')
    expect(hit(d, { x: 20, y: 150 })?.id).toBe('grande')
    expect(hit(d, { x: 130, y: 130 })?.id).toBe('lleno')
    expect(hit(d, { x: 300, y: 250 })).toBeUndefined()
  })
  it('espeja un trazo al cruzar el borde opuesto', () => {
    const pen: Obj = { id: 'p', t: 'pen', color: '#000', width: 2, pts: [{ x: 0, y: 0 }, { x: 10, y: 0 }] }
    const o = fitTo(pen, { x: 0, y: 0, w: 10, h: 0 }, { x: 0, y: 0, w: -10, h: 0 })
    expect(o.t === 'pen' && o.pts[1]!.x).toBe(-10)
  })
  it('con la imagen girada, los controles siguen lo que ve el usuario', () => {
    // Girado 90°, arrastrar a la derecha de la pantalla es ir hacia arriba en la imagen.
    const o = applyHandle(rect('a', 100, 100, 40, 20), 'e', { x: 0, y: -10 }, none, 1)
    expect(box(o)).toEqual({ x: 100, y: 90, w: 40, h: 30 })
  })
  it('simplifica sin perder las esquinas', () => {
    const pts = [...Array.from({ length: 50 }, (_, i) => ({ x: i, y: 0 })), ...Array.from({ length: 50 }, (_, i) => ({ x: 49, y: i }))]
    expect(simplify(pts, 0.5)).toEqual([{ x: 0, y: 0 }, { x: 49, y: 0 }, { x: 49, y: 49 }])
  })
  it('tamaño final y recorte válido', () => {
    expect(outputSize({ ...newDoc(400, 300), turns: 1, scale: 0.5 })).toEqual({ width: 150, height: 200 })
    expect(clampCrop({ x: -10, y: 290, w: 1000, h: 100 }, 400, 300)).toEqual({ x: 0, y: 290, w: 400, h: 10 })
    expect(clampCrop({ x: 500, y: 500, w: 0, h: 0 }, 400, 300)).toEqual({ x: 399, y: 299, w: 1, h: 1 })
  })
  it('cuatro giros devuelven el documento original', () => {
    const text: Obj = { id: 't', t: 'text', color: '#000', width: 1, x: 10, y: 20, w: 80, h: 30, text: 'a', size: 20, font: 'x', bold: false }
    let d = doc(text)
    for (let i = 0; i < 4; i++) d = rotateDoc(d, 1)
    expect(d).toEqual(doc(text))
  })
})

describe('ocultar', () => {
  it('cada celda es el promedio exacto, también las cortadas del borde', () => {
    const w = 23, h = 17, data = new Uint8Array(w * h * 4).map((_, i) => i % 4 === 3 ? 255 : (i * 37) % 251)
    const area = { x: 2, y: 3, w: 19, h: 11 }, cell = 8, out = averages(data, w, area, cell, true)
    expect([out.width, out.height]).toEqual([3, 2])
    for (let cy = 0; cy < 2; cy++) for (let cx = 0; cx < 3; cx++) for (let ch = 0; ch < 3; ch++) {
      let sum = 0, n = 0
      for (let y = cy * cell; y < Math.min(area.h, (cy + 1) * cell); y++) for (let x = cx * cell; x < Math.min(area.w, (cx + 1) * cell); x++) {
        sum += data[((area.y + y) * w + area.x + x) * 4 + ch]!
        n++
      }
      expect(out.data[(cy * 3 + cx) * 4 + ch]).toBe(Math.round(sum / n))
    }
  })
  it('lo transparente no aclara ni oscurece el promedio', () => {
    const out = averages([200, 100, 50, 255, 9, 9, 9, 0], 2, { x: 0, y: 0, w: 2, h: 1 }, 8, false)
    expect([...out.data]).toEqual([200, 100, 50, 128])
  })
  it('no admite celdas que dejen leer', () => {
    expect(cellSize(1)).toBe(6)
    expect(opaque('#11223300')).toBe('#112233')
  })
})

describe('historial', () => {
  it('une cambios seguidos y corta con otra acción', () => {
    const h = new History(doc()), a = doc(rect('a', 0, 0, 1, 1)), b = doc(rect('a', 1, 0, 1, 1)), c = doc(rect('a', 2, 0, 1, 1))
    h.commit(a, 'x', 0)
    h.commit(b, 'x', 500)
    h.commit(c, 'x', 3000)
    h.undo()
    expect(h.doc).toBe(b)
    h.undo()
    expect(h.doc.objs).toHaveLength(0)
    expect(h.canUndo).toBe(false)
    h.redo()
    expect(h.doc).toBe(b)
    h.commit(a)
    expect(h.canRedo).toBe(false)
  })
})

describe('vista', () => {
  it('ida y vuelta de coordenadas con zoom y giro', () => {
    for (const t of all) {
      const v = new Viewport(t, { x: 20, y: 10, w: 300, h: 200 }, false)
      v.resize(900, 700, 1.5)
      v.zoom(2.3, { x: 100, y: 90 })
      const p = v.toImage(v.toView({ x: 123, y: 45 }))
      expect(p.x).toBeCloseTo(123)
      expect(p.y).toBeCloseTo(45)
    }
  })
  it('el zoom deja quieto el punto del cursor y la imagen no se pierde', () => {
    const v = new Viewport(0, { x: 0, y: 0, w: 1000, h: 800 }, false)
    v.resize(900, 700, 1)
    const at = { x: 400, y: 300 }, before = v.toImage(at)
    v.zoom(3, at)
    expect(Math.abs(v.toImage(at).x - before.x)).toBeLessThan(0.5)
    v.pan(99999, 99999)
    expect(v.rect(v.area).x).toBeLessThanOrEqual(900 - 48)
  })
})

describe('herramientas', () => {
  it('letras únicas y subconjunto de Lite', () => {
    expect(new Set(tools.map(t => t.key)).size).toBe(tools.length)
    expect(liteTools.map(t => t.id)).toEqual(['arrow', 'rect', 'highlight', 'text', 'redact'])
  })
  it('contraste legible', () => {
    expect(contrast('#ffe500')).toBe('#1b1b1b')
    expect(contrast('#e81123')).toBe('#ffffff')
  })
})
