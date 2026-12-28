import { EventEmitter } from 'node:events'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AppUpdater } from 'electron-updater'
import type { UpdateMode, UpdateState } from '../../src/shared/types'
import { createUpdater, detectMode } from '../../src/main/app-update/updater'
import { app } from './electron-falso'
import { settingsIn, tempDir } from './apoyo'

vi.mock('electron', () => import('./electron-falso'))
let t: ReturnType<typeof tempDir>
beforeEach(() => { t = tempDir(); vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers(); app.isPackaged = false; delete process.env.PORTABLE_EXECUTABLE_FILE; t.clean() })

function setup(mode: UpdateMode, version: string | null = '9.0.0') {
  const fake = Object.assign(new EventEmitter(), {
    allowPrerelease: false, autoDownload: true, autoInstallOnAppQuit: true, setFeedURL: vi.fn(),
    checkForUpdates: vi.fn(async () => version ? { isUpdateAvailable: true, updateInfo: { version } } : { isUpdateAvailable: false, updateInfo: { version: '0.1.0' } }),
    downloadUpdate: vi.fn(async () => { fake.emit('download-progress', { percent: 41.6 }); fake.emit('update-downloaded', { version }); return [] as string[] }),
    quitAndInstall: vi.fn()
  })
  const load = vi.fn(async () => fake as unknown as AppUpdater), states: UpdateState[] = [], busy = { value: false }, opened: string[] = [], leave = { ask: vi.fn(async () => true), cancel: vi.fn() }
  const settings = settingsIn(t.dir)
  const updater = createUpdater({ settings, repo: 'ana/recortito', mode, load, busy: () => busy.value, leave, onState: s => states.push(s), openExternal: async u => { opened.push(u) } })
  return { fake, load, states, busy, opened, leave, settings, updater }
}

describe('modo', () => {
  it('según cómo se distribuye', () => {
    expect(detectMode('a/b')).toBe('off')
    app.isPackaged = true
    expect(detectMode(null)).toBe('off')
    expect(detectMode('sin-barra')).toBe('off')
    expect(detectMode('a/b')).toBe(process.platform === 'darwin' ? 'notify' : 'auto')
    process.env.PORTABLE_EXECUTABLE_FILE = 'x'
    expect(detectMode('a/b')).toBe('notify')
  })
  it('sin repositorio no se carga nada ni se usa la red', async () => {
    const load = vi.fn(), u = createUpdater({ settings: settingsIn(t.dir), busy: () => false, load })
    u.start()
    await vi.advanceTimersByTimeAsync(24 * 3_600_000)
    expect(await u.check(true)).toEqual({ s: 'idle' })
    u.install()
    expect(u.mode()).toBe('off')
    expect(load).not.toHaveBeenCalled()
  })
})

