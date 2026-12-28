import { describe, expect, it, vi } from 'vitest'
import type { UploadHost } from '../../src/shared/types'
import { defaultSettings } from '../../src/shared/settings'
import { newDoc } from '../../src/shared/doc'
import { messageOf } from '../../src/renderer/full/lib/errors'
import { layoutGrid, moveIn, visibleRows } from '../../src/renderer/full/lib/grid'
import { addressProblem, consentsOf, factsOf, lifeText, missingFor } from '../../src/renderer/full/lib/hosts'
import { hotkeyOf, modes, textOf } from '../../src/renderer/full/lib/modes'
import { rejected } from '../../src/renderer/full/lib/patch'
import { parseProse } from '../../src/renderer/full/lib/prose'
import { Saver, type SaveState } from '../../src/renderer/full/lib/saver'
import { optionsFor, splitTools } from '../../src/renderer/full/lib/tools'
import { updateView } from '../../src/renderer/full/lib/updates'

describe('ajustes rechazados', () => {
  it('nombra solo lo que quedó distinto', () => {
    expect(rejected({ ui: { theme: 'dark' }, direct: ['copy'] }, { ui: { theme: 'dark', toast: true }, direct: ['copy'] })).toEqual([])
    expect(rejected({ output: { template: '..' }, liteAutoSave: true }, { output: { template: 'x' }, liteAutoSave: true })).toEqual(['output.template'])
  })
})

describe('errores', () => {
  it('un error sin explicación dice qué hacer', () => {
    expect(messageOf(new Error('Se cortó la conexión.'))).toBe('Se cortó la conexión.')
    expect(messageOf(new Error(''))).toMatch(/Probá de nuevo/)
  })
})

describe('grilla', () => {
  const items = Array.from({ length: 11 }, (_, i) => ({ id: `${i}`, createdAt: i < 5 ? 2 : 1 }))
  const grid = layoutGrid(items, at => `día ${at}`, { width: 640, minCard: 200, gap: 8, caption: 60, ratio: .5, head: 40 })
  it('reparte por día y por columna sin superponer', () => {
    expect(grid.columns).toBe(3)
    expect(grid.rows.map(r => r.kind === 'head' ? r.label : r.items.length)).toEqual(['día 2', 3, 2, 'día 1', 3, 3])
    for (let i = 1; i < grid.rows.length; i++) expect(grid.rows[i]!.top).toBe(grid.rows[i - 1]!.top + grid.rows[i - 1]!.height)
    expect(grid.height).toBe(grid.rows.at(-1)!.top + grid.rows.at(-1)!.height)
  })
  it('devuelve solo lo visible', () => {
    expect(visibleRows(grid.rows, 0, 41).length).toBe(2)
    expect(visibleRows(grid.rows, grid.height, grid.height + 100)).toEqual([])
    const many = layoutGrid(Array.from({ length: 5000 }, (_, i) => ({ id: `${i}`, createdAt: 1 })), () => 'x', { width: 900, minCard: 200, gap: 8, caption: 60, ratio: .6, head: 40 })
    expect(visibleRows(many.rows, 50000, 50800).length).toBeLessThan(8)
  })
  it('se mueve con el teclado entre filas desparejas', () => {
    expect(moveIn(grid.rows, 2, 'ArrowDown', 11)).toBe(4)
    expect(moveIn(grid.rows, 4, 'ArrowDown', 11)).toBe(6)
    expect(moveIn(grid.rows, 0, 'ArrowUp', 11)).toBe(0)
    expect(moveIn(grid.rows, 10, 'ArrowRight', 11)).toBe(10)
    expect(moveIn(grid.rows, 3, 'a', 11)).toBe(-1)
    expect(moveIn([], 0, 'ArrowDown', 0)).toBe(-1)
  })
  it('aguanta un ancho todavía sin medir', () => { expect(layoutGrid(items, () => 'x', { width: 0, minCard: 200, gap: 8, caption: 60, ratio: .5, head: 40 }).columns).toBe(1) })
})

