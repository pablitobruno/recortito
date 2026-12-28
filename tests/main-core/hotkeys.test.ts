import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createHotkeys, fakeRegistrar, normalize } from '../../src/main/app/hotkeys'
import { createKeySwap, swapFor, type Swap } from '../../src/main/app/key-swap'
import { defaultSettings, type Settings } from '../../src/shared/settings'
import type { HotkeyId, HotkeyStatus } from '../../src/shared/types'

/** Combinaciones con Impr Pant: son las que Windows no entrega. */
const printKeys = { lite: 'PrintScreen', full: 'Control+Shift+PrintScreen', directRegion: 'Shift+PrintScreen', directFullscreen: 'Control+PrintScreen' }

function setup(keys: Partial<Settings['hotkeys']> = {}, takenByOthers: string[] = []) {
  const s = defaultSettings('win32', 'C:\\x')
  Object.assign(s.hotkeys, printKeys, keys)
  const reg = fakeRegistrar(), fired: HotkeyId[] = [], sent: HotkeyStatus[][] = []
  for (const k of takenByOthers) reg.register(k, () => {})
  const actions = Object.fromEntries((Object.keys(s.hotkeys) as HotkeyId[]).map(id => [id, () => { fired.push(id) }])) as Record<HotkeyId, () => void>
  const set = vi.fn((p: { hotkeys?: Partial<Settings['hotkeys']> }) => { Object.assign(s.hotkeys, p.hotkeys); return s })
  const h = createHotkeys({ settings: { get: () => s, set: set as never }, registrar: reg, actions, onStatus: l => sent.push(l), log: () => {} })
  const state = (id: HotkeyId) => h.status().find(x => x.id === id)!.state
  return { h, reg, fired, sent, set, state, s }
}

describe('atajos', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  it('compara combinaciones escritas distinto', () => {
    expect(normalize('Shift+Ctrl+a', 'win32')).toBe(normalize('Control+Shift+A', 'win32'))
    expect(normalize('CommandOrControl+1', 'win32')).toBe('control+1')
    expect(normalize('CmdOrCtrl+1', 'darwin')).toBe('command+1')
  })
  it('informa cada estado', () => {
    const { h, state, sent } = setup({ directRegion: 'printscreen', directWindow: ' ', text: 'F9' }, ['F9'])
    h.apply()
    expect([state('lite'), state('directRegion'), state('directWindow'), state('text'), state('color')]).toEqual(['ok', 'duplicate', 'invalid', 'taken', 'off'])
    expect(sent).toHaveLength(1)
  })
  it('no guarda ni pierde el anterior si el nuevo está ocupado', () => {
    const { h, reg, set, fired, s } = setup({}, ['F9'])
    h.apply()
    expect(h.set('lite', 'F9').state).toBe('taken')
    expect(h.set('lite', 'Control+Shift+PrintScreen').state).toBe('duplicate')
    expect(set).not.toHaveBeenCalled()
    expect(s.hotkeys.lite).toBe('PrintScreen')
    reg.press('PrintScreen')
    expect(fired).toEqual(['lite'])
  })
  it('guarda y cambia el registro', () => {
    const { h, reg, fired, s } = setup()
    h.apply()
    expect(h.set('lite', 'F8')).toEqual({ id: 'lite', accelerator: 'F8', state: 'ok' })
    expect(s.hotkeys.lite).toBe('F8')
    expect(reg.press('PrintScreen')).toBe(false)
    reg.press('F8')
    expect(fired).toEqual(['lite'])
    expect(h.set('lite', null).state).toBe('off')
    expect(reg.press('F8')).toBe(false)
  })
  it('se suspende mientras se graba y vuelve solo si nadie avisa', () => {
    const { h, reg } = setup()
    h.apply()
    h.suspend(true)
    expect(reg.press('PrintScreen')).toBe(false)
    expect(h.set('lite', 'F8').state).toBe('ok')
    expect(reg.press('F8')).toBe(false)
    h.suspend(false)
    expect(reg.press('F8')).toBe(true)
    h.suspend(true)
    vi.advanceTimersByTime(61_000)
    expect(reg.press('F8')).toBe(true)
  })
  it('la prueba espera la tecla real y no dispara la captura', async () => {
    const { h, reg, fired } = setup()
    h.apply()
    const ok = h.test('lite')
    reg.press('PrintScreen')
    expect(await ok).toBe(true)
    expect(fired).toEqual([])
    const late = h.test('lite')
    vi.advanceTimersByTime(10_001)
    expect(await late).toBe(false)
    expect(await h.test('color')).toBe(false)
    reg.press('PrintScreen')
    expect(fired).toEqual(['lite'])
  })
})