describe('automático', () => {
  it('busca a los 30 s y cada 6 h, descarga e instala cuando se pide', async () => {
    const { fake, states, updater, load } = setup('auto')
    updater.start()
    updater.start()
    await vi.advanceTimersByTimeAsync(29_000)
    expect(load).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(2_000)
    expect(states.map(s => s.s)).toEqual(['checking', 'available', 'downloading', 'downloading', 'ready'])
    expect(states[3]).toEqual({ s: 'downloading', version: '9.0.0', percent: 42 })
    expect(fake.setFeedURL).toHaveBeenCalledWith({ provider: 'github', owner: 'ana', repo: 'recortito' })
    await vi.advanceTimersByTimeAsync(6 * 3_600_000)
    expect(fake.checkForUpdates).toHaveBeenCalledTimes(1)
    expect(fake.quitAndInstall).not.toHaveBeenCalled()
    updater.install()
    await vi.advanceTimersByTimeAsync(0)
    expect(fake.quitAndInstall).toHaveBeenCalledWith(true, true)
  })
  it('nunca instala durante una captura', async () => {
    const { fake, busy, updater } = setup('auto')
    await updater.check(true)
    await vi.advanceTimersByTimeAsync(0)
    busy.value = true
    updater.install()
    updater.install()
    await vi.advanceTimersByTimeAsync(20_000)
    expect(fake.quitAndInstall).not.toHaveBeenCalled()
    busy.value = false
    await vi.advanceTimersByTimeAsync(1_100)
    expect(fake.quitAndInstall).toHaveBeenCalledTimes(1)
  })
  it('antes de instalar pregunta si se perdería algo', async () => {
    const { fake, leave, busy, updater } = setup('auto')
    await updater.check(true)
    await vi.advanceTimersByTimeAsync(0)
    leave.ask.mockResolvedValueOnce(false)
    updater.install()
    await vi.advanceTimersByTimeAsync(0)
    expect([fake.quitAndInstall.mock.calls.length, updater.state().s]).toEqual([0, 'ready'])
    // Empezó una captura mientras se preguntaba: la app no se cierra todavía
    let reply = (_: boolean): void => {}
    leave.ask.mockImplementationOnce(() => new Promise<boolean>(r => { reply = r }))
    updater.install()
    updater.install()
    await vi.advanceTimersByTimeAsync(0)
    expect(leave.ask).toHaveBeenCalledTimes(2)
    busy.value = true
    reply(true)
    await vi.advanceTimersByTimeAsync(0)
    expect([fake.quitAndInstall.mock.calls.length, leave.cancel.mock.calls.length]).toEqual([0, 1])
    busy.value = false
    await vi.advanceTimersByTimeAsync(1_100)
    expect(fake.quitAndInstall).toHaveBeenCalledTimes(1)
    fake.emit('error', new Error('no arrancó'))
    expect([leave.cancel.mock.calls.length, updater.state().s]).toEqual([2, 'error'])
  })
  it('sin conexión calla en segundo plano y explica si se pidió', async () => {
    const { fake, updater } = setup('auto')
    fake.checkForUpdates.mockRejectedValue(new Error('net::ERR_INTERNET_DISCONNECTED'))
    expect(await updater.check(false)).toEqual({ s: 'idle' })
    expect(await updater.check(true)).toMatchObject({ s: 'error', message: expect.stringContaining('conexión') as string })
    fake.checkForUpdates.mockRejectedValue(Object.assign(new Error('x'), { code: 'ERR_UPDATER_CHANNEL_FILE_NOT_FOUND' }))
    expect(await updater.check(true)).toMatchObject({ s: 'none' })
  })
  it('una descarga que falla en segundo plano queda disponible; a pedido, avisa', async () => {
    const { fake, updater } = setup('auto')
    fake.downloadUpdate.mockRejectedValue(new Error('net::ERR_CONNECTION_RESET'))
    await updater.check(false)
    await vi.advanceTimersByTimeAsync(0)
    expect(updater.state()).toEqual({ s: 'available', version: '9.0.0' })
    updater.install()
    await vi.advanceTimersByTimeAsync(0)
    expect(updater.state()).toMatchObject({ s: 'error' })
  })
  it('con las actualizaciones apagadas solo busca a mano y no descarga', async () => {
    const { fake, updater, settings, load } = setup('auto')
    settings.set({ updates: { auto: false } })
    updater.start()
    await vi.advanceTimersByTimeAsync(7 * 3_600_000)
    expect(load).not.toHaveBeenCalled()
    expect(await updater.check(true)).toEqual({ s: 'available', version: '9.0.0' })
    expect(fake.downloadUpdate).not.toHaveBeenCalled()
  })
  it('beta activa versiones preliminares y busca enseguida', async () => {
    const { fake, updater, settings } = setup('auto', null)
    updater.start()
    settings.set({ updates: { beta: true } })
    await vi.advanceTimersByTimeAsync(0)
    expect(fake.allowPrerelease).toBe(true)
    expect(updater.state()).toMatchObject({ s: 'none' })
  })
})

it('modo aviso: no descarga y abre la página', async () => {
  const { fake, updater, opened } = setup('notify')
  expect(await updater.check(true)).toEqual({ s: 'available', version: '9.0.0' })
  updater.install()
  expect(opened).toEqual(['https://github.com/ana/recortito/releases/tag/v9.0.0'])
  expect(fake.downloadUpdate).not.toHaveBeenCalled()
  expect(fake.autoInstallOnAppQuit).toBe(false)
})