describe('destinos', () => {
  const s3 = defaultSettings('win32', 'C:\\fotos').share.s3
  const base: UploadHost = { id: 'x', name: 'X', builtin: false, method: 'POST', url: 'https://fotos.ejemplo.com/subir', body: 'multipart', fileField: 'f', urlTemplate: '{response}', notice: '' }
  it('dice quién recibe, cuánto dura y si se borra', () => {
    expect(factsOf(base, s3)).toEqual({ who: 'fotos.ejemplo.com', life: 'El servicio no lo informa', removal: 'No' })
    expect(factsOf({ ...base, builtin: true, expires: 86400, deleteTemplate: 'x' }, s3)).toMatchObject({ life: '1 día', removal: expect.stringMatching(/^Sí/) })
    expect([lifeText(3600), lifeText(72 * 3600), lifeText(7 * 86400)]).toEqual(['1 hora', '3 días', '7 días'])
  })
  it('avisa qué falta', () => {
    const h = { ...base, id: 's3', name: 'S3', needsKey: true }
    const ready = { ...s3, endpoint: 'https://s3.ejemplo.com', region: 'auto', bucket: 'b', accessKeyId: 'k' }
    expect(missingFor(h, { ...s3, region: '' }, true)).toBe('Faltan datos: servidor, región, espacio e identificador de la clave.')
    expect(missingFor(h, { ...ready, endpoint: '', bucket: '' }, true)).toBe('Faltan datos: servidor y espacio.')
    expect(missingFor(h, { ...ready, accessKeyId: '' }, true)).toBe('Falta un dato: identificador de la clave.')
    expect(missingFor(h, { ...ready, endpoint: 'http://s3.ejemplo.com' }, true)).toMatch(/https/)
    expect(missingFor(h, ready, false)).toMatch(/clave secreta/)
    expect(missingFor(h, ready, true)).toBeNull()
    expect(missingFor(base, s3, false)).toBeNull()
    expect(addressProblem('http://127.0.0.1:9000')).toBeUndefined()
    expect(addressProblem('ftp://x')).toBeTruthy()
  })
  it('encuentra los permisos de S3 por prefijo', () => {
    expect(consentsOf({ ...base, id: 's3' }, ['s3:a/b', 'x', 'is.gd'])).toEqual(['s3:a/b'])
    expect(consentsOf(base, ['s3:a/b', 'x'])).toEqual(['x'])
  })
})

describe('modos de captura', () => {
  const m = (mode: string) => modes.find(x => x.mode === mode)!
  it('cada tarjeta muestra el atajo que hace lo que dice', () => {
    expect(modes.map(x => hotkeyOf(x, 'lite'))).toEqual(['lite', undefined, undefined, undefined, undefined, undefined])
    expect(modes.map(x => hotkeyOf(x, 'direct'))).toEqual(['directRegion', undefined, 'directWindow', undefined, 'directFullscreen', 'lastRegion'])
  })
  it('en directa no promete elegir', () => {
    expect(textOf(m('monitor'), 'lite')).toContain('a elección')
    expect(textOf(m('monitor'), 'direct')).toContain('donde está el puntero')
    expect(textOf(m('window'), 'direct')).toContain('estabas usando')
    expect(textOf(m('region'), 'direct')).toBe(textOf(m('region'), 'lite'))
  })
})

describe('documentos', () => {
  it('entiende títulos, listas, tablas y bloques', () => {
    expect(parseProse('# T\n\nuno **dos**\ntres\n\n- a `b`\n\n| x | y |\n|---|---|\n| 1 | [z](u) |\n\n```\nL  1\n\nL2\n```\n')).toEqual([
      { kind: 'h', text: 'T' }, { kind: 'p', text: 'uno dos tres' }, { kind: 'li', text: 'a b' }, { kind: 'table', head: ['x', 'y'], rows: [['1', 'z']] }, { kind: 'pre', text: 'L  1\n\nL2' }
    ])
  })
})