describe('reemplazo de los atajos de Windows', () => {
  function replacing(keys: Partial<Settings['hotkeys']> = {}, taken: string[] = []) {
    const s = defaultSettings('win32', 'C:\\x')
    Object.assign(s.hotkeys, printKeys, keys)
    s.replaceWindows = true
    const reg = fakeRegistrar(), fired: HotkeyId[] = [], forks: { swaps: Swap[]; exit(code: number): void; killed: boolean }[] = []
    for (const k of taken) reg.register(k, () => {})
    const actions = Object.fromEntries((Object.keys(s.hotkeys) as HotkeyId[]).map(id => [id, () => { fired.push(id) }])) as Record<HotkeyId, () => void>
    const broken = vi.fn(() => { h.apply() })
    const swap = createKeySwap({
      fork(swaps) {
        const f = { swaps, exit: (_: number): void => {}, killed: false }
        forks.push(f)
        return { on: (_, fn) => { f.exit = fn }, kill: () => f.killed = true }
      }, onBroken: broken, log: () => {}
    })
    const set = (p: { hotkeys?: Partial<Settings['hotkeys']>; replaceWindows?: boolean }) => { Object.assign(s.hotkeys, p.hotkeys); s.replaceWindows = p.replaceWindows ?? s.replaceWindows; return s }
    const h = createHotkeys({ settings: { get: () => s, set: set as never }, registrar: reg, swap, actions, onStatus: () => {}, log: () => {} })
    return { s, h, reg, fired, forks, broken, live: () => forks.filter(f => !f.killed) }
  }

  it('traduce solo lo que Windows no entrega', () => {
    expect(swapFor('PrintScreen')).toEqual({ accelerator: 'F19', swap: { vk: 0x2c, mods: 0, to: 0x82 } })
    expect(swapFor('Shift+Super+S')).toEqual({ accelerator: 'shift+super+F18', swap: { vk: 0x53, mods: 12, to: 0x81 } })
    expect([swapFor('Control+S'), swapFor('Super+Control+Shift+S'), swapFor('Control+Shift+R'), swapFor('F19')]).toEqual([null, null, null, null])
  })
  it('suma las combinaciones de Windows a los atajos propios', () => {
    const t = replacing({ lite: 'Control+Shift+R', full: 'Alt+Shift+R', directRegion: 'Control+R' })
    t.h.apply()
    for (const k of ['Control+Shift+R', 'F19', 'Super+Shift+F18', 'Alt+F19', 'Super+F19', 'Super+Shift+F17']) expect(t.reg.press(k), k).toBe(true)
    expect(t.fired).toEqual(['lite', 'lite', 'lite', 'directWindow', 'directFullscreen', 'text'])
    expect(t.reg.press('PrintScreen')).toBe(false)
    expect(t.live()).toHaveLength(1)
    // Control+Impr Pant sigue asignado a la pantalla completa: también pasa por la sustituta
    expect(t.live()[0]!.swaps).toHaveLength(6)
  })
  it('un atajo propio tiene prioridad y se puede elegir aunque sea de Windows', () => {
    const t = replacing()
    t.h.apply()
    expect(t.h.set('color', 'Super+Shift+S').state).toBe('ok')
    t.reg.press('Super+Shift+F18')
    expect(t.fired).toEqual(['color'])
    expect(t.h.set('color', 'Alt+PrintScreen').state).toBe('ok')
    t.reg.press('Super+Shift+F18'); t.reg.press('Alt+F19')
    expect(t.fired).toEqual(['color', 'lite', 'color'])
  })
  it('un intento fallido no pierde las combinaciones de Windows', () => {
    const t = replacing({}, ['F9'])
    t.h.apply()
    expect(t.h.set('color', 'F9').state).toBe('taken')
    expect(t.reg.press('Super+Shift+F18')).toBe(true)
  })
  it('la combinación original queda de respaldo', () => {
    const t = replacing({}, ['Shift+F19'])
    t.h.apply()
    // Sobre un programa abierto como administrador llega la original
    expect(t.reg.press('Control+Shift+PrintScreen')).toBe(true)
    // Con la sustituta ocupada, no se retiene y se usa la original
    expect(t.h.status().find(s => s.id === 'directRegion')!.state).toBe('ok')
    expect(t.live()[0]!.swaps.some(s => s.vk === 0x2c && s.mods === 4)).toBe(false)
    expect(t.reg.press('Shift+PrintScreen')).toBe(true)
    t.h.stop()
    expect([t.reg.press('PrintScreen'), t.reg.press('F19')]).toEqual([false, false])
  })
  it('no retiene lo que no pudo registrar', () => {
    const t = replacing({}, ['Super+Shift+F18'])
    t.h.apply()
    expect(t.live()[0]!.swaps.some(s => s.vk === 0x53)).toBe(false)
  })
  it('al grabar siguen retenidas, pero sin disparar nada; se sueltan al apagarlo y al salir', () => {
    const t = replacing()
    t.h.apply(); t.h.apply()
    expect(t.forks).toHaveLength(1)
    t.h.suspend(true)
    expect(t.live()).toHaveLength(1)
    expect(t.reg.press('F19')).toBe(false)
    expect(t.h.set('text', 'Control+PrintScreen').state).toBe('duplicate')
    expect(t.h.set('text', 'Super+Shift+S').state).toBe('ok')
    expect(t.live()[0]!.swaps.some(s => s.vk === 0x53)).toBe(true)
    t.h.suspend(false)
    expect(t.reg.press('Super+Shift+F18')).toBe(true)
    expect(t.fired).toEqual(['text'])
    expect(t.live()).toHaveLength(1)
    t.s.replaceWindows = false; t.h.apply()
    expect(t.live()).toHaveLength(0)
    expect(t.reg.press('PrintScreen')).toBe(true)
    t.s.replaceWindows = true; t.h.apply(); t.h.stop()
    expect(t.live()).toHaveLength(0)
  })
  it('apagado, grabar o elegir una combinación de Windows no escucha el teclado ni lo activa', () => {
    const t = replacing()
    t.s.replaceWindows = false; t.h.apply()
    t.h.suspend(true)
    expect(t.h.set('text', 'Super+Shift+S').state).toBe('ok')
    t.h.suspend(false)
    expect([t.s.replaceWindows, t.forks.length]).toEqual([false, 0])
  })
  it('si el proceso falla tres veces, vuelve al registro común y se puede reintentar', () => {
    const t = replacing()
    t.h.apply()
    for (let i = 0; i < 3; i++) t.forks.at(-1)!.exit(3)
    expect(t.forks).toHaveLength(3)
    expect(t.broken).toHaveBeenCalledTimes(1)
    expect(t.reg.press('PrintScreen')).toBe(true)
    t.s.replaceWindows = false; t.h.apply(); t.s.replaceWindows = true; t.h.apply()
    expect(t.forks).toHaveLength(4)
  })
})
