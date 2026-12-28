import { beforeEach, expect, it, vi } from 'vitest'

const e = vi.hoisted(() => ({ status: vi.fn(), getSources: vi.fn() }))
vi.mock('electron', () => ({ desktopCapturer: { getSources: e.getSources }, nativeImage: {}, screen: {}, systemPreferences: { getMediaAccessStatus: e.status } }))
const { createDarwin } = await import('../../src/main/platform/darwin')

beforeEach(() => { vi.resetAllMocks() })

it('traduce el permiso de grabación de pantalla', () => {
  const p = createDarwin(() => {}, () => new Map())
  expect(['granted', 'denied', 'restricted', 'not-determined'].map(s => { e.status.mockReturnValue(s); return p.permission() })).toEqual(['granted', 'denied', 'denied', 'unknown'])
  expect(e.status).toHaveBeenCalledWith('screen')
})

it('pide el permiso sin esperar ni fallar, aunque Electron rechace', async () => {
  // Así contesta Electron 45 sin permiso: rechaza con un texto, no con un Error
  e.getSources.mockImplementation(() => Promise.reject('Failed to get sources.'))
  const log = vi.fn(), p = createDarwin(log, () => new Map())
  expect(p.requestPermission!()).toBeUndefined()
  expect(e.getSources).toHaveBeenCalledWith({ types: ['screen'], thumbnailSize: { width: 0, height: 0 } })
  await new Promise(r => setTimeout(r)) // un rechazo sin atender haría fallar la prueba
  expect(log).not.toHaveBeenCalled()
})
