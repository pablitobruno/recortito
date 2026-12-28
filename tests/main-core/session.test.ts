import type { Display } from 'electron'
import { describe, expect, it, vi } from 'vitest'
import { newDoc, type Rect } from '../../src/shared/doc'
import { defaultSettings } from '../../src/shared/settings'
import type { CaptureDraft, OverlayBegin, Pixels, WindowInfo } from '../../src/shared/types'
import { createCaptureSession, type SessionDeps } from '../../src/main/capture/session'
import { allocPixels } from '../../src/main/platform/pixels'

const A: Rect = { x: 0, y: 0, w: 100, h: 80 }, B: Rect = { x: -60, y: 10, w: 60, h: 40 }
const paint = (r: Rect, v: number): Pixels => { const p = allocPixels(r.w, r.h); p.data.fill(v); return p }
const at = (p: Pixels, x: number, y: number): number => p.data[(y * p.width + x) * 4]!

function setup(over: Partial<SessionDeps> = {}, last: Rect | null = null) {
  const order: string[] = [], begins: OverlayBegin[] = [], drafts: CaptureDraft[] = [], ran: string[][] = [], notes: (string | undefined)[] = [], toasts: string[] = []
  const settings = defaultSettings('win32', 'C:\\x')
  const windows: WindowInfo[] = [
    { id: '9', root: '9', app: 'encima', title: '', z: 0, bounds: { x: 30, y: 30, w: 10, h: 10 } },
    { id: '7', root: '7', app: 'notas', title: 'Mis notas', z: 1, bounds: { x: 10, y: 10, w: 40, h: 40 } }
  ]
  const state = { front: '7' as string | null, last, broken: (_: string): void => {}, windows, grabbed: paint({ x: 0, y: 0, w: 40, h: 40 }, 77) as Pixels | null }
  const deps: SessionDeps = {
    platform: {
      name: 'fake', permission: () => 'granted',
      displays: () => [{ id: 1, scaleFactor: 1.25 }, { id: 2, scaleFactor: 1 }] as Display[],
      pointerDisplay: () => ({ id: 1 }) as Display,
      physicalBounds: d => d.id === 1 ? A : B,
      async grabDisplay(d) { order.push('pantalla'); return paint(d.id === 1 ? A : B, d.id * 10) },
      grabCursor: async () => ({ ...paint({ x: 0, y: 0, w: 4, h: 4 }, 200), x: 12, y: 12 }),
      listWindows: async () => state.windows,
      async grabWindow() { return state.grabbed },
      foregroundWindow: () => state.front,
      focusWindow: id => { order.push(`foco ${id}`) },
      toDip: r => ({ x: r.x, y: r.y, width: r.w, height: r.h })
    },
    overlays: {
      sync() {}, destroy() {}, painted() {}, alive() {}, focus() {},
      async begin(_, items) { order.push('capa'); begins.push(...items.map(i => i.data)) },
      end: () => { order.push('fin') },
      onBroken(fn) { state.broken = fn }
    },
    countdown: { run: async s => { order.push(`cuenta ${s}`); return true }, cancel() {} },
    settings: { get: () => settings },
    captures: { async add(d) { drafts.push(d); return { id: 'c1', width: d.base.width, height: d.base.height, createdAt: 0, meta: d.meta, rev: 1, stored: true } }, hold: id => { order.push(`retiene ${id}`) }, release: id => { order.push(`suelta ${id}`) } },
    reader: { warm: () => { order.push('lector') } },
    actions: { async runAll(_, a, note) { ran.push(a); notes.push(note); return a.map(action => ({ action, ok: true })) } },
    shell: { toast: t => { toasts.push(`${t.kind}: ${t.detail ?? t.title}`) } },
    lastRegion: { get: () => state.last, set: r => { state.last = r } },
    prepare: () => null, askPermission: async () => { order.push('permiso') }, log() {}, ...over
  }
  return { s: createCaptureSession(deps), order, begins, drafts, ran, notes, toasts, settings, state }
}
const draft = (region: Rect | null): CaptureDraft =>
  ({ base: paint({ x: 0, y: 0, w: 5, h: 5 }, 1), doc: newDoc(5, 5), flat: null, meta: { mode: 'region', app: '', title: '', scaleFactor: 1, region } })

