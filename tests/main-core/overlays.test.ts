import { EventEmitter } from 'node:events'
import type { Display, WebContents } from 'electron'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { OverlayBegin } from '../../src/shared/types'
import type { WindowKit } from '../../src/main/app/windows'
import { createOverlays } from '../../src/main/capture/overlays'

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers() })

function fakeWindow() {
  const state = { gone: false }
  const webContents = Object.assign(new EventEmitter(), { executeJavaScript: async () => 1, forcefullyCrashRenderer() {} })
  return Object.assign(new EventEmitter(), {
    state, webContents, setAlwaysOnTop() {}, setVisibleOnAllWorkspaces() {}, setBounds() {}, setIgnoreMouseEvents() {}, setOpacity() {}, hide() {},
    isVisible: () => false, isFocused: () => false, isDestroyed: () => state.gone, destroy() { state.gone = true }
  })
}

function setup() {
  const sent: string[] = [], shown: boolean[] = [], broken: string[] = [], wins: ReturnType<typeof fakeWindow>[] = []
  let load = Promise.resolve()
  const kit = {
    open: () => { const w = fakeWindow(); wins.push(w); return w }, load: () => load, place: (r: object) => r, quitting: () => false,
    show: (_: unknown, focus: boolean) => { shown.push(focus) }, send: (_: unknown, name: string, d: { session: string }) => { sent.push(`${name} ${d.session}`) }
  } as unknown as WindowKit
  const display = { id: 1, bounds: { x: 0, y: 0, width: 10, height: 10 }, scaleFactor: 1 } as Display
  const pool = createOverlays({ kit, displays: () => [display], log() {} })
  pool.onBroken(r => { broken.push(r) })
  return {
    pool, sent, shown, broken, wins, slow: () => { let go = (): void => {}; load = new Promise(r => { go = r }); return () => { go() } },
    begin: (id: string) => pool.begin(id, [{ display, data: { session: id, active: true } as OverlayBegin }]), contents: (i: number) => wins[i]!.webContents as unknown as WebContents
  }
}

describe('capas', () => {
  it('una sesión cancelada mientras se preparaba no toca la capa de la siguiente ni da error', async () => {
    const t = setup(), go = t.slow(), first = t.begin('a')
    t.pool.end('a')
    const second = t.begin('b')
    go()
    await vi.advanceTimersByTimeAsync(0)
    expect(t.sent.filter(s => s.startsWith('overlay:begin'))).toEqual(['overlay:begin b'])
    await expect(first).resolves.toBeUndefined()
    t.pool.painted(t.contents(0), 'b')
    await second
    expect([t.wins.length, t.wins[0]!.state.gone, t.shown]).toEqual([1, false, [true]])
  })
  it('si vence el plazo de una sesión ya cancelada, la capa sigue sirviendo', async () => {
    const t = setup(), go = t.slow(), first = t.begin('a')
    t.pool.end('a')
    await vi.advanceTimersByTimeAsync(4000)
    const second = t.begin('b')
    go()
    await vi.advanceTimersByTimeAsync(1500)
    await first
    expect(t.wins[0]!.state.gone).toBe(false)
    t.pool.painted(t.contents(0), 'b')
    await second
  })
  it('tres Esc seguidos cierran solo si la página no los usó', async () => {
    const t = setup(), s = t.begin('a')
    await vi.advanceTimersByTimeAsync(0)
    t.pool.painted(t.contents(0), 'a')
    await s
    const esc = (): unknown => t.wins[0]!.webContents.emit('before-input-event', {}, { type: 'keyDown', key: 'Escape', isAutoRepeat: false })
    for (let i = 0; i < 6; i++) { esc(); t.pool.alive(t.contents(0)) }
    expect(t.broken).toEqual([])
    esc(); esc()
    expect(t.broken).toEqual([])
    esc()
    expect(t.broken).toEqual([''])
  })
  it('le da el teclado a la capa que empieza a editar, solo en su sesión', async () => {
    const t = setup(), s = t.begin('a')
    await vi.advanceTimersByTimeAsync(0)
    t.pool.painted(t.contents(0), 'a')
    await s
    t.pool.focus(t.contents(0), 'otra')
    expect(t.shown).toHaveLength(1)
    t.pool.focus(t.contents(0), 'a')
    expect(t.shown).toEqual([true, true])
  })
})
