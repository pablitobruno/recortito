import { describe, expect, it } from 'vitest'
import { buildAccelerator, keyOf, modifiersOf, originalKey, type KeyLike } from '../../src/renderer/common/accelerator'
import { defaultHotkeys } from '../../src/shared/settings'

const key = (code: string, k: string, extra: Partial<KeyLike> = {}): KeyLike => ({ code, key: k, keyCode: 0, ctrlKey: false, altKey: false, shiftKey: false, metaKey: false, ...extra })

describe('nombre de la tecla', () => {
  it.each([
    ['letra', key('KeyS', 's'), 'S'],
    ['letra según la distribución (AZERTY)', key('KeyQ', 'a'), 'A'],
    ['letra con AltGr', key('KeyQ', '@', { keyCode: 81 }), 'Q'],
    ['número con Mayús', key('Digit1', '!'), '1'],
    ['teclado numérico', key('Numpad5', '5'), 'num5'],
    ['función', key('F13', 'F13'), 'F13'],
    ['función que aprieta un programa: llega sin code', key('', 'F18', { keyCode: 129 }), 'F18'],
    ['Impr Pant', key('PrintScreen', 'PrintScreen'), 'PrintScreen'],
    ['flecha', key('ArrowUp', 'ArrowUp'), 'Up'],
    ['coma', key('Comma', ',', { keyCode: 188 }), ','],
    ['eñe: Electron no puede nombrarla', key('Semicolon', 'ñ', { keyCode: 192 }), null],
    ['tecla multimedia', key('MediaPlayPause', 'MediaPlayPause'), null]
  ])('%s', (_, e, expected) => expect(keyOf(e)).toBe(expected))
})

describe('tecla sustituta', () => {
  it('vuelve a la original solo con los modificadores que se reemplazan', () => {
    expect([originalKey('F19', []), originalKey('F19', ['Super']), originalKey('F18', ['Super', 'Shift']), originalKey('F17', ['Super', 'Shift'])]).toEqual(['PrintScreen', 'PrintScreen', 'S', 'T'])
    expect([originalKey('F18', []), originalKey('F18', ['Control', 'Shift']), originalKey('F17', ['Super', 'Control', 'Shift']), originalKey('K', []), originalKey(null, [])]).toEqual(['F18', 'F18', 'F17', 'K', null])
  })
})

describe('validación', () => {
  const build = (mods: Parameters<typeof buildAccelerator>[0], k: string | null, os: 'win32' | 'darwin' = 'win32') => buildAccelerator(mods, k, os)
  it('acepta lo que se puede registrar', () => {
    expect(build(['Control', 'Shift'], 'K')).toEqual({ ok: true, accelerator: 'Control+Shift+K' })
    expect(build([], 'PrintScreen')).toEqual({ ok: true, accelerator: 'PrintScreen' })
    expect(build(['Shift'], 'F6')).toEqual({ ok: true, accelerator: 'Shift+F6' })
  })
  it.each([[[], 'K'], [['Shift'], 'K'], [[], 'Up'], [['Shift'], 'Space'], [['Control'], null], [['Control'], 'C'], [['Alt'], 'F4']] as const)('rechaza %j + %s', (mods, k) => {
    const r = build([...mods], k)
    expect(r.ok).toBe(false)
  })
  it('reservadas por sistema', () => {
    expect(build(['Command'], 'Q', 'darwin').ok).toBe(false)
    expect(build(['Control'], 'C', 'darwin').ok).toBe(true)
  })
  it('escribe los predeterminados igual que la configuración', () => {
    const win = defaultHotkeys('win32'), mac = defaultHotkeys('darwin')
    expect(build(modifiersOf(key('', '', { metaKey: true, altKey: true }), 'win32'), 'C')).toEqual({ ok: true, accelerator: win.full })
    expect(build(modifiersOf(key('', '', { metaKey: true, shiftKey: true }), 'darwin'), '1', 'darwin')).toEqual({ ok: true, accelerator: mac.lite })
  })
})