describe('sesión de captura', () => {
  it('toma la pantalla antes de mostrar nada y reparte los datos por monitor', async () => {
    const t = setup({}, { x: -50, y: 20, w: 20, h: 20 })
    await t.s.start({ intent: 'lite', mode: 'region' })
    expect(t.order).toEqual(['pantalla', 'pantalla', 'capa'])
    expect(t.begins.map(b => [b.active, b.monitors, b.lastRegion, b.cursor?.x ?? null, b.windows.length])).toEqual([[true, 2, null, 12, 2], [false, 2, { x: 10, y: 10, w: 20, h: 20 }, null, 0]])
    expect(t.s.active()).toBe(true)
    await t.s.start({ intent: 'lite', mode: 'region' })
    expect(t.begins).toHaveLength(2)
  })
  it('entrega, recuerda la región y rechaza una sesión ya cerrada', async () => {
    const t = setup()
    await t.s.start({ intent: 'lite', mode: 'region' })
    const id = t.begins[0]!.session, r = { x: 1, y: 2, w: 3, h: 4 }
    expect(await t.s.finish(id, draft(r), ['copy', 'pin'])).toHaveLength(2)
    expect([t.s.active(), t.state.last, t.ran]).toEqual([false, r, [['copy', 'pin']]])
    expect(t.order.slice(-4)).toEqual(['fin', 'foco 7', 'retiene c1', 'suelta c1'])
    await t.s.start({ intent: 'lite', mode: 'region' })
    await t.s.finish(t.begins.at(-1)!.session, draft(null), ['copy', 'edit'])
    expect(t.order.at(-1)).toBe('fin')
    await expect(t.s.finish(id, draft(null), ['copy'])).rejects.toThrow(/ya se cerró/)
    expect(() => t.s.allMonitors(id, false)).toThrow(/ya se cerró/)
    await expect(t.s.grabWindow(id, '7')).rejects.toThrow(/ya se cerró/)
  })
  it('si no se puede registrar la captura, la capa sigue abierta', async () => {
    let fail = true
    const t = setup({ captures: { hold() {}, release() {}, async add() { if (fail) throw new Error('disco lleno'); return { id: 'x', width: 1, height: 1, createdAt: 0, meta: draft(null).meta, rev: 1, stored: true } } } })
    await t.s.start({ intent: 'lite', mode: 'region' })
    const id = t.begins[0]!.session
    await expect(t.s.finish(id, draft(null), ['copy'])).rejects.toThrow('disco lleno')
    expect(t.s.active()).toBe(true)
    fail = false
    await t.s.finish(id, draft(null), ['copy'])
    expect(t.s.active()).toBe(false)
  })
  it('resuelve sin interfaz pantalla completa, monitor y última región', async () => {
    const t = setup({}, { x: 90, y: 0, w: 50, h: 10 })
    t.settings.capture.includeCursor = true
    await t.s.start({ intent: 'direct', mode: 'fullscreen' })
    const all = t.drafts[0]!.base
    expect([all.width, all.height, at(all, 0, 0), at(all, 0, 10), at(all, 60, 0), at(all, 73, 13)]).toEqual([160, 80, 0, 20, 10, 200])
    await t.s.start({ intent: 'direct', mode: 'monitor' })
    expect([t.drafts[1]!.base.width, at(t.drafts[1]!.base, 13, 13), t.drafts[1]!.meta]).toEqual([100, 200, { mode: 'monitor', app: 'notas', title: 'Mis notas', scaleFactor: 1.25, region: null }])
    await t.s.start({ intent: 'direct', mode: 'last-region' })
    expect(t.drafts[2]).toMatchObject({ base: { width: 10, height: 10 }, meta: { region: { x: 90, y: 0, w: 10, h: 10 } } })
    expect([t.begins.length, t.ran]).toEqual([0, [['copy', 'save'], ['copy', 'save'], ['copy', 'save']]])
  })
  it('ventana activa: imagen congelada si está a la vista, PrintWindow si está tapada', async () => {
    const t = setup()
    await t.s.start({ intent: 'direct', mode: 'window' })
    expect(at(t.drafts[0]!.base, 0, 0)).toBe(77)
    t.state.windows = [t.state.windows[1]!]
    await t.s.start({ intent: 'direct', mode: 'window' })
    expect([at(t.drafts[1]!.base, 0, 0), t.drafts[1]!.base.width]).toEqual([10, 40])
    t.state.windows = setup().state.windows
    t.state.grabbed = null
    await t.s.start({ intent: 'direct', mode: 'window' })
    expect(at(t.drafts[2]!.base, 0, 0)).toBe(10)
    t.state.front = null
    await t.s.start({ intent: 'direct', mode: 'window' })
    expect(t.begins[0]).toMatchObject({ intent: 'direct', mode: 'window' })
  })
  it('ventana tapada: el puntero solo si se veía sobre ella, y avisa si no se dejó copiar', async () => {
    const t = setup()
    t.settings.capture.includeCursor = true
    await t.s.start({ intent: 'direct', mode: 'window' })
    expect([at(t.drafts[0]!.base, 2, 2), t.notes[0]]).toEqual([200, undefined])
    // Lo que la tapa está justo debajo del puntero
    t.state.grabbed = paint({ x: 0, y: 0, w: 40, h: 40 }, 77)
    t.state.windows[0]!.bounds = { x: 10, y: 10, w: 10, h: 10 }
    await t.s.start({ intent: 'direct', mode: 'window' })
    expect(at(t.drafts[1]!.base, 2, 2)).toBe(77)
    t.state.grabbed = null
    await t.s.start({ intent: 'direct', mode: 'window' })
    expect(at(t.drafts[2]!.base, 2, 2)).toBe(200)
    expect(t.notes[2]).toContain('con lo que la tapaba')
  })
  it('la última región lleva la barra y el teclado a su monitor, aunque el puntero esté en otro', async () => {
    const t = setup({}, { x: -50, y: 20, w: 20, h: 20 })
    await t.s.start({ intent: 'lite', mode: 'last-region' })
    expect(t.begins.map(b => [b.active, b.mode, b.lastRegion !== null])).toEqual([[false, 'last-region', false], [true, 'last-region', true]])
    const none = setup()
    await none.s.start({ intent: 'lite', mode: 'last-region' })
    expect(none.begins.map(b => [b.active, b.mode])).toEqual([[true, 'region'], [false, 'region']])
  })
  it('sin última región ofrece elegir una', async () => {
    const t = setup()
    await t.s.start({ intent: 'direct', mode: 'last-region' })
    expect(t.begins[0]!.mode).toBe('region')
  })
  it('usa el retardo configurado, el pedido manda, y cancelar no captura', async () => {
    const t = setup()
    t.settings.capture.delay = 3
    await t.s.start({ intent: 'direct', mode: 'monitor' })
    await t.s.start({ intent: 'direct', mode: 'monitor', delay: 0 })
    expect(t.order.filter(o => o.startsWith('cuenta'))).toEqual(['cuenta 3'])
    const c = setup({ countdown: { run: async () => false, cancel() {} } })
    await c.s.start({ intent: 'lite', mode: 'region', delay: 5 })
    expect([c.order, c.s.active(), c.toasts]).toEqual([['fin'], false, []])
  })
  it('un fallo cierra todo y avisa', async () => {
    const t = setup()
    await t.s.start({ intent: 'lite', mode: 'region' })
    t.state.broken('La interfaz de captura dejó de responder.')
    expect([t.s.active(), t.toasts]).toEqual([false, ['error: La interfaz de captura dejó de responder. Podés capturar de nuevo.']])
    const f = setup({ actions: { runAll: async () => { throw new Error('se rompió') } } })
    await f.s.start({ intent: 'direct', mode: 'monitor' })
    expect([f.s.active(), f.toasts]).toEqual([false, ['error: se rompió']])
  })
  it('oculta Completa una sola vez aunque se reinicie, y la repone al final', async () => {
    vi.useFakeTimers()
    const back = vi.fn(), prepare = vi.fn((o: string) => o === 'full' ? Promise.resolve(back) : null)
    const t = setup({ prepare })
    await t.s.start({ intent: 'lite', mode: 'region' }, 'full')
    const again = t.s.restart(t.begins[0]!.session, { intent: 'lite', mode: 'window', delay: 3 })
    await vi.runAllTimersAsync()
    await again
    vi.useRealTimers()
    expect([prepare.mock.calls.length, back.mock.calls.length, t.begins.at(-1)!.mode]).toEqual([1, 0, 'window'])
    t.s.cancelFrom('otra')
    expect(t.s.active()).toBe(true)
    t.s.cancelFrom(t.begins.at(-1)!.session)
    expect([t.s.active(), back.mock.calls.length]).toEqual([false, 1])
  })
  it('sin permiso guía al usuario y no captura', async () => {
    const t = setup()
    const asked = vi.fn(() => { p.order.push('pedido del sistema') })
    const p = setup({ platform: { ...setupPlatform(), permission: () => 'denied', requestPermission: asked } })
    await p.s.start({ intent: 'lite', mode: 'region' })
    expect([p.order, p.s.active(), t.order]).toEqual([['fin', 'pedido del sistema', 'permiso'], false, []])
    // Con permiso no se vuelve a molestar
    const ok = setup({ platform: { ...setupPlatform(), requestPermission: asked } })
    await ok.s.start({ intent: 'lite', mode: 'region' })
    expect([asked.mock.calls.length, ok.order.includes('permiso')]).toEqual([1, false])
  })
})
const setupPlatform = (): SessionDeps['platform'] => ({
  name: 'darwin', permission: () => 'granted', displays: () => [], pointerDisplay: () => ({ id: 1 }) as Display, physicalBounds: () => A,
  grabDisplay: async () => paint(A, 1), grabCursor: async () => null, listWindows: async () => [], grabWindow: async () => null, foregroundWindow: () => null, focusWindow() {},
  toDip: () => ({ x: 0, y: 0, width: 1, height: 1 })
})