describe('guardado de la edición', () => {
  function make(send: () => Promise<void> = async () => {}) {
    const states: SaveState[] = [], flags = { busy: false, settled: 0, sent: 0 }
    const saver = new Saver({
      busy: () => flags.busy, settle: () => { flags.settled++ }, take: () => ({ doc: newDoc(1, 1), flat: null }),
      send: async () => { flags.sent++; await send() }, onState: s => { states.push(s) }
    }, 100)
    return { saver, states, flags }
  }
  it('junta los cambios seguidos en un solo envío', async () => {
    vi.useFakeTimers()
    const { saver, flags, states } = make()
    saver.touch(); await vi.advanceTimersByTimeAsync(60); saver.touch(); await vi.advanceTimersByTimeAsync(60)
    expect(flags.sent).toBe(0)
    await vi.advanceTimersByTimeAsync(60)
    expect([flags.sent, saver.dirty, states.at(-1)]).toEqual([1, false, 'saved'])
    vi.useRealTimers()
  })
  it('no corta un gesto y guarda cuando termina', async () => {
    vi.useFakeTimers()
    const { saver, flags } = make()
    flags.busy = true; saver.touch(); await vi.advanceTimersByTimeAsync(500)
    expect(flags.sent).toBe(0)
    flags.busy = false; saver.poke(); await vi.advanceTimersByTimeAsync(150)
    expect([flags.sent, flags.settled]).toEqual([1, 0])
    vi.useRealTimers()
  })
  it('un cambio durante el envío se manda después', async () => {
    let free = (): void => {}
    const { saver, flags } = make(() => new Promise(r => { free = r }))
    saver.touch()
    const done = saver.flush()
    await Promise.resolve(); await Promise.resolve()
    saver.touch(); free()
    // Lo que se dibuja después no demora a quien pidió copiar: lo manda el guardado automático
    await done
    expect([flags.sent, saver.dirty]).toEqual([1, true])
    await vi.waitFor(() => expect(flags.sent).toBe(2)); free()
    await vi.waitFor(() => expect(saver.dirty).toBe(false))
  })
  it('entrega lo que se veía al pedirlo, aunque se siga dibujando mientras espera', async () => {
    let now = 0, free = (): void => {}
    const sent: number[] = [], saver = new Saver({
      busy: () => false, settle() {}, take: () => ({ doc: newDoc(++now, 1), flat: null }), onState() {},
      send: ({ doc }) => { sent.push(doc.crop.w); return new Promise(r => { free = r }) }
    }, 100_000)
    saver.touch()
    const first = saver.flush()
    await vi.waitFor(() => expect(sent).toEqual([1]))
    saver.touch()
    const copies = [saver.flush(), saver.flush()]
    saver.touch(); now = 50
    free(); await first
    await vi.waitFor(() => expect(sent).toEqual([1, 2])); free()
    await Promise.all(copies)
    expect([sent, saver.dirty]).toEqual([[1, 2], true])
    saver.close()
  })
  it('si falla, queda pendiente y se puede reintentar', async () => {
    let bad = true
    const { saver, states } = make(async () => { if (bad) throw new Error('disco') })
    saver.touch()
    await expect(saver.flush()).rejects.toThrow('disco')
    expect([saver.dirty, states.at(-1)]).toEqual([true, 'error'])
    bad = false
    await saver.flush()
    expect([saver.dirty, states.at(-1)]).toEqual([false, 'saved'])
  })
  it('al salir manda lo pendiente una vez', () => {
    const { saver, flags } = make()
    saver.last(); expect(flags.sent).toBe(0)
    saver.touch(); saver.last(); expect(flags.sent).toBe(1)
  })
})

describe('barra de herramientas', () => {
  it('nunca pierde una herramienta', () => {
    for (const room of [-2, 0, 1, 5, 12, 13, 20]) {
      const { groups, rest } = splitTools(room)
      expect(groups.flat().length + rest.length).toBe(13)
      expect(groups.flat().length).toBe(Math.min(13, Math.max(1, room)))
    }
  })
  it('ofrece solo lo que comparten los objetos', () => {
    const style = { color: '#f00', width: 3, size: 20, strength: 10, fill: 'none', font: '', bold: false, background: false, redact: 'pixelate', stamp: 'check' } as Parameters<typeof optionsFor>[2]
    expect(optionsFor('redact', [], style).has('color')).toBe(false)
    expect(optionsFor('redact', [], { ...style, redact: 'solid' }).has('strength')).toBe(false)
    expect(optionsFor('select', [], style).size).toBe(0)
    expect([...optionsFor('select', [{ t: 'rect' }, { t: 'arrow' }] as never, style)].sort()).toEqual(['color', 'width'])
  })
})

describe('actualizaciones', () => {
  it('ofrece el botón que corresponde', () => {
    expect(updateView({ s: 'ready', version: '2.0.0' }, 'auto', String).install).toBe('Reiniciar ahora')
    expect(updateView({ s: 'available', version: '2.0.0' }, 'notify', String).install).toBe('Ir a la descarga')
    expect(updateView({ s: 'ready', version: '2.0.0' }, 'store', String).install).toBeUndefined()
    expect(updateView({ s: 'downloading', version: '2.0.0', percent: 41.6 }, 'auto', String)).toMatchObject({ percent: 41.6, text: expect.stringContaining('42 %') })
  })
})
