import { describe, expect, it } from 'vitest'
import { contrast, hexToRgb, hsvToRgb, palette, parseHex, readableOn, rgbToHex, rgbToHsv } from '../../src/renderer/common/color'
import { icons } from '../../src/renderer/common/icons'
import { parseNumber } from '../../src/renderer/common/number'
import { nextIndex } from '../../src/renderer/common/roving'
import { createTypeahead } from '../../src/renderer/common/typeahead'

describe('color', () => {
  it('lee hexadecimales', () => {
    expect(parseHex(' #ABC ')).toBe('#aabbcc')
    expect(parseHex('1a73E8')).toBe('#1a73e8')
    for (const bad of ['', '#12', '#12345', 'rojo', '#gggggg']) expect(parseHex(bad)).toBeNull()
  })
  it('ida y vuelta por HSV', () => { for (const c of [...palette.map(p => p.value), '#123456', '#fedcba']) expect(rgbToHex(hsvToRgb(rgbToHsv(hexToRgb(c))))).toBe(c) })
  it('el tilde se lee sobre cualquier color de la paleta', () => { for (const c of palette) expect(contrast(hexToRgb(c.value), hexToRgb(readableOn(c.value)))).toBeGreaterThanOrEqual(4.5) })
})

it('números escritos a mano', () => {
  expect(parseNumber('1,5')).toBe(1.5)
  expect(parseNumber(' 1 200 ')).toBe(1200)
  expect(parseNumber('-3')).toBe(-3)
  for (const bad of ['', 'abc', '1,2,3', '1e5', '-']) expect(parseNumber(bad)).toBeNull()
})

it('navegación de grupos', () => {
  expect(nextIndex('ArrowRight', 2, 3)).toBe(0)
  expect(nextIndex('ArrowLeft', 0, 3)).toBe(2)
  expect(nextIndex('ArrowDown', 1, 11, 6)).toBe(7)
  expect(nextIndex('ArrowDown', 7, 11, 6)).toBe(7)
  expect(nextIndex('a', 0, 3)).toBe(-1)
  expect(nextIndex('End', 0, 0)).toBe(-1)
})

describe('búsqueda al escribir', () => {
  const list = ['Copiar', 'Guardar', 'Compartir', 'Único']
  it('repetir la letra recorre', () => { const f = createTypeahead(); expect(f('c', list, -1, 0)).toBe(0); expect(f('c', list, 0, 100)).toBe(2); expect(f('c', list, 2, 200)).toBe(0) })
  it('junta letras y olvida tras la pausa', () => { const f = createTypeahead(); f('c', list, -1, 0); f('o', list, 0, 100); expect(f('m', list, 0, 200)).toBe(2); expect(f('g', list, 2, 2000)).toBe(1) })
  it('ignora acentos', () => expect(createTypeahead()('u', list, 0, 0)).toBe(3))
  it('sin coincidencia', () => expect(createTypeahead()('z', list, 0, 0)).toBe(-1))
})

it('cada ícono es un SVG sin estilos propios (la CSP los bloquearía)', () => {
  for (const [role, pair] of Object.entries(icons)) for (const svg of pair) {
    expect(svg, role).toMatch(/^<svg /)
    expect(svg, role).not.toMatch(/style=|<style|<script/)
  }
})
