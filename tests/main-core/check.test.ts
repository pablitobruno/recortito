import { describe, expect, it, vi } from 'vitest'
import { newDoc } from '../../src/shared/doc'
import type { CaptureDraft } from '../../src/shared/types'
import { args, parseArgs } from '../../src/main/app/check'

vi.mock('electron', () => ({ clipboard: {}, dialog: {}, ipcMain: {}, nativeImage: {}, shell: {}, app: {}, protocol: {}, session: {} }))
const { externalUrl, isInside } = await import('../../src/main/app/ipc')
const { safePath } = await import('../../src/main/app/protocol')

const px = (w: number, h: number, bytes = w * h * 4) => ({ width: w, height: h, data: new Uint8Array(bytes) })
const draft = (patch: Partial<CaptureDraft> = {}): CaptureDraft =>
  ({ base: px(4, 4), doc: newDoc(4, 4), flat: null, meta: { mode: 'region', app: 'a', title: 't', scaleFactor: 1.25, region: { x: -5, y: 0, w: 4, h: 4 } }, ...patch })
const finish = (d: unknown, actions: unknown = ['copy']) => parseArgs('overlay:finish', ['s', d, actions])

describe.skipIf(process.platform !== 'win32')('mostrar un archivo', () => {
  it('una carpeta de red vale solo si es la elegida para guardar', () => {
    const nas = '\\\\nas\\fotos\\capturas'
    expect(isInside(nas, `${nas}\\2026\\a.png`)).toBe(true)
    expect(isInside(nas, nas)).toBe(true)
    expect(isInside(nas, '\\\\nas\\fotos\\otra\\a.png')).toBe(false)
    expect(isInside(nas, `${nas}-ajena\\a.png`)).toBe(false)
    expect(isInside('C:\\capturas', '\\\\otro\\x\\a.png')).toBe(false)
  })
})

describe('argumentos de los canales', () => {
  it('cubre todos los canales del puente', async () => {
    const { readFileSync } = await import('node:fs')
    const preload = readFileSync('src/preload/index.ts', 'utf8').split('const events')[0]!
    const names = [...preload.matchAll(/'([a-z]+:[a-z-]+)'/g)].map(m => m[1]!)
    expect(Object.keys(args).sort()).toEqual([...new Set(names)].sort())
  })
  it('acepta una captura válida y descarta campos desconocidos', () => {
    const [, d] = finish({ ...draft(), sobra: 1 })
    expect(d).toEqual(draft())
    expect(d).not.toHaveProperty('sobra')
  })
  it('rechaza píxeles que no coinciden con su medida', () => {
    for (const base of [px(4, 4, 60), px(4, 4, 68), px(0, 4), px(4.5, 4, 72), px(40000, 1), { width: 4, height: 4, data: [1, 2] }, { width: 4, height: 4 }, null, 'x'])
      expect(() => finish(draft({ base: base as never }))).toThrow(/Dato inválido/)
  })
  it('acepta Uint8ClampedArray y corrige la alineación', () => {
    const odd = new Uint8Array(new ArrayBuffer(65), 1)
    odd[0] = 7
    const [, d] = finish(draft({ base: { width: 4, height: 4, data: odd }, flat: { width: 4, height: 4, data: new Uint8ClampedArray(64) as never } }))
    expect(d.base.data.byteOffset % 4).toBe(0)
    expect(d.base.data[0]).toBe(7)
    expect(d.flat!.data).toBeInstanceOf(Uint8Array)
  })
  it('revisa el documento por dentro', () => {
    const ok = { ...newDoc(4, 4), objs: [{ t: 'step', id: '1', color: '#fff', width: 1, x: 1, y: 1, r: 9 }] }
    expect(finish(draft({ doc: ok as never }))[1].doc.objs).toHaveLength(1)
    for (const doc of [{ ...ok, objs: [{ ...ok.objs[0], t: 'script' }] }, { ...ok, objs: [{ ...ok.objs[0], t: '__proto__' }] }, { ...ok, turns: 5 }, { ...ok, scale: NaN }, { ...ok, crop: { x: 0, y: 0, w: 5, h: 4 } }, { ...ok, v: 2 }])
      expect(() => finish(draft({ doc: doc as never }))).toThrow(/Dato inválido/)
  })
  it('rechaza acciones, cantidades y argumentos de más', () => {
    expect(() => finish(draft(), ['format-c'])).toThrow()
    expect(() => finish(draft(), 'copy')).toThrow()
    expect(() => parseArgs('app:info', ['extra'])).toThrow()
    expect(() => parseArgs('capture:start', [{ intent: 'lite', mode: 'region', delay: -1 }])).toThrow()
    expect(parseArgs('capture:start', [{ intent: 'lite', mode: 'region' }])).toEqual([{ intent: 'lite', mode: 'region' }])
    expect(() => parseArgs('settings:set', [[]])).toThrow()
    expect(parseArgs('settings:set', [{ ui: { toast: false } }])).toEqual([{ ui: { toast: false } }])
    expect(parseArgs('hotkeys:set', ['lite', null])).toEqual(['lite', null])
    expect(() => parseArgs('hotkeys:set', ['otro', null])).toThrow()
  })
})

describe('enlaces y archivos', () => {
  it('solo abre direcciones web y páginas de Configuración conocidas', () => {
    expect(externalUrl('https://ejemplo.test/a?b=1')).toBe('https://ejemplo.test/a?b=1')
    expect(externalUrl('ms-settings:easeofaccess-keyboard')).toBe('ms-settings:easeofaccess-keyboard')
    for (const u of ['file:///c:/x', 'javascript:alert(1)', 'ms-settings:otra', 'https://u:p@x.test', 'calc.exe', 'app://recortito/x', '']) expect(() => externalUrl(u)).toThrow()
  })
  it('no sirve archivos fuera de la carpeta de la interfaz', () => {
    expect(safePath('C:\\app\\r', '/full/index.html')?.replaceAll('\\', '/')).toBe('C:/app/r/full/index.html')
    for (const p of ['/../secreto', '/%2e%2e/x', '/..%5cx', '/a/../../x', '/C:/x', '/%00', '/%E0%A4%A']) expect(safePath('C:\\app\\r', p)).toBeNull()
  })
})
