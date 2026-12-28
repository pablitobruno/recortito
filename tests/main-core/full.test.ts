import { EventEmitter } from 'node:events'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { LookService } from '../../src/main/app/look'
import type { StateStore } from '../../src/main/app/state'
import type { WindowKit } from '../../src/main/app/windows'

vi.mock('electron', () => ({ screen: { getAllDisplays: () => [{ workArea: { x: 0, y: 0, width: 1920, height: 1040 } }] } }))
const { createFull } = await import('../../src/main/app/full')

describe('ventana de Completa', () => {
  for (const times of [1, 2]) it(`si estaba maximizada, no aparece hasta tener algo dibujado (${times === 1 ? 'una apertura' : 'dos seguidas'})`, async () => {
    const did: string[] = [], state = { visible: false }
    const w = Object.assign(new EventEmitter(), {
      webContents: new EventEmitter(), isDestroyed: () => false, isMinimized: () => false, isVisible: () => state.visible, isMaximized: () => true, isFocused: () => true,
      getNormalBounds: () => ({ x: 0, y: 0, width: 1160, height: 760 }), maximize() { did.push('maximizar'); state.visible = true }
    })
    let loaded = (): void => {}
    const kit = { open: () => w, place: (r: object) => r, load: () => new Promise<void>(r => { loaded = r }), send() {}, quitting: () => false, show() { did.push('mostrar'); state.visible = true } } as unknown as WindowKit
    const look = { titleBar: () => ({}), material: () => 'none', onChange() {} } as unknown as LookService
    const saved = { x: 0, y: 0, w: 1160, h: 760, maximized: true }
    const full = createFull({ kit, look, state: { get: () => ({ full: saved }), set() {} } as unknown as StateStore, dock: { show() {}, hide() {} }, onHide() {}, log() {} })
    for (let i = 0; i < times; i++) full.open()
    await Promise.resolve()
    expect(did).toEqual([])
    w.emit('ready-to-show')
    expect(did).toEqual(['maximizar', 'mostrar'])
    loaded()
    await new Promise(r => setTimeout(r))
    expect(did).toHaveLength(2)
    full.open()
    expect(did).toEqual(['maximizar', 'mostrar', 'mostrar'])
  })

  describe('en pantalla completa de macOS', () => {
    const real = process.platform
    beforeAll(() => { Object.defineProperty(process, 'platform', { value: 'darwin' }) })
    afterAll(() => { Object.defineProperty(process, 'platform', { value: real }) })
    function open() {
      const did: string[] = [], state = { visible: false, whole: true }
      const w = Object.assign(new EventEmitter(), {
        webContents: new EventEmitter(), isDestroyed: () => false, isMinimized: () => false, isVisible: () => state.visible, isMaximized: () => false, isFocused: () => true, isFullScreen: () => state.whole,
        getNormalBounds: () => ({ x: 0, y: 0, width: 1160, height: 760 }), hide() { did.push('ocultar'); state.visible = false }, setFullScreen(on: boolean) { did.push(on ? 'entrar' : 'salir'); state.whole = on }
      })
      const kit = { open: () => w, place: (r: object) => r, load: () => Promise.resolve(), send() {}, quitting: () => false, show() { did.push('mostrar'); state.visible = true } } as unknown as WindowKit
      const look = { titleBar: () => ({}), material: () => 'none', onChange() {} } as unknown as LookService
      const full = createFull({ kit, look, state: { get: () => ({ full: null }), set() {} } as unknown as StateStore, dock: { show() {}, hide() { did.push('sin Dock') } }, onHide() { did.push('aviso') }, log() {} })
      full.open()
      w.emit('ready-to-show')
      did.length = 0
      return { full, w, did, state }
    }
    const later = () => new Promise(r => setTimeout(r))
    it('para capturar sale primero, espera la animación y después vuelve', async () => {
      const { full, w, did } = open()
      const back = full.hideForCapture()!
      await later()
      expect(did).toEqual(['salir'])
      w.emit('leave-full-screen')
      ;(await back)()
      expect(did).toEqual(['salir', 'ocultar', 'mostrar', 'entrar'])
    })
    it('si la cierran durante la captura, no vuelve al terminar', async () => {
      const { full, w, did } = open()
      const wait = full.hideForCapture()!
      w.emit('close', { preventDefault() {} })
      w.emit('leave-full-screen')
      const back = await wait
      await later()
      did.length = 0
      back()
      expect(did).toEqual([])
      // Y pedida de nuevo, sí
      full.open()
      expect(did).toEqual(['mostrar'])
    })
    it('al cerrarla sale antes de ocultarse, y recién ahí se va del Dock', async () => {
      const { w, did } = open()
      w.emit('close', { preventDefault() {} })
      await later()
      expect(did).toEqual(['salir'])
      w.emit('leave-full-screen')
      await later()
      expect(did).toEqual(['salir', 'ocultar', 'sin Dock', 'aviso'])
    })
    it('si la cierran mientras está entrando, se va cuando termina la animación', async () => {
      const { w, did, state } = open()
      state.whole = false
      w.emit('close', { preventDefault() {} })
      await later()
      did.length = 0
      // macOS termina de entrar y la muestra igual
      state.whole = state.visible = true
      w.emit('enter-full-screen')
      await later()
      expect(did).toEqual(['salir'])
      w.emit('leave-full-screen')
      await later()
      expect(did).toEqual(['salir', 'ocultar', 'sin Dock', 'aviso'])
    })
    it('después de volver a mostrarla, entrar en pantalla completa no la oculta', async () => {
      const { full, w, did } = open()
      w.emit('close', { preventDefault() {} })
      w.emit('leave-full-screen')
      await later()
      full.open()
      did.length = 0
      w.emit('enter-full-screen')
      await later()
      expect(did).toEqual([])
    })
    it('si se la pide de nuevo mientras sale, se queda', async () => {
      const { full, w, did } = open()
      w.emit('close', { preventDefault() {} })
      full.open()
      w.emit('leave-full-screen')
      await later()
      expect(did).toEqual(['salir', 'mostrar'])
    })
  })
})
