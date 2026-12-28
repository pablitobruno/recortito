import { EventEmitter } from 'node:events'
import { describe, expect, it, vi } from 'vitest'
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
    const full = createFull({ kit, look, state: { get: () => ({ full: saved }), set() {} } as unknown as StateStore, onHide() {}, log() {} })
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
})
