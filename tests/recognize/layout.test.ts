import { describe, expect, it } from 'vitest'
import { lineHeight, readingOrder, type RawLine } from '../../src/main/recognize/layout'
import { mergeStrips, strips } from '../../src/main/recognize/strips'

/** Línea con palabras de 8 px por letra y 14 de alto. */
const line = (text: string, x: number, y: number, h = 14): RawLine => {
  let at = x
  return text.split(' ').map(t => {
    const box = { x: at, y, w: t.length * 8, h }
    at += box.w + 5
    return { text: t, box }
  })
}
const read = (lines: RawLine[]): string[] => readingOrder(lines).map(l => l.text)

describe('orden de lectura', () => {
  const left = ['uno dos tres cuatro', 'cinco seis siete ocho', 'nueve diez once doce']
  const right = ['trece catorce quince dieciséis', 'uno más uno son dos', 'fin de la otra columna']

  it('lee una columna completa antes que la otra, con título y pie de lado a lado', () => {
    const title = line('un título que ocupa todo el ancho de la página y sigue', 0, 0)
    const foot = line('un pie que también ocupa todo el ancho de la página', 0, 120)
    const cols = [0, 1, 2].flatMap(i => [line(left[i], 0, 30 + i * 24), line(right[i], 260, 30 + i * 24)])
    expect(read([foot, ...cols, title])).toEqual([title.map(w => w.text).join(' '), ...left, ...right, foot.map(w => w.text).join(' ')])
  })

  it('separa las columnas aunque el motor las haya unido en una línea', () => {
    expect(read([0, 1, 2].map(i => [...line(left[i], 0, i * 24), ...line(right[i], 260, i * 24)]))).toEqual([...left, ...right])
  })

  it('lee una tabla fila por fila', () => {
    const names = ['Nombre', 'Tamaño', 'Autor']
    const values = ['Informe.pdf', '2,4 MB', 'María Núñez']
    expect(read([...names.map((t, i) => line(t, 0, i * 32)), ...values.map((t, i) => line(t, 200, i * 32))]))
      .toEqual(['Nombre Informe.pdf', 'Tamaño 2,4 MB', 'Autor María Núñez'])
  })

  it('no mezcla un menú lateral con el contenido', () => {
    const menu = ['Capturar', 'Editor', 'Historial', 'Ajustes'].map((t, i) => line(t, 0, i * 36))
    const body = left.concat(right).map((t, i) => line(t, 200, 3 + i * 21))
    expect(read([...body, ...menu])).toEqual(['Capturar', 'Editor', 'Historial', 'Ajustes', ...left, ...right])
  })

  it('junta botones de una misma fila y mide la caja', () => {
    expect(readingOrder([line('Cancelar', 0, 0), line('Aceptar', 200, 1)])).toEqual([{ text: 'Cancelar Aceptar', box: { x: 0, y: 0, w: 256, h: 15 } }])
  })

  it('sin texto devuelve una lista vacía', () => {
    expect(readingOrder([])).toEqual([])
    expect(readingOrder([[{ text: '  ', box: { x: 0, y: 0, w: 1, h: 1 } }]])).toEqual([])
    expect(lineHeight([])).toBe(0)
  })
})

describe('tiras', () => {
  it('una imagen que entra no se corta', () => {
    expect(strips(3840, 2160, 10_000, 300)).toEqual([{ x: 0, y: 0, w: 3840, h: 2160 }])
  })

  it('cubre todo sin pasar el máximo y con el solape pedido', () => {
    for (const height of [10_001, 19_700, 19_701, 45_000]) {
      const s = strips(1000, height, 10_000, 300)
      expect(s[0].y).toBe(0)
      expect(s.at(-1)!.y + s.at(-1)!.h).toBe(height)
      for (let i = 1; i < s.length; i++) expect(s[i - 1].y + s[i - 1].h - s[i].y).toBeGreaterThanOrEqual(299)
      expect(s.every(r => r.h === 10_000)).toBe(true)
    }
  })

  it('en el solape queda una sola copia, y nunca la palabra partida por el corte', () => {
    const parts = [
      { strip: { x: 0, y: 0, w: 500, h: 1000 }, lines: [line('arriba', 0, 10), line('repetida acá', 0, 850), line('cortad4', 0, 986)] },
      { strip: { x: 0, y: 700, w: 500, h: 1000 }, lines: [line('repetida acá', 1, 851), line('cortada', 0, 986), line('abajo', 0, 1500)] }
    ]
    expect(mergeStrips(parts, 500, 1700).map(l => l.map(w => w.text).join(' '))).toEqual(['arriba', 'repetida acá', 'cortada', 'abajo'])
  })

  it('no confunde dos renglones iguales en lugares distintos', () => {
    const parts = [
      { strip: { x: 0, y: 0, w: 500, h: 1000 }, lines: [line('igual', 0, 750)] },
      { strip: { x: 0, y: 700, w: 500, h: 1000 }, lines: [line('igual', 0, 750), line('igual', 0, 774)] }
    ]
    expect(mergeStrips(parts, 500, 1700)).toHaveLength(2)
  })
})
