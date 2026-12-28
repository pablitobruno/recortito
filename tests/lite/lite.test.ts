import { describe, expect, it } from 'vitest'
import type { WindowInfo } from '../../src/shared/types'
import { formatColor } from '../../src/renderer/overlay/color'
import { linksIn, webLink } from '../../src/renderer/overlay/links'
import { clampPt, isUncovered, moveRect, ownerOf, partialNote, slide, span, visiblePart, windowAt } from '../../src/renderer/overlay/pick'
import { placeLoose, placeLoupe, placeNear } from '../../src/renderer/overlay/place'
import { nextOpacity, nextZoom } from '../../src/shared/pin'
import { drawnSize } from '../../src/renderer/pin/picture'

const view = { w: 1536, h: 960 }, screen = { w: 1920, h: 1200 }
const win = (id: string, z: number, x: number, y: number, w: number, h: number, app = id): WindowInfo => ({ id, root: id, z, app, title: id, bounds: { x, y, w, h } })

describe('elegir', () => {
  it('incluye los dos píxeles de las puntas, en cualquier dirección', () => {
    expect(span({ x: 0, y: 0 }, { x: 1919, y: 1199 })).toEqual({ x: 0, y: 0, ...screen })
    expect(span({ x: 9, y: 20 }, { x: 5, y: 20 })).toEqual({ x: 5, y: 20, w: 5, h: 1 })
  })
  it('nunca se sale del monitor', () => {
    expect(clampPt({ x: 5000, y: -4 }, screen)).toEqual({ x: 1919, y: 0 })
    expect(moveRect({ x: 10, y: 10, w: 100, h: 50 }, { x: -50, y: 5000 }, screen)).toEqual({ x: 0, y: 1150, w: 100, h: 50 })
    const [a, b] = slide({ x: 100, y: 100 }, { x: 20, y: 200 }, { x: -500, y: 10 }, screen)
    expect([a, b]).toEqual([{ x: 80, y: 110 }, { x: 0, y: 210 }])
  })
  it('toma la ventana de más arriba y sabe si algo la tapa', () => {
    const top = win('a', 0, 0, 0, 100, 100), low = win('b', 1, 50, 50, 200, 200), list = [top, low]
    expect(windowAt(list, { x: 60, y: 60 })).toBe(top)
    expect(windowAt(list, { x: 100, y: 100 })).toBe(low)
    expect(windowAt(list, { x: 900, y: 900 })).toBeNull()
    expect(isUncovered(top, list, screen)).toBe(true)
    expect(isUncovered(low, list, screen)).toBe(false)
    expect(isUncovered(win('c', 0, -5, 0, 50, 50), [], screen)).toBe(false)
    expect(ownerOf(list, { x: 100, y: 100, w: 100, h: 100 })).toBe(low)
    expect(visiblePart({ x: -10, y: 0, w: 20, h: 5 }, screen)).toEqual({ x: 0, y: 0, w: 10, h: 5 })
    expect(visiblePart({ x: 1920, y: 0, w: 20, h: 5 }, screen)).toBeNull()
  })
  it('otra ventana del mismo programa tapa; su diálogo y sus menús, no', () => {
    const low = win('b', 5, 50, 50, 200, 200, 'notas'), over = (x: Partial<WindowInfo>): boolean => isUncovered(low, [{ ...win('a', 0, 60, 60, 50, 50, 'notas'), ...x }, low], screen)
    expect(over({})).toBe(false)
    expect(over({ root: 'b' })).toBe(true)
    expect(over({ menu: true })).toBe(true)
    expect(over({ menu: true, app: 'otro' })).toBe(false)
    expect(partialNote(low, [win('a', 0, 60, 60, 50, 50), low])).toContain('con lo que la tapaba')
    expect(partialNote(low, [low])).toContain('la parte que entraba en el monitor')
  })
  it('lo propio tapa pero no se elige: una fijada deja ver lo de abajo y Completa no', () => {
    const low = win('b', 5, 0, 0, 200, 200), pin: WindowInfo = { ...win('p', 0, 50, 50, 50, 50), own: 'pin' }, full: WindowInfo = { ...win('t', 1, 100, 100, 50, 50), own: 'full' }, list = [pin, full, low]
    expect(windowAt(list, { x: 60, y: 60 })).toBe(low)
    expect(windowAt(list, { x: 110, y: 110 })).toBeNull()
    expect(windowAt(list, { x: 10, y: 10 })).toBe(low)
    expect(isUncovered(low, [pin, low], screen)).toBe(false)
    expect(isUncovered(low, [full, low], screen)).toBe(false)
  })
})

