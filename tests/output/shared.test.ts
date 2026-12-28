import { describe, expect, it } from 'vitest'
import { expandName, formatDate, nameVariables, previewName, safeSegment, sampleContext, shorten, templateProblem, uploadName, usesCounter } from '../../src/shared/filename'
import { forMac, parseChangelog } from '../../src/shared/novedades'

const c = sampleContext(7)
describe('nombres de archivo', () => {
  it('reemplaza todas las variables documentadas', () => {
    expect(expandName('Captura {fecha} {hora}', c)).toBe('Captura 2026-12-27 18.05.09')
    expect(expandName('{ventana} {app} {contador} {ancho}x{alto} {modo}', c)).toBe('Informe anual Navegador 7 1280x720 región')
    for (const v of nameVariables) expect(expandName(v.name, { ...c, counter: 1 })).toBe(v.example)
  })
  it('acepta formatos de fecha y ceros en el contador', () => {
    expect(expandName('{fecha:dd-MM-yy} {hora:HH.mm} {contador:4}', c)).toBe('27-12-26 18.05 0007')
    expect(formatDate(c.date, 'dddd dd MMMM yyyy SSS')).toBe('domingo 27 diciembre 2026 000')
  })
  it('para subir: el mismo nombre, sin la ventana, el programa ni espacios', () => {
    const up = (t: string): string => uploadName(t, c)
    expect(up('Captura {fecha} {hora}')).toBe('Captura_2026-12-27_18.05.09')
    expect(up('{app}/{ventana} - {fecha}')).toBe('2026-12-27')
    expect(up('Trabajo ({app}) - {ventana} - {hora:HH.mm}')).toBe('Trabajo_-_18.05')
    expect([up('{ventana}'), up('{app}/{ventana}'), up('')]).toEqual(['Captura', 'Captura', 'Captura'])
    expect(up('-- {modo} --')).toBe('--_región_--')
    expect(up('x'.repeat(300)).length).toBe(100)
  })
  it('crea subcarpetas con cualquiera de las barras, sin salir de la carpeta', () => {
    expect(expandName('{fecha:yyyy}/{fecha:MM}\\{app}/x', c)).toBe('2026/12/Navegador/x')
    expect(expandName('../../{fecha}/..\\./x', c)).toBe('2026-12-27/x')
    expect(expandName('/C:\\Windows/x', c)).toBe('C-/Windows/x')
    expect(expandName('{fecha:dd/MM}', c)).toBe('27-12')
  })
  it('un título no puede crear carpetas ni engañar con la extensión', () => {
    expect(expandName('{ventana}', { ...c, title: '..\\..\\a/b:c*?"<>|' })).toBe('-..-a-b-c------')
    expect(expandName('{ventana}/x', { ...c, title: '..' })).toBe('x')
    expect(expandName('{ventana}', { ...c, title: 'foto\u202Egnp.exe\u0007' })).toBe('fotognp.exe')
    expect(expandName('{ventana}', { ...c, title: '' })).toBe('Captura')
    expect(expandName('{ventana}', { ...c, title: '{fecha}' })).toBe('{fecha}')
  })
  it('evita nombres reservados, puntos finales y nombres largos', () => {
    for (const n of ['CON', 'nul', 'com1', 'LPT9.txt', 'aux .x', 'COM²']) expect(safeSegment(n)).toBe(`_${n}`)
    expect(safeSegment('console')).toBe('console')
    expect(safeSegment('hola. . .')).toBe('hola')
    expect(expandName('x'.repeat(400), c).length).toBe(120)
    const emoji = shorten('😀'.repeat(200), 121, 1000)
    expect(emoji.length).toBe(120)
    expect(emoji.isWellFormed()).toBe(true)
    expect(new TextEncoder().encode(expandName('漢'.repeat(300), c)).length).toBeLessThanOrEqual(240)
    // Un título larguísimo no se come la fecha
    expect(expandName('{ventana} {fecha}', { ...c, title: 'a'.repeat(500) })).toMatch(/2026-12-27$/)
  })
  it('avisa sobre plantillas con problemas', () => {
    expect(templateProblem('{fehca}')).toContain('{fehca}')
    expect(templateProblem('  ')).toContain('vacío')
    expect(templateProblem('Captura {fecha}')).toBeNull()
    expect(previewName('{fehca}', 'png')).toBe('{fehca}.png')
    expect(usesCounter('a {contador:3}')).toBe(true)
    expect(usesCounter('a {fecha}')).toBe(false)
  })
})

describe('novedades', () => {
  it('lee el formato de release-please', () => {
    const md = `# Changelog\n\n## [1.3.0-beta.1](https://github.com/a/b/compare/v1...v2) (2026-12-20)\n\n\n### Novedades\n\n* **captura:** agrega \`Lite\` ([#12](https://x/12)) ([abcdef1](https://x/c))\n* Mirá la [guía](https://x)\n\n### Correcciones\n\n* arregla algo ([abcdef1](https://x/c)), closes [#3](https://x/3)\n\n## 1.2.0 (2026-11-01)\r\n\r\n### Novedades\r\n- con guion\r\n\n## Sin publicar\n### Otra\n* no va\n`
    expect(parseChangelog(md)).toEqual([
      { version: '1.3.0-beta.1', fecha: '2026-12-20', secciones: [
        { titulo: 'Novedades', items: ['captura: agrega Lite', 'Mirá la guía'] },
        { titulo: 'Correcciones', items: ['arregla algo, closes #3'] }] },
      { version: '1.2.0', fecha: '2026-11-01', secciones: [{ titulo: 'Novedades', items: ['con guion'] }] }
    ])
    expect(parseChangelog('')).toEqual([])
  })
})

describe('novedades en macOS', () => {
  it('no nombra lo que solo existe en Windows, ni deja secciones vacías', () => {
    const note = { version: '1.0.0', fecha: null, secciones: [{ titulo: 'Novedades', items: ['Historial con búsqueda.', 'Impr Pant y Win + Mayús + S abren la app.', 'Capturá una ventana.'] }, { titulo: 'Correcciones', items: ['La barra de Windows ya no tapa la captura.'] }] }
    expect(forMac([note])).toEqual([{ ...note, secciones: [{ titulo: 'Novedades', items: ['Historial con búsqueda.', 'Capturá una ventana.'] }] }])
  })
})
