import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defaultSettings } from '../../src/shared/settings'
import { newDoc } from '../../src/shared/doc'
import type { CaptureRef, Recognition } from '../../src/shared/types'
import { createReader } from '../../src/main/recognize/reader'

const ref = (id: string, rev = 1, side = 10): CaptureRef =>
  ({ id, rev, width: side, height: side, createdAt: 0, meta: { mode: 'region', app: '', title: '', scaleFactor: 1, region: null }, stored: true })

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers() })

function setup() {
  const settings = defaultSettings('win32', 'C:\\x'), refs = new Map<string, CaptureRef>(), texts: [string, string, number][] = [], log = vi.fn()
  const state = { busy: false, engine: 'windows' as 'windows' | 'tesseract', found: { text: ' Hola ', lines: [], codes: [{ format: 'QRCode', text: 'x', points: [] }], engine: 'windows' } as Recognition }
  const recognize = vi.fn(async () => state.found)
  let image: (r: CaptureRef) => void = () => {}
  const px = { width: 1, height: 1, data: new Uint8Array(4) }
  const reader = createReader({
    settings: { get: () => settings }, busy: () => state.busy, log, recognizer: { recognize, engine: async () => state.engine },
    store: {
      get: async id => { const r = refs.get(id); return r ? { ...r, base: px, doc: newDoc(1, 1), delivered: false } : null },
      flat: async id => refs.has(id) ? px : null, setText: (id, text, rev) => { texts.push([id, text, rev]) },
      onImage: fn => { image = fn; return () => {} }
    }
  })
  return { settings, state, texts, log, recognize, reader, add: (r: CaptureRef) => { refs.set(r.id, r); image(r) }, refs }
}

describe('lectura en segundo plano', () => {
  it('lee cada captura nueva y guarda texto y códigos con su versión', async () => {
    const t = setup()
    t.add(ref('a')); t.add(ref('b'))
    await vi.advanceTimersByTimeAsync(1400)
    expect(t.recognize).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(300)
    expect(t.texts).toEqual([['a', 'Hola\nx', 1], ['b', 'Hola\nx', 1]])
  })
  it('una seguidilla de ediciones se lee una sola vez, al final', async () => {
    const t = setup()
    for (const rev of [2, 3, 4]) { t.add(ref('a', rev)); await vi.advanceTimersByTimeAsync(3000) }
    expect(t.recognize).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(3000)
    expect(t.texts).toEqual([['a', 'Hola\nx', 4]])
  })
  it('espera a que termine la captura en curso', async () => {
    const t = setup()
    t.state.busy = true
    t.add(ref('a'))
    await vi.advanceTimersByTimeAsync(10_000)
    expect(t.recognize).not.toHaveBeenCalled()
    t.state.busy = false
    await vi.advanceTimersByTimeAsync(600)
    expect(t.recognize).toHaveBeenCalledTimes(1)
  })
  it('respeta los ajustes, no repite y deja las grandes si solo hay Tesseract', async () => {
    const t = setup()
    t.settings.history.readText = false
    t.add(ref('a'))
    await vi.advanceTimersByTimeAsync(3000)
    t.settings.history.readText = true
    t.state.engine = 'tesseract'
    t.add(ref('b', 1, 4000))
    await vi.advanceTimersByTimeAsync(3000)
    expect(t.recognize).not.toHaveBeenCalled()
    t.refs.set('c', ref('c'))
    await t.reader.read('c')
    t.add(ref('c'))
    await vi.advanceTimersByTimeAsync(3000)
    expect(t.recognize).toHaveBeenCalledTimes(1)
  })
  it('con la lectura o el historial apagados, leer a pedido no deja el texto en el historial', async () => {
    const t = setup()
    t.refs.set('a', ref('a'))
    for (const off of ['readText', 'enabled'] as const) {
      t.settings.history[off] = false
      expect((await t.reader.read('a')).text).toBe(' Hola ')
      t.settings.history[off] = true
    }
    expect(t.texts).toEqual([])
    // No cuenta como leída: al prenderla, la próxima versión se lee
    t.add(ref('a'))
    await vi.advanceTimersByTimeAsync(3000)
    expect(t.texts).toHaveLength(1)
  })
  it('sin lector no guarda nada; un fallo se registra y sigue con la próxima', async () => {
    const t = setup()
    t.state.found = { ...t.state.found, text: '', engine: 'none' }
    t.add(ref('a'))
    await vi.advanceTimersByTimeAsync(2000)
    t.recognize.mockRejectedValueOnce(new Error('roto'))
    t.add(ref('b')); t.add(ref('c'))
    await vi.advanceTimersByTimeAsync(2000)
    expect([t.recognize.mock.calls.length, t.log.mock.calls.length, t.texts]).toEqual([3, 1, []])
    t.reader.stop()
    t.add(ref('d'))
    await vi.advanceTimersByTimeAsync(5000)
    expect(t.recognize).toHaveBeenCalledTimes(3)
    await expect(t.reader.read('zzz')).rejects.toThrow('ya no está')
  })
})