describe('ubicar', () => {
  const box = { w: 616, h: 48 }
  it('prefiere abajo, después arriba, y adentro cuando no queda lugar', () => {
    expect(placeNear({ x: 400, y: 200, w: 700, h: 300 }, box, view)).toMatchObject({ side: 'below', y: 510 })
    expect(placeNear({ x: 400, y: 600, w: 700, h: 350 }, box, view, { label: 26 })).toMatchObject({ side: 'above', y: 516 })
    expect(placeNear({ x: 0, y: 0, ...view }, box, view)).toMatchObject({ side: 'inside', y: 902 })
  })
  it('entra siempre en la pantalla', () => {
    for (let x = 0; x < view.w; x += 97) for (let y = 0; y < view.h; y += 83) for (const [w, h] of [[1, 1], [300, 200], [1500, 40], [40, 900]] as const) {
      const sel = { x, y, w: Math.min(w, view.w - x), h: Math.min(h, view.h - y) }
      const loupe = { w: 156, h: 164 }
      for (const [p, b] of [[placeNear(sel, box, view, { label: 26 }), box], [placeLoupe(sel, loupe, view), loupe]] as const) {
        expect(p.x).toBeGreaterThanOrEqual(8)
        expect(p.y).toBeGreaterThanOrEqual(8)
        expect(p.x + b.w).toBeLessThanOrEqual(view.w - 8)
        expect(p.y + b.h).toBeLessThanOrEqual(view.h - 8)
      }
    }
  })
  it('lo suelto no se amplía ni se deforma', () => {
    expect(placeLoose({ w: 640, h: 320 }, view, 1.25)).toMatchObject({ w: 512, h: 256 })
    const r = placeLoose({ w: 3520, h: 1200 }, view, 1.25)
    expect(r.w / r.h).toBeCloseTo(3520 / 1200)
    expect(r.w).toBeLessThanOrEqual(view.w - 96)
  })
})

describe('color', () => {
  it.each([
    [{ r: 0, g: 103, b: 192 }, '#0067C0', 'rgb(0, 103, 192)', 'hsl(208, 100%, 38%)', 'cmyk(100%, 46%, 0%, 25%)'],
    [{ r: 0, g: 0, b: 0 }, '#000000', 'rgb(0, 0, 0)', 'hsl(0, 0%, 0%)', 'cmyk(0%, 0%, 0%, 100%)'],
    [{ r: 255, g: 255, b: 255 }, '#FFFFFF', 'rgb(255, 255, 255)', 'hsl(0, 0%, 100%)', 'cmyk(0%, 0%, 0%, 0%)'],
    [{ r: 255, g: 0, b: 1 }, '#FF0001', 'rgb(255, 0, 1)', 'hsl(0, 100%, 50%)', 'cmyk(0%, 100%, 100%, 0%)']
  ])('%o', (c, ...want) => { expect((['hex', 'rgb', 'hsl', 'cmyk'] as const).map(f => formatColor(c, f))).toEqual(want) })
  it('el tono es exacto en todos los colores', () => {
    for (let r = 0; r < 256; r += 15) for (let g = 0; g < 256; g += 15) for (let b = 0; b < 256; b += 15) {
      const h = Number(/\((\d+)/.exec(formatColor({ r, g, b }, 'hsl'))![1]), max = Math.max(r, g, b), d = max - Math.min(r, g, b)
      const want = d === 0 ? 0 : max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4
      expect(Math.abs(h - want * 60) % 360, `${r},${g},${b}`).toBeLessThanOrEqual(.51)
    }
  })
})

describe('enlaces', () => {
  it('solo páginas web, sin claves disfrazadas', () => {
    expect(webLink(' https://recortito.test/qr ')).toBe('https://recortito.test/qr')
    expect(webLink('www.ejemplo.test')).toBe('https://www.ejemplo.test/')
    for (const bad of ['javascript:alert(1)', 'file:///C:/x', 'https://banco.test@malo.test/', 'https://a b', 'hola', 'https://']) expect(webLink(bad), bad).toBeNull()
  })
  it('los encuentra en un texto', () => {
    expect(linksIn('Mirá (https://a.test/x), www.b.test. y https://a.test/x!')).toEqual(['https://a.test/x', 'https://www.b.test/'])
  })
})

describe('captura fijada', () => {
  it('la rueda se detiene en el tamaño original y en los topes', () => {
    expect(nextZoom(.95, 1)).toBe(1)
    expect(nextZoom(1.05, -1)).toBe(1)
    expect(nextZoom(1, 1)).toBeCloseTo(1.1)
    expect(nextZoom(8, 3)).toBe(8)
    expect(nextZoom(.1, -3)).toBe(.1)
  })
  it('la opacidad no llega a desaparecer', () => {
    expect(nextOpacity(.3, -4)).toBe(.2)
    expect(nextOpacity(.8, 1)).toBe(.9)
    expect(nextOpacity(1, 1)).toBe(1)
  })
  it('no se deforma por el redondeo ni por el mínimo del sistema', () => {
    expect(drawnSize({ width: 603, height: 400 }, { width: 605, height: 400 }, 1)).toEqual({ width: 605, height: 400 })
    expect(drawnSize({ width: 30, height: 20 }, { width: 170, height: 49 }, 1)).toEqual({ width: 30, height: 20 })
    expect(drawnSize({ width: 3040, height: 2000 }, { width: 1520, height: 1000 }, .5)).toEqual({ width: 1520, height: 1000 })
  })
})
