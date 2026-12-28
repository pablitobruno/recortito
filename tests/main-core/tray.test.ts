import { expect, it, vi } from 'vitest'
import type { HotkeyStatus } from '../../src/shared/types'

vi.mock('electron', () => ({ Menu: {}, Tray: class {}, nativeImage: {}, nativeTheme: {} }))
const { trayMenu } = await import('../../src/main/app/tray')

it('la bandeja muestra solo los atajos que funcionan y no ofrece lo que no se puede', () => {
  vi.useFakeTimers()
  const fn = () => vi.fn(), lite = fn()
  const capture = { lite, directRegion: fn(), directWindow: fn(), directFullscreen: fn(), lastRegion: fn(), text: fn(), color: fn() }
  const base = { capture, openFull: fn(), settings: fn(), quit: fn() }
  const keys: HotkeyStatus[] = [{ id: 'lite', accelerator: 'PrintScreen', state: 'ok' }, { id: 'directRegion', accelerator: 'F9', state: 'taken' }]
  const menu = trayMenu({ ...base, checkUpdates: null }, keys)
  expect(menu.find(m => m.label === 'Capturar')).toMatchObject({ accelerator: 'PrintScreen', registerAccelerator: false })
  expect(menu.find(m => m.label === 'Capturar región')).not.toHaveProperty('accelerator')
  expect(menu.some(m => m.label === 'Buscar actualizaciones')).toBe(false)
  expect(trayMenu({ ...base, checkUpdates: fn() }, keys).some(m => m.label === 'Buscar actualizaciones')).toBe(true)
  ;(menu[0]!.click as () => void)()
  expect(lite).not.toHaveBeenCalled() // espera a que el menú se vaya de la pantalla
  vi.advanceTimersByTime(300)
  expect(lite).toHaveBeenCalledOnce()
  vi.useRealTimers()
})
